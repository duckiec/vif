/**
 * Pure offline-first sync rules shared by the API, Venue Hub/local SQLite
 * tooling, web/tablet clients, and tests (`pnpm test -- sync`). Kept
 * browser-safe so browser apps can import `@vif/domain/sync` directly.
 *
 * Contracts (PLAN.md 3.5 / 6.11, AT-SYNC-01..12):
 * - Local writes carry an idempotency key and payload hash.
 * - Reservations, payments, and fiscal documents are server-authoritative and
 *   never accepted into a client offline outbox.
 * - Failed jobs retry with exponential backoff, then move to a DLQ.
 * - Table state resolves per field with last-write-wins.
 */

export const SYNC_UI_STATES = ["online", "syncing", "offline", "conflict"] as const;
export type SyncUiState = (typeof SYNC_UI_STATES)[number];

export const SYNC_OUTBOX_STATUSES = [
  "pending",
  "sending",
  "synced",
  "failed",
  "rejected",
  "conflict",
  "blocked",
  "dlq",
] as const;
export type SyncOutboxStatus = (typeof SYNC_OUTBOX_STATUSES)[number];

export const SYNC_CONFLICT_RESOLUTIONS = ["keep_remote", "keep_local", "dismissed"] as const;
export type SyncConflictResolution = (typeof SYNC_CONFLICT_RESOLUTIONS)[number];

export const SERVER_AUTHORITATIVE_DOMAINS = ["reservation", "payment", "fiscal"] as const;
export type ServerAuthoritativeDomain = (typeof SERVER_AUTHORITATIVE_DOMAINS)[number];

export const CLIENT_SYNC_EVENT_TYPES = [
  "order.send",
  "table.seat",
  "table.field_update",
  "item86.mark",
  "item86.restore",
] as const;
export type ClientSyncEventType = (typeof CLIENT_SYNC_EVENT_TYPES)[number];

/** Durable outbox keys accepted from an offline client or hub. */
export const SYNC_IDEMPOTENCY_KEY_MIN_LENGTH = 8;
export const SYNC_IDEMPOTENCY_KEY_MAX_LENGTH = 200;

/** Retry/backoff defaults (AT-SYNC-09): 1s, 2s, 4s, 8s, 16s then DLQ. */
export const DEFAULT_SYNC_MAX_ATTEMPTS = 6;
export const DEFAULT_RETRY_BASE_MS = 1_000;
export const DEFAULT_RETRY_MAX_MS = 5 * 60 * 1_000;

/** Maximum future clock skew accepted before clamping to server time. */
export const MAX_CLOCK_SKEW_MS = 60_000;

function normalizeToken(value: string): string {
  return value.trim().toLowerCase().replaceAll("-", "_").replaceAll(":", ".").replaceAll("/", ".");
}

/**
 * Classifies an event/aggregate into a server-authoritative domain.
 * Payments, fiscal documents, and reservations may only be mutated by the
 * cloud API while online; they are blocked from offline outboxes.
 */
export function classifyServerAuthoritativeDomain(
  aggregateType: string,
  eventType: string,
): ServerAuthoritativeDomain | null {
  const aggregate = normalizeToken(aggregateType);
  const event = normalizeToken(eventType);
  const aggregateRoot = aggregate.split(".")[0] ?? aggregate;
  const eventRoot = event.split(".")[0] ?? event;

  if (
    aggregateRoot === "payment" ||
    aggregateRoot === "payments" ||
    aggregateRoot === "refund" ||
    aggregateRoot === "refunds" ||
    eventRoot === "payment" ||
    eventRoot === "refund" ||
    event.startsWith("payment.") ||
    event.startsWith("refund.")
  ) {
    return "payment";
  }

  if (
    aggregateRoot === "fiscal_document" ||
    aggregateRoot === "fiscal" ||
    aggregateRoot === "fiscal_documents" ||
    eventRoot === "fiscal" ||
    event.startsWith("fiscal.")
  ) {
    return "fiscal";
  }

  if (
    aggregateRoot === "reservation" ||
    aggregateRoot === "reservations" ||
    eventRoot === "reservation" ||
    event.startsWith("reservation.")
  ) {
    return "reservation";
  }

  return null;
}

