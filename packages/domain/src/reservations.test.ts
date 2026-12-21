import { describe, expect, it } from "vitest";
import { normalizeEmail, normalizePhone, phoneMatchDigits } from "./guests.js";
import {
  type AvailabilityJoin,
  type AvailabilityReservation,
  type AvailabilityTable,
  activePacingMaxCovers,
  canMarkNoShow,
  canUndoNoShow,
  computeRate,
  computeReservationAvailability,
  computeWaitlistSuggestions,
  computeWaitQuote,
  formatLocalTime,
  isPatioClosed,
  isWaitlistOverdue,
  noShowGraceEndsAt,
  type PacingRuleInput,
  parseVenueLocalDateTime,
  serviceWindowForDate,
  snapToQuarterHour,
  tableHasConflict,
  turnTimeForParty,
  venueDayBounds,
  waitlistElapsedMinutes,
} from "./reservations.js";

const TZ = "America/Toronto";

function table(overrides: Partial<AvailabilityTable> = {}): AvailabilityTable {
  return {
    id: "tbl_d01",
    label: "D01",
    seats: 2,
    shape: "round",
    floorId: "flr_salle",
    floorName: "Salle",
    sectionId: "sec_a",
    sectionCode: "A",
    status: "available",
    ...overrides,
  };
}

function reservation(overrides: Partial<AvailabilityReservation> = {}): AvailabilityReservation {
  return {
    id: "res_1",
    startAt: "2027-03-26T23:00:00.000Z",
    durationMin: 105,
    partySize: 4,
    status: "confirmed",
    tableId: "tbl_d04",
    tableIds: [],
    ...overrides,
  };
}

const baseTables = [
  table({ id: "tbl_d01", label: "D01", seats: 2, shape: "round" }),
  table({
    id: "tbl_d04",
    label: "D04",
    seats: 4,
    shape: "square",
    sectionId: "sec_b",
    sectionCode: "B",
  }),
  table({
    id: "tbl_d05",
    label: "D05",
    seats: 4,
    shape: "square",
    sectionId: "sec_b",
    sectionCode: "B",
  }),
  table({
    id: "tbl_b01",
    label: "B01",
    seats: 4,
    shape: "high-top",
    sectionId: "sec_c",
    sectionCode: "C",
  }),
  table({ id: "tbl_d02", label: "D02", seats: 2, shape: "square" }),
  table({ id: "tbl_d03", label: "D03", seats: 2, shape: "square" }),
];

