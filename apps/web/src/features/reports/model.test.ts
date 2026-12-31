import { describe, expect, it } from "vitest";
import {
  DEFAULT_REPORT_ID,
  formatReportCell,
  formatReportDate,
  formatReportKpi,
  formatReportTimestamp,
  formatReportValue,
  matrixClassCounts,
  matrixPointPosition,
  parseReportFilters,
  recommendationActionKey,
  reportApiPath,
  reportExportApiPath,
  reportExportDownloadPath,
  reportHasSmallSampleWarning,
  reportsPageHref,
  serviceLabelKey,
} from "./model";
import type { MenuEngineeringCategory, ReportColumn, ReportDocument } from "./types";

const LOCALE = "fr-CA";

function baseDocument(overrides: Partial<ReportDocument> = {}): ReportDocument {
  return {
    report: "menu-engineering",
    title: { fr: "Ingénierie de menu", en: "Menu engineering" },
    definition: { fr: "Définition", en: "Definition" },
    venue: { id: "ven_test", name: "Test", timezone: "America/Toronto", currency: "CAD" },
    range: { from: "2027-02-22", to: "2027-03-21", days: 28, defaulted: false },
    service: "all",
    generatedAt: "2027-03-22T12:00:00.000Z",
    boundaryHour: 4,
    smallSample: false,
    empty: false,
    kpis: [],
    charts: [],
    sections: [],
    recommendations: [],
    matrix: { categories: [] },
    ...overrides,
  };
}

