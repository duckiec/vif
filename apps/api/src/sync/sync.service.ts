import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  CLIENT_SYNC_EVENT_TYPES,
  DEFAULT_RETRY_BASE_MS,
  DEFAULT_RETRY_MAX_MS,
  DEFAULT_SYNC_MAX_ATTEMPTS,
  deriveSyncUiState,
  isClientSyncEventType,
  outboxFailureOutcome,
  resolveTableFieldLww,
  SERVER_AUTHORITATIVE_DOMAINS,
  type ServerAuthoritativeDomain,
  stableStringify,
  syncOfflinePolicy,
  type TableFieldStamp,
} from "@vif/domain";
import type { PoolClient } from "pg";
import { z } from "zod";
import { appendAudit } from "../audit/audit.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { mark86Schema } from "../board86/board86.js";
import { Board86Service } from "../board86/board86.service.js";
import { DatabaseService } from "../database/database.service.js";
import { isTableState, seatPartySchema } from "../host-board/host-board.js";
import { HostBoardService } from "../host-board/host-board.service.js";
import { sendOrderSchema } from "../ordering/ordering.js";
import { OrderingService } from "../ordering/ordering.service.js";
import { ProblemException, type ProblemFieldError } from "../problem.js";
import { RealtimeService } from "../realtime/realtime.service.js";
import type {
  ResolveSyncConflictInput,
  SyncConflictDto,
  SyncConflictListDto,
  SyncConflictQuery,
  SyncEntryInput,
  SyncOutboxDto,
  SyncOutboxQuery,
  SyncProcessInput,
  SyncProcessItemResult,
  SyncProcessResponseDto,
  SyncPushInput,
  SyncPushItemResult,
  SyncPushResponseDto,
  SyncRetryInput,
  SyncStatusDto,
} from "./sync.js";

const SEAT_CONFLICT_CODES = new Set([
  "session_already_open",
  "table_dirty",
  "table_cleaning",
  "table_blocked",
  "reservation_unavailable",
  "waitlist_unavailable",
]);

const restorePayloadSchema = z
  .object({
    batchId: z.string().trim().min(1).max(128),
    note: z.string().trim().max(240).optional(),
  })
  .strict();

const tableFieldPayloadSchema = z
  .object({
    tableId: z.string().trim().min(1).max(64),
    fields: z.record(z.string(), z.unknown()),
    updatedAt: z.string().trim().min(1).max(64),
  })
  .strict();

interface OutboxRow {
  id: string;
  idempotency_key: string;
  aggregate_type: string;
  aggregate_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  payload_hash: string;
  status: string;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  response: Record<string, unknown> | null;
  origin: string;
  device_id: string | null;
  next_attempt_at: Date | null;
  synced_at: Date | null;
  dead_lettered_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface ConflictRow {
  id: string;
  venue_id: string;
  entity: string;
  entity_id: string | null;
  aggregate_type: string | null;
  idempotency_key: string | null;
  local_value: Record<string, unknown>;
  remote_value: Record<string, unknown>;
  details: Record<string, unknown>;
  resolution: string | null;
  resolution_note: string | null;
  resolved_by: string | null;
  resolved_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

type DispatchOutcome =
  | { kind: "applied"; response: Record<string, unknown>; duplicate: boolean }
  | {
      kind: "conflict";
      code: string;
      detail: string;
      conflictId: string;
      result: Record<string, unknown>;
    };

type ClaimOutcome =
  | { kind: "done"; result: SyncPushItemResult }
  | {
      kind: "process";
      rowId: string;
      eventType: string;
      aggregateType: string;
      aggregateId: string;
      attempts: number;
      maxAttempts: number;
    };

type ParsedPayload =
  | { eventType: "order.send"; data: z.infer<typeof sendOrderSchema> }
  | { eventType: "table.seat"; data: z.infer<typeof seatPartySchema> }
  | {
      eventType: "table.field_update";
      data: {
        tableId: string;
        fields: Record<string, unknown>;
        updatedAt: string;
      };
    }
  | { eventType: "item86.mark"; data: z.infer<typeof mark86Schema> }
  | { eventType: "item86.restore"; data: z.infer<typeof restorePayloadSchema> };

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function baseResult(idempotencyKey: string): SyncPushItemResult {
  return {
    idempotencyKey,
    status: "rejected",
    code: null,
    detail: null,
    domain: null,
    conflictId: null,
    duplicate: false,
    attempts: null,
    nextAttemptAt: null,
    retryable: false,
    result: null,
    errors: null,
  };
}

function resultWith(
  idempotencyKey: string,
  patch: Partial<SyncPushItemResult>,
): SyncPushItemResult {
  return { ...baseResult(idempotencyKey), ...patch };
}

function zodErrors(error: z.ZodError): Array<{ field: string; code: string; message: string }> {
  return error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join(".") : "payload",
    code: issue.code,
    message: issue.message,
  }));
}

function problemErrors(
  error: ProblemException,
): Array<{ field: string; code: string; message: string }> {
  return (error.errors ?? []).map((entry: ProblemFieldError) => ({
    field: entry.field,
    code: entry.code,
    message: entry.message,
  }));
}

