import type { LocalOutboxRecord } from "@vif/db";
import {
  deriveSyncUiState,
  retryDelayMs,
  type SyncOutboxStatus,
  type SyncUiState,
} from "@vif/domain";
import type { Logger } from "pino";
import { z } from "zod";
import type { HubConfig } from "./config.js";
import type { HubStore } from "./db.js";
import type { HubRealtime } from "./realtime.js";

/**
 * Venue Hub sync agent (STEP-020).
 *
 * Drains the durable SQLite outbox to the cloud API `POST /sync/push`, maps
 * per-entry results (applied/duplicate/conflict/rejected/blocked/failed/dlq),
 * records conflicts locally for manager review, and distinguishes a WAN outage
 * (no entry attempt burned; global backoff; LAN service continues) from
 * per-entry cloud failures (exponential backoff then DLQ).
 */

const pushItemSchema = z.object({
  idempotencyKey: z.string(),
  status: z.enum(["applied", "duplicate", "conflict", "rejected", "blocked", "failed", "dlq"]),
  code: z.string().nullable().optional(),
  detail: z.string().nullable().optional(),
  domain: z.string().nullable().optional(),
  conflictId: z.string().nullable().optional(),
  duplicate: z.boolean().optional(),
  attempts: z.number().nullable().optional(),
  nextAttemptAt: z.string().nullable().optional(),
  retryable: z.boolean().optional(),
  result: z.record(z.string(), z.unknown()).nullable().optional(),
  errors: z.array(z.unknown()).nullable().optional(),
});

const pushResponseSchema = z.object({
  venueId: z.string().optional(),
  serverTime: z.string().optional(),
  results: z.array(pushItemSchema),
  pendingCount: z.number().optional(),
  openConflicts: z.number().optional(),
});

type CloudPushItem = z.infer<typeof pushItemSchema>;

export interface SyncFlushSummary {
  ranAt: string;
  configured: boolean;
  online: boolean;
  attempted: number;
  applied: number;
  duplicate: number;
  conflict: number;
  rejected: number;
  blocked: number;
  failed: number;
  dlq: number;
  batches: number;
  lastError: string | null;
  pendingCount: number;
  openConflicts: number;
}

export interface HubSyncStatus {
  venueId: string;
  configured: boolean;
  probed: boolean;
  wanOnline: boolean;
  state: SyncUiState;
  syncing: boolean;
  lastSyncAt: string | null;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  nextAttemptAt: string | null;
  pendingCount: number;
  failedCount: number;
  dlqCount: number;
  openConflicts: number;
  counts: Record<string, number>;
  lagMs: number;
  oldestPendingAt: string | null;
}

export interface HubSyncAgentOptions {
  store: HubStore;
  realtime: HubRealtime;
  config: HubConfig;
  logger: Logger;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

function pendingCountFrom(counts: Record<string, number>): number {
  return (counts.pending ?? 0) + (counts.sending ?? 0) + (counts.failed ?? 0);
}

function toCloudEntry(entry: LocalOutboxRecord): Record<string, unknown> {
  return {
    idempotencyKey: entry.idempotencyKey,
    aggregateType: entry.aggregateType,
    aggregateId: entry.aggregateId,
    eventType: entry.eventType,
    payload: entry.payload,
    payloadHash: entry.payloadHash,
    createdAt: entry.createdAt,
  };
}

function responseRecord(result: CloudPushItem): Record<string, unknown> {
  return {
    status: result.status,
    code: result.code ?? null,
    detail: result.detail ?? null,
    domain: result.domain ?? null,
    conflictId: result.conflictId ?? null,
    duplicate: result.duplicate ?? result.status === "duplicate",
    attempts: result.attempts ?? null,
    nextAttemptAt: result.nextAttemptAt ?? null,
    retryable: result.retryable ?? false,
    result: result.result ?? null,
  };
}

function emptySummary(ranAt: string, configured: boolean, online: boolean): SyncFlushSummary {
  return {
    ranAt,
    configured,
    online,
    attempted: 0,
    applied: 0,
    duplicate: 0,
    conflict: 0,
    rejected: 0,
    blocked: 0,
    failed: 0,
    dlq: 0,
    batches: 0,
    lastError: null,
    pendingCount: 0,
    openConflicts: 0,
  };
}

export class HubSyncAgent {
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => Date;
  private timer: NodeJS.Timeout | null = null;
  private started = false;
  private inFlight: Promise<SyncFlushSummary> | null = null;
  private syncing = false;
  private probed = false;
  private wanOnline = true;
  private lastAttemptAt: string | null = null;
  private lastSuccessAt: string | null = null;
  private lastError: string | null = null;
  private nextAttemptAtMs: number | null = null;
  private consecutiveFailures = 0;