export interface OfflinePolicy {
  /** `allow` queues locally; `block` refuses with a server-authoritative reason. */
  mode: "allow" | "block";
  domain: ServerAuthoritativeDomain | null;
  reason: "server_authoritative" | null;
}

/** Rule used by client outboxes and by the API push endpoint. */
export function syncOfflinePolicy(aggregateType: string, eventType: string): OfflinePolicy {
  const domain = classifyServerAuthoritativeDomain(aggregateType, eventType);
  if (domain) {
    return { mode: "block", domain, reason: "server_authoritative" };
  }
  return { mode: "allow", domain: null, reason: null };
}

export function canQueueOffline(aggregateType: string, eventType: string): boolean {
  return syncOfflinePolicy(aggregateType, eventType).mode === "allow";
}

export function isClientSyncEventType(value: unknown): value is ClientSyncEventType {
  return (
    typeof value === "string" && (CLIENT_SYNC_EVENT_TYPES as ReadonlyArray<string>).includes(value)
  );
}

export function isSyncConflictResolution(value: unknown): value is SyncConflictResolution {
  return (
    typeof value === "string" &&
    (SYNC_CONFLICT_RESOLUTIONS as ReadonlyArray<string>).includes(value)
  );
}

export function isSyncOutboxStatus(value: unknown): value is SyncOutboxStatus {
  return (
    typeof value === "string" && (SYNC_OUTBOX_STATUSES as ReadonlyArray<string>).includes(value)
  );
}

/** Deterministic JSON (sorted object keys) shared with payload hashing. */
export function stablePayloadStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stablePayloadStringify(entry)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${stablePayloadStringify(record[key])}`)
    .join(",")}}`;
}

/** Exponential backoff for the Nth failed attempt (1-based). */
export function retryDelayMs(
  attempt: number,
  options: { baseMs?: number; maxMs?: number } = {},
): number {
  const baseMs = Math.max(1, Math.floor(options.baseMs ?? DEFAULT_RETRY_BASE_MS));
  const maxMs = Math.max(baseMs, Math.floor(options.maxMs ?? DEFAULT_RETRY_MAX_MS));
  const safeAttempt = Math.max(1, Math.floor(attempt));
  return Math.min(maxMs, baseMs * 2 ** Math.min(safeAttempt - 1, 20));
}

export interface OutboxFailureOutcome {
  status: Extract<SyncOutboxStatus, "failed" | "dlq">;
  attempts: number;
  maxAttempts: number;
  deadLettered: boolean;
  delayMs: number;
  nextAttemptAt: string | null;
}

/**
 * Applies the retry policy after a failed delivery attempt. Once the attempt
 * count reaches `maxAttempts` the row moves to the dead-letter queue (`dlq`)
 * with no further retry scheduled and an alert is expected.
 */
export function outboxFailureOutcome(input: {
  attempts: number;
  maxAttempts?: number;
  now?: Date | number | string;
  baseMs?: number;
  maxMs?: number;
}): OutboxFailureOutcome {
  const maxAttempts = Math.max(1, Math.floor(input.maxAttempts ?? DEFAULT_SYNC_MAX_ATTEMPTS));
  const attempts = Math.min(maxAttempts, Math.max(1, Math.floor(input.attempts)));
  const nowMs =
    input.now instanceof Date
      ? input.now.getTime()
      : typeof input.now === "number"
        ? input.now
        : input.now
          ? Date.parse(input.now)
          : Date.now();
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  if (attempts >= maxAttempts) {
    return {
      status: "dlq",
      attempts,
      maxAttempts,
      deadLettered: true,
      delayMs: 0,
      nextAttemptAt: null,
    };
  }
  const delayMs = retryDelayMs(attempts, {
    ...(input.baseMs !== undefined ? { baseMs: input.baseMs } : {}),
    ...(input.maxMs !== undefined ? { maxMs: input.maxMs } : {}),
  });
  return {
    status: "failed",
    attempts,
    maxAttempts,
    deadLettered: false,
    delayMs,
    nextAttemptAt: new Date(safeNow + delayMs).toISOString(),
  };
}

export function isRetryableOutboxStatus(status: SyncOutboxStatus): boolean {
  return status === "pending" || status === "failed";
}

/**
 * Single global SyncPill state. Offline is calm and takes priority; an open
 * conflict is surfaced whenever the venue is connected.
 */
