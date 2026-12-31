import { describe, expect, it } from "vitest";
import {
  availableSeatsFromFloors,
  buildCoversByHour,
  buildMenuEngineering,
  buildSalesMix,
  buildServiceInsights,
  buildTurnDistribution,
  buildWaitlistFunnel,
  computeAverageTurnMinutes,
  computeCheckAverageCents,
  computeDeltaPct,
  computeDeltaValue,
  computeRateOrNull,
  computeRevPashCents,
  computeRevPashFromSeatHoursCents,
  DASHBOARD_TARGETS,
  listReportDates,
  previousComparableDateIso,
  REPORT_EXPORT_TTL_SECONDS,
  reportRangeDayCount,
  reportWindow,
  SERVICE_DAY_BOUNDARY_HOUR,
  type ServiceInsightInput,
  serviceDateForInstant,
  serviceDayBounds,
  TURN_BUCKETS,
  turnBucketForMinutes,
  windowHours,
} from "./reports.js";

const TZ = "America/Toronto";

describe("service-day boundaries", () => {
  it("uses the 04:00 venue-timezone boundary rather than midnight", () => {
    expect(SERVICE_DAY_BOUNDARY_HOUR).toBe(4);
    // 03:30 local (EDT, UTC-4) still belongs to the previous service day.
    expect(serviceDateForInstant(new Date("2027-03-21T07:30:00.000Z"), TZ)).toBe("2027-03-20");
    // 04:00 local starts the new service day.
    expect(serviceDateForInstant(new Date("2027-03-21T08:00:00.000Z"), TZ)).toBe("2027-03-21");
    // 23:59 local stays on the same service day.
    expect(serviceDateForInstant(new Date("2027-03-22T03:59:00.000Z"), TZ)).toBe("2027-03-21");
  });

  it("returns DST-safe 04:00 → 04:00 bounds including the 23-hour spring-forward day", () => {
    const regular = serviceDayBounds("2027-03-20", TZ);
    expect(regular?.start.toISOString()).toBe("2027-03-20T08:00:00.000Z");
    expect(regular?.end.toISOString()).toBe("2027-03-21T08:00:00.000Z");

    const dst = serviceDayBounds("2027-03-13", TZ);
    expect(dst?.start.toISOString()).toBe("2027-03-13T09:00:00.000Z");
    expect(dst?.end.toISOString()).toBe("2027-03-14T08:00:00.000Z");
    expect(((dst?.end.getTime() ?? 0) - (dst?.start.getTime() ?? 0)) / 3_600_000).toBe(23);

    expect(serviceDayBounds("2027-02-30", TZ)).toBeNull();
  });
});

describe("report windows", () => {
  it("maps dinner, brunch, and all-day services to local windows and open hours", () => {
    const dinner = reportWindow("2027-03-19", TZ, "dinner");
    expect(dinner?.start.toISOString()).toBe("2027-03-19T21:00:00.000Z");
    expect(dinner?.end.toISOString()).toBe("2027-03-20T02:00:00.000Z");
    expect(dinner?.hoursOpen).toBe(5);
    expect(dinner ? windowHours(dinner) : null).toEqual([17, 18, 19, 20, 21]);

    const brunch = reportWindow("2027-03-20", TZ, "brunch");
    expect(brunch?.hoursOpen).toBe(4);
    expect(brunch ? windowHours(brunch) : null).toEqual([10, 11, 12, 13]);

    const saturday = reportWindow("2027-03-20", TZ, "all");
    expect(saturday?.hoursOpen).toBe(9);
    expect(saturday?.windows.map((entry) => entry.service)).toEqual(["brunch", "dinner"]);
    expect(saturday ? windowHours(saturday) : null).toEqual([10, 11, 12, 13, 17, 18, 19, 20, 21]);
    expect(saturday?.start.toISOString()).toBe("2027-03-20T08:00:00.000Z");
    expect(saturday?.end.toISOString()).toBe("2027-03-21T08:00:00.000Z");

    const tuesday = reportWindow("2027-03-16", TZ, "all");
    expect(tuesday?.hoursOpen).toBe(5);
    expect(tuesday ? windowHours(tuesday) : null).toEqual([17, 18, 19, 20, 21]);
  });

  it("treats Monday and weekday brunch as closed days", () => {
    expect(reportWindow("2027-03-15", TZ, "dinner")).toBeNull();
    expect(reportWindow("2027-03-15", TZ, "brunch")).toBeNull();
    expect(reportWindow("2027-03-17", TZ, "brunch")).toBeNull();
    const monday = reportWindow("2027-03-15", TZ, "all");
    expect(monday?.windows).toEqual([]);
    expect(monday?.hoursOpen).toBe(0);
  });

  it("compares with the same weekday one week earlier", () => {
    expect(previousComparableDateIso("2027-03-21")).toBe("2027-03-14");
    expect(previousComparableDateIso("2027-03-01")).toBe("2027-02-22");
  });
});

