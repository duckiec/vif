import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  buildClosePayments,
  buildCloseSnapshot,
  buildQuickBooksCloseExport,
  type CloseRefundSummary,
  type CloseSalesSummary,
  type CloseSnapshot,
  closePaymentKind,
  hasPermission,
  isCloseVarianceExplained,
  normalizeVarianceReason,
  serviceDateForInstant,
  serviceDayBounds,
  stableStringify,
} from "@vif/domain";
import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
  INTEGRATION_RETRY_POLICY,
  integrationFailureOutcome,
  QuickBooksAuthError,
  type QuickBooksClient,
  type QuickBooksCredentials,
  type QuickBooksDailyCloseRequest,
  QuickBooksSandboxClient,
  QuickBooksUnavailableError,
} from "@vif/integrations";
import type { PoolClient } from "pg";
import { appendAudit } from "../audit/audit.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { API_CONFIG } from "../config/config.module.js";
import { DatabaseService } from "../database/database.service.js";
import type { ApiConfig } from "../env.js";
import { ProblemException } from "../problem.js";
import {
  type CloseCardDto,
  type CloseCashDto,
  type CloseCreateInput,
  type CloseDailySummaryDto,
  type CloseDto,
  type ClosePaymentLineDto,
  type ClosePermissionsDto,
  type CloseQuery,
  type CloseRecentDto,
  type CloseReopenInput,
  type CloseSettlementReadbackDto,
  type CloseStateDto,
  type QuickBooksConnectInput,
  type QuickBooksExportDto,
  type QuickBooksStatusDto,
} from "./close.js";

const PROVIDER = "quickbooks";
const JOB_TYPE = "daily_close_export";

interface VenueRow {
  id: string;
  tenant_id: string;
  name: string;
  timezone: string;
  currency: string;
}

interface CloseRow {
  id: string;
  tenant_id: string;
  venue_id: string;
  business_date: string;
  revision: number;
  status: "closed" | "reopened";
  snapshot: CloseSnapshot;
  snapshot_hash: string;
  expected_cash_cents: number;
  counted_cash_cents: number;
  cash_variance_cents: number;
  expected_card_cents: number;
  card_batch_cents: number;
  card_variance_cents: number;
  total_variance_cents: number;
  variance_reason: string | null;
  notes: string | null;
  closed_by: string | null;
  closed_at: Date;
  reopened_by: string | null;
  reopened_at: Date | null;
  reopen_reason: string | null;
  reopen_approval_id: string | null;
  created_at: Date;
  updated_at: Date;
  closed_by_name?: string | null;
  reopened_by_name?: string | null;
}

