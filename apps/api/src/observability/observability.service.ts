import { randomUUID } from "node:crypto";
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import {
  type AlertEvaluation,
  type AlertMetricsInput,
  evaluateAlerts as evaluateAlertRules,
  evaluateApiHealth,
  evaluateHubHealth,
  evaluateKdsHealth,
  evaluatePaymentsHealth,
  evaluateSyncHealth,
  LOG_BUNDLE_POLICY,
  OBSERVABILITY_THRESHOLDS,
  overallHealth,
  sanitizeLogBundle,
  sanitizeLogEntry,
} from "@vif/domain";
import { appendAudit } from "../audit/audit.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { API_CONFIG } from "../config/config.module.js";
import { DatabaseService } from "../database/database.service.js";
import type { ApiConfig } from "../env.js";
import { RealtimeService } from "../realtime/realtime.service.js";
import { RedisService } from "../redis/redis.service.js";
import { recentApiLogs } from "./log-buffer.js";
import type {
  AlertEvaluationResult,
  HubComponentHealth,
  HubHeartbeatInput,
  ObservabilityComponents,
  ObservabilityDiagnostics,
  ObservabilityOverview,
  PublicStatusResponse,
} from "./observability.js";

interface ApiRequestStats {
  requestCount: number;
  errorRatePct: number;
  p95Ms: number;
}

interface SyncRow {
  pending_count: number;
  failed_count: number;
  dlq_count: number;
  lag_seconds: number;
  last_sync_at: Date | string | null;
}

interface KdsRow {
  active_tickets: number;
  late_tickets: number;
  oldest_minutes: number;
}

interface PaymentTerminalRow {
  terminal_count: number;
  unhealthy_terminals: number;
  offline_terminals: number;
}

interface PaymentIntentRow {
  intents: number;
  failures: number;
}

interface HubHeartbeatRow {
  instance_id: string;
  instance_name: string | null;
  version: string | null;
  status: "ok" | "degraded" | "offline" | "unknown";
  sync_lag_ms: number;
  checks: Record<string, unknown> | null;
  last_seen_at: Date | string;
}

