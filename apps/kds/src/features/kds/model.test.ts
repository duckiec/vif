import { describe, expect, it } from "vitest";
import {
  buildExpoColumns,
  buildLineView,
  filterKdsTickets,
  recallTickets,
  selectStationOptions,
  sortLineTickets,
  ticketsAllDay,
  withBumpedCourse,
  withBumpedTicket,
  withHubTicket,
  withRecalledTicket,
} from "./model";
import {
  appendPendingOp,
  applyPendingOps,
  kdsOutboxKey,
  kdsSnapshotCacheKey,
  parseStoredOps,
  parseStoredSnapshot,
  removePendingOp,
} from "./offline";
import type { KdsPendingOp, KdsSnapshot, KdsTicket, KdsTicketItem } from "./types";

const NOW = Date.parse("2027-03-23T23:00:00.000Z");

function isoMinutesAgo(minutes: number): string {
  return new Date(NOW - minutes * 60_000).toISOString();
}

function item(overrides: Partial<KdsTicketItem> = {}): KdsTicketItem {
  return {
    id: "kti_item",
    orderItemId: "oit_item",
    menuItemId: "mit_poulet",
    nameFr: "Poulet rôti",
    nameEn: "Roast chicken",
    qty: 1,
    seat: 1,
    course: "main",
    status: "fired",
    notes: null,
    allergens: ["mustard"],
    modifiers: [],
    ...overrides,
  };
}

function ticket(overrides: Partial<KdsTicket> & { id: string }): KdsTicket {
  return {
    orderId: "ord_1",
    tableSessionId: "tses_1",
    tableId: "tbl_1",
    tableLabel: "D02",
    sectionName: "Salle",
    covers: 4,
    guestName: "Camille",
    serverName: "Julien",
    station: "chaud",
    stationId: "stn_chaud",
    course: "main",
    status: "fired",
    firedAt: isoMinutesAgo(2),
    bumpedAt: null,
    guestAllergens: [{ allergen: "crustaceans", severity: "severe" }],
    items: [item({ id: `kti_${overrides.id}`, orderItemId: `oit_${overrides.id}` })],
    ...overrides,
  };
}

function snapshot(tickets: KdsTicket[], bumped: KdsTicket[] = []): KdsSnapshot {
  return {
    serverTime: new Date(NOW).toISOString(),
    warningMinutes: 8,
    criticalMinutes: 15,
    tickets,
    bumped,
    stations: [
      { id: "stn_cold", name: "garde-manger" },
      { id: "stn_hot", name: "chaud" },
      { id: "stn_grill", name: "grill" },
      { id: "stn_pastry", name: "patisserie" },
      { id: "stn_bar", name: "bar" },
      { id: "stn_pass", name: "pass" },
    ],
    allDay: ticketsAllDay(tickets, NOW),
  };
}

describe("KDS line model", () => {
  it("filters by station/course and sorts newest first with a 12-ticket cap", () => {
    const tickets = Array.from({ length: 14 }, (_, index) =>
      ticket({
        id: `kds_${String(index).padStart(2, "0")}`,
        station: index % 2 === 0 ? "chaud" : "grill",
        course: index % 3 === 0 ? "starter" : "main",
        firedAt: isoMinutesAgo(index),
      }),
    );
    const sorted = sortLineTickets(tickets);
    expect(sorted[0]?.id).toBe("kds_00");
    expect(sorted.at(-1)?.id).toBe("kds_13");

    const chaud = filterKdsTickets(tickets, { station: "chaud", course: "all" });
    expect(chaud).toHaveLength(7);
    expect(chaud.every((entry) => entry.station === "chaud")).toBe(true);

    const main = filterKdsTickets(tickets, { station: "chaud", course: "main" });
    expect(main.every((entry) => entry.station === "chaud" && entry.course === "main")).toBe(true);

    const view = buildLineView(snapshot(tickets), { station: "all", course: "all" }, NOW);
    expect(view.visible).toHaveLength(12);
    expect(view.overflow).toBe(2);
    expect(view.allDay.activeTickets).toBe(14);
    expect(view.allDay.totalQty).toBe(14);
  });

  it("computes all-day totals and late/critical counts for visible station filters", () => {
    const tickets = [
      ticket({
        id: "kds_1",
        firedAt: isoMinutesAgo(16),
        items: [item({ id: "kti_1a", qty: 2 })],
      }),
      ticket({
        id: "kds_2",
        firedAt: isoMinutesAgo(9),
        items: [
          item({
            id: "kti_2a",
            menuItemId: "mit_saumon",
            nameFr: "Saumon",
            nameEn: "Salmon",
            qty: 1,
          }),
        ],
      }),
      ticket({
        id: "kds_3",
        station: "bar",
        course: "drink",
        firedAt: isoMinutesAgo(1),
        items: [
          item({
            id: "kti_3a",
            menuItemId: "mit_cocktail",
            nameFr: "Cocktail",
            nameEn: "Cocktail",
            qty: 1,
          }),
        ],
      }),
    ];
    const view = buildLineView(snapshot(tickets), { station: "chaud", course: "all" }, NOW);
    expect(view.allDay).toMatchObject({
      totalQty: 3,
      activeTickets: 2,
      lateTickets: 2,
      criticalTickets: 1,
    });
    expect(view.allDay.items.map((item) => [item.menuItemId, item.qty])).toEqual([
      ["mit_poulet", 2],
      ["mit_saumon", 1],
    ]);
  });
});

