import { randomUUID } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { serviceDateForInstant, serviceDayBounds } from "@vif/domain";
import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
  INTEGRATION_RETRY_POLICY,
  integrationFailureOutcome,
  type LightspeedClient,
  LightspeedIntegrationError,
  type LightspeedMenuSyncRequest,
  LightspeedOAuthError,
  type LightspeedOAuthTokens,
  type LightspeedOrderInjectionRequest,
  type LightspeedOrderInjectionResult,
  type LightspeedSalesReport,
  LightspeedSandboxClient,
  LightspeedUnavailableError,
  reconcileSalesTotals,
  verifyLightspeedWebhookSignature,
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
  type LightspeedConnectInput,
  type LightspeedJobDto,
  type LightspeedLastMenuSyncDto,
  type LightspeedReconciliationDto,
  type LightspeedRetryInput,
  type LightspeedStatusDto,
  type LightspeedSyncInput,
  type LightspeedSyncScope,
  type LightspeedUnmatchedItemDto,
  lightspeedWebhookSchema,
} from "./lightspeed.js";

const PROVIDER = "lightspeed";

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

interface MenuRow {
  id: string;
  name: string;
  version: number;
  status: string;
  published_at: Date | null;
}

interface MenuCategoryRow {
  id: string;
  name: string;
  name_en: string | null;
  sort_order: number;
}

interface MenuItemRow {
  id: string;
  category_id: string;
  name_fr: string;
  name_en: string;
  description_fr: string;
  description_en: string;
  price_cents: number;
  tax_class: string;
  metadata: Record<string, unknown> | null;
  sort_order: number;
  deleted_at: Date | null;
}

interface ModifierGroupRow {
  id: string;
  menu_item_id: string;
  name_fr: string;
  name_en: string;
  min: number;
  max: number | null;
  required: boolean;
}

interface ModifierOptionRow {
  id: string;
  group_id: string;
  name_fr: string;
  name_en: string;
  price_delta_cents: number;
}

interface OrderInjectRow {
  order_id: string;
  venue_id: string;
  check_id: string;
  check_status: string;
  subtotal_cents: number;
  discount_cents: number;
  tax_cents: number;
  service_charge_cents: number;
  tip_cents: number;
  total_cents: number;
  table_id: string;
  table_label: string;
}

interface OrderItemRow {
  id: string;
  menu_item_id: string;
  qty: number;
  notes: string | null;
  seat: number | null;
  course: string;
  price_cents: number;
  name_fr: string;
  name_en: string;
  modifier_names: string[] | null;
}

interface CheckSyncRow {
  check_id: string;
  order_id: string;
  status: string;
  closed_at: Date | null;
  subtotal_cents: number;
  discount_cents: number;
  tax_cents: number;
  service_charge_cents: number;
  tip_cents: number;
  total_cents: number;
  timezone: string;
  table_id: string;
  table_label: string;
}

interface PaymentRow {
  id: string;
  provider: string;
  provider_ref: string | null;
  amount_cents: number;
  tip_cents: number;
  status: string;
}

interface ReconciliationRow {
  id: string;
  business_date: string;
  status: string;
  local_net_cents: number;
  remote_net_cents: number;
  local_tax_cents: number;
  remote_tax_cents: number;
  local_tips_cents: number;
  remote_tips_cents: number;
  local_total_cents: number;
  remote_total_cents: number;
  variance_bps: number;
  tolerance_bps: number;
  discrepancies: Array<Record<string, unknown>>;
  readback_at: Date;
}

interface EntityMappingInput {
  entityType:
    | "category"
    | "menu_item"
    | "modifier_group"
    | "modifier_option"
    | "table"
    | "order"
    | "check";
  localId: string;
  externalId: string;
  metadata: Record<string, unknown>;
}

interface JobHandlerOutcome {
  result: Record<string, unknown>;
  externalRef: string | null;
  apply?: (client: PoolClient) => Promise<void>;
}

interface JobProcessResult {
  id: string;
  status: string;
  lastError: string | null;
}

class ReauthRequiredError extends Error {
  constructor() {
    super("reauth_required");
    this.name = "ReauthRequiredError";
  }
}

class IntegrationNotConnectedError extends Error {
  constructor() {
    super("not_connected");
    this.name = "IntegrationNotConnectedError";
  }
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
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

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function safeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.length > 240 ? `${message.slice(0, 237)}...` : message;
}

function actionErrorCode(error: unknown): string {
  if (error instanceof ReauthRequiredError) {
    return "reauth_required";
  }
  if (error instanceof IntegrationNotConnectedError) {
    return "not_connected";
  }
  if (error instanceof LightspeedIntegrationError) {
    return error.code;
  }
  return error instanceof Error ? error.message.slice(0, 120) || error.name : "integration_error";
}

function actorIdFrom(payload: Record<string, unknown>, fallback: string | null): string | null {
  if (typeof payload.actorId === "string" && payload.actorId.trim().length > 0) {
    return payload.actorId;
  }
  return fallback;
}

function isSimulatedOutage(credentialsRef: string | null): boolean {
  const ref = (credentialsRef ?? "").toLowerCase();
  return ref.includes("fail") || ref.includes("simulate_failure") || ref.includes("outage");
}