describe("reports v2 web model", () => {
  it("parses URL filters and defaults to the sales report", () => {
    expect(parseReportFilters({})).toEqual({
      report: DEFAULT_REPORT_ID,
      from: null,
      to: null,
      service: "all",
    });
    expect(
      parseReportFilters({
        report: "menu-engineering",
        from: "2027-02-22",
        to: "2027-03-21",
        service: "dinner",
      }),
    ).toEqual({
      report: "menu-engineering",
      from: "2027-02-22",
      to: "2027-03-21",
      service: "dinner",
    });
    expect(parseReportFilters({ report: "unknown", from: "bad", service: "supper" })).toEqual({
      report: "sales",
      from: null,
      to: null,
      service: "all",
    });
    expect(parseReportFilters({ report: ["tax", "tips"], service: ["brunch"] })).toEqual({
      report: "tax",
      from: null,
      to: null,
      service: "brunch",
    });
  });

  it("builds canonical shareable URLs, API paths, and signed export paths", () => {
    expect(reportsPageHref({ report: "sales", service: "all" })).toBe("/reports");
    expect(
      reportsPageHref({
        report: "menu-engineering",
        from: "2027-02-22",
        to: "2027-03-21",
        service: "dinner",
      }),
    ).toBe("/reports?report=menu-engineering&from=2027-02-22&to=2027-03-21&service=dinner");
    expect(
      reportApiPath("ven_1", "86-impact", {
        from: "2027-02-22",
        to: "2027-03-21",
        service: "all",
      }),
    ).toBe("/api/venues/ven_1/reports/86-impact?from=2027-02-22&to=2027-03-21");
    expect(reportExportApiPath("ven_1", "menu-engineering")).toBe(
      "/api/venues/ven_1/reports/menu-engineering/export",
    );
    expect(reportExportDownloadPath("abc.def")).toBe("/api/reports/exports/abc.def");
  });

  it("formats values by unit in both locales and resolves localized cells", () => {
    expect(formatReportValue("count", 7560, LOCALE).replace(/\s/g, " ")).toBe("7 560");
    expect(formatReportValue("money", 123456, "en-CA")).toBe("$1,234.56");
    expect(formatReportValue("money_per_hour", 2907, LOCALE)).toContain("29,07");
    expect(formatReportValue("minutes", 95.2, LOCALE)).toBe("95,2 min");
    expect(formatReportValue("percent", 0.124, LOCALE).replace(/\s/g, " ")).toBe("12,4 %");
    expect(formatReportValue("decimal", 228, LOCALE)).toBe("228");
    expect(formatReportValue("count", null, LOCALE)).toBe("–");
    expect(formatReportDate(LOCALE, "2027-03-21")).toBe("21 mars 2027");
    expect(formatReportDate("en-CA", "2027-03-21", "long")).toBe("Sunday, March 21, 2027");
    const column: ReportColumn = {
      key: "item",
      label: { fr: "Article", en: "Item" },
      unit: "text",
    };
    expect(formatReportCell(column, { fr: "Saumon grillé", en: "Grilled salmon" }, LOCALE)).toBe(
      "Saumon grillé",
    );
    expect(formatReportCell(column, { fr: "Saumon grillé", en: "Grilled salmon" }, "en-CA")).toBe(
      "Grilled salmon",
    );
    const moneyColumn: ReportColumn = {
      key: "revenue",
      label: { fr: "Ventes", en: "Revenue" },
      unit: "money",
    };
    expect(formatReportCell(moneyColumn, 10000, LOCALE)).toContain("100,00");
    expect(formatReportCell(moneyColumn, null, LOCALE)).toBe("–");
    expect(formatReportKpi(95.2, "minutes", LOCALE)).toBe("95,2 min");
  });

  it("maps title-less chart data and warning state for the UI", () => {
    expect(formatReportTimestamp(LOCALE, "America/Toronto", "2027-03-22T18:00:00.000Z")).toContain(
      "14",
    );
    expect(reportHasSmallSampleWarning(baseDocument({ smallSample: true }))).toBe(true);
    expect(reportHasSmallSampleWarning(baseDocument({ report: "sales", smallSample: true }))).toBe(
      false,
    );
    expect(serviceLabelKey("dinner")).toBe("serviceDinner");
    expect(recommendationActionKey("reprice")).toBe("recommendationReprice");
  });

  it("normalizes menu engineering quadrant positions and class counts", () => {
    const category: MenuEngineeringCategory = {
      categoryId: "cat",
      nameFr: "Plats",
      nameEn: "Mains",
      itemCount: 2,
      totalQty: 100,
      totalRevenueCents: 500000,
      totalMarginCents: 300000,
      averageQty: 50,
      popularityThresholdQty: 35,
      popularityThresholdShare: 0.35,
      avgCmCents: 3000,
      ariaSummary: { fr: "Résumé", en: "Summary" },
      items: [
        {
          id: "a",
          categoryId: "cat",
          nameFr: "A",
          nameEn: "A",
          priceCents: 5000,
          costCents: 2000,
          cmCents: 3000,
          cmPercent: 60,
          marginCents: 240000,
          qtySold: 80,
          revenueCents: 400000,
          popularityShare: 0.8,
          popularityThresholdShare: 0.35,
          classification: "star",
          recommendation: "protect",
        },
        {
          id: "b",
          categoryId: "cat",
          nameFr: "B",
          nameEn: "B",
          priceCents: 3000,
          costCents: 2500,
          cmCents: 500,
          cmPercent: 16.7,
          marginCents: 10000,
          qtySold: 20,
          revenueCents: 60000,
          popularityShare: 0.2,
          popularityThresholdShare: 0.35,
          classification: "dog",
          recommendation: "remove",
        },
      ],
    };
    expect(matrixClassCounts(category)).toEqual({ star: 1, plowhorse: 0, puzzle: 0, dog: 1 });
    const [starItem, dogItem] = category.items;
    if (!starItem || !dogItem) {
      throw new Error("fixture items missing");
    }
    const star = matrixPointPosition(starItem, category);
    const dog = matrixPointPosition(dogItem, category);
    expect(star.x).toBeGreaterThan(star.thresholdX);
    expect(dog.x).toBeLessThan(dog.thresholdX);
    expect(star.y).toBeGreaterThanOrEqual(star.thresholdY);
    expect(dog.y).toBeLessThan(star.y);
    expect(star.x).toBeGreaterThanOrEqual(0);
    expect(star.y).toBeLessThanOrEqual(100);
  });
});
