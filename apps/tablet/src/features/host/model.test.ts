import { describe, expect, it } from "vitest";
import {
  applyOptimisticBlock,
  applyOptimisticMerge,
  applyOptimisticSeat,
  applyOptimisticTransfer,
  cloneBoard,
  DEFAULT_TURN_MIN,
  elapsedParts,
  elapsedSecondsSince,
  formatElapsedCompact,
  groupReservationSlots,
  isWaitlistOverdue,
  liveSnapshotTimers,
  liveTimer,
  sortWaitlist,
  timerToneAt,
  waitlistElapsedSeconds,
} from "./model";
import type {
  HostBoardReservation,
  HostBoardSnapshot,
  HostBoardTable,
  HostBoardWaitlistEntry,
} from "./types";

const SERVER_NOW = "2027-03-26T23:42:00.000Z";

function table(overrides: Partial<HostBoardTable> = {}): HostBoardTable {
  return {
    id: "tbl_d01",
    label: "D01",
    seats: 4,
    shape: "square",
    x: 60,
    y: 60,
    w: 128,
    h: 96,
    rotation: 0,
    joinable: false,
    accessible: false,
    status: "available",
    dbStatus: "available",
    sectionId: "sec_a",
    floorId: "flr_salle",
    floorName: "Salle",
    notes: null,
    session: null,
    reservation: null,
    timer: null,
    blockReason: null,
    ...overrides,
  };
}

function reservation(overrides: Partial<HostBoardReservation> = {}): HostBoardReservation {
  return {
    id: "res_1",
    guestId: "gst_1",
    guestName: "Camille Tremblay",
    partySize: 4,
    startAt: "2027-03-26T23:00:00.000Z",
    durationMin: 105,
    status: "confirmed",
    source: "web",
    tableId: "tbl_d01",
    tableLabel: "D01",
    notes: "VIP",
    seatedAt: null,
    vip: true,
    allergies: [{ allergen: "crustacés", severity: "severe" }],
    ...overrides,
  };
}

function waitlistEntry(overrides: Partial<HostBoardWaitlistEntry> = {}): HostBoardWaitlistEntry {
  return {
    id: "wtl_1",
    guestId: "gst_2",
    guestName: "Alex Roy",
    partySize: 3,
    quotedMin: 20,
    quotedMax: 30,
    status: "waiting",
    notes: null,
    createdAt: "2027-03-26T23:14:00.000Z",
    seatedAt: null,
    vip: false,
    allergies: [],
    ...overrides,
  };
}

