import { randomUUID } from "node:crypto";
import { mkdirSync, statfsSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { IdempotencyConflictError, sha256Payload } from "@vif/db";
import {
  CLIENT_SYNC_EVENT_TYPES,
  DEFAULT_RETRY_BASE_MS,
  DEFAULT_RETRY_MAX_MS,
  SERVER_AUTHORITATIVE_DOMAINS,
  syncOfflinePolicy,
} from "@vif/domain";
import { LegalBillNotSupportedError, PRINT_DOCUMENT_KINDS } from "@vif/domain/printing";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import type { DestinationStream, Logger } from "pino";
import type { z } from "zod";
import {
  HUB_PROTOCOL_VERSION,
  HUB_SERVICE_NAME,
  HUB_VERSION,
  type HubConfig,
  resolveHubConfig,
} from "./config.js";
import {
  type HubConflictRecord,
  HubStore,
  PrintIdempotencyConflictError,
  type PrintJobRecord,
} from "./db.js";
import { type DiscoveryAdvertiser, HubDiscovery, type HubDiscoveryDocument } from "./discovery.js";
import { createHubLogger, type HubLoggerHandle } from "./logger.js";
import {
  type PrinterHealthSnapshot,
  type PrinterTransport,
  PrintSpooler,
} from "./print-spooler.js";
import { HubPrintingService, type PrintDocumentOutcome } from "./printing.js";
import { EventConflictError, HubRealtime } from "./realtime.js";
import {
  type HubSyncEntryInput,
  hubEventPublishSchema,
  hubKitchenTicketSchema,
  hubNonFiscalReceiptSchema,
  hubPrintJobQuerySchema,
  hubPrintJobSchema,
  hubResolveConflictSchema,
  hubSyncConflictQuerySchema,
  hubSyncOutboxQuerySchema,
  hubSyncPushSchema,
  hubSyncRetrySchema,
} from "./schemas.js";
import { HubSyncAgent, type HubSyncStatus, type SyncFlushSummary } from "./sync-agent.js";

/**
 * Venue Hub Fastify application (STEP-020).
 *
 * Local authority for LAN clients during a WAN outage: durable SQLite outbox
 * and conflict log, LAN WebSocket relay with replay, mDNS + HTTP discovery,
 * print spooler, sync agent to the cloud API, and `/health`.
 */

export interface CreateHubOptions {
  config?: HubConfig;
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  loggerDestination?: DestinationStream;
  discoveryAdvertiser?: DiscoveryAdvertiser;
  printerTransport?: PrinterTransport;
  printerTransports?: ReadonlyArray<PrinterTransport> | Readonly<Record<string, PrinterTransport>>;
}

export interface Hub {
  app: FastifyInstance;
  config: HubConfig;
  store: HubStore;
  realtime: HubRealtime;
  syncAgent: HubSyncAgent;
  spooler: PrintSpooler;
  printing: HubPrintingService;
  discovery: HubDiscovery;
  logger: Logger;
  startWorkers: () => Promise<void>;
  stopWorkers: () => Promise<void>;
  sendHeartbeat: () => Promise<boolean>;
  close: () => Promise<void>;
}

interface FieldError {
  field: string;
  code: string;
  message: string;
}

export class HubHttpError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly fieldErrors: FieldError[] | null;

  constructor(statusCode: number, code: string, message: string, fieldErrors?: FieldError[]) {
    super(message);
    this.name = "HubHttpError";
    this.statusCode = statusCode;
    this.code = code;
    this.fieldErrors = fieldErrors ?? null;
  }
}

function titleForStatus(status: number): string {
  if (status === 400) return "Bad Request";
  if (status === 401) return "Unauthorized";
  if (status === 403) return "Forbidden";
  if (status === 404) return "Not Found";
  if (status === 409) return "Conflict";
  if (status === 422) return "Unprocessable Entity";
  if (status === 503) return "Service Unavailable";
  return status >= 500 ? "Internal Server Error" : "Error";
}

function problemBody(error: HubHttpError): Record<string, unknown> {
  return {
    type: "about:blank",
    title: titleForStatus(error.statusCode),
    status: error.statusCode,
    code: error.code,
    detail: error.message,
    ...(error.fieldErrors ? { errors: error.fieldErrors } : {}),
  };
}

function parseWith<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new HubHttpError(
      422,
      "validation_error",
      "Request validation failed.",
      parsed.error.issues.map((issue) => ({
        field: issue.path.length > 0 ? issue.path.map(String).join(".") : "body",
        code: issue.code,
        message: issue.message,
      })),
    );
  }
  return parsed.data;
}

export interface SyncPushItemResult {
  idempotencyKey: string;
  status: "applied" | "duplicate" | "conflict" | "rejected" | "blocked" | "failed" | "dlq";
  code: string | null;
  detail: string | null;
  domain: string | null;
  conflictId: string | null;
  duplicate: boolean;
  attempts: number | null;
  nextAttemptAt: string | null;
  retryable: boolean;
  result: Record<string, unknown> | null;
  errors: FieldError[] | null;
}