describe("KPI formulas", () => {
  it("matches the seeded six-week Maison Orme baselines", () => {
    // 7,560 covers, $514,080 net sales, 252 no-shows / 2,100 reservations, 227 / 1,260 waitlist.
    expect(computeCheckAverageCents(51_408_000, 7_560)).toBe(6800);
    expect(computeAverageTurnMinutes(2_523 * 95.15 * 60, 2_523)).toBe(95.2);
    expect(computeRevPashCents(1_453_340, 100, 5)).toBe(2907);
    expect(computeRateOrNull(252, 2_100)).toBe(0.12);
    expect(computeRateOrNull(227, 1_260)).toBe(0.1802);
  });

  it("returns null instead of dividing by zero", () => {
    expect(computeCheckAverageCents(5000, 0)).toBeNull();
    expect(computeRevPashCents(5000, 0, 5)).toBeNull();
    expect(computeRevPashCents(5000, 100, 0)).toBeNull();
    expect(computeAverageTurnMinutes(0, 0)).toBeNull();
    expect(computeRateOrNull(3, 0)).toBeNull();
  });

  it("computes signed deltas and handles missing comparisons", () => {
    expect(computeDeltaPct(110, 100)).toBe(10);
    expect(computeDeltaPct(90, 100)).toBe(-10);
    expect(computeDeltaPct(100, 0)).toBeNull();
    expect(computeDeltaPct(null, 100)).toBeNull();
    expect(computeDeltaValue(97.5, 101.2)).toBe(-3.7);
    expect(computeDeltaValue(100, null)).toBeNull();
  });

  it("excludes a closed patio from available seats and includes it in season", () => {
    const floors = [
      { name: "Salle", seats: 64 },
      { name: "Bar", seats: 24 },
      { name: "Privé", seats: 12 },
      { name: "Terrasse", seats: 24 },
    ];
    expect(availableSeatsFromFloors(floors, "2027-03-21")).toBe(100);
    expect(availableSeatsFromFloors(floors, "2027-05-01")).toBe(124);
    expect(availableSeatsFromFloors(floors, "2027-10-15")).toBe(124);
    expect(availableSeatsFromFloors(floors, "2027-10-16")).toBe(100);
  });
});