function makeBoard(): HostBoardSnapshot {
  const d01 = table({ id: "tbl_d01", label: "D01", seats: 4 });
  const d02 = table({
    id: "tbl_d02",
    label: "D02",
    seats: 2,
    x: 220,
    status: "seated",
    dbStatus: "seated",
    session: {
      id: "tses_d02",
      covers: 2,
      serverId: "usr_server",
      serverName: "Camille Roy",
      serverInitials: "CR",
      guestId: "gst_3",
      guestName: "Luc Bertrand",
      openedAt: "2027-03-26T23:00:00.000Z",
      status: "open",
      targetTurnMin: DEFAULT_TURN_MIN,
      orderId: "ord_d02",
      checkId: "chk_d02",
      checkTotalCents: 4200,
    },
    timer: { elapsedSeconds: 42 * 60, targetMin: DEFAULT_TURN_MIN, tone: "normal" },
  });
  const d03 = table({
    id: "tbl_d03",
    label: "D03",
    seats: 2,
    x: 380,
    status: "reserved",
    dbStatus: "available",
  });
  const d04 = table({
    id: "tbl_d04",
    label: "D04",
    seats: 4,
    x: 540,
    status: "seated",
    dbStatus: "seated",
    session: {
      id: "tses_d04",
      covers: 3,
      serverId: "usr_server",
      serverName: "Camille Roy",
      serverInitials: "CR",
      guestId: "gst_4",
      guestName: "Famille Bouchard",
      openedAt: "2027-03-26T22:30:00.000Z",
      status: "open",
      targetTurnMin: 105,
      orderId: "ord_d04",
      checkId: "chk_d04",
      checkTotalCents: 8800,
    },
    timer: { elapsedSeconds: 72 * 60, targetMin: 105, tone: "normal" },
  });
  const resForD03 = reservation({
    id: "res_d03",
    guestId: "gst_5",
    guestName: "Priya Sharma",
    partySize: 2,
    tableId: "tbl_d03",
    tableLabel: "D03",
    startAt: "2027-03-26T23:15:00.000Z",
    durationMin: 80,
  });
  d03.reservation = resForD03;
  const resForD01 = reservation({ id: "res_d01", tableId: "tbl_d01", tableLabel: "D01" });
  d01.reservation = resForD01;
  return {
    venue: { id: "ven_1", name: "Maison Orme", timezone: "America/Toronto" },
    serviceDate: "2027-03-26",
    serverTime: SERVER_NOW,
    serviceWindow: {
      opensAt: "2027-03-26T21:00:00.000Z",
      closesAt: "2027-03-27T02:00:00.000Z",
    },
    floors: [
      {
        id: "flr_salle",
        name: "Salle",
        width: 1200,
        height: 800,
        version: 1,
        sections: [{ id: "sec_a", code: "A", name: "Façade", color: "amber", sortOrder: 1 }],
        sectionBalances: [
          {
            id: "sec_a",
            code: "A",
            name: "Façade",
            color: "amber",
            sortOrder: 1,
            floorId: "flr_salle",
            floorName: "Salle",
            servers: [{ id: "usr_server", name: "Camille Roy", initials: "CR" }],
            tables: 4,
            seats: 12,
            openTables: 2,
            openCovers: 5,
            reservedCovers: 2,
            availableTables: 2,
          },
        ],
        joins: [],
        objects: [],
        tables: [d01, d02, d03, d04],
      },
    ],
    reservations: [resForD01, resForD03],
    waitlist: [waitlistEntry()],
    servers: [{ id: "usr_server", name: "Camille Roy", initials: "CR" }],
    summary: {
      reservationCount: 2,
      reservationCovers: 6,
      waitlistCount: 1,
      waitlistCovers: 3,
      seatedTables: 2,
      seatedCovers: 5,
      availableTables: 2,
      openChecksTotalCents: 13000,
      turnMin: 105,
    },
    pacing: {
      level: "quiet",
      peakCovers: 4,
      slots: [
        { startAt: "2027-03-26T21:00:00.000Z", covers: 4, level: "quiet" },
        { startAt: "2027-03-26T21:15:00.000Z", covers: 0, level: "quiet" },
      ],
    },
  };
}