function pushResult(
  idempotencyKey: string,
  patch: Partial<Omit<SyncPushItemResult, "idempotencyKey">>,
): SyncPushItemResult {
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
    ...patch,
  };
}

export interface HubSyncStatusDto {
  venueId: string;
  serverTime: string;
  state: HubSyncStatus["state"];
  lastSyncAt: string | null;
  pendingCount: number;
  failedCount: number;
  dlqCount: number;
  openConflicts: number;
  counts: Record<string, number>;
  capabilities: {
    offlineQueue: ReadonlyArray<string>;
    serverAuthoritative: ReadonlyArray<string>;
    blockedOffline: ReadonlyArray<string>;
  };
  retryPolicy: { maxAttempts: number; baseMs: number; maxMs: number };
  configured: boolean;
  wanOnline: boolean;
  probed: boolean;
  syncing: boolean;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  nextAttemptAt: string | null;
  lagMs: number;
  oldestPendingAt: string | null;
  authority: "local";
}

function buildSyncStatus(config: HubConfig, syncAgent: HubSyncAgent, now: Date): HubSyncStatusDto {
  const status = syncAgent.status(now);
  return {
    venueId: config.venueId,
    serverTime: now.toISOString(),
    state: status.state,
    lastSyncAt: status.lastSyncAt,
    pendingCount: status.pendingCount,
    failedCount: status.failedCount,
    dlqCount: status.dlqCount,
    openConflicts: status.openConflicts,
    counts: status.counts,
    capabilities: {
      offlineQueue: CLIENT_SYNC_EVENT_TYPES,
      serverAuthoritative: SERVER_AUTHORITATIVE_DOMAINS,
      blockedOffline: SERVER_AUTHORITATIVE_DOMAINS,
    },
    retryPolicy: {
      maxAttempts: config.syncMaxAttempts,
      baseMs: DEFAULT_RETRY_BASE_MS,
      maxMs: DEFAULT_RETRY_MAX_MS,
    },
    configured: status.configured,
    wanOnline: status.wanOnline,
    probed: status.probed,
    syncing: status.syncing,
    lastAttemptAt: status.lastAttemptAt,
    lastSuccessAt: status.lastSuccessAt,
    lastError: status.lastError,
    nextAttemptAt: status.nextAttemptAt,
    lagMs: status.lagMs,
    oldestPendingAt: status.oldestPendingAt,
    authority: "local",
  };
}

function mapConflict(conflict: HubConflictRecord): Record<string, unknown> {
  return {
    id: conflict.id,
    entity: conflict.entity,
    entityId: conflict.entityId,
    localValue: conflict.localValue,
    remoteValue: conflict.remoteValue,
    resolution: conflict.resolution,
    resolutionNote: conflict.resolutionNote,
    createdAt: conflict.createdAt,
    resolvedAt: conflict.resolvedAt,
    open: conflict.resolution === null,
  };
}

function mapPrintJob(config: HubConfig, job: PrintJobRecord): Record<string, unknown> {
  return {
    id: job.id,
    venueId: config.venueId,
    idempotencyKey: job.idempotencyKey,
    printerId: job.printerId,
    station: job.station,
    title: job.title,
    lines: job.lines,
    metadata: job.metadata,
    payloadHash: job.payloadHash,
    documentKind: job.documentKind,
    printerVendor: job.printerVendor,
    contentBase64: job.contentBase64,
    status: job.status,
    attempts: job.attempts,
    maxAttempts: job.maxAttempts,
    lastError: job.lastError,
    nextAttemptAt: job.nextAttemptAt,
    outputPath: job.outputPath,
    response: job.response,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    printedAt: job.printedAt,
    deadLetteredAt: job.deadLetteredAt,
  };
}

interface DiskCheck {
  status: "ok" | "low" | "error";
  freeBytes: number | null;
  totalBytes: number | null;
  usedPercent: number | null;
  minFreeBytes: number;
  error?: string;
}