describe("chart builders", () => {
  it("buckets turn times into the four fixed 30-minute histogram bins", () => {
    expect(turnBucketForMinutes(59.9)).toBe("lt90");
    expect(turnBucketForMinutes(80)).toBe("lt90");
    expect(turnBucketForMinutes(89.9)).toBe("lt90");
    expect(turnBucketForMinutes(90)).toBe("90_119");
    expect(turnBucketForMinutes(105)).toBe("90_119");
    expect(turnBucketForMinutes(119.9)).toBe("90_119");
    expect(turnBucketForMinutes(120)).toBe("120_149");
    expect(turnBucketForMinutes(130)).toBe("120_149");
    expect(turnBucketForMinutes(149.9)).toBe("120_149");
    expect(turnBucketForMinutes(150)).toBe("150_plus");
    expect(turnBucketForMinutes(400)).toBe("150_plus");
    expect(TURN_BUCKETS).toHaveLength(4);

    const distribution = buildTurnDistribution([80, 80, 105, 130]);
    expect(distribution.map((row) => row.bucket)).toEqual([
      "lt90",
      "90_119",
      "120_149",
      "150_plus",
    ]);
    expect(distribution.map((row) => row.sessions)).toEqual([2, 1, 1, 0]);
    expect(distribution[0]?.share).toBe(0.5);
    expect(distribution[0]?.minMinutes).toBe(0);
    expect(distribution[0]?.maxMinutes).toBe(90);
    expect(distribution[3]?.maxMinutes).toBeNull();
  });

  it("fills missing hours and computes cover shares", () => {
    const rows = buildCoversByHour(
      [
        { hour: 18, covers: 40, sessions: 10 },
        { hour: 20, covers: 60, sessions: 12 },
      ],
      [17, 18, 19, 20, 21],
    );
    expect(rows.map((row) => row.hour)).toEqual([17, 18, 19, 20, 21]);
    expect(rows.map((row) => row.covers)).toEqual([0, 40, 0, 60, 0]);
    expect(rows[1]?.share).toBe(0.4);
    expect(rows[0]?.share).toBe(0);
  });

  it("keeps the top five sales-mix categories and folds the rest into Autres", () => {
    const source = ["A", "B", "C", "D", "E", "F", "G"].map((name, index) => ({
      categoryId: `cat_${name.toLowerCase()}`,
      nameFr: `Catégorie ${name}`,
      nameEn: `Category ${name}`,
      itemsSold: (7 - index) * 10,
      grossRevenueCents: (7 - index) * 100_000,
    }));
    const result = buildSalesMix(source);
    expect(result.series).toHaveLength(6);
    expect(result.series.slice(0, 5).map((row) => row.categoryId)).toEqual([
      "cat_a",
      "cat_b",
      "cat_c",
      "cat_d",
      "cat_e",
    ]);
    const other = result.series[5];
    expect(other?.isOther).toBe(true);
    expect(other?.categoryId).toBeNull();
    expect(other?.nameFr).toBe("Autres");
    expect(other?.nameEn).toBe("Other");
    expect(other?.categoryCount).toBe(2);
    expect(other?.itemsSold).toBe(30);
    expect(other?.grossRevenueCents).toBe(300_000);
    expect(result.totalGrossCents).toBe(2_800_000);
    expect(result.totalItemsSold).toBe(280);
    const shareSum = result.series.reduce((sum, row) => sum + row.share, 0);
    expect(Math.round(shareSum * 100) / 100).toBe(1);

    const short = buildSalesMix(source.slice(0, 3));
    expect(short.series).toHaveLength(3);
    expect(short.series.some((row) => row.isOther)).toBe(false);
  });

  it("builds a monotonic waitlist funnel with clamped shares", () => {
    const funnel = buildWaitlistFunnel({ total: 1_260, called: 227, seated: 227 });
    expect(funnel.map((stage) => stage.stage)).toEqual(["added", "called", "seated"]);
    expect(funnel.map((stage) => stage.count)).toEqual([1_260, 227, 227]);
    expect(funnel[0]?.share).toBe(1);
    expect(funnel[2]?.share).toBe(0.1802);

    const clamped = buildWaitlistFunnel({ total: 10, called: 4, seated: 6 });
    expect(clamped.map((stage) => stage.count)).toEqual([10, 6, 6]);
    expect(
      buildWaitlistFunnel({ total: 0, called: 0, seated: 0 }).every((s) => s.share === 0),
    ).toBe(true);
  });
});

