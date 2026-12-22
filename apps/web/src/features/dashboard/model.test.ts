import { describe, expect, it } from "vitest";
import {
  dashboardApiPath,
  dashboardCsvHref,
  dashboardPageHref,
  formatComparisonDate,
  formatCurrencyCAD,
  formatDurationMinutes,
  formatHourLabel,
  formatLongDate,
  formatPercentRate,
  formatSignedMinutes,
  formatSignedPercent,
  insightEvidenceHref,
  insightMessageValues,
  insightTone,
  kpiDeltaDisplay,
  kpiValueText,
  niceCountScale,
  parseDashboardFilters,
  verdictTokens,
} from "./model";
import type { DashboardSummary } from "./types";

function normalizeSpaces(value: string): string {
  return value.replace(/[\u00a0\u202f]/g, " ");
}

function baseSummary(overrides: Partial<DashboardSummary> = {}): DashboardSummary {
  return {
    venue: { id: "ven_test", name: "Test", timezone: "America/Toronto", currency: "CAD" },
    date: "2027-03-21",
    dateDefaulted: false,
    today: "2027-03-26",
    boundaryHour: 4,
    generatedAt: "2027-03-26T18:00:00.000Z",
    service: "all",
    compare: "previous",
    dataState: "final",
    isClosedDay: false,
    hoursOpen: 9,
    latestServiceDate: "2027-03-21",
    comparison: { date: "2027-03-14", hasData: true },
    kpis: {
      covers: { value: 155, previous: 150, deltaPct: 3.3, deltaValue: 5 },
      checkAverage: { value: 6594, previous: 6677, deltaPct: -1.2, deltaValue: -83 },
      turnTime: { value: 94.2, previous: 100, deltaPct: -5.8, deltaValue: -5.8 },
      revPash: { value: 2044, previous: 1890, deltaPct: 8.1, deltaValue: 154 },
      netSalesCents: 1_022_140,
      netSalesPreviousCents: 1_001_550,
      netSalesDeltaPct: 2.1,
      hoursOpen: 5,
      availableSeats: 100,
      seatHours: 500,
      sessionsCount: 53,
      openSessionsCount: 0,
      checksCount: 53,
    },
    charts: {
      coversByHour: [],
      turnDistribution: [],
      salesMix: { series: [], totalGrossCents: 0, totalItemsSold: 0 },
      waitlistFunnel: [],
    },
    reservations: {
      total: 73,
      reservedCovers: 0,
      completed: 65,
      confirmed: 0,
      pending: 0,
      seated: 0,
      cancelled: 0,
      noShow: 8,
      noShowCoversLost: 18,
      expected: 73,
      noShowRate: 0.1096,
    },
    waitlist: {
      total: 39,
      waiting: 0,
      called: 4,
      seated: 4,
      conversionRate: 0.1026,
      avgActualWaitMin: 27,
    },
    insights: [],
    ...overrides,
  };
}

describe("dashboard URL filters", () => {
  it("parses URL search params with safe defaults", () => {
    expect(parseDashboardFilters({})).toEqual({ date: null, service: "all", compare: "previous" });
    expect(
      parseDashboardFilters({
        date: "2027-03-21",
        service: "dinner",
        compare: "none",
      }),
    ).toEqual({ date: "2027-03-21", service: "dinner", compare: "none" });
    expect(parseDashboardFilters({ date: "21-03-2027", service: "supper", compare: "x" })).toEqual({
      date: null,
      service: "all",
      compare: "previous",
    });
    expect(
      parseDashboardFilters({ date: ["2027-03-20", "2027-03-21"], service: ["brunch"] }),
    ).toEqual({
      date: "2027-03-20",
      service: "brunch",
      compare: "previous",
    });
  });

  it("builds canonical page, API, and CSV URLs", () => {
    expect(dashboardPageHref({})).toBe("/dashboard");
    expect(dashboardPageHref({ date: "2027-03-21", service: "dinner", compare: "none" })).toBe(
      "/dashboard?date=2027-03-21&service=dinner&compare=none",
    );
    expect(dashboardApiPath("ven_1", { date: "2027-03-21", service: "all" })).toBe(
      "/api/venues/ven_1/reports/summary?date=2027-03-21",
    );
    expect(dashboardApiPath("ven_1", { compare: "none", service: "brunch" })).toBe(
      "/api/venues/ven_1/reports/summary?service=brunch&compare=none",
    );
    const summary = baseSummary({ service: "dinner", compare: "none" });
    expect(dashboardCsvHref(summary, "kpis")).toBe(
      "/api/venues/ven_test/reports/summary?date=2027-03-21&service=dinner&compare=none&format=csv",
    );
    expect(dashboardCsvHref(summary, "turns")).toBe(
      "/api/venues/ven_test/reports/summary?date=2027-03-21&service=dinner&compare=none&format=csv&section=turns",
    );
    expect(dashboardCsvHref(summary, "kpis", "turn_time")).toBe(
      "/api/venues/ven_test/reports/summary?date=2027-03-21&service=dinner&compare=none&format=csv&metric=turn_time",
    );
  });
});