  constructor(private readonly options: HubSyncAgentOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? (() => new Date());
  }

  get configured(): boolean {
    return Boolean(this.options.config.syncToken);
  }

  start(): void {
    if (this.started) {
      return;
    }
    this.started = true;
    void this.tick();
    this.timer = setInterval(() => {
      void this.tick();
    }, this.options.config.syncIntervalMs);
    this.timer.unref();
  }

  async stop(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.started = false;
    if (this.inFlight) {
      try {
        await this.inFlight;
      } catch {
        // errors are recorded in state and logged by execute()
      }
    }
  }

  private async tick(): Promise<void> {
    try {
      await this.runOnce(this.now());
    } catch (error) {
      this.options.logger.error(
        { err: error instanceof Error ? error.message : String(error) },
        "[hub-sync] tick failed",
      );
    }
  }

  private resetBackoff(): void {
    this.consecutiveFailures = 0;
    this.nextAttemptAtMs = null;
  }

  private applyBackoff(now: Date, error: string): void {
    this.lastError = error;
    this.consecutiveFailures += 1;
    const delay = retryDelayMs(this.consecutiveFailures, { baseMs: 1_000, maxMs: 60_000 });
    this.nextAttemptAtMs = now.getTime() + delay;
  }

  /** Single pass: probes WAN when idle or pushes one batch of due entries. */
  async runOnce(
    now: Date = this.now(),
    options: { ignoreBackoff?: boolean } = {},
  ): Promise<SyncFlushSummary> {
    if (this.inFlight) {
      return this.inFlight;
    }
    const promise = this.execute(now, options.ignoreBackoff === true).finally(() => {
      this.inFlight = null;
    });
    this.inFlight = promise;
    return promise;
  }

  /** Drains all due batches (manual flush endpoint / reconnect burst). */
  async flush(): Promise<SyncFlushSummary> {
    const now = this.now();
    const aggregate = emptySummary(now.toISOString(), this.configured, true);
    let batches = 0;
    for (let index = 0; index < 20; index += 1) {
      const summary = await this.runOnce(now, { ignoreBackoff: true });
      aggregate.configured = summary.configured;
      aggregate.online = summary.online;
      aggregate.attempted += summary.attempted;
      aggregate.applied += summary.applied;
      aggregate.duplicate += summary.duplicate;
      aggregate.conflict += summary.conflict;
      aggregate.rejected += summary.rejected;
      aggregate.blocked += summary.blocked;
      aggregate.failed += summary.failed;
      aggregate.dlq += summary.dlq;
      aggregate.lastError = summary.lastError;
      aggregate.pendingCount = summary.pendingCount;
      aggregate.openConflicts = summary.openConflicts;
      if (summary.attempted > 0 || summary.batches > 0) {
        batches += 1;
      }
      if (!summary.configured || !summary.online) {
        break;
      }
      if (this.options.store.dueOutbox(now).length === 0) {
        break;
      }
    }
    aggregate.batches = batches;
    return aggregate;
  }

  private async execute(now: Date, ignoreBackoff: boolean): Promise<SyncFlushSummary> {
    const config = this.options.config;
    const store = this.options.store;
    const nowIso = now.toISOString();
    const counts = store.outboxStatusCounts();
    const pendingCount = pendingCountFrom(counts);
    const openConflicts = store.countOpenConflicts();
    const summary = emptySummary(nowIso, this.configured, this.wanOnline);
    summary.pendingCount = pendingCount;
    summary.openConflicts = openConflicts;

    if (!this.configured) {
      summary.online = false;
      summary.lastError = null;
      return summary;
    }

    if (!ignoreBackoff && this.nextAttemptAtMs !== null && now.getTime() < this.nextAttemptAtMs) {
      summary.online = this.probed ? this.wanOnline : true;
      summary.lastError = this.lastError;
      return summary;
    }

    const due = store.dueOutbox(now).slice(0, config.syncBatchSize);
    if (due.length === 0) {
      await this.probeCloud(now);
      summary.online = this.probed ? this.wanOnline : true;
      summary.lastError = this.lastError;
      return summary;
    }

    this.lastAttemptAt = nowIso;
    this.syncing = true;
    let response: Response;
    try {
      response = await this.fetchImpl(
        `${config.cloudApiUrl}/v1/venues/${encodeURIComponent(config.venueId)}/sync/push`,
        {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/json",
            authorization: `Bearer ${config.syncToken ?? ""}`,
          },
          body: JSON.stringify({
            deviceId: config.deviceId,
            entries: due.map(toCloudEntry),
          }),
          signal: AbortSignal.timeout(config.syncTimeoutMs),
        },
      );
    } catch (error) {
      this.syncing = false;
      this.probed = true;
      this.wanOnline = false;
      const errorName = error instanceof Error ? error.name : "";
      const code = errorName === "TimeoutError" ? "cloud_timeout" : "wan_unreachable";
      this.applyBackoff(now, code);
      this.options.logger.warn(
        { entries: due.length, err: error instanceof Error ? error.message : String(error) },
        "[hub-sync] cloud unreachable; queue retained",
      );
      this.publishStatus(now);
      summary.online = false;
      summary.lastError = this.lastError;
      return summary;
    }

