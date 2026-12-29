import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { performance } from "node:perf_hooks";
import type { DatabaseSync } from "node:sqlite";
import {
  type EnqueueOutboxResult,
  IdempotencyConflictError,
  type LocalOutboxInput,
  type LocalOutboxRecord,
  type LocalSyncCounts,
  LocalSyncStore,
  sha256Payload,
} from "@vif/db";
import {
  DEFAULT_SYNC_MAX_ATTEMPTS,
  outboxFailureOutcome,
  type SyncConflictResolution,
  type SyncOutboxStatus,
} from "@vif/domain";
import type {
  PrintDocumentKind,
  PrinterConnection,
  PrinterPaperWidth,
  PrinterVendor,
} from "@vif/domain/printing";

/**
 * Venue Hub local SQLite database (STEP-020).
 *
 * Reuses the STEP-019 PowerSync/SQLite outbox (`LocalSyncStore`) and adds
 * hub-owned tables for LAN events, sync conflicts, printers, and the durable
 * print spooler. All state survives hub process restarts and Mac mini reboots.
 */

export const HUB_SCHEMA_VERSION = 1;

export const HUB_SQLITE_DDL = `
CREATE TABLE IF NOT EXISTS "hub_meta" (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "hub_event" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  venue_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  event TEXT NOT NULL,
  data TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  idempotency_key TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "hub_event_idempotency_idx"
  ON "hub_event" ("idempotency_key") WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS "hub_event_venue_id_idx" ON "hub_event" ("venue_id", "id");

CREATE TABLE IF NOT EXISTS "print_printer" (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  station TEXT,
  mode TEXT NOT NULL,
  vendor TEXT NOT NULL DEFAULT 'epson',
  model TEXT,
  station_printer_id TEXT,
  paper_width_mm INTEGER NOT NULL DEFAULT 80,
  columns INTEGER NOT NULL DEFAULT 48,
  online INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL,
  last_error TEXT,
  last_seen_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "print_job" (
  id TEXT PRIMARY KEY NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  printer_id TEXT NOT NULL,
  station TEXT,
  title TEXT NOT NULL,
  lines TEXT NOT NULL,
  metadata TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  document_kind TEXT NOT NULL DEFAULT 'raw',
  printer_vendor TEXT NOT NULL DEFAULT 'epson',
  content_base64 TEXT,
  status TEXT NOT NULL DEFAULT 'queued',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 6,
  last_error TEXT,
  next_attempt_at TEXT,
  output_path TEXT,
  response TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  printed_at TEXT,
  dead_lettered_at TEXT
);
CREATE INDEX IF NOT EXISTS "print_job_due_idx" ON "print_job" ("status", "next_attempt_at");
`;

export interface HubConflictRecord {
  id: string;
  entity: string;
  entityId: string | null;
  localValue: Record<string, unknown>;
  remoteValue: Record<string, unknown>;
  resolution: string | null;
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface RecordConflictInput {
  entity: string;
  entityId?: string | null;
  localValue: Record<string, unknown>;
  remoteValue: Record<string, unknown>;
  now?: Date;
}

export interface HubEventRecord {
  id: number;
  venueId: string;
  channel: string;
  event: string;
  data: Record<string, unknown>;
  idempotencyKey: string | null;
  createdAt: string;
}

export interface AppendEventInput {
  venueId: string;
  channel: string;
  event: string;
  data?: Record<string, unknown>;
  idempotencyKey?: string | null;
  retentionLimit?: number;
  now?: Date;
}

export interface AppendEventResult {
  event: HubEventRecord;
  duplicate: boolean;
}

export class EventIdempotencyConflictError extends Error {
  constructor(key: string) {
    super(`Event idempotency key "${key}" was already used with a different payload.`);
    this.name = "EventIdempotencyConflictError";
  }
}

export const printJobStatuses = [
  "queued",
  "printing",
  "printed",
  "failed",
  "dlq",
  "cancelled",
] as const;
export type PrintJobStatus = (typeof printJobStatuses)[number];

export type PrinterMode = PrinterConnection;

export interface PrintPrinterRecord {
  id: string;
  name: string;
  station: string | null;
  mode: PrinterMode;
  vendor: PrinterVendor;
  model: string | null;
  stationPrinterId: string | null;
  paperWidthMm: PrinterPaperWidth;
  columns: number;
  online: boolean;
  status: string;
  lastError: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PrintJobRecord {
  id: string;
  idempotencyKey: string;
  printerId: string;
  station: string | null;
  title: string;
  lines: string[];
  metadata: Record<string, unknown>;
  payloadHash: string;
  documentKind: PrintDocumentKind | "raw";
  printerVendor: PrinterVendor;
  contentBase64: string | null;
  status: PrintJobStatus;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  nextAttemptAt: string | null;
  outputPath: string | null;
  response: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
  printedAt: string | null;
  deadLetteredAt: string | null;
}

export interface EnqueuePrintJobInput {
  idempotencyKey?: string;
  printerId: string;
  station?: string | null;
  title: string;
  lines: ReadonlyArray<string>;
  metadata?: Record<string, unknown>;
  documentKind?: PrintDocumentKind | "raw";
  printerVendor?: PrinterVendor;
  contentBase64?: string | null;
  maxAttempts?: number;
  now?: Date;
}

export interface PrintAlertRecord {
  id: string;
  severity: "warning" | "critical";
  code: "print_job_failed" | "print_job_dlq" | "printer_offline";
  printerId: string | null;
  printerName: string | null;
  station: string | null;
  jobId: string | null;
  attempts: number | null;
  nextAttemptAt: string | null;
  error: string | null;
  createdAt: string;
}

export interface EnqueuePrintJobResult {
  job: PrintJobRecord;
  duplicate: boolean;
}

export class PrintIdempotencyConflictError extends Error {
  readonly existing: PrintJobRecord;