describe("dashboard formatting", () => {
  it("formats localized dates, hours, money, and percentages", () => {
    expect(formatLongDate("fr-CA", "2027-03-21")).toBe("dimanche 21 mars 2027");
    expect(formatLongDate("en-CA", "2027-03-21")).toBe("Sunday, March 21, 2027");
    expect(formatComparisonDate("fr-CA", "2027-03-14")).toBe("dimanche 14 mars");
    expect(formatComparisonDate("en-CA", "2027-03-14")).toBe("Sunday, March 14");
    expect(formatHourLabel("fr-CA", 19)).toBe("19 h");
    expect(formatHourLabel("en-CA", 19)).toBe("7 pm");
    expect(formatHourLabel("en-CA", 12)).toBe("12 pm");
    expect(formatHourLabel("en-CA", 0)).toBe("12 am");
    expect(normalizeSpaces(formatCurrencyCAD("fr-CA", 6760))).toBe("67,60 $");
    expect(formatCurrencyCAD("en-CA", 6760)).toBe("$67.60");
    expect(normalizeSpaces(formatPercentRate("fr-CA", 0.1802))).toBe("18,0 %");
    expect(formatPercentRate("en-CA", 0.1802)).toBe("18.0%");
    expect(formatDurationMinutes("fr-CA", 94.6)).toBe("95 min");
  });

  it("uses signs and the typographic minus for deltas", () => {
    expect(normalizeSpaces(formatSignedPercent("fr-CA", 3.3))).toBe("+3,3 %");
    expect(normalizeSpaces(formatSignedPercent("fr-CA", -1.2))).toBe("−1,2 %");
    expect(normalizeSpaces(formatSignedPercent("fr-CA", 0))).toBe("0,0 %");
    expect(formatSignedPercent("en-CA", 3.3)).toBe("+3.3%");
    expect(formatSignedMinutes("fr-CA", -5.8)).toBe("−5,8 min");
    expect(formatSignedMinutes("fr-CA", 6)).toBe("+6 min");
  });

  it("formats KPI values and direction-aware deltas", () => {
    const summary = baseSummary();
    expect(kpiValueText("covers", summary.kpis.covers, "fr-CA")).toBe("155");
    expect(normalizeSpaces(kpiValueText("checkAverage", summary.kpis.checkAverage, "fr-CA"))).toBe(
      "65,94 $",
    );
    expect(kpiValueText("turnTime", summary.kpis.turnTime, "fr-CA")).toBe("94 min");
    expect(
      kpiValueText(
        "revPash",
        { value: null, previous: null, deltaPct: null, deltaValue: null },
        "fr-CA",
      ),
    ).toBe("—");

    expect(kpiDeltaDisplay("covers", summary.kpis.covers, "fr-CA")).toMatchObject({
      direction: "up",
      tone: "moss",
    });
    expect(kpiDeltaDisplay("checkAverage", summary.kpis.checkAverage, "fr-CA")).toMatchObject({
      direction: "down",
      tone: "red",
    });
    // Turn time: a shorter table is better, so a down arrow is moss, not red.
    expect(kpiDeltaDisplay("turnTime", summary.kpis.turnTime, "fr-CA")).toEqual({
      label: "−5,8 min",
      direction: "down",
      tone: "moss",
    });
    expect(
      kpiDeltaDisplay(
        "turnTime",
        { value: 100, previous: 95, deltaPct: 5.3, deltaValue: 5 },
        "fr-CA",
      ),
    ).toEqual({ label: "+5 min", direction: "up", tone: "red" });
    expect(
      kpiDeltaDisplay(
        "covers",
        { value: 10, previous: null, deltaPct: null, deltaValue: null },
        "fr-CA",
      ),
    ).toBeNull();
  });
});

describe("verdict tokens", () => {
  it("describes faster, slower, steady, and missing comparisons from real figures", () => {
    expect(verdictTokens(baseSummary(), "fr-CA")).toMatchObject({
      inProgress: false,
      trend: "faster",
      minutes: "5,8",
      covers: "155",
    });
    expect(
      verdictTokens(
        baseSummary({
          kpis: {
            ...baseSummary().kpis,
            turnTime: { value: 101, previous: 95, deltaPct: 6.3, deltaValue: 6 },
          },
        }),
        "fr-CA",
      ),
    ).toMatchObject({ trend: "slower", minutes: "6" });
    expect(
      verdictTokens(
        baseSummary({
          kpis: {
            ...baseSummary().kpis,
            turnTime: { value: 95.4, previous: 95, deltaPct: 0.4, deltaValue: 0.4 },
          },
        }),
        "fr-CA",
      ),
    ).toMatchObject({ trend: "steady", minutes: "95" });
    expect(
      verdictTokens(
        baseSummary({
          comparison: { date: null, hasData: false },
          kpis: {
            ...baseSummary().kpis,
            turnTime: { value: 94.2, previous: null, deltaPct: null, deltaValue: null },
          },
        }),
        "fr-CA",
      ),
    ).toMatchObject({ trend: "unknown", minutes: "94" });
    expect(
      verdictTokens(
        baseSummary({
          kpis: {
            ...baseSummary().kpis,
            sessionsCount: 0,
            covers: { ...baseSummary().kpis.covers, value: 0 },
          },
        }),
        "fr-CA",
      ),
    ).toMatchObject({ inProgress: true });
  });

  it("normalizes English verdict numbers to the en-CA locale", () => {
    const tokens = verdictTokens(baseSummary(), "en-CA");
    expect(tokens.covers).toBe("155");
    expect(tokens.netSales).toBe("$10,221.40");
    expect(tokens.minutes).toBe("5.8");
  });
});