interface ConnectionRow {
  id: string;
  tenant_id: string;
  venue_id: string;
  provider: string;
  status: string;
  credentials_ref: string | null;
  last_sync_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface TokenRow {
  id: string;
  tenant_id: string;
  venue_id: string;
  provider: string;
  connection_id: string;
  token_ciphertext: string;
  key_version: string;
  scopes: string;
  access_expires_at: Date | null;
  refresh_expires_at: Date | null;
  refreshed_at: Date | null;
  revoked_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface JobRow {
  id: string;
  tenant_id: string;
  venue_id: string;
  provider: string;
  job_type: string;
  aggregate_type: string;
  aggregate_id: string;
  idempotency_key: string;
  payload: Record<string, unknown>;
  status: string;
  attempts: number;
  max_attempts: number;
  next_attempt_at: Date;
  last_error: string | null;
  result: Record<string, unknown> | null;
  external_ref: string | null;
  completed_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface SettlementRow {
  business_date: string;
  batch_ref: string;
  status: string;
  remote_net_cents: number;
  remote_tips_cents: number;
  local_net_cents: number;
  local_tips_cents: number;
  variance_cents: number;
  readback_at: Date;
}

interface ApprovalRow {
  id: string;
  approved_by: string | null;
  requested_by: string | null;
  consumed_at: Date | null;
  active: boolean;
  purpose: string;
  approver_name: string | null;
}

interface DailyData {
  summary: CloseDailySummaryDto;
  sales: CloseSalesSummary;
  paymentLines: Array<{
    provider: string;
    payments: number;
    amountCents: number;
    tipsCents: number;
  }>;
  refunds: CloseRefundSummary;
  settlement: CloseSettlementReadbackDto | null;
}

class QuickBooksNotConnectedError extends Error {
  constructor() {
    super("not_connected");
    this.name = "QuickBooksNotConnectedError";
  }
}

class QuickBooksReauthRequiredError extends Error {
  constructor() {
    super("reauth_required");
    this.name = "QuickBooksReauthRequiredError";
  }
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

function cents(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.round(parsed) : 0;
}

function num(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function iso(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  return value instanceof Date ? value.toISOString() : value;
}

function parseJsonRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

@Injectable()
export class CloseService {
  private readonly quickBooks: QuickBooksClient = new QuickBooksSandboxClient();
  private readonly encryptionKey: string;

  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
    @Inject(API_CONFIG) config: ApiConfig,
  ) {
    this.encryptionKey = config.integrations.encryptionKey;
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  async getState(
    actor: Actor,
    venueId: string,
    query: CloseQuery,
    meta: RequestMeta,
  ): Promise<CloseStateDto> {
    await this.assertRead(actor, venueId, meta);
    const now = new Date();
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => this.buildState(client, actor, venueId, query, now),
    );
  }

  async closeDay(
    actor: Actor,
    venueId: string,
    input: CloseCreateInput,
    meta: RequestMeta,
  ): Promise<CloseStateDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "close_service_day", {}, meta, { venueId });
    const now = new Date();
    await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const venue = await this.loadVenue(client, venueId);
        await client.query("select pg_advisory_xact_lock(hashtext($1))", [
          `daily_close:${venueId}:${input.date}`,
        ]);
        const existing = await this.loadLatestClose(client, venueId, input.date, true);
        if (existing && existing.status === "closed") {
          throw new ProblemException("conflict", {
            detail: "This service day is already closed.",
            errors: [
              {
                field: "date",
                code: "already_closed",
                message: "This service day is already closed.",
              },
            ],
          });
        }
        const data = await this.loadDailyData(client, venue, input.date);
        const explicitCardBatch = input.cardBatchCents !== undefined;
        const settlement = data.settlement;
        const cardBatchSource = explicitCardBatch ? "manual" : settlement ? "settlement" : "local";
        const cardBatchCents = explicitCardBatch
          ? (input.cardBatchCents as number)
          : settlement
            ? settlement.remoteCardCents
            : data.summary.expectedCardCents;
        const closedAt = now.toISOString();
        const snapshot = buildCloseSnapshot({
          businessDate: input.date,
          timezone: venue.timezone,
          rangeStart: data.summary.rangeStart,
          rangeEnd: data.summary.rangeEnd,
          closedAt,
          sales: data.sales,
          paymentLines: data.paymentLines,
          refunds: data.refunds,
          cashCountedCents: input.cashCountedCents,
          cardBatchCents,
          cardBatchSource,
          cardSettlementRef:
            cardBatchSource === "settlement" ? (settlement?.batchRef ?? null) : null,
          varianceReason: normalizeVarianceReason(input.varianceReason),
          notes: normalizeVarianceReason(input.notes),
        });
        const variance = this.varianceSummary(snapshot);
        if (!isCloseVarianceExplained(variance, snapshot.variance.reason)) {
          throw new ProblemException("conflict", {
            detail: "A variance explanation of at least 3 characters is required to close.",
            errors: [
              {
                field: "varianceReason",
                code: "variance_explained_required",
                message: "Explain the cash or card variance before closing the day.",
              },
            ],
          });
        }
        const revision = (existing?.revision ?? 0) + 1;
        const closeId = newId("cls");
        const snapshotHash = createHash("sha256").update(stableStringify(snapshot)).digest("hex");
        await client.query(
          `insert into daily_close
             (id, tenant_id, venue_id, business_date, revision, status, snapshot, snapshot_hash,
              expected_cash_cents, counted_cash_cents, cash_variance_cents,
              expected_card_cents, card_batch_cents, card_variance_cents, total_variance_cents,
              variance_reason, notes, closed_by, closed_at)
           values ($1, $2, $3, $4, $5, 'closed', $6::jsonb, $7,
                   $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
          [
            closeId,
            actor.tenantId,
            venueId,
            input.date,
            revision,
            JSON.stringify(snapshot),
            snapshotHash,
            snapshot.expectedCashCents,
            snapshot.cashCountedCents,
            snapshot.cashVarianceCents,
            snapshot.expectedCardCents,
            snapshot.cardBatchCents,
            snapshot.cardVarianceCents,
            snapshot.variance.totalVarianceCents,
            snapshot.variance.reason,
            snapshot.notes,
            actor.userId,
            new Date(closedAt),
          ],
        );
        const connection = await this.ensureConnection(client, actor.tenantId, venueId);
        const jobId = newId("job");
        const idempotencyKey = `quickbooks:daily_close:${venueId}:${input.date}:r${revision}`;
        await client.query(
          `insert into integration_job
             (id, tenant_id, venue_id, provider, job_type, aggregate_type, aggregate_id,
              idempotency_key, payload, status, attempts, max_attempts, next_attempt_at)
           values ($1, $2, $3, $4, $5, 'daily_close', $6, $7, $8::jsonb, 'pending', 0, $9, now())`,
          [
            jobId,
            actor.tenantId,
            venueId,
            PROVIDER,
            JOB_TYPE,
            closeId,
            idempotencyKey,
            JSON.stringify({ closeId, businessDate: input.date, revision }),
            INTEGRATION_RETRY_POLICY.maxAttempts,
          ],
        );
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "close.completed",
          entity: "daily_close",
          entityId: closeId,
          after: {
            businessDate: input.date,
            revision,
            snapshotHash,
            sales: {
              netSalesCents: snapshot.sales.netSalesCents,
              gstCents: snapshot.sales.gstCents,
              qstCents: snapshot.sales.qstCents,
              taxCents: snapshot.sales.taxCents,
              tipsCents: snapshot.sales.tipsCents,
              totalCents: snapshot.sales.totalCents,
            },
            paymentsCents: snapshot.payments.total.totalCents,
            refundsCents: snapshot.refunds.totalCents,
            cash: {
              expectedCents: snapshot.expectedCashCents,
              countedCents: snapshot.cashCountedCents,
              varianceCents: snapshot.cashVarianceCents,
            },
            card: {
              expectedCents: snapshot.expectedCardCents,
              batchCents: snapshot.cardBatchCents,
              varianceCents: snapshot.cardVarianceCents,
              source: snapshot.cardBatchSource,
            },
            varianceCents: snapshot.variance.totalVarianceCents,
            varianceReason: snapshot.variance.reason,
            quickbooksJobId: jobId,
            connectionId: connection.id,
          },
          meta,
        });
        await this.processQuickBooksJob(client, actor.tenantId, venue, jobId, actor.userId, meta);
      },
    );
    return this.getState(actor, venueId, { date: input.date }, meta);
  }

  async reopenDay(
    actor: Actor,
    venueId: string,
    input: CloseReopenInput,
    meta: RequestMeta,
  ): Promise<CloseStateDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "reopen_service_day", {}, meta, { venueId });
    await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        await client.query("select pg_advisory_xact_lock(hashtext($1))", [
          `daily_close:${venueId}:${input.date}`,
        ]);
        const current = await this.loadLatestClose(client, venueId, input.date, true);
        if (current?.status !== "closed") {
          throw new ProblemException("conflict", {
            detail: "This service day is not closed.",
            errors: [
              {
                field: "date",
                code: "not_closed",
                message: "Only a closed service day can be reopened.",
              },
            ],
          });
        }
        const approval = await this.verifyApproval(client, actor, venueId, input.approvalId);
        if (!approval) {
          throw new ProblemException("forbidden", {
            detail: "Manager approval is required to reopen a closed service day.",
            errors: [
              {
                field: "approvalId",
                code: "approval_required",
                message: "A valid manager approval is required to reopen a closed day.",
              },
            ],
          });
        }
        await client.query("update approval set consumed_at = now() where id = $1", [approval.id]);
        const reopenedAt = new Date();
        await client.query(
          `update daily_close
           set status = 'reopened', reopened_by = $2, reopened_at = $3,
               reopen_reason = $4, reopen_approval_id = $5
           where id = $1`,
          [current.id, actor.userId, reopenedAt, input.reason, approval.id],
        );
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "close.reopened",
          entity: "daily_close",
          entityId: current.id,
          before: {
            businessDate: current.business_date,
            revision: current.revision,
            status: current.status,
            snapshotHash: current.snapshot_hash,
            totalVarianceCents: current.total_variance_cents,
          },
          after: {
            businessDate: current.business_date,
            revision: current.revision,
            status: "reopened",
            reason: input.reason,
            approvalId: approval.id,
            approvedBy: approval.approved_by,
            approverName: approval.approver_name,
            reopenedAt: reopenedAt.toISOString(),
          },
          meta,
        });
      },
    );
    return this.getState(actor, venueId, { date: input.date }, meta);
  }

  async exportClose(
    actor: Actor,
    venueId: string,
    closeId: string,
    meta: RequestMeta,
  ): Promise<QuickBooksExportDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "export_reports", {}, meta, { venueId, closeId });
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const venue = await this.loadVenue(client, venueId);
        const close = await this.loadCloseById(client, venueId, closeId);
        if (!close) {
          throw new ProblemException("not_found", { detail: "Close record not found." });
        }
        let job = await this.loadLatestJobForClose(client, venueId, closeId);
        if (job && job.status === "succeeded") {
          return this.mapJobToExport(job);
        }
        if (!job) {
          await this.ensureConnection(client, actor.tenantId, venueId);
          const jobId = newId("job");
          const idempotencyKey = `quickbooks:daily_close:${venueId}:${close.business_date}:r${close.revision}`;
          await client.query(
            `insert into integration_job
               (id, tenant_id, venue_id, provider, job_type, aggregate_type, aggregate_id,
                idempotency_key, payload, status, attempts, max_attempts, next_attempt_at)
             values ($1, $2, $3, $4, $5, 'daily_close', $6, $7, $8::jsonb, 'pending', 0, $9, now())
             on conflict (venue_id, provider, idempotency_key) do nothing`,
            [
              jobId,
              actor.tenantId,
              venueId,
              PROVIDER,
              JOB_TYPE,
              closeId,
              idempotencyKey,
              JSON.stringify({
                closeId,
                businessDate: close.business_date,
                revision: close.revision,
              }),
              INTEGRATION_RETRY_POLICY.maxAttempts,
            ],
          );
          job = await this.loadLatestJobForClose(client, venueId, closeId);
        } else if (job.status === "failed" || job.status === "dlq") {
          await client.query(
            `update integration_job
             set status = 'pending', attempts = 0, last_error = null, next_attempt_at = now(),
                 completed_at = null, updated_at = now()
             where id = $1`,
            [job.id],
          );
        }
        if (!job) {
          throw new ProblemException("internal", { detail: "Could not queue QuickBooks export." });
        }
        const updated = await this.processQuickBooksJob(
          client,
          actor.tenantId,
          venue,
          job.id,
          actor.userId,
          meta,
        );
        return this.mapJobToExport(updated ?? job);
      },
    );
  }

  async quickBooksStatus(
    actor: Actor,
    venueId: string,
    meta: RequestMeta,
  ): Promise<QuickBooksStatusDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "manage_integrations", {}, meta, { venueId });
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        return this.buildQuickBooksStatus(client, venueId, new Date());
      },
    );
  }

  async connectQuickBooks(
    actor: Actor,
    venueId: string,
    input: QuickBooksConnectInput,
    meta: RequestMeta,
  ): Promise<QuickBooksStatusDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "manage_integrations", {}, meta, { venueId });
    const code = input.authorizationCode?.trim() || `sandbox-quickbooks-${venueId}`;
    let credentials: QuickBooksCredentials;
    try {
      credentials = await this.quickBooks.exchangeAuthorizationCode({
        code,
        ...(input.realmId ? { realmId: input.realmId } : {}),
      });
    } catch (error) {
      if (error instanceof QuickBooksAuthError) {
        throw new ProblemException("validation", {
          detail: error.message,
          errors: [{ field: "authorizationCode", code: error.code, message: error.message }],
        });
      }
      throw error;
    }
    const ciphertext = this.encryptCredentials(credentials);
    const now = new Date();
    const accessExpiresAt = new Date(now.getTime() + credentials.expiresInSeconds * 1000);
    const refreshExpiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        let connection = await this.loadConnectionRow(client, venueId, true);
        const previousStatus = connection?.status ?? "disconnected";
        if (!connection) {
          const connectionId = newId("int");
          await client.query(
            `insert into integration_connection
               (id, tenant_id, venue_id, provider, status, credentials_ref, last_sync_at)
             values ($1, $2, $3, $4, 'connected', null, null)`,
            [connectionId, actor.tenantId, venueId, PROVIDER],
          );
          connection = (await this.loadConnectionRow(client, venueId, true)) as ConnectionRow;
        }
        const existingToken = await this.loadTokenRow(client, connection.id);
        const tokenId = existingToken?.id ?? newId("tok");
        const credentialsRef = `vault://encrypted/${tokenId}`;
        if (existingToken) {
          await client.query(
            `update integration_oauth_token
             set token_ciphertext = $2, key_version = 'v1', scopes = $3,
                 access_expires_at = $4, refresh_expires_at = $5,
                 refreshed_at = now(), revoked_at = null, updated_at = now()
             where id = $1`,
            [tokenId, ciphertext, credentials.scopes.join(" "), accessExpiresAt, refreshExpiresAt],
          );
        } else {
          await client.query(
            `insert into integration_oauth_token
               (id, tenant_id, venue_id, provider, connection_id, token_ciphertext, key_version,
                scopes, access_expires_at, refresh_expires_at, refreshed_at)
             values ($1, $2, $3, $4, $5, $6, 'v1', $7, $8, $9, now())`,
            [
              tokenId,
              actor.tenantId,
              venueId,
              PROVIDER,
              connection.id,
              ciphertext,
              credentials.scopes.join(" "),
              accessExpiresAt,
              refreshExpiresAt,
            ],
          );
        }
        await client.query(
          `update integration_connection
           set status = 'connected', credentials_ref = $2, updated_at = now()
           where id = $1`,
          [connection.id, credentialsRef],
        );
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "integration.quickbooks.connected",
          entity: "integration_connection",
          entityId: connection.id,
          before: { provider: PROVIDER, status: previousStatus },
          after: {
            provider: PROVIDER,
            status: "connected",
            realmId: credentials.realmId,
            tokenRef: credentialsRef,
            scopes: credentials.scopes,
            expiresAt: accessExpiresAt.toISOString(),
          },
          meta,
        });
        return this.buildQuickBooksStatus(client, venueId, new Date());
      },
    );
  }

  async disconnectQuickBooks(
    actor: Actor,
    venueId: string,
    meta: RequestMeta,
  ): Promise<QuickBooksStatusDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "manage_integrations", {}, meta, { venueId });
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const connection = await this.loadConnectionRow(client, venueId, true);
        if (connection) {
          const token = await this.loadTokenRow(client, connection.id);
          if (token) {
            try {
              const decrypted = this.decryptCredentials(token.token_ciphertext);
              await this.quickBooks.revokeToken(decrypted.refreshToken);
              await this.quickBooks.revokeToken(decrypted.accessToken);
            } catch {
              // Best-effort revocation; local credential material is still deleted.
            }
            await client.query("delete from integration_oauth_token where connection_id = $1", [
              connection.id,
            ]);
          }
          await client.query(
            `update integration_connection
             set status = 'disconnected', credentials_ref = null, updated_at = now()
             where id = $1`,
            [connection.id],
          );
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "integration.quickbooks.disconnected",
            entity: "integration_connection",
            entityId: connection.id,
            before: { provider: PROVIDER, status: connection.status },
            after: { provider: PROVIDER, status: "disconnected", tokensDeleted: Boolean(token) },
            meta,
          });
        }
        return this.buildQuickBooksStatus(client, venueId, new Date());
      },
    );
  }

  // -------------------------------------------------------------------------
  // State and summary loading
  // -------------------------------------------------------------------------

  private async assertRead(actor: Actor, venueId: string, meta: RequestMeta): Promise<void> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "close_service_day", { readOnly: true }, meta, { venueId });
  }

  private async loadVenue(client: PoolClient, venueId: string): Promise<VenueRow> {
    const result = await client.query<VenueRow>(
      `select id, tenant_id, name, timezone, currency from venue where id = $1`,
      [venueId],
    );
    const venue = result.rows[0];
    if (!venue) {
      throw new ProblemException("not_found", { detail: "Venue not found." });
    }
    return venue;
  }

  private async resolveDate(
    client: PoolClient,
    venueId: string,
    timezone: string,
    requested: string | undefined,
    now: Date,
  ): Promise<{ date: string; defaulted: boolean; today: string }> {
    const today = serviceDateForInstant(now, timezone);
    if (requested) {
      return { date: requested, defaulted: false, today };
    }
    const bounds = serviceDayBounds(today, timezone);
    if (bounds) {
      const signal = await client.query<{ has_signal: boolean }>(
        `select (
           exists(select 1 from table_session
                  where venue_id = $1 and opened_at >= $2 and opened_at < $3)
           or exists(select 1 from daily_close
                     where venue_id = $1 and business_date = $4)
         ) as has_signal`,
        [venueId, bounds.start, bounds.end, today],
      );
      if (signal.rows[0]?.has_signal) {
        return { date: today, defaulted: true, today };
      }
    }
    const latest = await client.query<{ opened_at: Date }>(
      `select opened_at from table_session
       where venue_id = $1 and status = 'closed' and closed_at is not null
       order by opened_at desc limit 1`,
      [venueId],
    );
    const latestRow = latest.rows[0];
    return {
      date: latestRow ? serviceDateForInstant(new Date(latestRow.opened_at), timezone) : today,
      defaulted: true,
      today,
    };
  }

  private async loadDailyData(
    client: PoolClient,
    venue: VenueRow,
    date: string,
  ): Promise<DailyData> {
    const bounds = serviceDayBounds(date, venue.timezone);
    if (!bounds) {
      throw new ProblemException("validation", { detail: "Invalid business date." });
    }
    const start = bounds.start;
    const end = bounds.end;
    const sessions = await client.query<{ sessions: number; covers: number }>(
      `select count(*)::int as sessions, coalesce(sum(s.covers), 0)::int as covers
       from table_session s
       where s.venue_id = $1 and s.status = 'closed' and s.closed_at is not null
         and s.opened_at >= $2 and s.opened_at < $3`,
      [venue.id, start, end],
    );
    const checks = await client.query<{
      checks: number;
      subtotal_cents: number;
      discount_cents: number;
      gst_cents: number;
      qst_cents: number;
      tax_cents: number;
      service_charge_cents: number;
      tip_cents: number;
      total_cents: number;
    }>(
      `select count(c.id)::int as checks,
              coalesce(sum(c.subtotal_cents), 0)::float8 as subtotal_cents,
              coalesce(sum(c.discount_cents), 0)::float8 as discount_cents,
              coalesce(sum(c.gst_cents), 0)::float8 as gst_cents,
              coalesce(sum(c.qst_cents), 0)::float8 as qst_cents,
              coalesce(sum(c.tax_cents), 0)::float8 as tax_cents,
              coalesce(sum(c.service_charge_cents), 0)::float8 as service_charge_cents,
              coalesce(sum(c.tip_cents), 0)::float8 as tip_cents,
              coalesce(sum(c.total_cents), 0)::float8 as total_cents
       from table_session s
       join "order" o on o.table_session_id = s.id
       join "check" c on c.order_id = o.id
       where s.venue_id = $1 and s.status = 'closed' and s.closed_at is not null
         and c.status = 'closed'
         and s.opened_at >= $2 and s.opened_at < $3`,
      [venue.id, start, end],
    );
    const payments = await client.query<{
      provider: string;
      payments: number;
      amount_cents: number;
      tip_cents: number;
    }>(
      `select p.provider,
              count(*)::int as payments,
              coalesce(sum(p.amount_cents), 0)::float8 as amount_cents,
              coalesce(sum(p.tip_cents), 0)::float8 as tip_cents
       from payment p
       join "check" c on c.id = p.check_id
       join "order" o on o.id = c.order_id
       join table_session s on s.id = o.table_session_id
       where s.venue_id = $1 and s.status = 'closed' and s.closed_at is not null
         and c.status = 'closed'
         and p.status in ('approved', 'partially_refunded', 'refunded')
         and s.opened_at >= $2 and s.opened_at < $3
       group by p.provider
       order by p.provider`,
      [venue.id, start, end],
    );
    const refundsRows = await client.query<{
      refund_provider: string | null;
      payment_provider: string;
      refunds: number;
      amount_cents: number;
      tip_cents: number;
    }>(
      `select pr.provider as refund_provider,
              p.provider as payment_provider,
              count(*)::int as refunds,
              coalesce(sum(pr.amount_cents), 0)::float8 as amount_cents,
              coalesce(sum(pr.tip_cents), 0)::float8 as tip_cents
       from payment_refund pr
       join payment p on p.id = pr.payment_id
       join "check" c on c.id = pr.check_id
       join "order" o on o.id = c.order_id
       join table_session s on s.id = o.table_session_id
       where pr.venue_id = $1 and pr.status = 'approved'
         and s.opened_at >= $2 and s.opened_at < $3
       group by pr.provider, p.provider`,
      [venue.id, start, end],
    );
    const settlementRow = await client.query<SettlementRow>(
      `select business_date, batch_ref, status, remote_net_cents, remote_tips_cents,
              local_net_cents, local_tips_cents, variance_cents, readback_at
       from payment_settlement
       where venue_id = $1 and provider = 'moneris' and business_date = $2
       order by readback_at desc limit 1`,
      [venue.id, date],
    );
    const settlement = settlementRow.rows[0];
    const settlementDto: CloseSettlementReadbackDto | null = settlement
      ? {
          businessDate: settlement.business_date,
          batchRef: settlement.batch_ref,
          status: settlement.status === "matched" ? "matched" : "discrepancy",
          remoteCardCents: cents(settlement.remote_net_cents) + cents(settlement.remote_tips_cents),
          localCardCents: cents(settlement.local_net_cents) + cents(settlement.local_tips_cents),
          varianceCents:
            cents(settlement.remote_net_cents) +
            cents(settlement.remote_tips_cents) -
            (cents(settlement.local_net_cents) + cents(settlement.local_tips_cents)),
          readbackAt: new Date(settlement.readback_at).toISOString(),
        }
      : null;

    const sessionRow = sessions.rows[0];
    const checkRow = checks.rows[0];
    const subtotalCents = cents(checkRow?.subtotal_cents);
    const discountCents = cents(checkRow?.discount_cents);
    const sales: CloseSalesSummary = {
      sessions: num(sessionRow?.sessions),
      covers: num(sessionRow?.covers),
      checks: num(checkRow?.checks),
      subtotalCents,
      discountCents,
      netSalesCents: subtotalCents - discountCents,
      gstCents: cents(checkRow?.gst_cents),
      qstCents: cents(checkRow?.qst_cents),
      taxCents: cents(checkRow?.tax_cents),
      serviceChargeCents: cents(checkRow?.service_charge_cents),
      tipsCents: cents(checkRow?.tip_cents),
      totalCents: cents(checkRow?.total_cents),
    };
    const paymentLines = payments.rows.map((row) => ({
      provider: row.provider,
      payments: num(row.payments),
      amountCents: cents(row.amount_cents),
      tipsCents: cents(row.tip_cents),
    }));
    const refunds: CloseRefundSummary = refundsRows.rows.reduce<CloseRefundSummary>(
      (acc, row) => {
        const amountCents = cents(row.amount_cents);
        const tipsCents = cents(row.tip_cents);
        const totalCents = amountCents + tipsCents;
        const kind = closePaymentKind(row.payment_provider || row.refund_provider || "card");
        return {
          count: acc.count + num(row.refunds),
          amountCents: acc.amountCents + amountCents,
          tipsCents: acc.tipsCents + tipsCents,
          totalCents: acc.totalCents + totalCents,
          cashCents: acc.cashCents + (kind === "cash" ? totalCents : 0),
          cardCents: acc.cardCents + (kind === "card" ? totalCents : 0),
        };
      },
      { count: 0, amountCents: 0, tipsCents: 0, totalCents: 0, cashCents: 0, cardCents: 0 },
    );
    const paymentSummary = buildClosePayments(paymentLines);
    const expectedCashCents = paymentSummary.cash.totalCents - refunds.cashCents;
    const expectedCardCents = paymentSummary.card.totalCents - refunds.cardCents;
    const summary: CloseDailySummaryDto = {
      date,
      rangeStart: start.toISOString(),
      rangeEnd: end.toISOString(),
      sales,
      payments: {
        lines: paymentSummary.lines.map(
          (line): ClosePaymentLineDto => ({
            provider: line.provider,
            kind: line.kind,
            payments: line.payments,
            amountCents: line.amountCents,
            tipsCents: line.tipsCents,
            totalCents: line.totalCents,
          }),
        ),
        cash: paymentSummary.cash,
        card: paymentSummary.card,
        total: paymentSummary.total,
      },
      refunds,
      expectedCashCents,
      expectedCardCents,
      settlement: settlementDto,
      cardBatchCents: settlementDto ? settlementDto.remoteCardCents : expectedCardCents,
      cardBatchSource: settlementDto ? "settlement" : "local",
      cardBatchSettlementRef: settlementDto ? settlementDto.batchRef : null,
    };
    return { summary, sales, paymentLines, refunds, settlement: settlementDto };
  }

  private async buildState(
    client: PoolClient,
    actor: Actor,
    venueId: string,
    query: CloseQuery,
    now: Date,
  ): Promise<CloseStateDto> {
    const venue = await this.loadVenue(client, venueId);
    const resolved = await this.resolveDate(client, venueId, venue.timezone, query.date, now);
    const daily = await this.loadDailyData(client, venue, resolved.date);
    const currentRow = await this.loadLatestClose(client, venueId, resolved.date, false);
    const currentJob = currentRow
      ? await this.loadLatestJobForClose(client, venueId, currentRow.id)
      : null;
    const currentClose = currentRow ? this.mapCloseRow(currentRow, currentJob) : null;
    const recent = await this.loadRecentCloses(client, venueId, 10);
    const quickbooks = await this.buildQuickBooksStatus(client, venueId, now);
    const permissions: ClosePermissionsDto = {
      canClose: hasPermission(actor.roles, "close_service_day", {}),
      canReopen: hasPermission(actor.roles, "reopen_service_day", {}),
      canExportQuickBooks: hasPermission(actor.roles, "export_reports", {}),
      canManageQuickBooks: hasPermission(actor.roles, "manage_integrations", {}),
    };
    return {
      venue: {
        id: venue.id,
        name: venue.name,
        timezone: venue.timezone,
        currency: venue.currency,
      },
      businessDate: resolved.date,
      dateDefaulted: resolved.defaulted,
      today: resolved.today,
      boundaryHour: 4,
      generatedAt: now.toISOString(),
      state: currentRow ? currentRow.status : "open",
      dailySummary: daily.summary,
      currentClose,
      recentCloses: recent,
      quickbooks,
      permissions,
    };
  }

  // -------------------------------------------------------------------------
  // Close rows and mapping
  // -------------------------------------------------------------------------

  private closeSelectSql(where: string, suffix = ""): string {
    return `select dc.*, cu.name as closed_by_name, ru.name as reopened_by_name
            from daily_close dc
            left join app_user cu on cu.id = dc.closed_by
            left join app_user ru on ru.id = dc.reopened_by
            where ${where} ${suffix}`;
  }

  private async loadLatestClose(
    client: PoolClient,
    venueId: string,
    businessDate: string,
    forUpdate: boolean,
  ): Promise<CloseRow | null> {
    const result = await client.query<CloseRow>(
      this.closeSelectSql(
        "dc.venue_id = $1 and dc.business_date = $2",
        forUpdate
          ? "order by dc.revision desc limit 1 for update of dc"
          : "order by dc.revision desc limit 1",
      ),
      [venueId, businessDate],
    );
    return result.rows[0] ?? null;
  }

  private async loadCloseById(
    client: PoolClient,
    venueId: string,
    closeId: string,
  ): Promise<CloseRow | null> {
    const result = await client.query<CloseRow>(
      this.closeSelectSql("dc.venue_id = $1 and dc.id = $2"),
      [venueId, closeId],
    );
    return result.rows[0] ?? null;
  }

  private async loadRecentCloses(
    client: PoolClient,
    venueId: string,
    limit: number,
  ): Promise<CloseRecentDto[]> {
    const result = await client.query<{
      id: string;
      business_date: string;
      revision: number;
      status: "closed" | "reopened";
      closed_at: Date;
      closed_by_name: string | null;
      total_variance_cents: number;
      quickbooks_status: string | null;
    }>(
      `select dc.id, dc.business_date, dc.revision, dc.status, dc.closed_at,
              cu.name as closed_by_name, dc.total_variance_cents,
              (select ij.status from integration_job ij
               where ij.venue_id = dc.venue_id and ij.provider = $2
                 and ij.aggregate_type = 'daily_close' and ij.aggregate_id = dc.id
               order by ij.created_at desc, ij.id desc limit 1) as quickbooks_status
       from daily_close dc
       left join app_user cu on cu.id = dc.closed_by
       where dc.venue_id = $1
       order by dc.business_date desc, dc.revision desc
       limit $3`,
      [venueId, PROVIDER, limit],
    );
    return result.rows.map((row) => ({
      id: row.id,
      businessDate: row.business_date,
      revision: Number(row.revision),
      status: row.status,
      closedAt: new Date(row.closed_at).toISOString(),
      closedByName: row.closed_by_name,
      totalVarianceCents: Number(row.total_variance_cents),
      quickbooksStatus: row.quickbooks_status,
    }));
  }

  private mapCloseRow(row: CloseRow, job: JobRow | null): CloseDto {
    const snapshot = row.snapshot;
    const cash: CloseCashDto = {
      expectedCents: row.expected_cash_cents,
      countedCents: row.counted_cash_cents,
      varianceCents: row.cash_variance_cents,
    };
    const card: CloseCardDto = {
      expectedCents: row.expected_card_cents,
      batchCents: row.card_batch_cents,
      varianceCents: row.card_variance_cents,
      source: snapshot.cardBatchSource,
      settlementRef: snapshot.cardSettlementRef,
    };
    return {
      id: row.id,
      businessDate: row.business_date,
      revision: row.revision,
      status: row.status,
      snapshotHash: row.snapshot_hash,
      snapshot,
      cash,
      card,
      totalVarianceCents: row.total_variance_cents,
      varianceReason: row.variance_reason,
      notes: row.notes,
      closedBy: row.closed_by,
      closedByName: row.closed_by_name ?? null,
      closedAt: new Date(row.closed_at).toISOString(),
      reopenedBy: row.reopened_by,
      reopenedByName: row.reopened_by_name ?? null,
      reopenedAt: iso(row.reopened_at),
      reopenReason: row.reopen_reason,
      reopenApprovalId: row.reopen_approval_id,
      quickbooks: job ? this.mapJobToExport(job) : null,
    };
  }

  private varianceSummary(snapshot: CloseSnapshot): {
    cashVarianceCents: number;
    cardVarianceCents: number;
    totalVarianceCents: number;
    requiresExplanation: boolean;
  } {
    return {
      cashVarianceCents: snapshot.cashVarianceCents,
      cardVarianceCents: snapshot.cardVarianceCents,
      totalVarianceCents: snapshot.variance.totalVarianceCents,
      requiresExplanation:
        snapshot.cashVarianceCents !== 0 ||
        snapshot.cardVarianceCents !== 0 ||
        snapshot.variance.totalVarianceCents !== 0,
    };
  }

  // -------------------------------------------------------------------------
  // Reopen approval
  // -------------------------------------------------------------------------

  private async verifyApproval(
    client: PoolClient,
    actor: Actor,
    venueId: string,
    approvalId: string,
  ): Promise<ApprovalRow | null> {
    const result = await client.query<ApprovalRow>(
      `select a.id, a.approved_by, a.requested_by, a.consumed_at, a.purpose,
              (a.expires_at > now()) as active, u.name as approver_name
       from approval a
       left join app_user u on u.id = a.approved_by
       where a.id = $1 and a.venue_id = $2 and a.purpose = 'reopen_service_day'
         and a.requested_by = $3
       for update of a`,
      [approvalId, venueId, actor.userId],
    );
    const approval = result.rows[0];
    if (
      !approval ||
      approval.consumed_at !== null ||
      !approval.active ||
      !approval.approved_by ||
      !approval.approver_name
    ) {
      return null;
    }
    return approval;
  }

  // -------------------------------------------------------------------------
  // QuickBooks status, connection, and export processing
  // -------------------------------------------------------------------------

  private encryptCredentials(credentials: QuickBooksCredentials): string {
    return encryptIntegrationSecret(JSON.stringify(credentials), this.encryptionKey);
  }

  private decryptCredentials(ciphertext: string): QuickBooksCredentials {
    return JSON.parse(
      decryptIntegrationSecret(ciphertext, this.encryptionKey),
    ) as QuickBooksCredentials;
  }

  private async loadConnectionRow(
    client: PoolClient,
    venueId: string,
    forUpdate: boolean,
  ): Promise<ConnectionRow | null> {
    const result = await client.query<ConnectionRow>(
      `select * from integration_connection
       where venue_id = $1 and provider = $2
       ${forUpdate ? "for update" : ""}`,
      [venueId, PROVIDER],
    );
    return result.rows[0] ?? null;
  }

  private async ensureConnection(
    client: PoolClient,
    tenantId: string,
    venueId: string,
  ): Promise<ConnectionRow> {
    const existing = await this.loadConnectionRow(client, venueId, true);
    if (existing) {
      return existing;
    }
    const id = newId("int");
    await client.query(
      `insert into integration_connection
         (id, tenant_id, venue_id, provider, status, credentials_ref, last_sync_at)
       values ($1, $2, $3, $4, 'connected', null, null)`,
      [id, tenantId, venueId, PROVIDER],
    );
    const created = await this.loadConnectionRow(client, venueId, true);
    if (!created) {
      throw new ProblemException("internal", { detail: "Could not create QuickBooks connection." });
    }
    return created;
  }

  private async loadTokenRow(client: PoolClient, connectionId: string): Promise<TokenRow | null> {
    const result = await client.query<TokenRow>(
      `select * from integration_oauth_token where connection_id = $1`,
      [connectionId],
    );
    return result.rows[0] ?? null;
  }

  private async ensureToken(
    client: PoolClient,
    tenantId: string,
    venue: VenueRow,
    connection: ConnectionRow,
  ): Promise<TokenRow> {
    const existing = await this.loadTokenRow(client, connection.id);
    if (existing) {
      return existing;
    }
    const credentials = await this.quickBooks.exchangeAuthorizationCode({
      code: `sandbox-quickbooks-${venue.id}`,
    });
    const ciphertext = this.encryptCredentials(credentials);
    const now = new Date();
    const tokenId = newId("tok");
    const accessExpiresAt = new Date(now.getTime() + credentials.expiresInSeconds * 1000);
    const refreshExpiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    await client.query(
      `insert into integration_oauth_token
         (id, tenant_id, venue_id, provider, connection_id, token_ciphertext, key_version,
          scopes, access_expires_at, refresh_expires_at, refreshed_at)
       values ($1, $2, $3, $4, $5, $6, 'v1', $7, $8, $9, now())`,
      [
        tokenId,
        tenantId,
        venue.id,
        PROVIDER,
        connection.id,
        ciphertext,
        credentials.scopes.join(" "),
        accessExpiresAt,
        refreshExpiresAt,
      ],
    );
    const credentialsRef = `vault://encrypted/${tokenId}`;
    await client.query(
      `update integration_connection
       set credentials_ref = $2, updated_at = now()
       where id = $1`,
      [connection.id, credentialsRef],
    );
    connection.credentials_ref = credentialsRef;
    const created = await this.loadTokenRow(client, connection.id);
    if (!created) {
      throw new ProblemException("internal", { detail: "Could not store QuickBooks token." });
    }
    return created;
  }

  private async loadLatestJobForClose(
    client: PoolClient,
    venueId: string,
    closeId: string,
  ): Promise<JobRow | null> {
    const result = await client.query<JobRow>(
      `select * from integration_job
       where venue_id = $1 and provider = $2 and aggregate_type = 'daily_close'
         and aggregate_id = $3
       order by created_at desc, id desc
       limit 1`,
      [venueId, PROVIDER, closeId],
    );
    return result.rows[0] ?? null;
  }

  private async loadJobById(client: PoolClient, jobId: string): Promise<JobRow | null> {
    const result = await client.query<JobRow>(
      `select * from integration_job where id = $1 and provider = $2`,
      [jobId, PROVIDER],
    );
    return result.rows[0] ?? null;
  }

  private mapJobToExport(job: JobRow): QuickBooksExportDto {
    const payload = parseJsonRecord(job.payload);
    const result = job.result ? parseJsonRecord(job.result) : {};
    const totalsRaw =
      result.totals && typeof result.totals === "object" && !Array.isArray(result.totals)
        ? (result.totals as Record<string, unknown>)
        : null;
    const lines = Array.isArray(result.lines)
      ? result.lines
          .filter(
            (line): line is Record<string, unknown> => typeof line === "object" && line !== null,
          )
          .map((line) => ({
            account: String(line.account ?? ""),
            side: line.side === "debit" ? ("debit" as const) : ("credit" as const),
            amountCents: num(line.amountCents),
          }))
      : [];
    return {
      jobId: job.id,
      closeId: job.aggregate_id,
      businessDate: String(payload.businessDate ?? ""),
      revision: num(payload.revision),
      status:
        job.status === "pending" ||
        job.status === "processing" ||
        job.status === "succeeded" ||
        job.status === "failed" ||
        job.status === "dlq"
          ? job.status
          : "failed",
      attempts: Number(job.attempts),
      maxAttempts: Number(job.max_attempts),
      lastError: job.last_error,
      externalRef: job.external_ref,
      journalId: typeof result.journalId === "string" ? result.journalId : null,
      exportedAt: iso(job.completed_at),
      nextAttemptAt: iso(job.next_attempt_at),
      totals: totalsRaw
        ? {
            netSalesCents: num(totalsRaw.netSalesCents),
            gstCents: num(totalsRaw.gstCents),
            qstCents: num(totalsRaw.qstCents),
            taxCents: num(totalsRaw.taxCents),
            tipsCents: num(totalsRaw.tipsCents),
            serviceChargeCents: num(totalsRaw.serviceChargeCents),
            totalSalesCents: num(totalsRaw.totalSalesCents),
            paymentsCents: num(totalsRaw.paymentsCents),
            refundsCents: num(totalsRaw.refundsCents),
            cashExpectedCents: num(totalsRaw.cashExpectedCents),
            cardExpectedCents: num(totalsRaw.cardExpectedCents),
            varianceCents: num(totalsRaw.varianceCents),
          }
        : null,
      lines,
    };
  }

  private async buildQuickBooksStatus(
    client: PoolClient,
    venueId: string,
    now: Date,
  ): Promise<QuickBooksStatusDto> {
    const connection = await this.loadConnectionRow(client, venueId, false);
    const token = connection ? await this.loadTokenRow(client, connection.id) : null;
    const countsResult = await client.query<{
      pending: number;
      processing: number;
      succeeded: number;
      failed: number;
      dlq: number;
    }>(
      `select
         count(*) filter (where status = 'pending')::int as pending,
         count(*) filter (where status = 'processing')::int as processing,
         count(*) filter (where status = 'succeeded')::int as succeeded,
         count(*) filter (where status = 'failed')::int as failed,
         count(*) filter (where status = 'dlq')::int as dlq
       from integration_job
       where venue_id = $1 and provider = $2`,
      [venueId, PROVIDER],
    );
    const jobs = await client.query<JobRow>(
      `select * from integration_job
       where venue_id = $1 and provider = $2
       order by created_at desc, id desc
       limit 5`,
      [venueId, PROVIDER],
    );
    const state =
      !connection || connection.status === "disconnected"
        ? "disconnected"
        : connection.status === "reauth_required"
          ? "reauth_required"
          : "connected";
    let realmId: string | null = null;
    if (token) {
      try {
        const decrypted = this.decryptCredentials(token.token_ciphertext);
        realmId = decrypted.realmId;
      } catch {
        realmId = null;
      }
    }
    return {
      venueId,
      provider: "quickbooks",
      mode: "sandbox",
      state,
      connected: state === "connected",
      reauthRequired: state === "reauth_required",
      serverTime: now.toISOString(),
      connection: connection
        ? {
            id: connection.id,
            status: connection.status,
            lastSyncAt: iso(connection.last_sync_at),
            updatedAt: iso(connection.updated_at),
            credentialsConfigured: Boolean(connection.credentials_ref),
            realmId,
          }
        : null,
      token: token
        ? {
            expiresAt: iso(token.access_expires_at),
            refreshedAt: iso(token.refreshed_at),
            revokedAt: iso(token.revoked_at),
          }
        : null,
      counts: {
        pending: num(countsResult.rows[0]?.pending),
        processing: num(countsResult.rows[0]?.processing),
        succeeded: num(countsResult.rows[0]?.succeeded),
        failed: num(countsResult.rows[0]?.failed),
        dlq: num(countsResult.rows[0]?.dlq),
      },
      recentExports: jobs.rows.map((job) => this.mapJobToExport(job)),
    };
  }

  private async processQuickBooksJob(
    client: PoolClient,
    tenantId: string,
    venue: VenueRow,
    jobId: string,
    actorId: string,
    meta: RequestMeta,
  ): Promise<JobRow | null> {
    const initial = await this.loadJobById(client, jobId);
    if (!initial) {
      return null;
    }
    if (initial.status === "succeeded") {
      return initial;
    }
    const claimed = await client.query<JobRow>(
      `update integration_job
       set status = 'processing', attempts = attempts + 1, updated_at = now()
       where id = $1
       returning *`,
      [jobId],
    );
    const job = claimed.rows[0];
    if (!job) {
      return null;
    }
    const payload = parseJsonRecord(job.payload);
    const closeId = String(payload.closeId ?? job.aggregate_id);
    const businessDate = String(payload.businessDate ?? "");
    const revision = num(payload.revision);
    const close = await this.loadCloseById(client, venue.id, closeId);
    try {
      if (!close) {
        throw new Error("close_not_found");
      }
      const connection = await this.loadConnectionRow(client, venue.id, true);
      if (!connection || connection.status === "disconnected") {
        throw new QuickBooksNotConnectedError();
      }
      if (connection.status === "reauth_required") {
        throw new QuickBooksReauthRequiredError();
      }
      const token = await this.ensureToken(client, tenantId, venue, connection);
      const credentials = this.decryptCredentials(token.token_ciphertext);
      if (token.revoked_at || credentials.accessToken.includes("revoked")) {
        throw new QuickBooksAuthError();
      }
      const exportPayload = buildQuickBooksCloseExport({
        closeId: close.id,
        revision: close.revision,
        currency: venue.currency,
        generatedAt: new Date(close.closed_at).toISOString(),
        snapshot: close.snapshot,
      });
      const request: QuickBooksDailyCloseRequest = {
        venueId: venue.id,
        closeId: close.id,
        revision: close.revision,
        businessDate: close.business_date,
        currency: venue.currency,
        totals: exportPayload.totals,
        exportData: exportPayload as unknown as Record<string, unknown>,
      };
      const result = await this.quickBooks.exportDailyClose(credentials.accessToken, request);
      const updated = await client.query<JobRow>(
        `update integration_job
         set status = 'succeeded', last_error = null, result = $2::jsonb,
             external_ref = $3, completed_at = now(), next_attempt_at = now(), updated_at = now()
         where id = $1
         returning *`,
        [
          job.id,
          JSON.stringify({
            export: exportPayload,
            totals: result.totals,
            lines: result.lines,
            journalId: result.journalId,
          }),
          result.externalId,
        ],
      );
      await client.query(
        `update integration_connection
         set status = 'connected', last_sync_at = now(), updated_at = now()
         where id = $1`,
        [connection.id],
      );
      await appendAudit(client, {
        tenantId,
        venueId: venue.id,
        actorId,
        action: "integration.quickbooks.exported",
        entity: "integration_job",
        entityId: job.id,
        after: {
          provider: PROVIDER,
          closeId,
          businessDate,
          revision,
          externalId: result.externalId,
          journalId: result.journalId,
          idempotent: result.idempotent,
          totals: result.totals,
        },
        meta,
      });
      return updated.rows[0] ?? job;
    } catch (error) {
      const auth =
        error instanceof QuickBooksAuthError || error instanceof QuickBooksReauthRequiredError;
      const notConnected = error instanceof QuickBooksNotConnectedError;
      const code = auth
        ? "reauth_required"
        : notConnected
          ? "not_connected"
          : error instanceof QuickBooksUnavailableError
            ? "quickbooks_unavailable"
            : error instanceof Error && error.message === "close_not_found"
              ? "close_not_found"
              : "quickbooks_error";
      const connection = await this.loadConnectionRow(client, venue.id, true);
      let nextStatus = "failed";
      let nextAttemptAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      if (auth && connection) {
        await client.query(
          `update integration_connection set status = 'reauth_required', updated_at = now()
           where id = $1`,
          [connection.id],
        );
      }
      if (!auth && !notConnected) {
        const failure = integrationFailureOutcome({
          attempts: job.attempts,
          maxAttempts: job.max_attempts,
        });
        nextStatus = failure.status;
        nextAttemptAt = failure.nextAttemptAt ? new Date(failure.nextAttemptAt) : new Date();
        if (failure.deadLettered) {
          await appendAudit(client, {
            tenantId,
            venueId: venue.id,
            actorId,
            action: "integration.quickbooks.job_dlq",
            entity: "integration_job",
            entityId: job.id,
            before: { status: "processing", attempts: job.attempts - 1 },
            after: {
              provider: PROVIDER,
              jobType: JOB_TYPE,
              closeId,
              businessDate,
              revision,
              attempts: job.attempts,
              maxAttempts: job.max_attempts,
              lastError: code,
              status: "dlq",
            },
            meta,
          });
        }
      }
      const updated = await client.query<JobRow>(
        `update integration_job
         set status = $2, last_error = $3, next_attempt_at = $4, completed_at = null,
             result = $5::jsonb, updated_at = now()
         where id = $1
         returning *`,
        [job.id, nextStatus, code, nextAttemptAt, JSON.stringify({ code })],
      );
      await appendAudit(client, {
        tenantId,
        venueId: venue.id,
        actorId,
        action: "integration.quickbooks.export_failed",
        entity: "integration_job",
        entityId: job.id,
        after: {
          provider: PROVIDER,
          closeId,
          businessDate,
          revision,
          code,
          status: nextStatus,
          attempts: job.attempts,
        },
        meta,
      });
      return updated.rows[0] ?? job;
    }
  }
}