describe("host board model", () => {
  it("computes elapsed seconds from the server clock and never goes negative", () => {
    expect(elapsedSecondsSince("2027-03-26T23:00:00.000Z", Date.parse(SERVER_NOW))).toBe(42 * 60);
    expect(elapsedSecondsSince("2027-03-26T23:50:00.000Z", Date.parse(SERVER_NOW))).toBe(0);
    expect(elapsedSecondsSince("not-a-date", Date.parse(SERVER_NOW))).toBe(0);
  });

  it("turns timer tone amber at 80% and red at 100% of the target turn", () => {
    const target = 105;
    expect(timerToneAt(0, target)).toBe("normal");
    expect(timerToneAt(84 * 60 - 1, target)).toBe("normal");
    expect(timerToneAt(84 * 60, target)).toBe("warning");
    expect(timerToneAt(104 * 60 + 59, target)).toBe("warning");
    expect(timerToneAt(105 * 60, target)).toBe("critical");
    expect(timerToneAt(130 * 60, target)).toBe("critical");
  });

  it("liveTimer recalculates elapsed and tone from openedAt without mutating the snapshot", () => {
    const board = makeBoard();
    const d02 = board.floors[0]?.tables[1];
    expect(d02?.timer?.elapsedSeconds).toBe(42 * 60);
    const live = liveTimer(
      d02?.timer ?? null,
      d02?.session?.openedAt ?? null,
      Date.parse(SERVER_NOW) + 43 * 60_000,
    );
    expect(live).toEqual({
      elapsedSeconds: 85 * 60,
      targetMin: 105,
      tone: "warning",
    });
    expect(d02?.timer?.elapsedSeconds).toBe(42 * 60);
    expect(liveTimer(null, null, Date.now())).toBeNull();
    const timedBoard = liveSnapshotTimers(board, Date.parse(SERVER_NOW) + 64 * 60_000);
    const liveD02 = timedBoard.floors[0]?.tables[1];
    expect(liveD02?.timer?.tone).toBe("critical");
    expect(board.floors[0]?.tables[1]?.timer?.tone).toBe("normal");
  });

  it("formats compact tile timers and elapsed parts for aria labels", () => {
    expect(formatElapsedCompact(0)).toBe("0m");
    expect(formatElapsedCompact(42 * 60 + 30)).toBe("42m");
    expect(formatElapsedCompact(65 * 60)).toBe("1h05");
    expect(formatElapsedCompact(125 * 60)).toBe("2h05");
    expect(elapsedParts(65 * 60 + 10)).toEqual({ hours: 1, minutes: 5 });
    expect(elapsedParts(42 * 60)).toEqual({ hours: 0, minutes: 42 });
  });

  it("computes waitlist wait, turns amber past quoted max, and sorts longest wait first", () => {
    const nowMs = Date.parse("2027-03-26T23:42:00.000Z");
    const within = waitlistEntry({ id: "wtl_within", createdAt: "2027-03-26T23:12:00.000Z" });
    const overdue = waitlistEntry({
      id: "wtl_overdue",
      partySize: 5,
      createdAt: "2027-03-26T22:50:00.000Z",
    });
    const atLimit = waitlistEntry({ id: "wtl_limit", createdAt: "2027-03-26T23:12:00.000Z" });
    expect(waitlistElapsedSeconds(within.createdAt, nowMs)).toBe(30 * 60);
    expect(isWaitlistOverdue(within, nowMs)).toBe(false);
    expect(isWaitlistOverdue(atLimit, nowMs)).toBe(false);
    expect(isWaitlistOverdue(overdue, nowMs)).toBe(true);
    const sorted = sortWaitlist([within, overdue], nowMs);
    expect(sorted.map((entry) => entry.id)).toEqual(["wtl_overdue", "wtl_within"]);
    const tie = sortWaitlist(
      [
        waitlistEntry({ id: "a", createdAt: "2027-03-26T23:12:00.000Z", partySize: 2 }),
        waitlistEntry({ id: "b", createdAt: "2027-03-26T23:12:00.000Z", partySize: 4 }),
      ],
      nowMs,
    );
    expect(tie.map((entry) => entry.id)).toEqual(["b", "a"]);
  });

  it("groups reservations into local 30-minute slots in venue time", () => {
    const reservations = [
      reservation({ id: "r1", startAt: "2027-03-26T23:05:00.000Z" }),
      reservation({ id: "r2", startAt: "2027-03-26T23:25:00.000Z" }),
      reservation({ id: "r3", startAt: "2027-03-26T23:35:00.000Z" }),
    ];
    const grouped = groupReservationSlots(reservations, "America/Toronto");
    expect(grouped.map((group) => group.label)).toEqual(["19:00", "19:30"]);
    expect(grouped[0]?.items.map((item) => item.id)).toEqual(["r1", "r2"]);
    expect(grouped[1]?.items.map((item) => item.id)).toEqual(["r3"]);
  });

  it("optimistically seats a reservation with covers, server, timer, and waitlist conversion", () => {
    const board = makeBoard();
    const before = cloneBoard(board);
    const seated = applyOptimisticSeat(board, {
      tableId: "tbl_d01",
      covers: 4,
      serverId: "usr_server",
      reservationId: "res_d01",
      nowIso: SERVER_NOW,
    });
    const d01 = seated.floors[0]?.tables[0];
    expect(d01?.status).toBe("seated");
    expect(d01?.session).toMatchObject({
      covers: 4,
      serverId: "usr_server",
      serverName: "Camille Roy",
      guestName: "Camille Tremblay",
      openedAt: SERVER_NOW,
    });
    expect(d01?.timer).toEqual({ elapsedSeconds: 0, targetMin: DEFAULT_TURN_MIN, tone: "normal" });
    expect(seated.reservations.find((entry) => entry.id === "res_d01")).toMatchObject({
      status: "seated",
      tableLabel: "D01",
    });
    expect(seated.summary.seatedTables).toBe(3);
    expect(seated.summary.seatedCovers).toBe(9);
    expect(seated.floors[0]?.sectionBalances[0]).toMatchObject({
      openTables: 3,
      openCovers: 9,
      reservedCovers: 2,
    });
    expect(board).toEqual(before);

    const converted = applyOptimisticSeat(board, {
      tableId: "tbl_d01",
      covers: 3,
      waitlistEntryId: "wtl_1",
    });
    expect(converted.waitlist).toEqual([]);
    expect(converted.summary.waitlistCount).toBe(0);
    expect(converted.floors[0]?.tables[0]?.session?.guestName).toBe("Alex Roy");
  });

  it("optimistically transfers the open session and marks the old table dirty", () => {
    const board = makeBoard();
    const moved = applyOptimisticTransfer(board, "tbl_d02", "tbl_d01");
    const source = moved.floors[0]?.tables[1];
    const target = moved.floors[0]?.tables[0];
    expect(source).toMatchObject({
      status: "dirty",
      dbStatus: "dirty",
      session: null,
      timer: null,
    });
    expect(target?.status).toBe("seated");
    expect(target?.session?.id).toBe("tses_d02");
    expect(target?.session?.covers).toBe(2);
    expect(target?.timer?.elapsedSeconds).toBe(42 * 60);
    expect(moved.summary.seatedTables).toBe(2);
    expect(board.floors[0]?.tables[1]?.session?.id).toBe("tses_d02");

    const unchanged = applyOptimisticTransfer(board, "tbl_d01", "tbl_d03");
    expect(unchanged.floors[0]?.tables[2]?.status).toBe("reserved");
  });

  it("optimistically merges two seated sessions, summing covers and checks", () => {
    const board = makeBoard();
    const merged = applyOptimisticMerge(board, "tbl_d04", "tbl_d02");
    const source = merged.floors[0]?.tables[3];
    const target = merged.floors[0]?.tables[1];
    expect(source).toMatchObject({ status: "dirty", session: null, timer: null });
    expect(target?.status).toBe("seated");
    expect(target?.session?.covers).toBe(5);
    expect(target?.session?.checkTotalCents).toBe(13000);
    expect(merged.summary.seatedCovers).toBe(5);
    expect(merged.summary.openChecksTotalCents).toBe(13000);
    expect(board.floors[0]?.tables[3]?.session?.covers).toBe(3);

    const untouched = applyOptimisticMerge(board, "tbl_d01", "tbl_d02");
    expect(untouched).toEqual(board);
  });

  it("optimistically blocks and unblocks a free table, refusing to block an open session", () => {
    const board = makeBoard();
    const blocked = applyOptimisticBlock(board, "tbl_d01", true, "Événement privé");
    expect(blocked.floors[0]?.tables[0]).toMatchObject({
      status: "blocked",
      blockReason: "Événement privé",
    });
    expect(blocked.summary.availableTables).toBe(1);
    const unblocked = applyOptimisticBlock(blocked, "tbl_d01", false);
    expect(unblocked.floors[0]?.tables[0]).toMatchObject({
      status: "available",
      blockReason: null,
    });
    expect(unblocked.summary.availableTables).toBe(2);

    const refused = applyOptimisticBlock(board, "tbl_d02", true, "Test");
    expect(refused.floors[0]?.tables[1]?.status).toBe("seated");
  });

  it("recomputes derived counts for a walk-in seat and ignores a second seat on an occupied table", () => {
    const board = makeBoard();
    const seated = applyOptimisticSeat(board, {
      tableId: "tbl_d01",
      covers: 2,
    });
    const d01 = seated.floors[0]?.tables[0];
    expect(d01?.status).toBe("seated");
    expect(d01?.session?.covers).toBe(2);
    expect(d01?.reservation).toBeNull();
    expect(seated.summary.seatedTables).toBe(3);
    expect(seated.summary.seatedCovers).toBe(7);
    const unchanged = applyOptimisticSeat(seated, { tableId: "tbl_d01", covers: 3 });
    expect(unchanged.floors[0]?.tables[0]?.session?.covers).toBe(2);
  });
});