  constructor(key: string, existing: PrintJobRecord) {
    super(`Print idempotency key "${key}" was already used with a different payload.`);
    this.name = "PrintIdempotencyConflictError";
    this.existing = existing;
  }
}

export interface PrintCounts {
  total: number;
  queued: number;
  printing: number;
  printed: number;
  failed: number;
  dlq: number;
  cancelled: number;
  due: number;
  lastError: string | null;
  lastPrintedAt: string | null;
  oldestQueuedAt: string | null;
}

export interface DatabaseCheck {
  status: "up" | "down";
  engine: "sqlite";
  latencyMs: number;
  schemaVersion: number | null;
  sizeBytes: number | null;
  error?: string;
}

interface OutboxRow {
  id: string;
  idempotency_key: string;
  aggregate_type: string;
  aggregate_id: string;
  event_type: string;
  payload: string;
  payload_hash: string;
  status: string;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  next_attempt_at: string | null;
  response: string | null;
  created_at: string;
  updated_at: string;
  synced_at: string | null;
  dead_lettered_at: string | null;
}

interface ConflictRow {
  id: string;
  entity: string;
  entity_id: string | null;
  local_value: string;
  remote_value: string;
  resolution: string | null;
  resolution_note: string | null;
  created_at: string;
  resolved_at: string | null;
}

interface EventRow {
  id: number;
  venue_id: string;
  channel: string;
  event: string;
  data: string;
  payload_hash: string;
  idempotency_key: string | null;
  created_at: string;
}

interface PrinterRow {
  id: string;
  name: string;
  station: string | null;
  mode: string;
  vendor: string;
  model: string | null;
  station_printer_id: string | null;
  paper_width_mm: number;
  columns: number;
  online: number;
  status: string;
  last_error: string | null;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
}

interface PrintJobRow {
  id: string;
  idempotency_key: string;
  printer_id: string;
  station: string | null;
  title: string;
  lines: string;
  metadata: string;
  payload_hash: string;
  document_kind: string;
  printer_vendor: string;
  content_base64: string | null;
  status: string;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  next_attempt_at: string | null;
  output_path: string | null;
  response: string | null;
  created_at: string;
  updated_at: string;
  printed_at: string | null;
  dead_lettered_at: string | null;
}

function parseJsonRecord(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === "string")
      : [];
  } catch {
    return [];
  }
}

function stableId(prefix: string, value: string): string {
  return `${prefix}_${createHash("sha256").update(value).digest("hex").slice(0, 20)}`;
}

function rowToOutbox(row: OutboxRow): LocalOutboxRecord {
  return {
    id: row.id,
    idempotencyKey: row.idempotency_key,
    aggregateType: row.aggregate_type,
    aggregateId: row.aggregate_id,
    eventType: row.event_type,
    payload: parseJsonRecord(row.payload),
    payloadHash: row.payload_hash,
    status: row.status as SyncOutboxStatus,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    lastError: row.last_error,
    nextAttemptAt: row.next_attempt_at,
    response: row.response ? parseJsonRecord(row.response) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    syncedAt: row.synced_at,
    deadLetteredAt: row.dead_lettered_at,
  };
}

function rowToConflict(row: ConflictRow): HubConflictRecord {
  return {
    id: row.id,
    entity: row.entity,
    entityId: row.entity_id,
    localValue: parseJsonRecord(row.local_value),
    remoteValue: parseJsonRecord(row.remote_value),
    resolution: row.resolution,
    resolutionNote: row.resolution_note,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
  };
}

