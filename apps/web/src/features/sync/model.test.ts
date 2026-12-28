import { describe, expect, it } from "vitest";
import {
  blockedOfflineExplanationKey,
  conflictTitleKey,
  countLocalPendingOps,
  createSyncIdempotencyKey,
  deriveSyncUiState,
  enqueueLocalSyncEntry,
  formatSyncTimestamp,
  parseStoredLocalOutbox,
  parseSyncConflictList,
  parseSyncStatus,
  removeLocalSyncEntry,
  summarizeConflictValue,
  totalConflictCount,
  totalPendingCount,
} from "./model.js";

describe("manager web sync model", () => {
  it("derives online, syncing, offline, and conflict states", () => {
    expect(deriveSyncUiState({ online: true })).toBe("online");
    expect(deriveSyncUiState({ online: true, pendingCount: 2 })).toBe("syncing");
    expect(deriveSyncUiState({ online: true, syncing: true })).toBe("syncing");
    expect(deriveSyncUiState({ online: false, conflictCount: 2 })).toBe("offline");
    expect(deriveSyncUiState({ online: true, conflictCount: 1, pendingCount: 3 })).toBe("conflict");
  });

  it("parses sync status and conflict list payloads defensively", () => {
    const status = parseSyncStatus({
      venueId: "ven_1",
      serverTime: "2026-12-28T15:00:00.000Z",
      state: "conflict",
      lastSyncAt: "2026-12-28T14:59:00.000Z",
      pendingCount: 0,
      failedCount: 0,
      dlqCount: 0,
      openConflicts: 1,
      counts: { synced: 12 },
      capabilities: {
        offlineQueue: ["order.send"],
        serverAuthoritative: ["payment"],
        blockedOffline: ["payment"],
      },
      retryPolicy: { maxAttempts: 6, baseMs: 1000, maxMs: 300000 },
    });
    expect(status).toMatchObject({
      venueId: "ven_1",
      state: "conflict",
      openConflicts: 1,
      counts: { synced: 12 },
    });
    expect(parseSyncStatus({ nonsense: true })).toBeNull();

    const list = parseSyncConflictList({
      venueId: "ven_1",
      openCount: 1,
      conflicts: [
        {
          id: "scf_1",
          venueId: "ven_1",
          entity: "table_seat",
          entityId: "tbl_1",
          localValue: { covers: 2 },
          remoteValue: { covers: 4, sessionId: "tses_1" },
          details: { winner: "first_write" },
          createdAt: "2026-12-28T15:00:00.000Z",
          open: true,
        },
      ],
    });
    expect(list?.conflicts[0]).toMatchObject({
      id: "scf_1",
      entity: "table_seat",
      entityId: "tbl_1",
      localValue: { covers: 2 },
      remoteValue: { covers: 4 },
      open: true,
    });
    expect(parseSyncConflictList("nope")).toBeNull();
  });

  it("parses and mutates the durable local outbox without duplicates", () => {
    const first = enqueueLocalSyncEntry([], {
      idempotencyKey: "sync_local_0001",
      aggregateType: "table",
      aggregateId: "tbl_1",
      eventType: "table.seat",
      payload: { tableId: "tbl_1", covers: 2 },
      createdAt: "2026-12-28T15:00:00.000Z",
    });
    expect(first.duplicate).toBe(false);
    expect(first.entries).toHaveLength(1);
    const duplicate = enqueueLocalSyncEntry(first.entries, {
      idempotencyKey: "sync_local_0001",
      aggregateType: "table",
      aggregateId: "tbl_1",
      eventType: "table.seat",
      payload: { tableId: "tbl_1", covers: 3 },
    });
    expect(duplicate.duplicate).toBe(true);
    expect(duplicate.entries).toHaveLength(1);

    const stored = parseStoredLocalOutbox(JSON.stringify(first.entries));
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      idempotencyKey: "sync_local_0001",
      aggregateType: "table",
      payload: { tableId: "tbl_1", covers: 2 },
    });
    expect(removeLocalSyncEntry(stored, "sync_local_0001")).toEqual([]);
    expect(parseStoredLocalOutbox("{broken")).toEqual([]);

    const storage = {
      getItem(key: string) {
        if (key === "vif.sync.outbox.ven_1") {
          return JSON.stringify(first.entries);
        }
        if (key === "vif.board86.outbox.ven_1") {
          return JSON.stringify([{ id: "op1" }, { id: "op2" }]);
        }
        return null;
      },
    };
    expect(countLocalPendingOps("ven_1", storage)).toBe(3);
    expect(countLocalPendingOps("ven_1", null)).toBe(0);
  });

  it("creates stable idempotency keys, summaries, timestamps, and labels", () => {
    expect(createSyncIdempotencyKey("seat", () => "abc-def")).toBe("seat_abcdef");
    expect(createSyncIdempotencyKey("seat")).toMatch(/^seat_/);

    expect(blockedOfflineExplanationKey("payment")).toBe("blockedPayments");
    expect(blockedOfflineExplanationKey("fiscal")).toBe("blockedFiscal");
    expect(blockedOfflineExplanationKey("reservation")).toBe("blockedReservations");
    expect(conflictTitleKey("table_seat")).toBe("conflictTableSeat");
    expect(conflictTitleKey("idempotency")).toBe("conflictIdempotency");
    expect(conflictTitleKey("table_field")).toBe("conflictTableField");
    expect(conflictTitleKey("anything")).toBe("conflictGeneric");

    expect(summarizeConflictValue({ covers: 2, sessionId: "tses_1", ignored: null })).toEqual([
      "covers: 2",
      "sessionId: tses_1",
    ]);
    expect(formatSyncTimestamp("2026-12-28T15:04:05.000Z", "en-CA", "UTC")).toBe("15:04:05");
    expect(formatSyncTimestamp(null, "en-CA")).toBe("");
    expect(
      totalPendingCount(
        {
          venueId: "v",
          serverTime: "",
          state: "syncing",
          lastSyncAt: null,
          pendingCount: 2,
          failedCount: 0,
          dlqCount: 0,
          openConflicts: 0,
          counts: {},
          capabilities: { offlineQueue: [], serverAuthoritative: [], blockedOffline: [] },
          retryPolicy: { maxAttempts: 6, baseMs: 1000, maxMs: 300000 },
        },
        3,
      ),
    ).toBe(5);
    expect(totalConflictCount(null, [{ open: true } as never, { open: false } as never])).toBe(1);
  });
});
