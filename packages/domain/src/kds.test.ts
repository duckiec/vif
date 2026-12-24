import { describe, expect, it } from "vitest";
import {
  canonicalKdsStation,
  fallbackKdsStation,
  formatKdsElapsed,
  kdsChimeEvents,
  kdsTicketAge,
  resolveKdsStation,
  summarizeKdsTickets,
} from "./kds.js";

const NOW = Date.parse("2027-03-23T23:00:00.000Z");

function minutesAgo(minutes: number): string {
  return new Date(NOW - minutes * 60_000).toISOString();
}

describe("KDS rules", () => {
  it("routes stations to canonical keys and falls back by course/kind (AT-KDS-01)", () => {
    expect(canonicalKdsStation("Garde-manger")).toBe("garde-manger");
    expect(canonicalKdsStation("froid")).toBe("garde-manger");
    expect(canonicalKdsStation("Chaud")).toBe("chaud");
    expect(canonicalKdsStation("Grill")).toBe("grill");
    expect(canonicalKdsStation("Pâtisserie")).toBe("patisserie");
    expect(canonicalKdsStation("Bar")).toBe("bar");
    expect(canonicalKdsStation("pass")).toBe("pass");
    expect(canonicalKdsStation("custom station")).toBeNull();

    expect(resolveKdsStation({ stationName: "grill", course: "main" })).toBe("grill");
    expect(resolveKdsStation({ stationName: null, course: "starter" })).toBe("garde-manger");
    expect(resolveKdsStation({ stationName: null, course: "main" })).toBe("chaud");
    expect(resolveKdsStation({ stationName: null, course: "dessert" })).toBe("patisserie");
    expect(resolveKdsStation({ stationName: null, course: "drink" })).toBe("bar");
    expect(resolveKdsStation({ stationName: null, course: "main", kind: "cocktail" })).toBe("bar");
    expect(fallbackKdsStation("main", "beverage")).toBe("bar");
  });

  it("computes ticket age labels and warning/critical tones at 8 and 15 minutes (AT-KDS-06)", () => {
    expect(kdsTicketAge(minutesAgo(0), NOW)).toMatchObject({
      elapsedLabel: "00:00",
      tone: "fresh",
      warning: false,
      critical: false,
      late: false,
    });
    expect(kdsTicketAge(minutesAgo(7.99), NOW).tone).toBe("fresh");
    expect(kdsTicketAge(minutesAgo(8), NOW)).toMatchObject({
      elapsedLabel: "08:00",
      tone: "warning",
      warning: true,
      late: true,
    });
    expect(kdsTicketAge(minutesAgo(14.5), NOW).tone).toBe("warning");
    expect(kdsTicketAge(minutesAgo(15), NOW)).toMatchObject({
      elapsedLabel: "15:00",
      tone: "critical",
      critical: true,
      late: true,
    });
    expect(kdsTicketAge(minutesAgo(125), NOW).elapsedLabel).toBe("125:00");
    expect(kdsTicketAge(minutesAgo(9), NOW, { warningMinutes: 10 }).tone).toBe("fresh");
    expect(formatKdsElapsed(-5)).toBe("00:00");
  });

  it("emits one chime per new ticket and once when crossing into critical", () => {
    const first = kdsChimeEvents({}, [{ id: "kds_1", firedAt: minutesAgo(2) }], NOW);
    expect(first.events).toEqual([{ ticketId: "kds_1", kind: "new" }]);
    expect(first.tones).toEqual({ kds_1: "fresh" });

    const same = kdsChimeEvents(first.tones, [{ id: "kds_1", firedAt: minutesAgo(9) }], NOW);
    expect(same.events).toEqual([]);
    expect(same.tones).toEqual({ kds_1: "warning" });

    const added = kdsChimeEvents(
      same.tones,
      [
        { id: "kds_1", firedAt: minutesAgo(15) },
        { id: "kds_2", firedAt: minutesAgo(1) },
      ],
      NOW,
    );
    expect(added.events).toEqual([
      { ticketId: "kds_1", kind: "critical" },
      { ticketId: "kds_2", kind: "new" },
    ]);
    expect(added.tones).toEqual({ kds_1: "critical", kds_2: "fresh" });

    const repeat = kdsChimeEvents(
      added.tones,
      [
        { id: "kds_1", firedAt: minutesAgo(16) },
        { id: "kds_2", firedAt: minutesAgo(2) },
      ],
      NOW,
    );
    expect(repeat.events).toEqual([]);
  });

  it("aggregates all-day counts and late/critical tickets (AT-KDS-06)", () => {
    const summary = summarizeKdsTickets(
      [
        {
          firedAt: minutesAgo(2),
          items: [
            { menuItemId: "mit_a", nameFr: "Tartare", nameEn: "Tartare", qty: 2 },
            { menuItemId: "mit_b", nameFr: "Huîtres", nameEn: "Oysters", qty: 1 },
          ],
        },
        {
          firedAt: minutesAgo(9),
          items: [
            { menuItemId: "mit_a", nameFr: "Tartare", nameEn: "Tartare", qty: 1 },
            { menuItemId: "mit_c", nameFr: "Burger", nameEn: "Burger", qty: 0 },
          ],
        },
        {
          firedAt: minutesAgo(16),
          items: [{ menuItemId: "mit_b", nameFr: "Huîtres", nameEn: "Oysters", qty: 3 }],
        },
      ],
      NOW,
    );
    expect(summary.activeTickets).toBe(3);
    expect(summary.lateTickets).toBe(2);
    expect(summary.criticalTickets).toBe(1);
    expect(summary.totalQty).toBe(7);
    expect(summary.items).toEqual([
      { menuItemId: "mit_b", nameFr: "Huîtres", nameEn: "Oysters", qty: 4 },
      { menuItemId: "mit_a", nameFr: "Tartare", nameEn: "Tartare", qty: 3 },
    ]);
  });
});
