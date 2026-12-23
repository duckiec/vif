import { z } from "zod";

/**
 * Pure real-time contracts and helpers shared by the Socket.IO gateway, web
 * and tablet clients, and tests (`pnpm test -- realtime`).
 *
 * Events follow PLAN.md §5.3: a versioned envelope routed to venue rooms.
 * Presence lists who is viewing/editing a venue surface, reconnect uses an
 * exponential backoff, and optimistic helpers reconcile local mutations with
 * server state.
 */

export const REALTIME_EVENT_CATALOG = [
  "table.session.opened",
  "table.session.closed",
  "table.state.changed",
  "reservation.created",
  "reservation.seated",
  "reservation.moved",
  "reservation.cancelled",
  "reservation.no_show",
  "waitlist.created",
  "waitlist.called",
  "waitlist.seated",
  "order.created",
  "order.sent",
  "order.item.fired",
  "order.item.bumped",
  "order.item.voided",
  "check.opened",
  "check.split",
  "payment.requested",
  "payment.completed",
  "payment.failed",
  "item.86ed",
  "item.restored",
  "menu.published",
  "guest.created",
  "guest.merged",
  "guest.updated",
  "floor.published",
  "host_board.updated",
  "sync.conflict",
  "fiscal.document.created",
  "audit.event",
] as const;

export type RealtimeEventType = (typeof REALTIME_EVENT_CATALOG)[number];

export const REALTIME_EVENT_VERSION = 1;

export const realtimeEventTypeSchema = z.enum(REALTIME_EVENT_CATALOG);

const isoDateTime = z
  .string()
  .min(1)
  .refine((value) => !Number.isNaN(Date.parse(value)), "Invalid ISO timestamp.");

export const realtimeEventIdSchema = z
  .string()
  .regex(/^evt_\d{1,19}$/, "Event id must look like evt_0000000000000042.");

export interface RealtimeEventEnvelope<P = Record<string, unknown>> {
  id: string;
  type: RealtimeEventType;
  version: number;
  tenantId: string;
  venueId: string;
  aggregateId: string | null;
  occurredAt: string;
  actorId: string | null;
  traceId: string | null;
  idempotencyKey: string | null;
  payload: P;
}

export const realtimeEventEnvelopeSchema = z
  .object({
    id: realtimeEventIdSchema,
    type: realtimeEventTypeSchema,
    version: z.number().int().min(1).max(100),
    tenantId: z.string().min(1).max(64),
    venueId: z.string().min(1).max(64),
    aggregateId: z.string().min(1).max(128).nullable(),
    occurredAt: isoDateTime,
    actorId: z.string().min(1).max(64).nullable(),
    traceId: z.string().min(1).max(128).nullable(),
    idempotencyKey: z.string().min(1).max(200).nullable(),
    payload: z.record(z.string(), z.unknown()),
  })
  .strict();

export interface CreateRealtimeEventInput {
  type: RealtimeEventType;
  tenantId: string;
  venueId: string;
  aggregateId?: string | null;
  actorId?: string | null;
  traceId?: string | null;
  idempotencyKey?: string | null;
  occurredAt?: string | Date;
  version?: number;
  payload?: Record<string, unknown>;
}

/** Formats the monotonic database sequence as the client-facing `evt_...` id. */
export function realtimeEventId(sequence: number | bigint | string): string {
  const raw = typeof sequence === "string" ? sequence.replace(/\D/g, "") : String(sequence);
  if (!/^\d+$/.test(raw)) {
    throw new Error("Event sequence must be numeric.");
  }
  return `evt_${raw.padStart(16, "0")}`;
}

/** Returns the numeric sequence encoded in an event id, or null when malformed. */
export function parseRealtimeEventId(id: string | null | undefined): string | null {
  if (!id) {
    return null;
  }
  const trimmed = id.trim();
  if (!/^evt_\d{1,19}$/.test(trimmed)) {
    return null;
  }
  const digits = trimmed.slice(4).replace(/^0+(?=\d)/, "");
  return digits.length > 0 ? digits : null;
}

export function compareRealtimeEventIds(a: string, b: string): number {
  const left = parseRealtimeEventId(a);
  const right = parseRealtimeEventId(b);
  if (left !== null && right !== null) {
    if (left.length !== right.length) {
      return left.length - right.length;
    }
    return left < right ? -1 : left > right ? 1 : 0;
  }
  return a.localeCompare(b);
}

export function createRealtimeEvent(
  id: string,
  input: CreateRealtimeEventInput,
): RealtimeEventEnvelope {
  const occurredAt =
    input.occurredAt instanceof Date
      ? input.occurredAt.toISOString()
      : (input.occurredAt ?? new Date().toISOString());
  return {
    id,
    type: input.type,
    version: input.version ?? REALTIME_EVENT_VERSION,
    tenantId: input.tenantId,
    venueId: input.venueId,
    aggregateId: input.aggregateId ?? null,
    occurredAt,
    actorId: input.actorId ?? null,
    traceId: input.traceId ?? null,
    idempotencyKey: input.idempotencyKey ?? null,
    payload: input.payload ?? {},
  };
}