function checkDisk(config: HubConfig): DiskCheck {
  try {
    mkdirSync(config.dataDir, { recursive: true });
    const stats = statfsSync(config.dataDir);
    const blockSize = Number(stats.bsize);
    const freeBytes = blockSize * Number(stats.bavail);
    const totalBytes = blockSize * Number(stats.blocks);
    const usedPercent =
      totalBytes > 0 ? Number((((totalBytes - freeBytes) / totalBytes) * 100).toFixed(1)) : 0;
    return {
      status: freeBytes < config.healthMinFreeBytes ? "low" : "ok",
      freeBytes,
      totalBytes,
      usedPercent,
      minFreeBytes: config.healthMinFreeBytes,
    };
  } catch (error) {
    return {
      status: "error",
      freeBytes: null,
      totalBytes: null,
      usedPercent: null,
      minFreeBytes: config.healthMinFreeBytes,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function syncCheckStatus(
  config: HubConfig,
  status: HubSyncStatus,
): "ok" | "offline" | "degraded" | "starting" | "unconfigured" {
  if (!status.configured) {
    return "unconfigured";
  }
  if (!status.probed) {
    return "starting";
  }
  if (!status.wanOnline) {
    return "offline";
  }
  if (
    status.lastError !== null ||
    status.dlqCount > 0 ||
    (status.pendingCount > 0 && status.lagMs > config.syncLagWarnMs)
  ) {
    return "degraded";
  }
  return "ok";
}

export interface HubHealthReport {
  status: "ok" | "degraded";
  service: typeof HUB_SERVICE_NAME;
  version: typeof HUB_VERSION;
  release: string;
  environment: string;
  timestamp: string;
  serverTime: string;
  uptimeSeconds: number;
  venueId: string;
  venueName: string;
  instanceId: string;
  instanceName: string;
  port: number;
  syncLagMs: number;
  checks: {
    database: ReturnType<HubStore["checkDatabase"]>;
    disk: DiskCheck;
    printer: PrinterHealthSnapshot & { alertCount: number };
    sync: HubSyncStatusDto & {
      status: ReturnType<typeof syncCheckStatus>;
      cloudApiUrl: string;
    };
    discovery: ReturnType<HubDiscovery["status"]>;
    realtime: { connections: number; subscribers: number };
  };
}

function assertVenue(config: HubConfig, request: FastifyRequest): void {
  const params = request.params as { venueId?: string };
  if (params.venueId !== config.venueId) {
    throw new HubHttpError(404, "venue_not_found", `This hub serves venue ${config.venueId}.`);
  }
}

function sendProblem(reply: FastifyReply, error: HubHttpError): FastifyReply {
  return reply.code(error.statusCode).send(problemBody(error));
}

function mapPrintOutcome(
  config: HubConfig,
  outcome: PrintDocumentOutcome,
): Record<string, unknown> {
  return {
    venueId: config.venueId,
    kind: outcome.kind,
    duplicate: outcome.duplicate,
    printerId: outcome.printerId,
    fallback: outcome.fallback,
    job: outcome.job ? mapPrintJob(config, outcome.job) : null,
    document: {
      kind: outcome.document.kind,
      locale: outcome.document.locale,
      columns: outcome.document.columns,
      lines: outcome.document.lines,
      plainText: outcome.document.plainText,
      allergyAlert: outcome.document.allergyAlert,
      reprint: outcome.document.reprint,
    },
    route: outcome.route
      ? {
          station: outcome.route.station,
          stationKey: outcome.route.stationKey,
          printerId: outcome.route.printerId,
          source: outcome.route.source,
          fallbackToKds: outcome.route.fallbackToKds,
          reason: outcome.route.reason,
        }
      : null,
    escposBytes: outcome.escposBytes,
  };
}

export async function createHub(options: CreateHubOptions = {}): Promise<Hub> {
  const config =
    options.config ??
    resolveHubConfig(options.env ?? process.env, options.cwd ? { cwd: options.cwd } : {});
  const now = options.now ?? (() => new Date());
  mkdirSync(config.dataDir, { recursive: true });
  mkdirSync(config.spoolDir, { recursive: true });

  const loggerHandle: HubLoggerHandle = createHubLogger(
    config,
    options.loggerDestination ? { destination: options.loggerDestination } : {},
  );
  const logger = loggerHandle.logger;
  const store = new HubStore(config.dbPath);
  let runtimePort = config.port;
  const discovery = new HubDiscovery(config, {
    port: () => runtimePort,
    logger,
    ...(options.discoveryAdvertiser ? { advertiser: options.discoveryAdvertiser } : {}),
  });
  const realtime = new HubRealtime({
    store,
    config,
    logger,
    ...(options.now ? { now: options.now } : {}),
  });
  const spooler = new PrintSpooler({
    store,
    config,
    logger,
    realtime,
    ...(options.printerTransport ? { transport: options.printerTransport } : {}),
    ...(options.printerTransports ? { transports: options.printerTransports } : {}),
    ...(options.now ? { now: options.now } : {}),
  });
  const syncAgent = new HubSyncAgent({
    store,
    realtime,
    config,
    logger,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    ...(options.now ? { now: options.now } : {}),
  });
  const printing = new HubPrintingService({
    config,
    store,
    spooler,
    realtime,
    logger,
    ...(options.now ? { now: options.now } : {}),
  });

  const app = Fastify({
    logger: false,
    genReqId: () => randomUUID(),
    bodyLimit: 1_000_000,
  });
  const startedAt = performance.now();

  app.addHook("onRequest", async (request, reply) => {
    reply.header("access-control-allow-origin", "*");
    reply.header("access-control-allow-methods", "GET,POST,OPTIONS");
    reply.header(
      "access-control-allow-headers",
      request.headers["access-control-request-headers"] ??
        "content-type, authorization, idempotency-key",
    );
    reply.header("x-content-type-options", "nosniff");
    if (request.method === "OPTIONS") {
      reply.code(204).send();
      return reply;
    }
    return undefined;
  });

  app.addHook("onSend", async (request, reply, payload) => {
    reply.header("x-request-id", request.id);
    reply.header("x-hub-version", HUB_VERSION);
    return payload;
  });

  app.addHook("onResponse", async (request, reply) => {
    logger.info(
      {
        reqId: request.id,
        method: request.method,
        url: request.url,
        statusCode: reply.statusCode,
        durationMs: Number(reply.elapsedTime.toFixed(1)),
      },
      "[hub] request",
    );
  });

  app.addHook("onListen", function (done) {
    const address = this.server.address();
    if (address && typeof address === "object" && "port" in address) {
      runtimePort = address.port;
    }
    done();
  });

  app.setNotFoundHandler((request, reply) => {
    return sendProblem(
      reply,
      new HubHttpError(404, "not_found", `Route ${request.method} ${request.url} not found.`),
    );
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HubHttpError) {
      return sendProblem(reply, error);
    }
    if (error instanceof LegalBillNotSupportedError) {
      return sendProblem(reply, new HubHttpError(422, "legal_bill_not_supported", error.message));
    }
    const maybeFastify = error as { statusCode?: unknown; code?: unknown; message?: unknown };
    if (
      typeof maybeFastify.statusCode === "number" &&
      maybeFastify.statusCode >= 400 &&
      maybeFastify.statusCode < 500
    ) {
      return sendProblem(
        reply,
        new HubHttpError(
          maybeFastify.statusCode,
          typeof maybeFastify.code === "string" ? maybeFastify.code : "request_error",
          typeof maybeFastify.message === "string" ? maybeFastify.message : "Bad request.",
        ),
      );
    }
    logger.error(
      {
        reqId: request.id,
        err: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      },
      "[hub] unhandled request error",
    );
    return sendProblem(
      reply,
      new HubHttpError(500, "internal_error", "The hub could not complete the request."),
    );
  });

  realtime.attach(app.server);

  // -------------------------------------------------------------------------
  // Health + discovery
  // -------------------------------------------------------------------------

  const buildHealth = (): HubHealthReport => {
    const current = now();
    const database = store.checkDatabase();
    const disk = checkDisk(config);
    const printAlerts = store.listPrintAlerts();
    const printer = { ...spooler.status(current), alertCount: printAlerts.length };
    const syncStatus = syncAgent.status(current);
    const syncStatusLabel = syncCheckStatus(config, syncStatus);
    const syncDto = buildSyncStatus(config, syncAgent, current);
    const discoveryStatus = discovery.status();
    const realtimeHealth = {
      connections: realtime.connectionCount(),
      subscribers: realtime.subscriberCount(config.venueId),
    };
    const syncLagMs = syncStatus.lagMs;
    const degraded =
      database.status !== "up" ||
      disk.status !== "ok" ||
      printer.status === "offline" ||
      printer.status === "degraded" ||
      (syncStatus.configured &&
        (syncStatus.dlqCount > 0 ||
          syncStatus.lastError === "cloud_auth_failed" ||
          (syncStatus.pendingCount > 0 && syncLagMs > config.syncLagWarnMs))) ||
      (discoveryStatus.enabled && discoveryStatus.lastError !== null);
    return {
      status: degraded ? "degraded" : "ok",
      service: HUB_SERVICE_NAME,
      version: HUB_VERSION,
      release: config.release,
      environment: config.environment,
      timestamp: current.toISOString(),
      serverTime: current.toISOString(),
      uptimeSeconds: Number(((performance.now() - startedAt) / 1000).toFixed(3)),
      venueId: config.venueId,
      venueName: config.venueName,
      instanceId: config.instanceId,
      instanceName: config.instanceName,
      port: runtimePort,
      syncLagMs,
      checks: {
        database,
        disk,
        printer,
        sync: {
          ...syncDto,
          status: syncStatusLabel,
          cloudApiUrl: config.cloudApiUrl,
        },
        discovery: discoveryStatus,
        realtime: realtimeHealth,
      },
    };
  };

  app.get("/", async () => {
    return {
      service: HUB_SERVICE_NAME,
      version: HUB_VERSION,
      protocolVersion: HUB_PROTOCOL_VERSION,
      health: "/health",
      discovery: "/.well-known/vif-hub",
      venueId: config.venueId,
    };
  });

  app.get("/health", async (_request, reply) => {
    const report = buildHealth();
    return reply.code(report.checks.database.status === "up" ? 200 : 503).send(report);
  });

  const discoveryHandler = async (): Promise<HubDiscoveryDocument> => discovery.document();
  app.get("/.well-known/vif-hub", discoveryHandler);
  app.get("/discover", discoveryHandler);

  // -------------------------------------------------------------------------
  // Local sync outbox (LAN authority)
  // -------------------------------------------------------------------------

  app.get("/v1/venues/:venueId/sync/status", async (request) => {
    assertVenue(config, request);
    return buildSyncStatus(config, syncAgent, now());
  });

  app.post("/v1/venues/:venueId/sync/push", async (request, reply) => {
    assertVenue(config, request);
    const input = parseWith(hubSyncPushSchema, request.body ?? {});
    const current = now();
    const results: SyncPushItemResult[] = [];
    let queued = 0;
    let duplicates = 0;
    let blocked = 0;
    let conflicts = 0;
    let rejected = 0;

    for (const entry of input.entries as ReadonlyArray<HubSyncEntryInput>) {
      const payloadHash = sha256Payload(entry.payload);
      if (
        entry.payloadHash !== undefined &&
        entry.payloadHash.trim().toLowerCase() !== payloadHash
      ) {
        rejected += 1;
        results.push(
          pushResult(entry.idempotencyKey, {
            status: "rejected",
            code: "payload_hash_mismatch",
            detail: "payloadHash does not match the canonical payload.",
          }),
        );
        continue;
      }
      const policy = syncOfflinePolicy(entry.aggregateType, entry.eventType);
      if (policy.mode === "block" && policy.domain) {
        blocked += 1;
        results.push(
          pushResult(entry.idempotencyKey, {
            status: "blocked",
            code: "server_authoritative",
            detail:
              "This domain is server-authoritative and cannot be changed offline. Reconnect and try again.",
            domain: policy.domain,
          }),
        );
        continue;
      }
      try {
        const outcome = store.enqueueSync(
          {
            idempotencyKey: entry.idempotencyKey,
            aggregateType: entry.aggregateType,
            aggregateId: entry.aggregateId,
            eventType: entry.eventType,
            payload: entry.payload,
            maxAttempts: config.syncMaxAttempts,
            ...(entry.createdAt ? { createdAt: entry.createdAt } : {}),
          },
          current,
        );
        if (!outcome.queued) {
          blocked += 1;
          results.push(
            pushResult(entry.idempotencyKey, {
              status: "blocked",
              code: "server_authoritative",
              detail:
                "This domain is server-authoritative and cannot be changed offline. Reconnect and try again.",
              domain: outcome.domain,
            }),
          );
          continue;
        }
        const record = outcome.entry;
        if (outcome.duplicate) {
          duplicates += 1;
          results.push(
            pushResult(entry.idempotencyKey, {
              status: "duplicate",
              duplicate: true,
              attempts: record.attempts,
              nextAttemptAt: record.nextAttemptAt,
              result: {
                outboxId: record.id,
                payloadHash: record.payloadHash,
                queued: true,
                localStatus: record.status,
              },
            }),
          );
          continue;
        }
        queued += 1;
        results.push(
          pushResult(entry.idempotencyKey, {
            status: "applied",
            attempts: 0,
            result: {
              outboxId: record.id,
              payloadHash: record.payloadHash,
              queued: true,
              localStatus: record.status,
            },
          }),
        );
        realtime.publish({
          venueId: config.venueId,
          channel: "sync",
          event: "sync.entry.queued",
          data: {
            idempotencyKey: record.idempotencyKey,
            aggregateType: record.aggregateType,
            aggregateId: record.aggregateId,
            eventType: record.eventType,
            payloadHash: record.payloadHash,
            deviceId: input.deviceId ?? entry.deviceId ?? null,
            outboxId: record.id,
          },
        });
      } catch (error) {
        if (error instanceof IdempotencyConflictError) {
          const existing = store.getOutboxEntry(entry.idempotencyKey);
          const conflict = store.recordConflict({
            entity: "idempotency",
            entityId: entry.aggregateId,
            localValue: entry.payload,
            remoteValue: {
              payload: existing?.payload ?? null,
              status: existing?.status ?? null,
            },
            now: current,
          });
          conflicts += 1;
          results.push(
            pushResult(entry.idempotencyKey, {
              status: "conflict",
              code: "idempotency_conflict",
              detail: "Idempotency-Key was already used with a different request body.",
              conflictId: conflict.id,
              result: {
                localValue: entry.payload,
                remoteValue: existing?.payload ?? null,
              },
            }),
          );
          realtime.publish({
            venueId: config.venueId,
            channel: "sync",
            event: "sync.conflict",
            data: {
              conflictId: conflict.id,
              idempotencyKey: entry.idempotencyKey,
              entity: "idempotency",
              aggregateType: entry.aggregateType,
              aggregateId: entry.aggregateId,
            },
          });
          continue;
        }
        throw error;
      }
    }

    const status = syncAgent.status(current);
    return reply.code(200).send({
      venueId: config.venueId,
      serverTime: current.toISOString(),
      results,
      pendingCount: status.pendingCount,
      openConflicts: status.openConflicts,
      state: status.state,
      hub: {
        queued,
        duplicates,
        blocked,
        conflicts,
        rejected,
        deviceId: input.deviceId ?? null,
      },
    });
  });

  app.get("/v1/venues/:venueId/sync/outbox", async (request) => {
    assertVenue(config, request);
    const query = parseWith(hubSyncOutboxQuerySchema, request.query ?? {});
    const entries = store.listOutbox(query).map((entry) => ({
      id: entry.id,
      venueId: config.venueId,
      aggregateType: entry.aggregateType,
      aggregateId: entry.aggregateId,
      eventType: entry.eventType,
      payload: entry.payload,
      payloadHash: entry.payloadHash,
      idempotencyKey: entry.idempotencyKey,
      status: entry.status,
      attempts: entry.attempts,
      maxAttempts: entry.maxAttempts,
      lastError: entry.lastError,
      origin: "hub",
      deviceId: null,
      response: entry.response,
      nextAttemptAt: entry.nextAttemptAt,
      syncedAt: entry.syncedAt,
      deadLetteredAt: entry.deadLetteredAt,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
    }));
    return { venueId: config.venueId, outbox: entries };
  });

  app.post("/v1/venues/:venueId/sync/retry", async (request) => {
    assertVenue(config, request);
    const input = parseWith(hubSyncRetrySchema, request.body ?? {});
    const current = now();
    const reset = store.resetOutboxForRetry({
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      now: current,
    });
    if (reset > 0) {
      realtime.publish({
        venueId: config.venueId,
        channel: "sync",
        event: "sync.entry.retried",
        data: {
          reset,
          idempotencyKey: input.idempotencyKey ?? null,
          outboxId: null,
        },
      });
    }
    return {
      venueId: config.venueId,
      reset,
      status: buildSyncStatus(config, syncAgent, current),
    };
  });

  app.post("/v1/venues/:venueId/sync/flush", async (request) => {
    assertVenue(config, request);
    const flush: SyncFlushSummary = await syncAgent.flush();
    const current = now();
    return {
      venueId: config.venueId,
      serverTime: current.toISOString(),
      flush,
      status: buildSyncStatus(config, syncAgent, current),
    };
  });

  app.get("/v1/venues/:venueId/sync/conflicts", async (request) => {
    assertVenue(config, request);
    const query = parseWith(hubSyncConflictQuerySchema, request.query ?? {});
    const conflicts = store.listConflicts(query).map(mapConflict);
    return {
      venueId: config.venueId,
      conflicts,
      openCount: store.countOpenConflicts(),
    };
  });

  app.post("/v1/venues/:venueId/sync/conflicts/:id/resolve", async (request, reply) => {
    assertVenue(config, request);
    const params = request.params as { id?: string };
    const conflictId = params.id ?? "";
    const input = parseWith(hubResolveConflictSchema, request.body ?? {});
    const existing = store.getConflict(conflictId);
    if (!existing) {
      throw new HubHttpError(404, "conflict_not_found", "Sync conflict not found.");
    }
    if (existing.resolution !== null) {
      throw new HubHttpError(
        409,
        "conflict_already_resolved",
        "Sync conflict is already resolved.",
      );
    }
    const current = now();
    const conflict = store.resolveConflict(conflictId, {
      resolution: input.resolution,
      ...(input.note ? { note: input.note } : {}),
      now: current,
    });
    if (!conflict) {
      throw new HubHttpError(404, "conflict_not_found", "Sync conflict not found.");
    }
    realtime.publish({
      venueId: config.venueId,
      channel: "sync",
      event: "sync.conflict.resolved",
      data: {
        conflictId: conflict.id,
        resolution: conflict.resolution,
        resolvedAt: conflict.resolvedAt,
      },
    });
    return reply.code(200).send({
      venueId: config.venueId,
      conflict: mapConflict(conflict),
      openCount: store.countOpenConflicts(),
    });
  });

  // -------------------------------------------------------------------------
  // LAN events (persisted + broadcast over WebSocket)
  // -------------------------------------------------------------------------

  app.post("/v1/venues/:venueId/events", async (request, reply) => {
    assertVenue(config, request);
    const input = parseWith(hubEventPublishSchema, request.body ?? {});
    try {
      const result = realtime.publish({
        venueId: config.venueId,
        channel: input.channel,
        event: input.event,
        ...(input.data ? { data: input.data } : {}),
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      });
      return reply.code(200).send({
        venueId: config.venueId,
        event: result.event,
        duplicate: result.duplicate,
        deliveredTo: result.deliveredTo,
      });
    } catch (error) {
      if (error instanceof EventConflictError) {
        throw new HubHttpError(
          409,
          "idempotency_conflict",
          "Idempotency-Key was already used with a different event payload.",
        );
      }
      throw error;
    }
  });

  // -------------------------------------------------------------------------
  // Print spooler
  // -------------------------------------------------------------------------

  app.get("/v1/venues/:venueId/print/printers", async (request) => {
    assertVenue(config, request);
    return { venueId: config.venueId, printers: spooler.allStatuses(now()) };
  });

  app.get("/v1/venues/:venueId/print/status", async (request) => {
    assertVenue(config, request);
    const current = now();
    return {
      venueId: config.venueId,
      serverTime: current.toISOString(),
      printer: spooler.status(current),
      printers: spooler.allStatuses(current),
      alerts: store.listPrintAlerts(),
      routes: printing.routes(),
    };
  });

  app.get("/v1/venues/:venueId/print/alerts", async (request) => {
    assertVenue(config, request);
    return { venueId: config.venueId, alerts: store.listPrintAlerts() };
  });

  app.post("/v1/venues/:venueId/print/jobs", async (request, reply) => {
    assertVenue(config, request);
    const input = parseWith(hubPrintJobSchema, request.body ?? {});
    const current = now();
    const printerId = input.printerId ?? printing.defaultPrinterId();
    const printer = store.getPrinter(printerId);
    if (!printer) {
      throw new HubHttpError(404, "printer_not_found", `Printer ${printerId} is not registered.`);
    }
    try {
      const result = store.enqueuePrintJob({
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
        printerId,
        station: input.station ?? null,
        title: input.title,
        lines: input.lines,
        ...(input.metadata ? { metadata: input.metadata } : {}),
        maxAttempts: config.syncMaxAttempts,
        now: current,
      });
      spooler.notifyQueued(result.job, result.duplicate);
      return reply.code(result.duplicate ? 200 : 202).send({
        venueId: config.venueId,
        job: mapPrintJob(config, result.job),
        duplicate: result.duplicate,
      });
    } catch (error) {
      if (error instanceof PrintIdempotencyConflictError) {
        return reply.code(409).send({
          ...problemBody(
            new HubHttpError(
              409,
              "idempotency_conflict",
              "Idempotency-Key was already used with a different print job.",
            ),
          ),
          existingJobId: error.existing.id,
        });
      }
      throw error;
    }
  });

  const sendPrintOutcome = (
    reply: FastifyReply,
    attempt: () => PrintDocumentOutcome,
  ): FastifyReply => {
    try {
      const outcome = attempt();
      return reply.code(outcome.duplicate ? 200 : 202).send(mapPrintOutcome(config, outcome));
    } catch (error) {
      if (error instanceof PrintIdempotencyConflictError) {
        return reply.code(409).send({
          ...problemBody(
            new HubHttpError(
              409,
              "idempotency_conflict",
              "Idempotency-Key was already used with a different print job.",
            ),
          ),
          existingJobId: error.existing.id,
        });
      }
      throw error;
    }
  };

  const kitchenTicketHandler = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<FastifyReply> => {
    assertVenue(config, request);
    const input = parseWith(hubKitchenTicketSchema, request.body ?? {});
    return sendPrintOutcome(reply, () => printing.printKitchenTicket(input));
  };
  const receiptHandler = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<FastifyReply> => {
    assertVenue(config, request);
    const input = parseWith(hubNonFiscalReceiptSchema, request.body ?? {});
    return sendPrintOutcome(reply, () => printing.printNonFiscalReceipt(input));
  };

  app.post("/v1/venues/:venueId/print/kitchen-tickets", kitchenTicketHandler);
  app.post("/v1/venues/:venueId/print/receipts", receiptHandler);

  app.post("/v1/venues/:venueId/print/documents", async (request, reply) => {
    assertVenue(config, request);
    const body = request.body;
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      throw new HubHttpError(422, "validation_error", "Request body must be a JSON object.");
    }
    const kind = (body as Record<string, unknown>).documentKind;
    if (typeof kind !== "string" || kind.trim().length === 0) {
      throw new HubHttpError(
        422,
        "validation_error",
        "documentKind is required (kitchen_ticket or non_fiscal_receipt).",
      );
    }
    if (!(PRINT_DOCUMENT_KINDS as ReadonlyArray<string>).includes(kind)) {
      if (/legal|fiscal|invoice|bill|facture/i.test(kind)) {
        throw new HubHttpError(
          422,
          "legal_bill_not_supported",
          "Vif never prints a legal Quebec bill during the pilot; the certified SRS issues the official fiscal document.",
        );
      }
      throw new HubHttpError(
        422,
        "unsupported_document_kind",
        "documentKind must be kitchen_ticket or non_fiscal_receipt.",
      );
    }
    if (kind === "kitchen_ticket") {
      const input = parseWith(hubKitchenTicketSchema, body);
      return sendPrintOutcome(reply, () => printing.printKitchenTicket(input));
    }
    const input = parseWith(hubNonFiscalReceiptSchema, body);
    return sendPrintOutcome(reply, () => printing.printNonFiscalReceipt(input));
  });

  app.get("/v1/venues/:venueId/print/jobs", async (request) => {
    assertVenue(config, request);
    const query = parseWith(hubPrintJobQuerySchema, request.query ?? {});
    return {
      venueId: config.venueId,
      jobs: store.listPrintJobs(query).map((job) => mapPrintJob(config, job)),
    };
  });

  app.get("/v1/venues/:venueId/print/jobs/:id", async (request) => {
    assertVenue(config, request);
    const params = request.params as { id?: string };
    const job = store.getPrintJob(params.id ?? "");
    if (!job) {
      throw new HubHttpError(404, "print_job_not_found", "Print job not found.");
    }
    return { venueId: config.venueId, job: mapPrintJob(config, job) };
  });

  app.post("/v1/venues/:venueId/print/jobs/:id/retry", async (request) => {
    assertVenue(config, request);
    const params = request.params as { id?: string };
    const jobId = params.id ?? "";
    const existing = store.getPrintJob(jobId);
    if (!existing) {
      throw new HubHttpError(404, "print_job_not_found", "Print job not found.");
    }
    if (existing.status !== "failed" && existing.status !== "dlq") {
      throw new HubHttpError(
        409,
        "print_job_not_retryable",
        "Only failed or dead-lettered print jobs can be retried.",
      );
    }
    const job = store.retryPrintJob(jobId, now());
    if (!job) {
      throw new HubHttpError(409, "print_job_not_retryable", "Print job could not be retried.");
    }
    spooler.notifyRetry(job);
    return { venueId: config.venueId, job: mapPrintJob(config, job) };
  });

  // -------------------------------------------------------------------------
  // Cloud heartbeat (STEP-033): hub health visible to the cloud dashboard
  // -------------------------------------------------------------------------

  const heartbeatFetch = options.fetchImpl ?? fetch;

  const sendHeartbeat = async (): Promise<boolean> => {
    if (!config.syncToken) {
      return false;
    }
    const report = buildHealth();
    try {
      const response = await heartbeatFetch(
        `${config.cloudApiUrl}/v1/venues/${encodeURIComponent(config.venueId)}/hub/heartbeat`,
        {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/json",
            authorization: `Bearer ${config.syncToken}`,
          },
          body: JSON.stringify({
            instanceId: config.instanceId,
            instanceName: config.instanceName,
            version: report.version,
            status: report.status,
            syncLagMs: Math.round(report.syncLagMs),
            checks: {
              database: report.checks.database.status,
              disk: report.checks.disk.status,
              printer: report.checks.printer.status,
              sync: report.checks.sync.status,
              realtime: report.checks.realtime.connections,
            },
          }),
          signal: AbortSignal.timeout(config.syncTimeoutMs),
        },
      );
      return response.ok;
    } catch {
      return false;
    }
  };

  // -------------------------------------------------------------------------
  // Worker lifecycle
  // -------------------------------------------------------------------------

  let workersStarted = false;
  let workersStopped = false;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let cleanupPromise: Promise<void> | null = null;

  const startWorkers = async (): Promise<void> => {
    if (workersStarted) {
      return;
    }
    workersStarted = true;
    workersStopped = false;
    await discovery.start();
    realtime.startHeartbeat();
    spooler.start();
    syncAgent.start();
    if (syncAgent.configured) {
      void sendHeartbeat();
      heartbeatTimer = setInterval(
        () => {
          void sendHeartbeat();
        },
        Math.max(config.syncIntervalMs, 15_000),
      );
      heartbeatTimer.unref?.();
    }
    logger.info(
      {
        port: runtimePort,
        mdns: config.mdnsEnabled,
        syncConfigured: syncAgent.configured,
        printerMode: config.printerMode,
      },
      "[hub] workers started",
    );
  };

  const stopWorkers = async (): Promise<void> => {
    if (workersStopped) {
      return;
    }
    workersStopped = true;
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    await syncAgent.stop();
    await spooler.stop();
    realtime.stopHeartbeat();
    await discovery.stop();
  };

  const cleanup = (): Promise<void> => {
    if (!cleanupPromise) {
      cleanupPromise = (async () => {
        await stopWorkers();
        await realtime.close();
        store.close();
        await loggerHandle.close();
      })();
    }
    return cleanupPromise;
  };

  app.addHook("onClose", async () => {
    await cleanup();
  });

  const close = async (): Promise<void> => {
    if (app.server.listening) {
      await app.close();
    } else {
      await cleanup();
      await app.close();
    }
    await cleanup();
  };

  logger.info(
    {
      dataDir: config.dataDir,
      cloudApiUrl: config.cloudApiUrl,
      syncConfigured: syncAgent.configured,
      mdnsEnabled: config.mdnsEnabled,
      printerMode: config.printerMode,
    },
    "[hub] configured",
  );

  return {
    app,
    config,
    store,
    realtime,
    syncAgent,
    spooler,
    printing,
    discovery,
    logger,
    startWorkers,
    stopWorkers,
    sendHeartbeat,
    close,
  };
}
