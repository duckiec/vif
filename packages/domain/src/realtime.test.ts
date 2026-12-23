import { describe, expect, it } from "vitest";
import {
  canJoinVenueRooms,
  commitOptimistic,
  compareRealtimeEventIds,
  createOptimisticState,
  createRealtimeEvent,
  dedupeRealtimeEvents,
  enqueueOptimistic,
  hasPendingOptimistic,
  latestRealtimeEventId,
  normalizePresenceSurface,
  parseRealtimeEventEnvelope,
  parseRealtimeEventId,
  pendingIdempotencyKeys,
  presenceSnapshot,
  prunePresence,
  REALTIME_EVENT_CATALOG,
  REALTIME_EVENT_VERSION,
  RECONNECT_BASE_DELAY_MS,
  RECONNECT_MAX_DELAY_MS,
  realtimeEventId,
  reconcileOptimistic,
  reconnectDelayMs,
  rollbackOptimistic,
  selectEventsAfter,
  tenantRoom,
  userRoom,
  venueRoom,
} from "./realtime.js";

describe("realtime contracts", () => {
  it("builds tenant, venue, and user room names and checks venue access", () => {
    expect(tenantRoom("ten_1")).toBe("tenant:ten_1");
    expect(venueRoom("ven_1")).toBe("venue:ven_1");
    expect(userRoom("usr_1")).toBe("user:usr_1");
    expect(canJoinVenueRooms({ tenantId: "ten_1", venues: [{ id: "ven_1" }] }, "ven_1")).toBe(true);
    expect(canJoinVenueRooms({ tenantId: "ten_1", venues: [{ id: "ven_1" }] }, "ven_2")).toBe(
      false,
    );
  });

  it("encodes event ids monotonically and round-trips sequences", () => {
    expect(REALTIME_EVENT_VERSION).toBe(1);
    expect(realtimeEventId(42)).toBe("evt_0000000000000042");
    expect(parseRealtimeEventId("evt_0000000000000042")).toBe("42");
    expect(parseRealtimeEventId("evt_0000000000000100")).toBe("100");
    expect(parseRealtimeEventId("evt_not-a-number")).toBeNull();
    expect(parseRealtimeEventId("ord_123")).toBeNull();
    expect(parseRealtimeEventId(null)).toBeNull();
    expect(compareRealtimeEventIds("evt_0000000000000009", "evt_0000000000000010")).toBe(-1);
    expect(compareRealtimeEventIds("evt_0000000000000010", "evt_0000000000000010")).toBe(0);
  });

  it("creates and validates versioned event envelopes from the PLAN catalog", () => {
    expect(REALTIME_EVENT_CATALOG).toEqual(
      expect.arrayContaining([
        "table.session.opened",
        "table.state.changed",
        "order.sent",
        "order.item.fired",
        "order.item.bumped",
        "item.86ed",
        "reservation.created",
        "payment.completed",
        "menu.published",
      ]),
    );
    const occurredAt = "2026-12-21T22:15:00.000Z";
    const envelope = createRealtimeEvent("evt_0000000000000042", {
      type: "order.sent",
      tenantId: "ten_1",
      venueId: "ven_1",
      aggregateId: "ord_1",
      actorId: "usr_1",
      traceId: "trc_1",
      idempotencyKey: "order-sent-ord_1",
      occurredAt,
      payload: { orderId: "ord_1", itemIds: ["oi_1"], course: "main", stationIds: ["stn_1"] },
    });
    expect(envelope).toMatchObject({
      id: "evt_0000000000000042",
      type: "order.sent",
      version: 1,
      tenantId: "ten_1",
      venueId: "ven_1",
      aggregateId: "ord_1",
      actorId: "usr_1",
      occurredAt,
      idempotencyKey: "order-sent-ord_1",
    });
    expect(parseRealtimeEventEnvelope(envelope)).toEqual(envelope);
    expect(parseRealtimeEventEnvelope({ ...envelope, type: "unknown.event" })).toBeNull();
    expect(parseRealtimeEventEnvelope({ ...envelope, venueId: "" })).toBeNull();
    expect(parseRealtimeEventEnvelope({ ...envelope, occurredAt: "not-a-date" })).toBeNull();
    expect(parseRealtimeEventEnvelope({ ...envelope, extra: true })).toBeNull();
  });

  it("dedupes, orders, and selects missed events after a cursor", () => {
    const events = [
      { id: "evt_0000000000000010", type: "order.sent" },
      { id: "evt_0000000000000002", type: "table.state.changed" },
      { id: "evt_0000000000000010", type: "order.sent" },
      { id: "evt_0000000000000007", type: "order.item.fired" },
    ];
    const ordered = dedupeRealtimeEvents(events);
    expect(ordered.map((event) => event.id)).toEqual([
      "evt_0000000000000002",
      "evt_0000000000000007",
      "evt_0000000000000010",
    ]);
    expect(selectEventsAfter(ordered, "evt_0000000000000002").map((event) => event.id)).toEqual([
      "evt_0000000000000007",
      "evt_0000000000000010",
    ]);
    expect(selectEventsAfter(ordered, null)).toHaveLength(3);
    expect(selectEventsAfter(ordered, "bogus")).toEqual([]);
    expect(latestRealtimeEventId(ordered)).toBe("evt_0000000000000010");
  });

  it("computes bounded exponential reconnect backoff with jitter", () => {
    expect(reconnectDelayMs(0, () => 0.5)).toBe(RECONNECT_BASE_DELAY_MS);
    expect(reconnectDelayMs(1, () => 0.5)).toBe(RECONNECT_BASE_DELAY_MS * 2);
    expect(reconnectDelayMs(2, () => 0.5)).toBe(RECONNECT_BASE_DELAY_MS * 4);
    expect(reconnectDelayMs(3, () => 0.5)).toBe(4_000);
    expect(reconnectDelayMs(20, () => 1)).toBeLessThanOrEqual(RECONNECT_MAX_DELAY_MS);
    expect(reconnectDelayMs(20, () => 0)).toBeLessThanOrEqual(RECONNECT_MAX_DELAY_MS);
    expect(reconnectDelayMs(3, () => 0)).toBeLessThan(reconnectDelayMs(3, () => 0.5));
    expect(reconnectDelayMs(3, () => 0.5)).toBeLessThan(reconnectDelayMs(3, () => 1));
    expect(reconnectDelayMs(-1, () => 0.5)).toBe(RECONNECT_BASE_DELAY_MS);
  });

  it("builds venue presence snapshots with TTL pruning, ordering, and surface normalization", () => {
    const now = Date.parse("2026-12-21T22:15:00.000Z");
    const base = {
      venueId: "ven_1",
      surface: "host_board" as const,
      tableId: null,
      editing: false,
      since: "2026-12-21T22:00:00.000Z",
    };
    const viewers = [
      {
        ...base,
        connectionId: "sock_1",
        userId: "usr_server",
        name: "Zoé",
        role: "server",
        lastSeenAt: "2026-12-21T22:14:50.000Z",
      },
      {
        ...base,
        connectionId: "sock_2",
        userId: "usr_host",
        name: "Camille",
        role: "host",
        lastSeenAt: "2026-12-21T22:14:55.000Z",
      },
      {
        ...base,
        connectionId: "sock_3",
        userId: "usr_stale",
        name: "Parti",
        role: "manager",
        lastSeenAt: "2026-12-21T22:00:00.000Z",
      },
      {
        ...base,
        connectionId: "sock_4",
        userId: "usr_other",
        name: "Autre",
        role: "owner",
        venueId: "ven_2",
        lastSeenAt: "2026-12-21T22:14:59.000Z",
      },
    ];
    expect(prunePresence(viewers, now)).toHaveLength(3);
    const snapshot = presenceSnapshot("ven_1", viewers, now);
    expect(snapshot.count).toBe(2);
    expect(snapshot.viewers.map((viewer) => viewer.name)).toEqual(["Camille", "Zoé"]);
    expect(snapshot.viewers[0]).toMatchObject({ surface: "host_board", editing: false });
    expect(normalizePresenceSurface("kds")).toBe("kds");
    expect(normalizePresenceSurface("unknown")).toBe("other");
    expect(normalizePresenceSurface(undefined)).toBe("other");
  });

  it("applies, rolls back, commits, and reconciles optimistic mutations in order", () => {
    let state = createOptimisticState({ count: 0, status: "idle" });
    expect(hasPendingOptimistic(state)).toBe(false);
    state = enqueueOptimistic(
      state,
      {
        id: "m1",
        idempotencyKey: "key-1",
        apply: (current) => ({ ...current, count: current.count + 1, status: "saving" }),
      },
      1,
    );
    state = enqueueOptimistic(
      state,
      {
        id: "m2",
        idempotencyKey: "key-2",
        apply: (current) => ({ ...current, count: current.count + 10 }),
      },
      2,
    );
    // Duplicate ids are ignored.
    state = enqueueOptimistic(state, {
      id: "m1",
      apply: (current) => ({ ...current, count: 999 }),
    });
    expect(state.optimistic).toEqual({ count: 11, status: "saving" });
    expect(pendingIdempotencyKeys(state)).toEqual(["key-1", "key-2"]);
    expect(hasPendingOptimistic(state)).toBe(true);

    // Rolling back the first mutation reapplies the remaining one on the base.
    const rolledBack = rollbackOptimistic(state, "m1");
    expect(rolledBack.optimistic).toEqual({ count: 10, status: "idle" });
    expect(pendingIdempotencyKeys(rolledBack)).toEqual(["key-2"]);

    // Reconciling server state keeps pending mutations on top.
    const reconciled = reconcileOptimistic(state, { count: 5, status: "ok" });
    expect(reconciled.base).toEqual({ count: 5, status: "ok" });
    expect(reconciled.optimistic).toEqual({ count: 16, status: "saving" });

    // Committing with authoritative state clears the pending entry.
    const committed = commitOptimistic(state, "m2", { count: 1, status: "saved" });
    expect(committed.pending.map((entry) => entry.id)).toEqual(["m1"]);
    expect(committed.optimistic).toEqual({ count: 2, status: "saving" });
  });
});
