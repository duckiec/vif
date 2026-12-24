import { withBumpedCourse, withBumpedTicket, withHubTicket, withRecalledTicket } from "./model";
import type { KdsPendingOp, KdsSnapshot, KdsTicket } from "./types";

export const KDS_SNAPSHOT_CACHE_PREFIX = "vif.kds.cache.";
export const KDS_OUTBOX_PREFIX = "vif.kds.outbox.";

export function kdsSnapshotCacheKey(venueId: string): string {
  return `${KDS_SNAPSHOT_CACHE_PREFIX}${venueId}`;
}

export function kdsOutboxKey(venueId: string): string {
  return `${KDS_OUTBOX_PREFIX}${venueId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseStoredSnapshot(raw: string | null): KdsSnapshot | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || typeof parsed.serverTime !== "string") {
      return null;
    }
    if (!Array.isArray(parsed.tickets) || !Array.isArray(parsed.bumped)) {
      return null;
    }
    if (!Array.isArray(parsed.stations) || !isRecord(parsed.allDay)) {
      return null;
    }
    return parsed as unknown as KdsSnapshot;
  } catch {
    return null;
  }
}

export function parseStoredOps(raw: string | null): KdsPendingOp[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const ops: KdsPendingOp[] = [];
    for (const entry of parsed) {
      if (
        !isRecord(entry) ||
        typeof entry.id !== "string" ||
        typeof entry.kind !== "string" ||
        typeof entry.createdAt !== "string"
      ) {
        continue;
      }
      if (entry.kind === "bump" || entry.kind === "recall") {
        if (typeof entry.ticketId === "string") {
          ops.push({
            id: entry.id,
            kind: entry.kind,
            ticketId: entry.ticketId,
            createdAt: entry.createdAt,
          });
        }
      } else if (entry.kind === "course_ready") {
        if (typeof entry.orderId === "string" && typeof entry.course === "string") {
          ops.push({
            id: entry.id,
            kind: "course_ready",
            orderId: entry.orderId,
            course: entry.course,
            createdAt: entry.createdAt,
          });
        }
      }
    }
    return ops;
  } catch {
    return [];
  }
}

/**
 * Applies queued offline operations to a cached snapshot in submission order
 * so a reload while offline still shows the same optimistic pass.
 */
export function applyPendingOps(
  snapshot: KdsSnapshot,
  ops: ReadonlyArray<KdsPendingOp>,
): KdsSnapshot {
  let next = snapshot;
  for (const op of ops) {
    if (op.kind === "bump" && op.ticketId) {
      next = withBumpedTicket(next, op.ticketId, op.createdAt);
    } else if (op.kind === "recall" && op.ticketId) {
      next = withRecalledTicket(next, op.ticketId);
    } else if (op.kind === "course_ready" && op.orderId && op.course) {
      next = withBumpedCourse(next, op.orderId, op.course, op.createdAt);
    }
  }
  return next;
}

export function appendPendingOp(
  ops: ReadonlyArray<KdsPendingOp>,
  op: KdsPendingOp,
): KdsPendingOp[] {
  return [...ops, op];
}

export function removePendingOp(ops: ReadonlyArray<KdsPendingOp>, opId: string): KdsPendingOp[] {
  return ops.filter((op) => op.id !== opId);
}

export function mergeHubSnapshot(snapshot: KdsSnapshot, ticket: KdsTicket): KdsSnapshot {
  return withHubTicket(snapshot, ticket);
}