describe("chart helpers and insights", () => {
  it("computes nice integer count axes with two to four intervals", () => {
    expect(niceCountScale(0)).toEqual({ top: 1, ticks: [0, 1] });
    expect(niceCountScale(3)).toEqual({ top: 3, ticks: [0, 1, 2, 3] });
    expect(niceCountScale(6)).toEqual({ top: 6, ticks: [0, 2, 4, 6] });
    expect(niceCountScale(54)).toEqual({ top: 60, ticks: [0, 20, 40, 60] });
    expect(niceCountScale(60)).toEqual({ top: 60, ticks: [0, 20, 40, 60] });
    expect(niceCountScale(100)).toEqual({ top: 100, ticks: [0, 50, 100] });
    expect(niceCountScale(135)).toEqual({ top: 150, ticks: [0, 50, 100, 150] });
    for (const value of [1, 7, 12, 37, 99, 250, 999]) {
      const scale = niceCountScale(value);
      expect(scale.top).toBeGreaterThanOrEqual(value);
      expect(scale.ticks[0]).toBe(0);
      expect(scale.ticks[scale.ticks.length - 1]).toBe(scale.top);
      expect(scale.ticks.length).toBeGreaterThanOrEqual(2);
      expect(scale.ticks.length).toBeLessThanOrEqual(5);
    }
  });

  it("maps insights to tones, evidence anchors, and localized values", () => {
    expect(insightTone("warning")).toBe("amber");
    expect(insightTone("positive")).toBe("moss");
    expect(insightTone("info")).toBe("indigo");
    expect(insightEvidenceHref("no-show")).toBe("/reservations");
    expect(insightEvidenceHref("turn")).toBe("#chart-turns");
    expect(insightEvidenceHref("waitlist")).toBe("#chart-waitlist");
    expect(insightEvidenceHref("sales-mix")).toBe("#chart-sales-mix");
    expect(insightEvidenceHref("covers")).toBe("#chart-covers");

    const noShowValues = insightMessageValues(
      {
        code: "no_show_rate_high",
        severity: "warning",
        evidence: "no-show",
        params: { rate: 11, noShow: 8, expected: 73, target: 7 },
      },
      "fr-CA",
    );
    expect(normalizeSpaces(String(noShowValues.rate))).toBe("11,0 %");
    expect(normalizeSpaces(String(noShowValues.target))).toBe("7 %");
    expect(noShowValues.noShow).toBe(8);
    expect(noShowValues.expected).toBe(73);

    const mixFr = insightMessageValues(
      {
        code: "sales_mix_top",
        severity: "info",
        evidence: "sales-mix",
        params: {
          categoryFr: "Plats principaux",
          categoryEn: "Mains",
          share: 53.3,
          revenueCents: 929_600,
        },
      },
      "fr-CA",
    );
    expect(mixFr.category).toBe("Plats principaux");
    expect(normalizeSpaces(String(mixFr.share))).toBe("53,3 %");
    expect(normalizeSpaces(String(mixFr.revenue))).toBe("9 296,00 $");
    const mixEn = insightMessageValues(
      {
        code: "sales_mix_top",
        severity: "info",
        evidence: "sales-mix",
        params: {
          categoryFr: "Plats principaux",
          categoryEn: "Mains",
          share: 53.3,
          revenueCents: 929_600,
        },
      },
      "en-CA",
    );
    expect(mixEn.category).toBe("Mains");
    expect(mixEn.revenue).toBe("$9,296.00");

    const peak = insightMessageValues(
      {
        code: "covers_peak",
        severity: "info",
        evidence: "covers",
        params: { hour: 19, covers: 54, share: 35 },
      },
      "fr-CA",
    );
    expect(peak).toMatchObject({ hour: "19 h", covers: "54" });
    expect(normalizeSpaces(String(peak.share))).toBe("35,0 %");

    const turn = insightMessageValues(
      {
        code: "turn_slower",
        severity: "warning",
        evidence: "turn",
        params: { minutes: 8.5, comparisonDate: "2027-03-14" },
      },
      "fr-CA",
    );
    expect(turn).toEqual({ minutes: "8,5", comparison: "dimanche 14 mars" });
  });
});
