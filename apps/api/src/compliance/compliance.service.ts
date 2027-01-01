import { randomUUID } from "node:crypto";
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import {
  COMPLIANCE_PIA,
  COMPLIANCE_PRIVACY_NOTICE_VERSION,
  COMPLIANCE_PRIVACY_OFFICER,
  COMPLIANCE_SUBPROCESSORS,
  COMPLIANCE_TIP_POLICY,
  evaluateGuestRetention,
  type GuestRetentionDecision,
  type GuestRetentionReason,
  hasPermission,
  RETENTION_POLICY,
  RETENTION_SCHEDULE,
} from "@vif/domain";
import type { PoolClient } from "pg";
import { appendAudit } from "../audit/audit.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { API_CONFIG } from "../config/config.module.js";
import { DatabaseService } from "../database/database.service.js";
import type { ApiConfig } from "../env.js";
import { ProblemException } from "../problem.js";
import type { RetentionRunInput } from "./compliance.js";

interface CandidateRow {
  id: string;
  created_at: Date;
  deletion_requested_at: Date | null;
  legal_hold: boolean;
  last_activity_at: Date;
  has_open_activity: boolean;
}

interface EvaluatedCandidate {
  guestId: string;
  decision: GuestRetentionDecision;
}

type RetentionCounts = Record<
  | "scanned"
  | "anonymized"
  | "deletionRequested"
  | "inactive24Months"
  | "skippedLegalHold"
  | "skippedOpenActivity"
  | "skippedActive"
  | "expiredExportsDeleted",
  number
>;

export interface RetentionRunSummary {
  runId: string | null;
  tenantId: string;
  asOf: string;
  performedAt: string;
  dryRun: boolean;
  summary: RetentionCounts;
  /** Present on dry runs when expired exports would be purged. */
  expiredExportsEligible?: number;
}

interface AuditRunRow {
  id: string;
  actor_id: string | null;
  after: Record<string, unknown> | null;
  created_at: Date;
}