export function deriveSyncUiState(input: {
  online: boolean;
  syncing?: boolean;
  pendingCount?: number;
  conflictCount?: number;
}): SyncUiState {
  if (!input.online) {
    return "offline";
  }
  if ((input.conflictCount ?? 0) > 0) {
    return "conflict";
  }
  if (input.syncing === true || (input.pendingCount ?? 0) > 0) {
    return "syncing";
  }
  return "online";
}

export interface TableFieldStamp<T = unknown> {
  value: T;
  updatedAt: string;
  deviceId?: string | null;
}

export interface FieldLwwResult<T = unknown> {
  winner: "local" | "incoming";
  value: T;
  conflict: boolean;
  reason: "initial" | "newer" | "older" | "skew_clamped" | "invalid_timestamp" | "tie";
}

function parseStampMs(value: string | null | undefined): number | null {
  if (typeof value !== "string" || value.trim().length === 0) {
    return null;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Per-field last-write-wins for table state. Future timestamps are clamped to
 * server time (AT-CHAOS-09 clock skew), equal timestamps keep the server/local
 * value, and a losing update whose value differs is surfaced as a conflict.
 * Values compare through deterministic JSON so objects resolve reliably.
 */
export function resolveTableFieldLww<T>(
  local: TableFieldStamp<T> | null | undefined,
  incoming: TableFieldStamp<T>,
  nowMs: number = Date.now(),
): FieldLwwResult<T> {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const rawIncoming = parseStampMs(incoming.updatedAt);
  if (!local) {
    return {
      winner: "incoming",
      value: incoming.value,
      conflict: false,
      reason: "initial",
    };
  }
  const localMs = parseStampMs(local.updatedAt);
  if (rawIncoming === null || localMs === null) {
    return {
      winner: "local",
      value: local.value,
      conflict: stablePayloadStringify(local.value) !== stablePayloadStringify(incoming.value),
      reason: "invalid_timestamp",
    };
  }
  const clampedIncoming = Math.min(rawIncoming, safeNow);
  const clampedLocal = Math.min(localMs, safeNow);
  const valuesDiffer =
    stablePayloadStringify(local.value) !== stablePayloadStringify(incoming.value);

  if (clampedIncoming > clampedLocal) {
    return {
      winner: "incoming",
      value: incoming.value,
      conflict: false,
      reason: rawIncoming > safeNow ? "skew_clamped" : "newer",
    };
  }
  if (clampedIncoming < clampedLocal) {
    return {
      winner: "local",
      value: local.value,
      conflict: valuesDiffer,
      reason: "older",
    };
  }
  return {
    winner: "local",
    value: local.value,
    conflict: valuesDiffer,
    reason: "tie",
  };
}

/** Ensures elapsed timers never render negative under client clock skew. */
export function nonNegativeElapsedMs(startIso: string, nowMs: number): number {
  const startMs = parseStampMs(startIso);
  if (startMs === null || !Number.isFinite(nowMs)) {
    return 0;
  }
  return Math.max(0, nowMs - startMs);
}

export interface SyncOutboxEntryShape {
  idempotencyKey: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  payloadHash?: string;
}

/** Lightweight structural check shared by local stores/client queues. */
export function isValidOutboxEntry(value: unknown): value is SyncOutboxEntryShape {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.idempotencyKey === "string" &&
    entry.idempotencyKey.trim().length >= SYNC_IDEMPOTENCY_KEY_MIN_LENGTH &&
    entry.idempotencyKey.trim().length <= SYNC_IDEMPOTENCY_KEY_MAX_LENGTH &&
    typeof entry.aggregateType === "string" &&
    entry.aggregateType.trim().length > 0 &&
    typeof entry.aggregateId === "string" &&
    entry.aggregateId.trim().length > 0 &&
    typeof entry.eventType === "string" &&
    entry.eventType.trim().length > 0 &&
    typeof entry.payload === "object" &&
    entry.payload !== null &&
    !Array.isArray(entry.payload) &&
    (entry.payloadHash === undefined || typeof entry.payloadHash === "string")
  );
}

export function payloadHashesEqual(
  expected: string | null | undefined,
  actual: string | null | undefined,
): boolean {
  if (!expected || !actual) {
    return true;
  }
  return expected.trim().toLowerCase() === actual.trim().toLowerCase();
}