function rowToEvent(row: EventRow): HubEventRecord {
  return {
    id: Number(row.id),
    venueId: row.venue_id,
    channel: row.channel,
    event: row.event,
    data: parseJsonRecord(row.data),
    idempotencyKey: row.idempotency_key,
    createdAt: row.created_at,
  };
}

const PRINTER_COLUMNS =
  "id, name, station, mode, vendor, model, station_printer_id, paper_width_mm, columns, online, status, last_error, last_seen_at, created_at, updated_at";
const PRINT_JOB_COLUMNS =
  "id, idempotency_key, printer_id, station, title, lines, metadata, payload_hash, document_kind, printer_vendor, content_base64, status, attempts, max_attempts, last_error, next_attempt_at, output_path, response, created_at, updated_at, printed_at, dead_lettered_at";

function rowToPrinter(row: PrinterRow): PrintPrinterRecord {
  return {
    id: row.id,
    name: row.name,
    station: row.station,
    mode: row.mode as PrinterMode,
    vendor: row.vendor as PrinterVendor,
    model: row.model,
    stationPrinterId: row.station_printer_id,
    paperWidthMm: (row.paper_width_mm === 58 ? 58 : 80) as PrinterPaperWidth,
    columns: row.columns,
    online: Number(row.online) !== 0,
    status: row.status,
    lastError: row.last_error,
    lastSeenAt: row.last_seen_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToPrintJob(row: PrintJobRow): PrintJobRecord {
  return {
    id: row.id,
    idempotencyKey: row.idempotency_key,
    printerId: row.printer_id,
    station: row.station,
    title: row.title,
    lines: parseJsonStringArray(row.lines),
    metadata: parseJsonRecord(row.metadata),
    payloadHash: row.payload_hash,
    documentKind: row.document_kind as PrintDocumentKind | "raw",
    printerVendor: row.printer_vendor as PrinterVendor,
    contentBase64: row.content_base64,
    status: row.status as PrintJobStatus,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    lastError: row.last_error,
    nextAttemptAt: row.next_attempt_at,
    outputPath: row.output_path,
    response: row.response ? parseJsonRecord(row.response) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    printedAt: row.printed_at,
    deadLetteredAt: row.dead_lettered_at,
  };
}

export class HubStore {
  private readonly syncStore: LocalSyncStore;
  private readonly db: DatabaseSync;
  private readonly path: string;

  constructor(dbPath: string) {
    this.path = dbPath;
    if (dbPath !== ":memory:") {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.syncStore = new LocalSyncStore(dbPath);
    this.db = this.syncStore.rawDatabase();
    this.db.exec("pragma busy_timeout = 5000;");
    if (dbPath !== ":memory:") {
      this.db.exec("pragma journal_mode = wal;");
    }
    this.db.exec(HUB_SQLITE_DDL);
    this.ensureColumn("local_sync_conflict", "resolution_note", "TEXT");
    this.ensureColumn("print_printer", "vendor", "TEXT NOT NULL DEFAULT 'epson'");
    this.ensureColumn("print_printer", "model", "TEXT");
    this.ensureColumn("print_printer", "station_printer_id", "TEXT");
    this.ensureColumn("print_printer", "paper_width_mm", "INTEGER NOT NULL DEFAULT 80");
    this.ensureColumn("print_printer", "columns", "INTEGER NOT NULL DEFAULT 48");
    this.ensureColumn("print_printer", "online", "INTEGER NOT NULL DEFAULT 1");
    this.ensureColumn("print_job", "document_kind", "TEXT NOT NULL DEFAULT 'raw'");
    this.ensureColumn("print_job", "printer_vendor", "TEXT NOT NULL DEFAULT 'epson'");
    this.ensureColumn("print_job", "content_base64", "TEXT");
    this.setMeta("hub_schema_version", String(HUB_SCHEMA_VERSION));
  }

  private ensureColumn(table: string, column: string, definition: string): void {
    const rows = this.db.prepare(`pragma table_info(${quoted(table)})`).all() as Array<{
      name: string;
    }>;
    if (!rows.some((row) => row.name === column)) {
      this.db.exec(`alter table ${quoted(table)} add column ${quoted(column)} ${definition}`);
    }
  }

  close(): void {
    this.syncStore.close();
  }

  // -------------------------------------------------------------------------
  // Meta + health
  // -------------------------------------------------------------------------

  getMeta(key: string): string | null {
    const row = this.db.prepare("select value from hub_meta where key = ?").get(key) as
      | { value: string }
      | undefined;
    return row?.value ?? null;
  }

  setMeta(key: string, value: string): void {
    this.db
      .prepare(
        `insert into hub_meta (key, value) values (?, ?)
         on conflict (key) do update set value = excluded.value`,
      )
      .run(key, value);
  }

  checkDatabase(): DatabaseCheck {
    const started = performance.now();
    try {
      this.db.prepare("select 1 as ok").get();
      const schemaRow = this.db
        .prepare("select value from local_sync_meta where key = 'schema_version'")
        .get() as { value: string } | undefined;
      const parsedSchema = schemaRow ? Number.parseInt(schemaRow.value, 10) : Number.NaN;
      let sizeBytes: number | null = null;
      if (this.path !== ":memory:") {
        try {
          sizeBytes = statSync(this.path).size;
        } catch {
          sizeBytes = null;
        }
      }
      return {
        status: "up",
        engine: "sqlite",
        latencyMs: Number((performance.now() - started).toFixed(3)),
        schemaVersion: Number.isInteger(parsedSchema) ? parsedSchema : null,
        sizeBytes,
      };
    } catch (error) {
      return {
        status: "down",
        engine: "sqlite",
        latencyMs: Number((performance.now() - started).toFixed(3)),
        schemaVersion: null,
        sizeBytes: null,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  // -------------------------------------------------------------------------
  // Local sync outbox (STEP-019 store)
  // -------------------------------------------------------------------------

  enqueueSync(input: LocalOutboxInput, now?: Date): EnqueueOutboxResult {
    return this.syncStore.enqueue(input, now);
  }

  getOutboxEntry(idempotencyKey: string): LocalOutboxRecord | null {
    return this.syncStore.getByIdempotencyKey(idempotencyKey);
  }

  dueOutbox(now: Date = new Date()): LocalOutboxRecord[] {
    return this.syncStore.listDue(now);
  }

  listOutbox(
    options: { status?: string | undefined; limit?: number | undefined } = {},
  ): LocalOutboxRecord[] {
    const params: unknown[] = [];
    let where = "";
    if (options.status) {
      where = "where status = ?";
      params.push(options.status);
    }
    const limit = Math.min(Math.max(Math.floor(options.limit ?? 100), 1), 1000);
    params.push(limit);
    const rows = this.db
      .prepare(
        `select id, idempotency_key, aggregate_type, aggregate_id, event_type, payload,
                payload_hash, status, attempts, max_attempts, last_error, next_attempt_at,
                response, created_at, updated_at, synced_at, dead_lettered_at
         from local_sync_outbox ${where}
         order by created_at desc, id desc
         limit ?`,
      )
      .all(...(params as never[])) as unknown as OutboxRow[];
    return rows.map(rowToOutbox);
  }

  outboxStatusCounts(): Record<string, number> {
    return this.syncStore.statusCounts();
  }

  outboxCounts(): LocalSyncCounts {
    return this.syncStore.counts();
  }

  oldestPendingOutboxAt(): string | null {
    const row = this.db
      .prepare(
        `select min(created_at) as oldest from local_sync_outbox
         where status in ('pending', 'sending', 'failed')`,
      )
      .get() as { oldest: string | null } | undefined;
    return row?.oldest ?? null;
  }

  lastSyncedOutboxAt(): string | null {
    const row = this.db.prepare("select max(synced_at) as latest from local_sync_outbox").get() as
      | { latest: string | null }
      | undefined;
    return row?.latest ?? null;
  }

  markSynced(key: string, response: Record<string, unknown>, now?: Date): void {
    this.syncStore.markSynced(key, response, now);
  }

  markConflict(key: string, error: string, response: Record<string, unknown>, now?: Date): void {
    this.syncStore.markConflict(key, error, response, now);
  }

  markRejected(key: string, error: string, response: Record<string, unknown>, now?: Date): void {
    this.syncStore.markRejected(key, error, response, now);
  }

  markBlocked(key: string, error: string, response: Record<string, unknown>, now?: Date): void {
    this.syncStore.markBlocked(key, error, response, now);
  }

  markDeadLetter(key: string, error: string, response: Record<string, unknown>, now?: Date): void {
    this.syncStore.markDeadLetter(key, error, response, now);
  }

  recordFailure(key: string, error: string, now?: Date): LocalOutboxRecord | null {
    return this.syncStore.recordFailure(key, error, now);
  }

  resetOutboxForRetry(options: { idempotencyKey?: string; now?: Date } = {}): number {
    return this.syncStore.resetForRetry(options);
  }

  // -------------------------------------------------------------------------
  // Local conflicts
  // -------------------------------------------------------------------------

  recordConflict(input: RecordConflictInput): HubConflictRecord {
    const now = input.now ?? new Date();
    const id = `lcf_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
    this.db
      .prepare(
        `insert into local_sync_conflict
           (id, entity, entity_id, local_value, remote_value, resolution, resolution_note,
            created_at, resolved_at)
         values (?, ?, ?, ?, ?, null, null, ?, null)`,
      )
      .run(
        id,
        input.entity,
        input.entityId ?? null,
        JSON.stringify(input.localValue),
        JSON.stringify(input.remoteValue),
        now.toISOString(),
      );
    return this.getConflict(id) as HubConflictRecord;
  }

  getConflict(id: string): HubConflictRecord | null {
    const row = this.db
      .prepare(
        `select id, entity, entity_id, local_value, remote_value, resolution, resolution_note,
                created_at, resolved_at
         from local_sync_conflict where id = ?`,
      )
      .get(id) as unknown as ConflictRow | undefined;
    return row ? rowToConflict(row) : null;
  }

  listConflicts(
    options: { status?: "open" | "resolved" | "all" | undefined; limit?: number | undefined } = {},
  ): HubConflictRecord[] {
    const status = options.status ?? "open";
    const condition =
      status === "open"
        ? "where resolution is null"
        : status === "resolved"
          ? "where resolution is not null"
          : "";
    const limit = Math.min(Math.max(Math.floor(options.limit ?? 100), 1), 500);
    const rows = this.db
      .prepare(
        `select id, entity, entity_id, local_value, remote_value, resolution, resolution_note,
                created_at, resolved_at
         from local_sync_conflict ${condition}
         order by created_at desc, id desc
         limit ?`,
      )
      .all(limit) as unknown as ConflictRow[];
    return rows.map(rowToConflict);
  }

  countOpenConflicts(): number {
    const row = this.db
      .prepare("select count(*) as count from local_sync_conflict where resolution is null")
      .get() as { count: number } | undefined;
    return Number(row?.count ?? 0);
  }

  resolveConflict(
    id: string,
    input: { resolution: SyncConflictResolution; note?: string; now?: Date },
  ): HubConflictRecord | null {
    const existing = this.getConflict(id);
    if (!existing) {
      return null;
    }
    if (existing.resolution !== null) {
      return existing;
    }
    const now = input.now ?? new Date();
    const nowIso = now.toISOString();
    this.db
      .prepare(
        `update local_sync_conflict
         set resolution = ?, resolution_note = ?, resolved_at = ?
         where id = ? and resolution is null`,
      )
      .run(input.resolution, input.note?.trim() || null, nowIso, id);
    return this.getConflict(id);
  }

  // -------------------------------------------------------------------------
  // LAN events / WebSocket replay log
  // -------------------------------------------------------------------------

  appendEvent(input: AppendEventInput): AppendEventResult {
    const now = input.now ?? new Date();
    const data = input.data ?? {};
    const payloadHash = sha256Payload(data);
    const key = input.idempotencyKey?.trim() || null;
    if (key) {
      const existing = this.db
        .prepare(
          `select id, venue_id, channel, event, data, payload_hash, idempotency_key, created_at
           from hub_event where idempotency_key = ?`,
        )
        .get(key) as unknown as EventRow | undefined;
      if (existing) {
        if (existing.payload_hash !== payloadHash) {
          throw new EventIdempotencyConflictError(key);
        }
        return { event: rowToEvent(existing), duplicate: true };
      }
    }
    const createdAt = now.toISOString();
    const result = this.db
      .prepare(
        `insert into hub_event
           (venue_id, channel, event, data, payload_hash, idempotency_key, created_at)
         values (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.venueId,
        input.channel,
        input.event,
        JSON.stringify(data),
        payloadHash,
        key,
        createdAt,
      );
    const id = Number(result.lastInsertRowid);
    const retention = Math.floor(input.retentionLimit ?? 0);
    if (retention > 0) {
      this.db
        .prepare(
          `delete from hub_event
           where venue_id = ? and id not in (
             select id from hub_event where venue_id = ? order by id desc limit ?
           )`,
        )
        .run(input.venueId, input.venueId, retention);
    }
    return {
      event: {
        id,
        venueId: input.venueId,
        channel: input.channel,
        event: input.event,
        data,
        idempotencyKey: key,
        createdAt,
      },
      duplicate: false,
    };
  }

  listEvents(
    venueId: string,
    afterId: number,
    channels: ReadonlyArray<string> | null,
    limit = 500,
  ): HubEventRecord[] {
    const max = Math.min(Math.max(Math.floor(limit), 1), 2_000);
    let channelClause = "";
    const params: unknown[] = [venueId, afterId];
    if (channels && channels.length > 0) {
      channelClause = `and channel in (${channels.map(() => "?").join(", ")})`;
      params.push(...channels);
    }
    params.push(max);
    const rows = this.db
      .prepare(
        `select id, venue_id, channel, event, data, payload_hash, idempotency_key, created_at
         from hub_event
         where venue_id = ? and id > ? ${channelClause}
         order by id asc
         limit ?`,
      )
      .all(...(params as never[])) as unknown as EventRow[];
    return rows.map(rowToEvent);
  }

  latestEventId(venueId: string): number {
    const row = this.db
      .prepare("select coalesce(max(id), 0) as latest from hub_event where venue_id = ?")
      .get(venueId) as { latest: number } | undefined;
    return Number(row?.latest ?? 0);
  }

  // -------------------------------------------------------------------------
  // Printers + spooler
  // -------------------------------------------------------------------------

  ensurePrinter(input: {
    id: string;
    name: string;
    mode?: PrinterMode;
    connection?: PrinterMode;
    vendor?: PrinterVendor;
    model?: string | null;
    station?: string | null;
    stationPrinterId?: string | null;
    paperWidthMm?: PrinterPaperWidth;
    columns?: number | undefined;
    online?: boolean;
    now?: Date;
  }): PrintPrinterRecord {
    const nowIso = (input.now ?? new Date()).toISOString();
    const mode = input.connection ?? input.mode ?? "sandbox";
    const vendor = input.vendor ?? "epson";
    const online = input.online ?? mode !== "disabled";
    const status = mode === "disabled" || !online ? "offline" : "ready";
    const paperWidthMm = input.paperWidthMm ?? 80;
    const columns = input.columns ?? (paperWidthMm === 58 ? 32 : 48);
    this.db
      .prepare(
        `insert into print_printer
           (id, name, station, mode, vendor, model, station_printer_id, paper_width_mm, columns,
            online, status, last_error, last_seen_at, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, null, ?, ?, ?)
         on conflict (id) do update set
           name = excluded.name,
           station = excluded.station,
           mode = excluded.mode,
           vendor = excluded.vendor,
           model = excluded.model,
           station_printer_id = excluded.station_printer_id,
           paper_width_mm = excluded.paper_width_mm,
           columns = excluded.columns,
           online = excluded.online,
           status = excluded.status,
           last_error = null,
           updated_at = excluded.updated_at`,
      )
      .run(
        input.id,
        input.name,
        input.station ?? null,
        mode,
        vendor,
        input.model ?? null,
        input.stationPrinterId ?? null,
        paperWidthMm,
        columns,
        online ? 1 : 0,
        status,
        nowIso,
        nowIso,
        nowIso,
      );
    return this.getPrinter(input.id) as PrintPrinterRecord;
  }

  getPrinter(id: string): PrintPrinterRecord | null {
    const row = this.db
      .prepare(`select ${PRINTER_COLUMNS} from print_printer where id = ?`)
      .get(id) as unknown as PrinterRow | undefined;
    return row ? rowToPrinter(row) : null;
  }

  listPrinters(): PrintPrinterRecord[] {
    const rows = this.db
      .prepare(`select ${PRINTER_COLUMNS} from print_printer order by created_at asc, id asc`)
      .all() as unknown as PrinterRow[];
    return rows.map(rowToPrinter);
  }

  setPrinterStatus(id: string, status: string, lastError: string | null = null): void {
    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `update print_printer set status = ?, last_error = ?, last_seen_at = ?, updated_at = ?
         where id = ?`,
      )
      .run(status, lastError, nowIso, nowIso, id);
  }

  enqueuePrintJob(input: EnqueuePrintJobInput): EnqueuePrintJobResult {
    const now = input.now ?? new Date();
    const nowIso = now.toISOString();
    const key = input.idempotencyKey?.trim() || `print_${randomUUID().replaceAll("-", "")}`;
    const metadata = input.metadata ?? {};
    const lines = [...input.lines];
    const documentKind = input.documentKind ?? "raw";
    const printerVendor = input.printerVendor ?? "epson";
    const contentBase64 = input.contentBase64 ?? null;
    const payloadHash = sha256Payload({
      title: input.title,
      lines,
      metadata,
      documentKind,
      printerVendor,
      contentBase64,
    });
    const existing = this.getPrintJobByIdempotencyKey(key);
    if (existing) {
      if (existing.payloadHash !== payloadHash) {
        throw new PrintIdempotencyConflictError(key, existing);
      }
      return { job: existing, duplicate: true };
    }
    const id = stableId("prj", key);
    const maxAttempts = Math.max(1, Math.floor(input.maxAttempts ?? DEFAULT_SYNC_MAX_ATTEMPTS));
    this.db
      .prepare(
        `insert into print_job
           (id, idempotency_key, printer_id, station, title, lines, metadata, payload_hash,
            document_kind, printer_vendor, content_base64, status, attempts, max_attempts,
            last_error, next_attempt_at, output_path, response, created_at, updated_at, printed_at,
            dead_lettered_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', 0, ?, null, ?, null, null, ?, ?, null, null)`,
      )
      .run(
        id,
        key,
        input.printerId,
        input.station ?? null,
        input.title,
        JSON.stringify(lines),
        JSON.stringify(metadata),
        payloadHash,
        documentKind,
        printerVendor,
        contentBase64,
        maxAttempts,
        nowIso,
        nowIso,
        nowIso,
      );
    return { job: this.getPrintJob(id) as PrintJobRecord, duplicate: false };
  }

  getPrintJob(id: string): PrintJobRecord | null {
    const row = this.db
      .prepare(`select ${PRINT_JOB_COLUMNS} from print_job where id = ?`)
      .get(id) as unknown as PrintJobRow | undefined;
    return row ? rowToPrintJob(row) : null;
  }

  getPrintJobByIdempotencyKey(key: string): PrintJobRecord | null {
    const row = this.db
      .prepare(`select ${PRINT_JOB_COLUMNS} from print_job where idempotency_key = ?`)
      .get(key) as unknown as PrintJobRow | undefined;
    return row ? rowToPrintJob(row) : null;
  }

  listPrintJobs(
    options: {
      status?: PrintJobStatus | undefined;
      printerId?: string | undefined;
      limit?: number | undefined;
    } = {},
  ): PrintJobRecord[] {
    const params: unknown[] = [];
    const filters: string[] = [];
    if (options.status) {
      filters.push("status = ?");
      params.push(options.status);
    }
    if (options.printerId) {
      filters.push("printer_id = ?");
      params.push(options.printerId);
    }
    const where = filters.length > 0 ? `where ${filters.join(" and ")}` : "";
    const limit = Math.min(Math.max(Math.floor(options.limit ?? 100), 1), 500);
    params.push(limit);
    const rows = this.db
      .prepare(
        `select ${PRINT_JOB_COLUMNS}
         from print_job ${where}
         order by created_at asc, id asc
         limit ?`,
      )
      .all(...(params as never[])) as unknown as PrintJobRow[];
    return rows.map(rowToPrintJob);
  }

  listDuePrintJobs(
    now: Date = new Date(),
    limit = 25,
    printerId?: string | null,
  ): PrintJobRecord[] {
    const nowIso = now.toISOString();
    const max = Math.min(Math.max(Math.floor(limit), 1), 100);
    const params: unknown[] = [nowIso];
    let printerClause = "";
    if (printerId) {
      printerClause = "and printer_id = ?";
      params.push(printerId);
    }
    params.push(max);
    const rows = this.db
      .prepare(
        `select ${PRINT_JOB_COLUMNS}
         from print_job
         where status in ('queued', 'failed')
           and (next_attempt_at is null or next_attempt_at <= ?)
           ${printerClause}
         order by created_at asc, id asc
         limit ?`,
      )
      .all(...(params as never[])) as unknown as PrintJobRow[];
    return rows.map(rowToPrintJob);
  }

  claimPrintJob(id: string, now: Date = new Date()): PrintJobRecord | null {
    const result = this.db
      .prepare(
        `update print_job set status = 'printing', updated_at = ?
         where id = ? and status in ('queued', 'failed')`,
      )
      .run(now.toISOString(), id);
    return Number(result.changes) > 0 ? this.getPrintJob(id) : null;
  }

  completePrintJob(
    id: string,
    input: { outputPath?: string | null; response?: Record<string, unknown>; now?: Date },
  ): PrintJobRecord | null {
    const nowIso = (input.now ?? new Date()).toISOString();
    this.db
      .prepare(
        `update print_job
         set status = 'printed', attempts = attempts + 1, last_error = null,
             next_attempt_at = null, output_path = ?, response = ?, printed_at = ?,
             dead_lettered_at = null, updated_at = ?
         where id = ?`,
      )
      .run(input.outputPath ?? null, JSON.stringify(input.response ?? {}), nowIso, nowIso, id);
    return this.getPrintJob(id);
  }

  failPrintJob(id: string, error: string, now: Date = new Date()): PrintJobRecord | null {
    const job = this.getPrintJob(id);
    if (!job) {
      return null;
    }
    const attempts = job.attempts + 1;
    const outcome = outboxFailureOutcome({ attempts, maxAttempts: job.maxAttempts, now });
    const nowIso = now.toISOString();
    this.db
      .prepare(
        `update print_job
         set status = ?, attempts = ?, last_error = ?, next_attempt_at = ?,
             dead_lettered_at = ?, updated_at = ?
         where id = ?`,
      )
      .run(
        outcome.status,
        attempts,
        error.slice(0, 240),
        outcome.nextAttemptAt,
        outcome.deadLettered ? nowIso : null,
        nowIso,
        id,
      );
    return this.getPrintJob(id);
  }

  recoverInterruptedPrintJobs(now: Date = new Date()): number {
    const rows = this.db
      .prepare("select id from print_job where status = 'printing'")
      .all() as unknown as Array<{ id: string }>;
    for (const row of rows) {
      this.failPrintJob(row.id, "hub_restart_interrupted", now);
    }
    return rows.length;
  }

  retryPrintJob(id: string, now: Date = new Date()): PrintJobRecord | null {
    const nowIso = now.toISOString();
    const result = this.db
      .prepare(
        `update print_job
         set status = 'queued', attempts = 0, last_error = null, next_attempt_at = ?,
             dead_lettered_at = null, updated_at = ?
         where id = ? and status in ('failed', 'dlq')`,
      )
      .run(nowIso, nowIso, id);
    return Number(result.changes) > 0 ? this.getPrintJob(id) : null;
  }

  printCounts(now: Date = new Date(), printerId?: string | null): PrintCounts {
    const params: unknown[] = [];
    const filter = printerId ? "where printer_id = ?" : "";
    if (printerId) {
      params.push(printerId);
    }
    const rows = this.db
      .prepare(`select status, count(*) as count from print_job ${filter} group by status`)
      .all(...(params as never[])) as Array<{ status: string; count: number }>;
    const counts: PrintCounts = {
      total: 0,
      queued: 0,
      printing: 0,
      printed: 0,
      failed: 0,
      dlq: 0,
      cancelled: 0,
      due: 0,
      lastError: null,
      lastPrintedAt: null,
      oldestQueuedAt: null,
    };
    for (const row of rows) {
      const count = Number(row.count);
      counts.total += count;
      if (row.status in counts) {
        (counts as unknown as Record<string, number>)[row.status] = count;
      }
    }
    const nowIso = now.toISOString();
    const dueRow = this.db
      .prepare(
        `select count(*) as count from print_job
         where status in ('queued', 'failed')
           and (next_attempt_at is null or next_attempt_at <= ?)
           ${printerId ? "and printer_id = ?" : ""}`,
      )
      .get(...([nowIso, ...(printerId ? [printerId] : [])] as never[])) as
      | { count: number }
      | undefined;
    counts.due = Number(dueRow?.count ?? 0);
    const errorRow = this.db
      .prepare(
        `select last_error from print_job
         where last_error is not null and status in ('failed', 'dlq')
           ${printerId ? "and printer_id = ?" : ""}
         order by updated_at desc, id desc limit 1`,
      )
      .get(...((printerId ? [printerId] : []) as never[])) as { last_error: string } | undefined;
    counts.lastError = errorRow?.last_error ?? null;
    const printedRow = this.db
      .prepare(`select max(printed_at) as latest from print_job ${filter}`)
      .get(...(params as never[])) as { latest: string | null } | undefined;
    counts.lastPrintedAt = printedRow?.latest ?? null;
    const oldestRow = this.db
      .prepare(
        `select min(created_at) as oldest from print_job
         where status in ('queued', 'failed', 'printing')
           ${printerId ? "and printer_id = ?" : ""}`,
      )
      .get(...((printerId ? [printerId] : []) as never[])) as { oldest: string | null } | undefined;
    counts.oldestQueuedAt = oldestRow?.oldest ?? null;
    return counts;
  }

  /** Active print alerts derived from retryable/DLQ jobs and offline printers. */
  listPrintAlerts(limit = 50): PrintAlertRecord[] {
    const printers = new Map(this.listPrinters().map((printer) => [printer.id, printer]));
    const alerts: PrintAlertRecord[] = [];
    const rows = this.db
      .prepare(
        `select ${PRINT_JOB_COLUMNS}
         from print_job
         where status in ('failed', 'dlq')
         order by updated_at desc, id desc
         limit ?`,
      )
      .all(Math.min(Math.max(Math.floor(limit), 1), 500)) as unknown as PrintJobRow[];
    for (const row of rows) {
      const job = rowToPrintJob(row);
      const printer = printers.get(job.printerId) ?? null;
      alerts.push({
        id: `alert_job_${job.id}`,
        severity: job.status === "dlq" ? "critical" : "warning",
        code: job.status === "dlq" ? "print_job_dlq" : "print_job_failed",
        printerId: job.printerId,
        printerName: printer?.name ?? null,
        station: job.station,
        jobId: job.id,
        attempts: job.attempts,
        nextAttemptAt: job.nextAttemptAt,
        error: job.lastError,
        createdAt: job.updatedAt,
      });
    }
    for (const printer of printers.values()) {
      if (!printer.online || printer.mode === "disabled") {
        alerts.push({
          id: `alert_printer_${printer.id}`,
          severity: "warning",
          code: "printer_offline",
          printerId: printer.id,
          printerName: printer.name,
          station: printer.station,
          jobId: null,
          attempts: null,
          nextAttemptAt: null,
          error: printer.lastError ?? "printer_offline",
          createdAt: printer.updatedAt,
        });
      }
    }
    return alerts.slice(0, limit);
  }
}

function quoted(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

export { IdempotencyConflictError };
