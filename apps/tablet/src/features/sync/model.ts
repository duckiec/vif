import type { HostBoardSnapshot } from "../host/types";
import type { OrderingSnapshot } from "../ordering/types";

/**
 * Pure tablet sync/offline model shared by the host/server hooks, Topbar, and
 * unit tests. No React Native imports.
 */

export const TABLET_SYNC_STATES = ["online", "syncing", "offline", "conflict"] as const;
export type TabletSyncState = (typeof TABLET_SYNC_STATES)[number];

export const HOST_SNAPSHOT_CACHE_PREFIX = "vif.tablet.host.snapshot.";
export const HOST_SEAT_OUTBOX_PREFIX = "vif.tablet.sync.host-outbox.";
export const ORDERING_SNAPSHOT_CACHE_PREFIX = "vif.tablet.ordering.snapshot.";

export function hostSnapshotCacheKey(venueId: string): string {
  return `${HOST_SNAPSHOT_CACHE_PREFIX}${venueId}`;
}

export function hostSeatOutboxKey(venueId: string): string {
  return `${HOST_SEAT_OUTBOX_PREFIX}${venueId}`;
}

export function orderingSnapshotCacheKey(venueId: string): string {
  return `${ORDERING_SNAPSHOT_CACHE_PREFIX}${venueId}`;
}

export interface HostOfflineSeatOp {
  idempotencyKey: string;
  tableId: string;
  tableLabel: string;
  covers: number;
  serverId: string | null;
  reservationId: string | null;
  waitlistEntryId: string | null;
  createdAt: string;
  attempts: number;
  lastError: string | null;
}