    if (!response.ok) {
      this.syncing = false;
      this.probed = true;
      const status = response.status;
      if (status === 401 || status === 403) {
        this.wanOnline = true;
        this.applyBackoff(now, "cloud_auth_failed");
        this.options.logger.error({ httpStatus: status }, "[hub-sync] cloud rejected hub token");
        this.publishStatus(now);
        summary.online = true;
        summary.lastError = this.lastError;
        return summary;
      }
      if (status === 400 || status === 422) {
        const error = `cloud_rejected_${status}`;
        for (const entry of due) {
          const result = {
            status: "rejected",
            code: error,
            detail: "Cloud API rejected the sync batch.",
            httpStatus: status,
          };
          store.markRejected(entry.idempotencyKey, error, result, now);
          this.publishEntryEvent("sync.entry.rejected", entry, { code: error, httpStatus: status });
          summary.rejected += 1;
          summary.attempted += 1;
        }
        this.wanOnline = true;
        this.lastError = error;
        this.resetBackoff();
        this.publishStatus(now);
        summary.online = true;
        summary.lastError = this.lastError;
        summary.pendingCount = pendingCountFrom(store.outboxStatusCounts());
        return summary;
      }
      if (status === 429 || status === 408) {
        this.wanOnline = true;
        this.applyBackoff(now, `cloud_http_${status}`);
        this.options.logger.warn(
          { httpStatus: status },
          "[hub-sync] cloud throttled hub; retrying",
        );
        this.publishStatus(now);
        summary.online = true;
        summary.lastError = this.lastError;
        return summary;
      }
      if (status >= 500) {
        this.wanOnline = false;
        this.applyBackoff(now, `cloud_http_${status}`);
      } else {
        this.wanOnline = true;
        this.applyBackoff(now, `cloud_http_${status}`);
      }
      this.options.logger.warn(
        { httpStatus: status, entries: due.length },
        "[hub-sync] cloud push failed; queue retained",
      );
      this.publishStatus(now);
      summary.online = this.wanOnline;
      summary.lastError = this.lastError;
      return summary;
    }

    let payload: z.infer<typeof pushResponseSchema>;
    try {
      const parsed = pushResponseSchema.safeParse(await response.json());
      if (!parsed.success) {
        this.syncing = false;
        this.probed = true;
        this.wanOnline = true;
        this.applyBackoff(now, "cloud_invalid_response");
        this.options.logger.error(
          { issues: parsed.error.issues.length },
          "[hub-sync] cloud push returned an invalid response",
        );
        this.publishStatus(now);
        summary.online = true;
        summary.lastError = this.lastError;
        return summary;
      }
      payload = parsed.data;
    } catch (error) {
      this.syncing = false;
      this.probed = true;
      this.wanOnline = true;
      this.applyBackoff(now, "cloud_invalid_response");
      this.options.logger.error(
        { err: error instanceof Error ? error.message : String(error) },
        "[hub-sync] cloud push returned invalid JSON",
      );
      this.publishStatus(now);
      summary.online = true;
      summary.lastError = this.lastError;
      return summary;
    }

    this.syncing = false;
    this.probed = true;
    this.wanOnline = true;
    this.resetBackoff();
    this.lastError = null;
    this.lastSuccessAt = nowIso;
    summary.online = true;
    summary.lastError = null;

