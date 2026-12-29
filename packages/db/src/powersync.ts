import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  DEFAULT_SYNC_MAX_ATTEMPTS,
  outboxFailureOutcome,
  type ServerAuthoritativeDomain,
  type SyncOutboxStatus,
  stablePayloadStringify,
  syncOfflinePolicy,
} from "@vif/domain";

/**
 * PowerSync-compatible local schema and durable SQLite outbox (STEP-019).
 *
 * The Venue Hub/offline clients mirror the venue working set into SQLite while
 * the WAN is down. PowerSync owns uploads once the hub appliance ships in
 * STEP-020; this module defines the schema contract, the local DDL, and the
 * outbox/idempotency/backoff/DLQ store that replay and chaos tests exercise.
 */

export const POWERSYNC_SCHEMA_VERSION = 1;

export interface PowerSyncTableDefinition {
  name: string;
  primaryKey: string;
  columns: ReadonlyArray<string>;
  readOnly?: boolean;
}

/**
 * Synced tables and columns exposed to clients. Server-authoritative tables
 * (`reservation`, `payment`, `fiscal_document`) are read-only mirrors; offline
 * writes to them are blocked by `syncOfflinePolicy` before reaching SQLite.
 */
export const POWERSYNC_SCHEMA: ReadonlyArray<PowerSyncTableDefinition> = [
  {
    name: "venue",
    primaryKey: "id",
    columns: ["id", "name", "timezone", "currency"],
    readOnly: true,
  },
  {
    name: "table",
    primaryKey: "id",
    columns: [
      "id",
      "venue_id",
      "floor_id",
      "section_id",
      "label",
      "seats",
      "status",
      "block_reason",
      "updated_at",
    ],
  },
  {
    name: "table_session",
    primaryKey: "id",
    columns: [
      "id",
      "venue_id",
      "table_id",
      "guest_id",
      "covers",
      "server_id",
      "status",
      "opened_at",
      "closed_at",
    ],
  },
  {
    name: "menu_item",
    primaryKey: "id",
    columns: [
      "id",
      "venue_id",
      "category_id",
      "name_fr",
      "name_en",
      "price_cents",
      "available",
      "deleted_at",
    ],
    readOnly: true,
  },
  {
    name: "item_86",
    primaryKey: "id",
    columns: [
      "id",
      "venue_id",
      "menu_item_id",
      "batch_id",
      "scope",
      "ingredient_key",
      "reason",
      "started_at",
      "ended_at",
    ],
  },
  {
    name: "order",
    primaryKey: "id",
    columns: ["id", "venue_id", "table_session_id", "server_id", "status", "channel", "opened_at"],
  },
  {
    name: "order_item",
    primaryKey: "id",
    columns: [
      "id",
      "venue_id",
      "order_id",
      "order_send_id",
      "menu_item_id",
      "seat",
      "course",
      "qty",
      "status",
      "price_cents",
    ],
  },
  {
    name: "kds_ticket",
    primaryKey: "id",
    columns: ["id", "venue_id", "order_id", "station", "course", "status", "fired_at", "bumped_at"],
  },
  {
    name: "kds_ticket_item",
    primaryKey: "id",
    columns: ["id", "venue_id", "ticket_id", "order_item_id", "status", "notes"],
  },
  {
    name: "reservation",
    primaryKey: "id",
    columns: [
      "id",
      "venue_id",
      "guest_id",
      "party_size",
      "start_at",
      "duration_min",
      "status",
      "table_id",
    ],
    readOnly: true,
  },
  {
    name: "payment",
    primaryKey: "id",
    columns: ["id", "venue_id", "check_id", "amount_cents", "tip_cents", "status"],
    readOnly: true,
  },
  {
    name: "fiscal_document",
    primaryKey: "id",
    columns: [
      "id",
      "venue_id",
      "provider",
      "document_type",
      "external_id",
      "amount_cents",
      "created_at",
    ],
    readOnly: true,
  },
] as const;

function sqliteColumnType(column: string): string {
  if (
    column.endsWith("_cents") ||
    column === "seats" ||
    column === "covers" ||
    column === "qty" ||
    column === "seat" ||
    column === "party_size" ||
    column === "duration_min"
  ) {
    return "INTEGER";
  }
  return "TEXT";
}