interface ComputedMetrics {
  now: Date;
  components: ObservabilityComponents;
  alertInput: AlertMetricsInput;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function requestStats(now: Date): ApiRequestStats {
  const cutoff = now.getTime() - 5 * 60 * 1000;
  const completed = recentApiLogs.snapshot().filter((entry) => {
    if (entry.msg !== "request.completed" || typeof entry.status_code !== "number") {
      return false;
    }
    const time = typeof entry.time === "string" ? Date.parse(entry.time) : Number.NaN;
    return Number.isFinite(time) && time >= cutoff;
  });
  const requestCount = completed.length;
  const errors = completed.filter((entry) => Number(entry.status_code) >= 500).length;
  const durations = completed
    .map((entry) => Number(entry.duration_ms))
    .filter((value) => Number.isFinite(value))
    .sort((left, right) => left - right);
  const p95 =
    durations.length === 0
      ? 0
      : (durations[Math.min(durations.length - 1, Math.ceil(durations.length * 0.95) - 1)] ?? 0);
  return {
    requestCount,
    errorRatePct: requestCount === 0 ? 0 : round2((errors / requestCount) * 100),
    p95Ms: round2(p95),
  };
}

function sanitizeDiagnostics<T extends Record<string, unknown>>(value: T): T {
  return sanitizeLogEntry(value) as T;
}

@Injectable()
export class ObservabilityService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("ObservabilityService");
  private alertTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
    @Inject(PolicyService) private readonly policies: PolicyService,
  ) {}

  onModuleInit(): void {
    const intervalSeconds = this.config.observability.alertIntervalSeconds;
    if (process.env.NODE_ENV === "test" || intervalSeconds <= 0) {
      return;
    }
    this.alertTimer = setInterval(() => {
      void this.runScheduledEvaluation();
    }, intervalSeconds * 1000);
    this.alertTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.alertTimer) {
      clearInterval(this.alertTimer);
      this.alertTimer = null;
    }
  }

  private async runScheduledEvaluation(): Promise<void> {
    try {
      const venues = await this.database.query<{ id: string; tenant_id: string }>(
        "select id, tenant_id from venue order by id",
      );
      for (const venue of venues) {
        try {
          const metrics = await this.computeVenueMetrics(venue.tenant_id, venue.id);
          const evaluations = evaluateAlertRules(metrics.alertInput);
          await this.persistAlertEvaluation(venue.tenant_id, venue.id, evaluations, {
            actorId: null,
            meta: null,
          });
        } catch (error) {
          this.logger.warn(
            `observability alert evaluation failed for ${venue.id}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }
      }
    } catch (error) {
      this.logger.warn(
        `observability scheduled evaluation failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async computeVenueMetrics(
    tenantId: string,
    venueId: string,
    now: Date = new Date(),
  ): Promise<ComputedMetrics> {
    const [databaseCheck, redisCheck] = await Promise.all([
      this.database.ping(),
      this.redis.ping(),
    ]);

    const row = await this.database.withAppContext({ tenantId }, async (client) => {
      const syncResult = await client.query<SyncRow>(
        `select
           count(*) filter (where status in ('pending', 'sending', 'failed'))::int as pending_count,
           count(*) filter (where status = 'failed')::int as failed_count,
           count(*) filter (where status = 'dlq')::int as dlq_count,
           coalesce(
             extract(epoch from (
               now() - min(created_at) filter (where status in ('pending', 'sending', 'failed'))
             ))::int,
             0
           ) as lag_seconds,
           max(synced_at) as last_sync_at
         from sync_outbox
         where venue_id = $1 and origin in ('client', 'worker')`,
        [venueId],
      );
      const conflictResult = await client.query<{ count: number }>(
        `select count(*)::int as count
         from sync_conflict
         where venue_id = $1 and resolution is null`,
        [venueId],
      );
      const kdsResult = await client.query<KdsRow>(
        `select
           count(*) filter (where status = 'fired')::int as active_tickets,
           count(*) filter (
             where status = 'fired'
               and fired_at <= now() - ($2::int * interval '1 minute')
           )::int as late_tickets,
           coalesce(
             max(extract(epoch from (now() - fired_at)) / 60)
               filter (where status = 'fired'),
             0
           )::int as oldest_minutes
         from kds_ticket
         where venue_id = $1`,
        [venueId, OBSERVABILITY_THRESHOLDS.kdsLateMinutes],
      );
      const terminalResult = await client.query<PaymentTerminalRow>(
        `select
           count(*)::int as terminal_count,
           count(*) filter (
             where status <> 'paired' or health in ('degraded', 'offline')
           )::int as unhealthy_terminals,
           count(*) filter (
             where status <> 'paired' or health = 'offline'
           )::int as offline_terminals
         from payment_terminal
         where venue_id = $1`,
        [venueId],
      );
      const intentResult = await client.query<PaymentIntentRow>(
        `select
           count(*)::int as intents,
           count(*) filter (where status in ('declined', 'timeout', 'failed'))::int as failures
         from payment_intent
         where venue_id = $1
           and created_at >= now() - ($2::int * interval '1 minute')`,
        [venueId, OBSERVABILITY_THRESHOLDS.paymentFailureWindowMinutes],
      );
      const hubResult = await client.query<HubHeartbeatRow>(
        `select instance_id, instance_name, version, status, sync_lag_ms, checks, last_seen_at
         from ops_hub_heartbeat
         where venue_id = $1
         order by last_seen_at desc
         limit 1`,
        [venueId],
      );
      return {
        sync: syncResult.rows[0],
        conflicts: conflictResult.rows[0]?.count ?? 0,
        kds: kdsResult.rows[0],
        terminals: terminalResult.rows[0],
        intents: intentResult.rows[0],
        hub: hubResult.rows[0],
      };
    });

    const syncRow = row.sync ?? {
      pending_count: 0,
      failed_count: 0,
      dlq_count: 0,
      lag_seconds: 0,
      last_sync_at: null,
    };
    const lagSeconds = Math.max(0, Number(syncRow.lag_seconds ?? 0));
    const pendingCount = Number(syncRow.pending_count ?? 0);
    const failedCount = Number(syncRow.failed_count ?? 0);
    const dlqCount = Number(syncRow.dlq_count ?? 0);
    const openConflicts = Number(row.conflicts ?? 0);

    const kdsOnlineViewers = (() => {
      try {
        return this.realtime
          .presenceForVenue(venueId)
          .viewers.filter((viewer) => viewer.surface === "kds").length;
      } catch {
        return 0;
      }
    })();
    const activeTickets = Number(row.kds?.active_tickets ?? 0);
    const lateTickets = Number(row.kds?.late_tickets ?? 0);
    const oldestTicketMinutes = Math.max(0, Number(row.kds?.oldest_minutes ?? 0));
    const kdsOnline = kdsOnlineViewers > 0;

    const terminalCount = Number(row.terminals?.terminal_count ?? 0);
    const unhealthyTerminals = Number(row.terminals?.unhealthy_terminals ?? 0);
    const offlineTerminals = Number(row.terminals?.offline_terminals ?? 0);
    const intentsLastWindow = Number(row.intents?.intents ?? 0);
    const failuresLastWindow = Number(row.intents?.failures ?? 0);
    const failureRatePct =
      intentsLastWindow === 0 ? 0 : round2((failuresLastWindow / intentsLastWindow) * 100);

    let hubComponent: HubComponentHealth;
    if (!row.hub) {
      hubComponent = {
        status: "unknown",
        instanceId: null,
        instanceName: null,
        version: null,
        reportedStatus: "unknown",
        lastSeenAt: null,
        lastSeenSeconds: null,
        syncLagMs: 0,
        checks: {},
      };
    } else {
      const lastSeenMs = new Date(row.hub.last_seen_at).getTime();
      const lastSeenSeconds = Number.isFinite(lastSeenMs)
        ? Math.max(0, Math.floor((now.getTime() - lastSeenMs) / 1000))
        : null;
      const reportedStatus =
        row.hub.status === "ok" || row.hub.status === "degraded"
          ? row.hub.status
          : row.hub.status === "offline"
            ? "offline"
            : "unknown";
      const hubStatus = evaluateHubHealth({ status: reportedStatus, lastSeenSeconds });
      hubComponent = {
        status: hubStatus,
        instanceId: row.hub.instance_id,
        instanceName: row.hub.instance_name,
        version: row.hub.version,
        reportedStatus,
        lastSeenAt: toIso(row.hub.last_seen_at),
        lastSeenSeconds,
        syncLagMs: Number(row.hub.sync_lag_ms ?? 0),
        checks: row.hub.checks ?? {},
      };
    }

    const apiStats = requestStats(now);
    const apiStatus = evaluateApiHealth({
      databaseUp: databaseCheck.status === "up",
      redisUp: redisCheck.status === "up",
    });
    const syncStatus = evaluateSyncHealth({
      lagSeconds,
      dlqCount,
      failedCount,
      openConflicts,
    });
    const kdsStatus = evaluateKdsHealth({
      online: kdsOnline,
      activeTickets,
      lateTickets,
    });
    const paymentsStatus = evaluatePaymentsHealth({
      terminalCount,
      unhealthyTerminals,
      offlineTerminals,
      intentsLastWindow,
      failuresLastWindow,
    });
    const hubStatus = hubComponent.status;

    const components: ObservabilityComponents = {
      api: {
        status: apiStatus,
        database: databaseCheck,
        redis: redisCheck,
        requestCount: apiStats.requestCount,
        errorRatePct: apiStats.errorRatePct,
        p95Ms: apiStats.p95Ms,
        windowMinutes: 5,
      },
      sync: {
        status: syncStatus,
        pendingCount,
        failedCount,
        dlqCount,
        openConflicts,
        lagSeconds,
        lastSyncAt: toIso(syncRow.last_sync_at),
      },
      kds: {
        status: kdsStatus,
        online: kdsOnline,
        viewers: kdsOnlineViewers,
        activeTickets,
        lateTickets,
        oldestTicketMinutes,
        lateMinutes: OBSERVABILITY_THRESHOLDS.kdsLateMinutes,
      },
      payments: {
        status: paymentsStatus,
        terminalCount,
        unhealthyTerminals,
        offlineTerminals,
        intentsLastWindow,
        failuresLastWindow,
        failureRatePct,
        windowMinutes: OBSERVABILITY_THRESHOLDS.paymentFailureWindowMinutes,
      },
      hub: hubComponent,
    };

    const alertInput: AlertMetricsInput = {
      api: {
        healthy: apiStatus === "ok",
        requestCount: apiStats.requestCount,
        errorRatePct: apiStats.errorRatePct,
      },
      sync: {
        lagSeconds,
        pendingCount,
        dlqCount,
        openConflicts,
      },
      kds: {
        online: kdsOnline,
        activeTickets,
        lateTickets,
        oldestTicketMinutes,
      },
      payments: {
        intentsLastWindow,
        failuresLastWindow,
        offlineTerminals,
      },
      hub: {
        status: hubStatus === "down" ? "offline" : hubStatus,
        lastSeenSeconds: hubComponent.lastSeenSeconds,
      },
    };

    return { now, components, alertInput };
  }

  private async buildOverview(
    venueId: string,
    metrics: ComputedMetrics,
  ): Promise<{
    overview: ObservabilityOverview;
    evaluations: AlertEvaluation[];
  }> {
    const evaluations = evaluateAlertRules(metrics.alertInput);
    const fired = evaluations
      .filter((evaluation) => evaluation.fired)
      .map((evaluation) => ({ ...evaluation, firedAt: metrics.now.toISOString() }));
    const overview: ObservabilityOverview = {
      venueId,
      serverTime: metrics.now.toISOString(),
      overall: overallHealth([
        metrics.components.api.status,
        metrics.components.sync.status,
        metrics.components.kds.status,
        metrics.components.payments.status,
        metrics.components.hub.status,
      ]),
      environment: this.config.observability.environment,
      release: this.config.observability.release,
      uptimeSeconds: Math.round(process.uptime()),
      components: metrics.components,
      alerts: fired,
    };
    return { overview, evaluations };
  }

  private async assertReadAccess(actor: Actor, venueId: string, meta: RequestMeta): Promise<void> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "view_observability", { readOnly: true }, meta, { venueId });
  }

  async getOverview(
    actor: Actor,
    venueId: string,
    meta: RequestMeta,
  ): Promise<ObservabilityOverview> {
    await this.assertReadAccess(actor, venueId, meta);
    const metrics = await this.computeVenueMetrics(actor.tenantId, venueId);
    const { overview } = await this.buildOverview(venueId, metrics);
    return overview;
  }

  async getDiagnostics(
    actor: Actor,
    venueId: string,
    meta: RequestMeta,
  ): Promise<ObservabilityDiagnostics> {
    await this.assertReadAccess(actor, venueId, meta);
    const metrics = await this.computeVenueMetrics(actor.tenantId, venueId);
    const { overview } = await this.buildOverview(venueId, metrics);
    const diagnostics: ObservabilityDiagnostics = {
      ...overview,
      service: this.config.observability.serviceName,
      nodeVersion: process.version,
      logBufferSize: recentApiLogs.size(),
      thresholds: { ...OBSERVABILITY_THRESHOLDS },
      redactionPolicy: LOG_BUNDLE_POLICY,
      supportRunbook: "docs/support-runbook.md",
    };
    return sanitizeDiagnostics(
      diagnostics as unknown as Record<string, unknown>,
    ) as unknown as ObservabilityDiagnostics;
  }

  async getLogBundle(
    actor: Actor,
    venueId: string,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertReadAccess(actor, venueId, meta);
    await this.policies.assert(actor, "manage_observability", {}, meta, { venueId });
    const metrics = await this.computeVenueMetrics(actor.tenantId, venueId);
    const { overview } = await this.buildOverview(venueId, metrics);
    const diagnostics = sanitizeDiagnostics({
      venueId: overview.venueId,
      serverTime: overview.serverTime,
      overall: overview.overall,
      environment: overview.environment,
      release: overview.release,
      uptimeSeconds: overview.uptimeSeconds,
      components: overview.components,
      alerts: overview.alerts,
      service: this.config.observability.serviceName,
      nodeVersion: process.version,
      logBufferSize: recentApiLogs.size(),
      thresholds: { ...OBSERVABILITY_THRESHOLDS },
      redactionPolicy: LOG_BUNDLE_POLICY,
      supportRunbook: "docs/support-runbook.md",
    } as unknown as Record<string, unknown>);
    const scopedLogs = recentApiLogs
      .snapshot()
      .filter((entry) => {
        if (entry.tenant_id !== actor.tenantId) {
          return false;
        }
        const entryVenue = entry.venue_id;
        return entryVenue === venueId || entryVenue === null || entryVenue === undefined;
      })
      .slice(-200);
    const logs = sanitizeLogBundle(scopedLogs);
    return {
      bundleVersion: 1,
      policy: LOG_BUNDLE_POLICY,
      generatedAt: metrics.now.toISOString(),
      environment: overview.environment,
      release: overview.release,
      venueId,
      redaction: {
        secrets: true,
        pii: true,
        policy: LOG_BUNDLE_POLICY,
      },
      diagnostics,
      logCount: logs.length,
      logs,
    };
  }

  private async persistAlertEvaluation(
    tenantId: string,
    venueId: string,
    evaluations: AlertEvaluation[],
    options: { actorId?: string | null; meta?: RequestMeta | null },
  ): Promise<{ fired: Array<AlertEvaluation & { firedAt: string }>; resolvedRuleIds: string[] }> {
    const now = new Date();
    const firedAt = now.toISOString();
    const result = await this.database.withAppContext({ tenantId }, async (client) => {
      const existingResult = await client.query<{ rule_id: string; status: string }>(
        "select rule_id, status from ops_alert where venue_id = $1",
        [venueId],
      );
      const previous = new Map(existingResult.rows.map((row) => [row.rule_id, row.status]));
      const fired = evaluations.filter((evaluation) => evaluation.fired);
      const resolvedRuleIds: string[] = [];
      for (const evaluation of fired) {
        const priorStatus = previous.get(evaluation.ruleId);
        await client.query(
          `insert into ops_alert
               (id, tenant_id, venue_id, rule_id, severity, status, value, threshold, metrics,
                occurrences, first_fired_at, last_fired_at, resolved_at, created_at, updated_at)
             values ($1, $2, $3, $4, $5, 'fired', $6, $7, $8::jsonb, 1, $9, $9, null, $9, $9)
             on conflict (venue_id, rule_id) do update set
               severity = excluded.severity,
               status = 'fired',
               value = excluded.value,
               threshold = excluded.threshold,
               metrics = excluded.metrics,
               occurrences = case
                 when ops_alert.status = 'resolved' then ops_alert.occurrences + 1
                 else ops_alert.occurrences
               end,
               first_fired_at = case
                 when ops_alert.status = 'resolved' then excluded.first_fired_at
                 else ops_alert.first_fired_at
               end,
               last_fired_at = excluded.last_fired_at,
               resolved_at = null,
               updated_at = excluded.updated_at`,
          [
            `alert_${randomUUID()}`,
            tenantId,
            venueId,
            evaluation.ruleId,
            evaluation.severity,
            Math.round(evaluation.value),
            Math.round(evaluation.threshold),
            JSON.stringify({
              component: evaluation.component,
              value: evaluation.value,
              threshold: evaluation.threshold,
            }),
            now,
          ],
        );
        if (priorStatus !== "fired") {
          await appendAudit(client, {
            tenantId,
            venueId,
            actorId: options.actorId ?? null,
            action: "observability.alert.fired",
            entity: "ops_alert",
            entityId: `${venueId}:${evaluation.ruleId}`,
            after: {
              ruleId: evaluation.ruleId,
              severity: evaluation.severity,
              value: Math.round(evaluation.value),
              threshold: Math.round(evaluation.threshold),
            },
            ...(options.meta ? { meta: options.meta } : {}),
          });
        }
      }
      for (const evaluation of evaluations) {
        if (evaluation.fired || previous.get(evaluation.ruleId) !== "fired") {
          continue;
        }
        await client.query(
          `update ops_alert
             set status = 'resolved', resolved_at = $3, updated_at = $3
             where venue_id = $1 and rule_id = $2`,
          [venueId, evaluation.ruleId, now],
        );
        resolvedRuleIds.push(evaluation.ruleId);
        await appendAudit(client, {
          tenantId,
          venueId,
          actorId: options.actorId ?? null,
          action: "observability.alert.resolved",
          entity: "ops_alert",
          entityId: `${venueId}:${evaluation.ruleId}`,
          after: { ruleId: evaluation.ruleId },
          ...(options.meta ? { meta: options.meta } : {}),
        });
      }
      return { fired, resolvedRuleIds };
    });
    return {
      fired: result.fired.map((evaluation) => ({ ...evaluation, firedAt })),
      resolvedRuleIds: result.resolvedRuleIds,
    };
  }

  async evaluateAlerts(
    actor: Actor,
    venueId: string,
    meta: RequestMeta,
  ): Promise<AlertEvaluationResult> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "manage_observability", {}, meta, { venueId });
    const metrics = await this.computeVenueMetrics(actor.tenantId, venueId);
    const evaluations = evaluateAlertRules(metrics.alertInput);
    const persisted = await this.persistAlertEvaluation(actor.tenantId, venueId, evaluations, {
      actorId: actor.userId,
      meta,
    });
    return {
      venueId,
      evaluatedAt: metrics.now.toISOString(),
      alerts: persisted.fired,
      resolvedRuleIds: persisted.resolvedRuleIds,
      persisted: true,
    };
  }

  async recordHubHeartbeat(
    actor: Actor,
    venueId: string,
    input: HubHeartbeatInput,
    meta: RequestMeta,
  ): Promise<{ venueId: string; instanceId: string; recordedAt: string }> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    const now = new Date();
    await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await client.query(
          `insert into ops_hub_heartbeat
             (id, tenant_id, venue_id, instance_id, instance_name, version, status,
              sync_lag_ms, checks, reported_at, last_seen_at, created_at, updated_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $10, $10, $10)
           on conflict (venue_id, instance_id) do update set
             instance_name = excluded.instance_name,
             version = excluded.version,
             status = excluded.status,
             sync_lag_ms = excluded.sync_lag_ms,
             checks = excluded.checks,
             reported_at = excluded.reported_at,
             last_seen_at = excluded.last_seen_at,
             updated_at = excluded.updated_at`,
          [
            `hubh_${randomUUID()}`,
            actor.tenantId,
            venueId,
            input.instanceId,
            input.instanceName ?? null,
            input.version ?? null,
            input.status,
            input.syncLagMs ?? 0,
            JSON.stringify(input.checks ?? {}),
            now,
          ],
        );
      },
    );
    return { venueId, instanceId: input.instanceId, recordedAt: now.toISOString() };
  }

  async getPublicStatus(): Promise<PublicStatusResponse> {
    const now = new Date();
    const venueId = this.config.observability.statusVenueId;
    try {
      const venues = await this.database.query<{ tenant_id: string }>(
        "select tenant_id from venue where id = $1",
        [venueId],
      );
      const tenantId = venues[0]?.tenant_id;
      if (!tenantId) {
        throw new Error("public status venue not configured");
      }
      const metrics = await this.computeVenueMetrics(tenantId, venueId, now);
      const { overview } = await this.buildOverview(venueId, metrics);
      return {
        status: overview.overall,
        updatedAt: overview.serverTime,
        components: {
          api: { status: overview.components.api.status },
          sync: { status: overview.components.sync.status },
          kds: { status: overview.components.kds.status },
          payments: { status: overview.components.payments.status },
          hub: { status: overview.components.hub.status },
        },
        alerts: overview.alerts.map((alert) => ({
          ruleId: alert.ruleId,
          severity: alert.severity,
        })),
        supportPath: "/support",
        redactionPolicy: LOG_BUNDLE_POLICY,
      };
    } catch {
      const [databaseCheck, redisCheck] = await Promise.all([
        this.database.ping(),
        this.redis.ping(),
      ]);
      const apiStatus = evaluateApiHealth({
        databaseUp: databaseCheck.status === "up",
        redisUp: redisCheck.status === "up",
      });
      return {
        status: apiStatus === "ok" ? "unknown" : apiStatus,
        updatedAt: now.toISOString(),
        components: {
          api: { status: apiStatus },
          sync: { status: "unknown" },
          kds: { status: "unknown" },
          payments: { status: "unknown" },
          hub: { status: "unknown" },
        },
        alerts: [],
        supportPath: "/support",
        redactionPolicy: LOG_BUNDLE_POLICY,
      };
    }
  }
}