describe("reservation engine", () => {
  it("parses venue-local times with DST awareness and rejects nonexistent wall times", () => {
    expect(formatLocalTime(parseVenueLocalDateTime("2027-03-26", "19:00", TZ) as Date, TZ)).toBe(
      "19:00",
    );
    const beforeDst = parseVenueLocalDateTime("2027-03-14", "01:30", TZ);
    expect(beforeDst).not.toBeNull();
    expect(formatLocalTime(beforeDst as Date, TZ)).toBe("01:30");
    expect(parseVenueLocalDateTime("2027-03-14", "02:30", TZ)).toBeNull();
    expect(parseVenueLocalDateTime("2027-03-14", "02:00", TZ)).toBeNull();
    const afterDst = parseVenueLocalDateTime("2027-03-14", "03:30", TZ);
    expect(afterDst).not.toBeNull();
    expect(formatLocalTime(afterDst as Date, TZ)).toBe("03:30");
    expect(parseVenueLocalDateTime("2027-02-30", "19:00", TZ)).toBeNull();
    expect(parseVenueLocalDateTime("2027-03-14", "25:00", TZ)).toBeNull();
    const bounds = venueDayBounds("2027-03-14", TZ);
    expect(bounds?.end.getTime() ?? 0).toBeGreaterThan(bounds?.start.getTime() ?? 0);
    // 2027-03-14 is a 23-hour spring-forward day in Toronto.
    expect((bounds!.end.getTime() - bounds!.start.getTime()) / 3_600_000).toBe(23);
  });

  it("defines dinner/brunch windows, closures, and turn times by party size", () => {
    const fridayDinner = serviceWindowForDate("2027-03-26", "dinner");
    expect(fridayDinner).toMatchObject({
      startMinute: 1020,
      endMinute: 1320,
      lastSeatingMinute: 1305,
    });
    expect(serviceWindowForDate("2027-03-22", "dinner")).toBeNull(); // Monday
    expect(serviceWindowForDate("2027-03-27", "brunch")).toMatchObject({
      startMinute: 600,
      lastSeatingMinute: 825,
    });
    expect(serviceWindowForDate("2027-03-23", "brunch")).toBeNull();
    expect(turnTimeForParty(2)).toBe(80);
    expect(turnTimeForParty(4)).toBe(105);
    expect(turnTimeForParty(6)).toBe(130);
    expect(isPatioClosed("2027-03-26", "Terrasse")).toBe(true);
    expect(isPatioClosed("2027-07-15", "Terrasse")).toBe(false);
    expect(isPatioClosed("2027-10-16", "Terrasse")).toBe(true);
    expect(isPatioClosed("2027-03-26", "Salle")).toBe(false);
  });

  it("limits 2-top availability to 2-tops/high-tops/counters and returns turn time", () => {
    const result = computeReservationAvailability({
      dateIso: "2027-03-23",
      timeZone: TZ,
      service: "dinner",
      partySize: 2,
      tables: baseTables,
      joins: [],
      reservations: [],
      pacingRules: [],
    });
    expect(result.closed).toBe(false);
    expect(result.turnMin).toBe(80);
    const slot = result.slots.find((entry) => entry.time === "19:00");
    expect(slot, "19:00 slot exists").toBeTruthy();
    const labels = slot?.options.flatMap((option) => option.labels).sort();
    expect(labels).toEqual(["B01", "D01", "D02", "D03"]);
    expect(labels).not.toContain("D04");
    expect(slot?.options.every((option) => option.combination === false)).toBe(true);
  });

  it("offers joinable table combos for larger parties and respects join occupancy", () => {
    const joins: AvailabilityJoin[] = [{ tableAId: "tbl_d02", tableBId: "tbl_d03" }];
    const result = computeReservationAvailability({
      dateIso: "2027-03-23",
      timeZone: TZ,
      service: "dinner",
      partySize: 4,
      tables: [baseTables[0]!, baseTables[4]!, baseTables[5]!],
      joins,
      reservations: [],
      pacingRules: [],
    });
    const slot = result.slots.find((entry) => entry.time === "19:00");
    const combo = slot?.options.find((option) => option.combination);
    expect(combo).toMatchObject({
      tableIds: ["tbl_d02", "tbl_d03"],
      labels: ["D02", "D03"],
      totalSeats: 4,
      combination: true,
    });
    expect(result.turnMin).toBe(105);

    const occupied = computeReservationAvailability({
      dateIso: "2027-03-23",
      timeZone: TZ,
      service: "dinner",
      partySize: 4,
      tables: [baseTables[0]!, baseTables[4]!, baseTables[5]!],
      joins,
      reservations: [
        reservation({
          startAt: parseVenueLocalDateTime("2027-03-23", "18:30", TZ)!.toISOString(),
          durationMin: 80,
          partySize: 2,
          tableId: "tbl_d02",
        }),
      ],
      pacingRules: [],
    });
    const occupiedSlot = occupied.slots.find((entry) => entry.time === "19:00");
    expect(occupiedSlot).toBeUndefined();
    expect(occupied.unavailableTimes).toContain("19:00");
  });

  it("honours pacing ceilings per slot and manager rule windows", () => {
    const rules: PacingRuleInput[] = [
      {
        dayOfWeek: 2,
        service: "dinner",
        startMinute: 19 * 60,
        endMinute: 20 * 60,
        slotMinutes: 15,
        maxCovers: 4,
      },
    ];
    expect(activePacingMaxCovers(rules, 2, "dinner", 19 * 60, 20)).toBe(4);
    expect(activePacingMaxCovers(rules, 2, "dinner", 20 * 60, 20)).toBe(20);
    const existingStart = parseVenueLocalDateTime("2027-03-23", "19:00", TZ)!;
    const result = computeReservationAvailability({
      dateIso: "2027-03-23",
      timeZone: TZ,
      service: "dinner",
      partySize: 4,
      tables: baseTables,
      joins: [],
      reservations: [
        reservation({
          id: "res_existing",
          startAt: existingStart.toISOString(),
          partySize: 2,
          tableId: "tbl_d01",
        }),
      ],
      pacingRules: rules,
    });
    expect(result.slots.some((slot) => slot.time === "19:00")).toBe(false);
    expect(result.unavailableTimes).toContain("19:00");
    expect(result.slots.some((slot) => slot.time === "19:15")).toBe(true);
    expect(result.slots.some((slot) => slot.time === "20:00")).toBe(true);
  });

  it("prefers lower section load when two tables fit and hides closed patio", () => {
    const start = parseVenueLocalDateTime("2027-03-26", "19:00", TZ)!;
    const tables = [
      table({ id: "tbl_a1", label: "A01", seats: 2, sectionId: "sec_a", sectionCode: "A" }),
      table({ id: "tbl_a4", label: "A04", seats: 4, sectionId: "sec_a", sectionCode: "A" }),
      table({ id: "tbl_b4", label: "B04", seats: 4, sectionId: "sec_b", sectionCode: "B" }),
      table({
        id: "tbl_pat",
        label: "PAT01",
        seats: 4,
        floorName: "Terrasse",
        sectionId: "sec_c",
        sectionCode: "C",
      }),
    ];
    const result = computeReservationAvailability({
      dateIso: "2027-03-26",
      timeZone: TZ,
      service: "dinner",
      partySize: 4,
      tables,
      joins: [],
      reservations: [
        // A busy reservation on another A table loads section A while A04/B04 stay free.
        reservation({
          id: "res_busy_a",
          tableId: "tbl_a1",
          startAt: start.toISOString(),
          durationMin: 105,
          partySize: 2,
        }),
      ],
      pacingRules: [],
    });
    const slot = result.slots.find((entry) => entry.time === "19:00");
    const labels = slot?.options.map((option) => option.labels[0]);
    // B04 has section load 0 and wins the tie on seats; A04 is free but section A is loaded.
    expect(labels).toEqual(["B04", "A04"]);
    expect(slot?.options[0]?.sectionLoad).toBe(0);
    expect(slot?.options[1]?.sectionLoad).toBe(2);
    expect(slot?.options.some((option) => option.labels.includes("PAT01"))).toBe(false);
  });

  it("omits slots with no table and surfaces waitlist emptiness", () => {
    const result = computeReservationAvailability({
      dateIso: "2027-03-26",
      timeZone: TZ,
      service: "dinner",
      partySize: 6,
      tables: [table({ id: "tbl_d01", label: "D01", seats: 2 })],
      joins: [],
      reservations: [],
      pacingRules: [],
    });
    expect(result.slots).toEqual([]);
    expect(result.unavailableTimes).toContain("19:00");
    expect(result.unavailableTimes).toEqual(result.allTimes);
  });

  it("parses date-specific availability across DST nights without throwing", () => {
    const result = computeReservationAvailability({
      dateIso: "2027-03-14",
      timeZone: TZ,
      service: "dinner",
      partySize: 2,
      tables: [table()],
      joins: [],
      reservations: [],
      pacingRules: [],
    });
    expect(result.closed).toBe(false);
    expect(result.slots.find((slot) => slot.time === "19:00")?.startAt).toBe(
      parseVenueLocalDateTime("2027-03-14", "19:00", TZ)!.toISOString(),
    );
  });

  it("returns wait quote ranges from p50/p80 samples and shifts for waiting parties", () => {
    const quote = computeWaitQuote({ samples: [10, 15, 20, 25, 30, 35, 40], partySize: 3 });
    expect(quote.quotedMin).toBe(25);
    expect(quote.quotedMax).toBe(35);
    expect(quote.quotedMax).toBeGreaterThan(quote.quotedMin);
    const fallback = computeWaitQuote({ samples: [], partySize: 2 });
    expect(fallback.quotedMax).toBeGreaterThan(fallback.quotedMin);
    const shifted = computeWaitQuote({
      samples: [20],
      partySize: 2,
      waitingAhead: 5,
    });
    expect(shifted.quotedMin).toBeGreaterThan(fallback.quotedMin);
    expect(shifted.quotedMax).toBeGreaterThanOrEqual(shifted.quotedMin + 5);
    // Never a single number when a single sample is provided.
    const single = computeWaitQuote({ samples: [25], partySize: 2 });
    expect(single.quotedMax).toBeGreaterThan(single.quotedMin);
  });

  it("detects table conflicts across combined table ids and excludes moved reservations", () => {
    const start = parseVenueLocalDateTime("2027-03-26", "19:00", TZ)!;
    const existing = reservation({
      id: "res_combo",
      tableId: "tbl_d02",
      tableIds: ["tbl_d02", "tbl_d03"],
      startAt: parseVenueLocalDateTime("2027-03-26", "18:00", TZ)!.toISOString(),
      durationMin: 105,
      partySize: 4,
    });
    expect(tableHasConflict([existing], ["tbl_d03"], start, 105)).toBe(true);
    expect(tableHasConflict([existing], ["tbl_d05"], start, 105)).toBe(false);
    expect(tableHasConflict([existing], ["tbl_d03"], start, 105, "res_combo")).toBe(false);
  });

  it("enforces the no-show grace period, manager override, and five-minute undo", () => {
    const startAt = new Date("2027-03-26T23:00:00.000Z");
    const beforeGrace = new Date(startAt.getTime() + 14 * 60_000);
    const atGrace = new Date(startAt.getTime() + 15 * 60_000);
    expect(noShowGraceEndsAt(startAt).toISOString()).toBe("2027-03-26T23:15:00.000Z");
    expect(canMarkNoShow(startAt, beforeGrace)).toBe(false);
    expect(canMarkNoShow(startAt, atGrace)).toBe(true);
    expect(canMarkNoShow(startAt, beforeGrace, true)).toBe(true);

    const noShowAt = new Date("2027-03-27T00:00:00.000Z");
    expect(canUndoNoShow(noShowAt, new Date(noShowAt.getTime() + 4 * 60_000))).toBe(true);
    expect(canUndoNoShow(noShowAt, new Date(noShowAt.getTime() + 6 * 60_000))).toBe(false);
  });

  it("normalizes phone/email and waitlist timing/suggestions", () => {
    expect(normalizePhone("(514) 555-0101")).toBe("+15145550101");
    expect(normalizePhone("5145550101")).toBe("+15145550101");
    expect(normalizePhone("1 514 555 0101")).toBe("+15145550101");
    expect(normalizePhone("12")).toBeNull();
    expect(phoneMatchDigits("(514) 555-0101")).toBe("5145550101");
    expect(normalizeEmail(" Camille@Example.TEST ")).toBe("camille@example.test");
    expect(normalizeEmail("not-an-email")).toBeNull();

    const now = new Date("2027-03-26T23:52:00.000Z");
    const createdAt = new Date("2027-03-26T23:24:00.000Z");
    expect(waitlistElapsedMinutes(createdAt, now)).toBe(28);
    expect(isWaitlistOverdue({ createdAt, quotedMax: 25 }, now)).toBe(true);
    expect(isWaitlistOverdue({ createdAt, quotedMax: 30 }, now)).toBe(false);

    expect(
      computeWaitlistSuggestions({
        entries: [{ id: "wtl_1", partySize: 3, createdAt, quotedMax: 25 }],
        freeTables: [],
        now,
      }),
    ).toEqual([]);
    const suggestions = computeWaitlistSuggestions({
      entries: [
        { id: "wtl_1", partySize: 3, createdAt, quotedMax: 25 },
        { id: "wtl_2", partySize: 2, createdAt, quotedMax: 30 },
      ],
      freeTables: [
        { id: "tbl_d03", label: "D03", seats: 4 },
        { id: "tbl_d04", label: "D04", seats: 4 },
      ],
      now,
    });
    expect(suggestions).toEqual([
      {
        entryId: "wtl_1",
        partySize: 3,
        tableId: "tbl_d03",
        tableLabel: "D03",
        tableSeats: 4,
        waitMin: 28,
        overdue: true,
      },
      {
        entryId: "wtl_2",
        partySize: 2,
        tableId: "tbl_d04",
        tableLabel: "D04",
        tableSeats: 4,
        waitMin: 28,
        overdue: false,
      },
    ]);
  });

  it("computes rates and snaps timestamps to quarter hours", () => {
    expect(computeRate(3, 25)).toBe(0.12);
    expect(computeRate(0, 0)).toBe(0);
    const snapped = snapToQuarterHour(new Date("2027-03-26T23:22:30.000Z"), TZ);
    expect(snapped.toISOString()).toBe("2027-03-26T23:15:00.000Z");
  });
});