function baseInsightInput(overrides: Partial<ServiceInsightInput> = {}): ServiceInsightInput {
  return {
    comparison: { date: "2027-03-14", hasData: true },
    turnMinutes: 95,
    previousTurnMinutes: 95,
    reservationExpected: 73,
    noShowCount: 8,
    noShowRate: 0.1096,
    waitlistTotal: 39,
    waitlistSeated: 4,
    waitlistConversionRate: 0.1026,
    topSalesCategory: {
      nameFr: "Plats principaux",
      nameEn: "Mains",
      share: 0.5333,
      grossRevenueCents: 929_600,
    },
    coversByHour: [
      { hour: 17, covers: 30 },
      { hour: 18, covers: 40 },
      { hour: 19, covers: 55 },
      { hour: 20, covers: 30 },
    ],
    coversTotal: 155,
    ...overrides,
  };
}

describe("deterministic service insights", () => {
  it("picks at most two warnings and then the strongest observation", () => {
    const insights = buildServiceInsights(baseInsightInput());
    expect(insights.map((insight) => insight.code)).toEqual([
      "no_show_rate_high",
      "waitlist_below_target",
      "sales_mix_top",
    ]);
    expect(insights[0]).toEqual({
      code: "no_show_rate_high",
      severity: "warning",
      evidence: "no-show",
      params: { rate: 11, noShow: 8, expected: 73, target: 7 },
    });
    expect(insights[1]?.params).toEqual({ rate: 10.3, seated: 4, total: 39, target: 24 });
    expect(insights[2]?.params).toEqual({
      categoryFr: "Plats principaux",
      categoryEn: "Mains",
      share: 53.3,
      revenueCents: 929_600,
    });
  });

  it("reports turn-time changes of two minutes or more in either direction", () => {
    const slower = buildServiceInsights(
      baseInsightInput({
        reservationExpected: 0,
        noShowCount: 0,
        noShowRate: null,
        waitlistTotal: 0,
        waitlistSeated: 0,
        waitlistConversionRate: null,
        turnMinutes: 101.5,
        previousTurnMinutes: 93,
      }),
    );
    expect(slower[0]).toMatchObject({
      code: "turn_slower",
      severity: "warning",
      evidence: "turn",
      params: { minutes: 8.5, comparisonDate: "2027-03-14" },
    });

    const faster = buildServiceInsights(
      baseInsightInput({
        reservationExpected: 0,
        noShowCount: 0,
        noShowRate: null,
        waitlistTotal: 0,
        waitlistSeated: 0,
        waitlistConversionRate: null,
        turnMinutes: 93,
        previousTurnMinutes: 101,
      }),
    );
    expect(faster[0]).toMatchObject({
      code: "turn_faster",
      severity: "positive",
      evidence: "turn",
      params: { minutes: 8, comparisonDate: "2027-03-14" },
    });

    const flat = buildServiceInsights(
      baseInsightInput({
        reservationExpected: 0,
        noShowCount: 0,
        noShowRate: null,
        waitlistTotal: 0,
        waitlistSeated: 0,
        waitlistConversionRate: null,
        topSalesCategory: null,
        coversTotal: 0,
        coversByHour: [],
        turnMinutes: 95,
        previousTurnMinutes: 94.2,
      }),
    );
    expect(flat).toEqual([]);

    const noComparison = buildServiceInsights(
      baseInsightInput({
        comparison: { date: "2027-03-14", hasData: false },
        reservationExpected: 0,
        noShowCount: 0,
        noShowRate: null,
        waitlistTotal: 0,
        waitlistSeated: 0,
        waitlistConversionRate: null,
        topSalesCategory: null,
        coversByHour: [],
        coversTotal: 0,
        previousTurnMinutes: null,
      }),
    );
    expect(noComparison).toEqual([]);
  });

  it("ignores small samples and sub-threshold observations", () => {
    const insights = buildServiceInsights(
      baseInsightInput({
        reservationExpected: 3,
        noShowCount: 2,
        noShowRate: 0.6667,
        waitlistTotal: 3,
        waitlistSeated: 0,
        waitlistConversionRate: 0,
        topSalesCategory: {
          nameFr: "Desserts",
          nameEn: "Desserts",
          share: 0.1,
          grossRevenueCents: 10_000,
        },
        coversByHour: [
          { hour: 18, covers: 10 },
          { hour: 19, covers: 10 },
          { hour: 20, covers: 10 },
          { hour: 21, covers: 10 },
        ],
        coversTotal: 40,
      }),
    );
    expect(insights).toEqual([]);
  });

  it("reports positive waitlist conversion, the peak hour, and never exceeds three findings", () => {
    const positive = buildServiceInsights(
      baseInsightInput({
        reservationExpected: 40,
        noShowCount: 1,
        noShowRate: 0.025,
        waitlistTotal: 10,
        waitlistSeated: 4,
        waitlistConversionRate: 0.4,
        topSalesCategory: null,
        coversByHour: [
          { hour: 18, covers: 20 },
          { hour: 19, covers: 60 },
          { hour: 20, covers: 20 },
        ],
        coversTotal: 100,
      }),
    );
    expect(positive.map((insight) => insight.code)).toEqual([
      "waitlist_above_target",
      "covers_peak",
    ]);
    expect(positive[0]?.severity).toBe("positive");
    expect(positive[1]).toEqual({
      code: "covers_peak",
      severity: "info",
      evidence: "covers",
      params: { hour: 19, covers: 60, share: 60 },
    });

    // Only warnings fire: the two highest-priority warnings plus the third one.
    const warningsOnly = buildServiceInsights(
      baseInsightInput({
        turnMinutes: 103,
        previousTurnMinutes: 95,
        topSalesCategory: null,
        coversByHour: [
          { hour: 18, covers: 10 },
          { hour: 19, covers: 10 },
          { hour: 20, covers: 10 },
          { hour: 21, covers: 10 },
        ],
        coversTotal: 40,
      }),
    );
    expect(warningsOnly.map((insight) => insight.code)).toEqual([
      "no_show_rate_high",
      "turn_slower",
      "waitlist_below_target",
    ]);
    expect(warningsOnly).toHaveLength(3);
  });

  it("exports the documented pilot targets", () => {
    expect(DASHBOARD_TARGETS).toEqual({
      turnMinutes: 95,
      noShowRate: 0.07,
      waitlistConversionRate: 0.24,
      revPashCents: 2900,
    });
  });
});