describe("KDS expo model", () => {
  it("groups tables by course, shows all station statuses, and pins late tables first", () => {
    const snapshotValue = snapshot(
      [
        ticket({
          id: "kds_main_chaud",
          orderId: "ord_a",
          tableId: "tbl_a",
          tableLabel: "D02",
          station: "chaud",
          course: "main",
          firedAt: isoMinutesAgo(5),
        }),
        ticket({
          id: "kds_main_grill",
          orderId: "ord_a",
          tableId: "tbl_a",
          tableLabel: "D02",
          station: "grill",
          course: "main",
          firedAt: isoMinutesAgo(5),
        }),
        ticket({
          id: "kds_starter",
          orderId: "ord_a",
          tableId: "tbl_a",
          tableLabel: "D02",
          station: "garde-manger",
          course: "starter",
          firedAt: isoMinutesAgo(6),
        }),
        ticket({
          id: "kds_main_late",
          orderId: "ord_b",
          tableId: "tbl_b",
          tableLabel: "D05",
          station: "grill",
          course: "main",
          firedAt: isoMinutesAgo(12),
        }),
      ],
      [
        ticket({
          id: "kds_grill_ready",
          orderId: "ord_a",
          tableId: "tbl_a",
          tableLabel: "D02",
          station: "grill",
          course: "main",
          status: "bumped",
          firedAt: isoMinutesAgo(7),
          bumpedAt: isoMinutesAgo(1),
        }),
      ],
    );

    const columns = buildExpoColumns(snapshotValue, "all", NOW);
    expect(columns.map((column) => column.course)).toEqual(["starter", "main"]);
    const mainColumn = columns.find((column) => column.course === "main");
    expect(mainColumn?.cards.map((card) => card.tableLabel)).toEqual(["D05", "D02"]);
    expect(mainColumn?.cards[0]).toMatchObject({
      late: true,
      activeCount: 1,
      stations: [{ station: "grill", status: "fired", ticketIds: ["kds_main_late"] }],
    });
    const d02 = mainColumn?.cards[1];
    expect(d02?.stations).toEqual([
      { station: "chaud", status: "fired", ticketIds: ["kds_main_chaud"] },
      { station: "grill", status: "fired", ticketIds: ["kds_main_grill"] },
    ]);

    const filtered = buildExpoColumns(snapshotValue, "starter", NOW);
    expect(filtered.map((column) => column.course)).toEqual(["starter"]);
  });

  it("marks a station ready when only its bumped ticket remains for the table/course", () => {
    const snapshotValue = snapshot(
      [
        ticket({
          id: "kds_chaud",
          orderId: "ord_a",
          station: "chaud",
          course: "main",
        }),
      ],
      [
        ticket({
          id: "kds_grill_done",
          orderId: "ord_a",
          station: "grill",
          course: "main",
          status: "bumped",
          bumpedAt: isoMinutesAgo(1),
        }),
      ],
    );
    const [main] = buildExpoColumns(snapshotValue, "main", NOW);
    expect(main?.cards[0]?.stations).toEqual([
      { station: "chaud", status: "fired", ticketIds: ["kds_chaud"] },
      { station: "grill", status: "ready", ticketIds: ["kds_grill_done"] },
    ]);
  });
});