    const byKey = new Map<string, CloudPushItem>();
    for (const result of payload.results) {
      byKey.set(result.idempotencyKey, result);
    }
    for (const entry of due) {
      summary.attempted += 1;
      const result = byKey.get(entry.idempotencyKey);
      if (!result) {
        this.applyPerEntryFailure(entry, "cloud_missing_result", now, summary);
        continue;
      }
      const record = responseRecord(result);
      switch (result.status) {
        case "applied":
        case "duplicate": {
          store.markSynced(entry.idempotencyKey, record, now);
          if (result.status === "duplicate") {
            summary.duplicate += 1;
          } else {
            summary.applied += 1;
          }
          this.publishEntryEvent("sync.entry.synced", entry, {
            resultStatus: result.status,
            duplicate: result.status === "duplicate",
          });
          break;
        }
        case "conflict": {
          const error = result.code ?? result.detail ?? "sync_conflict";
          store.markConflict(entry.idempotencyKey, error, record, now);
          const conflict = store.recordConflict({
            entity: "cloud_sync_conflict",
            entityId: result.conflictId ?? entry.aggregateId,
            localValue: entry.payload,
            remoteValue: {
              conflictId: result.conflictId ?? null,
              code: result.code ?? null,
              detail: result.detail ?? null,
              result: result.result ?? null,
            },
            now,
          });
          this.options.logger.warn(
            { idempotencyKey: entry.idempotencyKey, conflictId: conflict.id },
            "[hub-sync] cloud logged a sync conflict",
          );
          summary.conflict += 1;
          this.publishEntryEvent("sync.conflict", entry, {
            conflictId: result.conflictId ?? null,
            localConflictId: conflict.id,
            code: result.code ?? null,
          });
          break;
        }
        case "blocked": {
          store.markBlocked(
            entry.idempotencyKey,
            result.code ?? "server_authoritative",
            record,
            now,
          );
          summary.blocked += 1;
          this.publishEntryEvent("sync.entry.blocked", entry, {
            code: result.code ?? "server_authoritative",
            domain: result.domain ?? null,
          });
          break;
        }
        case "rejected": {
          store.markRejected(
            entry.idempotencyKey,
            result.detail ?? result.code ?? "rejected",
            record,
            now,
          );
          summary.rejected += 1;
          this.publishEntryEvent("sync.entry.rejected", entry, {
            code: result.code ?? null,
            detail: result.detail ?? null,
          });
          break;
        }
        case "failed": {
          const updated = store.recordFailure(
            entry.idempotencyKey,
            result.detail ?? result.code ?? "cloud_failed",
            now,
          );
          if (updated?.status === "dlq") {
            summary.dlq += 1;
            this.options.logger.error(
              {
                idempotencyKey: entry.idempotencyKey,
                attempts: updated.attempts,
                error: updated.lastError,
              },
              "[hub-sync] outbox entry moved to DLQ",
            );
            this.publishEntryEvent("sync.entry.dlq", entry, {
              attempts: updated.attempts,
              error: updated.lastError,
            });
          } else {
            summary.failed += 1;
            this.publishEntryEvent("sync.entry.failed", entry, {
              attempts: updated?.attempts ?? null,
              nextAttemptAt: updated?.nextAttemptAt ?? null,
              error: result.detail ?? result.code ?? "cloud_failed",
            });
          }
          break;
        }
        case "dlq": {
          const error = result.detail ?? result.code ?? "dlq";
          store.markDeadLetter(entry.idempotencyKey, error, record, now);
          summary.dlq += 1;
          this.options.logger.error(
            { idempotencyKey: entry.idempotencyKey, error },
            "[hub-sync] outbox entry moved to DLQ",
          );
          this.publishEntryEvent("sync.entry.dlq", entry, { error });
          break;
        }
      }
    }

    const finalCounts = store.outboxStatusCounts();
    summary.pendingCount = pendingCountFrom(finalCounts);
    summary.openConflicts = store.countOpenConflicts();
    this.options.logger.info(
      {
        attempted: summary.attempted,
        applied: summary.applied,
        duplicate: summary.duplicate,
        conflict: summary.conflict,
        rejected: summary.rejected,
        blocked: summary.blocked,
        failed: summary.failed,
        dlq: summary.dlq,
        pending: summary.pendingCount,
      },
      "[hub-sync] pushed outbox batch",
    );
    this.publishStatus(now);
    return summary;
  }

  private applyPerEntryFailure(
    entry: LocalOutboxRecord,
    error: string,
    now: Date,
    summary: SyncFlushSummary,
  ): void {
    const updated = this.options.store.recordFailure(entry.idempotencyKey, error, now);
    if (updated?.status === "dlq") {
      summary.dlq += 1;
      this.options.logger.error(
        { idempotencyKey: entry.idempotencyKey, attempts: updated.attempts, error },
        "[hub-sync] outbox entry moved to DLQ",
      );
      this.publishEntryEvent("sync.entry.dlq", entry, { attempts: updated.attempts, error });
    } else {
      summary.failed += 1;
      this.publishEntryEvent("sync.entry.failed", entry, {
        attempts: updated?.attempts ?? null,
        nextAttemptAt: updated?.nextAttemptAt ?? null,
        error,
      });
    }
  }

