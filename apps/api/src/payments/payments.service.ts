import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { recordPayment } from "@vif/db";
import { serviceDateForInstant, serviceDayBounds, stableStringify } from "@vif/domain";
import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
  INTEGRATION_RETRY_POLICY,
  integrationFailureOutcome,
  MonerisAuthError,
  type MonerisChargeResult,
  type MonerisClient,
  type MonerisCredentials,
  MonerisIntegrationError,
  type MonerisRefundResult,
  MonerisSandboxClient,
  type MonerisSettlementReport,
  type MonerisTerminalOutcome,
  type MonerisTerminalResult,
  MonerisUnavailableError,
  verifyMonerisWebhookSignature,
} from "@vif/integrations";
import type { PoolClient } from "pg";
import { appendAudit } from "../audit/audit.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { API_CONFIG } from "../config/config.module.js";
import { DatabaseService } from "../database/database.service.js";
import type { ApiConfig } from "../env.js";
import { ProblemException, validationProblem } from "../problem.js";
import {
  type MonerisConnectInput,
  type MonerisJobDto,
  type MonerisRetryInput,
  type MonerisStatusDto,
  type MonerisSyncInput,
  type MonerisTerminalPairInput,
  monerisWebhookSchema,
  type PaymentContextDto,
  type PaymentContextQuery,
  type PaymentDto,
  type PaymentIntentDto,
  type PaymentIntentInput,
  type PaymentIntentMethod,
  type PaymentIntentTimelineEntry,
  type PaymentListDto,
  type PaymentReceiptInput,
  type PaymentRefundDto,
  type PaymentRefundInput,
  type PaymentsListQuery,
  type ReceiptChannel,
  type SettlementDiscrepancy,
  type SettlementDto,
  type TerminalDto,
  type TerminalHealth,
} from "./payments.js";

const PROVIDER = "moneris";
const MANUAL_PROVIDER = "moneris_manual";
const SETTLEMENT_TOLERANCE_CENTS = 1;

interface VenueRow {
  id: string;
  tenant_id: string;
  name: string;
  timezone: string;
  currency: string;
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

interface TerminalRow {
  id: string;
  tenant_id: string;
  venue_id: string;
  provider: string;
  terminal_id: string;
  label: string;
  status: string;
  health: string;
  sandbox_outcome: string;
  last_health_check_at: Date | null;
  last_seen_at: Date | null;
  metadata: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

interface CheckRow {
  id: string;
  tenant_id: string;
  venue_id: string;
  status: string;
  total_cents: number;
  tip_cents: number;
  timezone: string;
}

interface IntentRow {
  id: string;
  tenant_id: string;
  venue_id: string;
  check_id: string;
  provider: string;
  terminal_id: string | null;
  idempotency_key: string;
  request_hash: string;
  amount_cents: number;
  tip_cents: number;
  status: string;
  provider_ref: string | null;
  auth_code: string | null;
  failure_code: string | null;
  failure_message: string | null;
  manual_reference: string | null;
  payment_id: string | null;
  status_history: Array<Record<string, unknown>>;
  metadata: Record<string, unknown>;
  completed_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface PaymentRow {
  id: string;
  tenant_id: string;
  venue_id: string;
  check_id: string;
  provider: string;
  provider_ref: string | null;
  amount_cents: number;
  tip_cents: number;
  status: string;
  created_at: Date;
  auth_code: string | null;
}

interface RefundRow {
  id: string;
  tenant_id: string;
  venue_id: string;
  payment_id: string;
  check_id: string;
  provider: string;
  provider_ref: string;
  idempotency_key: string;
  request_hash: string;
  amount_cents: number;
  tip_cents: number;
  reason: string;
  status: string;
  auth_code: string | null;
  requested_by: string | null;
  approved_by: string | null;
  created_at: Date;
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
  id: string;
  tenant_id: string;
  venue_id: string;
  provider: string;
  business_date: string;
  batch_ref: string;
  status: string;
  remote_gross_cents: number;
  remote_refund_cents: number;
  remote_net_cents: number;
  remote_tips_cents: number;
  local_gross_cents: number;
  local_refund_cents: number;
  local_net_cents: number;
  local_tips_cents: number;
  pos_sales_cents: number | null;
  variance_cents: number;
  tolerance_cents: number;
  discrepancies: Array<Record<string, unknown>>;
  readback_at: Date;
  created_at: Date;
  updated_at: Date;
}

interface JobHandlerOutcome {
  result: Record<string, unknown>;
  externalRef: string | null;
  apply: (client: PoolClient, job: JobRow) => Promise<void>;
}

interface JobProcessResult {
  id: string;
  status: string;
  lastError: string | null;
}

class MonerisReauthRequiredError extends Error {
  constructor() {
    super("reauth_required");
    this.name = "MonerisReauthRequiredError";
  }
}

class MonerisNotConnectedError extends Error {
  constructor() {
    super("not_connected");
    this.name = "MonerisNotConnectedError";
  }
}

type CredentialOutcome =
  | { kind: "token"; accessToken: string; storeId: string }
  | { kind: "reauth" }
  | { kind: "not_connected" }
  | { kind: "outage" };

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJsonRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return isRecord(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return isRecord(value) ? value : {};
}

function parseJsonArray(value: unknown): Array<Record<string, unknown>> {
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.filter(isRecord) : [];
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function isSimulatedOutage(credentialsRef: string | null): boolean {
  const ref = (credentialsRef ?? "").toLowerCase();
  return ref.includes("fail") || ref.includes("simulate_failure") || ref.includes("outage");
}

function errorCode(error: unknown): string {
  if (error instanceof MonerisReauthRequiredError) {
    return "reauth_required";
  }
  if (error instanceof MonerisNotConnectedError) {
    return "not_connected";
  }
  if (error instanceof MonerisIntegrationError) {
    return error.code;
  }
  return error instanceof Error ? error.message.slice(0, 120) || error.name : "integration_error";
}

function mapTerminalRow(row: TerminalRow, effectiveHealth?: TerminalHealth): TerminalDto {
  return {
    id: row.id,
    terminalId: row.terminal_id,
    label: row.label,
    status: row.status === "paired" ? "paired" : "unpaired",
    health: (effectiveHealth ?? (row.health as TerminalHealth)) || "unknown",
    lastHealthCheckAt: toIso(row.last_health_check_at),
    lastSeenAt: toIso(row.last_seen_at),
    createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    updatedAt: toIso(row.updated_at) ?? new Date().toISOString(),
  };
}

function mapRefundRow(row: RefundRow): PaymentRefundDto {
  return {
    id: row.id,
    paymentId: row.payment_id,
    provider: "moneris",
    providerRef: row.provider_ref,
    amountCents: row.amount_cents,
    tipCents: row.tip_cents,
    reason: row.reason,
    status: row.status,
    authCode: row.auth_code,
    requestedBy: row.requested_by,
    approvedBy: row.approved_by,
    createdAt: toIso(row.created_at) ?? new Date().toISOString(),
  };
}

function mapIntentRow(row: IntentRow, duplicate: boolean): PaymentIntentDto {
  const metadata = parseJsonRecord(row.metadata);
  const modeRaw = metadata.mode;
  const mode: PaymentIntentDto["mode"] =
    modeRaw === "standalone"
      ? "standalone"
      : modeRaw === "offline_queue"
        ? "offline_queue"
        : modeRaw === "cash"
          ? "cash"
          : "terminal";
  const methodRaw = metadata.method ?? modeRaw;
  const method: PaymentIntentMethod =
    methodRaw === "cash"
      ? "cash"
      : methodRaw === "standalone" || mode === "standalone"
        ? "standalone"
        : "terminal";
  const receipt = isRecord(metadata.receipt) ? metadata.receipt : {};
  const receiptRaw = receipt.channel;
  const receiptChannel: ReceiptChannel =
    receiptRaw === "email" || receiptRaw === "sms" || receiptRaw === "print" ? receiptRaw : "none";
  const last4 =
    typeof metadata.last4 === "string" && /^\d{4}$/.test(metadata.last4) ? metadata.last4 : null;
  const cashTenderedCents =
    typeof metadata.cashTenderedCents === "number" && Number.isInteger(metadata.cashTenderedCents)
      ? metadata.cashTenderedCents
      : null;
  const changeCents =
    typeof metadata.changeCents === "number" && Number.isInteger(metadata.changeCents)
      ? metadata.changeCents
      : null;
  const timeline: PaymentIntentTimelineEntry[] = parseJsonArray(row.status_history).map(
    (entry) => ({
      status: typeof entry.status === "string" ? entry.status : "unknown",
      at: typeof entry.at === "string" ? entry.at : new Date().toISOString(),
    }),
  );
  return {
    id: row.id,
    checkId: row.check_id,
    provider: "moneris",
    method,
    terminalId: row.terminal_id,
    amountCents: row.amount_cents,
    tipCents: row.tip_cents,
    chargeCents: row.amount_cents + row.tip_cents,
    status: row.status,
    providerRef: row.provider_ref,
    authCode: row.auth_code,
    last4,
    failureCode: row.failure_code,
    failureMessage: row.failure_message,
    paymentId: row.payment_id,
    manualReference: row.manual_reference,
    cashTenderedCents,
    changeCents,
    receiptChannel,
    mode,
    duplicate,
    timeline,
    createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    updatedAt: toIso(row.updated_at) ?? new Date().toISOString(),
    completedAt: toIso(row.completed_at),
  };
}

function mapSettlementRow(row: SettlementRow): SettlementDto {
  return {
    id: row.id,
    businessDate: row.business_date,
    batchRef: row.batch_ref,
    status: row.status === "matched" ? "matched" : "discrepancy",
    remoteGrossCents: row.remote_gross_cents,
    remoteRefundCents: row.remote_refund_cents,
    remoteNetCents: row.remote_net_cents,
    remoteTipsCents: row.remote_tips_cents,
    localGrossCents: row.local_gross_cents,
    localRefundCents: row.local_refund_cents,
    localNetCents: row.local_net_cents,
    localTipsCents: row.local_tips_cents,
    posSalesCents: row.pos_sales_cents,
    varianceCents: row.variance_cents,
    toleranceCents: row.tolerance_cents,
    discrepancies: parseJsonArray(row.discrepancies).map((entry) => ({
      field: typeof entry.field === "string" ? entry.field : "unknown",
      localCents: typeof entry.localCents === "number" ? entry.localCents : null,
      remoteCents: typeof entry.remoteCents === "number" ? entry.remoteCents : null,
      deltaCents: typeof entry.deltaCents === "number" ? entry.deltaCents : 0,
      toleranceCents: typeof entry.toleranceCents === "number" ? entry.toleranceCents : 1,
      message: typeof entry.message === "string" ? entry.message : "",
    })),
    readbackAt: toIso(row.readback_at) ?? new Date().toISOString(),
  };
}

function compareSettlement(input: {
  remote: MonerisSettlementReport;
  localGrossCents: number;
  localRefundCents: number;
  localNetCents: number;
  localTipsCents: number;
  posSalesCents: number | null;
}): {
  status: "matched" | "discrepancy";
  varianceCents: number;
  discrepancies: SettlementDiscrepancy[];
} {
  const discrepancies: SettlementDiscrepancy[] = [];
  const varianceCents = input.remote.netCents - input.localNetCents;
  if (Math.abs(varianceCents) > SETTLEMENT_TOLERANCE_CENTS) {
    discrepancies.push({
      field: "moneris_vs_vif",
      localCents: input.localNetCents,
      remoteCents: input.remote.netCents,
      deltaCents: varianceCents,
      toleranceCents: SETTLEMENT_TOLERANCE_CENTS,
      message: `Moneris batch net differs from Vif Moneris payments by ${Math.abs(varianceCents)} cents.`,
    });
  }
  if (input.posSalesCents !== null) {
    const posDelta = input.posSalesCents - input.localNetCents;
    if (Math.abs(posDelta) > SETTLEMENT_TOLERANCE_CENTS) {
      discrepancies.push({
        field: "pos_vs_vif",
        localCents: input.localNetCents,
        remoteCents: input.posSalesCents,
        deltaCents: posDelta,
        toleranceCents: SETTLEMENT_TOLERANCE_CENTS,
        message: `POS sales readback differs from Vif Moneris payments by ${Math.abs(posDelta)} cents.`,
      });
    }
  }
  return {
    status: discrepancies.length === 0 ? "matched" : "discrepancy",
    varianceCents,
    discrepancies,
  };
}

function sanitizeWebhookData(data: Record<string, unknown>): Record<string, unknown> {
  const allowed = [
    "intentId",
    "paymentId",
    "providerRef",
    "refundRef",
    "status",
    "authCode",
    "failureCode",
    "failureMessage",
    "amountCents",
    "tipCents",
    "paymentRef",
  ];
  const safe: Record<string, unknown> = {};
  for (const key of allowed) {
    const value = data[key];
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      safe[key] = value;
    }
  }
  return safe;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly client: MonerisClient = new MonerisSandboxClient();
  private readonly encryptionKey: string;
  private readonly webhookSecret: string;
  private readonly offlineLimitCents: number;
  private readonly configuredStoreId: string | null;
  private readonly configuredApiToken: string | null;

  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
    @Inject(API_CONFIG) config: ApiConfig,
  ) {
    this.encryptionKey = config.integrations.encryptionKey;
    this.webhookSecret = config.integrations.monerisWebhookSecret;
    this.offlineLimitCents = config.integrations.monerisOfflineLimitCents;
    this.configuredStoreId = config.integrations.monerisStoreId;
    this.configuredApiToken = config.integrations.monerisApiToken;
  }

  // -------------------------------------------------------------------------
  // Moneris partner credentials and terminals
  // -------------------------------------------------------------------------