export function parseRealtimeEventEnvelope(value: unknown): RealtimeEventEnvelope | null {
  const parsed = realtimeEventEnvelopeSchema.safeParse(value);
  return parsed.success ? (parsed.data as RealtimeEventEnvelope) : null;
}

export function venueRoom(venueId: string): string {
  return `venue:${venueId}`;
}

export function tenantRoom(tenantId: string): string {
  return `tenant:${tenantId}`;
}

export function userRoom(userId: string): string {
  return `user:${userId}`;
}

export function canJoinVenueRooms(
  actor: { tenantId: string; venues: ReadonlyArray<{ id: string }> },
  venueId: string,
): boolean {
  return actor.venues.some((venue) => venue.id === venueId);
}

/** Control events used alongside domain event names on the same Socket.IO connection. */
export const REALTIME_CONTROL_EVENTS = {
  ready: "realtime.ready",
  replay: "realtime.replay",
  replayComplete: "realtime.replay.complete",
  presenceUpdate: "presence.update",
  presenceUpdated: "presence.updated",
  presenceRequest: "presence.request",
  error: "realtime.error",
} as const;

/** Deduplicates events by id and returns them in ascending sequence order. */
export function dedupeRealtimeEvents<T extends { id: string }>(events: ReadonlyArray<T>): T[] {
  const byId = new Map<string, T>();
  for (const event of events) {
    if (!byId.has(event.id)) {
      byId.set(event.id, event);
    }
  }
  return [...byId.values()].sort((a, b) => compareRealtimeEventIds(a.id, b.id));
}

/** Selects events strictly after `lastEventId` (all events when the cursor is absent). */
export function selectEventsAfter<T extends { id: string }>(
  events: ReadonlyArray<T>,
  lastEventId: string | null | undefined,
): T[] {
  if (!lastEventId) {
    return dedupeRealtimeEvents(events);
  }
  const cursor = parseRealtimeEventId(lastEventId);
  if (cursor === null) {
    return [];
  }
  return dedupeRealtimeEvents(events).filter((event) => {
    const seq = parseRealtimeEventId(event.id);
    if (seq === null) {
      return false;
    }
    if (seq.length !== cursor.length) {
      return seq.length > cursor.length;
    }
    return seq > cursor;
  });
}

export function latestRealtimeEventId(events: ReadonlyArray<{ id: string }>): string | null {
  let latest: string | null = null;
  for (const event of events) {
    if (latest === null || compareRealtimeEventIds(event.id, latest) > 0) {
      latest = event.id;
    }
  }
  return latest;
}

export const RECONNECT_BASE_DELAY_MS = 500;
export const RECONNECT_MAX_DELAY_MS = 10_000;
export const RECONNECT_JITTER_RATIO = 0.2;

/** Exponential reconnect delay with bounded ±20 % jitter, capped at 10 s. */
export function reconnectDelayMs(attempt: number, random: () => number = Math.random): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const exponential = Math.min(
    RECONNECT_MAX_DELAY_MS,
    RECONNECT_BASE_DELAY_MS * 2 ** Math.min(safeAttempt, 12),
  );
  const spread = exponential * RECONNECT_JITTER_RATIO;
  const sample = Math.min(1, Math.max(0, random()));
  const jittered = exponential - spread + sample * spread * 2;
  return Math.max(0, Math.round(Math.min(RECONNECT_MAX_DELAY_MS, jittered)));
}

export const PRESENCE_SURFACES = [
  "host_board",
  "reservations",
  "floor",
  "menu",
  "guests",
  "dashboard",
  "kds",
  "server",
  "other",
] as const;

export type PresenceSurface = (typeof PRESENCE_SURFACES)[number];

export interface PresenceViewer {
  connectionId: string;
  userId: string;
  name: string;
  role: string | null;
  venueId: string;
  surface: PresenceSurface;
  tableId: string | null;
  editing: boolean;
  since: string;
  lastSeenAt: string;
}

export interface PresenceSnapshot {
  venueId: string;
  viewers: PresenceViewer[];
  count: number;
}

export const PRESENCE_TTL_MS = 45_000;

export const presenceUpdateSchema = z
  .object({
    surface: z.enum(PRESENCE_SURFACES).optional(),
    tableId: z.string().trim().min(1).max(64).nullable().optional(),
    editing: z.boolean().optional(),
  })
  .strict();

export type PresenceUpdate = z.infer<typeof presenceUpdateSchema>;