  private async probeCloud(now: Date): Promise<void> {
    const config = this.options.config;
    try {
      const response = await this.fetchImpl(`${config.cloudApiUrl}/health`, {
        method: "GET",
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(config.syncTimeoutMs),
      });
      this.lastAttemptAt = now.toISOString();
      this.probed = true;
      if (response.ok) {
        const wasOffline = !this.wanOnline;
        this.wanOnline = true;
        this.lastError = null;
        this.resetBackoff();
        if (wasOffline) {
          this.options.logger.info("[hub-sync] WAN restored");
        }
      } else if (response.status >= 500) {
        this.wanOnline = false;
        this.applyBackoff(now, `cloud_http_${response.status}`);
      } else {
        this.wanOnline = true;
        this.applyBackoff(now, `cloud_http_${response.status}`);
      }
    } catch (error) {
      this.lastAttemptAt = now.toISOString();
      this.probed = true;
      const wasOnline = this.wanOnline;
      this.wanOnline = false;
      const errorName = error instanceof Error ? error.name : "";
      this.applyBackoff(now, errorName === "TimeoutError" ? "cloud_timeout" : "wan_unreachable");
      if (wasOnline) {
        this.options.logger.warn(
          { err: error instanceof Error ? error.message : String(error) },
          "[hub-sync] WAN unreachable",
        );
      }
    }
    this.publishStatus(now);
  }

  private publishEntryEvent(
    event: string,
    entry: LocalOutboxRecord,
    extra: Record<string, unknown>,
  ): void {
    this.publishSafe(event, {
      idempotencyKey: entry.idempotencyKey,
      aggregateType: entry.aggregateType,
      aggregateId: entry.aggregateId,
      eventType: entry.eventType,
      ...extra,
    });
  }

  private publishStatus(now: Date): void {
    const status = this.status(now);
    this.publishSafe("sync.status", {
      configured: status.configured,
      wanOnline: status.wanOnline,
      state: status.state,
      pendingCount: status.pendingCount,
      failedCount: status.failedCount,
      dlqCount: status.dlqCount,
      openConflicts: status.openConflicts,
      lastError: status.lastError,
      lastSuccessAt: status.lastSuccessAt,
      nextAttemptAt: status.nextAttemptAt,
    });
  }

  private publishSafe(event: string, data: Record<string, unknown>): void {
    try {
      this.options.realtime.publish({
        channel: "sync",
        event,
        data,
      });
    } catch (error) {
      this.options.logger.warn(
        { event, err: error instanceof Error ? error.message : String(error) },
        "[hub-sync] event publish failed",
      );
    }
  }

  status(now: Date = this.now()): HubSyncStatus {
    const store = this.options.store;
    const counts = store.outboxStatusCounts();
    const pendingCount = pendingCountFrom(counts);
    const failedCount = counts.failed ?? 0;
    const dlqCount = counts.dlq ?? 0;
    const openConflicts = store.countOpenConflicts();
    const oldestPendingAt = store.oldestPendingOutboxAt();
    const lastSyncAt = store.lastSyncedOutboxAt();
    const oldestMs = oldestPendingAt ? Date.parse(oldestPendingAt) : Number.NaN;
    const lagMs =
      pendingCount > 0 && Number.isFinite(oldestMs) ? Math.max(0, now.getTime() - oldestMs) : 0;
    const online = this.configured ? (this.probed ? this.wanOnline : true) : true;
    const syncing = this.syncing || pendingCount > 0 || dlqCount > 0;
    const state = deriveSyncUiState({
      online,
      syncing,
      pendingCount,
      conflictCount: openConflicts,
    });
    return {
      venueId: this.options.config.venueId,
      configured: this.configured,
      probed: this.probed,
      wanOnline: this.probed ? this.wanOnline : true,
      state,
      syncing,
      lastSyncAt,
      lastAttemptAt: this.lastAttemptAt,
      lastSuccessAt: this.lastSuccessAt,
      lastError: this.lastError,
      nextAttemptAt:
        this.nextAttemptAtMs !== null ? new Date(this.nextAttemptAtMs).toISOString() : null,
      pendingCount,
      failedCount,
      dlqCount,
      openConflicts,
      counts,
      lagMs,
      oldestPendingAt,
    };
  }
}

export type { SyncOutboxStatus };