describe("KDS optimistic mutations and hub merge", () => {
  it("moves a ticket between fired/bumped rails and recomputes all-day counts", () => {
    const snapshotValue = snapshot([
      ticket({ id: "kds_1", firedAt: isoMinutesAgo(2) }),
      ticket({ id: "kds_2", station: "grill", firedAt: isoMinutesAgo(3) }),
    ]);
    const bumped = withBumpedTicket(snapshotValue, "kds_1", new Date(NOW).toISOString());
    expect(bumped.tickets.map((entry) => entry.id)).toEqual(["kds_2"]);
    const bumpedTicket = bumped.bumped[0];
    expect(bumpedTicket).toMatchObject({
      id: "kds_1",
      status: "bumped",
      bumpedAt: new Date(NOW).toISOString(),
    });
    expect(bumpedTicket?.items[0]?.status).toBe("bumped");
    expect(bumped.allDay.totalQty).toBe(1);
    expect(withBumpedTicket(bumped, "kds_1", new Date(NOW).toISOString())).toBe(bumped);

    const recalled = withRecalledTicket(bumped, "kds_1");
    expect(recalled.bumped).toEqual([]);
    expect(recalled.tickets.find((entry) => entry.id === "kds_1")).toMatchObject({
      status: "fired",
      bumpedAt: null,
      firedAt: snapshotValue.tickets[0]?.firedAt,
    });
    expect(recalled.allDay.totalQty).toBe(2);
  });

  it("fires every remaining station ticket for an expo course", () => {
    const snapshotValue = snapshot([
      ticket({ id: "kds_a", orderId: "ord_a", course: "main" }),
      ticket({ id: "kds_b", orderId: "ord_a", course: "main", station: "grill" }),
      ticket({ id: "kds_c", orderId: "ord_a", course: "dessert", station: "patisserie" }),
      ticket({ id: "kds_d", orderId: "ord_b", course: "main" }),
    ]);
    const fired = withBumpedCourse(snapshotValue, "ord_a", "main", new Date(NOW).toISOString());
    expect(fired.tickets.map((entry) => entry.id).sort()).toEqual(["kds_c", "kds_d"]);
    expect(fired.bumped.map((entry) => entry.id).sort()).toEqual(["kds_a", "kds_b"]);
    expect(fired.allDay.totalQty).toBe(2);
    expect(withBumpedCourse(fired, "ord_a", "main", new Date(NOW).toISOString())).toBe(fired);
  });

  it("merges hub-delivered tickets without duplicates", () => {
    const snapshotValue = snapshot([ticket({ id: "kds_1" })]);
    const hubTicket = ticket({ id: "kds_hub", orderId: "ord_hub", tableLabel: "D08" });
    const merged = withHubTicket(snapshotValue, hubTicket);
    expect(merged.tickets.map((entry) => entry.id).sort()).toEqual(["kds_1", "kds_hub"]);
    expect(merged.allDay.totalQty).toBe(2);
    const again = withHubTicket(merged, hubTicket);
    expect(again.tickets).toHaveLength(2);
    expect(recallTickets(snapshot([], [ticket({ id: "kds_b", status: "bumped" })]))).toHaveLength(
      1,
    );
  });

  it("derives station filter options from the snapshot and known stations", () => {
    const snapshotValue = snapshot([
      ticket({ id: "kds_custom", station: "dessert-custom", course: "dessert" }),
    ]);
    expect(selectStationOptions(snapshotValue)).toEqual([
      "garde-manger",
      "chaud",
      "grill",
      "patisserie",
      "bar",
      "pass",
      "dessert-custom",
    ]);
  });
});

describe("KDS offline cache and outbox", () => {
  it("persists snapshots and pending ops, rejecting malformed payloads", () => {
    const snapshotValue = snapshot([ticket({ id: "kds_1" })]);
    expect(kdsSnapshotCacheKey("ven_a")).toBe("vif.kds.cache.ven_a");
    expect(kdsOutboxKey("ven_a")).toBe("vif.kds.outbox.ven_a");
    expect(parseStoredSnapshot(JSON.stringify(snapshotValue))).toEqual(snapshotValue);
    expect(parseStoredSnapshot(null)).toBeNull();
    expect(parseStoredSnapshot("{bad")).toBeNull();
    expect(parseStoredSnapshot(JSON.stringify({ serverTime: 1 }))).toBeNull();

    const op: KdsPendingOp = {
      id: "op_1",
      kind: "bump",
      ticketId: "kds_1",
      createdAt: new Date(NOW).toISOString(),
    };
    const ops = appendPendingOp([], op);
    expect(removePendingOp(ops, "op_missing")).toEqual(ops);
    expect(removePendingOp(ops, "op_1")).toEqual([]);
    expect(
      parseStoredOps(
        JSON.stringify([
          op,
          { id: "op_2", kind: "course_ready", orderId: "ord_1", course: "main", createdAt: "x" },
          { id: "op_bad", kind: "bump", createdAt: "x" },
          { id: "op_bad2", kind: "unknown", ticketId: "k", createdAt: "x" },
        ]),
      ),
    ).toEqual([
      op,
      { id: "op_2", kind: "course_ready", orderId: "ord_1", course: "main", createdAt: "x" },
    ]);
    expect(parseStoredOps(null)).toEqual([]);
    expect(parseStoredOps("nope")).toEqual([]);
  });

  it("replays pending offline ops onto the cached snapshot in order", () => {
    const snapshotValue = snapshot([
      ticket({ id: "kds_1", orderId: "ord_1", course: "main" }),
      ticket({ id: "kds_2", orderId: "ord_1", course: "main", station: "grill" }),
      ticket({ id: "kds_3", orderId: "ord_1", course: "dessert", station: "patisserie" }),
    ]);
    const nowIso = new Date(NOW).toISOString();
    const applied = applyPendingOps(snapshotValue, [
      { id: "op_1", kind: "bump", ticketId: "kds_1", createdAt: nowIso },
      { id: "op_2", kind: "course_ready", orderId: "ord_1", course: "main", createdAt: nowIso },
      { id: "op_3", kind: "recall", ticketId: "kds_1", createdAt: nowIso },
    ]);
    expect(applied.tickets.map((entry) => entry.id).sort()).toEqual(["kds_1", "kds_3"]);
    expect(applied.bumped.map((entry) => entry.id)).toEqual(["kds_2"]);
    expect(applied.allDay.totalQty).toBe(2);
  });
});