function parseDbJson(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function mapConflict(row: ConflictRow): SyncConflictDto {
  return {
    id: row.id,
    venueId: row.venue_id,
    entity: row.entity,
    entityId: row.entity_id,
    aggregateType: row.aggregate_type,
    idempotencyKey: row.idempotency_key,
    localValue: parseDbJson(row.local_value),
    remoteValue: parseDbJson(row.remote_value),
    details: parseDbJson(row.details),
    resolution: row.resolution,
    resolutionNote: row.resolution_note,
    resolvedBy: row.resolved_by,
    resolvedAt: toIso(row.resolved_at),
    createdAt: toIso(row.created_at) ?? new Date(0).toISOString(),
    open: row.resolution === null,
  };
}

function mapOutbox(row: OutboxRow, venueId: string): SyncOutboxDto {
  return {
    id: row.id,
    venueId,
    aggregateType: row.aggregate_type,
    aggregateId: row.aggregate_id,
    eventType: row.event_type,
    payload: parseDbJson(row.payload),
    payloadHash: row.payload_hash,
    idempotencyKey: row.idempotency_key,
    status: row.status,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    lastError: row.last_error,
    origin: row.origin,
    deviceId: row.device_id,
    response: row.response ? parseDbJson(row.response) : null,
    nextAttemptAt: toIso(row.next_attempt_at),
    syncedAt: toIso(row.synced_at),
    deadLetteredAt: toIso(row.dead_lettered_at),
    createdAt: toIso(row.created_at) ?? new Date(0).toISOString(),
    updatedAt: toIso(row.updated_at) ?? new Date(0).toISOString(),
  };
}

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);

  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
    @Inject(OrderingService) private readonly ordering: OrderingService,
    @Inject(HostBoardService) private readonly hostBoard: HostBoardService,
    @Inject(Board86Service) private readonly board86: Board86Service,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
  ) {}

  async getStatus(actor: Actor, venueId: string, meta: RequestMeta): Promise<SyncStatusDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const serverResult = await client.query<{ server_now: Date }>("select now() as server_now");
      const serverTime = toIso(serverResult.rows[0]?.server_now) ?? new Date().toISOString();
      const outboxRows = await client.query<{ status: string; count: number }>(
        `select status, count(*)::int as count
         from sync_outbox
         where venue_id = $1 and origin in ('client', 'worker')
         group by status`,
        [venueId],
      );
      const counts: Record<string, number> = {};
      for (const row of outboxRows.rows) {
        counts[row.status] = Number(row.count);
      }
      const conflictResult = await client.query<{ count: number }>(
        `select count(*)::int as count
         from sync_conflict
         where venue_id = $1 and resolution is null`,
        [venueId],
      );
      const openConflicts = Number(conflictResult.rows[0]?.count ?? 0);
      const lastSyncResult = await client.query<{ last_sync_at: Date | null }>(
        `select max(synced_at) as last_sync_at
         from sync_outbox
         where venue_id = $1 and origin in ('client', 'worker')`,
        [venueId],
      );
      const pending = Number(counts.pending ?? 0);
      const sending = Number(counts.sending ?? 0);
      const failed = Number(counts.failed ?? 0);
      const dlq = Number(counts.dlq ?? 0);
      const pendingCount = pending + sending + failed;
      const state = deriveSyncUiState({
        online: true,
        syncing: pendingCount > 0 || dlq > 0,
        pendingCount,
        conflictCount: openConflicts,
      });
      return {
        venueId,
        serverTime,
        state,
        lastSyncAt: toIso(lastSyncResult.rows[0]?.last_sync_at),
        pendingCount,
        failedCount: failed,
        dlqCount: dlq,
        openConflicts,
        counts,
        capabilities: {
          offlineQueue: CLIENT_SYNC_EVENT_TYPES,
          serverAuthoritative: SERVER_AUTHORITATIVE_DOMAINS,
          blockedOffline: SERVER_AUTHORITATIVE_DOMAINS,
        },
        retryPolicy: {
          maxAttempts: DEFAULT_SYNC_MAX_ATTEMPTS,
          baseMs: DEFAULT_RETRY_BASE_MS,
          maxMs: DEFAULT_RETRY_MAX_MS,
        },
      };
    });
  }

  async listConflicts(
    actor: Actor,
    venueId: string,
    query: SyncConflictQuery,
    meta: RequestMeta,
  ): Promise<SyncConflictListDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    const status = query.status ?? "open";
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const limit = query.limit ?? 50;
      const condition =
        status === "open"
          ? "resolution is null"
          : status === "resolved"
            ? "resolution is not null"
            : "true";
      const result = await client.query<ConflictRow>(
        `select id, venue_id, entity, entity_id, aggregate_type, idempotency_key, local_value,
                remote_value, details, resolution, resolution_note, resolved_by, resolved_at,
                created_at, updated_at
         from sync_conflict
         where venue_id = $1 and ${condition}
         order by created_at desc, id desc
         limit $2`,
        [venueId, limit],
      );
      const countResult = await client.query<{ count: number }>(
        `select count(*)::int as count
         from sync_conflict
         where venue_id = $1 and resolution is null`,
        [venueId],
      );
      return {
        venueId,
        conflicts: result.rows.map(mapConflict),
        openCount: Number(countResult.rows[0]?.count ?? 0),
      };
    });
  }

  async resolveConflict(
    actor: Actor,
    venueId: string,
    conflictId: string,
    input: ResolveSyncConflictInput,
    meta: RequestMeta,
  ): Promise<SyncConflictDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "resolve_sync_conflicts", {}, meta, {
      venueId,
      conflictId,
    });
    const outcome = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const existingResult = await client.query<ConflictRow>(
          `select id, venue_id, entity, entity_id, aggregate_type, idempotency_key, local_value,
                  remote_value, details, resolution, resolution_note, resolved_by, resolved_at,
                  created_at, updated_at
           from sync_conflict
           where id = $1 and venue_id = $2
           for update`,
          [conflictId, venueId],
        );
        const existing = existingResult.rows[0];
        if (!existing) {
          throw new ProblemException("not_found", { detail: "Sync conflict not found." });
        }
        if (existing.resolution !== null) {
          return { conflict: mapConflict(existing), changed: false };
        }
        if (existing.entity === "table_seat" && input.resolution === "keep_local") {
          throw new ProblemException("sync_conflict", {
            detail:
              "First write wins for a contested table. Keep the server seating or dismiss the conflict.",
            errors: [
              {
                field: "resolution",
                code: "first_write_wins",
                message: "A second open table session can never be created by replay.",
              },
            ],
          });
        }
        const updatedResult = await client.query<ConflictRow>(
          `update sync_conflict
           set resolution = $3, resolution_note = $4, resolved_by = $5,
               resolved_at = now(), updated_at = now()
           where id = $1 and venue_id = $2
           returning id, venue_id, entity, entity_id, aggregate_type, idempotency_key,
                     local_value, remote_value, details, resolution, resolution_note,
                     resolved_by, resolved_at, created_at, updated_at`,
          [
            conflictId,
            venueId,
            input.resolution,
            input.note?.trim() ? input.note.trim() : null,
            actor.userId,
          ],
        );
        const updated = updatedResult.rows[0];
        if (!updated) {
          throw new ProblemException("not_found", { detail: "Sync conflict not found." });
        }
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "sync.conflict.resolved",
          entity: "sync_conflict",
          entityId: conflictId,
          before: {
            entity: existing.entity,
            entityId: existing.entity_id,
            resolution: existing.resolution,
          },
          after: {
            entity: existing.entity,
            entityId: existing.entity_id,
            resolution: updated.resolution,
            resolutionNote: updated.resolution_note,
          },
          meta,
        });
        return { conflict: mapConflict(updated), changed: true };
      },
    );
    if (outcome.changed) {
      await this.publishConflict(actor, venueId, meta, "resolved", outcome.conflict.id, {
        entity: outcome.conflict.entity,
        entityId: outcome.conflict.entityId,
        resolution: outcome.conflict.resolution,
      });
    }
    return outcome.conflict;
  }

  async push(
    actor: Actor,
    venueId: string,
    input: SyncPushInput,
    meta: RequestMeta,
  ): Promise<SyncPushResponseDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    const results: SyncPushItemResult[] = [];
    for (const entry of input.entries) {
      results.push(await this.processEntry(actor, venueId, entry, input.deviceId ?? null, meta));
    }
    const status = await this.getStatus(actor, venueId, meta);
    return {
      venueId,
      serverTime: new Date().toISOString(),
      results,
      pendingCount: status.pendingCount,
      openConflicts: status.openConflicts,
    };
  }

  async retry(
    actor: Actor,
    venueId: string,
    input: SyncRetryInput,
    meta: RequestMeta,
  ): Promise<{ venueId: string; reset: number; status: SyncStatusDto }> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    const resetIds = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const rows = input.outboxId
          ? await client.query<{ id: string; idempotency_key: string; event_type: string }>(
              `update sync_outbox
               set status = 'pending', attempts = 0, last_error = null,
                   next_attempt_at = now(), dead_lettered_at = null, updated_at = now()
               where venue_id = $1 and id = $2 and origin in ('client', 'worker')
                 and status in ('failed', 'dlq', 'rejected')
               returning id, idempotency_key, event_type`,
              [venueId, input.outboxId],
            )
          : await client.query<{ id: string; idempotency_key: string; event_type: string }>(
              `update sync_outbox
               set status = 'pending', attempts = 0, last_error = null,
                   next_attempt_at = now(), dead_lettered_at = null, updated_at = now()
               where venue_id = $1 and origin = 'client'
                 and status in ('failed', 'dlq')
               returning id, idempotency_key, event_type`,
              [venueId],
            );
        for (const row of rows.rows) {
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "sync.outbox.retried",
            entity: "sync_outbox",
            entityId: row.id,
            after: { idempotencyKey: row.idempotency_key, eventType: row.event_type },
            meta,
          });
        }
        return rows.rows;
      },
    );
    return {
      venueId,
      reset: resetIds.length,
      status: await this.getStatus(actor, venueId, meta),
    };
  }

  async processWorkerJobs(
    actor: Actor,
    venueId: string,
    input: SyncProcessInput,
    meta: RequestMeta,
  ): Promise<SyncProcessResponseDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "resolve_sync_conflicts", {}, meta, { venueId });
    const now = input.now ? new Date(input.now) : new Date();
    if (Number.isNaN(now.getTime())) {
      throw new ProblemException("validation", {
        detail: "now must be a valid ISO timestamp.",
        errors: [{ field: "now", code: "invalid_timestamp", message: "Invalid timestamp." }],
      });
    }
    const results = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const rows = await client.query<OutboxRow>(
          `select id, idempotency_key, aggregate_type, aggregate_id, event_type, payload,
                  payload_hash, status, attempts, max_attempts, last_error, response, origin,
                  device_id, next_attempt_at, synced_at, dead_lettered_at, created_at, updated_at
           from sync_outbox
           where venue_id = $1 and origin = 'worker' and aggregate_type = 'integration_job'
             and status in ('pending', 'failed')
             and (next_attempt_at is null or next_attempt_at <= $2)
           order by created_at asc, id asc
           limit $3
           for update skip locked`,
          [venueId, now, input.limit ?? 25],
        );
        const jobResults: SyncProcessItemResult[] = [];
        for (const row of rows.rows) {
          const attempts = row.attempts + 1;
          const payload = parseDbJson(row.payload);
          const failed = payload.ok !== true;
          if (!failed) {
            await client.query(
              `update sync_outbox
               set status = 'synced', attempts = $2, last_error = null,
                   next_attempt_at = $3, synced_at = $3, dead_lettered_at = null,
                   response = $4::jsonb, updated_at = $3
               where id = $1`,
              [row.id, attempts, now, JSON.stringify({ delivered: true })],
            );
            jobResults.push({
              id: row.id,
              idempotencyKey: row.idempotency_key,
              status: "synced",
              attempts,
              nextAttemptAt: null,
              error: null,
            });
            continue;
          }
          const lastError =
            typeof payload.error === "string" && payload.error.trim().length > 0
              ? payload.error.trim().slice(0, 240)
              : "integration_delivery_failed";
          const failure = outboxFailureOutcome({
            attempts,
            maxAttempts: row.max_attempts,
            now,
          });
          await client.query(
            `update sync_outbox
             set status = $2, attempts = $3, last_error = $4,
                 next_attempt_at = $5, dead_lettered_at = $6, updated_at = $7
             where id = $1`,
            [
              row.id,
              failure.status,
              attempts,
              lastError,
              failure.nextAttemptAt ? new Date(failure.nextAttemptAt) : now,
              failure.deadLettered ? now : null,
              now,
            ],
          );
          if (failure.deadLettered) {
            await appendAudit(client, {
              tenantId: actor.tenantId,
              venueId,
              actorId: actor.userId,
              action: "sync.outbox.dlq",
              entity: "sync_outbox",
              entityId: row.id,
              before: { status: row.status, attempts: row.attempts },
              after: {
                status: "dlq",
                attempts,
                eventType: row.event_type,
                idempotencyKey: row.idempotency_key,
                lastError,
              },
              meta,
            });
          }
          jobResults.push({
            id: row.id,
            idempotencyKey: row.idempotency_key,
            status: failure.status === "dlq" ? "dlq" : "failed",
            attempts,
            nextAttemptAt: failure.nextAttemptAt,
            error: lastError,
          });
        }
        return jobResults;
      },
    );
    for (const result of results) {
      if (result.status === "dlq") {
        this.logger.error(
          `[sync] outbox job moved to DLQ idempotencyKey=${result.idempotencyKey} attempts=${result.attempts} error=${result.error ?? "unknown"}`,
        );
      }
    }
    return {
      venueId,
      processed: results.length,
      results,
      status: await this.getStatus(actor, venueId, meta),
    };
  }

  async listOutbox(
    actor: Actor,
    venueId: string,
    query: SyncOutboxQuery,
    meta: RequestMeta,
  ): Promise<{ venueId: string; outbox: SyncOutboxDto[] }> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const params: unknown[] = [venueId];
      let statusClause = "";
      if (query.status) {
        params.push(query.status);
        statusClause = `and status = $${params.length}`;
      }
      params.push(query.limit ?? 100);
      const result = await client.query<OutboxRow>(
        `select id, idempotency_key, aggregate_type, aggregate_id, event_type, payload,
                payload_hash, status, attempts, max_attempts, last_error, response, origin,
                device_id, next_attempt_at, synced_at, dead_lettered_at, created_at, updated_at
         from sync_outbox
         where venue_id = $1 and origin in ('client', 'worker') ${statusClause}
         order by created_at desc, id desc
         limit $${params.length}`,
        params,
      );
      return {
        venueId,
        outbox: result.rows.map((row) => mapOutbox(row, venueId)),
      };
    });
  }

  // -------------------------------------------------------------------------
  // Push processing
  // -------------------------------------------------------------------------

  private parsePayload(entry: SyncEntryInput): ParsedPayload | SyncPushItemResult {
    if (entry.eventType === "order.send") {
      const parsed = sendOrderSchema.safeParse(entry.payload);
      if (!parsed.success) {
        return resultWith(entry.idempotencyKey, {
          status: "rejected",
          code: "validation_error",
          detail: "Order payload is invalid.",
          errors: zodErrors(parsed.error),
        });
      }
      return { eventType: "order.send", data: parsed.data };
    }
    if (entry.eventType === "table.seat") {
      const parsed = seatPartySchema.safeParse({
        ...entry.payload,
        clientRequestId: entry.idempotencyKey,
      });
      if (!parsed.success) {
        return resultWith(entry.idempotencyKey, {
          status: "rejected",
          code: "validation_error",
          detail: "Seating payload is invalid.",
          errors: zodErrors(parsed.error),
        });
      }
      return { eventType: "table.seat", data: parsed.data };
    }
    if (entry.eventType === "table.field_update") {
      const parsed = tableFieldPayloadSchema.safeParse(entry.payload);
      if (!parsed.success) {
        return resultWith(entry.idempotencyKey, {
          status: "rejected",
          code: "validation_error",
          detail: "Table field payload is invalid.",
          errors: zodErrors(parsed.error),
        });
      }
      const fieldNames = Object.keys(parsed.data.fields);
      const invalidField = fieldNames.find((field) => field !== "status" && field !== "notes");
      if (invalidField) {
        return resultWith(entry.idempotencyKey, {
          status: "rejected",
          code: "validation_error",
          detail: `Table field "${invalidField}" is not syncable.`,
          errors: [
            {
              field: `fields.${invalidField}`,
              code: "unsupported_field",
              message: "Only table status and notes support last-write-wins sync.",
            },
          ],
        });
      }
      if (
        "status" in parsed.data.fields &&
        (typeof parsed.data.fields.status !== "string" || !isTableState(parsed.data.fields.status))
      ) {
        return resultWith(entry.idempotencyKey, {
          status: "rejected",
          code: "validation_error",
          detail: "Table status is invalid.",
          errors: [
            {
              field: "fields.status",
              code: "invalid_value",
              message: "Use a valid table state.",
            },
          ],
        });
      }
      if (
        "notes" in parsed.data.fields &&
        parsed.data.fields.notes !== null &&
        typeof parsed.data.fields.notes !== "string"
      ) {
        return resultWith(entry.idempotencyKey, {
          status: "rejected",
          code: "validation_error",
          detail: "Table notes must be text.",
          errors: [
            {
              field: "fields.notes",
              code: "invalid_type",
              message: "Notes must be a string or null.",
            },
          ],
        });
      }
      const updatedMs = Date.parse(parsed.data.updatedAt);
      if (!Number.isFinite(updatedMs)) {
        return resultWith(entry.idempotencyKey, {
          status: "rejected",
          code: "validation_error",
          detail: "Table field update timestamp is invalid.",
          errors: [
            {
              field: "updatedAt",
              code: "invalid_timestamp",
              message: "updatedAt must be an ISO timestamp.",
            },
          ],
        });
      }
      return { eventType: "table.field_update", data: parsed.data };
    }
    if (entry.eventType === "item86.mark") {
      const rawRequestId =
        typeof entry.payload.clientRequestId === "string" &&
        entry.payload.clientRequestId.trim().length >= 8
          ? entry.payload.clientRequestId.trim()
          : entry.idempotencyKey.slice(0, 120);
      const parsed = mark86Schema.safeParse({
        ...entry.payload,
        clientRequestId: rawRequestId,
      });
      if (!parsed.success) {
        return resultWith(entry.idempotencyKey, {
          status: "rejected",
          code: "validation_error",
          detail: "86 mark payload is invalid.",
          errors: zodErrors(parsed.error),
        });
      }
      return { eventType: "item86.mark", data: parsed.data };
    }
    if (entry.eventType === "item86.restore") {
      const parsed = restorePayloadSchema.safeParse(entry.payload);
      if (!parsed.success) {
        return resultWith(entry.idempotencyKey, {
          status: "rejected",
          code: "validation_error",
          detail: "86 restore payload is invalid.",
          errors: zodErrors(parsed.error),
        });
      }
      return { eventType: "item86.restore", data: parsed.data };
    }
    return resultWith(entry.idempotencyKey, {
      status: "rejected",
      code: "unsupported_event",
      detail: "This event type cannot be replayed through the sync outbox.",
    });
  }

  private async processEntry(
    actor: Actor,
    venueId: string,
    entry: SyncEntryInput,
    batchDeviceId: string | null,
    meta: RequestMeta,
  ): Promise<SyncPushItemResult> {
    const payloadHash = createHash("sha256").update(stableStringify(entry.payload)).digest("hex");
    if (entry.payloadHash && entry.payloadHash.trim().toLowerCase() !== payloadHash.toLowerCase()) {
      return resultWith(entry.idempotencyKey, {
        status: "rejected",
        code: "payload_hash_mismatch",
        detail: "payloadHash does not match the canonical payload.",
      });
    }
    const policy = syncOfflinePolicy(entry.aggregateType, entry.eventType);
    let parsed: ParsedPayload | null = null;
    if (policy.mode === "allow") {
      if (!isClientSyncEventType(entry.eventType)) {
        return resultWith(entry.idempotencyKey, {
          status: "rejected",
          code: "unsupported_event",
          detail: "This event type cannot be replayed through the sync outbox.",
        });
      }
      const parsedResult = this.parsePayload(entry);
      if ("status" in parsedResult) {
        return parsedResult;
      }
      parsed = parsedResult;
    }

    const deviceId = entry.deviceId ?? batchDeviceId;
    const claim = await this.claimEntry(actor, venueId, entry, payloadHash, deviceId, meta);
    if (claim.kind === "done") {
      return claim.result;
    }
    if (!parsed) {
      return resultWith(entry.idempotencyKey, {
        status: "rejected",
        code: "unsupported_event",
        detail: "This event type cannot be replayed through the sync outbox.",
      });
    }

    try {
      const outcome = await this.dispatch(actor, venueId, entry, parsed, meta);
      if (outcome.kind === "applied") {
        await this.finalizeSynced(actor, venueId, claim.rowId, outcome.response);
        return resultWith(entry.idempotencyKey, {
          status: outcome.duplicate ? "duplicate" : "applied",
          duplicate: outcome.duplicate,
          attempts: claim.attempts,
          retryable: false,
          result: outcome.response,
        });
      }
      const conflict = resultWith(entry.idempotencyKey, {
        status: "conflict",
        code: outcome.code,
        detail: outcome.detail,
        conflictId: outcome.conflictId,
        attempts: claim.attempts,
        retryable: false,
        result: outcome.result,
      });
      await this.finalizeConflict(actor, venueId, claim.rowId, outcome.code, conflict);
      await this.publishConflict(actor, venueId, meta, "created", outcome.conflictId, {
        entity: entry.aggregateType,
        code: outcome.code,
      });
      return conflict;
    } catch (error) {
      if (error instanceof ProblemException) {
        if (error.code === "internal" || error.code === "integration_error") {
          return this.finalizeRetryableFailure(actor, venueId, entry, claim, error, meta);
        }
        const fieldCode = error.errors?.[0]?.code ?? error.code;
        if (parsed.eventType === "table.seat" && SEAT_CONFLICT_CODES.has(fieldCode)) {
          const recorded = await this.recordSeatConflict(
            actor,
            venueId,
            claim.rowId,
            entry,
            deviceId,
            fieldCode,
            error.detail,
            meta,
          );
          const conflictResult = resultWith(entry.idempotencyKey, {
            status: "conflict",
            code: "sync_conflict",
            detail: error.detail,
            conflictId: recorded.conflictId,
            attempts: claim.attempts,
            retryable: false,
            result: {
              localValue: recorded.localValue,
              remoteValue: recorded.remoteValue,
            },
          });
          await this.publishConflict(actor, venueId, meta, "created", recorded.conflictId, {
            entity: "table_seat",
            entityId: typeof entry.payload.tableId === "string" ? entry.payload.tableId : null,
            code: fieldCode,
          });
          return conflictResult;
        }
        if (fieldCode === "idempotency_conflict") {
          const recorded = await this.recordIdempotencyConflict(
            actor,
            venueId,
            claim.rowId,
            entry,
            fieldCode,
            error.detail,
            meta,
          );
          const conflictResult = resultWith(entry.idempotencyKey, {
            status: "conflict",
            code: "idempotency_conflict",
            detail: error.detail,
            conflictId: recorded.conflictId,
            attempts: claim.attempts,
            retryable: false,
            result: {
              localValue: recorded.localValue,
              remoteValue: recorded.remoteValue,
            },
          });
          await this.publishConflict(actor, venueId, meta, "created", recorded.conflictId, {
            entity: "idempotency",
            entityId: entry.aggregateId,
            code: fieldCode,
          });
          return conflictResult;
        }
        const rejected = resultWith(entry.idempotencyKey, {
          status: "rejected",
          code: fieldCode,
          detail: error.detail,
          attempts: claim.attempts,
          retryable: false,
          errors: problemErrors(error),
        });
        await this.finalizeRejected(actor, venueId, claim.rowId, rejected);
        return rejected;
      }
      return this.finalizeRetryableFailure(actor, venueId, entry, claim, error, meta);
    }
  }

  private async claimEntry(
    actor: Actor,
    venueId: string,
    entry: SyncEntryInput,
    payloadHash: string,
    deviceId: string | null,
    meta: RequestMeta,
  ): Promise<ClaimOutcome> {
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await client.query("select pg_advisory_xact_lock(hashtext($1))", [
          `sync:${venueId}:${entry.idempotencyKey}`,
        ]);
        const existingResult = await client.query<OutboxRow>(
          `select id, idempotency_key, aggregate_type, aggregate_id, event_type, payload,
                  payload_hash, status, attempts, max_attempts, last_error, response, origin,
                  device_id, next_attempt_at, synced_at, dead_lettered_at, created_at, updated_at
           from sync_outbox
           where venue_id = $1 and idempotency_key = $2
           for update`,
          [venueId, entry.idempotencyKey],
        );
        const existing = existingResult.rows[0];
        if (existing) {
          if (existing.payload_hash !== payloadHash) {
            const recorded = await this.insertConflict(client, {
              tenantId: actor.tenantId,
              venueId,
              entity: "idempotency",
              entityId: entry.aggregateId,
              aggregateType: entry.aggregateType,
              idempotencyKey: entry.idempotencyKey,
              localValue: entry.payload,
              remoteValue: {
                payload: parseDbJson(existing.payload),
                status: existing.status,
              },
              details: { code: "idempotency_conflict", eventType: entry.eventType },
              meta,
            });
            return {
              kind: "done",
              result: resultWith(entry.idempotencyKey, {
                status: "conflict",
                code: "idempotency_conflict",
                detail: "Idempotency-Key was already used with a different request body.",
                conflictId: recorded.conflictId,
                attempts: existing.attempts,
                result: recorded.localValue
                  ? { localValue: recorded.localValue, remoteValue: recorded.remoteValue }
                  : null,
              }),
            };
          }
          if (existing.status === "synced" || existing.status === "sent") {
            return {
              kind: "done",
              result: resultWith(entry.idempotencyKey, {
                status: "duplicate",
                duplicate: true,
                attempts: existing.attempts,
                retryable: false,
                result: parseDbJson(existing.response),
              }),
            };
          }
          if (existing.status === "blocked") {
            const stored = parseDbJson(existing.response);
            return {
              kind: "done",
              result: resultWith(entry.idempotencyKey, {
                status: "blocked",
                code: "server_authoritative",
                detail:
                  typeof stored.detail === "string"
                    ? stored.detail
                    : "This domain is server-authoritative and cannot be changed offline.",
                domain:
                  typeof stored.domain === "string" &&
                  (SERVER_AUTHORITATIVE_DOMAINS as ReadonlyArray<string>).includes(stored.domain)
                    ? (stored.domain as ServerAuthoritativeDomain)
                    : syncOfflinePolicy(entry.aggregateType, entry.eventType).domain,
                attempts: existing.attempts,
                retryable: false,
              }),
            };
          }
          if (existing.status === "rejected") {
            const stored = parseDbJson(existing.response);
            return {
              kind: "done",
              result: resultWith(entry.idempotencyKey, {
                status: "rejected",
                code:
                  typeof stored.code === "string"
                    ? stored.code
                    : (existing.last_error ?? "rejected"),
                detail: typeof stored.detail === "string" ? stored.detail : null,
                attempts: existing.attempts,
                retryable: false,
                errors: Array.isArray(stored.errors)
                  ? (stored.errors as SyncPushItemResult["errors"])
                  : null,
              }),
            };
          }
          if (existing.status === "conflict") {
            const stored = parseDbJson(existing.response);
            return {
              kind: "done",
              result: resultWith(entry.idempotencyKey, {
                status: "conflict",
                code: typeof stored.code === "string" ? stored.code : "sync_conflict",
                detail: typeof stored.detail === "string" ? stored.detail : null,
                conflictId: typeof stored.conflictId === "string" ? stored.conflictId : null,
                attempts: existing.attempts,
                retryable: false,
                result:
                  typeof stored.result === "object" && stored.result !== null
                    ? (stored.result as Record<string, unknown>)
                    : null,
              }),
            };
          }
          if (existing.status === "dlq") {
            return {
              kind: "done",
              result: resultWith(entry.idempotencyKey, {
                status: "dlq",
                code: "dlq",
                detail:
                  existing.last_error ??
                  "This sync item is in the dead-letter queue; retry it manually after fixing the cause.",
                attempts: existing.attempts,
                retryable: false,
              }),
            };
          }
          const updated = await client.query<{ attempts: number }>(
            `update sync_outbox
             set status = 'sending', attempts = attempts + 1, last_error = null,
                 next_attempt_at = now(), updated_at = now()
             where id = $1
             returning attempts`,
            [existing.id],
          );
          return {
            kind: "process",
            rowId: existing.id,
            eventType: entry.eventType,
            aggregateType: entry.aggregateType,
            aggregateId: entry.aggregateId,
            attempts: updated.rows[0]?.attempts ?? existing.attempts + 1,
            maxAttempts: existing.max_attempts,
          };
        }

        const policy = syncOfflinePolicy(entry.aggregateType, entry.eventType);
        if (policy.mode === "block" && policy.domain) {
          const rowId = newId("sbo");
          const blocked = resultWith(entry.idempotencyKey, {
            status: "blocked",
            code: "server_authoritative",
            detail:
              "This domain is server-authoritative and cannot be changed offline. Reconnect and try again.",
            domain: policy.domain,
            attempts: 1,
            retryable: false,
          });
          await client.query(
            `insert into sync_outbox
               (id, tenant_id, venue_id, aggregate_type, aggregate_id, event_type, payload,
                payload_hash, idempotency_key, status, attempts, max_attempts, last_error,
                response, origin, device_id, next_attempt_at, updated_at)
             values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, 'blocked', 1, 6,
                     'server_authoritative', $10::jsonb, 'client', $11, now(), now())`,
            [
              rowId,
              actor.tenantId,
              venueId,
              entry.aggregateType,
              entry.aggregateId,
              entry.eventType,
              JSON.stringify(entry.payload),
              payloadHash,
              entry.idempotencyKey,
              JSON.stringify(blocked),
              deviceId,
            ],
          );
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "sync.blocked",
            entity: "sync_outbox",
            entityId: rowId,
            after: {
              eventType: entry.eventType,
              aggregateType: entry.aggregateType,
              domain: policy.domain,
              idempotencyKey: entry.idempotencyKey,
            },
            meta,
          });
          return { kind: "done", result: blocked };
        }

        const rowId = newId("sbo");
        await client.query(
          `insert into sync_outbox
             (id, tenant_id, venue_id, aggregate_type, aggregate_id, event_type, payload,
              payload_hash, idempotency_key, status, attempts, max_attempts, origin,
              device_id, next_attempt_at, updated_at)
           values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, 'sending', 1, 6, 'client',
                   $10, now(), now())`,
          [
            rowId,
            actor.tenantId,
            venueId,
            entry.aggregateType,
            entry.aggregateId,
            entry.eventType,
            JSON.stringify(entry.payload),
            payloadHash,
            entry.idempotencyKey,
            deviceId,
          ],
        );
        return {
          kind: "process",
          rowId,
          eventType: entry.eventType,
          aggregateType: entry.aggregateType,
          aggregateId: entry.aggregateId,
          attempts: 1,
          maxAttempts: DEFAULT_SYNC_MAX_ATTEMPTS,
        };
      },
    );
  }

  private async dispatch(
    actor: Actor,
    venueId: string,
    entry: SyncEntryInput,
    parsed: ParsedPayload,
    meta: RequestMeta,
  ): Promise<DispatchOutcome> {
    switch (parsed.eventType) {
      case "order.send": {
        const result = await this.ordering.sendOrder(
          actor,
          venueId,
          parsed.data,
          entry.idempotencyKey,
          meta,
        );
        return {
          kind: "applied",
          response: { ...result } as unknown as Record<string, unknown>,
          duplicate: result.duplicate,
        };
      }
      case "table.seat": {
        const result = await this.hostBoard.seatParty(actor, venueId, parsed.data, meta);
        return {
          kind: "applied",
          response: { ...result } as unknown as Record<string, unknown>,
          duplicate: false,
        };
      }
      case "table.field_update":
        return this.applyTableFieldUpdate(actor, venueId, entry, parsed.data, meta);
      case "item86.mark": {
        const input = {
          ...parsed.data,
          clientRequestId: parsed.data.clientRequestId ?? entry.idempotencyKey.slice(0, 120),
        };
        await this.board86.mark86(actor, venueId, input, meta);
        return {
          kind: "applied",
          response: { applied: true, batchId: input.clientRequestId, eventType: "item86.mark" },
          duplicate: false,
        };
      }
      case "item86.restore": {
        await this.board86.restore86(
          actor,
          venueId,
          parsed.data.batchId,
          { ...(parsed.data.note ? { note: parsed.data.note } : {}) },
          meta,
        );
        return {
          kind: "applied",
          response: { applied: true, batchId: parsed.data.batchId, eventType: "item86.restore" },
          duplicate: false,
        };
      }
    }
  }

  private async applyTableFieldUpdate(
    actor: Actor,
    venueId: string,
    entry: SyncEntryInput,
    data: { tableId: string; fields: Record<string, unknown>; updatedAt: string },
    meta: RequestMeta,
  ): Promise<DispatchOutcome> {
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const tableResult = await client.query<{
          id: string;
          label: string;
          status: string;
          notes: string | null;
          updated_at: Date;
        }>(
          `select id, label, status, notes, updated_at
           from "table"
           where id = $1 and venue_id = $2
           for update`,
          [data.tableId, venueId],
        );
        const row = tableResult.rows[0];
        if (!row) {
          throw new ProblemException("not_found", { detail: "Table not found." });
        }
        const nowMs = Date.now();
        const applied: Record<string, unknown> = {};
        const losingLocal: Record<string, unknown> = {};
        const winningRemote: Record<string, unknown> = {};
        for (const [field, incomingValue] of Object.entries(data.fields)) {
          if (field !== "status" && field !== "notes") {
            continue;
          }
          const currentValue = field === "status" ? row.status : row.notes;
          const localStamp: TableFieldStamp<unknown> = {
            value: currentValue,
            updatedAt: row.updated_at.toISOString(),
          };
          const decision = resolveTableFieldLww(
            localStamp,
            {
              value: incomingValue,
              updatedAt: data.updatedAt,
            },
            nowMs,
          );
          if (decision.winner === "incoming") {
            applied[field] = incomingValue;
          } else if (decision.conflict) {
            losingLocal[field] = incomingValue;
            winningRemote[field] = currentValue;
          }
        }
        if (Object.keys(applied).length > 0) {
          if ("status" in applied) {
            await client.query(`update "table" set status = $1, updated_at = now() where id = $2`, [
              applied.status,
              data.tableId,
            ]);
          }
          if ("notes" in applied) {
            await client.query(`update "table" set notes = $1, updated_at = now() where id = $2`, [
              applied.notes,
              data.tableId,
            ]);
          }
          if (!("status" in applied) && !("notes" in applied)) {
            await client.query(`update "table" set updated_at = now() where id = $1`, [
              data.tableId,
            ]);
          }
        }
        if (Object.keys(losingLocal).length > 0) {
          const recorded = await this.insertConflict(client, {
            tenantId: actor.tenantId,
            venueId,
            entity: "table_field",
            entityId: data.tableId,
            aggregateType: "table",
            idempotencyKey: entry.idempotencyKey,
            localValue: losingLocal,
            remoteValue: winningRemote,
            details: {
              code: "field_conflict",
              updatedAt: data.updatedAt,
              appliedFields: Object.keys(applied),
            },
            meta,
          });
          return {
            kind: "conflict" as const,
            code: "field_conflict",
            detail: "An older table field update lost per-field last-write-wins.",
            conflictId: recorded.conflictId,
            result: {
              localValue: recorded.localValue,
              remoteValue: recorded.remoteValue,
              appliedFields: Object.keys(applied),
            },
          };
        }
        return {
          kind: "applied" as const,
          response: { appliedFields: Object.keys(applied) },
          duplicate: false,
        };
      },
    );
  }

  private async finalizeSynced(
    actor: Actor,
    venueId: string,
    rowId: string,
    response: Record<string, unknown>,
  ): Promise<void> {
    await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await client.query(
          `update sync_outbox
           set status = 'synced', response = $2::jsonb, synced_at = now(), last_error = null,
               next_attempt_at = now(), dead_lettered_at = null, updated_at = now()
           where id = $1 and venue_id = $3`,
          [rowId, JSON.stringify(response), venueId],
        );
      },
    );
  }

  private async finalizeConflict(
    actor: Actor,
    venueId: string,
    rowId: string,
    code: string,
    result: SyncPushItemResult,
  ): Promise<void> {
    await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await client.query(
          `update sync_outbox
           set status = 'conflict', last_error = $2, response = $3::jsonb, updated_at = now()
           where id = $4 and venue_id = $1`,
          [venueId, code, JSON.stringify(result), rowId],
        );
      },
    );
  }

  private async finalizeRejected(
    actor: Actor,
    venueId: string,
    rowId: string,
    result: SyncPushItemResult,
  ): Promise<void> {
    await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await client.query(
          `update sync_outbox
           set status = 'rejected', last_error = $2, response = $3::jsonb, updated_at = now()
           where id = $4 and venue_id = $1`,
          [venueId, result.code ?? "rejected", JSON.stringify(result), rowId],
        );
      },
    );
  }

  private async finalizeRetryableFailure(
    actor: Actor,
    venueId: string,
    entry: SyncEntryInput,
    claim: Extract<ClaimOutcome, { kind: "process" }>,
    error: unknown,
    meta: RequestMeta,
  ): Promise<SyncPushItemResult> {
    const detail = error instanceof Error ? error.message : "Unexpected sync failure.";
    const failure = outboxFailureOutcome({
      attempts: claim.attempts,
      maxAttempts: claim.maxAttempts,
    });
    await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await client.query(
          `update sync_outbox
           set status = $2, attempts = $3, last_error = $4, next_attempt_at = $5,
               dead_lettered_at = $6, updated_at = now()
           where id = $1 and venue_id = $7`,
          [
            claim.rowId,
            failure.status,
            failure.attempts,
            detail.slice(0, 500),
            failure.nextAttemptAt ? new Date(failure.nextAttemptAt) : new Date(),
            failure.deadLettered ? new Date() : null,
            venueId,
          ],
        );
        if (failure.deadLettered) {
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "sync.outbox.dlq",
            entity: "sync_outbox",
            entityId: claim.rowId,
            before: { status: "sending", attempts: claim.attempts - 1 },
            after: {
              status: "dlq",
              attempts: failure.attempts,
              eventType: entry.eventType,
              idempotencyKey: entry.idempotencyKey,
              lastError: detail.slice(0, 500),
            },
            meta,
          });
        }
      },
    );
    if (failure.deadLettered) {
      this.logger.error(
        `[sync] push item moved to DLQ idempotencyKey=${entry.idempotencyKey} attempts=${failure.attempts}`,
      );
    }
    return resultWith(entry.idempotencyKey, {
      status: failure.status === "dlq" ? "dlq" : "failed",
      code: "retryable_error",
      detail: "The sync item could not be processed and will be retried.",
      attempts: failure.attempts,
      nextAttemptAt: failure.nextAttemptAt,
      retryable: !failure.deadLettered,
    });
  }

  private async recordSeatConflict(
    actor: Actor,
    venueId: string,
    rowId: string,
    entry: SyncEntryInput,
    deviceId: string | null,
    fieldCode: string,
    detail: string,
    meta: RequestMeta,
  ): Promise<{
    conflictId: string;
    localValue: Record<string, unknown>;
    remoteValue: Record<string, unknown>;
  }> {
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const tableId =
          typeof entry.payload.tableId === "string" ? entry.payload.tableId : entry.aggregateId;
        const tableResult = await client.query<{
          id: string;
          label: string;
          status: string;
        }>(`select id, label, status from "table" where id = $1 and venue_id = $2`, [
          tableId,
          venueId,
        ]);
        const table = tableResult.rows[0];
        const sessionResult = await client.query<{
          id: string;
          table_id: string;
          covers: number;
          server_id: string | null;
          opened_at: Date;
          status: string;
        }>(
          `select id, table_id, covers, server_id, opened_at, status
           from table_session
           where table_id = $1 and venue_id = $2 and status = 'open'
           order by opened_at asc
           limit 1`,
          [tableId, venueId],
        );
        const session = sessionResult.rows[0];
        const localValue: Record<string, unknown> = {
          ...entry.payload,
          tableId,
          idempotencyKey: entry.idempotencyKey,
          deviceId,
          attemptedAt: entry.createdAt ?? new Date().toISOString(),
        };
        const remoteValue: Record<string, unknown> = session
          ? {
              tableId,
              tableLabel: table?.label ?? null,
              tableStatus: table?.status ?? "seated",
              sessionId: session.id,
              sessionStatus: session.status,
              covers: session.covers,
              serverId: session.server_id,
              openedAt: toIso(session.opened_at),
              winner: "first_write",
            }
          : {
              tableId,
              tableLabel: table?.label ?? null,
              tableStatus: table?.status ?? null,
              sessionId: null,
              winner: "server_state",
            };
        const recorded = await this.insertConflict(client, {
          tenantId: actor.tenantId,
          venueId,
          entity: "table_seat",
          entityId: tableId,
          aggregateType: "table",
          idempotencyKey: entry.idempotencyKey,
          localValue,
          remoteValue,
          details: {
            code: fieldCode,
            eventType: entry.eventType,
            resolutionRule: "first_write_wins",
            message: detail,
          },
          meta,
        });
        const conflictResult = resultWith(entry.idempotencyKey, {
          status: "conflict",
          code: "sync_conflict",
          detail,
          conflictId: recorded.conflictId,
          retryable: false,
          result: { localValue, remoteValue },
        });
        await client.query(
          `update sync_outbox
           set status = 'conflict', last_error = $2, response = $3::jsonb, updated_at = now()
           where id = $1 and venue_id = $4`,
          [rowId, fieldCode, JSON.stringify(conflictResult), venueId],
        );
        return { conflictId: recorded.conflictId, localValue, remoteValue };
      },
    );
  }

  private async recordIdempotencyConflict(
    actor: Actor,
    venueId: string,
    rowId: string,
    entry: SyncEntryInput,
    code: string,
    detail: string,
    meta: RequestMeta,
  ): Promise<{
    conflictId: string;
    localValue: Record<string, unknown>;
    remoteValue: Record<string, unknown>;
  }> {
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const existing = await client.query<{
          payload: Record<string, unknown>;
          status: string;
        }>(
          `select payload, status from sync_outbox
           where venue_id = $1 and idempotency_key = $2
           limit 1`,
          [venueId, entry.idempotencyKey],
        );
        const existingRow = existing.rows[0];
        const remoteValue = {
          payload: existingRow ? parseDbJson(existingRow.payload) : null,
          status: existingRow?.status ?? null,
        };
        const recorded = await this.insertConflict(client, {
          tenantId: actor.tenantId,
          venueId,
          entity: "idempotency",
          entityId: entry.aggregateId,
          aggregateType: entry.aggregateType,
          idempotencyKey: entry.idempotencyKey,
          localValue: entry.payload,
          remoteValue,
          details: { code, eventType: entry.eventType, message: detail },
          meta,
        });
        const conflictResult = resultWith(entry.idempotencyKey, {
          status: "conflict",
          code,
          detail,
          conflictId: recorded.conflictId,
          retryable: false,
          result: { localValue: entry.payload, remoteValue },
        });
        await client.query(
          `update sync_outbox
           set status = 'conflict', last_error = $2, response = $3::jsonb, updated_at = now()
           where id = $1 and venue_id = $4`,
          [rowId, code, JSON.stringify(conflictResult), venueId],
        );
        return { conflictId: recorded.conflictId, localValue: entry.payload, remoteValue };
      },
    );
  }

  private async insertConflict(
    client: PoolClient,
    input: {
      tenantId: string;
      venueId: string;
      entity: string;
      entityId: string | null;
      aggregateType: string | null;
      idempotencyKey: string | null;
      localValue: Record<string, unknown>;
      remoteValue: Record<string, unknown>;
      details: Record<string, unknown>;
      meta: RequestMeta;
    },
  ): Promise<{
    conflictId: string;
    localValue: Record<string, unknown>;
    remoteValue: Record<string, unknown>;
  }> {
    const conflictId = newId("scf");
    await client.query(
      `insert into sync_conflict
         (id, tenant_id, venue_id, entity, entity_id, aggregate_type, idempotency_key,
          local_value, remote_value, details)
       values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb)`,
      [
        conflictId,
        input.tenantId,
        input.venueId,
        input.entity,
        input.entityId,
        input.aggregateType,
        input.idempotencyKey,
        JSON.stringify(input.localValue),
        JSON.stringify(input.remoteValue),
        JSON.stringify(input.details),
      ],
    );
    await appendAudit(client, {
      tenantId: input.tenantId,
      venueId: input.venueId,
      actorId: null,
      action: "sync.conflict.created",
      entity: "sync_conflict",
      entityId: conflictId,
      after: {
        entity: input.entity,
        entityId: input.entityId,
        aggregateType: input.aggregateType,
        idempotencyKey: input.idempotencyKey,
        details: input.details,
      },
      meta: input.meta,
    });
    return {
      conflictId,
      localValue: input.localValue,
      remoteValue: input.remoteValue,
    };
  }

  private async publishConflict(
    actor: Actor,
    venueId: string,
    meta: RequestMeta,
    action: "created" | "resolved",
    conflictId: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    try {
      await this.realtime.publish({
        type: "sync.conflict",
        tenantId: actor.tenantId,
        venueId,
        aggregateId: conflictId,
        actorId: actor.userId,
        traceId: meta.traceId,
        idempotencyKey: `sync.conflict:${action}:${conflictId}`,
        payload: { action, conflictId, ...payload },
      });
    } catch {
      // Realtime fan-out is best-effort; the conflict row + audit are authoritative.
    }
  }
}