  async connect(
    actor: Actor,
    venueId: string,
    input: MonerisConnectInput,
    meta: RequestMeta,
  ): Promise<MonerisStatusDto> {
    await this.assertManage(actor, venueId, meta);
    const code =
      input.authorizationCode ??
      (input.apiToken ? `token:${input.apiToken}` : undefined) ??
      `sandbox-moneris-${venueId}`;
    let credentials: MonerisCredentials;
    try {
      credentials = await this.client.connect({
        code,
        ...(input.storeId ? { storeId: input.storeId } : {}),
        ...(input.apiToken ? { apiToken: input.apiToken } : {}),
      });
    } catch (error) {
      if (error instanceof MonerisAuthError) {
        throw new ProblemException("validation", {
          detail: error.message,
          errors: [
            {
              field: "authorizationCode",
              code: error.code,
              message: error.message,
            },
          ],
        });
      }
      throw error;
    }
    const ciphertext = this.encryptCredentials(
      credentials.storeId,
      credentials.accessToken,
      credentials.refreshToken,
    );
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
             values ($1, $2, $3, 'moneris', 'connected', null, now())`,
            [connectionId, actor.tenantId, venueId],
          );
          connection = (await this.loadConnectionRow(client, venueId, true)) as ConnectionRow;
        } else {
          await client.query(
            `update integration_connection
             set status = 'connected', last_sync_at = now(), updated_at = now()
             where id = $1`,
            [connection.id],
          );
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
             values ($1, $2, $3, 'moneris', $4, $5, 'v1', $6, $7, $8, now())`,
            [
              tokenId,
              actor.tenantId,
              venueId,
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
           set status = 'connected', credentials_ref = $2, last_sync_at = now(), updated_at = now()
           where id = $1`,
          [connection.id, credentialsRef],
        );
        let pairedTerminalId: string | null = null;
        if (input.terminalId) {
          const paired = await this.pairTerminalTx(client, actor.tenantId, venueId, {
            terminalId: input.terminalId,
            label: input.terminalId,
            sandboxOutcome: "approved",
            accessToken: credentials.accessToken,
          });
          pairedTerminalId = paired.terminal_id;
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "integration.moneris.terminal_paired",
            entity: "payment_terminal",
            entityId: paired.id,
            after: { provider: PROVIDER, terminalId: paired.terminal_id, health: paired.health },
            meta,
          });
        }
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "integration.moneris.connected",
          entity: "integration_connection",
          entityId: connection.id,
          before: { provider: PROVIDER, status: previousStatus },
          after: {
            provider: PROVIDER,
            status: "connected",
            storeId: credentials.storeId,
            tokenRef: credentialsRef,
            scopes: credentials.scopes,
            expiresAt: accessExpiresAt.toISOString(),
            pairedTerminalId,
          },
          meta,
        });
        return this.buildStatus(client, venueId);
      },
    );
  }

  async disconnect(actor: Actor, venueId: string, meta: RequestMeta): Promise<MonerisStatusDto> {
    await this.assertManage(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const connection = await this.loadConnectionRow(client, venueId, true);
        if (!connection) {
          return this.buildStatus(client, venueId);
        }
        const token = await this.loadTokenRow(client, connection.id);
        if (token) {
          try {
            const decrypted = this.decryptCredentials(token.token_ciphertext);
            await this.client.revokeToken(decrypted.refreshToken);
            await this.client.revokeToken(decrypted.accessToken);
          } catch {
            // Revocation is best-effort; local credential material is still deleted.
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
        await client.query(
          `update payment_terminal
           set status = 'unpaired', health = 'offline', updated_at = now()
           where venue_id = $1 and provider = 'moneris' and status = 'paired'`,
          [venueId],
        );
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "integration.moneris.disconnected",
          entity: "integration_connection",
          entityId: connection.id,
          before: { provider: PROVIDER, status: connection.status },
          after: { provider: PROVIDER, status: "disconnected", credentialsDeleted: Boolean(token) },
          meta,
        });
        return this.buildStatus(client, venueId);
      },
    );
  }

  async status(actor: Actor, venueId: string, meta: RequestMeta): Promise<MonerisStatusDto> {
    await this.assertManage(actor, venueId, meta);
    return this.loadStatus(actor.tenantId, venueId);
  }

  async pairTerminal(
    actor: Actor,
    venueId: string,
    input: MonerisTerminalPairInput,
    meta: RequestMeta,
  ): Promise<MonerisStatusDto> {
    await this.assertManage(actor, venueId, meta);
    const terminalId = input.terminalId ?? `term-${randomUUID().slice(0, 6)}`;
    const label = input.label ?? terminalId;
    const outcome: MonerisTerminalOutcome = input.sandboxOutcome ?? "approved";
    let accessToken: string;
    try {
      const credentials = await this.ensureMonerisAccessToken(
        actor.tenantId,
        venueId,
        actor.userId,
        meta,
      );
      accessToken = credentials.accessToken;
    } catch (error) {
      throw this.mapMonerisError(error);
    }
    let result: MonerisTerminalResult;
    try {
      result = await this.client.pairTerminal(accessToken, {
        venueId,
        terminalId,
        label,
        sandboxOutcome: outcome,
      });
    } catch (error) {
      throw this.mapMonerisError(error);
    }
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const row = await this.upsertTerminal(client, actor.tenantId, venueId, {
          terminalId,
          label,
          status: "paired",
          health: result.health,
          sandboxOutcome: outcome,
          metadata: { pairedAt: result.pairedAt },
          touchHealth: true,
        });
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "integration.moneris.terminal_paired",
          entity: "payment_terminal",
          entityId: row.id,
          after: {
            provider: PROVIDER,
            terminalId: row.terminal_id,
            label: row.label,
            health: row.health,
          },
          meta,
        });
        return this.buildStatus(client, venueId);
      },
    );
  }

  async unpairTerminal(
    actor: Actor,
    venueId: string,
    terminalId: string,
    meta: RequestMeta,
  ): Promise<MonerisStatusDto> {
    await this.assertManage(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const result = await client.query<{ id: string }>(
          `update payment_terminal
           set status = 'unpaired', health = 'offline', updated_at = now()
           where venue_id = $1 and provider = 'moneris' and terminal_id = $2
           returning id`,
          [venueId, terminalId],
        );
        const row = result.rows[0];
        if (!row) {
          throw new ProblemException("not_found", { detail: "Terminal not found." });
        }
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "integration.moneris.terminal_unpaired",
          entity: "payment_terminal",
          entityId: row.id,
          after: { provider: PROVIDER, terminalId, status: "unpaired", health: "offline" },
          meta,
        });
        return this.buildStatus(client, venueId);
      },
    );
  }

  async checkTerminalHealth(
    actor: Actor,
    venueId: string,
    terminalId: string,
    meta: RequestMeta,
  ): Promise<MonerisStatusDto> {
    await this.assertManage(actor, venueId, meta);
    const terminal = await this.database.withAppContext({ tenantId: actor.tenantId }, (client) =>
      this.findTerminal(client, venueId, terminalId),
    );
    if (!terminal) {
      throw new ProblemException("not_found", { detail: "Terminal not found." });
    }
    if (terminal.status !== "paired") {
      throw new ProblemException("conflict", {
        detail: "Terminal is not paired.",
        errors: [
          { field: "terminalId", code: "terminal_not_paired", message: "Pair the terminal first." },
        ],
      });
    }
    let credentials: { accessToken: string };
    try {
      credentials = await this.ensureMonerisAccessToken(
        actor.tenantId,
        venueId,
        actor.userId,
        meta,
      );
    } catch (error) {
      throw this.mapMonerisError(error);
    }
    let health: TerminalHealth;
    try {
      const result = await this.client.terminalHealth(credentials.accessToken, {
        venueId,
        terminalId,
        sandboxOutcome: terminal.sandbox_outcome as MonerisTerminalOutcome,
      });
      health = result.health;
    } catch (error) {
      throw this.mapMonerisError(error);
    }
    await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await client.query(
          `update payment_terminal
           set health = $2, last_health_check_at = now(), last_seen_at = now(), updated_at = now()
           where id = $1`,
          [terminal.id, health],
        );
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "integration.moneris.terminal_health_checked",
          entity: "payment_terminal",
          entityId: terminal.id,
          after: { provider: PROVIDER, terminalId, health },
          meta,
        });
      },
    );
    if (health === "healthy") {
      await this.processDueJobs(actor.tenantId, venueId, { actorId: actor.userId, meta });
    }
    return this.loadStatus(actor.tenantId, venueId);
  }

  async sync(
    actor: Actor,
    venueId: string,
    input: MonerisSyncInput,
    meta: RequestMeta,
  ): Promise<MonerisStatusDto> {
    await this.assertManage(actor, venueId, meta);
    const prep = await this.database.withAppContext(
      { tenantId: actor.tenantId },
      async (client) => {
        const venue = await this.loadVenue(client, venueId);
        const connection = await this.loadConnectionRow(client, venueId);
        if (!connection || connection.status === "disconnected") {
          throw new ProblemException("conflict", {
            detail: "Moneris is not connected.",
            errors: [
              { field: "provider", code: "not_connected", message: "Connect Moneris first." },
            ],
          });
        }
        if (connection.status === "reauth_required") {
          throw new ProblemException("conflict", {
            detail: "Moneris credentials expired. Reconnect Moneris to continue.",
            errors: [{ field: "provider", code: "reauth_required", message: "Reconnect Moneris." }],
          });
        }
        const businessDate = input.date ?? serviceDateForInstant(new Date(), venue.timezone);
        if (!serviceDayBounds(businessDate, venue.timezone)) {
          throw new ProblemException("validation", {
            detail: "Date must be a valid calendar date.",
            errors: [{ field: "date", code: "invalid_date", message: "Invalid date." }],
          });
        }
        return { connectionId: connection.id, businessDate };
      },
    );
    const jobIds: string[] = [];
    const dueBefore = await this.processDueJobs(actor.tenantId, venueId, {
      actorId: actor.userId,
      meta,
    });
    for (const result of dueBefore) {
      jobIds.push(result.id);
    }
    const queued = await this.enqueueJob(actor.tenantId, venueId, {
      jobType: "settlement_readback",
      aggregateType: "payment_settlement",
      aggregateId: `${venueId}:${prep.businessDate}`,
      idempotencyKey: `moneris.settlement:${prep.businessDate}:${randomUUID()}`,
      payload: { businessDate: prep.businessDate, manual: true, actorId: actor.userId },
    });
    if (queued) {
      await this.processJob(actor.tenantId, venueId, queued.id, {
        actorId: actor.userId,
        meta,
      });
      jobIds.push(queued.id);
    }
    await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "integration.moneris.synced",
          entity: "integration_connection",
          entityId: prep.connectionId,
          after: {
            provider: PROVIDER,
            businessDate: prep.businessDate,
            manual: true,
            jobIds,
          },
          meta,
        });
      },
    );
    return this.loadStatus(actor.tenantId, venueId);
  }

  async retry(
    actor: Actor,
    venueId: string,
    input: MonerisRetryInput,
    meta: RequestMeta,
  ): Promise<MonerisStatusDto> {
    await this.assertManage(actor, venueId, meta);
    const reset = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const connection = await this.loadConnectionRow(client, venueId);
        if (!connection || connection.status === "disconnected") {
          throw new ProblemException("conflict", {
            detail: "Moneris is not connected.",
            errors: [
              { field: "provider", code: "not_connected", message: "Connect Moneris first." },
            ],
          });
        }
        if (connection.status === "reauth_required") {
          throw new ProblemException("conflict", {
            detail: "Moneris credentials expired. Reconnect Moneris to continue.",
            errors: [{ field: "provider", code: "reauth_required", message: "Reconnect Moneris." }],
          });
        }
        if (input.jobId) {
          const jobResult = await client.query<{ id: string; status: string }>(
            `select id, status from integration_job
             where id = $1 and venue_id = $2 and provider = 'moneris' for update`,
            [input.jobId, venueId],
          );
          const job = jobResult.rows[0];
          if (!job) {
            throw new ProblemException("not_found", { detail: "Integration job not found." });
          }
          if (job.status === "processing") {
            throw new ProblemException("conflict", { detail: "This job is currently processing." });
          }
          await client.query(
            `update integration_job
             set status = 'pending', attempts = 0, last_error = null, next_attempt_at = now(),
                 completed_at = null, result = null, updated_at = now()
             where id = $1`,
            [job.id],
          );
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "integration.moneris.retried",
            entity: "integration_job",
            entityId: job.id,
            after: { provider: PROVIDER, jobIds: [job.id], count: 1 },
            meta,
          });
          return [job.id];
        }
        const rows = await client.query<{ id: string }>(
          `update integration_job
           set status = 'pending', attempts = 0, last_error = null, next_attempt_at = now(),
               completed_at = null, result = null, updated_at = now()
           where venue_id = $1 and provider = 'moneris' and status in ('failed', 'dlq')
           returning id`,
          [venueId],
        );
        const ids = rows.rows.map((row) => row.id);
        if (ids.length > 0) {
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "integration.moneris.retried",
            entity: "integration_job",
            entityId: null,
            after: { provider: PROVIDER, jobIds: ids, count: ids.length },
            meta,
          });
        }
        return ids;
      },
    );
    for (const jobId of reset) {
      await this.processJob(actor.tenantId, venueId, jobId, { actorId: actor.userId, meta });
    }
    return this.loadStatus(actor.tenantId, venueId);
  }

  // -------------------------------------------------------------------------
  // Payment intents, refunds, and lists
  // -------------------------------------------------------------------------

  async createIntent(
    actor: Actor,
    venueId: string,
    input: PaymentIntentInput,
    headerKey: string | undefined,
    meta: RequestMeta,
  ): Promise<PaymentIntentDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "take_payment", {}, meta, {
      venueId,
      checkId: input.checkId,
    });
    const method: PaymentIntentMethod =
      input.method ?? (input.standaloneReference ? "standalone" : "terminal");
    if (method === "standalone" && !input.standaloneReference) {
      throw new ProblemException("validation", {
        detail: "A manual reference is required for standalone payments.",
        errors: [
          {
            field: "standaloneReference",
            code: "manual_reference_required",
            message: "Provide a manual reference (3 to 80 characters).",
          },
        ],
      });
    }
    const idempotencyKey = (headerKey ?? input.idempotencyKey ?? "").trim();
    if (idempotencyKey.length < 8 || idempotencyKey.length > 200) {
      throw new ProblemException("validation", {
        detail: "A valid Idempotency-Key header or idempotencyKey is required.",
        errors: [
          {
            field: "Idempotency-Key",
            code: "idempotency_key_required",
            message: "Provide a unique idempotency key (8 to 200 characters).",
          },
        ],
      });
    }
    const requestHash = sha256(
      stableStringify({
        checkId: input.checkId,
        method,
        amountCents: input.amountCents ?? null,
        tipCents: input.tipCents ?? 0,
        terminalId: input.terminalId ?? null,
        standaloneReference: input.standaloneReference ?? null,
        cashTenderedCents: input.cashTenderedCents ?? null,
      }),
    );
    const preflight = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const existing = await client.query<IntentRow>(
          `select * from payment_intent
           where venue_id = $1 and provider = 'moneris' and idempotency_key = $2
           limit 1`,
          [venueId, idempotencyKey],
        );
        if (existing.rows[0]) {
          if (existing.rows[0].request_hash !== requestHash) {
            throw new ProblemException("conflict", {
              detail: "Idempotency-Key was already used with a different payment request.",
              errors: [
                {
                  field: "Idempotency-Key",
                  code: "idempotency_conflict",
                  message: "Idempotency-Key was already used with a different request body.",
                },
              ],
            });
          }
          return { kind: "existing" as const, intent: mapIntentRow(existing.rows[0], true) };
        }
        const check = await this.loadCheckForPayment(client, venueId, input.checkId, true);
        // Preflight also waits on the check lock; re-read the idempotency key
        // after acquiring it so a committed concurrent intent replays cleanly.
        const afterLockPreflight = await client.query<IntentRow>(
          `select * from payment_intent
           where venue_id = $1 and provider = 'moneris' and idempotency_key = $2
           limit 1`,
          [venueId, idempotencyKey],
        );
        if (afterLockPreflight.rows[0]) {
          if (afterLockPreflight.rows[0].request_hash !== requestHash) {
            throw new ProblemException("conflict", {
              detail: "Idempotency-Key was already used with a different payment request.",
              errors: [
                {
                  field: "Idempotency-Key",
                  code: "idempotency_conflict",
                  message: "Idempotency-Key was already used with a different request body.",
                },
              ],
            });
          }
          return {
            kind: "existing" as const,
            intent: mapIntentRow(afterLockPreflight.rows[0], true),
          };
        }
        const balanceCents = check.total_cents - (await this.paidCents(client, check.id));
        const amountCents = input.amountCents ?? balanceCents;
        this.validatePaymentAmount(amountCents, balanceCents, input.amountCents !== undefined);
        const tipCents = input.tipCents ?? 0;
        let terminal: TerminalRow | null = null;
        let connection: ConnectionRow | null = null;
        let offline = false;
        if (method === "terminal") {
          terminal = await this.resolveTerminal(client, venueId, input.terminalId);
          connection = await this.loadConnectionRow(client, venueId);
          if (!connection || connection.status === "disconnected") {
            throw new ProblemException("conflict", {
              detail: "Moneris is not connected.",
              errors: [
                { field: "provider", code: "not_connected", message: "Connect Moneris first." },
              ],
            });
          }
          if (connection.status === "reauth_required") {
            throw new ProblemException("conflict", {
              detail: "Moneris credentials expired. Reconnect Moneris to continue.",
              errors: [
                { field: "provider", code: "reauth_required", message: "Reconnect Moneris." },
              ],
            });
          }
          offline =
            isSimulatedOutage(connection.credentials_ref) ||
            terminal.sandbox_outcome === "offline" ||
            terminal.health === "offline";
        } else if (method === "standalone") {
          terminal = await this.findPairedTerminal(client, venueId, input.terminalId);
        }
        if (method === "cash") {
          const chargeCents = amountCents + tipCents;
          const tenderedCents = input.cashTenderedCents ?? chargeCents;
          if (tenderedCents < chargeCents) {
            throw new ProblemException("validation", {
              detail: "Cash tendered must cover the payment amount and tip.",
              errors: [
                {
                  field: "cashTenderedCents",
                  code: "cash_tendered_insufficient",
                  message: "Cash tendered must cover the payment amount and tip.",
                },
              ],
            });
          }
        }
        return {
          kind: "new" as const,
          method,
          amountCents,
          tipCents,
          terminal,
          connectionId: connection?.id ?? null,
          offline,
          timezone: check.timezone,
        };
      },
    );
    if (preflight.kind === "existing") {
      return preflight.intent;
    }
    let credentials: { accessToken: string; storeId: string } | null = null;
    if (preflight.method === "terminal" && !preflight.offline) {
      try {
        credentials = await this.ensureMonerisAccessToken(
          actor.tenantId,
          venueId,
          actor.userId,
          meta,
        );
      } catch (error) {
        throw this.mapMonerisError(error);
      }
    }
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const existing = await client.query<IntentRow>(
          `select * from payment_intent
           where venue_id = $1 and provider = 'moneris' and idempotency_key = $2
           limit 1`,
          [venueId, idempotencyKey],
        );
        if (existing.rows[0]) {
          if (existing.rows[0].request_hash !== requestHash) {
            throw new ProblemException("conflict", {
              detail: "Idempotency-Key was already used with a different payment request.",
              errors: [
                {
                  field: "Idempotency-Key",
                  code: "idempotency_conflict",
                  message: "Idempotency-Key was already used with a different request body.",
                },
              ],
            });
          }
          return mapIntentRow(existing.rows[0], true);
        }
        const check = await this.loadCheckForPayment(client, venueId, input.checkId, true);
        // Waiting on the check row lock may have let a concurrent identical
        // request commit; re-read the idempotency key before balance checks.
        const afterLock = await client.query<IntentRow>(
          `select * from payment_intent
           where venue_id = $1 and provider = 'moneris' and idempotency_key = $2
           limit 1`,
          [venueId, idempotencyKey],
        );
        if (afterLock.rows[0]) {
          if (afterLock.rows[0].request_hash !== requestHash) {
            throw new ProblemException("conflict", {
              detail: "Idempotency-Key was already used with a different payment request.",
              errors: [
                {
                  field: "Idempotency-Key",
                  code: "idempotency_conflict",
                  message: "Idempotency-Key was already used with a different request body.",
                },
              ],
            });
          }
          return mapIntentRow(afterLock.rows[0], true);
        }
        const balanceCents = check.total_cents - (await this.paidCents(client, check.id));
        const amountCents = input.amountCents ?? balanceCents;
        this.validatePaymentAmount(amountCents, balanceCents, input.amountCents !== undefined);
        const tipCents = input.tipCents ?? 0;
        let terminal: TerminalRow | null = null;
        let connection: ConnectionRow | null = null;
        let offline = false;
        if (method === "terminal") {
          terminal = await this.resolveTerminal(client, venueId, input.terminalId);
          connection = await this.loadConnectionRow(client, venueId);
          if (!connection || connection.status === "disconnected") {
            throw new ProblemException("conflict", {
              detail: "Moneris is not connected.",
              errors: [
                { field: "provider", code: "not_connected", message: "Connect Moneris first." },
              ],
            });
          }
          if (connection.status === "reauth_required") {
            throw new ProblemException("conflict", {
              detail: "Moneris credentials expired. Reconnect Moneris to continue.",
              errors: [
                { field: "provider", code: "reauth_required", message: "Reconnect Moneris." },
              ],
            });
          }
          offline =
            isSimulatedOutage(connection.credentials_ref) ||
            terminal.sandbox_outcome === "offline" ||
            terminal.health === "offline";
        } else if (method === "standalone") {
          terminal = await this.findPairedTerminal(client, venueId, input.terminalId);
        }
        const nowIso = new Date().toISOString();
        const intentId = newId("pit");

        if (method === "cash") {
          const chargeCents = amountCents + tipCents;
          const tenderedCents = input.cashTenderedCents ?? chargeCents;
          if (tenderedCents < chargeCents) {
            throw new ProblemException("validation", {
              detail: "Cash tendered must cover the payment amount and tip.",
              errors: [
                {
                  field: "cashTenderedCents",
                  code: "cash_tendered_insufficient",
                  message: "Cash tendered must cover the payment amount and tip.",
                },
              ],
            });
          }
          const changeCents = tenderedCents - chargeCents;
          const ref =
            input.standaloneReference?.trim() || `CASH-${intentId.slice(-8).toUpperCase()}`;
          const providerRef = `cash:${ref}`;
          const inserted = await this.insertIntentOrGet(client, {
            id: intentId,
            tenantId: actor.tenantId,
            venueId,
            checkId: check.id,
            terminalId: null,
            idempotencyKey,
            requestHash,
            amountCents,
            tipCents,
            status: "sent",
            providerRef,
            authCode: null,
            failureCode: null,
            failureMessage: null,
            manualReference: ref,
            paymentId: null,
            statusHistory: [{ status: "sent", at: nowIso }],
            metadata: {
              mode: "cash",
              method: "cash",
              manualReference: ref,
              cashTenderedCents: tenderedCents,
              changeCents,
            },
            completedAt: null,
          });
          if (inserted.duplicate) {
            return mapIntentRow(inserted.row, true);
          }
          const paymentId = newId("pay");
          await recordPayment(client, {
            id: paymentId,
            tenantId: actor.tenantId,
            venueId,
            checkId: check.id,
            provider: "cash",
            providerRef,
            amountCents,
            tipCents,
            status: "approved",
          });
          const history: PaymentIntentTimelineEntry[] = [
            { status: "sent", at: nowIso },
            { status: "approved", at: nowIso },
          ];
          const row = await this.updateIntent(client, intentId, {
            status: "approved",
            providerRef,
            authCode: null,
            failureCode: null,
            failureMessage: null,
            paymentId,
            statusHistory: history,
            completedAt: new Date(),
          });
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "payment.intent.approved",
            entity: "payment_intent",
            entityId: intentId,
            after: {
              provider: PROVIDER,
              method: "cash",
              intentId,
              checkId: check.id,
              paymentId,
              amountCents,
              tipCents,
              chargeCents,
              cashTenderedCents: tenderedCents,
              changeCents,
              providerRef,
              authCode: null,
              mode: "cash",
            },
            meta,
          });
          return mapIntentRow(row, false);
        }

        if (method === "standalone") {
          const ref = input.standaloneReference as string;
          const providerRef = `manual:${ref}`;
          const terminalId = terminal?.terminal_id ?? null;
          const inserted = await this.insertIntentOrGet(client, {
            id: intentId,
            tenantId: actor.tenantId,
            venueId,
            checkId: check.id,
            terminalId,
            idempotencyKey,
            requestHash,
            amountCents,
            tipCents,
            status: "sent",
            providerRef,
            authCode: null,
            failureCode: null,
            failureMessage: null,
            manualReference: ref,
            paymentId: null,
            statusHistory: [{ status: "sent", at: nowIso }],
            metadata: { mode: "standalone", method: "standalone", manualReference: ref },
            completedAt: null,
          });
          if (inserted.duplicate) {
            return mapIntentRow(inserted.row, true);
          }
          const paymentId = newId("pay");
          await recordPayment(client, {
            id: paymentId,
            tenantId: actor.tenantId,
            venueId,
            checkId: check.id,
            provider: MANUAL_PROVIDER,
            providerRef,
            amountCents,
            tipCents,
            status: "approved",
          });
          const history: PaymentIntentTimelineEntry[] = [
            { status: "sent", at: nowIso },
            { status: "approved", at: nowIso },
          ];
          const row = await this.updateIntent(client, intentId, {
            status: "approved",
            providerRef,
            authCode: null,
            failureCode: null,
            failureMessage: null,
            paymentId,
            statusHistory: history,
            completedAt: new Date(),
          });
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "payment.manual_reference_recorded",
            entity: "payment_intent",
            entityId: intentId,
            after: {
              provider: PROVIDER,
              intentId,
              checkId: check.id,
              paymentId,
              manualReference: ref,
              amountCents,
              tipCents,
              terminalId,
            },
            meta,
          });
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "payment.intent.approved",
            entity: "payment_intent",
            entityId: intentId,
            after: {
              provider: PROVIDER,
              method: "standalone",
              intentId,
              checkId: check.id,
              paymentId,
              terminalId,
              amountCents,
              tipCents,
              chargeCents: amountCents + tipCents,
              providerRef,
              authCode: null,
              mode: "standalone",
            },
            meta,
          });
          return mapIntentRow(row, false);
        }

        const activeTerminal = terminal as TerminalRow;
        if (offline) {
          const chargeCents = amountCents + tipCents;
          if (chargeCents > this.offlineLimitCents) {
            throw new ProblemException("conflict", {
              detail: "The terminal is offline and the amount exceeds the store-and-forward limit.",
              errors: [
                {
                  field: "terminalId",
                  code: "terminal_offline",
                  message: "Terminal is offline; use standalone fallback with a manual reference.",
                },
                {
                  field: "standaloneReference",
                  code: "manual_reference_required",
                  message: `Offline payments are limited to ${this.offlineLimitCents} cents.`,
                },
              ],
            });
          }
          const history: PaymentIntentTimelineEntry[] = [
            { status: "sent", at: nowIso },
            { status: "queued_offline", at: nowIso },
          ];
          const inserted = await this.insertIntentOrGet(client, {
            id: intentId,
            tenantId: actor.tenantId,
            venueId,
            checkId: check.id,
            terminalId: activeTerminal.terminal_id,
            idempotencyKey,
            requestHash,
            amountCents,
            tipCents,
            status: "queued_offline",
            providerRef: null,
            authCode: null,
            failureCode: null,
            failureMessage: null,
            manualReference: null,
            paymentId: null,
            statusHistory: history,
            metadata: {
              mode: "offline_queue",
              method: "terminal",
              terminalId: activeTerminal.terminal_id,
            },
            completedAt: null,
          });
          if (inserted.duplicate) {
            return mapIntentRow(inserted.row, true);
          }
          const row = inserted.row;
          await client.query(
            `insert into integration_job
               (id, tenant_id, venue_id, provider, job_type, aggregate_type, aggregate_id,
                idempotency_key, payload, status, attempts, max_attempts, next_attempt_at)
             values ($1, $2, $3, 'moneris', 'payment_forward', 'payment_intent', $4, $5,
                     $6::jsonb, 'pending', 0, $7, now())`,
            [
              newId("job"),
              actor.tenantId,
              venueId,
              intentId,
              `moneris.payment_forward:${intentId}`,
              JSON.stringify({ intentId, terminalId: activeTerminal.terminal_id }),
              INTEGRATION_RETRY_POLICY.maxAttempts,
            ],
          );
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "payment.intent.queued_offline",
            entity: "payment_intent",
            entityId: intentId,
            after: {
              provider: PROVIDER,
              intentId,
              checkId: check.id,
              terminalId: activeTerminal.terminal_id,
              amountCents,
              tipCents,
              chargeCents,
              limitCents: this.offlineLimitCents,
            },
            meta,
          });
          return mapIntentRow(row, false);
        }

        const activeCredentials = credentials as { accessToken: string; storeId: string };
        const businessDate = serviceDateForInstant(new Date(), check.timezone);
        const inserted = await this.insertIntentOrGet(client, {
          id: intentId,
          tenantId: actor.tenantId,
          venueId,
          checkId: check.id,
          terminalId: activeTerminal.terminal_id,
          idempotencyKey,
          requestHash,
          amountCents,
          tipCents,
          status: "sent",
          providerRef: null,
          authCode: null,
          failureCode: null,
          failureMessage: null,
          manualReference: null,
          paymentId: null,
          statusHistory: [{ status: "sent", at: nowIso }],
          metadata: {
            mode: "terminal",
            method: "terminal",
            terminalId: activeTerminal.terminal_id,
          },
          completedAt: null,
        });
        if (inserted.duplicate) {
          return mapIntentRow(inserted.row, true);
        }
        let chargeResult: MonerisChargeResult;
        try {
          chargeResult = await this.client.charge(activeCredentials.accessToken, {
            venueId,
            storeId: activeCredentials.storeId,
            terminalId: activeTerminal.terminal_id,
            intentId,
            businessDate,
            amountCents,
            tipCents,
            idempotencyKey: `moneris.intent:${intentId}`,
            sandboxOutcome: activeTerminal.sandbox_outcome as MonerisTerminalOutcome,
          });
        } catch (error) {
          if (error instanceof MonerisIntegrationError && error.retryable) {
            const history: PaymentIntentTimelineEntry[] = [
              { status: "sent", at: nowIso },
              { status: "waiting", at: new Date().toISOString() },
              { status: "queued_offline", at: new Date().toISOString() },
            ];
            const row = await this.updateIntent(client, intentId, {
              status: "queued_offline",
              statusHistory: history,
              failureMessage: error.message,
            });
            await client.query(
              `insert into integration_job
                 (id, tenant_id, venue_id, provider, job_type, aggregate_type, aggregate_id,
                  idempotency_key, payload, status, attempts, max_attempts, next_attempt_at)
               values ($1, $2, $3, 'moneris', 'payment_forward', 'payment_intent', $4, $5,
                       $6::jsonb, 'pending', 0, $7, now())`,
              [
                newId("job"),
                actor.tenantId,
                venueId,
                intentId,
                `moneris.payment_forward:${intentId}`,
                JSON.stringify({ intentId, terminalId: activeTerminal.terminal_id }),
                INTEGRATION_RETRY_POLICY.maxAttempts,
              ],
            );
            await appendAudit(client, {
              tenantId: actor.tenantId,
              venueId,
              actorId: actor.userId,
              action: "payment.intent.queued_offline",
              entity: "payment_intent",
              entityId: intentId,
              after: {
                provider: PROVIDER,
                intentId,
                checkId: check.id,
                terminalId: activeTerminal.terminal_id,
                amountCents,
                tipCents,
                reason: error.code,
              },
              meta,
            });
            return mapIntentRow(row, false);
          }
          throw error;
        }
        const waitingAt = new Date().toISOString();
        const completedAt = new Date();
        if (chargeResult.status === "approved") {
          const providerRef =
            chargeResult.providerRef ?? `mon_sbx_${sha256(intentId).slice(0, 20)}`;
          const paymentId = newId("pay");
          await recordPayment(client, {
            id: paymentId,
            tenantId: actor.tenantId,
            venueId,
            checkId: check.id,
            provider: PROVIDER,
            providerRef,
            amountCents,
            tipCents,
            status: "approved",
          });
          const history: PaymentIntentTimelineEntry[] = [
            { status: "sent", at: nowIso },
            { status: "waiting", at: waitingAt },
            { status: "approved", at: waitingAt },
          ];
          const row = await this.updateIntent(client, intentId, {
            status: "approved",
            providerRef,
            authCode: chargeResult.authCode,
            failureCode: null,
            failureMessage: null,
            paymentId,
            statusHistory: history,
            metadata: { last4: chargeResult.last4 ?? null },
            completedAt,
          });
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "payment.intent.approved",
            entity: "payment_intent",
            entityId: intentId,
            after: {
              provider: PROVIDER,
              method: "terminal",
              intentId,
              checkId: check.id,
              paymentId,
              terminalId: activeTerminal.terminal_id,
              amountCents,
              tipCents,
              chargeCents: amountCents + tipCents,
              providerRef,
              authCode: chargeResult.authCode,
              last4: chargeResult.last4 ?? null,
              mode: "terminal",
            },
            meta,
          });
          return mapIntentRow(row, false);
        }
        if (chargeResult.status === "declined") {
          const history: PaymentIntentTimelineEntry[] = [
            { status: "sent", at: nowIso },
            { status: "waiting", at: waitingAt },
            { status: "declined", at: waitingAt },
          ];
          const row = await this.updateIntent(client, intentId, {
            status: "declined",
            providerRef: chargeResult.providerRef,
            authCode: null,
            failureCode: chargeResult.failureCode ?? "DECLINED",
            failureMessage: chargeResult.failureMessage ?? "Payment was declined.",
            statusHistory: history,
            completedAt,
          });
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "payment.intent.declined",
            entity: "payment_intent",
            entityId: intentId,
            after: {
              provider: PROVIDER,
              intentId,
              checkId: check.id,
              terminalId: activeTerminal.terminal_id,
              amountCents,
              tipCents,
              chargeCents: amountCents + tipCents,
              failureCode: chargeResult.failureCode,
              failureMessage: chargeResult.failureMessage,
            },
            meta,
          });
          return mapIntentRow(row, false);
        }
        const history: PaymentIntentTimelineEntry[] = [
          { status: "sent", at: nowIso },
          { status: "waiting", at: waitingAt },
          { status: "timeout", at: waitingAt },
        ];
        const row = await this.updateIntent(client, intentId, {
          status: "timeout",
          providerRef: chargeResult.providerRef,
          authCode: null,
          failureCode: null,
          failureMessage: "Payment result timed out; verify terminal or wait for webhook.",
          statusHistory: history,
          completedAt: null,
        });
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "payment.intent.timeout",
          entity: "payment_intent",
          entityId: intentId,
          after: {
            provider: PROVIDER,
            intentId,
            checkId: check.id,
            terminalId: activeTerminal.terminal_id,
            amountCents,
            tipCents,
            providerRef: chargeResult.providerRef,
          },
          meta,
        });
        return mapIntentRow(row, false);
      },
    );
  }

  async paymentContext(
    actor: Actor,
    venueId: string,
    _query: PaymentContextQuery,
    meta: RequestMeta,
  ): Promise<PaymentContextDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "take_payment", { readOnly: true }, meta, { venueId });
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const connection = await this.loadConnectionRow(client, venueId);
        const connectionStatus = connection?.status ?? "disconnected";
        const outage = connection ? isSimulatedOutage(connection.credentials_ref) : false;
        const terminalsResult = await client.query<TerminalRow>(
          `select * from payment_terminal
           where venue_id = $1 and provider = 'moneris'
           order by created_at asc, id asc`,
          [venueId],
        );
        const terminals: TerminalDto[] = terminalsResult.rows
          .filter((row) => row.status === "paired")
          .map((row) => {
            const effective: TerminalHealth =
              connectionStatus !== "connected" || outage
                ? "offline"
                : row.sandbox_outcome === "offline" || row.health === "offline"
                  ? "offline"
                  : (row.health as TerminalHealth) || "healthy";
            return mapTerminalRow(row, effective);
          });
        const state: PaymentContextDto["state"] =
          connectionStatus === "reauth_required"
            ? "reauth_required"
            : connectionStatus === "connected"
              ? "connected"
              : "disconnected";
        return {
          venueId,
          serverTime: new Date().toISOString(),
          provider: "moneris",
          mode: "sandbox",
          state,
          connected: connectionStatus === "connected",
          reauthRequired: connectionStatus === "reauth_required",
          terminals,
          offlineLimitCents: this.offlineLimitCents,
        };
      },
    );
  }

  async recordReceipt(
    actor: Actor,
    venueId: string,
    intentId: string,
    input: PaymentReceiptInput,
    meta: RequestMeta,
  ): Promise<PaymentIntentDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "take_payment", {}, meta, {
      venueId,
      checkId: intentId,
    });
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const result = await client.query<IntentRow>(
          `select * from payment_intent
           where id = $1 and venue_id = $2 and provider = 'moneris' limit 1 for update`,
          [intentId, venueId],
        );
        const intent = result.rows[0];
        if (!intent) {
          throw new ProblemException("not_found", {
            detail: "Payment intent not found.",
            errors: [{ field: "id", code: "payment_intent_not_found", message: "Not found." }],
          });
        }
        if (intent.status !== "approved") {
          throw new ProblemException("conflict", {
            detail: "Only approved payments can select a receipt option.",
            errors: [
              {
                field: "id",
                code: "payment_not_approved",
                message: "Payment is not approved.",
              },
            ],
          });
        }
        const metadata = {
          ...parseJsonRecord(intent.metadata),
          // Only the non-fiscal receipt channel is stored. Destinations are
          // validated in transit and never persisted or audited.
          receipt: { channel: input.channel },
        };
        const updated = await client.query<IntentRow>(
          `update payment_intent
           set metadata = $2::jsonb, updated_at = now()
           where id = $1 returning *`,
          [intentId, JSON.stringify(metadata)],
        );
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "payment.receipt.selected",
          entity: "payment_intent",
          entityId: intentId,
          after: {
            provider: PROVIDER,
            intentId,
            checkId: intent.check_id,
            channel: input.channel,
            paymentId: intent.payment_id,
          },
          meta,
        });
        return mapIntentRow(updated.rows[0] as IntentRow, false);
      },
    );
  }

  async refundPayment(
    actor: Actor,
    venueId: string,
    paymentId: string,
    input: PaymentRefundInput,
    headerKey: string | undefined,
    meta: RequestMeta,
  ): Promise<PaymentDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "refund_void_payment", {}, meta, { venueId, paymentId });
    const idempotencyKey =
      headerKey && headerKey.trim().length > 0
        ? headerKey.trim()
        : `refund:${paymentId}:${randomUUID()}`;
    if (idempotencyKey.length < 8 || idempotencyKey.length > 200) {
      throw new ProblemException("validation", {
        detail: "Idempotency-Key must be 8 to 200 characters.",
        errors: [
          {
            field: "Idempotency-Key",
            code: "invalid_idempotency_key",
            message: "Invalid idempotency key.",
          },
        ],
      });
    }
    const requestHash = sha256(
      stableStringify({
        paymentId,
        reason: input.reason,
        amountCents: input.amountCents ?? null,
      }),
    );
    const preflight = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const existing = await client.query<RefundRow>(
          `select * from payment_refund
           where venue_id = $1 and provider = 'moneris' and idempotency_key = $2 limit 1`,
          [venueId, idempotencyKey],
        );
        if (existing.rows[0]) {
          if (existing.rows[0].request_hash !== requestHash) {
            throw new ProblemException("conflict", {
              detail: "Idempotency-Key was already used with a different refund request.",
            });
          }
          return {
            kind: "existing" as const,
            payment: await this.loadPaymentDto(client, venueId, paymentId),
          };
        }
        const payment = await this.loadPaymentRow(client, venueId, paymentId, true);
        if (payment.provider !== PROVIDER) {
          throw new ProblemException("conflict", {
            detail: "Only Moneris card payments can be refunded through Moneris.",
          });
        }
        if (["declined", "failed", "voided"].includes(payment.status)) {
          throw new ProblemException("conflict", { detail: "This payment cannot be refunded." });
        }
        if (!payment.provider_ref) {
          throw new ProblemException("conflict", {
            detail: "Payment has no Moneris reference to refund.",
          });
        }
        const connection = await this.loadConnectionRow(client, venueId);
        if (!connection || connection.status === "disconnected") {
          throw new ProblemException("conflict", {
            detail: "Moneris is not connected.",
            errors: [
              { field: "provider", code: "not_connected", message: "Connect Moneris first." },
            ],
          });
        }
        if (connection.status === "reauth_required") {
          throw new ProblemException("conflict", {
            detail: "Moneris credentials expired. Reconnect Moneris to continue.",
            errors: [{ field: "provider", code: "reauth_required", message: "Reconnect Moneris." }],
          });
        }
        const venue = await this.loadVenue(client, venueId);
        const refundPlan = await this.computeRefundPlan(client, payment, input.amountCents);
        return {
          kind: "new" as const,
          payment,
          refundPlan,
          timezone: venue.timezone,
        };
      },
    );
    if (preflight.kind === "existing") {
      return preflight.payment;
    }
    let credentials: { accessToken: string; storeId: string };
    try {
      credentials = await this.ensureMonerisAccessToken(
        actor.tenantId,
        venueId,
        actor.userId,
        meta,
      );
    } catch (error) {
      throw this.mapMonerisError(error);
    }
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const existing = await client.query<RefundRow>(
          `select * from payment_refund
           where venue_id = $1 and provider = 'moneris' and idempotency_key = $2 limit 1`,
          [venueId, idempotencyKey],
        );
        if (existing.rows[0]) {
          if (existing.rows[0].request_hash !== requestHash) {
            throw new ProblemException("conflict", {
              detail: "Idempotency-Key was already used with a different refund request.",
            });
          }
          return this.loadPaymentDto(client, venueId, paymentId);
        }
        const payment = await this.loadPaymentRow(client, venueId, paymentId, true);
        const refundPlan = await this.computeRefundPlan(client, payment, input.amountCents);
        const businessDate = serviceDateForInstant(new Date(), preflight.timezone);
        let result: MonerisRefundResult;
        try {
          result = await this.client.refund(credentials.accessToken, {
            venueId,
            storeId: credentials.storeId,
            terminalId: null,
            paymentRef: payment.provider_ref ?? "",
            businessDate,
            amountCents: refundPlan.refundCents,
            tipCents: refundPlan.tipCents,
            reason: input.reason,
            idempotencyKey: `moneris.refund:${idempotencyKey}`,
          });
        } catch (error) {
          if (error instanceof MonerisIntegrationError) {
            throw new ProblemException("integration_error", { detail: error.message });
          }
          throw error;
        }
        if (result.status !== "approved" || !result.refundRef) {
          throw new ProblemException("payment_declined", {
            detail: result.failureMessage ?? "Refund was declined by Moneris.",
          });
        }
        const refundId = newId("prf");
        await client.query(
          `insert into payment_refund
             (id, tenant_id, venue_id, payment_id, check_id, provider, provider_ref,
              idempotency_key, request_hash, amount_cents, tip_cents, reason, status, auth_code,
              requested_by, approved_by)
           values ($1, $2, $3, $4, $5, 'moneris', $6, $7, $8, $9, $10, $11, 'approved', $12, $13, $14)`,
          [
            refundId,
            actor.tenantId,
            venueId,
            payment.id,
            payment.check_id,
            result.refundRef,
            idempotencyKey,
            requestHash,
            refundPlan.refundCents,
            refundPlan.tipCents,
            input.reason,
            result.authCode,
            actor.userId,
            actor.userId,
          ],
        );
        const totalCharge = payment.amount_cents + payment.tip_cents;
        const refundedAfter = refundPlan.alreadyRefundedCents + refundPlan.refundCents;
        const nextStatus = refundedAfter >= totalCharge ? "refunded" : "partially_refunded";
        await client.query("update payment set status = $2 where id = $1", [
          payment.id,
          nextStatus,
        ]);
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "payment.refunded",
          entity: "payment",
          entityId: payment.id,
          before: {
            status: payment.status,
            amountCents: payment.amount_cents,
            tipCents: payment.tip_cents,
            alreadyRefundedCents: refundPlan.alreadyRefundedCents,
          },
          after: {
            refundId,
            paymentId: payment.id,
            checkId: payment.check_id,
            provider: PROVIDER,
            amountCents: refundPlan.refundCents,
            tipCents: refundPlan.tipCents,
            reason: input.reason,
            providerRef: result.refundRef,
            authCode: result.authCode,
            approvedBy: actor.userId,
            paymentStatus: nextStatus,
            remainingRefundableCents: refundPlan.maxRefundableCents - refundPlan.refundCents,
          },
          meta,
        });
        return this.loadPaymentDto(client, venueId, paymentId);
      },
    );
  }

  async listPayments(
    actor: Actor,
    venueId: string,
    query: PaymentsListQuery,
    meta: RequestMeta,
  ): Promise<PaymentListDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "take_payment", { readOnly: true }, meta, { venueId });
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const limit = query.limit ?? 50;
      const params: unknown[] = [venueId];
      let checkClause = "";
      if (query.checkId) {
        params.push(query.checkId);
        checkClause = `and p.check_id = $${params.length}`;
      }
      params.push(limit);
      const paymentResult = await client.query<
        Omit<PaymentRow, "tenant_id" | "venue_id"> & { tenant_id: string; venue_id: string }
      >(
        `select p.id, p.tenant_id, p.venue_id, p.check_id, p.provider, p.provider_ref,
                p.amount_cents, p.tip_cents, p.status, p.created_at,
                (select pi.auth_code from payment_intent pi
                  where pi.payment_id = p.id and pi.provider = 'moneris'
                  order by pi.created_at desc limit 1) as auth_code
         from payment p
         where p.venue_id = $1 ${checkClause}
         order by p.created_at desc, p.id desc
         limit $${params.length}`,
        params,
      );
      const paymentIds = paymentResult.rows.map((row) => row.id);
      const refundsByPayment = new Map<string, PaymentDto["refunds"]>();
      if (paymentIds.length > 0) {
        const refundsResult = await client.query<RefundRow>(
          `select * from payment_refund where payment_id = any($1::text[])
           order by created_at asc, id asc`,
          [paymentIds],
        );
        for (const refund of refundsResult.rows) {
          const list = refundsByPayment.get(refund.payment_id) ?? [];
          list.push(mapRefundRow(refund));
          refundsByPayment.set(refund.payment_id, list);
        }
      }
      let grossCents = 0;
      let refundsCents = 0;
      const payments: PaymentDto[] = paymentResult.rows.map((row) => {
        const refunds = refundsByPayment.get(row.id) ?? [];
        const refundedCents = refunds
          .filter((refund) => refund.status === "approved")
          .reduce((sum, refund) => sum + refund.amountCents, 0);
        const totalCents = row.amount_cents + row.tip_cents;
        const refundStatus: PaymentDto["refundStatus"] =
          refundedCents <= 0 ? "none" : refundedCents >= totalCents ? "full" : "partial";
        if (!["declined", "failed", "voided"].includes(row.status)) {
          grossCents += totalCents;
          refundsCents += refundedCents;
        }
        return {
          id: row.id,
          checkId: row.check_id,
          provider: row.provider,
          providerRef: row.provider_ref,
          amountCents: row.amount_cents,
          tipCents: row.tip_cents,
          totalCents,
          status: row.status,
          authCode: row.auth_code,
          refundedCents,
          refundStatus,
          refunds,
          createdAt: toIso(row.created_at) ?? new Date().toISOString(),
        };
      });
      const intentParams: unknown[] = [venueId];
      let intentCheckClause = "";
      if (query.checkId) {
        intentParams.push(query.checkId);
        intentCheckClause = `and check_id = $${intentParams.length}`;
      }
      intentParams.push(25);
      const intentsResult = await client.query<IntentRow>(
        `select * from payment_intent
         where venue_id = $1 and provider = 'moneris' ${intentCheckClause}
         order by created_at desc, id desc
         limit $${intentParams.length}`,
        intentParams,
      );
      return {
        venueId,
        serverTime: new Date().toISOString(),
        payments,
        intents: intentsResult.rows.map((row) => mapIntentRow(row, false)),
        summary: {
          grossCents,
          refundsCents,
          netCents: grossCents - refundsCents,
          count: payments.length,
        },
      };
    });
  }

  // -------------------------------------------------------------------------
  // Webhook
  // -------------------------------------------------------------------------

  async handleWebhook(
    body: unknown,
    signature: string | undefined,
    meta: RequestMeta,
  ): Promise<{ received: true; duplicate: boolean; eventId: string; type: string }> {
    const rawBody = JSON.stringify(body ?? {});
    if (!verifyMonerisWebhookSignature(rawBody, signature, this.webhookSecret)) {
      const candidate = isRecord(body) ? body : {};
      const venueId = typeof candidate.venueId === "string" ? candidate.venueId : null;
      const eventId = typeof candidate.id === "string" ? candidate.id : null;
      const eventType = typeof candidate.type === "string" ? candidate.type : null;
      if (venueId) {
        const venueRows = await this.database.query<{ id: string; tenant_id: string }>(
          "select id, tenant_id from venue where id = $1 limit 1",
          [venueId],
        );
        const venue = venueRows[0];
        if (venue) {
          try {
            await this.database.withAppContext({ tenantId: venue.tenant_id }, async (client) => {
              await appendAudit(client, {
                tenantId: venue.tenant_id,
                venueId: venue.id,
                actorId: null,
                action: "integration.webhook.rejected",
                entity: "integration_webhook",
                entityId: eventId,
                after: {
                  provider: PROVIDER,
                  reason: "invalid_signature",
                  venueId: venue.id,
                  eventId,
                  eventType,
                },
                meta,
              });
            });
          } catch {
            // Rejection audit must never turn a 401 into a 500.
          }
        }
      }
      this.logger.warn(
        `[moneris] webhook rejected: invalid signature eventId=${eventId ?? "unknown"}`,
      );
      throw new ProblemException("unauthorized", {
        detail: "Invalid Moneris webhook signature.",
      });
    }
    const parsed = monerisWebhookSchema.safeParse(body);
    if (!parsed.success) {
      throw validationProblem(parsed.error);
    }
    const input = parsed.data;
    const venueRows = await this.database.query<{ id: string; tenant_id: string }>(
      "select id, tenant_id from venue where id = $1 limit 1",
      [input.venueId],
    );
    const venue = venueRows[0];
    if (!venue) {
      throw new ProblemException("not_found", { detail: "Venue not found." });
    }
    const data = sanitizeWebhookData(input.data ?? {});
    const outcome = await this.database.withAppContext(
      { tenantId: venue.tenant_id },
      async (client) => {
        const connection = await this.loadConnectionRow(client, venue.id);
        if (!connection) {
          throw new ProblemException("not_found", { detail: "Moneris connection not found." });
        }
        const externalId = `webhook:${input.id}`;
        const inserted = await client.query<{ id: string }>(
          `insert into external_order
             (id, tenant_id, venue_id, provider, external_id, payload, status)
           values ($1, $2, $3, 'moneris', $4, $5::jsonb, 'received')
           on conflict (venue_id, provider, external_id) do nothing
           returning id`,
          [
            newId("ext"),
            venue.tenant_id,
            venue.id,
            externalId,
            JSON.stringify({
              kind: "webhook",
              eventId: input.id,
              type: input.type,
              createdAt: input.createdAt ?? null,
              data,
            }),
          ],
        );
        if (!inserted.rows[0]) {
          return { duplicate: true as const, matched: false };
        }
        let matched = false;
        if (input.type === "payment.approved" || input.type === "payment.declined") {
          const intentId = typeof data.intentId === "string" ? data.intentId : null;
          const providerRef = typeof data.providerRef === "string" ? data.providerRef : null;
          const intentResult = await client.query<IntentRow>(
            intentId
              ? `select * from payment_intent
                 where venue_id = $1 and provider = 'moneris' and id = $2 limit 1 for update`
              : `select * from payment_intent
                 where venue_id = $1 and provider = 'moneris' and provider_ref = $2 limit 1 for update`,
            [venue.id, intentId ?? providerRef ?? ""],
          );
          const intent = intentResult.rows[0];
          if (intent) {
            matched = true;
            if (input.type === "payment.approved") {
              if (!intent.payment_id) {
                const ref =
                  providerRef ??
                  intent.provider_ref ??
                  `mon_sbx_wh_${sha256(`${venue.id}|${input.id}`).slice(0, 20)}`;
                const existingPayment = await client.query<{ id: string }>(
                  `select id from payment
                   where venue_id = $1 and provider = 'moneris' and provider_ref = $2 limit 1`,
                  [venue.id, ref],
                );
                let paymentId = existingPayment.rows[0]?.id ?? null;
                if (!paymentId) {
                  paymentId = newId("pay");
                  const check = await client.query<{ status: string }>(
                    `select status from "check" where id = $1 for update`,
                    [intent.check_id],
                  );
                  if (check.rows[0]?.status === "open") {
                    await recordPayment(client, {
                      id: paymentId,
                      tenantId: venue.tenant_id,
                      venueId: venue.id,
                      checkId: intent.check_id,
                      provider: PROVIDER,
                      providerRef: ref,
                      amountCents: intent.amount_cents,
                      tipCents: intent.tip_cents,
                      status: "approved",
                    });
                  } else {
                    await client.query(
                      `insert into payment
                         (id, tenant_id, venue_id, check_id, provider, provider_ref, amount_cents,
                          tip_cents, status)
                       values ($1, $2, $3, $4, 'moneris', $5, $6, $7, 'approved')`,
                      [
                        paymentId,
                        venue.tenant_id,
                        venue.id,
                        intent.check_id,
                        ref,
                        intent.amount_cents,
                        intent.tip_cents,
                      ],
                    );
                  }
                }
                const history = parseJsonArray(intent.status_history);
                history.push({ status: "approved", at: new Date().toISOString() });
                const metadata = {
                  ...parseJsonRecord(intent.metadata),
                  mode: parseJsonRecord(intent.metadata).mode ?? "terminal",
                };
                await client.query(
                  `update payment_intent
                   set status = 'approved', provider_ref = $2,
                       auth_code = coalesce($3, auth_code), payment_id = $4,
                       failure_code = null, failure_message = null,
                       status_history = $5::jsonb, metadata = $6::jsonb,
                       completed_at = now(), updated_at = now()
                   where id = $1`,
                  [
                    intent.id,
                    ref,
                    typeof data.authCode === "string" ? data.authCode : null,
                    paymentId,
                    JSON.stringify(history),
                    JSON.stringify(metadata),
                  ],
                );
                await appendAudit(client, {
                  tenantId: venue.tenant_id,
                  venueId: venue.id,
                  actorId: null,
                  action: "payment.intent.approved",
                  entity: "payment_intent",
                  entityId: intent.id,
                  after: {
                    provider: PROVIDER,
                    intentId: intent.id,
                    checkId: intent.check_id,
                    paymentId,
                    providerRef: ref,
                    authCode: typeof data.authCode === "string" ? data.authCode : null,
                    source: "webhook",
                    eventId: input.id,
                  },
                  meta,
                });
              }
            } else if (!intent.payment_id) {
              const history = parseJsonArray(intent.status_history);
              history.push({ status: "declined", at: new Date().toISOString() });
              await client.query(
                `update payment_intent
                 set status = 'declined',
                     failure_code = coalesce($2, 'DECLINED'),
                     failure_message = coalesce($3, 'Payment was declined.'),
                     status_history = $4::jsonb, completed_at = now(), updated_at = now()
                 where id = $1`,
                [
                  intent.id,
                  typeof data.failureCode === "string" ? data.failureCode : null,
                  typeof data.failureMessage === "string" ? data.failureMessage : null,
                  JSON.stringify(history),
                ],
              );
              await appendAudit(client, {
                tenantId: venue.tenant_id,
                venueId: venue.id,
                actorId: null,
                action: "payment.intent.declined",
                entity: "payment_intent",
                entityId: intent.id,
                after: {
                  provider: PROVIDER,
                  intentId: intent.id,
                  checkId: intent.check_id,
                  source: "webhook",
                  eventId: input.id,
                },
                meta,
              });
            }
          }
        }
        await client.query("update external_order set status = 'processed' where id = $1", [
          inserted.rows[0].id,
        ]);
        await appendAudit(client, {
          tenantId: venue.tenant_id,
          venueId: venue.id,
          actorId: null,
          action: "integration.webhook.processed",
          entity: "integration_webhook",
          entityId: input.id,
          after: {
            provider: PROVIDER,
            eventId: input.id,
            eventType: input.type,
            venueId: venue.id,
            matched,
            duplicate: false,
          },
          meta,
        });
        return { duplicate: false as const, matched };
      },
    );
    return {
      received: true,
      duplicate: outcome.duplicate,
      eventId: input.id,
      type: input.type,
    };
  }

  // -------------------------------------------------------------------------
  // Job queue: offline payment forwarding and settlement readback
  // -------------------------------------------------------------------------

  private async enqueueJob(
    tenantId: string,
    venueId: string,
    input: {
      jobType: string;
      aggregateType: string;
      aggregateId: string;
      idempotencyKey: string;
      payload: Record<string, unknown>;
    },
  ): Promise<{ id: string } | null> {
    return this.database.withAppContext({ tenantId }, async (client) => {
      const connection = await this.loadConnectionRow(client, venueId);
      if (!connection || connection.status === "disconnected") {
        return null;
      }
      const id = newId("job");
      const inserted = await client.query<{ id: string }>(
        `insert into integration_job
           (id, tenant_id, venue_id, provider, job_type, aggregate_type, aggregate_id,
            idempotency_key, payload, status, attempts, max_attempts, next_attempt_at)
         values ($1, $2, $3, 'moneris', $4, $5, $6, $7, $8::jsonb, 'pending', 0, $9, now())
         on conflict (venue_id, provider, idempotency_key) do nothing
         returning id`,
        [
          id,
          tenantId,
          venueId,
          input.jobType,
          input.aggregateType,
          input.aggregateId,
          input.idempotencyKey,
          JSON.stringify(input.payload),
          INTEGRATION_RETRY_POLICY.maxAttempts,
        ],
      );
      return inserted.rows[0] ? { id: inserted.rows[0].id } : null;
    });
  }

  private async processDueJobs(
    tenantId: string,
    venueId: string,
    context: { actorId: string | null; meta?: RequestMeta },
  ): Promise<JobProcessResult[]> {
    const ids = await this.database.withAppContext({ tenantId }, async (client) => {
      const rows = await client.query<{ id: string }>(
        `select id from integration_job
         where venue_id = $1 and provider = 'moneris' and status in ('pending', 'failed')
           and next_attempt_at <= now()
         order by created_at asc, id asc
         limit 25`,
        [venueId],
      );
      return rows.rows.map((row) => row.id);
    });
    const results: JobProcessResult[] = [];
    for (const id of ids) {
      const result = await this.processJob(tenantId, venueId, id, context);
      if (result) {
        results.push(result);
      }
    }
    return results;
  }

  private async processJob(
    tenantId: string,
    venueId: string,
    jobId: string,
    context: { actorId: string | null; meta?: RequestMeta },
  ): Promise<JobProcessResult | null> {
    const claim = await this.database.withAppContext({ tenantId }, async (client) => {
      const jobResult = await client.query<JobRow>(
        `select * from integration_job
         where id = $1 and venue_id = $2 and provider = 'moneris' for update`,
        [jobId, venueId],
      );
      const job = jobResult.rows[0];
      if (!job) {
        return null;
      }
      if (!["pending", "failed"].includes(job.status)) {
        return { skipped: true as const, job };
      }
      const updated = await client.query<JobRow>(
        `update integration_job
         set status = 'processing', attempts = attempts + 1, updated_at = now()
         where id = $1 returning *`,
        [job.id],
      );
      return { skipped: false as const, job: updated.rows[0] as JobRow };
    });
    if (!claim || claim.skipped) {
      return null;
    }
    const job = claim.job;
    const payload = parseJsonRecord(job.payload);
    const actorId =
      typeof payload.actorId === "string" && payload.actorId.length > 0
        ? payload.actorId
        : context.actorId;
    try {
      const credentials = await this.ensureMonerisAccessToken(
        tenantId,
        venueId,
        actorId,
        context.meta,
      );
      let outcome: JobHandlerOutcome;
      if (job.job_type === "payment_forward") {
        outcome = await this.handlePaymentForward(
          tenantId,
          venueId,
          job,
          payload,
          credentials,
          actorId,
          context.meta,
        );
      } else if (job.job_type === "settlement_readback") {
        outcome = await this.handleSettlementReadback(
          tenantId,
          venueId,
          job,
          payload,
          credentials,
          actorId,
          context.meta,
        );
      } else {
        throw new MonerisIntegrationError(
          "unsupported_job_type",
          `Unsupported Moneris job type ${job.job_type}.`,
        );
      }
      await this.database.withAppContext(
        { tenantId, ...(actorId ? { userId: actorId } : {}) },
        async (client) => {
          await outcome.apply(client, job);
          await client.query(
            `update integration_job
             set status = 'succeeded', last_error = null, result = $2::jsonb,
                 external_ref = $3, completed_at = now(), next_attempt_at = now(), updated_at = now()
             where id = $1`,
            [job.id, JSON.stringify(outcome.result), outcome.externalRef],
          );
          const connection = await this.loadConnectionRow(client, venueId);
          if (connection) {
            await client.query(
              `update integration_connection
               set status = case when status in ('disconnected', 'reauth_required') then status else 'connected' end,
                   last_sync_at = now(), updated_at = now()
               where id = $1`,
              [connection.id],
            );
          }
        },
      );
      return { id: job.id, status: "succeeded", lastError: null };
    } catch (error) {
      const reauth = error instanceof MonerisReauthRequiredError;
      const notConnected = error instanceof MonerisNotConnectedError;
      const code = errorCode(error);
      const retryable = !reauth && !notConnected;
      const status = await this.database.withAppContext(
        { tenantId, ...(actorId ? { userId: actorId } : {}) },
        async (client) => {
          if (reauth) {
            const connection = await this.loadConnectionRow(client, venueId);
            if (connection) {
              await client.query(
                `update integration_connection set status = 'reauth_required', updated_at = now()
                 where id = $1`,
                [connection.id],
              );
            }
          }
          if (retryable) {
            const failure = integrationFailureOutcome({
              attempts: job.attempts,
              maxAttempts: job.max_attempts,
            });
            const nextAt = failure.nextAttemptAt ? new Date(failure.nextAttemptAt) : new Date();
            await client.query(
              `update integration_job
               set status = $2, last_error = $3, next_attempt_at = $4, completed_at = null,
                   result = $5::jsonb, updated_at = now()
               where id = $1`,
              [job.id, failure.status, code, nextAt, JSON.stringify({ code })],
            );
            if (failure.deadLettered) {
              await appendAudit(client, {
                tenantId,
                venueId,
                actorId: null,
                action: "integration.moneris.job_dlq",
                entity: "integration_job",
                entityId: job.id,
                before: { status: "processing", attempts: job.attempts - 1 },
                after: {
                  provider: PROVIDER,
                  jobType: job.job_type,
                  aggregateType: job.aggregate_type,
                  aggregateId: job.aggregate_id,
                  attempts: job.attempts,
                  maxAttempts: job.max_attempts,
                  lastError: code,
                  status: "dlq",
                },
                ...(context.meta ? { meta: context.meta } : {}),
              });
            }
            return failure.status;
          }
          await client.query(
            `update integration_job
             set status = 'failed', last_error = $2, next_attempt_at = now() + interval '1 day',
                 completed_at = null, result = $3::jsonb, updated_at = now()
             where id = $1`,
            [job.id, code, JSON.stringify({ code })],
          );
          return "failed";
        },
      );
      this.logger.warn(
        `[moneris] job ${job.id} (${job.job_type}) failed: ${code} status=${status}`,
      );
      return { id: job.id, status, lastError: code };
    }
  }

  private async handlePaymentForward(
    tenantId: string,
    venueId: string,
    job: JobRow,
    payload: Record<string, unknown>,
    credentials: { accessToken: string; storeId: string },
    actorId: string | null,
    meta: RequestMeta | undefined,
  ): Promise<JobHandlerOutcome> {
    const intentId =
      typeof payload.intentId === "string" && payload.intentId.length > 0
        ? payload.intentId
        : job.aggregate_id;
    const data = await this.database.withAppContext({ tenantId }, async (client) => {
      const intent = await this.loadIntentRow(client, intentId);
      if (!intent || intent.venue_id !== venueId || intent.provider !== PROVIDER) {
        throw new MonerisIntegrationError("payment_intent_not_found", "Payment intent not found.");
      }
      const terminal = intent.terminal_id
        ? await this.findTerminal(client, venueId, intent.terminal_id)
        : null;
      if (!terminal) {
        throw new MonerisIntegrationError(
          "terminal_not_paired",
          "Terminal is not paired for offline forwarding.",
          { retryable: true },
        );
      }
      if (terminal.status !== "paired") {
        throw new MonerisIntegrationError(
          "terminal_not_paired",
          "Terminal is not paired for offline forwarding.",
          { retryable: true },
        );
      }
      if (terminal.sandbox_outcome === "offline" || terminal.health === "offline") {
        throw new MonerisIntegrationError("terminal_offline", "The Moneris terminal is offline.", {
          retryable: true,
        });
      }
      const venue = await this.loadVenue(client, venueId);
      const businessDate = serviceDateForInstant(new Date(), venue.timezone);
      let chargeResult: MonerisChargeResult | null = null;
      if (intent.status === "queued_offline") {
        chargeResult = await this.client.charge(credentials.accessToken, {
          venueId,
          storeId: credentials.storeId,
          terminalId: terminal.terminal_id,
          intentId: intent.id,
          businessDate,
          amountCents: intent.amount_cents,
          tipCents: intent.tip_cents,
          idempotencyKey: `moneris.intent:${intent.id}`,
          sandboxOutcome: terminal.sandbox_outcome as MonerisTerminalOutcome,
        });
      }
      return { intent, terminal, chargeResult };
    });
    const resultSummary: Record<string, unknown> = {
      intentId: data.intent.id,
      status: data.chargeResult?.status ?? data.intent.status,
      providerRef: data.chargeResult?.providerRef ?? data.intent.provider_ref,
      authCode: data.chargeResult?.authCode ?? data.intent.auth_code,
      failureCode: data.chargeResult?.failureCode ?? null,
    };
    return {
      result: resultSummary,
      externalRef: data.chargeResult?.providerRef ?? data.intent.provider_ref,
      apply: async (client) => {
        if (!data.chargeResult) {
          return;
        }
        const locked = await client.query<IntentRow>(
          `select * from payment_intent where id = $1 for update`,
          [data.intent.id],
        );
        const current = locked.rows[0];
        if (!current) {
          return;
        }
        if (current.status !== "queued_offline") {
          return;
        }
        const charge = data.chargeResult;
        const history = parseJsonArray(current.status_history);
        const nowIso = new Date().toISOString();
        history.push({ status: "waiting", at: nowIso });
        if (charge.status === "approved") {
          const providerRef = charge.providerRef ?? `mon_sbx_${sha256(current.id).slice(0, 20)}`;
          const paymentId = newId("pay");
          await recordPayment(client, {
            id: paymentId,
            tenantId,
            venueId,
            checkId: current.check_id,
            provider: PROVIDER,
            providerRef,
            amountCents: current.amount_cents,
            tipCents: current.tip_cents,
            status: "approved",
          });
          history.push({ status: "approved", at: nowIso });
          await client.query(
            `update payment_intent
             set status = 'approved', provider_ref = $2, auth_code = $3, payment_id = $4,
                 failure_code = null, failure_message = null,
                 metadata = metadata || '{"mode":"offline_queue"}'::jsonb,
                 status_history = $5::jsonb, completed_at = now(), updated_at = now()
             where id = $1`,
            [current.id, providerRef, charge.authCode, paymentId, JSON.stringify(history)],
          );
          await appendAudit(client, {
            tenantId,
            venueId,
            actorId,
            action: "payment.intent.approved",
            entity: "payment_intent",
            entityId: current.id,
            after: {
              provider: PROVIDER,
              intentId: current.id,
              checkId: current.check_id,
              paymentId,
              terminalId: current.terminal_id,
              amountCents: current.amount_cents,
              tipCents: current.tip_cents,
              chargeCents: current.amount_cents + current.tip_cents,
              providerRef,
              authCode: charge.authCode,
              mode: "offline_queue",
              source: "forward",
            },
            ...(meta ? { meta } : {}),
          });
          return;
        }
        if (charge.status === "declined") {
          history.push({ status: "declined", at: nowIso });
          await client.query(
            `update payment_intent
             set status = 'declined', failure_code = $2, failure_message = $3,
                 status_history = $4::jsonb, completed_at = now(), updated_at = now()
             where id = $1`,
            [
              current.id,
              charge.failureCode ?? "DECLINED",
              charge.failureMessage ?? "Payment was declined.",
              JSON.stringify(history),
            ],
          );
          await appendAudit(client, {
            tenantId,
            venueId,
            actorId,
            action: "payment.intent.declined",
            entity: "payment_intent",
            entityId: current.id,
            after: {
              provider: PROVIDER,
              intentId: current.id,
              checkId: current.check_id,
              failureCode: charge.failureCode,
              failureMessage: charge.failureMessage,
              source: "forward",
            },
            ...(meta ? { meta } : {}),
          });
          return;
        }
        history.push({ status: "timeout", at: nowIso });
        await client.query(
          `update payment_intent
           set status = 'timeout', provider_ref = $2, failure_message = $3,
               status_history = $4::jsonb, updated_at = now()
           where id = $1`,
          [
            current.id,
            charge.providerRef,
            "Payment result timed out; verify terminal or wait for webhook.",
            JSON.stringify(history),
          ],
        );
        await appendAudit(client, {
          tenantId,
          venueId,
          actorId,
          action: "payment.intent.timeout",
          entity: "payment_intent",
          entityId: current.id,
          after: {
            provider: PROVIDER,
            intentId: current.id,
            checkId: current.check_id,
            providerRef: charge.providerRef,
            source: "forward",
          },
          ...(meta ? { meta } : {}),
        });
      },
    };
  }

  private async handleSettlementReadback(
    tenantId: string,
    venueId: string,
    job: JobRow,
    payload: Record<string, unknown>,
    credentials: { accessToken: string; storeId: string },
    actorId: string | null,
    meta: RequestMeta | undefined,
  ): Promise<JobHandlerOutcome> {
    void job;
    const businessDate = typeof payload.businessDate === "string" ? payload.businessDate : "";
    const local = await this.database.withAppContext({ tenantId }, async (client) => {
      const venue = await this.loadVenue(client, venueId);
      const bounds = serviceDayBounds(businessDate, venue.timezone);
      if (!bounds) {
        throw new MonerisIntegrationError(
          "invalid_business_date",
          "Business date must be a valid YYYY-MM-DD date.",
        );
      }
      const paymentsResult = await client.query<{
        gross_cents: number;
        tips_cents: number;
      }>(
        `select coalesce(sum(amount_cents + tip_cents), 0)::int as gross_cents,
                coalesce(sum(tip_cents), 0)::int as tips_cents
         from payment
         where venue_id = $1 and provider = 'moneris'
           and status not in ('declined', 'failed', 'voided')
           and created_at >= $2 and created_at < $3`,
        [venueId, bounds.start, bounds.end],
      );
      const refundsResult = await client.query<{
        refund_cents: number;
        tips_cents: number;
      }>(
        `select coalesce(sum(amount_cents), 0)::int as refund_cents,
                coalesce(sum(tip_cents), 0)::int as tips_cents
         from payment_refund
         where venue_id = $1 and provider = 'moneris' and status = 'approved'
           and created_at >= $2 and created_at < $3`,
        [venueId, bounds.start, bounds.end],
      );
      const posResult = await client.query<{ remote_total_cents: number }>(
        `select remote_total_cents from integration_sales_reconciliation
         where venue_id = $1 and provider = 'lightspeed' and business_date = $2
         order by readback_at desc limit 1`,
        [venueId, businessDate],
      );
      const localGrossCents = paymentsResult.rows[0]?.gross_cents ?? 0;
      const localTipsCents = paymentsResult.rows[0]?.tips_cents ?? 0;
      const localRefundCents = refundsResult.rows[0]?.refund_cents ?? 0;
      const refundTipsCents = refundsResult.rows[0]?.tips_cents ?? 0;
      return {
        localGrossCents,
        localRefundCents,
        localNetCents: localGrossCents - localRefundCents,
        localTipsCents: localTipsCents - refundTipsCents,
        posSalesCents: posResult.rows[0]?.remote_total_cents ?? null,
      };
    });
    const remote = await this.client.readSettlement(credentials.accessToken, {
      venueId,
      storeId: credentials.storeId,
      businessDate,
    });
    const comparison = compareSettlement({
      remote,
      localGrossCents: local.localGrossCents,
      localRefundCents: local.localRefundCents,
      localNetCents: local.localNetCents,
      localTipsCents: local.localTipsCents,
      posSalesCents: local.posSalesCents,
    });
    const summary: Record<string, unknown> = {
      businessDate,
      batchRef: remote.batchRef,
      status: comparison.status,
      remoteGrossCents: remote.grossCents,
      remoteRefundCents: remote.refundCents,
      remoteNetCents: remote.netCents,
      remoteTipsCents: remote.tipsCents,
      localGrossCents: local.localGrossCents,
      localRefundCents: local.localRefundCents,
      localNetCents: local.localNetCents,
      localTipsCents: local.localTipsCents,
      posSalesCents: local.posSalesCents,
      varianceCents: comparison.varianceCents,
      toleranceCents: SETTLEMENT_TOLERANCE_CENTS,
      discrepancies: comparison.discrepancies,
      readbackAt: remote.readbackAt,
    };
    return {
      result: summary,
      externalRef: remote.batchRef,
      apply: async (client) => {
        const row = await client.query<{ id: string }>(
          `insert into payment_settlement
             (id, tenant_id, venue_id, provider, business_date, batch_ref, status,
              remote_gross_cents, remote_refund_cents, remote_net_cents, remote_tips_cents,
              local_gross_cents, local_refund_cents, local_net_cents, local_tips_cents,
              pos_sales_cents, variance_cents, tolerance_cents, discrepancies, readback_at)
           values ($1, $2, $3, 'moneris', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
                   $15, $16, $17, $18::jsonb, now())
           on conflict (venue_id, provider, business_date)
           do update set batch_ref = excluded.batch_ref, status = excluded.status,
                         remote_gross_cents = excluded.remote_gross_cents,
                         remote_refund_cents = excluded.remote_refund_cents,
                         remote_net_cents = excluded.remote_net_cents,
                         remote_tips_cents = excluded.remote_tips_cents,
                         local_gross_cents = excluded.local_gross_cents,
                         local_refund_cents = excluded.local_refund_cents,
                         local_net_cents = excluded.local_net_cents,
                         local_tips_cents = excluded.local_tips_cents,
                         pos_sales_cents = excluded.pos_sales_cents,
                         variance_cents = excluded.variance_cents,
                         tolerance_cents = excluded.tolerance_cents,
                         discrepancies = excluded.discrepancies,
                         readback_at = now(), updated_at = now()
           returning id`,
          [
            newId("stl"),
            tenantId,
            venueId,
            businessDate,
            remote.batchRef,
            comparison.status,
            remote.grossCents,
            remote.refundCents,
            remote.netCents,
            remote.tipsCents,
            local.localGrossCents,
            local.localRefundCents,
            local.localNetCents,
            local.localTipsCents,
            local.posSalesCents,
            comparison.varianceCents,
            SETTLEMENT_TOLERANCE_CENTS,
            JSON.stringify(comparison.discrepancies),
          ],
        );
        await appendAudit(client, {
          tenantId,
          venueId,
          actorId,
          action: "payment.settlement.reconciled",
          entity: "payment_settlement",
          entityId: row.rows[0]?.id ?? null,
          after: {
            provider: PROVIDER,
            businessDate,
            batchRef: remote.batchRef,
            status: comparison.status,
            remoteNetCents: remote.netCents,
            localNetCents: local.localNetCents,
            posSalesCents: local.posSalesCents,
            varianceCents: comparison.varianceCents,
            toleranceCents: SETTLEMENT_TOLERANCE_CENTS,
            discrepancyFields: comparison.discrepancies.map((entry) => entry.field),
          },
          ...(meta ? { meta } : {}),
        });
      },
    };
  }

  // -------------------------------------------------------------------------
  // Credential handling (AES-256-GCM via integration_oauth_token)
  // -------------------------------------------------------------------------

  private encryptCredentials(storeId: string, accessToken: string, refreshToken: string): string {
    return encryptIntegrationSecret(
      JSON.stringify({ storeId, accessToken, refreshToken }),
      this.encryptionKey,
    );
  }

  private decryptCredentials(ciphertext: string): {
    storeId: string;
    accessToken: string;
    refreshToken: string;
  } {
    const parsed = parseJsonRecord(decryptIntegrationSecret(ciphertext, this.encryptionKey));
    const accessToken = typeof parsed.accessToken === "string" ? parsed.accessToken : "";
    const refreshToken = typeof parsed.refreshToken === "string" ? parsed.refreshToken : "";
    const storeId = typeof parsed.storeId === "string" ? parsed.storeId : "";
    if (!accessToken || !refreshToken) {
      throw new MonerisReauthRequiredError();
    }
    return { storeId, accessToken, refreshToken };
  }

  private async ensureMonerisAccessToken(
    tenantId: string,
    venueId: string,
    actorId: string | null,
    meta?: RequestMeta,
  ): Promise<{ accessToken: string; storeId: string }> {
    const outcome = await this.database.withAppContext(
      { tenantId, ...(actorId ? { userId: actorId } : {}) },
      async (client): Promise<CredentialOutcome> => {
        const connection = await this.loadConnectionRow(client, venueId, true);
        if (!connection || connection.status === "disconnected") {
          return { kind: "not_connected" };
        }
        if (connection.status === "reauth_required") {
          return { kind: "reauth" };
        }
        if (isSimulatedOutage(connection.credentials_ref)) {
          return { kind: "outage" };
        }
        const token = await this.loadTokenRow(client, connection.id);
        if (!token) {
          if ((connection.credentials_ref ?? "").startsWith("vault://local-sandbox/")) {
            let credentials: MonerisCredentials;
            try {
              credentials = await this.client.connect({
                code: `sandbox-seeded-${venueId}`,
                ...(this.configuredStoreId ? { storeId: this.configuredStoreId } : {}),
                ...(this.configuredApiToken ? { apiToken: this.configuredApiToken } : {}),
              });
            } catch (error) {
              if (error instanceof MonerisAuthError) {
                await this.markReauthRequired(client, connection, actorId, meta, error.code);
                return { kind: "reauth" };
              }
              throw error;
            }
            const tokenId = newId("tok");
            const ciphertext = this.encryptCredentials(
              credentials.storeId,
              credentials.accessToken,
              credentials.refreshToken,
            );
            const accessExpiresAt = new Date(Date.now() + credentials.expiresInSeconds * 1000);
            const refreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
            await client.query(
              `insert into integration_oauth_token
                 (id, tenant_id, venue_id, provider, connection_id, token_ciphertext, key_version,
                  scopes, access_expires_at, refresh_expires_at, refreshed_at)
               values ($1, $2, $3, 'moneris', $4, $5, 'v1', $6, $7, $8, now())`,
              [
                tokenId,
                connection.tenant_id,
                venueId,
                connection.id,
                ciphertext,
                credentials.scopes.join(" "),
                accessExpiresAt,
                refreshExpiresAt,
              ],
            );
            await client.query(
              `update integration_connection
               set credentials_ref = $2, updated_at = now()
               where id = $1`,
              [connection.id, `vault://encrypted/${tokenId}`],
            );
            return {
              kind: "token",
              accessToken: credentials.accessToken,
              storeId: credentials.storeId,
            };
          }
          await this.markReauthRequired(client, connection, actorId, meta, "missing_token");
          return { kind: "reauth" };
        }
        if (token.revoked_at) {
          await this.markReauthRequired(client, connection, actorId, meta, "token_revoked");
          return { kind: "reauth" };
        }
        const expiresMs = token.access_expires_at ? new Date(token.access_expires_at).getTime() : 0;
        if (expiresMs > Date.now() + 30_000) {
          try {
            const current = this.decryptCredentials(token.token_ciphertext);
            return { kind: "token", accessToken: current.accessToken, storeId: current.storeId };
          } catch {
            await this.markReauthRequired(client, connection, actorId, meta, "token_unreadable");
            return { kind: "reauth" };
          }
        }
        let current: { storeId: string; accessToken: string; refreshToken: string };
        try {
          current = this.decryptCredentials(token.token_ciphertext);
        } catch {
          await this.markReauthRequired(client, connection, actorId, meta, "token_unreadable");
          return { kind: "reauth" };
        }
        let refreshed: MonerisCredentials;
        try {
          refreshed = await this.client.refreshAccessToken(current.refreshToken);
        } catch (error) {
          if (error instanceof MonerisAuthError) {
            await client.query(
              `update integration_oauth_token set revoked_at = now(), updated_at = now()
               where id = $1`,
              [token.id],
            );
            await this.markReauthRequired(client, connection, actorId, meta, error.code);
            return { kind: "reauth" };
          }
          throw error;
        }
        const storeId = current.storeId || refreshed.storeId;
        const ciphertext = this.encryptCredentials(
          storeId,
          refreshed.accessToken,
          refreshed.refreshToken,
        );
        const accessExpiresAt = new Date(Date.now() + refreshed.expiresInSeconds * 1000);
        const refreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
        await client.query(
          `update integration_oauth_token
           set token_ciphertext = $2, key_version = 'v1', scopes = $3,
               access_expires_at = $4, refresh_expires_at = coalesce(refresh_expires_at, $5),
               refreshed_at = now(), revoked_at = null, updated_at = now()
           where id = $1`,
          [token.id, ciphertext, refreshed.scopes.join(" "), accessExpiresAt, refreshExpiresAt],
        );
        await client.query(
          `update integration_connection set status = 'connected', updated_at = now()
           where id = $1`,
          [connection.id],
        );
        await appendAudit(client, {
          tenantId,
          venueId,
          actorId,
          action: "integration.moneris.token_refreshed",
          entity: "integration_connection",
          entityId: connection.id,
          after: {
            provider: PROVIDER,
            expiresAt: accessExpiresAt.toISOString(),
            refreshedAt: new Date().toISOString(),
            scopes: refreshed.scopes,
          },
          ...(meta ? { meta } : {}),
        });
        return { kind: "token", accessToken: refreshed.accessToken, storeId };
      },
    );
    if (outcome.kind === "not_connected") {
      throw new MonerisNotConnectedError();
    }
    if (outcome.kind === "outage") {
      throw new MonerisUnavailableError("Moneris outage simulated.");
    }
    if (outcome.kind === "reauth") {
      throw new MonerisReauthRequiredError();
    }
    return { accessToken: outcome.accessToken, storeId: outcome.storeId };
  }

  private async markReauthRequired(
    client: PoolClient,
    connection: ConnectionRow,
    actorId: string | null,
    meta: RequestMeta | undefined,
    reason: string,
  ): Promise<void> {
    await client.query(
      `update integration_connection set status = 'reauth_required', updated_at = now()
       where id = $1`,
      [connection.id],
    );
    await appendAudit(client, {
      tenantId: connection.tenant_id,
      venueId: connection.venue_id,
      actorId,
      action: "integration.moneris.reauth_required",
      entity: "integration_connection",
      entityId: connection.id,
      before: { provider: PROVIDER, status: connection.status },
      after: { provider: PROVIDER, status: "reauth_required", reason },
      ...(meta ? { meta } : {}),
    });
  }

  private mapMonerisError(error: unknown): ProblemException {
    if (error instanceof MonerisNotConnectedError) {
      return new ProblemException("conflict", {
        detail: "Moneris is not connected.",
        errors: [{ field: "provider", code: "not_connected", message: "Connect Moneris first." }],
      });
    }
    if (error instanceof MonerisReauthRequiredError) {
      return new ProblemException("conflict", {
        detail: "Moneris credentials expired. Reconnect Moneris to continue.",
        errors: [{ field: "provider", code: "reauth_required", message: "Reconnect Moneris." }],
      });
    }
    if (error instanceof MonerisUnavailableError) {
      return new ProblemException("integration_error", {
        detail: "Moneris is temporarily unavailable. Try again.",
      });
    }
    if (error instanceof MonerisIntegrationError) {
      return new ProblemException("integration_error", { detail: error.message });
    }
    return new ProblemException("internal", { detail: "Moneris request failed." });
  }

  // -------------------------------------------------------------------------
  // Database helpers and status view
  // -------------------------------------------------------------------------

  private async assertManage(actor: Actor, venueId: string, meta: RequestMeta): Promise<void> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "manage_integrations", {}, meta, { venueId });
  }

  private async loadVenue(client: PoolClient, venueId: string): Promise<VenueRow> {
    const result = await client.query<VenueRow>(
      "select id, tenant_id, name, timezone, currency from venue where id = $1 limit 1",
      [venueId],
    );
    const venue = result.rows[0];
    if (!venue) {
      throw new ProblemException("not_found", { detail: "Venue not found." });
    }
    return venue;
  }

  private async loadConnectionRow(
    client: PoolClient,
    venueId: string,
    forUpdate = false,
  ): Promise<ConnectionRow | null> {
    const result = await client.query<ConnectionRow>(
      `select id, tenant_id, venue_id, provider, status, credentials_ref, last_sync_at,
              created_at, updated_at
       from integration_connection
       where venue_id = $1 and provider = 'moneris'
       order by created_at asc, id asc
       limit 1${forUpdate ? " for update" : ""}`,
      [venueId],
    );
    return result.rows[0] ?? null;
  }

  private async loadTokenRow(client: PoolClient, connectionId: string): Promise<TokenRow | null> {
    const result = await client.query<TokenRow>(
      `select id, tenant_id, venue_id, provider, connection_id, token_ciphertext, key_version,
              scopes, access_expires_at, refresh_expires_at, refreshed_at, revoked_at,
              created_at, updated_at
       from integration_oauth_token
       where connection_id = $1 limit 1`,
      [connectionId],
    );
    return result.rows[0] ?? null;
  }

  private async loadCheckForPayment(
    client: PoolClient,
    venueId: string,
    checkId: string,
    forUpdate: boolean,
  ): Promise<CheckRow> {
    const result = await client.query<CheckRow>(
      `select c.id, c.tenant_id, c.venue_id, c.status, c.total_cents, c.tip_cents, v.timezone
       from "check" c
       join venue v on v.id = c.venue_id
       where c.id = $1 and c.venue_id = $2
       ${forUpdate ? "for update of c" : ""}`,
      [checkId, venueId],
    );
    const check = result.rows[0];
    if (!check) {
      throw new ProblemException("not_found", {
        detail: "Check not found.",
        errors: [{ field: "checkId", code: "check_not_found", message: "Check not found." }],
      });
    }
    if (check.status === "closed") {
      throw new ProblemException("conflict", {
        detail: "This check is already closed.",
        errors: [{ field: "checkId", code: "check_closed", message: "Check is closed." }],
      });
    }
    return check;
  }

  private async paidCents(client: PoolClient, checkId: string): Promise<number> {
    const result = await client.query<{ paid_cents: number }>(
      `select coalesce(sum(amount_cents), 0)::int as paid_cents
       from payment where check_id = $1 and status not in ('declined', 'failed', 'voided')`,
      [checkId],
    );
    return result.rows[0]?.paid_cents ?? 0;
  }

  private validatePaymentAmount(
    amountCents: number,
    balanceCents: number,
    explicitAmount: boolean,
  ): void {
    if (balanceCents <= 0) {
      throw new ProblemException("conflict", {
        detail: "This check has no remaining balance.",
        errors: [
          { field: "checkId", code: "nothing_due", message: "Nothing is due on this check." },
        ],
      });
    }
    if (amountCents <= 0 || !Number.isInteger(amountCents)) {
      throw new ProblemException("validation", {
        detail: "Payment amount must be a positive integer number of cents.",
        errors: [
          { field: "amountCents", code: "invalid_amount", message: "Amount must be positive." },
        ],
      });
    }
    if (amountCents > balanceCents) {
      throw new ProblemException("validation", {
        detail: "Payment amount exceeds the remaining check balance.",
        errors: [
          {
            field: explicitAmount ? "amountCents" : "checkId",
            code: "amount_exceeds_balance",
            message: "Payment amount exceeds the remaining balance.",
          },
        ],
      });
    }
  }

  private async resolveTerminal(
    client: PoolClient,
    venueId: string,
    terminalId: string | undefined,
  ): Promise<TerminalRow> {
    const result = await client.query<TerminalRow>(
      terminalId
        ? `select * from payment_terminal
           where venue_id = $1 and provider = 'moneris' and terminal_id = $2 and status = 'paired'
           limit 1`
        : `select * from payment_terminal
           where venue_id = $1 and provider = 'moneris' and status = 'paired'
           order by created_at asc, id asc limit 1`,
      terminalId ? [venueId, terminalId] : [venueId],
    );
    const terminal = result.rows[0];
    if (!terminal) {
      throw new ProblemException("conflict", {
        detail: "No paired Moneris terminal is available.",
        errors: [
          {
            field: "terminalId",
            code: "terminal_not_paired",
            message: "Pair a Moneris terminal first.",
          },
        ],
      });
    }
    return terminal;
  }

  private async findPairedTerminal(
    client: PoolClient,
    venueId: string,
    terminalId: string | undefined,
  ): Promise<TerminalRow | null> {
    const result = await client.query<TerminalRow>(
      terminalId
        ? `select * from payment_terminal
           where venue_id = $1 and provider = 'moneris' and terminal_id = $2 and status = 'paired'
           limit 1`
        : `select * from payment_terminal
           where venue_id = $1 and provider = 'moneris' and status = 'paired'
           order by created_at asc, id asc limit 1`,
      terminalId ? [venueId, terminalId] : [venueId],
    );
    return result.rows[0] ?? null;
  }

  private async findTerminal(
    client: PoolClient,
    venueId: string,
    terminalId: string,
  ): Promise<TerminalRow | null> {
    const result = await client.query<TerminalRow>(
      `select * from payment_terminal
       where venue_id = $1 and provider = 'moneris' and terminal_id = $2 limit 1`,
      [venueId, terminalId],
    );
    return result.rows[0] ?? null;
  }

  private async upsertTerminal(
    client: PoolClient,
    tenantId: string,
    venueId: string,
    input: {
      terminalId: string;
      label: string;
      status: string;
      health: string;
      sandboxOutcome: string;
      metadata: Record<string, unknown>;
      touchHealth: boolean;
    },
  ): Promise<TerminalRow> {
    const result = await client.query<TerminalRow>(
      `insert into payment_terminal
         (id, tenant_id, venue_id, provider, terminal_id, label, status, health, sandbox_outcome,
          last_health_check_at, last_seen_at, metadata)
       values ($1, $2, $3, 'moneris', $4, $5, $6, $7, $8,
               ${input.touchHealth ? "now()" : "null"}, ${input.touchHealth ? "now()" : "null"},
               $9::jsonb)
       on conflict (venue_id, provider, terminal_id)
       do update set label = excluded.label, status = excluded.status,
                     health = excluded.health, sandbox_outcome = excluded.sandbox_outcome,
                     last_health_check_at = excluded.last_health_check_at,
                     last_seen_at = excluded.last_seen_at,
                     metadata = payment_terminal.metadata || excluded.metadata,
                     updated_at = now()
       returning *`,
      [
        newId("trm"),
        tenantId,
        venueId,
        input.terminalId,
        input.label,
        input.status,
        input.health,
        input.sandboxOutcome,
        JSON.stringify(input.metadata),
      ],
    );
    return result.rows[0] as TerminalRow;
  }

  private async pairTerminalTx(
    client: PoolClient,
    tenantId: string,
    venueId: string,
    input: {
      terminalId: string;
      label: string;
      sandboxOutcome: MonerisTerminalOutcome;
      accessToken: string;
    },
  ): Promise<TerminalRow> {
    const result = await this.client.pairTerminal(input.accessToken, {
      venueId,
      terminalId: input.terminalId,
      label: input.label,
      sandboxOutcome: input.sandboxOutcome,
    });
    return this.upsertTerminal(client, tenantId, venueId, {
      terminalId: input.terminalId,
      label: input.label,
      status: "paired",
      health: result.health,
      sandboxOutcome: input.sandboxOutcome,
      metadata: { pairedAt: result.pairedAt },
      touchHealth: true,
    });
  }

  private async loadIntentRow(client: PoolClient, intentId: string): Promise<IntentRow | null> {
    const result = await client.query<IntentRow>(
      `select * from payment_intent where id = $1 limit 1`,
      [intentId],
    );
    return result.rows[0] ?? null;
  }

  /**
   * Reserves the idempotency key with an insert-before-side-effects pattern.
   * Concurrent retries with the same key wait on the unique index, then
   * receive the committed intent instead of charging or recording twice.
   */
  private async insertIntentOrGet(
    client: PoolClient,
    input: {
      id: string;
      tenantId: string;
      venueId: string;
      checkId: string;
      terminalId: string | null;
      idempotencyKey: string;
      requestHash: string;
      amountCents: number;
      tipCents: number;
      status: string;
      providerRef: string | null;
      authCode: string | null;
      failureCode: string | null;
      failureMessage: string | null;
      manualReference: string | null;
      paymentId: string | null;
      statusHistory: PaymentIntentTimelineEntry[];
      metadata: Record<string, unknown>;
      completedAt: Date | null;
    },
  ): Promise<{ row: IntentRow; duplicate: boolean }> {
    const result = await client.query<IntentRow>(
      `insert into payment_intent
         (id, tenant_id, venue_id, check_id, provider, terminal_id, idempotency_key, request_hash,
          amount_cents, tip_cents, status, provider_ref, auth_code, failure_code, failure_message,
          manual_reference, payment_id, status_history, metadata, completed_at)
       values ($1, $2, $3, $4, 'moneris', $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
               $17::jsonb, $18::jsonb, $19)
       on conflict (venue_id, provider, idempotency_key) do nothing
       returning *`,
      [
        input.id,
        input.tenantId,
        input.venueId,
        input.checkId,
        input.terminalId,
        input.idempotencyKey,
        input.requestHash,
        input.amountCents,
        input.tipCents,
        input.status,
        input.providerRef,
        input.authCode,
        input.failureCode,
        input.failureMessage,
        input.manualReference,
        input.paymentId,
        JSON.stringify(input.statusHistory),
        JSON.stringify(input.metadata),
        input.completedAt,
      ],
    );
    const inserted = result.rows[0];
    if (inserted) {
      return { row: inserted, duplicate: false };
    }
    const existing = await client.query<IntentRow>(
      `select * from payment_intent
       where venue_id = $1 and provider = 'moneris' and idempotency_key = $2
       limit 1`,
      [input.venueId, input.idempotencyKey],
    );
    const row = existing.rows[0];
    if (!row) {
      throw new ProblemException("conflict", {
        detail: "This payment request conflicted with another request.",
      });
    }
    if (row.request_hash !== input.requestHash) {
      throw new ProblemException("conflict", {
        detail: "Idempotency-Key was already used with a different payment request.",
        errors: [
          {
            field: "Idempotency-Key",
            code: "idempotency_conflict",
            message: "Idempotency-Key was already used with a different request body.",
          },
        ],
      });
    }
    return { row, duplicate: true };
  }

  private async updateIntent(
    client: PoolClient,
    intentId: string,
    input: {
      status: string;
      providerRef?: string | null;
      authCode?: string | null;
      failureCode?: string | null;
      failureMessage?: string | null;
      paymentId?: string | null;
      statusHistory: PaymentIntentTimelineEntry[];
      metadata?: Record<string, unknown>;
      completedAt?: Date | null;
    },
  ): Promise<IntentRow> {
    const result = await client.query<IntentRow>(
      `update payment_intent
       set status = $2,
           provider_ref = coalesce($3, provider_ref),
           auth_code = coalesce($4, auth_code),
           failure_code = $5,
           failure_message = $6,
           payment_id = coalesce($7, payment_id),
           status_history = $8::jsonb,
           metadata = metadata || coalesce($10::jsonb, '{}'::jsonb),
           completed_at = $9,
           updated_at = now()
       where id = $1
       returning *`,
      [
        intentId,
        input.status,
        input.providerRef ?? null,
        input.authCode ?? null,
        input.failureCode ?? null,
        input.failureMessage ?? null,
        input.paymentId ?? null,
        JSON.stringify(input.statusHistory),
        input.completedAt ?? null,
        input.metadata ? JSON.stringify(input.metadata) : null,
      ],
    );
    return result.rows[0] as IntentRow;
  }

  private async loadPaymentRow(
    client: PoolClient,
    venueId: string,
    paymentId: string,
    forUpdate: boolean,
  ): Promise<PaymentRow> {
    const result = await client.query<PaymentRow>(
      `select p.id, p.tenant_id, p.venue_id, p.check_id, p.provider, p.provider_ref,
              p.amount_cents, p.tip_cents, p.status, p.created_at,
              (select pi.auth_code from payment_intent pi
                where pi.payment_id = p.id and pi.provider = 'moneris'
                order by pi.created_at desc limit 1) as auth_code
       from payment p
       where p.id = $1 and p.venue_id = $2
       ${forUpdate ? "for update of p" : ""}`,
      [paymentId, venueId],
    );
    const payment = result.rows[0];
    if (!payment) {
      throw new ProblemException("not_found", {
        detail: "Payment not found.",
        errors: [{ field: "id", code: "payment_not_found", message: "Payment not found." }],
      });
    }
    return payment;
  }

  private async computeRefundPlan(
    client: PoolClient,
    payment: PaymentRow,
    requested: number | undefined,
  ): Promise<{
    alreadyRefundedCents: number;
    maxRefundableCents: number;
    refundCents: number;
    tipCents: number;
  }> {
    const refundsResult = await client.query<{ amount_cents: number; tip_cents: number }>(
      `select coalesce(sum(amount_cents), 0)::int as amount_cents,
              coalesce(sum(tip_cents), 0)::int as tip_cents
       from payment_refund where payment_id = $1 and status = 'approved'`,
      [payment.id],
    );
    const alreadyRefundedCents = refundsResult.rows[0]?.amount_cents ?? 0;
    const alreadyRefundedTips = refundsResult.rows[0]?.tip_cents ?? 0;
    const totalCharge = payment.amount_cents + payment.tip_cents;
    const maxRefundableCents = totalCharge - alreadyRefundedCents;
    if (maxRefundableCents <= 0) {
      throw new ProblemException("conflict", {
        detail: "This payment has already been fully refunded.",
        errors: [{ field: "id", code: "already_refunded", message: "Payment already refunded." }],
      });
    }
    const refundCents = requested ?? maxRefundableCents;
    if (refundCents <= 0 || refundCents > maxRefundableCents) {
      throw new ProblemException("validation", {
        detail: "Refund amount exceeds the refundable balance.",
        errors: [
          {
            field: "amountCents",
            code: "refund_exceeds_payment",
            message: `Maximum refundable amount is ${maxRefundableCents} cents.`,
          },
        ],
      });
    }
    const remainingTip = Math.max(0, payment.tip_cents - alreadyRefundedTips);
    const tipCents =
      refundCents >= maxRefundableCents
        ? Math.min(remainingTip, refundCents)
        : Math.min(
            remainingTip,
            refundCents,
            Math.round((refundCents * payment.tip_cents) / Math.max(1, totalCharge)),
          );
    return { alreadyRefundedCents, maxRefundableCents, refundCents, tipCents };
  }

  private async loadPaymentDto(
    client: PoolClient,
    venueId: string,
    paymentId: string,
  ): Promise<PaymentDto> {
    const row = await this.loadPaymentRow(client, venueId, paymentId, false);
    const refundsResult = await client.query<RefundRow>(
      `select * from payment_refund where payment_id = $1 order by created_at asc, id asc`,
      [paymentId],
    );
    const refunds = refundsResult.rows.map(mapRefundRow);
    const refundedCents = refunds
      .filter((refund) => refund.status === "approved")
      .reduce((sum, refund) => sum + refund.amountCents, 0);
    const totalCents = row.amount_cents + row.tip_cents;
    return {
      id: row.id,
      checkId: row.check_id,
      provider: row.provider,
      providerRef: row.provider_ref,
      amountCents: row.amount_cents,
      tipCents: row.tip_cents,
      totalCents,
      status: row.status,
      authCode: row.auth_code,
      refundedCents,
      refundStatus: refundedCents <= 0 ? "none" : refundedCents >= totalCents ? "full" : "partial",
      refunds,
      createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    };
  }

  private async loadStatus(tenantId: string, venueId: string): Promise<MonerisStatusDto> {
    return this.database.withAppContext({ tenantId }, (client) =>
      this.buildStatus(client, venueId),
    );
  }

  private async buildStatus(client: PoolClient, venueId: string): Promise<MonerisStatusDto> {
    const connection = await this.loadConnectionRow(client, venueId);
    const token = connection ? await this.loadTokenRow(client, connection.id) : null;
    const terminalsResult = await client.query<TerminalRow>(
      `select * from payment_terminal
       where venue_id = $1 and provider = 'moneris'
       order by created_at asc, id asc`,
      [venueId],
    );
    const outage = connection ? isSimulatedOutage(connection.credentials_ref) : false;
    const terminalRows = terminalsResult.rows;
    const terminals: TerminalDto[] = terminalRows.map((row) => {
      const effective: TerminalHealth =
        row.status !== "paired" || (connection?.status ?? "disconnected") !== "connected" || outage
          ? "offline"
          : row.sandbox_outcome === "offline" || row.health === "offline"
            ? "offline"
            : (row.health as TerminalHealth) || "healthy";
      return mapTerminalRow(row, effective);
    });
    const jobsResult = await client.query<JobRow>(
      `select * from integration_job
       where venue_id = $1 and provider = 'moneris'
       order by created_at desc, id desc limit 25`,
      [venueId],
    );
    const jobRows = jobsResult.rows;
    const countsResult = await client.query<{ status: string; count: number }>(
      `select status, count(*)::int as count from integration_job
       where venue_id = $1 and provider = 'moneris' group by status`,
      [venueId],
    );
    const counts = { pending: 0, processing: 0, succeeded: 0, failed: 0, dlq: 0 };
    for (const row of countsResult.rows) {
      if (row.status in counts) {
        counts[row.status as keyof typeof counts] = row.count;
      }
    }
    const queuedResult = await client.query<{ count: number; oldest: Date | null }>(
      `select count(*)::int as count, min(created_at) as oldest from payment_intent
       where venue_id = $1 and provider = 'moneris' and status = 'queued_offline'`,
      [venueId],
    );
    const settlementResult = await client.query<SettlementRow>(
      `select * from payment_settlement
       where venue_id = $1 and provider = 'moneris'
       order by readback_at desc, business_date desc limit 1`,
      [venueId],
    );
    const jobs: MonerisJobDto[] = jobRows.map((job) => ({
      id: job.id,
      jobType: job.job_type,
      status: job.status,
      aggregateType: job.aggregate_type,
      aggregateId: job.aggregate_id,
      attempts: job.attempts,
      maxAttempts: job.max_attempts,
      lastError: job.last_error,
      externalRef: job.external_ref,
      nextAttemptAt: toIso(job.next_attempt_at),
      createdAt: toIso(job.created_at) ?? new Date().toISOString(),
      updatedAt: toIso(job.updated_at) ?? new Date().toISOString(),
      completedAt: toIso(job.completed_at),
    }));
    const errors = jobs.filter((job) => job.status === "failed" || job.status === "dlq");
    const connectionStatus = connection?.status ?? "disconnected";
    const state: MonerisStatusDto["state"] =
      connectionStatus === "reauth_required"
        ? "reauth_required"
        : connectionStatus !== "connected"
          ? "disconnected"
          : counts.failed > 0 || counts.dlq > 0
            ? "warning"
            : "connected";
    const lastError =
      errors[0]?.lastError ?? (state === "reauth_required" ? "reauth_required" : null);
    const paired = terminals.filter((terminal) => terminal.status === "paired");
    return {
      venueId,
      provider: "moneris",
      mode: "sandbox",
      state,
      connected: connectionStatus === "connected",
      reauthRequired: connectionStatus === "reauth_required",
      serverTime: new Date().toISOString(),
      connection: connection
        ? {
            id: connection.id,
            status: connection.status,
            lastSyncAt: toIso(connection.last_sync_at),
            updatedAt: toIso(connection.updated_at),
            credentialsConfigured: Boolean(connection.credentials_ref),
          }
        : null,
      token: token
        ? {
            expiresAt: toIso(token.access_expires_at),
            refreshedAt: toIso(token.refreshed_at),
            revokedAt: toIso(token.revoked_at),
            hasRefreshToken: Boolean(token.token_ciphertext),
          }
        : null,
      terminals,
      connectivity: {
        pairedTerminals: paired.length,
        healthyTerminals: paired.filter((terminal) => terminal.health === "healthy").length,
        offlineTerminals: paired.filter((terminal) => terminal.health === "offline").length,
      },
      offlineQueue: {
        limitCents: this.offlineLimitCents,
        queuedCount: queuedResult.rows[0]?.count ?? 0,
        oldestQueuedAt: toIso(queuedResult.rows[0]?.oldest ?? null),
      },
      counts,
      jobs,
      errors,
      lastSyncAt: connection ? toIso(connection.last_sync_at) : null,
      lastError,
      settlement: settlementResult.rows[0] ? mapSettlementRow(settlementResult.rows[0]) : null,
      retryPolicy: {
        maxAttempts: INTEGRATION_RETRY_POLICY.maxAttempts,
        baseMs: INTEGRATION_RETRY_POLICY.baseMs,
        maxMs: INTEGRATION_RETRY_POLICY.maxMs,
      },
    };
  }
}
