/**
 * Pure browser-safe sync model shared by the manager SyncPill, conflict
 * review sheet, local outbox, and tests. Mirrors `@vif/domain/sync` without
 * importing Node-only domain entry points.
 */

export const SYNC_UI_STATES = ["online", "syncing", "offline", "conflict"] as const;
export type SyncUiState = (typeof SYNC_UI_STATES)[number];

export const SYNC_CONFLICT_RESOLUTIONS = ["keep_remote", "keep_local", "dismissed"] as const;
export type SyncConflictResolution = (typeof SYNC_CONFLICT_RESOLUTIONS)[number];

export const SERVER_AUTHORITATIVE_DOMAINS = ["reservation", "payment", "fiscal"] as const;
export type ServerAuthoritativeDomain = (typeof SERVER_AUTHORITATIVE_DOMAINS)[number];

export const SYNC_LOCAL_OUTBOX_PREFIX = "vif.sync.outbox.";
export const BOARD86_LOCAL_OUTBOX_PREFIX = "vif.board86.outbox.";
export const SYNC_REFRESH_EVENT = "vif-sync-refresh";
export const SYNC_RETRY_EVENT = "vif-sync-retry";
export const SYNC_LOCAL_CHANGE_EVENT = "vif-sync-local-change";

export interface SyncStatus {
  venueId: string;
  serverTime: string;
  state: SyncUiState;
  lastSyncAt: string | null;
  pendingCount: number;
  failedCount: number;
  dlqCount: number;
  openConflicts: number;
  counts: Record<string, number>;
  capabilities: {
    offlineQueue: string[];
    serverAuthoritative: string[];
    blockedOffline: string[];
  };
  retryPolicy: {
    maxAttempts: number;
    baseMs: number;
    maxMs: number;
  };
}

export interface SyncConflict {
  id: string;
  venueId: string;
  entity: string;
  entityId: string | null;
  aggregateType: string | null;
  idempotencyKey: string | null;
  localValue: Record<string, unknown>;
  remoteValue: Record<string, unknown>;
  details: Record<string, unknown>;
  resolution: string | null;
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  open: boolean;
}

export interface SyncConflictList {
  venueId: string;
  conflicts: SyncConflict[];
  openCount: number;
}

export interface SyncLocalEntry {
  idempotencyKey: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  lastError: string | null;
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
}

export function syncLocalOutboxKey(venueId: string): string {
  return `${SYNC_LOCAL_OUTBOX_PREFIX}${venueId}`;
}

