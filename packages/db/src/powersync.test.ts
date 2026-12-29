import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  IdempotencyConflictError,
  LocalSyncStore,
  POWERSYNC_SCHEMA,
  POWERSYNC_SQLITE_DDL,
} from "./powersync.js";

describe("PowerSync local SQLite schema and outbox", () => {
  it("declares the synced venue working set and creates local tables", () => {
    expect(POWERSYNC_SCHEMA.map((table) => table.name)).toEqual(
      expect.arrayContaining([
        "venue",
        "table",
        "table_session",
        "menu_item",
        "item_86",
        "order",
        "order_item",
        "kds_ticket",
        "reservation",
        "payment",
        "fiscal_document",
      ]),
    );
    expect(POWERSYNC_SCHEMA.find((table) => table.name === "payment")?.readOnly).toBe(true);
    expect(POWERSYNC_SCHEMA.find((table) => table.name === "reservation")?.readOnly).toBe(true);
    expect(POWERSYNC_SQLITE_DDL).toContain('CREATE TABLE IF NOT EXISTS "local_sync_outbox"');
    expect(POWERSYNC_SQLITE_DDL).toContain('CREATE TABLE IF NOT EXISTS "local_sync_conflict"');

    const store = new LocalSyncStore();
    const tables = store
      .rawDatabase()
      .prepare("select name from sqlite_master where type = 'table' order by name")
      .all() as Array<{ name: string }>;
    const names = tables.map((table) => table.name);
    for (const expected of [
      "venue",
      "table",
      "order",
      "local_sync_outbox",
      "local_sync_conflict",
    ]) {
      expect(names).toContain(expected);
    }
    store.close();
  });

  it("queues local writes with payload hashes, dedupes keys, and blocks authoritative domains", () => {
    const store = new LocalSyncStore();
    const queued = store.enqueue({
      idempotencyKey: "ord_offline_0001",
      aggregateType: "order",
      aggregateId: "tses_1",
      eventType: "order.send",
      payload: { tableSessionId: "tses_1", items: [{ menuItemId: "mit_1", qty: 1 }] },
    });
    expect(queued.queued).toBe(true);
    if (!queued.queued) {
      throw new Error("expected queued entry");
    }
    expect(queued.entry).toMatchObject({
      status: "pending",
      attempts: 0,
      maxAttempts: 6,
      idempotencyKey: "ord_offline_0001",
    });
    expect(queued.entry.payloadHash).toMatch(/^[a-f0-9]{64}$/);

    const duplicate = store.enqueue({
      idempotencyKey: "ord_offline_0001",
      aggregateType: "order",
      aggregateId: "tses_1",
      eventType: "order.send",
      payload: { items: [{ qty: 1, menuItemId: "mit_1" }], tableSessionId: "tses_1" },
    });
    expect(duplicate).toMatchObject({ queued: true, duplicate: true });
    expect(() =>
      store.enqueue({
        idempotencyKey: "ord_offline_0001",
        aggregateType: "order",
        aggregateId: "tses_1",
        eventType: "order.send",
        payload: { tableSessionId: "tses_1", items: [] },
      }),
    ).toThrow(IdempotencyConflictError);

    expect(
      store.enqueue({
        idempotencyKey: "pay_offline_0001",
        aggregateType: "payment",
        aggregateId: "chk_1",
        eventType: "payment.completed",
        payload: { amountCents: 1000 },
      }),
    ).toMatchObject({ queued: false, blocked: true, domain: "payment" });
    expect(
      store.enqueue({
        idempotencyKey: "res_offline_0001",
        aggregateType: "reservation",
        aggregateId: "res_1",
        eventType: "reservation.created",
        payload: { partySize: 2 },
      }),
    ).toMatchObject({ queued: false, blocked: true, domain: "reservation" });
    expect(
      store.enqueue({
        idempotencyKey: "fis_offline_0001",
        aggregateType: "fiscal_document",
        aggregateId: "fis_1",
        eventType: "fiscal.created",
        payload: {},
      }),
    ).toMatchObject({ queued: false, blocked: true, domain: "fiscal" });
    expect(store.counts()).toMatchObject({ total: 1, pending: 1 });
    store.close();
  });

  it("backs off failed jobs exponentially, dead-letters, and survives restart", () => {
    const dir = mkdtempSync(join(tmpdir(), "vif-sync-"));
    const path = join(dir, "local.db");
    try {
      const store = new LocalSyncStore(path);
      store.enqueue(
        {
          idempotencyKey: "seat_offline_0001",
          aggregateType: "table",
          aggregateId: "tbl_d02",
          eventType: "table.seat",
          payload: { tableId: "tbl_d02", covers: 2 },
          maxAttempts: 3,
        },
        new Date("2026-12-28T15:00:00.000Z"),
      );
      const first = store.recordFailure(
        "seat_offline_0001",
        "network",
        new Date("2026-12-28T15:00:00.000Z"),
      );
      expect(first).toMatchObject({
        status: "failed",
        attempts: 1,
        nextAttemptAt: "2026-12-28T15:00:01.000Z",
        deadLetteredAt: null,
      });
      expect(
        store.listDue(new Date("2026-12-28T15:00:00.500Z")).map((entry) => entry.idempotencyKey),
      ).toEqual([]);
      expect(
        store.listDue(new Date("2026-12-28T15:00:01.500Z")).map((entry) => entry.idempotencyKey),
      ).toEqual(["seat_offline_0001"]);
      store.recordFailure("seat_offline_0001", "network", new Date("2026-12-28T15:00:01.000Z"));
      const dead = store.recordFailure(
        "seat_offline_0001",
        "network",
        new Date("2026-12-28T15:00:03.000Z"),
      );
      expect(dead).toMatchObject({
        status: "dlq",
        attempts: 3,
        nextAttemptAt: null,
        deadLetteredAt: "2026-12-28T15:00:03.000Z",
      });
      store.close();

      const reopened = new LocalSyncStore(path);
      expect(reopened.counts()).toMatchObject({ dlq: 1, total: 1 });
      expect(reopened.getByIdempotencyKey("seat_offline_0001")?.attempts).toBe(3);
      reopened.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("supports hub blocked/DLQ marks and manual retries", () => {
    const store = new LocalSyncStore();
    for (const key of ["hub_blocked_0001", "hub_dlq_00000001", "hub_rejected_0001"]) {
      store.enqueue({
        idempotencyKey: key,
        aggregateType: "order",
        aggregateId: "tses_1",
        eventType: "order.send",
        payload: { key },
      });
    }
    const now = new Date("2026-12-28T16:00:00.000Z");
    store.markBlocked("hub_blocked_0001", "server_authoritative", { domain: "payment" }, now);
    store.markDeadLetter("hub_dlq_00000001", "dead", {}, now);
    store.markRejected("hub_rejected_0001", "invalid", {}, now);
    expect(store.statusCounts()).toEqual({ blocked: 1, dlq: 1, rejected: 1 });
    expect(store.getByIdempotencyKey("hub_blocked_0001")).toMatchObject({
      status: "blocked",
      lastError: "server_authoritative",
    });
    expect(store.getByIdempotencyKey("hub_dlq_00000001")).toMatchObject({
      status: "dlq",
      deadLetteredAt: now.toISOString(),
    });

    expect(store.resetForRetry({ idempotencyKey: "hub_rejected_0001", now })).toBe(1);
    expect(store.getByIdempotencyKey("hub_rejected_0001")).toMatchObject({
      status: "pending",
      attempts: 0,
      lastError: null,
      nextAttemptAt: now.toISOString(),
    });
    expect(store.resetForRetry({ now: new Date(now.getTime() + 1000) })).toBe(1);
    expect(store.getByIdempotencyKey("hub_dlq_00000001")).toMatchObject({
      status: "pending",
      deadLetteredAt: null,
    });
    expect(store.getByIdempotencyKey("hub_blocked_0001")?.status).toBe("blocked");
    store.close();
  });
});