@Injectable()
export class LightspeedService {
  private readonly logger = new Logger(LightspeedService.name);
  private readonly client: LightspeedClient = new LightspeedSandboxClient();
  private readonly encryptionKey: string;
  private readonly webhookSecret: string;

  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
    @Inject(API_CONFIG) config: ApiConfig,
  ) {
    this.encryptionKey = config.integrations.encryptionKey;
    this.webhookSecret = config.integrations.lightspeedWebhookSecret;
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  async connect(
    actor: Actor,
    venueId: string,
    input: LightspeedConnectInput,
    meta: RequestMeta,
  ): Promise<LightspeedStatusDto> {
    await this.assertManage(actor, venueId, meta);
    const code = input.authorizationCode?.trim() || `sandbox-connect-${venueId}`;
    let tokens: LightspeedOAuthTokens;
    try {
      tokens = await this.client.exchangeAuthorizationCode({
        code,
        ...(input.redirectUri ? { redirectUri: input.redirectUri } : {}),
      });
    } catch (error) {
      if (error instanceof LightspeedOAuthError) {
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
    const scopes = input.scopes && input.scopes.length > 0 ? input.scopes : tokens.scopes;
    const ciphertext = this.encryptTokens(tokens.accessToken, tokens.refreshToken);
    const now = new Date();
    const accessExpiresAt = new Date(now.getTime() + tokens.expiresInSeconds * 1000);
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
             values ($1, $2, $3, 'lightspeed', 'connected', null, now())`,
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
            [tokenId, ciphertext, scopes.join(" "), accessExpiresAt, refreshExpiresAt],
          );
        } else {
          await client.query(
            `insert into integration_oauth_token
               (id, tenant_id, venue_id, provider, connection_id, token_ciphertext, key_version,
                scopes, access_expires_at, refresh_expires_at, refreshed_at)
             values ($1, $2, $3, 'lightspeed', $4, $5, 'v1', $6, $7, $8, now())`,
            [
              tokenId,
              actor.tenantId,
              venueId,
              connection.id,
              ciphertext,
              scopes.join(" "),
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
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "integration.lightspeed.connected",
          entity: "integration_connection",
          entityId: connection.id,
          before: { provider: PROVIDER, status: previousStatus },
          after: {
            provider: PROVIDER,
            status: "connected",
            tokenRef: credentialsRef,
            scopes,
            expiresAt: accessExpiresAt.toISOString(),
            lastSyncAt: new Date().toISOString(),
          },
          meta,
        });
        return this.buildStatus(client, actor.tenantId, venueId);
      },
    );
  }

  async disconnect(actor: Actor, venueId: string, meta: RequestMeta): Promise<LightspeedStatusDto> {
    await this.assertManage(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const connection = await this.loadConnectionRow(client, venueId, true);
        if (!connection) {
          return this.buildStatus(client, actor.tenantId, venueId);
        }
        const token = await this.loadTokenRow(client, connection.id);
        if (token) {
          try {
            const decrypted = this.decryptTokens(token.token_ciphertext);
            await this.client.revokeToken(decrypted.refreshToken);
            await this.client.revokeToken(decrypted.accessToken);
          } catch {
            // Revocation is best-effort; local token material is still deleted below.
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
          action: "integration.lightspeed.disconnected",
          entity: "integration_connection",
          entityId: connection.id,
          before: { provider: PROVIDER, status: connection.status },
          after: { provider: PROVIDER, status: "disconnected", tokensDeleted: Boolean(token) },
          meta,
        });
        return this.buildStatus(client, actor.tenantId, venueId);
      },
    );
  }

  async status(actor: Actor, venueId: string, meta: RequestMeta): Promise<LightspeedStatusDto> {
    await this.assertManage(actor, venueId, meta);
    return this.loadStatus(actor.tenantId, venueId);
  }

  async sync(
    actor: Actor,
    venueId: string,
    input: LightspeedSyncInput,
    meta: RequestMeta,
  ): Promise<LightspeedStatusDto> {
    await this.assertManage(actor, venueId, meta);
    const scopes: LightspeedSyncScope[] = input.scopes ?? ["menu", "tables", "sales"];
    const prep = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const venue = await this.loadVenue(client, venueId);
        const connection = await this.loadConnectionRow(client, venueId);
        if (!connection || connection.status === "disconnected") {
          throw new ProblemException("conflict", {
            detail: "Lightspeed is not connected.",
            errors: [
              { field: "provider", code: "not_connected", message: "Connect Lightspeed first." },
            ],
          });
        }
        if (connection.status === "reauth_required") {
          throw new ProblemException("conflict", {
            detail: "Lightspeed authorization expired. Reconnect Lightspeed to continue.",
            errors: [
              {
                field: "provider",
                code: "reauth_required",
                message: "Reconnect Lightspeed.",
              },
            ],
          });
        }
        let menu: { id: string; version: number } | null = null;
        if (scopes.includes("menu")) {
          const menuResult = await client.query<{ id: string; version: number; status: string }>(
            input.menuId
              ? `select id, version, status from menu where id = $1 and venue_id = $2`
              : `select id, version, status from menu
                 where venue_id = $1 and status = 'published'
                 order by published_at desc nulls last, version desc, created_at desc
                 limit 1`,
            input.menuId ? [input.menuId, venueId] : [venueId],
          );
          const row = menuResult.rows[0];
          if (row?.status !== "published") {
            throw new ProblemException("conflict", {
              detail: "No published menu is available to sync.",
              errors: [
                {
                  field: "scope",
                  code: "no_published_menu",
                  message: "Publish a menu before syncing to Lightspeed.",
                },
              ],
            });
          }
          menu = { id: row.id, version: row.version };
        }
        let businessDate: string | null = null;
        if (scopes.includes("sales")) {
          businessDate = input.date ?? serviceDateForInstant(new Date(), venue.timezone);
          const bounds = serviceDayBounds(businessDate, venue.timezone);
          if (!bounds) {
            throw new ProblemException("validation", {
              detail: "Date must be a valid calendar date.",
              errors: [{ field: "date", code: "invalid_date", message: "Invalid date." }],
            });
          }
        }
        return { connectionId: connection.id, menu, businessDate };
      },
    );

    const processedJobIds: string[] = [];
    if (scopes.includes("menu") && prep.menu) {
      const queued = await this.enqueueJob(actor.tenantId, venueId, {
        jobType: "menu_sync",
        aggregateType: "menu",
        aggregateId: prep.menu.id,
        idempotencyKey: `menu.manual:${prep.menu.id}:v${prep.menu.version}:${randomUUID()}`,
        payload: {
          menuId: prep.menu.id,
          version: prep.menu.version,
          manual: true,
          actorId: actor.userId,
        },
      });
      if (queued) {
        await this.processJob(actor.tenantId, venueId, queued.id, {
          actorId: actor.userId,
          meta,
        });
        processedJobIds.push(queued.id);
      }
    }
    if (scopes.includes("tables")) {
      const queued = await this.enqueueJob(actor.tenantId, venueId, {
        jobType: "tables_sync",
        aggregateType: "venue",
        aggregateId: venueId,
        idempotencyKey: `tables.manual:${randomUUID()}`,
        payload: { manual: true, actorId: actor.userId },
      });
      if (queued) {
        await this.processJob(actor.tenantId, venueId, queued.id, {
          actorId: actor.userId,
          meta,
        });
        processedJobIds.push(queued.id);
      }
    }
    if (scopes.includes("sales") && prep.businessDate) {
      const queued = await this.enqueueJob(actor.tenantId, venueId, {
        jobType: "sales_readback",
        aggregateType: "sales_day",
        aggregateId: `${venueId}:${prep.businessDate}`,
        idempotencyKey: `sales.manual:${prep.businessDate}:${randomUUID()}`,
        payload: {
          businessDate: prep.businessDate,
          manual: true,
          actorId: actor.userId,
        },
      });
      if (queued) {
        await this.processJob(actor.tenantId, venueId, queued.id, {
          actorId: actor.userId,
          meta,
        });
        processedJobIds.push(queued.id);
      }
    }
    const dueResults = await this.processDueJobs(actor.tenantId, venueId, {
      actorId: actor.userId,
      meta,
    });
    for (const result of dueResults) {
      if (!processedJobIds.includes(result.id)) {
        processedJobIds.push(result.id);
      }
    }
    await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "integration.lightspeed.resynced",
          entity: "integration_connection",
          entityId: prep.connectionId,
          after: {
            provider: PROVIDER,
            scopes,
            menuId: prep.menu?.id ?? null,
            menuVersion: prep.menu?.version ?? null,
            businessDate: prep.businessDate,
            jobIds: processedJobIds,
            manual: true,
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
    input: LightspeedRetryInput,
    meta: RequestMeta,
  ): Promise<LightspeedStatusDto> {
    await this.assertManage(actor, venueId, meta);
    const reset = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const connection = await this.loadConnectionRow(client, venueId);
        if (!connection || connection.status === "disconnected") {
          throw new ProblemException("conflict", {
            detail: "Lightspeed is not connected.",
            errors: [
              { field: "provider", code: "not_connected", message: "Connect Lightspeed first." },
            ],
          });
        }
        if (connection.status === "reauth_required") {
          throw new ProblemException("conflict", {
            detail: "Lightspeed authorization expired. Reconnect Lightspeed to continue.",
            errors: [
              {
                field: "provider",
                code: "reauth_required",
                message: "Reconnect Lightspeed.",
              },
            ],
          });
        }
        if (input.jobId) {
          const jobResult = await client.query<{ id: string; status: string }>(
            `select id, status from integration_job
             where id = $1 and venue_id = $2 and provider = 'lightspeed'
             for update`,
            [input.jobId, venueId],
          );
          const job = jobResult.rows[0];
          if (!job) {
            throw new ProblemException("not_found", { detail: "Integration job not found." });
          }
          if (job.status === "processing") {
            throw new ProblemException("conflict", {
              detail: "This job is currently processing.",
            });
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
            action: "integration.lightspeed.retried",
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
           where venue_id = $1 and provider = 'lightspeed' and status in ('failed', 'dlq')
           returning id`,
          [venueId],
        );
        const ids = rows.rows.map((row) => row.id);
        if (ids.length > 0) {
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "integration.lightspeed.retried",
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
      await this.processJob(actor.tenantId, venueId, jobId, {
        actorId: actor.userId,
        meta,
      });
    }
    return this.loadStatus(actor.tenantId, venueId);
  }

  async handleWebhook(
    body: unknown,
    signature: string | undefined,
    meta: RequestMeta,
  ): Promise<{ received: true; duplicate: boolean; eventId: string; type: string }> {
    const rawBody = JSON.stringify(body ?? {});
    if (!verifyLightspeedWebhookSignature(rawBody, signature, this.webhookSecret)) {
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
        `[lightspeed] webhook rejected: invalid signature eventId=${eventId ?? "unknown"}`,
      );
      throw new ProblemException("unauthorized", {
        detail: "Invalid Lightspeed webhook signature.",
      });
    }
    const parsed = lightspeedWebhookSchema.safeParse(body);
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
    const outcome = await this.database.withAppContext(
      { tenantId: venue.tenant_id },
      async (client) => {
        const connection = await this.loadConnectionRow(client, venue.id);
        if (!connection) {
          throw new ProblemException("not_found", { detail: "Lightspeed connection not found." });
        }
        const externalId = `webhook:${input.id}`;
        const inserted = await client.query<{ id: string }>(
          `insert into external_order
             (id, tenant_id, venue_id, provider, external_id, payload, status)
           values ($1, $2, $3, 'lightspeed', $4, $5::jsonb, 'received')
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
              data: input.data ?? {},
            }),
          ],
        );
        if (!inserted.rows[0]) {
          return false;
        }
        await client.query("update external_order set status = 'processed' where id = $1", [
          inserted.rows[0].id,
        ]);
        const data = input.data ?? {};
        const checkExternalId =
          typeof data.checkExternalId === "string" ? data.checkExternalId : null;
        if (checkExternalId) {
          await client.query(
            `update integration_entity_map
             set metadata = metadata || jsonb_build_object('lastWebhookType', $3::text, 'lastWebhookAt', now()::text),
                 updated_at = now()
             where venue_id = $1 and provider = 'lightspeed' and entity_type = 'check'
               and external_id = $2`,
            [venue.id, checkExternalId, input.type],
          );
        }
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
            checkExternalId,
            duplicate: false,
          },
          meta,
        });
        return true;
      },
    );
    return {
      received: true,
      duplicate: !outcome,
      eventId: input.id,
      type: input.type,
    };
  }

  // -------------------------------------------------------------------------
  // Hooks invoked by menu / ordering / check services (never throw)
  // -------------------------------------------------------------------------

  async onMenuPublished(input: {
    tenantId: string;
    venueId: string;
    menuId: string;
    version: number;
    publishedAt: string;
    actorId: string | null;
    meta?: RequestMeta;
  }): Promise<void> {
    try {
      const queued = await this.enqueueJob(input.tenantId, input.venueId, {
        jobType: "menu_sync",
        aggregateType: "menu",
        aggregateId: input.menuId,
        idempotencyKey: `menu.publish:${input.menuId}:${input.version}`,
        payload: {
          menuId: input.menuId,
          version: input.version,
          publishedAt: input.publishedAt,
          actorId: input.actorId,
          source: "publish",
        },
      });
      if (queued) {
        await this.processJob(input.tenantId, input.venueId, queued.id, {
          actorId: input.actorId,
          ...(input.meta ? { meta: input.meta } : {}),
        });
      }
    } catch (error) {
      this.logger.warn(`[lightspeed] menu publish hook failed: ${safeErrorMessage(error)}`);
    }
  }

  async onOrderSent(input: {
    tenantId: string;
    venueId: string;
    orderId: string;
    checkId: string | null;
    sendId: string;
    actorId: string | null;
    meta?: RequestMeta;
  }): Promise<void> {
    if (!input.checkId) {
      return;
    }
    try {
      const queued = await this.enqueueJob(input.tenantId, input.venueId, {
        jobType: "order_inject",
        aggregateType: "order",
        aggregateId: input.orderId,
        idempotencyKey: `order.inject:${input.sendId}`,
        payload: {
          orderId: input.orderId,
          checkId: input.checkId,
          sendId: input.sendId,
          actorId: input.actorId,
          source: "order.sent",
        },
      });
      if (queued) {
        await this.processJob(input.tenantId, input.venueId, queued.id, {
          actorId: input.actorId,
          ...(input.meta ? { meta: input.meta } : {}),
        });
      }
    } catch (error) {
      this.logger.warn(`[lightspeed] order injection hook failed: ${safeErrorMessage(error)}`);
    }
  }

  async onCheckTransition(input: {
    tenantId: string;
    venueId: string;
    checkId: string;
    status: "closed" | "open";
    actorId: string | null;
    meta?: RequestMeta;
  }): Promise<void> {
    try {
      const queued = await this.enqueueJob(input.tenantId, input.venueId, {
        jobType: "check_sync",
        aggregateType: "check",
        aggregateId: input.checkId,
        idempotencyKey: `check.sync:${input.checkId}:${input.status}:${randomUUID()}`,
        payload: {
          checkId: input.checkId,
          status: input.status,
          actorId: input.actorId,
          source: input.status === "closed" ? "check.closed" : "check.reopened",
        },
      });
      if (queued) {
        await this.processJob(input.tenantId, input.venueId, queued.id, {
          actorId: input.actorId,
          ...(input.meta ? { meta: input.meta } : {}),
        });
      }
    } catch (error) {
      this.logger.warn(`[lightspeed] check sync hook failed: ${safeErrorMessage(error)}`);
    }
  }

  // -------------------------------------------------------------------------
  // Job queue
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
         values ($1, $2, $3, 'lightspeed', $4, $5, $6, $7, $8::jsonb, 'pending', 0, $9, now())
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
         where venue_id = $1 and provider = 'lightspeed' and status in ('pending', 'failed')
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
        `select id, tenant_id, venue_id, provider, job_type, aggregate_type, aggregate_id,
                idempotency_key, payload, status, attempts, max_attempts, next_attempt_at,
                last_error, result, external_ref, completed_at, created_at, updated_at
         from integration_job
         where id = $1 and venue_id = $2 and provider = 'lightspeed'
         for update`,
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
         where id = $1
         returning id, tenant_id, venue_id, provider, job_type, aggregate_type, aggregate_id,
                   idempotency_key, payload, status, attempts, max_attempts, next_attempt_at,
                   last_error, result, external_ref, completed_at, created_at, updated_at`,
        [job.id],
      );
      const connection = await this.loadConnectionRow(client, venueId);
      if (!connection) {
        return { skipped: false as const, job: updated.rows[0] as JobRow, connection: null };
      }
      return {
        skipped: false as const,
        job: updated.rows[0] as JobRow,
        connection,
      };
    });
    if (!claim || claim.skipped) {
      return null;
    }
    const job = claim.job;
    const payload = parseJsonRecord(job.payload);
    const actorId = actorIdFrom(payload, context.actorId);
    try {
      const token = await this.ensureAccessToken(tenantId, venueId, actorId, context.meta);
      const outcome = await this.executeJobHandler(
        tenantId,
        venueId,
        job,
        payload,
        token,
        actorId,
        context.meta,
      );
      await this.database.withAppContext(
        { tenantId, ...(actorId ? { userId: actorId } : {}) },
        async (client) => {
          if (outcome.apply) {
            await outcome.apply(client);
          }
          await client.query(
            `update integration_job
             set status = 'succeeded', last_error = null, result = $2::jsonb,
                 external_ref = $3, completed_at = now(), next_attempt_at = now(), updated_at = now()
             where id = $1`,
            [job.id, JSON.stringify(outcome.result), outcome.externalRef],
          );
          if (claim.connection) {
            await client.query(
              `update integration_connection
               set status = case when status in ('disconnected', 'reauth_required') then status else 'connected' end,
                   last_sync_at = now(), updated_at = now()
               where id = $1`,
              [claim.connection.id],
            );
          }
        },
      );
      return { id: job.id, status: "succeeded", lastError: null };
    } catch (error) {
      const reauth = error instanceof ReauthRequiredError;
      const notConnected = error instanceof IntegrationNotConnectedError;
      const code = actionErrorCode(error);
      const retryable = !reauth && !notConnected;
      const result = await this.database.withAppContext(
        { tenantId, ...(actorId ? { userId: actorId } : {}) },
        async (client) => {
          let status = "failed";
          if (reauth && claim.connection) {
            await client.query(
              `update integration_connection set status = 'reauth_required', updated_at = now()
               where id = $1`,
              [claim.connection.id],
            );
          }
          if (retryable) {
            const failure = integrationFailureOutcome({
              attempts: job.attempts,
              maxAttempts: job.max_attempts,
            });
            status = failure.status;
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
                action: "integration.lightspeed.job_dlq",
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
          } else {
            await client.query(
              `update integration_job
               set status = 'failed', last_error = $2, next_attempt_at = now() + interval '1 day',
                   completed_at = null, result = $3::jsonb, updated_at = now()
               where id = $1`,
              [job.id, code, JSON.stringify({ code })],
            );
          }
          return { status };
        },
      );
      this.logger.warn(
        `[lightspeed] job ${job.id} (${job.job_type}) failed: ${code} status=${result.status}`,
      );
      return { id: job.id, status: result.status, lastError: code };
    }
  }

  // -------------------------------------------------------------------------
  // OAuth token handling
  // -------------------------------------------------------------------------

  private encryptTokens(accessToken: string, refreshToken: string): string {
    return encryptIntegrationSecret(
      JSON.stringify({ accessToken, refreshToken }),
      this.encryptionKey,
    );
  }

  private decryptTokens(ciphertext: string): { accessToken: string; refreshToken: string } {
    const parsed = parseJsonRecord(decryptIntegrationSecret(ciphertext, this.encryptionKey));
    const accessToken = typeof parsed.accessToken === "string" ? parsed.accessToken : "";
    const refreshToken = typeof parsed.refreshToken === "string" ? parsed.refreshToken : "";
    if (!accessToken || !refreshToken) {
      throw new ReauthRequiredError();
    }
    return { accessToken, refreshToken };
  }

  private async ensureAccessToken(
    tenantId: string,
    venueId: string,
    actorId: string | null,
    meta?: RequestMeta,
  ): Promise<string> {
    type TokenOutcome =
      | { kind: "token"; accessToken: string }
      | { kind: "reauth" }
      | { kind: "not_connected" }
      | { kind: "outage" };
    const outcome = await this.database.withAppContext(
      { tenantId, ...(actorId ? { userId: actorId } : {}) },
      async (client): Promise<TokenOutcome> => {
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
            const tokens = await this.client.exchangeAuthorizationCode({
              code: `sandbox-seeded-${venueId}`,
            });
            const tokenId = newId("tok");
            const ciphertext = this.encryptTokens(tokens.accessToken, tokens.refreshToken);
            const accessExpiresAt = new Date(Date.now() + tokens.expiresInSeconds * 1000);
            const refreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
            await client.query(
              `insert into integration_oauth_token
                 (id, tenant_id, venue_id, provider, connection_id, token_ciphertext, key_version,
                  scopes, access_expires_at, refresh_expires_at, refreshed_at)
               values ($1, $2, $3, 'lightspeed', $4, $5, 'v1', $6, $7, $8, now())`,
              [
                tokenId,
                connection.tenant_id,
                venueId,
                connection.id,
                ciphertext,
                tokens.scopes.join(" "),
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
            return { kind: "token", accessToken: tokens.accessToken };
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
            return {
              kind: "token",
              accessToken: this.decryptTokens(token.token_ciphertext).accessToken,
            };
          } catch {
            await this.markReauthRequired(client, connection, actorId, meta, "token_unreadable");
            return { kind: "reauth" };
          }
        }
        let current: { accessToken: string; refreshToken: string };
        try {
          current = this.decryptTokens(token.token_ciphertext);
        } catch {
          await this.markReauthRequired(client, connection, actorId, meta, "token_unreadable");
          return { kind: "reauth" };
        }
        let refreshed: LightspeedOAuthTokens;
        try {
          refreshed = await this.client.refreshAccessToken(current.refreshToken);
        } catch (error) {
          if (error instanceof LightspeedOAuthError) {
            await client.query(
              "update integration_oauth_token set revoked_at = now(), updated_at = now() where id = $1",
              [token.id],
            );
            await this.markReauthRequired(client, connection, actorId, meta, error.code);
            return { kind: "reauth" };
          }
          throw error;
        }
        const ciphertext = this.encryptTokens(refreshed.accessToken, refreshed.refreshToken);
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
          action: "integration.lightspeed.token_refreshed",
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
        return { kind: "token", accessToken: refreshed.accessToken };
      },
    );
    if (outcome.kind === "not_connected") {
      throw new IntegrationNotConnectedError();
    }
    if (outcome.kind === "outage") {
      throw new LightspeedUnavailableError("Lightspeed sandbox outage simulated.");
    }
    if (outcome.kind === "reauth") {
      throw new ReauthRequiredError();
    }
    return outcome.accessToken;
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
      action: "integration.lightspeed.reauth_required",
      entity: "integration_connection",
      entityId: connection.id,
      before: { provider: PROVIDER, status: connection.status },
      after: { provider: PROVIDER, status: "reauth_required", reason },
      ...(meta ? { meta } : {}),
    });
  }

  // -------------------------------------------------------------------------
  // Job handlers
  // -------------------------------------------------------------------------

  private async executeJobHandler(
    tenantId: string,
    venueId: string,
    job: JobRow,
    payload: Record<string, unknown>,
    token: string,
    actorId: string | null,
    meta: RequestMeta | undefined,
  ): Promise<JobHandlerOutcome> {
    switch (job.job_type) {
      case "menu_sync":
        return this.handleMenuSync(tenantId, venueId, job, payload, token, actorId, meta);
      case "tables_sync":
        return this.handleTablesSync(tenantId, venueId, job, payload, token, actorId, meta);
      case "order_inject":
        return this.handleOrderInject(tenantId, venueId, job, payload, token, actorId, meta);
      case "check_sync":
        return this.handleCheckSync(tenantId, venueId, job, payload, token, actorId, meta);
      case "sales_readback":
        return this.handleSalesReadback(tenantId, venueId, job, payload, token, actorId, meta);
      default:
        throw new LightspeedIntegrationError(
          "unsupported_job_type",
          `Unsupported integration job type ${job.job_type}.`,
        );
    }
  }

  private async handleMenuSync(
    tenantId: string,
    venueId: string,
    job: JobRow,
    payload: Record<string, unknown>,
    token: string,
    actorId: string | null,
    meta: RequestMeta | undefined,
  ): Promise<JobHandlerOutcome> {
    const data = await this.database.withAppContext({ tenantId }, async (client) => {
      const menuId =
        typeof payload.menuId === "string" && payload.menuId.length > 0
          ? payload.menuId
          : job.aggregate_id;
      const menuResult = await client.query<MenuRow>(
        `select id, name, version, status, published_at from menu
         where id = $1 and venue_id = $2`,
        [menuId, venueId],
      );
      const menu = menuResult.rows[0];
      if (!menu) {
        throw new LightspeedIntegrationError("menu_not_found", "Menu not found for this venue.");
      }
      if (menu.status !== "published") {
        throw new LightspeedIntegrationError("menu_not_published", "Menu is not published.");
      }
      const categories = await client.query<MenuCategoryRow>(
        `select id, name, name_en, sort_order from category
         where menu_id = $1 order by sort_order asc, created_at asc, id asc`,
        [menu.id],
      );
      const items = await client.query<MenuItemRow>(
        `select mi.id, mi.category_id, mi.name_fr, mi.name_en, mi.description_fr,
                mi.description_en, mi.price_cents, mi.tax_class, mi.metadata, mi.sort_order,
                mi.deleted_at
         from menu_item mi
         join category c on c.id = mi.category_id
         where c.menu_id = $1
         order by mi.sort_order asc, mi.created_at asc, mi.id asc`,
        [menu.id],
      );
      const itemIds = items.rows.map((item) => item.id);
      let groups: ModifierGroupRow[] = [];
      let options: ModifierOptionRow[] = [];
      if (itemIds.length > 0) {
        const groupResult = await client.query<ModifierGroupRow>(
          `select id, menu_item_id, name_fr, name_en, min, max, required
           from modifier_group
           where menu_item_id = any($1::text[])
           order by sort_order asc, created_at asc, id asc`,
          [itemIds],
        );
        groups = groupResult.rows;
        const groupIds = groups.map((group) => group.id);
        if (groupIds.length > 0) {
          const optionResult = await client.query<ModifierOptionRow>(
            `select id, group_id, name_fr, name_en, price_delta_cents
             from modifier_option
             where group_id = any($1::text[])
             order by sort_order asc, created_at asc, id asc`,
            [groupIds],
          );
          options = optionResult.rows;
        }
      }
      const optionsByGroup = new Map<string, ModifierOptionRow[]>();
      for (const option of options) {
        const list = optionsByGroup.get(option.group_id) ?? [];
        list.push(option);
        optionsByGroup.set(option.group_id, list);
      }
      const groupsByItem = new Map<string, ModifierGroupRow[]>();
      for (const group of groups) {
        const list = groupsByItem.get(group.menu_item_id) ?? [];
        list.push(group);
        groupsByItem.set(group.menu_item_id, list);
      }
      const request: LightspeedMenuSyncRequest = {
        venueId,
        menuId: menu.id,
        menuName: menu.name,
        version: menu.version,
        publishedAt: toIso(menu.published_at) ?? new Date().toISOString(),
        categories: categories.rows.map((category) => ({
          id: category.id,
          name: category.name,
          nameEn: category.name_en,
          items: items.rows
            .filter((item) => item.category_id === category.id && item.deleted_at === null)
            .map((item) => {
              const metadata = parseJsonRecord(item.metadata);
              return {
                id: item.id,
                nameFr: item.name_fr,
                nameEn: item.name_en,
                descriptionFr: item.description_fr,
                descriptionEn: item.description_en,
                priceCents: item.price_cents,
                taxClass: item.tax_class,
                metadata,
                archived: metadata.archived === true,
                modifierGroups: (groupsByItem.get(item.id) ?? []).map((group) => ({
                  id: group.id,
                  nameFr: group.name_fr,
                  nameEn: group.name_en,
                  min: group.min,
                  max: group.max,
                  required: group.required,
                  options: (optionsByGroup.get(group.id) ?? []).map((option) => ({
                    id: option.id,
                    nameFr: option.name_fr,
                    nameEn: option.name_en,
                    priceDeltaCents: option.price_delta_cents,
                  })),
                })),
              };
            }),
        })),
      };
      return { menu, request };
    });
    const result = await this.client.syncMenu(token, data.request);
    const summary = {
      menuId: data.menu.id,
      menuName: data.menu.name,
      version: data.menu.version,
      syncedAt: result.syncedAt,
      totalCategories: result.totalCategories,
      mappedCategories: result.mappedCategories,
      totalItems: result.totalItems,
      mappedItems: result.mappedItems,
      totalModifierGroups: result.totalModifierGroups,
      mappedModifierGroups: result.mappedModifierGroups,
      totalModifierOptions: result.totalModifierOptions,
      mappedModifierOptions: result.mappedModifierOptions,
      unmatchedItems: result.unmatchedItems,
    };
    return {
      result: summary,
      externalRef: `menu:${data.menu.id}:v${data.menu.version}`,
      apply: async (client) => {
        for (const mapping of result.mappings.categories) {
          await this.upsertEntityMap(client, tenantId, venueId, {
            entityType: "category",
            localId: mapping.localId,
            externalId: mapping.externalId,
            metadata: mapping.metadata,
          });
        }
        for (const mapping of result.mappings.items) {
          await this.upsertEntityMap(client, tenantId, venueId, {
            entityType: "menu_item",
            localId: mapping.localId,
            externalId: mapping.externalId,
            metadata: mapping.metadata,
          });
        }
        for (const mapping of result.mappings.modifierGroups) {
          await this.upsertEntityMap(client, tenantId, venueId, {
            entityType: "modifier_group",
            localId: mapping.localId,
            externalId: mapping.externalId,
            metadata: mapping.metadata,
          });
        }
        for (const mapping of result.mappings.modifierOptions) {
          await this.upsertEntityMap(client, tenantId, venueId, {
            entityType: "modifier_option",
            localId: mapping.localId,
            externalId: mapping.externalId,
            metadata: mapping.metadata,
          });
        }
        await appendAudit(client, {
          tenantId,
          venueId,
          actorId,
          action: "integration.lightspeed.menu_synced",
          entity: "menu",
          entityId: data.menu.id,
          after: {
            provider: PROVIDER,
            menuId: data.menu.id,
            version: data.menu.version,
            categories: result.mappedCategories,
            items: result.mappedItems,
            totalItems: result.totalItems,
            modifiers: result.mappedModifierOptions,
            unmatchedCount: result.unmatchedItems.length,
            unmatchedItemIds: result.unmatchedItems.map((item) => item.itemId),
          },
          ...(meta ? { meta } : {}),
        });
      },
    };
  }

  private async handleTablesSync(
    tenantId: string,
    venueId: string,
    job: JobRow,
    payload: Record<string, unknown>,
    token: string,
    actorId: string | null,
    meta: RequestMeta | undefined,
  ): Promise<JobHandlerOutcome> {
    void job;
    void payload;
    const tables = await this.database.withAppContext({ tenantId }, async (client) => {
      const result = await client.query<{
        id: string;
        label: string;
        seats: number;
        floor_name: string | null;
        section_name: string | null;
      }>(
        `select t.id, t.label, t.seats, f.name as floor_name, s.name as section_name
         from "table" t
         left join floor f on f.id = t.floor_id
         left join section s on s.id = t.section_id
         where t.venue_id = $1
         order by f.name nulls last, t.label asc, t.id asc`,
        [venueId],
      );
      return result.rows.map((row) => ({
        id: row.id,
        label: row.label,
        seats: row.seats,
        floorName: row.floor_name,
        sectionName: row.section_name,
      }));
    });
    const result = await this.client.syncTables(token, { venueId, tables });
    return {
      result: {
        syncedAt: result.syncedAt,
        totalTables: result.totalTables,
        mappedTables: result.mappedTables,
        unmatchedTables: result.unmatchedTables,
      },
      externalRef: `tables:${result.mappedTables}`,
      apply: async (client) => {
        for (const mapping of result.mappings) {
          await this.upsertEntityMap(client, tenantId, venueId, {
            entityType: "table",
            localId: mapping.localId,
            externalId: mapping.externalId,
            metadata: mapping.metadata,
          });
        }
        await appendAudit(client, {
          tenantId,
          venueId,
          actorId,
          action: "integration.lightspeed.tables_synced",
          entity: "venue",
          entityId: venueId,
          after: {
            provider: PROVIDER,
            totalTables: result.totalTables,
            mappedTables: result.mappedTables,
          },
          ...(meta ? { meta } : {}),
        });
      },
    };
  }

  private async handleOrderInject(
    tenantId: string,
    venueId: string,
    job: JobRow,
    payload: Record<string, unknown>,
    token: string,
    actorId: string | null,
    meta: RequestMeta | undefined,
  ): Promise<JobHandlerOutcome> {
    const sendId =
      typeof payload.sendId === "string" && payload.sendId.length > 0 ? payload.sendId : null;
    const data = await this.database.withAppContext({ tenantId }, async (client) => {
      const orderResult = await client.query<OrderInjectRow>(
        `select o.id as order_id, o.venue_id, c.id as check_id, c.status as check_status,
                c.subtotal_cents, c.discount_cents, c.tax_cents, c.service_charge_cents,
                c.tip_cents, c.total_cents, ts.table_id, t.label as table_label
         from "order" o
         join table_session ts on ts.id = o.table_session_id
         join "table" t on t.id = ts.table_id
         join "check" c on c.order_id = o.id
         where o.id = $1 and o.venue_id = $2
         limit 1`,
        [job.aggregate_id, venueId],
      );
      const order = orderResult.rows[0];
      if (!order) {
        throw new LightspeedIntegrationError("order_not_found", "Order not found for injection.");
      }
      const itemsResult = await client.query<OrderItemRow>(
        `select oi.id, oi.menu_item_id, oi.qty, oi.notes, oi.seat, oi.course, oi.price_cents,
                mi.name_fr, mi.name_en,
                coalesce((
                  select array_agg(mo.name_fr order by oim.id)
                  from order_item_modifier oim
                  join modifier_option mo on mo.id = oim.modifier_option_id
                  where oim.order_item_id = oi.id
                ), '{}'::text[]) as modifier_names
         from order_item oi
         join menu_item mi on mi.id = oi.menu_item_id
         where oi.order_id = $1 and oi.status <> 'voided'
         order by oi.created_at asc, oi.id asc`,
        [order.order_id],
      );
      const itemIds = Array.from(new Set(itemsResult.rows.map((row) => row.menu_item_id)));
      const itemMappings = new Map<string, string>();
      if (itemIds.length > 0) {
        const mappingResult = await client.query<{ local_id: string; external_id: string }>(
          `select local_id, external_id from integration_entity_map
           where venue_id = $1 and provider = 'lightspeed' and entity_type = 'menu_item'
             and local_id = any($2::text[])`,
          [venueId, itemIds],
        );
        for (const row of mappingResult.rows) {
          itemMappings.set(row.local_id, row.external_id);
        }
      }
      const checkMapping = await client.query<{ external_id: string }>(
        `select external_id from integration_entity_map
         where venue_id = $1 and provider = 'lightspeed' and entity_type = 'check' and local_id = $2
         limit 1`,
        [venueId, order.check_id],
      );
      const tableMapping = await client.query<{ external_id: string }>(
        `select external_id from integration_entity_map
         where venue_id = $1 and provider = 'lightspeed' and entity_type = 'table' and local_id = $2
         limit 1`,
        [venueId, order.table_id],
      );
      const request: LightspeedOrderInjectionRequest = {
        venueId,
        orderId: order.order_id,
        checkId: order.check_id,
        sendId: sendId ?? job.idempotency_key,
        idempotencyKey: job.idempotency_key,
        tableExternalId: tableMapping.rows[0]?.external_id ?? null,
        tableLabel: order.table_label,
        checkExternalId: checkMapping.rows[0]?.external_id ?? null,
        items: itemsResult.rows.map((item) => ({
          orderItemId: item.id,
          menuItemId: item.menu_item_id,
          externalItemId: itemMappings.get(item.menu_item_id) ?? null,
          nameFr: item.name_fr,
          nameEn: item.name_en,
          qty: item.qty,
          unitPriceCents: item.price_cents,
          notes: item.notes,
          seat: item.seat,
          course: item.course,
          modifiers: Array.isArray(item.modifier_names) ? item.modifier_names : [],
        })),
        totals: {
          subtotalCents: order.subtotal_cents,
          discountCents: order.discount_cents,
          taxCents: order.tax_cents,
          serviceChargeCents: order.service_charge_cents,
          totalCents: order.total_cents,
        },
      };
      return { order, request, sendId: request.sendId };
    });
    const result: LightspeedOrderInjectionResult = await this.client.injectOrder(
      token,
      data.request,
    );
    const summary = {
      orderId: data.order.order_id,
      checkId: data.order.check_id,
      sendId: data.sendId,
      externalId: result.externalId,
      action: result.action,
      status: result.status,
      idempotent: result.idempotent,
      totalCents: result.totalCents,
      updatedAt: result.updatedAt,
    };
    return {
      result: summary,
      externalRef: result.externalId,
      apply: async (client) => {
        await this.upsertEntityMap(client, tenantId, venueId, {
          entityType: "check",
          localId: data.order.check_id,
          externalId: result.externalId,
          metadata: {
            orderId: data.order.order_id,
            lastAction: result.action,
            totalCents: result.totalCents,
          },
        });
        await this.upsertEntityMap(client, tenantId, venueId, {
          entityType: "order",
          localId: data.order.order_id,
          externalId: result.externalId,
          metadata: { checkId: data.order.check_id, lastAction: result.action },
        });
        await client.query(
          `insert into external_order
             (id, tenant_id, venue_id, provider, external_id, payload, status)
           values ($1, $2, $3, 'lightspeed', $4, $5::jsonb, 'injected')
           on conflict (venue_id, provider, external_id)
           do update set payload = excluded.payload, status = excluded.status`,
          [
            newId("ext"),
            tenantId,
            venueId,
            result.externalId,
            JSON.stringify({
              kind: "injected_check",
              orderId: data.order.order_id,
              checkId: data.order.check_id,
              sendId: data.sendId,
              externalId: result.externalId,
              action: result.action,
              totalCents: result.totalCents,
            }),
          ],
        );
        await appendAudit(client, {
          tenantId,
          venueId,
          actorId,
          action: "integration.lightspeed.order_injected",
          entity: "order",
          entityId: data.order.order_id,
          after: summary,
          ...(meta ? { meta } : {}),
        });
      },
    };
  }

  private async handleCheckSync(
    tenantId: string,
    venueId: string,
    job: JobRow,
    payload: Record<string, unknown>,
    token: string,
    actorId: string | null,
    meta: RequestMeta | undefined,
  ): Promise<JobHandlerOutcome> {
    const checkId =
      typeof payload.checkId === "string" && payload.checkId.length > 0
        ? payload.checkId
        : job.aggregate_id;
    const data = await this.database.withAppContext({ tenantId }, async (client) => {
      const checkResult = await client.query<CheckSyncRow>(
        `select c.id as check_id, c.order_id, c.status, c.closed_at, c.subtotal_cents,
                c.discount_cents, c.tax_cents, c.service_charge_cents, c.tip_cents,
                c.total_cents, v.timezone, ts.table_id, t.label as table_label
         from "check" c
         join "order" o on o.id = c.order_id
         join table_session ts on ts.id = o.table_session_id
         join "table" t on t.id = ts.table_id
         join venue v on v.id = o.venue_id
         where c.id = $1 and o.venue_id = $2
         limit 1`,
        [checkId, venueId],
      );
      const check = checkResult.rows[0];
      if (!check) {
        throw new LightspeedIntegrationError("check_not_found", "Check not found for sync.");
      }
      const payments = await client.query<PaymentRow>(
        `select id, provider, provider_ref, amount_cents, tip_cents, status
         from payment where check_id = $1 order by created_at asc, id asc`,
        [check.check_id],
      );
      const mappingResult = await client.query<{ external_id: string }>(
        `select external_id from integration_entity_map
         where venue_id = $1 and provider = 'lightspeed' and entity_type = 'check' and local_id = $2
         limit 1`,
        [venueId, check.check_id],
      );
      return {
        check,
        payments: payments.rows,
        externalId: mappingResult.rows[0]?.external_id ?? null,
      };
    });
    const activePayments = data.payments.filter(
      (payment) => !["declined", "failed", "voided"].includes(payment.status),
    );
    const tipsCents = activePayments.reduce((sum, payment) => sum + payment.tip_cents, 0);
    const closed = data.check.status === "closed";
    const closedAt = closed ? (data.check.closed_at ?? new Date()) : null;
    const businessDate = closedAt ? serviceDateForInstant(closedAt, data.check.timezone) : null;
    const totals = {
      subtotalCents: data.check.subtotal_cents,
      discountCents: data.check.discount_cents,
      taxCents: data.check.tax_cents,
      serviceChargeCents: data.check.service_charge_cents,
      tipsCents,
      totalCents:
        data.check.subtotal_cents -
        data.check.discount_cents +
        data.check.tax_cents +
        data.check.service_charge_cents +
        tipsCents,
    };
    const result = await this.client.syncCheck(token, {
      venueId,
      checkId: data.check.check_id,
      orderId: data.check.order_id,
      checkExternalId: data.externalId,
      status: closed ? "closed" : "open",
      closedAt: toIso(closedAt),
      businessDate,
      totals,
      payments: activePayments.map((payment) => ({
        id: payment.id,
        provider: payment.provider,
        providerRef: payment.provider_ref,
        amountCents: payment.amount_cents,
        tipCents: payment.tip_cents,
        status: payment.status,
      })),
    });
    const summary = {
      checkId: data.check.check_id,
      orderId: data.check.order_id,
      externalId: result.externalId,
      action: result.action,
      status: result.status,
      totalCents: result.totalCents,
      businessDate,
      paymentCount: activePayments.length,
      updatedAt: result.updatedAt,
    };
    return {
      result: summary,
      externalRef: result.externalId,
      apply: async (client) => {
        await this.upsertEntityMap(client, tenantId, venueId, {
          entityType: "check",
          localId: data.check.check_id,
          externalId: result.externalId,
          metadata: {
            orderId: data.check.order_id,
            status: result.status,
            closedAt: toIso(closedAt),
            businessDate,
            totalCents: result.totalCents,
          },
        });
        await appendAudit(client, {
          tenantId,
          venueId,
          actorId,
          action: "integration.lightspeed.check_synced",
          entity: "check",
          entityId: data.check.check_id,
          after: summary,
          ...(meta ? { meta } : {}),
        });
      },
    };
  }

  private async handleSalesReadback(
    tenantId: string,
    venueId: string,
    job: JobRow,
    payload: Record<string, unknown>,
    token: string,
    actorId: string | null,
    meta: RequestMeta | undefined,
  ): Promise<JobHandlerOutcome> {
    void job;
    const businessDate = typeof payload.businessDate === "string" ? payload.businessDate : "";
    const local = await this.database.withAppContext({ tenantId }, async (client) => {
      const venue = await this.loadVenue(client, venueId);
      const bounds = serviceDayBounds(businessDate, venue.timezone);
      if (!bounds) {
        throw new LightspeedIntegrationError(
          "invalid_business_date",
          "Business date must be a valid YYYY-MM-DD date.",
        );
      }
      const result = await client.query<{
        subtotal_cents: number;
        discount_cents: number;
        tax_cents: number;
        service_charge_cents: number;
        payment_tips_cents: number;
      }>(
        `select c.subtotal_cents, c.discount_cents, c.tax_cents, c.service_charge_cents,
                coalesce(sum(p.tip_cents) filter (
                  where p.id is not null and p.status not in ('declined', 'failed', 'voided')
                ), 0)::int as payment_tips_cents
         from table_session s
         join "order" o on o.table_session_id = s.id
         join "check" c on c.order_id = o.id
         left join payment p on p.check_id = c.id
         where s.venue_id = $1 and s.status = 'closed' and c.status = 'closed'
           and s.opened_at >= $2 and s.opened_at < $3
         group by c.id, c.subtotal_cents, c.discount_cents, c.tax_cents, c.service_charge_cents`,
        [venueId, bounds.start, bounds.end],
      );
      let netCents = 0;
      let taxCents = 0;
      let tipsCents = 0;
      let totalCents = 0;
      for (const row of result.rows) {
        const net = row.subtotal_cents - row.discount_cents;
        netCents += net;
        taxCents += row.tax_cents;
        tipsCents += row.payment_tips_cents;
        totalCents += net + row.tax_cents + row.service_charge_cents + row.payment_tips_cents;
      }
      return {
        netCents,
        taxCents,
        tipsCents,
        totalCents,
        checkCount: result.rows.length,
        timezone: venue.timezone,
      };
    });
    const remote: LightspeedSalesReport = await this.client.getSalesReport(token, {
      venueId,
      businessDate,
    });
    const comparison = reconcileSalesTotals(
      {
        netCents: local.netCents,
        taxCents: local.taxCents,
        tipsCents: local.tipsCents,
        totalCents: local.totalCents,
      },
      {
        netCents: remote.netCents,
        taxCents: remote.taxCents,
        tipsCents: remote.tipsCents,
        totalCents: remote.totalCents,
      },
    );
    const summary = {
      businessDate,
      status: comparison.status,
      localNetCents: comparison.local.netCents,
      remoteNetCents: comparison.remote.netCents,
      localTaxCents: comparison.local.taxCents,
      remoteTaxCents: comparison.remote.taxCents,
      localTipsCents: comparison.local.tipsCents,
      remoteTipsCents: comparison.remote.tipsCents,
      localTotalCents: comparison.local.totalCents,
      remoteTotalCents: comparison.remote.totalCents,
      varianceBps: comparison.varianceBps,
      toleranceBps: comparison.toleranceBps,
      discrepancies: comparison.discrepancies,
      checkCount: local.checkCount,
      readbackAt: remote.readbackAt,
    };
    return {
      result: summary,
      externalRef: businessDate,
      apply: async (client) => {
        const reconciled = await client.query<{ id: string }>(
          `insert into integration_sales_reconciliation
             (id, tenant_id, venue_id, provider, business_date, status,
              local_net_cents, remote_net_cents, local_tax_cents, remote_tax_cents,
              local_tips_cents, remote_tips_cents, local_total_cents, remote_total_cents,
              variance_bps, tolerance_bps, discrepancies, readback_at)
           values ($1, $2, $3, 'lightspeed', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
                   $14, $15, $16::jsonb, now())
           on conflict (venue_id, provider, business_date)
           do update set status = excluded.status,
                         local_net_cents = excluded.local_net_cents,
                         remote_net_cents = excluded.remote_net_cents,
                         local_tax_cents = excluded.local_tax_cents,
                         remote_tax_cents = excluded.remote_tax_cents,
                         local_tips_cents = excluded.local_tips_cents,
                         remote_tips_cents = excluded.remote_tips_cents,
                         local_total_cents = excluded.local_total_cents,
                         remote_total_cents = excluded.remote_total_cents,
                         variance_bps = excluded.variance_bps,
                         tolerance_bps = excluded.tolerance_bps,
                         discrepancies = excluded.discrepancies,
                         readback_at = now(),
                         updated_at = now()
           returning id`,
          [
            newId("rec"),
            tenantId,
            venueId,
            businessDate,
            comparison.status,
            comparison.local.netCents,
            comparison.remote.netCents,
            comparison.local.taxCents,
            comparison.remote.taxCents,
            comparison.local.tipsCents,
            comparison.remote.tipsCents,
            comparison.local.totalCents,
            comparison.remote.totalCents,
            comparison.varianceBps,
            comparison.toleranceBps,
            JSON.stringify(comparison.discrepancies),
          ],
        );
        await appendAudit(client, {
          tenantId,
          venueId,
          actorId,
          action: "integration.lightspeed.sales_reconciled",
          entity: "integration_sales_reconciliation",
          entityId: reconciled.rows[0]?.id ?? null,
          after: {
            provider: PROVIDER,
            businessDate,
            status: comparison.status,
            varianceBps: comparison.varianceBps,
            toleranceBps: comparison.toleranceBps,
            localTotalCents: comparison.local.totalCents,
            remoteTotalCents: comparison.remote.totalCents,
            discrepancyFields: comparison.discrepancies.map((item) => item.field),
            checkCount: local.checkCount,
          },
          ...(meta ? { meta } : {}),
        });
      },
    };
  }

  // -------------------------------------------------------------------------
  // Persistence helpers and status view
  // -------------------------------------------------------------------------

  private async upsertEntityMap(
    client: PoolClient,
    tenantId: string,
    venueId: string,
    input: EntityMappingInput,
  ): Promise<void> {
    await client.query(
      `insert into integration_entity_map
         (id, tenant_id, venue_id, provider, entity_type, local_id, external_id, metadata)
       values ($1, $2, $3, 'lightspeed', $4, $5, $6, $7::jsonb)
       on conflict (venue_id, provider, entity_type, local_id)
       do update set external_id = excluded.external_id, metadata = excluded.metadata,
                     updated_at = now()`,
      [
        newId("iem"),
        tenantId,
        venueId,
        input.entityType,
        input.localId,
        input.externalId,
        JSON.stringify(input.metadata),
      ],
    );
  }

  private async loadStatus(tenantId: string, venueId: string): Promise<LightspeedStatusDto> {
    return this.database.withAppContext({ tenantId }, (client) =>
      this.buildStatus(client, tenantId, venueId),
    );
  }

  private async buildStatus(
    client: PoolClient,
    tenantId: string,
    venueId: string,
  ): Promise<LightspeedStatusDto> {
    void tenantId;
    const connection = await this.loadConnectionRow(client, venueId);
    const token = connection ? await this.loadTokenRow(client, connection.id) : null;
    const jobsResult = await client.query<JobRow>(
      `select id, tenant_id, venue_id, provider, job_type, aggregate_type, aggregate_id,
              idempotency_key, payload, status, attempts, max_attempts, next_attempt_at,
              last_error, result, external_ref, completed_at, created_at, updated_at
       from integration_job
       where venue_id = $1 and provider = 'lightspeed'
       order by created_at desc, id desc
       limit 25`,
      [venueId],
    );
    const jobRows = jobsResult.rows;
    const countsResult = await client.query<{ status: string; count: number }>(
      `select status, count(*)::int as count from integration_job
       where venue_id = $1 and provider = 'lightspeed' group by status`,
      [venueId],
    );
    const counts = { pending: 0, processing: 0, succeeded: 0, failed: 0, dlq: 0 };
    for (const row of countsResult.rows) {
      if (row.status in counts) {
        counts[row.status as keyof typeof counts] = row.count;
      }
    }
    const mappingResult = await client.query<{ entity_type: string; count: number }>(
      `select entity_type, count(*)::int as count from integration_entity_map
       where venue_id = $1 and provider = 'lightspeed' group by entity_type`,
      [venueId],
    );
    const mappings: Record<string, number> = {
      category: 0,
      menu_item: 0,
      modifier_group: 0,
      modifier_option: 0,
      table: 0,
      order: 0,
      check: 0,
    };
    for (const row of mappingResult.rows) {
      mappings[row.entity_type] = row.count;
    }
    const totalTablesResult = await client.query<{ count: number }>(
      `select count(*)::int as count from "table" where venue_id = $1`,
      [venueId],
    );
    const lastMenuJob = jobRows.find(
      (job) => job.job_type === "menu_sync" && job.status === "succeeded",
    );
    let lastMenuSync: LightspeedLastMenuSyncDto | null = null;
    if (lastMenuJob) {
      const result = parseJsonRecord(lastMenuJob.result);
      const unmatchedRaw = Array.isArray(result.unmatchedItems) ? result.unmatchedItems : [];
      const unmatchedItems = unmatchedRaw.filter(isRecord).map(
        (item): LightspeedUnmatchedItemDto => ({
          itemId: typeof item.itemId === "string" ? item.itemId : "",
          nameFr: typeof item.nameFr === "string" ? item.nameFr : "",
          nameEn: typeof item.nameEn === "string" ? item.nameEn : "",
          categoryId: typeof item.categoryId === "string" ? item.categoryId : "",
          categoryName: typeof item.categoryName === "string" ? item.categoryName : "",
          reason: typeof item.reason === "string" ? item.reason : "no_lightspeed_match",
        }),
      );
      lastMenuSync = {
        jobId: lastMenuJob.id,
        status: lastMenuJob.status,
        syncedAt:
          typeof result.syncedAt === "string" ? result.syncedAt : toIso(lastMenuJob.completed_at),
        menuId: typeof result.menuId === "string" ? result.menuId : null,
        version: typeof result.version === "number" ? result.version : null,
        totalCategories: typeof result.totalCategories === "number" ? result.totalCategories : 0,
        mappedCategories: typeof result.mappedCategories === "number" ? result.mappedCategories : 0,
        totalItems: typeof result.totalItems === "number" ? result.totalItems : 0,
        mappedItems: typeof result.mappedItems === "number" ? result.mappedItems : 0,
        totalModifierGroups:
          typeof result.totalModifierGroups === "number" ? result.totalModifierGroups : 0,
        mappedModifierGroups:
          typeof result.mappedModifierGroups === "number" ? result.mappedModifierGroups : 0,
        totalModifierOptions:
          typeof result.totalModifierOptions === "number" ? result.totalModifierOptions : 0,
        mappedModifierOptions:
          typeof result.mappedModifierOptions === "number" ? result.mappedModifierOptions : 0,
        unmatchedItems,
      };
    }
    const reconciliationResult = await client.query<ReconciliationRow>(
      `select id, business_date, status, local_net_cents, remote_net_cents, local_tax_cents,
              remote_tax_cents, local_tips_cents, remote_tips_cents, local_total_cents,
              remote_total_cents, variance_bps, tolerance_bps, discrepancies, readback_at
       from integration_sales_reconciliation
       where venue_id = $1 and provider = 'lightspeed'
       order by readback_at desc, business_date desc
       limit 1`,
      [venueId],
    );
    const reconciliationRow = reconciliationResult.rows[0];
    const salesReconciliation: LightspeedReconciliationDto | null = reconciliationRow
      ? {
          id: reconciliationRow.id,
          businessDate: reconciliationRow.business_date,
          status: reconciliationRow.status === "matched" ? "matched" : "discrepancy",
          localNetCents: reconciliationRow.local_net_cents,
          remoteNetCents: reconciliationRow.remote_net_cents,
          localTaxCents: reconciliationRow.local_tax_cents,
          remoteTaxCents: reconciliationRow.remote_tax_cents,
          localTipsCents: reconciliationRow.local_tips_cents,
          remoteTipsCents: reconciliationRow.remote_tips_cents,
          localTotalCents: reconciliationRow.local_total_cents,
          remoteTotalCents: reconciliationRow.remote_total_cents,
          varianceBps: reconciliationRow.variance_bps,
          toleranceBps: reconciliationRow.tolerance_bps,
          discrepancies: Array.isArray(reconciliationRow.discrepancies)
            ? reconciliationRow.discrepancies
            : [],
          readbackAt: toIso(reconciliationRow.readback_at) ?? new Date().toISOString(),
        }
      : null;
    const jobs: LightspeedJobDto[] = jobRows.map((job) => ({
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
    const state: LightspeedStatusDto["state"] =
      connectionStatus === "reauth_required"
        ? "reauth_required"
        : connectionStatus !== "connected"
          ? "disconnected"
          : counts.failed > 0 || counts.dlq > 0
            ? "warning"
            : "connected";
    const lastError =
      errors[0]?.lastError ?? (state === "reauth_required" ? "reauth_required" : null);
    return {
      venueId,
      provider: "lightspeed",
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
      lastSyncAt: connection ? toIso(connection.last_sync_at) : null,
      lastError,
      counts,
      jobs,
      errors,
      mappings,
      tableMapping: {
        mappedTables: mappings.table ?? 0,
        totalTables: totalTablesResult.rows[0]?.count ?? 0,
      },
      lastMenuSync,
      salesReconciliation,
      retryPolicy: {
        maxAttempts: INTEGRATION_RETRY_POLICY.maxAttempts,
        baseMs: INTEGRATION_RETRY_POLICY.baseMs,
        maxMs: INTEGRATION_RETRY_POLICY.maxMs,
      },
    };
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
       where venue_id = $1 and provider = 'lightspeed'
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
       where connection_id = $1
       limit 1`,
      [connectionId],
    );
    return result.rows[0] ?? null;
  }

  private async assertManage(actor: Actor, venueId: string, meta: RequestMeta): Promise<void> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "manage_integrations", {}, meta, { venueId });
  }
}