export function board86LocalOutboxKey(venueId: string): string {
  return `${BOARD86_LOCAL_OUTBOX_PREFIX}${venueId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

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

export function parseSyncStatus(value: unknown): SyncStatus | null {
  if (
    !isRecord(value) ||
    typeof value.venueId !== "string" ||
    typeof value.serverTime !== "string"
  ) {
    return null;
  }
  const state = SYNC_UI_STATES.includes(value.state as SyncUiState)
    ? (value.state as SyncUiState)
    : "online";
  const capabilities = isRecord(value.capabilities) ? value.capabilities : {};
  const retryPolicy = isRecord(value.retryPolicy) ? value.retryPolicy : {};
  const counts: Record<string, number> = {};
  if (isRecord(value.counts)) {
    for (const [key, count] of Object.entries(value.counts)) {
      if (typeof count === "number" && Number.isFinite(count)) {
        counts[key] = count;
      }
    }
  }
  return {
    venueId: value.venueId,
    serverTime: value.serverTime,
    state,
    lastSyncAt: typeof value.lastSyncAt === "string" ? value.lastSyncAt : null,
    pendingCount: typeof value.pendingCount === "number" ? value.pendingCount : 0,
    failedCount: typeof value.failedCount === "number" ? value.failedCount : 0,
    dlqCount: typeof value.dlqCount === "number" ? value.dlqCount : 0,
    openConflicts: typeof value.openConflicts === "number" ? value.openConflicts : 0,
    counts,
    capabilities: {
      offlineQueue: isStringArray(capabilities.offlineQueue) ? capabilities.offlineQueue : [],
      serverAuthoritative: isStringArray(capabilities.serverAuthoritative)
        ? capabilities.serverAuthoritative
        : [...SERVER_AUTHORITATIVE_DOMAINS],
      blockedOffline: isStringArray(capabilities.blockedOffline)
        ? capabilities.blockedOffline
        : [...SERVER_AUTHORITATIVE_DOMAINS],
    },
    retryPolicy: {
      maxAttempts: typeof retryPolicy.maxAttempts === "number" ? retryPolicy.maxAttempts : 6,
      baseMs: typeof retryPolicy.baseMs === "number" ? retryPolicy.baseMs : 1_000,
      maxMs: typeof retryPolicy.maxMs === "number" ? retryPolicy.maxMs : 300_000,
    },
  };
}

function parseConflict(value: unknown): SyncConflict | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.entity !== "string" ||
    typeof value.createdAt !== "string"
  ) {
    return null;
  }
  return {
    id: value.id,
    venueId: typeof value.venueId === "string" ? value.venueId : "",
    entity: value.entity,
    entityId: typeof value.entityId === "string" ? value.entityId : null,
    aggregateType: typeof value.aggregateType === "string" ? value.aggregateType : null,
    idempotencyKey: typeof value.idempotencyKey === "string" ? value.idempotencyKey : null,
    localValue: isRecord(value.localValue) ? value.localValue : {},
    remoteValue: isRecord(value.remoteValue) ? value.remoteValue : {},
    details: isRecord(value.details) ? value.details : {},
    resolution: typeof value.resolution === "string" ? value.resolution : null,
    resolutionNote: typeof value.resolutionNote === "string" ? value.resolutionNote : null,
    resolvedBy: typeof value.resolvedBy === "string" ? value.resolvedBy : null,
    resolvedAt: typeof value.resolvedAt === "string" ? value.resolvedAt : null,
    createdAt: value.createdAt,
    open: value.open === true,
  };
}

export function parseSyncConflictList(value: unknown): SyncConflictList | null {
  if (!isRecord(value) || !Array.isArray(value.conflicts)) {
    return null;
  }
  const conflicts = value.conflicts
    .map(parseConflict)
    .filter((conflict): conflict is SyncConflict => conflict !== null);
  return {
    venueId: typeof value.venueId === "string" ? value.venueId : "",
    conflicts,
    openCount: typeof value.openCount === "number" ? value.openCount : conflicts.length,
  };
}

export function createSyncIdempotencyKey(
  prefix = "sync",
  randomUuid: (() => string) | undefined = typeof crypto !== "undefined" &&
  typeof crypto.randomUUID === "function"
    ? () => crypto.randomUUID()
    : undefined,
): string {
  const token =
    randomUuid?.().replaceAll("-", "").slice(0, 24) ??
    `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}_${token}`;
}

export function parseStoredLocalOutbox(raw: string | null): SyncLocalEntry[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const entries: SyncLocalEntry[] = [];
    for (const item of parsed) {
      if (
        !isRecord(item) ||
        typeof item.idempotencyKey !== "string" ||
        typeof item.aggregateType !== "string" ||
        typeof item.aggregateId !== "string" ||
        typeof item.eventType !== "string" ||
        !isRecord(item.payload)
      ) {
        continue;
      }
      entries.push({
        idempotencyKey: item.idempotencyKey,
        aggregateType: item.aggregateType,
        aggregateId: item.aggregateId,
        eventType: item.eventType,
        payload: item.payload,
        createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
        attempts: typeof item.attempts === "number" ? Math.max(0, Math.floor(item.attempts)) : 0,
        lastError: typeof item.lastError === "string" ? item.lastError : null,
      });
    }
    return entries;
  } catch {
    return [];
  }
}

export function enqueueLocalSyncEntry(
  entries: ReadonlyArray<SyncLocalEntry>,
  input: {
    idempotencyKey: string;
    aggregateType: string;
    aggregateId: string;
    eventType: string;
    payload: Record<string, unknown>;
    createdAt?: string;
  },
): { entries: SyncLocalEntry[]; entry: SyncLocalEntry; duplicate: boolean } {
  const existing = entries.find((entry) => entry.idempotencyKey === input.idempotencyKey);
  if (existing) {
    return { entries: [...entries], entry: existing, duplicate: true };
  }
  const entry: SyncLocalEntry = {
    idempotencyKey: input.idempotencyKey,
    aggregateType: input.aggregateType,
    aggregateId: input.aggregateId,
    eventType: input.eventType,
    payload: input.payload,
    createdAt: input.createdAt ?? new Date().toISOString(),
    attempts: 0,
    lastError: null,
  };
  return { entries: [...entries, entry], entry, duplicate: false };
}

export function removeLocalSyncEntry(
  entries: ReadonlyArray<SyncLocalEntry>,
  idempotencyKey: string,
): SyncLocalEntry[] {
  return entries.filter((entry) => entry.idempotencyKey !== idempotencyKey);
}

export function updateLocalSyncEntry(
  entries: ReadonlyArray<SyncLocalEntry>,
  idempotencyKey: string,
  patch: Partial<Pick<SyncLocalEntry, "attempts" | "lastError">>,
): SyncLocalEntry[] {
  return entries.map((entry) =>
    entry.idempotencyKey === idempotencyKey ? { ...entry, ...patch } : entry,
  );
}

export function countLocalPendingOps(
  venueId: string,
  storage: Pick<Storage, "getItem"> | null | undefined,
): number {
  if (!storage || !venueId) {
    return 0;
  }
  let count = 0;
  try {
    const generic = parseStoredLocalOutbox(storage.getItem(syncLocalOutboxKey(venueId)));
    count += generic.length;
  } catch {
    // Storage unavailable.
  }
  try {
    const raw = storage.getItem(board86LocalOutboxKey(venueId));
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        count += parsed.length;
      }
    }
  } catch {
    // Corrupted or unavailable storage never blocks the pill.
  }
  return count;
}

export type OfflineBlockedExplanationKey =
  "blockedPayments" | "blockedFiscal" | "blockedReservations";

export function blockedOfflineExplanationKey(
  domain: ServerAuthoritativeDomain,
): OfflineBlockedExplanationKey {
  if (domain === "payment") {
    return "blockedPayments";
  }
  if (domain === "fiscal") {
    return "blockedFiscal";
  }
  return "blockedReservations";
}

export function isServerAuthoritativeDomain(value: unknown): value is ServerAuthoritativeDomain {
  return (
    typeof value === "string" &&
    (SERVER_AUTHORITATIVE_DOMAINS as ReadonlyArray<string>).includes(value)
  );
}

export function conflictTitleKey(entity: string): string {
  if (entity === "table_seat") {
    return "conflictTableSeat";
  }
  if (entity === "idempotency") {
    return "conflictIdempotency";
  }
  if (entity === "table_field") {
    return "conflictTableField";
  }
  return "conflictGeneric";
}

function stringifyValue(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value === null || value === undefined) {
    return "";
  }
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}

/** Flattens a conflict value into short data lines (never user-facing copy). */
export function summarizeConflictValue(value: Record<string, unknown>, maxLines = 6): string[] {
  const lines: string[] = [];
  for (const [key, entry] of Object.entries(value)) {
    if (entry === null || entry === undefined || entry === "") {
      continue;
    }
    let rendered = stringifyValue(entry);
    if (rendered.length > 120) {
      rendered = `${rendered.slice(0, 117)}...`;
    }
    lines.push(`${key}: ${rendered}`);
    if (lines.length >= maxLines) {
      break;
    }
  }
  return lines;
}

export function formatSyncTimestamp(iso: string | null, locale: string, timezone?: string): string {
  if (!iso) {
    return "";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  try {
    return new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
      ...(timezone ? { timeZone: timezone } : {}),
    }).format(date);
  } catch {
    return date.toISOString().slice(11, 19);
  }
}

export function totalPendingCount(status: SyncStatus | null, localPendingCount: number): number {
  return (status?.pendingCount ?? 0) + localPendingCount;
}

export function totalConflictCount(status: SyncStatus | null, conflicts: SyncConflict[]): number {
  const openFromList = conflicts.filter((conflict) => conflict.open).length;
  return Math.max(status?.openConflicts ?? 0, openFromList);
}

export function isOfflineBlockedEvent(eventType: string): boolean {
  const root = eventType
    .trim()
    .toLowerCase()
    .split(/[.:/_-]/)[0];
  return root === "payment" || root === "refund" || root === "fiscal" || root === "reservation";
}