export interface TabletSyncEntry {
  idempotencyKey: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface TabletSyncPushItemResult {
  idempotencyKey: string;
  status: "applied" | "duplicate" | "conflict" | "rejected" | "blocked" | "failed" | "dlq";
  code: string | null;
  detail: string | null;
  conflictId: string | null;
  duplicate: boolean;
  attempts: number | null;
  nextAttemptAt: string | null;
  retryable: boolean;
}

export interface TabletSyncPushResponse {
  venueId: string;
  serverTime: string;
  results: TabletSyncPushItemResult[];
  pendingCount: number;
  openConflicts: number;
}

export interface TabletSyncStatus {
  venueId: string;
  serverTime: string;
  state: TabletSyncState;
  lastSyncAt: string | null;
  pendingCount: number;
  dlqCount: number;
  openConflicts: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function deriveTabletSyncState(input: {
  online: boolean;
  syncing?: boolean;
  pendingCount?: number;
  conflictCount?: number;
}): TabletSyncState {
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

export function createHostSeatIdempotencyKey(): string {
  const cryptoObj = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  const raw =
    cryptoObj?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `seat_${raw.replaceAll("-", "").slice(0, 28)}`;
}

export function createHostOfflineSeatOp(input: {
  idempotencyKey?: string;
  tableId: string;
  tableLabel: string;
  covers: number;
  serverId?: string | null;
  reservationId?: string | null;
  waitlistEntryId?: string | null;
  nowIso?: string;
}): HostOfflineSeatOp {
  return {
    idempotencyKey: input.idempotencyKey ?? createHostSeatIdempotencyKey(),
    tableId: input.tableId,
    tableLabel: input.tableLabel,
    covers: input.covers,
    serverId: input.serverId ?? null,
    reservationId: input.reservationId ?? null,
    waitlistEntryId: input.waitlistEntryId ?? null,
    createdAt: input.nowIso ?? new Date().toISOString(),
    attempts: 0,
    lastError: null,
  };
}

export function parseStoredHostOutbox(raw: string | null): HostOfflineSeatOp[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const ops: HostOfflineSeatOp[] = [];
    for (const entry of parsed) {
      if (
        !isRecord(entry) ||
        typeof entry.idempotencyKey !== "string" ||
        typeof entry.tableId !== "string" ||
        typeof entry.tableLabel !== "string" ||
        typeof entry.covers !== "number" ||
        !Number.isFinite(entry.covers)
      ) {
        continue;
      }
      ops.push({
        idempotencyKey: entry.idempotencyKey,
        tableId: entry.tableId,
        tableLabel: entry.tableLabel,
        covers: Math.max(1, Math.round(entry.covers)),
        serverId: typeof entry.serverId === "string" ? entry.serverId : null,
        reservationId: typeof entry.reservationId === "string" ? entry.reservationId : null,
        waitlistEntryId: typeof entry.waitlistEntryId === "string" ? entry.waitlistEntryId : null,
        createdAt: typeof entry.createdAt === "string" ? entry.createdAt : new Date().toISOString(),
        attempts: typeof entry.attempts === "number" ? Math.max(0, Math.floor(entry.attempts)) : 0,
        lastError: typeof entry.lastError === "string" ? entry.lastError : null,
      });
    }
    return ops;
  } catch {
    return [];
  }
}

export function enqueueHostOfflineSeat(
  ops: ReadonlyArray<HostOfflineSeatOp>,
  op: HostOfflineSeatOp,
): HostOfflineSeatOp[] {
  if (ops.some((entry) => entry.idempotencyKey === op.idempotencyKey)) {
    return [...ops];
  }
  return [...ops, op];
}

export function removeHostOfflineSeat(
  ops: ReadonlyArray<HostOfflineSeatOp>,
  idempotencyKey: string,
): HostOfflineSeatOp[] {
  return ops.filter((entry) => entry.idempotencyKey !== idempotencyKey);
}

export function updateHostOfflineSeat(
  ops: ReadonlyArray<HostOfflineSeatOp>,
  idempotencyKey: string,
  patch: Partial<Pick<HostOfflineSeatOp, "attempts" | "lastError">>,
): HostOfflineSeatOp[] {
  return ops.map((entry) =>
    entry.idempotencyKey === idempotencyKey ? { ...entry, ...patch } : entry,
  );
}

export function seatSyncEntryFromOp(op: HostOfflineSeatOp): TabletSyncEntry {
  return {
    idempotencyKey: op.idempotencyKey,
    aggregateType: "table",
    aggregateId: op.tableId,
    eventType: "table.seat",
    payload: {
      tableId: op.tableId,
      covers: op.covers,
      ...(op.serverId ? { serverId: op.serverId } : {}),
      ...(op.reservationId ? { reservationId: op.reservationId } : {}),
      ...(op.waitlistEntryId ? { waitlistEntryId: op.waitlistEntryId } : {}),
    },
    createdAt: op.createdAt,
  };
}

export function parseTabletSyncStatus(value: unknown): TabletSyncStatus | null {
  if (!isRecord(value) || typeof value.venueId !== "string") {
    return null;
  }
  const state = (TABLET_SYNC_STATES as ReadonlyArray<string>).includes(String(value.state))
    ? (value.state as TabletSyncState)
    : "online";
  return {
    venueId: value.venueId,
    serverTime: typeof value.serverTime === "string" ? value.serverTime : new Date().toISOString(),
    state,
    lastSyncAt: typeof value.lastSyncAt === "string" ? value.lastSyncAt : null,
    pendingCount: typeof value.pendingCount === "number" ? value.pendingCount : 0,
    dlqCount: typeof value.dlqCount === "number" ? value.dlqCount : 0,
    openConflicts: typeof value.openConflicts === "number" ? value.openConflicts : 0,
  };
}

export function parseTabletSyncPushResponse(value: unknown): TabletSyncPushResponse | null {
  if (!isRecord(value) || !Array.isArray(value.results)) {
    return null;
  }
  const results: TabletSyncPushItemResult[] = [];
  for (const raw of value.results) {
    if (!isRecord(raw) || typeof raw.idempotencyKey !== "string") {
      continue;
    }
    const status = String(raw.status);
    if (
      !["applied", "duplicate", "conflict", "rejected", "blocked", "failed", "dlq"].includes(status)
    ) {
      continue;
    }
    results.push({
      idempotencyKey: raw.idempotencyKey,
      status: status as TabletSyncPushItemResult["status"],
      code: typeof raw.code === "string" ? raw.code : null,
      detail: typeof raw.detail === "string" ? raw.detail : null,
      conflictId: typeof raw.conflictId === "string" ? raw.conflictId : null,
      duplicate: raw.duplicate === true,
      attempts: typeof raw.attempts === "number" ? raw.attempts : null,
      nextAttemptAt: typeof raw.nextAttemptAt === "string" ? raw.nextAttemptAt : null,
      retryable: raw.retryable === true,
    });
  }
  return {
    venueId: typeof value.venueId === "string" ? value.venueId : "",
    serverTime: typeof value.serverTime === "string" ? value.serverTime : new Date().toISOString(),
    results,
    pendingCount: typeof value.pendingCount === "number" ? value.pendingCount : 0,
    openConflicts: typeof value.openConflicts === "number" ? value.openConflicts : 0,
  };
}

export function parseCachedHostBoardSnapshot(raw: string | null): HostBoardSnapshot | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      !isRecord(parsed) ||
      !isRecord(parsed.venue) ||
      typeof parsed.venue.id !== "string" ||
      typeof parsed.venue.name !== "string" ||
      typeof parsed.venue.timezone !== "string" ||
      typeof parsed.serverTime !== "string" ||
      !Array.isArray(parsed.floors) ||
      !Array.isArray(parsed.reservations) ||
      !Array.isArray(parsed.waitlist) ||
      !Array.isArray(parsed.servers) ||
      !isRecord(parsed.summary)
    ) {
      return null;
    }
    return parsed as unknown as HostBoardSnapshot;
  } catch {
    return null;
  }
}

export function parseCachedOrderingSnapshot(raw: string | null): OrderingSnapshot | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      !isRecord(parsed) ||
      !isRecord(parsed.venue) ||
      typeof parsed.serverTime !== "string" ||
      !Array.isArray(parsed.tables) ||
      !isRecord(parsed.menu) ||
      !Array.isArray(parsed.items86)
    ) {
      return null;
    }
    return parsed as unknown as OrderingSnapshot;
  } catch {
    return null;
  }
}