function quoted(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

/** DDL for the local SQLite mirror and durable outbox/conflict tables. */
export const POWERSYNC_SQLITE_DDL: string = [
  ...POWERSYNC_SCHEMA.map((table) => {
    const columns = table.columns
      .map(
        (column) =>
          `${quoted(column)} ${column === table.primaryKey ? "TEXT PRIMARY KEY NOT NULL" : `${sqliteColumnType(column)}${column === "venue_id" ? " NOT NULL" : ""}`}`,
      )
      .join(",\n  ");
    return `CREATE TABLE IF NOT EXISTS ${quoted(table.name)} (\n  ${columns}\n);`;
  }),
  `CREATE TABLE IF NOT EXISTS "local_sync_outbox" (
  id TEXT PRIMARY KEY NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  aggregate_type TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 6,
  last_error TEXT,
  next_attempt_at TEXT,
  response TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  synced_at TEXT,
  dead_lettered_at TEXT
);`,
  `CREATE INDEX IF NOT EXISTS "local_sync_outbox_due_idx"
  ON "local_sync_outbox" ("status", "next_attempt_at");`,
  `CREATE TABLE IF NOT EXISTS "local_sync_conflict" (
  id TEXT PRIMARY KEY NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  local_value TEXT NOT NULL,
  remote_value TEXT NOT NULL,
  resolution TEXT,
  resolution_note TEXT,
  created_at TEXT NOT NULL,
  resolved_at TEXT
);`,
  `CREATE TABLE IF NOT EXISTS "local_sync_meta" (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);`,
].join("\n\n");

export interface LocalOutboxInput {
  idempotencyKey: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt?: string;
  maxAttempts?: number;
}

export interface LocalOutboxRecord {
  id: string;
  idempotencyKey: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  payloadHash: string;
  status: SyncOutboxStatus;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  nextAttemptAt: string | null;
  response: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
  syncedAt: string | null;
  deadLetteredAt: string | null;
}

export type EnqueueOutboxResult =
  | { queued: true; entry: LocalOutboxRecord; duplicate: boolean }
  | {
      queued: false;
      blocked: true;
      domain: ServerAuthoritativeDomain;
      reason: "server_authoritative";
    };

export interface LocalSyncCounts {
  total: number;
  pending: number;
  failed: number;
  synced: number;
  dlq: number;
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

export class IdempotencyConflictError extends Error {
  constructor(key: string) {
    super(`Idempotency key "${key}" was already queued with a different payload.`);
    this.name = "IdempotencyConflictError";
  }
}

export function sha256Payload(payload: Record<string, unknown>): string {
  return createHash("sha256").update(stablePayloadStringify(payload)).digest("hex");
}

function parseJsonRecord(raw: string | null): Record<string, unknown> | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function rowToRecord(row: OutboxRow): LocalOutboxRecord {
  return {
    id: row.id,
    idempotencyKey: row.idempotency_key,
    aggregateType: row.aggregate_type,
    aggregateId: row.aggregate_id,
    eventType: row.event_type,
    payload: parseJsonRecord(row.payload) ?? {},
    payloadHash: row.payload_hash,
    status: row.status as SyncOutboxStatus,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    lastError: row.last_error,
    nextAttemptAt: row.next_attempt_at,
    response: parseJsonRecord(row.response),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    syncedAt: row.synced_at,
    deadLetteredAt: row.dead_lettered_at,
  };
}

function outboxId(key: string): string {
  return `lob_${createHash("sha256").update(key).digest("hex").slice(0, 20)}`;
}

/**
 * SQLite-backed local outbox used by offline replay/chaos tests and by the
 * future Venue Hub sync agent. Writes are durable before any upload attempt.
 */
export class LocalSyncStore {
  private readonly db: DatabaseSync;

  constructor(path = ":memory:") {
    this.db = new DatabaseSync(path);
    this.initialize();
  }

  initialize(): void {
    this.db.exec(POWERSYNC_SQLITE_DDL);
    this.db
      .prepare(
        `insert into local_sync_meta (key, value) values ('schema_version', ?)
         on conflict (key) do update set value = excluded.value`,
      )
      .run(String(POWERSYNC_SCHEMA_VERSION));
  }

  close(): void {
    this.db.close();
  }

  rawDatabase(): DatabaseSync {
    return this.db;
  }

  enqueue(input: LocalOutboxInput, now: Date = new Date()): EnqueueOutboxResult {
    const policy = syncOfflinePolicy(input.aggregateType, input.eventType);
    if (policy.mode === "block" && policy.domain) {
      return {
        queued: false,
        blocked: true,
        domain: policy.domain,
        reason: "server_authoritative",
      };
    }
    const payloadHash = sha256Payload(input.payload);
    const existing = this.getByIdempotencyKey(input.idempotencyKey);
    if (existing) {
      if (existing.payloadHash !== payloadHash) {
        throw new IdempotencyConflictError(input.idempotencyKey);
      }
      return { queued: true, entry: existing, duplicate: true };
    }
    const timestamp = now.toISOString();
    const maxAttempts = Math.max(1, Math.floor(input.maxAttempts ?? DEFAULT_SYNC_MAX_ATTEMPTS));
    const id = outboxId(input.idempotencyKey);
    this.db
      .prepare(
        `insert into local_sync_outbox
           (id, idempotency_key, aggregate_type, aggregate_id, event_type, payload, payload_hash,
            status, attempts, max_attempts, last_error, next_attempt_at, response, created_at,
            updated_at, synced_at, dead_lettered_at)
         values (?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, null, ?, null, ?, ?, null, null)`,
      )
      .run(
        id,
        input.idempotencyKey,
        input.aggregateType,
        input.aggregateId,
        input.eventType,
        JSON.stringify(input.payload),
        payloadHash,
        maxAttempts,
        input.createdAt ?? timestamp,
        input.createdAt ?? timestamp,
        timestamp,
      );
    return {
      queued: true,
      entry: this.getByIdempotencyKey(input.idempotencyKey) as LocalOutboxRecord,
      duplicate: false,
    };
  }

  getByIdempotencyKey(key: string): LocalOutboxRecord | null {
    const row = this.db
      .prepare("select * from local_sync_outbox where idempotency_key = ?")
      .get(key) as OutboxRow | undefined;
    return row ? rowToRecord(row) : null;
  }

  listAll(): LocalOutboxRecord[] {
    const rows = this.db
      .prepare("select * from local_sync_outbox order by created_at asc, id asc")
      .all() as unknown as OutboxRow[];
    return rows.map(rowToRecord);
  }

  /** Pending/failed rows whose backoff elapsed (or never failed). */
  listDue(now: Date = new Date()): LocalOutboxRecord[] {
    const nowIso = now.toISOString();
    const rows = this.db
      .prepare(
        `select * from local_sync_outbox
         where status in ('pending', 'failed')
           and (next_attempt_at is null or next_attempt_at <= ?)
         order by created_at asc, id asc`,
      )
      .all(nowIso) as unknown as OutboxRow[];
    return rows.map(rowToRecord);
  }

  markSynced(key: string, response: Record<string, unknown> = {}, now: Date = new Date()): void {
    const timestamp = now.toISOString();
    this.db
      .prepare(
        `update local_sync_outbox
         set status = 'synced', response = ?, last_error = null, next_attempt_at = null,
             synced_at = ?, updated_at = ?
         where idempotency_key = ?`,
      )
      .run(JSON.stringify(response), timestamp, timestamp, key);
  }

  markRejected(
    key: string,
    error: string,
    response: Record<string, unknown> = {},
    now: Date = new Date(),
  ): void {
    const timestamp = now.toISOString();
    this.db
      .prepare(
        `update local_sync_outbox
         set status = 'rejected', response = ?, last_error = ?, next_attempt_at = null,
             updated_at = ?
         where idempotency_key = ?`,
      )
      .run(JSON.stringify(response), error, timestamp, key);
  }

  markConflict(
    key: string,
    error: string,
    response: Record<string, unknown> = {},
    now: Date = new Date(),
  ): void {
    const timestamp = now.toISOString();
    this.db
      .prepare(
        `update local_sync_outbox
         set status = 'conflict', response = ?, last_error = ?, next_attempt_at = null,
             updated_at = ?
         where idempotency_key = ?`,
      )
      .run(JSON.stringify(response), error, timestamp, key);
  }

  markBlocked(
    key: string,
    error: string,
    response: Record<string, unknown> = {},
    now: Date = new Date(),
  ): void {
    const timestamp = now.toISOString();
    this.db
      .prepare(
        `update local_sync_outbox
         set status = 'blocked', response = ?, last_error = ?, next_attempt_at = null,
             updated_at = ?
         where idempotency_key = ?`,
      )
      .run(JSON.stringify(response), error, timestamp, key);
  }

  markDeadLetter(
    key: string,
    error: string,
    response: Record<string, unknown> = {},
    now: Date = new Date(),
  ): void {
    const timestamp = now.toISOString();
    this.db
      .prepare(
        `update local_sync_outbox
         set status = 'dlq', response = ?, last_error = ?, next_attempt_at = null,
             dead_lettered_at = ?, updated_at = ?
         where idempotency_key = ?`,
      )
      .run(JSON.stringify(response), error, timestamp, timestamp, key);
  }

  /** Resets failed, rejected, or DLQ rows for a manual retry. */
  resetForRetry(options: { idempotencyKey?: string; now?: Date } = {}): number {
    const now = options.now ?? new Date();
    const timestamp = now.toISOString();
    const result = options.idempotencyKey
      ? this.db
          .prepare(
            `update local_sync_outbox
             set status = 'pending', attempts = 0, last_error = null, next_attempt_at = ?,
                 dead_lettered_at = null, updated_at = ?
             where idempotency_key = ? and status in ('failed', 'rejected', 'dlq')`,
          )
          .run(timestamp, timestamp, options.idempotencyKey)
      : this.db
          .prepare(
            `update local_sync_outbox
             set status = 'pending', attempts = 0, last_error = null, next_attempt_at = ?,
                 dead_lettered_at = null, updated_at = ?
             where status in ('failed', 'rejected', 'dlq')`,
          )
          .run(timestamp, timestamp);
    return Number(result.changes);
  }

  /** Increments attempts and applies exponential backoff or DLQ. */
  recordFailure(key: string, error: string, now: Date = new Date()): LocalOutboxRecord | null {
    const current = this.getByIdempotencyKey(key);
    if (!current) {
      return null;
    }
    const outcome = outboxFailureOutcome({
      attempts: current.attempts + 1,
      maxAttempts: current.maxAttempts,
      now,
    });
    const timestamp = now.toISOString();
    this.db
      .prepare(
        `update local_sync_outbox
         set status = ?, attempts = ?, last_error = ?, next_attempt_at = ?,
             dead_lettered_at = ?, updated_at = ?
         where idempotency_key = ?`,
      )
      .run(
        outcome.status,
        outcome.attempts,
        error,
        outcome.nextAttemptAt,
        outcome.deadLettered ? timestamp : null,
        timestamp,
        key,
      );
    return this.getByIdempotencyKey(key);
  }

  statusCounts(): Record<string, number> {
    const rows = this.db
      .prepare("select status, count(*) as count from local_sync_outbox group by status")
      .all() as Array<{ status: string; count: number }>;
    const counts: Record<string, number> = {};
    for (const row of rows) {
      counts[row.status] = Number(row.count);
    }
    return counts;
  }

  counts(): LocalSyncCounts {
    const rows = this.statusCounts();
    const counts: LocalSyncCounts = { total: 0, pending: 0, failed: 0, synced: 0, dlq: 0 };
    for (const [status, count] of Object.entries(rows)) {
      counts.total += count;
      if (status === "pending") {
        counts.pending += count;
      } else if (status === "failed" || status === "sending") {
        counts.failed += count;
      } else if (status === "synced") {
        counts.synced += count;
      } else if (status === "dlq") {
        counts.dlq += count;
      }
    }
    return counts;
  }
}
