import {
  formatCurrencyCAD,
  formatDecimal,
  formatInteger,
  formatPercentRate,
} from "../dashboard/model";
import {
  type LocalizedText,
  type MenuEngineeringAction,
  type MenuEngineeringCategory,
  type MenuEngineeringClass,
  REPORT_IDS,
  type ReportCell,
  type ReportColumn,
  type ReportDocument,
  type ReportId,
  type ReportServiceFilter,
  type ReportUnit,
} from "./types";

export const DEFAULT_REPORT_ID: ReportId = "sales";

export interface ReportFilters {
  report: ReportId;
  from: string | null;
  to: string | null;
  service: ReportServiceFilter;
}

export type SearchParamsRecord = Record<string, string | string[] | undefined>;

function firstValue(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function isReportId(value: string): value is ReportId {
  return (REPORT_IDS as ReadonlyArray<string>).includes(value);
}

export function parseReportFilters(params: SearchParamsRecord): ReportFilters {
  const rawReport = firstValue(params.report);
  const report: ReportId = rawReport && isReportId(rawReport) ? rawReport : DEFAULT_REPORT_ID;
  const rawFrom = firstValue(params.from);
  const rawTo = firstValue(params.to);
  const date = (value: string | null): string | null =>
    value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  const rawService = firstValue(params.service);
  const service: ReportServiceFilter =
    rawService === "dinner" || rawService === "brunch" ? rawService : "all";
  return { report, from: date(rawFrom), to: date(rawTo), service };
}

export interface ReportQueryOptions {
  from?: string | null;
  to?: string | null;
  service?: ReportServiceFilter;
}

/** Query string shared by the JSON report proxy and the export creation call. */
export function reportQueryString(options: ReportQueryOptions): string {
  const params = new URLSearchParams();
  if (options.from) {
    params.set("from", options.from);
  }
  if (options.to) {
    params.set("to", options.to);
  }
  const service = options.service ?? "all";
  if (service !== "all") {
    params.set("service", service);
  }
  return params.toString();
}

export function reportsPageHref(filters: Partial<ReportFilters>): string {
  const params = new URLSearchParams();
  const report = filters.report ?? DEFAULT_REPORT_ID;
  if (report !== DEFAULT_REPORT_ID) {
    params.set("report", report);
  }
  if (filters.from) {
    params.set("from", filters.from);
  }
  if (filters.to) {
    params.set("to", filters.to);
  }
  if (filters.service && filters.service !== "all") {
    params.set("service", filters.service);
  }
  const query = params.toString();
  return query ? `/reports?${query}` : "/reports";
}

export function reportApiPath(
  venueId: string,
  report: ReportId,
  filters: ReportQueryOptions,
): string {
  const query = reportQueryString(filters);
  const base = `/api/venues/${encodeURIComponent(venueId)}/reports/${report}`;
  return query ? `${base}?${query}` : base;
}

export function reportExportApiPath(venueId: string, report: ReportId): string {
  return `/api/venues/${encodeURIComponent(venueId)}/reports/${report}/export`;
}

export function reportExportDownloadPath(token: string): string {
  return `/api/reports/exports/${encodeURIComponent(token)}`;
}

export const REPORT_NAV_KEYS: Record<ReportId, string> = {
  sales: "reportSales",
  revpash: "reportRevpash",
  turns: "reportTurns",
  "sales-mix": "reportSalesMix",
  "menu-engineering": "reportMenuEngineering",
  voids: "reportVoids",
  discounts: "reportDiscounts",
  "server-performance": "reportServerPerformance",
  waitlist: "reportWaitlist",
  "86-impact": "reportImpact86",
  tax: "reportTax",
  tips: "reportTips",
};

export function REPORT_NAV_ORDER(): ReadonlyArray<ReportId> {
  return REPORT_IDS;
}

export function localized(text: LocalizedText, locale: string): string {
  return locale.startsWith("fr") ? text.fr : text.en;
}

export function isLocalizedText(value: ReportCell): value is LocalizedText {
  return typeof value === "object" && value !== null;
}

function parseDateOnly(dateIso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    return null;
  }
  const date = new Date(`${dateIso}T12:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "8 févr. 2027" / "Feb 8, 2027". */
export function formatReportDate(
  locale: string,
  dateIso: string,
  style: "short" | "long" = "short",
): string {
  const date = parseDateOnly(dateIso);
  if (!date) {
    return dateIso;
  }
  if (style === "long") {
    return new Intl.DateTimeFormat(locale, {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
  }
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/** "22 févr. 2027, 14:32" in the venue timezone for generated-at and export expiry. */
export function formatReportTimestamp(locale: string, timezone: string, iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timezone,
  }).format(date);
}

/** Localized value formatting for KPI tiles, tables, chart tooltips, and CSV-equivalent cells. */
export function formatReportValue(unit: ReportUnit, value: number | null, locale: string): string {
  if (value === null || !Number.isFinite(value)) {
    return "–";
  }
  switch (unit) {
    case "count":
      return formatInteger(locale, value);
    case "money":
    case "money_per_hour":
      return formatCurrencyCAD(locale, value);
    case "minutes":
      return `${formatDecimal(locale, value, 1)} min`;
    case "percent":
      return formatPercentRate(locale, value, 1);
    case "decimal":
      return formatDecimal(locale, value, 1);
    case "text":
      return String(value);
    case "date":
      return String(value);
  }
}

export function formatReportCell(
  column: ReportColumn,
  value: ReportCell | undefined,
  locale: string,
): string {
  if (value === null || value === undefined) {
    return "–";
  }
  if (isLocalizedText(value)) {
    return localized(value, locale);
  }
  if (column.unit === "date" && typeof value === "string") {
    return formatReportDate(locale, value);
  }
  if (column.unit === "text") {
    return String(value);
  }
  if (typeof value === "number") {
    return formatReportValue(column.unit, value, locale);
  }
  return String(value);
}

export function formatReportKpi(value: number | null, unit: ReportUnit, locale: string): string {
  return formatReportValue(unit, value, locale);
}

export function reportHasSmallSampleWarning(doc: ReportDocument): boolean {
  return doc.report === "menu-engineering" && doc.smallSample;
}

export function classificationLabelKey(classification: MenuEngineeringClass): string {
  switch (classification) {
    case "star":
      return "classStar";
    case "plowhorse":
      return "classPlowhorse";
    case "puzzle":
      return "classPuzzle";
    case "dog":
      return "classDog";
  }
}

export function recommendationActionKey(action: MenuEngineeringAction): string {
  switch (action) {
    case "protect":
      return "recommendationProtect";
    case "reprice":
      return "recommendationReprice";
    case "promote":
      return "recommendationPromote";
    case "remove":
      return "recommendationRemove";
  }
}

export function categoryName(category: MenuEngineeringCategory, locale: string): string {
  return locale.startsWith("fr") ? category.nameFr : category.nameEn;
}

export function matrixClassCounts(
  category: MenuEngineeringCategory,
): Record<MenuEngineeringClass, number> {
  const counts: Record<MenuEngineeringClass, number> = {
    star: 0,
    plowhorse: 0,
    puzzle: 0,
    dog: 0,
  };
  for (const item of category.items) {
    counts[item.classification] += 1;
  }
  return counts;
}

/** SVG quadrant coordinates normalized to 0-100; y=100 is the top (high margin). */
export function matrixPointPosition(
  item: MenuEngineeringCategory["items"][number],
  category: MenuEngineeringCategory,
): { x: number; y: number; thresholdX: number; thresholdY: number } {
  const maxShare = Math.max(
    category.popularityThresholdShare * 1.6,
    ...category.items.map((entry) => entry.popularityShare),
    0.05,
  );
  const maxCm = Math.max(
    category.avgCmCents * 1.6,
    ...category.items.map((entry) => entry.cmCents),
    1,
  );
  const minCm = Math.min(0, ...category.items.map((entry) => entry.cmCents));
  const span = Math.max(1, maxCm - minCm);
  const x = Math.min(100, Math.max(0, (item.popularityShare / maxShare) * 100));
  const y = Math.min(100, Math.max(0, ((item.cmCents - minCm) / span) * 100));
  const thresholdX = Math.min(
    100,
    Math.max(0, (category.popularityThresholdShare / maxShare) * 100),
  );
  const thresholdY = Math.min(100, Math.max(0, ((category.avgCmCents - minCm) / span) * 100));
  return { x, y, thresholdX, thresholdY };
}

export function serviceLabelKey(service: ReportServiceFilter): string {
  if (service === "dinner") {
    return "serviceDinner";
  }
  if (service === "brunch") {
    return "serviceBrunch";
  }
  return "serviceAll";
}