describe("reports v2 range and menu engineering rules", () => {
  it("lists inclusive local dates and computes RevPASH from seat-hours", () => {
    expect(reportRangeDayCount("2027-03-13", "2027-03-15")).toBe(3);
    expect(reportRangeDayCount("2027-03-15", "2027-03-13")).toBeNull();
    expect(reportRangeDayCount("2027-02-30", "2027-03-01")).toBeNull();
    expect(listReportDates("2027-03-13", "2027-03-15")).toEqual([
      "2027-03-13",
      "2027-03-14",
      "2027-03-15",
    ]);
    expect(listReportDates("2027-03-15", "2027-03-13")).toEqual([]);
    expect(computeRevPashFromSeatHoursCents(514_080_00, 19_800)).toBe(2596);
    expect(computeRevPashFromSeatHoursCents(1000, 0)).toBeNull();
    expect(REPORT_EXPORT_TTL_SECONDS).toBe(900);
  });

  it("classifies seeded menu items per category with contribution-margin and popularity thresholds", () => {
    const mains = [
      ["saumon", "Saumon grillé", 3400, 1100, 1746],
      ["burger", "Burger Maison Orme", 2400, 650, 1466],
      ["poulet", "Poulet rôti", 3200, 900, 1310],
      ["boeuf", "Bœuf braisé", 3600, 1300, 1012],
      ["risotto", "Risotto aux champignons", 2800, 700, 721],
      ["pates", "Pâtes fraîches", 2700, 600, 649],
      ["canard", "Canard confit", 3500, 1150, 623],
      ["truite", "Truite meunière", 3300, 1050, 326],
      ["agneau", "Épaule d'agneau", 3800, 1400, 260],
      ["curry", "Curry de légumes", 2600, 600, 239],
      ["boudin", "Boudin noir", 2900, 850, 84],
      ["fletan", "Flétan du Groenland", 3900, 1500, 71],
    ] as const;
    const desserts = [
      ["brulee", "Crème brûlée", 1100, 320, 197],
      ["gateau", "Gâteau au chocolat", 1300, 400, 191],
      ["pudding", "Pudding chômeur", 1200, 380, 160],
      ["sorbet", "Sorbet du jour", 900, 200, 116],
      ["fromages", "Assiette de fromages", 1600, 650, 114],
      ["tarte", "Tarte au sucre", 1200, 450, 49],
    ] as const;
    const toInput =
      (categoryId: string, categoryNameFr: string, categoryNameEn: string) =>
      (entry: readonly [string, string, number, number, number]) => ({
        id: entry[0],
        categoryId,
        categoryNameFr,
        categoryNameEn,
        nameFr: entry[1],
        nameEn: entry[1],
        priceCents: entry[2],
        costCents: entry[3],
        qtySold: entry[4],
        revenueCents: entry[2] * entry[4],
      });
    const result = buildMenuEngineering([
      ...mains.map(toInput("mains", "Plats principaux", "Mains")),
      ...desserts.map(toInput("desserts", "Desserts", "Desserts")),
    ]);
    expect(result.smallSample).toBe(false);
    expect(result.categories.map((category) => category.categoryId)).toEqual(["mains", "desserts"]);
    const mainCategory = result.categories[0];
    expect(mainCategory?.itemCount).toBe(12);
    expect(mainCategory?.popularityThresholdShare).toBe(0.0583);
    expect(mainCategory?.avgCmCents).toBeCloseTo(2191.7, 1);
    const classOf = (categoryId: string, itemId: string) =>
      result.categories
        .find((category) => category.categoryId === categoryId)
        ?.items.find((item) => item.id === itemId)?.classification;
    expect(classOf("mains", "saumon")).toBe("star");
    expect(classOf("mains", "poulet")).toBe("star");
    expect(classOf("mains", "boeuf")).toBe("star");
    expect(classOf("mains", "burger")).toBe("plowhorse");
    expect(classOf("desserts", "tarte")).toBe("dog");
    expect(classOf("desserts", "brulee")).toBe("plowhorse");
    expect(result.recommendations.length).toBeGreaterThan(0);
    expect(result.recommendations.find((entry) => entry.itemId === "burger")).toMatchObject({
      classification: "plowhorse",
      action: "reprice",
    });
    expect(result.recommendations.find((entry) => entry.itemId === "tarte")).toMatchObject({
      classification: "dog",
      action: "remove",
    });
  });

  it("withholds recommendations when the range is under four weeks", () => {
    const result = buildMenuEngineering(
      [
        {
          id: "item_a",
          categoryId: "cat_a",
          categoryNameFr: "Plats",
          categoryNameEn: "Mains",
          nameFr: "Plat A",
          nameEn: "Dish A",
          priceCents: 2000,
          costCents: 500,
          qtySold: 40,
          revenueCents: 80000,
        },
        {
          id: "item_b",
          categoryId: "cat_a",
          categoryNameFr: "Plats",
          categoryNameEn: "Mains",
          nameFr: "Plat B",
          nameEn: "Dish B",
          priceCents: 1800,
          costCents: 900,
          qtySold: 5,
          revenueCents: 9000,
        },
      ],
      { smallSample: true },
    );
    expect(result.smallSample).toBe(true);
    expect(result.recommendations).toEqual([]);
    expect(result.categories[0]?.items.every((item) => item.recommendation === null)).toBe(true);
    expect(result.categories[0]?.items.find((item) => item.id === "item_a")?.classification).toBe(
      "star",
    );
  });
});
