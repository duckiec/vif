import { describe, expect, it } from "vitest";
import {
  createHostOfflineSeatOp,
  deriveTabletSyncState,
  enqueueHostOfflineSeat,
  hostSeatOutboxKey,
  parseCachedHostBoardSnapshot,
  parseStoredHostOutbox,
  parseTabletSyncPushResponse,
  parseTabletSyncStatus,
  removeHostOfflineSeat,
  seatSyncEntryFromOp,
  updateHostOfflineSeat,
} from "./model";

describe("tablet sync and offline seating model", () => {
  it("derives online/syncing/offline/conflict states", () => {
    expect(deriveTabletSyncState({ online: true })).toBe("online");
    expect(deriveTabletSyncState({ online: true, pendingCount: 1 })).toBe("syncing");
    expect(deriveTabletSyncState({ online: false, conflictCount: 1 })).toBe("offline");
    expect(deriveTabletSyncState({ online: true, conflictCount: 1 })).toBe("conflict");
  });

  it("queues offline seats durably, dedupes keys, and builds sync entries", () => {
    expect(hostSeatOutboxKey("ven_1")).toBe("vif.tablet.sync.host-outbox.ven_1");
    const op = createHostOfflineSeatOp({
      idempotencyKey: "seat_offline_0001",
      tableId: "tbl_d02",
      tableLabel: "D02",
      covers: 4,
      serverId: "usr_server",
      reservationId: "res_1",
      nowIso: "2026-12-28T15:00:00.000Z",
    });
    expect(op).toMatchObject({
      idempotencyKey: "seat_offline_0001",
      tableId: "tbl_d02",
      tableLabel: "D02",
      covers: 4,
      attempts: 0,
    });
    const queued = enqueueHostOfflineSeat([], op);
    expect(queued).toHaveLength(1);
    expect(enqueueHostOfflineSeat(queued, op)).toHaveLength(1);
    const parsed = parseStoredHostOutbox(JSON.stringify(queued));
    expect(parsed).toEqual(queued);
    expect(
      updateHostOfflineSeat(parsed, op.idempotencyKey, { attempts: 2, lastError: "network" })[0],
    ).toMatchObject({ attempts: 2, lastError: "network" });
    expect(removeHostOfflineSeat(parsed, op.idempotencyKey)).toEqual([]);
    expect(parseStoredHostOutbox("not-json")).toEqual([]);

    expect(seatSyncEntryFromOp(op)).toEqual({
      idempotencyKey: "seat_offline_0001",
      aggregateType: "table",
      aggregateId: "tbl_d02",
      eventType: "table.seat",
      payload: {
        tableId: "tbl_d02",
        covers: 4,
        serverId: "usr_server",
        reservationId: "res_1",
      },
      createdAt: "2026-12-28T15:00:00.000Z",
    });
  });

  it("parses tablet sync status, push results, and cached host snapshots", () => {
    expect(
      parseTabletSyncStatus({
        venueId: "ven_1",
        state: "conflict",
        pendingCount: 0,
        dlqCount: 0,
        openConflicts: 1,
      }),
    ).toMatchObject({ venueId: "ven_1", state: "conflict", openConflicts: 1 });
    expect(parseTabletSyncStatus({})).toBeNull();

    const response = parseTabletSyncPushResponse({
      venueId: "ven_1",
      serverTime: "2026-12-28T15:00:00.000Z",
      pendingCount: 0,
      openConflicts: 1,
      results: [
        {
          idempotencyKey: "seat_offline_0001",
          status: "conflict",
          code: "sync_conflict",
          conflictId: "scf_1",
          retryable: false,
        },
        { idempotencyKey: "seat_offline_0002", status: "applied", duplicate: false },
        { bogus: true },
      ],
    });
    expect(response?.results).toHaveLength(2);
    expect(response?.results[0]).toMatchObject({
      status: "conflict",
      conflictId: "scf_1",
      retryable: false,
    });
    expect(parseTabletSyncPushResponse(null)).toBeNull();

    expect(parseCachedHostBoardSnapshot("{bad")).toBeNull();
    expect(
      parseCachedHostBoardSnapshot(
        JSON.stringify({
          venue: { id: "v", name: "V", timezone: "America/Toronto" },
          serverTime: "2026-12-28T15:00:00.000Z",
          floors: [],
          reservations: [],
          waitlist: [],
          servers: [],
          summary: {},
        }),
      ),
    ).toMatchObject({ venue: { id: "v" } });
  });
});