export function normalizePresenceSurface(value: unknown): PresenceSurface {
  return (PRESENCE_SURFACES as ReadonlyArray<string>).includes(value as string)
    ? (value as PresenceSurface)
    : "other";
}

export function prunePresence(
  viewers: ReadonlyArray<PresenceViewer>,
  nowMs: number,
  ttlMs: number = PRESENCE_TTL_MS,
): PresenceViewer[] {
  return viewers.filter((viewer) => {
    const seen = Date.parse(viewer.lastSeenAt);
    return Number.isFinite(seen) && nowMs - seen <= ttlMs;
  });
}

const ROLE_PRIORITY: Record<string, number> = {
  owner: 0,
  manager: 1,
  host: 2,
  accountant: 3,
  server: 4,
  bartender: 5,
  kitchen: 6,
};

export function sortPresence(viewers: ReadonlyArray<PresenceViewer>): PresenceViewer[] {
  return [...viewers].sort((a, b) => {
    const left = ROLE_PRIORITY[a.role ?? ""] ?? 99;
    const right = ROLE_PRIORITY[b.role ?? ""] ?? 99;
    if (left !== right) {
      return left - right;
    }
    const nameOrder = a.name.localeCompare(b.name);
    if (nameOrder !== 0) {
      return nameOrder;
    }
    return a.connectionId.localeCompare(b.connectionId);
  });
}

/** Builds the venue presence payload: one entry per user/connection, freshest first per role. */
export function presenceSnapshot(
  venueId: string,
  viewers: ReadonlyArray<PresenceViewer>,
  nowMs: number = Date.now(),
): PresenceSnapshot {
  const unique = new Map<string, PresenceViewer>();
  for (const viewer of viewers) {
    if (viewer.venueId !== venueId) {
      continue;
    }
    const key = `${viewer.userId}:${viewer.connectionId}`;
    const existing = unique.get(key);
    if (!existing || Date.parse(viewer.lastSeenAt) >= Date.parse(existing.lastSeenAt)) {
      unique.set(key, viewer);
    }
  }
  const active = sortPresence(prunePresence([...unique.values()], nowMs));
  return { venueId, viewers: active, count: active.length };
}

export interface OptimisticMutation<TState> {
  id: string;
  idempotencyKey?: string;
  apply: (state: TState) => TState;
}

export interface PendingOptimisticMutation<TState> extends OptimisticMutation<TState> {
  createdAt: number;
}

export interface OptimisticState<TState> {
  base: TState;
  optimistic: TState;
  pending: PendingOptimisticMutation<TState>[];
}

function applyPending<TState>(
  base: TState,
  pending: ReadonlyArray<PendingOptimisticMutation<TState>>,
): TState {
  return pending.reduce((state, mutation) => mutation.apply(state), base);
}

export function createOptimisticState<TState>(base: TState): OptimisticState<TState> {
  return { base, optimistic: base, pending: [] };
}

export function hasPendingOptimistic<TState>(state: OptimisticState<TState>): boolean {
  return state.pending.length > 0;
}

export function pendingIdempotencyKeys<TState>(state: OptimisticState<TState>): string[] {
  return state.pending.flatMap((mutation) =>
    mutation.idempotencyKey ? [mutation.idempotencyKey] : [],
  );
}

export function enqueueOptimistic<TState>(
  state: OptimisticState<TState>,
  mutation: OptimisticMutation<TState>,
  nowMs: number = Date.now(),
): OptimisticState<TState> {
  if (state.pending.some((entry) => entry.id === mutation.id)) {
    return state;
  }
  const pending = [...state.pending, { ...mutation, createdAt: nowMs }];
  return {
    base: state.base,
    pending,
    optimistic: applyPending(state.base, pending),
  };
}

export function rollbackOptimistic<TState>(
  state: OptimisticState<TState>,
  mutationId: string,
): OptimisticState<TState> {
  const pending = state.pending.filter((entry) => entry.id !== mutationId);
  if (pending.length === state.pending.length) {
    return state;
  }
  return {
    base: state.base,
    pending,
    optimistic: applyPending(state.base, pending),
  };
}

/** Marks a pending mutation acknowledged; optionally swaps in the authoritative server state. */
export function commitOptimistic<TState>(
  state: OptimisticState<TState>,
  mutationId: string,
  serverState?: TState,
): OptimisticState<TState> {
  const pending = state.pending.filter((entry) => entry.id !== mutationId);
  const base = serverState !== undefined ? serverState : state.base;
  return {
    base,
    pending,
    optimistic: applyPending(base, pending),
  };
}

/** Reconciles a fresh server snapshot while keeping unacknowledged optimistic mutations on top. */
export function reconcileOptimistic<TState>(
  state: OptimisticState<TState>,
  serverState: TState,
): OptimisticState<TState> {
  return {
    base: serverState,
    pending: state.pending,
    optimistic: applyPending(serverState, state.pending),
  };
}