@Injectable()
export class ComplianceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("ComplianceService");
  private retentionTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
  ) {}

  onModuleInit(): void {
    const hours = this.config.compliance.retentionIntervalHours;
    if (hours <= 0 || process.env.NODE_ENV === "test") {
      return;
    }
    this.retentionTimer = setInterval(
      () => {
        void this.runScheduledRetention().catch((error: unknown) => {
          this.logger.error(
            { err: error instanceof Error ? error.message : String(error) },
            "compliance.retention_scheduled_failed",
          );
        });
      },
      hours * 60 * 60 * 1000,
    );
    this.retentionTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.retentionTimer) {
      clearInterval(this.retentionTimer);
      this.retentionTimer = null;
    }
  }

  async getStatus(
    actor: Actor,
    tenantId: string,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.policies.assertTenant(actor, tenantId, meta);
    await this.policies.assert(actor, "view_audit_log", { readOnly: true }, meta);
    const now = new Date();
    return this.database.withAppContext({ tenantId, userId: actor.userId }, async (client) => {
      const tenantResult = await client.query<{ id: string; name: string }>(
        "select id, name from tenant where id = $1",
        [tenantId],
      );
      const tenant = tenantResult.rows[0];
      if (!tenant) {
        throw new ProblemException("not_found", { detail: "Tenant not found." });
      }
      const guestCounts = await client.query<{
        total_guests: number;
        anonymized_guests: number;
        legal_hold_guests: number;
        deletion_requested_guests: number;
      }>(
        `select
             count(*)::int as total_guests,
             count(*) filter (where anonymized_at is not null)::int as anonymized_guests,
             count(*) filter (where anonymized_at is null and merged_into_id is null and legal_hold)::int
               as legal_hold_guests,
             count(*) filter (where anonymized_at is null and deletion_requested_at is not null)::int
               as deletion_requested_guests
           from guest`,
      );
      const candidates = await this.loadCandidates(client, tenantId);
      const decisions = this.evaluateCandidates(candidates, now);
      const eligible = decisions.filter((entry) => entry.decision.action === "anonymize");
      const expiredExports = await client.query<{ count: number }>(
        "select count(*)::int as count from guest_export where expires_at <= $1",
        [now],
      );
      const lastRunResult = await client.query<AuditRunRow>(
        `select id, actor_id, after, created_at
           from audit_event
           where action = 'compliance.retention_run'
           order by created_at desc, id desc
           limit 1`,
      );
      const lastRun = lastRunResult.rows[0];
      const counts = guestCounts.rows[0] ?? {
        total_guests: 0,
        anonymized_guests: 0,
        legal_hold_guests: 0,
        deletion_requested_guests: 0,
      };
      return {
        tenant: { id: tenant.id, name: tenant.name },
        privacyNoticeVersion: COMPLIANCE_PRIVACY_NOTICE_VERSION,
        privacyOfficer: COMPLIANCE_PRIVACY_OFFICER,
        pia: COMPLIANCE_PIA,
        retentionPolicy: RETENTION_POLICY,
        retentionSchedule: RETENTION_SCHEDULE,
        subprocessors: COMPLIANCE_SUBPROCESSORS,
        tipPolicy: COMPLIANCE_TIP_POLICY,
        consent: {
          channels: ["email", "sms"],
          purposes: ["transactional", "marketing"],
          marketingRequiresExpressConsent: true,
          noticeVersion: COMPLIANCE_PRIVACY_NOTICE_VERSION,
        },
        counts: {
          totalGuests: counts.total_guests,
          anonymizedGuests: counts.anonymized_guests,
          legalHoldGuests: counts.legal_hold_guests,
          deletionRequestedGuests: counts.deletion_requested_guests,
          openActivityGuests: decisions.filter((entry) => entry.decision.reason === "open_activity")
            .length,
          eligibleForRetention: eligible.length,
          eligibleInactive: eligible.filter(
            (entry) => entry.decision.reason === "inactive_24_months",
          ).length,
          eligibleDeletionRequested: eligible.filter(
            (entry) => entry.decision.reason === "deletion_requested",
          ).length,
          expiredExports: expiredExports.rows[0]?.count ?? 0,
        },
        lastRun: lastRun
          ? {
              id: lastRun.id,
              actorId: lastRun.actor_id,
              summary: lastRun.after,
              createdAt: new Date(lastRun.created_at).toISOString(),
            }
          : null,
        canRunRetention: hasPermission(actor.roles, "export_anonymize_guest_data"),
        serverTime: now.toISOString(),
      };
    });
  }

  async runRetention(
    actor: Actor,
    tenantId: string,
    input: RetentionRunInput,
    meta: RequestMeta,
  ): Promise<RetentionRunSummary> {
    await this.policies.assertTenant(actor, tenantId, meta);
    await this.policies.assert(actor, "export_anonymize_guest_data", {}, meta);
    return this.executeRetention({
      tenantId,
      actorId: actor.userId,
      meta,
      input,
    });
  }

  /**
   * Daily scheduler hook: runs tenant-scoped retention for every tenant.
   * An optional tenant list scopes a manual/scheduled replay (used by tests).
   */
  async runScheduledRetention(tenantIds?: ReadonlyArray<string>): Promise<void> {
    const tenants =
      tenantIds && tenantIds.length > 0
        ? tenantIds.map((id) => ({ id }))
        : await this.database.query<{ id: string }>("select id from tenant order by id");
    for (const tenant of tenants) {
      const meta: RequestMeta = {
        ip: null,
        device: "retention-scheduler",
        traceId: `retention-${randomUUID()}`,
      };
      try {
        const result = await this.executeRetention({
          tenantId: tenant.id,
          actorId: null,
          meta,
          input: { dryRun: false },
        });
        this.logger.log(
          {
            tenant_id: tenant.id,
            run_id: result.runId,
            scanned: result.summary.scanned,
            anonymized: result.summary.anonymized,
            expired_exports_deleted: result.summary.expiredExportsDeleted,
          },
          "compliance.retention_scheduled",
        );
      } catch (error) {
        this.logger.error(
          {
            tenant_id: tenant.id,
            err: error instanceof Error ? error.message : String(error),
          },
          "compliance.retention_scheduled_failed",
        );
      }
    }
  }

  private async executeRetention(params: {
    tenantId: string;
    actorId: string | null;
    meta: RequestMeta;
    input: RetentionRunInput;
  }): Promise<RetentionRunSummary> {
    const performedAt = new Date();
    const asOf = params.input.asOf ? new Date(params.input.asOf) : performedAt;
    if (Number.isNaN(asOf.getTime())) {
      throw new ProblemException("validation", {
        detail: "Retention asOf must be a valid ISO-8601 datetime.",
      });
    }
    const dryRun = params.input.dryRun === true;
    return this.database.withAppContext(
      { tenantId: params.tenantId, ...(params.actorId ? { userId: params.actorId } : {}) },
      async (client) => {
        await client.query("select pg_advisory_xact_lock(hashtext($1))", [
          `compliance_retention:${params.tenantId}`,
        ]);
        const candidates = await this.loadCandidates(client, params.tenantId);
        const decisions = this.evaluateCandidates(candidates, asOf);
        const summary: RetentionCounts = {
          scanned: decisions.length,
          anonymized: 0,
          deletionRequested: 0,
          inactive24Months: 0,
          skippedLegalHold: 0,
          skippedOpenActivity: 0,
          skippedActive: 0,
          expiredExportsDeleted: 0,
        };
        for (const entry of decisions) {
          if (entry.decision.action === "anonymize") {
            summary.anonymized += 1;
            if (entry.decision.reason === "deletion_requested") {
              summary.deletionRequested += 1;
            } else {
              summary.inactive24Months += 1;
            }
          } else if (entry.decision.reason === "legal_hold") {
            summary.skippedLegalHold += 1;
          } else if (entry.decision.reason === "open_activity") {
            summary.skippedOpenActivity += 1;
          } else {
            summary.skippedActive += 1;
          }
        }

        const expiredExportCount = await client.query<{ count: number }>(
          "select count(*)::int as count from guest_export where expires_at <= $1",
          [asOf],
        );
        if (dryRun) {
          summary.expiredExportsDeleted = 0;
          const eligible = expiredExportCount.rows[0]?.count ?? 0;
          return {
            runId: null,
            tenantId: params.tenantId,
            asOf: asOf.toISOString(),
            performedAt: performedAt.toISOString(),
            dryRun: true,
            summary,
            ...(eligible > 0 ? { expiredExportsEligible: eligible } : {}),
          };
        }

        const runId = `ret_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
        for (const entry of decisions) {
          if (entry.decision.action !== "anonymize") {
            continue;
          }
          await this.anonymizeFromRetention(client, {
            tenantId: params.tenantId,
            guestId: entry.guestId,
            reason: entry.decision.reason as GuestRetentionReason,
            runId,
            actorId: params.actorId,
            meta: params.meta,
            anonymizedAt: performedAt,
          });
        }
        const deleted = await client.query(
          "delete from guest_export where expires_at <= $1 returning id",
          [asOf],
        );
        summary.expiredExportsDeleted = deleted.rowCount ?? 0;
        await appendAudit(client, {
          tenantId: params.tenantId,
          actorId: params.actorId,
          action: "compliance.retention_run",
          entity: "tenant",
          entityId: params.tenantId,
          after: {
            runId,
            asOf: asOf.toISOString(),
            dryRun: false,
            scheduled: params.actorId === null,
            ...summary,
          },
          meta: params.meta,
        });
        return {
          runId,
          tenantId: params.tenantId,
          asOf: asOf.toISOString(),
          performedAt: performedAt.toISOString(),
          dryRun: false,
          summary,
        };
      },
    );
  }

  private async loadCandidates(client: PoolClient, tenantId: string): Promise<CandidateRow[]> {
    const result = await client.query<CandidateRow>(
      `select
         g.id,
         g.created_at,
         g.deletion_requested_at,
         g.legal_hold,
         greatest(
           g.created_at,
           coalesce((select max(r.start_at) from reservation r where r.guest_id = g.id), g.created_at),
           coalesce((select max(ts.opened_at) from table_session ts where ts.guest_id = g.id), g.created_at),
           coalesce((select max(w.created_at) from waitlist_entry w where w.guest_id = g.id), g.created_at)
         ) as last_activity_at,
         (
           exists(
             select 1 from reservation r
             where r.guest_id = g.id and r.status in ('pending', 'confirmed', 'seated')
           )
           or exists(
             select 1 from table_session ts
             where ts.guest_id = g.id and ts.status = 'open'
           )
           or exists(
             select 1 from waitlist_entry w
             where w.guest_id = g.id and w.status in ('waiting', 'called')
           )
         ) as has_open_activity
       from guest g
       where g.tenant_id = $1
         and g.merged_into_id is null
         and g.deleted_at is null
         and g.anonymized_at is null
       order by g.created_at asc, g.id asc`,
      [tenantId],
    );
    return result.rows;
  }

  private evaluateCandidates(candidates: CandidateRow[], asOf: Date): EvaluatedCandidate[] {
    return candidates.map((candidate) => ({
      guestId: candidate.id,
      decision: evaluateGuestRetention(
        {
          createdAt: candidate.created_at,
          lastActivityAt: candidate.last_activity_at,
          deletionRequestedAt: candidate.deletion_requested_at,
          legalHold: candidate.legal_hold,
          hasOpenActivity: candidate.has_open_activity,
        },
        asOf,
      ),
    }));
  }

  private async anonymizeFromRetention(
    client: PoolClient,
    input: {
      tenantId: string;
      guestId: string;
      reason: GuestRetentionReason;
      runId: string;
      actorId: string | null;
      meta: RequestMeta;
      anonymizedAt: Date;
    },
  ): Promise<void> {
    const preserved = await client.query<{
      reservations: number;
      sessions: number;
      closed_checks: number;
      deletion_requested_at: Date | null;
    }>(
      `select
         (select count(*)::int from reservation where guest_id = $1) as reservations,
         (select count(*)::int from table_session where guest_id = $1) as sessions,
         (select count(*)::int from "check" c
            join "order" o on o.id = c.order_id
            join table_session ts on ts.id = o.table_session_id
          where ts.guest_id = $1 and (c.status <> 'open' or c.closed_at is not null)) as closed_checks,
         (select deletion_requested_at from guest where id = $1) as deletion_requested_at`,
      [input.guestId],
    );
    const counts = preserved.rows[0] ?? {
      reservations: 0,
      sessions: 0,
      closed_checks: 0,
      deletion_requested_at: null,
    };
    await client.query("delete from guest_tag where guest_id = $1", [input.guestId]);
    await client.query("delete from guest_allergy where guest_id = $1", [input.guestId]);
    await client.query("delete from guest_consent where guest_id = $1", [input.guestId]);
    await client.query("delete from guest_export where guest_id = $1", [input.guestId]);
    await client.query(
      `update notification set payload = '{"redacted": true}'::jsonb where guest_id = $1`,
      [input.guestId],
    );
    await client.query(
      "update reservation set notes = null where guest_id = $1 and notes is not null",
      [input.guestId],
    );
    await client.query(
      `update guest
       set name = 'Invité anonymisé', phone = null, email = null, notes = null, vip = false,
           locale = 'fr-CA', deletion_requested_at = null, legal_hold = false,
           legal_hold_reason = null, legal_hold_at = null, anonymized_at = $2,
           updated_at = $2
       where id = $1`,
      [input.guestId, input.anonymizedAt],
    );
    await appendAudit(client, {
      tenantId: input.tenantId,
      actorId: input.actorId,
      action: "guest.anonymized",
      entity: "guest",
      entityId: input.guestId,
      before: {
        anonymized: false,
        deletionRequested: Boolean(counts.deletion_requested_at),
      },
      after: {
        guestId: input.guestId,
        anonymized: true,
        anonymizedAt: input.anonymizedAt.toISOString(),
        reason: input.reason,
        source: input.actorId ? "retention_job" : "retention_scheduler",
        retentionRunId: input.runId,
        previousDeletionRequest: Boolean(counts.deletion_requested_at),
        preservedReservations: counts.reservations,
        preservedSessions: counts.sessions,
        preservedClosedChecks: counts.closed_checks,
      },
      meta: input.meta,
    });
  }
}
