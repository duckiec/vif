import type {
  CompareMode,
  DashboardKpiFigure,
  DashboardSummary,
  ReportCsvSection,
  ReportKpiMetric,
  ReportService,
  ServiceInsight,
  ServiceInsightEvidence,
  TurnBucketId,
} from "./types";

export const REPORT_SERVICES: ReadonlyArray<ReportService> = ["all", "dinner", "brunch"];
export const COMPARE_MODES: ReadonlyArray<CompareMode> = ["previous", "none"];

export type KpiMetric = "covers" | "checkAverage" | "turnTime" | "revPash";

export const KPI_METRICS: ReadonlyArray<KpiMetric> = [
  "covers",
  "checkAverage",
  "turnTime",
  "revPash",
];

export const KPI_CSV_METRIC: Record<KpiMetric, ReportKpiMetric> = {
  covers: "covers",
  checkAverage: "check_average",
  turnTime: "turn_time",
  revPash: "revpash",
};

export interface DashboardFilters {
  date: string | null;
  service: ReportService;
  compare: CompareMode;
}

export type SearchParamsRecord = Record<string, string | string[] | undefined>;

function firstValue(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** URL filters (DESIGN.md 8.8): date (YYYY-MM-DD), service, and compare mode. */
export function parseDashboardFilters(params: SearchParamsRecord): DashboardFilters {
  const rawDate = firstValue(params.date);
  const date = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null;
  const rawService = firstValue(params.service);
  const service: ReportService =
    rawService === "dinner" || rawService === "brunch" ? rawService : "all";
  const compare: CompareMode = firstValue(params.compare) === "none" ? "none" : "previous";
  return { date, service, compare };
}

export interface QueryOptions {
  date?: string | null;
  service?: ReportService;
  compare?: CompareMode;
  format?: "json" | "csv";
  section?: ReportCsvSection;
  metric?: ReportKpiMetric;
}

/** Canonical query string shared by the JSON proxy call and the CSV downloads. */
export function dashboardQueryString(options: QueryOptions): string {
  const params = new URLSearchParams();
  if (options.date) {
    params.set("date", options.date);
  }
  const service = options.service ?? "all";
  if (service !== "all") {
    params.set("service", service);
  }
  const compare = options.compare ?? "previous";
  if (compare !== "previous") {
    params.set("compare", compare);
  }
  if (options.format && options.format !== "json") {
    params.set("format", options.format);
  }
  if (options.section && options.section !== "kpis") {
    params.set("section", options.section);
  }
  if (options.metric) {
    params.set("metric", options.metric);
  }
  return params.toString();
}

/** Shareable page URL; defaults (service=all, compare=previous) stay implicit. */
export function dashboardPageHref(filters: {
  date?: string | null;
  service?: ReportService;
  compare?: CompareMode;
}): string {
  const query = dashboardQueryString(filters);
  return query ? `/dashboard?${query}` : "/dashboard";
}

/** Same-origin proxy URL used for client-side summary refreshes. */
export function dashboardApiPath(
  venueId: string,
  filters: { date?: string | null; service?: ReportService; compare?: CompareMode },
): string {
  const query = dashboardQueryString(filters);
  const base = `/api/venues/${encodeURIComponent(venueId)}/reports/summary`;
  return query ? `${base}?${query}` : base;
}

/** CSV download URL for the resolved service shown in the sheet. */
export function dashboardCsvHref(
  summary: Pick<DashboardSummary, "date" | "service" | "compare" | "venue">,
  section: ReportCsvSection,
  metric?: ReportKpiMetric,
): string {
  const query = dashboardQueryString({
    date: summary.date,
    service: summary.service,
    compare: summary.compare,
    format: "csv",
    section,
    ...(metric ? { metric } : {}),
  });
  return `/api/venues/${encodeURIComponent(summary.venue.id)}/reports/summary?${query}`;
}

function parseDateOnly(dateIso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    return null;
  }
  const date = new Date(`${dateIso}T12:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "dimanche 21 mars 2027" / "Sunday, March 21, 2027". */
export function formatLongDate(locale: string, dateIso: string): string {
  const date = parseDateOnly(dateIso);
  if (!date) {
    return dateIso;
  }
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/** "vendredi 19 mars" / "Friday, March 19" for explicit comparison labels. */
export function formatComparisonDate(locale: string, dateIso: string): string {
  const date = parseDateOnly(dateIso);
  if (!date) {
    return dateIso;
  }
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(date);
}

export function formatCurrencyCAD(locale: string, cents: number): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "CAD" }).format(cents / 100);
}

export function formatInteger(locale: string, value: number): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);
}

export function formatDecimal(locale: string, value: number, maxDigits = 1): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDigits,
  }).format(value);
}

/** "95 min" — turn times are displayed as whole minutes. */
export function formatDurationMinutes(locale: string, minutes: number): string {
  return `${formatInteger(locale, Math.round(minutes))} min`;
}

/** Signed percent with the typographic minus "−": "+2,3 %" / "−4,1 %". */
export function formatSignedPercent(locale: string, percentValue: number): string {
  const sign = percentValue > 0 ? "+" : percentValue < 0 ? "−" : "";
  const body = new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(Math.abs(percentValue) / 100);
  return `${sign}${body}`;
}

/** Signed turn delta: "+6 min" / "−4,8 min". */
export function formatSignedMinutes(locale: string, minutes: number): string {
  const sign = minutes > 0 ? "+" : minutes < 0 ? "−" : "";
  return `${sign}${formatDecimal(locale, Math.abs(minutes), 1)} min`;
}

/** Ratio (0–1) as a localized percent: "18,0 %" / "18.0%". */
export function formatPercentRate(locale: string, rate: number, fractionDigits = 1): string {
  return new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(rate);
}

/** Service hour label: "19 h" in French, "7 pm" in English. */
export function formatHourLabel(locale: string, hour: number): string {
  if (locale.startsWith("fr")) {
    return `${hour} h`;
  }
  if (hour === 0) {
    return "12 am";
  }
  if (hour < 12) {
    return `${hour} am`;
  }
  if (hour === 12) {
    return "12 pm";
  }
  return `${hour - 12} pm`;
}

/** "14:32" style venue-local timestamp for the generated-at footer. */
export function formatGeneratedAt(locale: string, timezone: string, iso: string): string {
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

export function kpiValueText(
  metric: KpiMetric,
  figure: DashboardKpiFigure,
  locale: string,
): string {
  const value = figure.value;
  if (value === null) {
    return "—";
  }
  if (metric === "covers") {
    return formatInteger(locale, value);
  }
  if (metric === "turnTime") {
    return formatDurationMinutes(locale, value);
  }
  return formatCurrencyCAD(locale, value);
}

export interface KpiDeltaDisplay {
  label: string;
  direction: "up" | "down" | "flat";
  tone: "moss" | "red" | "stone";
}

/**
 * Signed delta display for a KPI cell. Percent metrics are up-good; turn time
 * is down-good (a shorter table is better) so its tone flips against the arrow.
 */
export function kpiDeltaDisplay(
  metric: KpiMetric,
  figure: DashboardKpiFigure,
  locale: string,
): KpiDeltaDisplay | null {
  if (metric === "turnTime") {
    const delta = figure.deltaValue;
    if (delta === null) {
      return null;
    }
    const direction = delta > 0 ? "up" : delta < 0 ? "down" : "flat";
    return {
      label: formatSignedMinutes(locale, delta),
      direction,
      tone: delta > 0 ? "red" : delta < 0 ? "moss" : "stone",
    };
  }
  const delta = figure.deltaPct;
  if (delta === null) {
    return null;
  }
  const direction = delta > 0 ? "up" : delta < 0 ? "down" : "flat";
  return {
    label: formatSignedPercent(locale, delta),
    direction,
    tone: delta > 0 ? "moss" : delta < 0 ? "red" : "stone",
  };
}

export type VerdictTrend = "faster" | "slower" | "steady" | "unknown";

export interface VerdictTokens {
  inProgress: boolean;
  covers: string;
  netSales: string;
  trend: VerdictTrend;
  minutes: string;
}

/**
 * Tokens for the morning-after verdict sentence at the top of the sheet.
 * Every token is derived from the selected service's numbers; a trend clause
 * is only used when a comparable service exists.
 */
export function verdictTokens(summary: DashboardSummary, locale: string): VerdictTokens {
  const covers = formatInteger(locale, summary.kpis.covers.value ?? 0);
  const netSales = formatCurrencyCAD(locale, summary.kpis.netSalesCents);
  if (summary.kpis.sessionsCount === 0) {
    return { inProgress: true, covers, netSales, trend: "unknown", minutes: "" };
  }
  const turn = summary.kpis.turnTime;
  const current = turn.value;
  const previous = turn.previous;
  if (current === null || previous === null || !summary.comparison.hasData) {
    return {
      inProgress: false,
      covers,
      netSales,
      trend: "unknown",
      minutes: formatDecimal(locale, current ?? 0, 0),
    };
  }
  const diff = Math.round((current - previous) * 10) / 10;
  if (diff <= -1) {
    return {
      inProgress: false,
      covers,
      netSales,
      trend: "faster",
      minutes: formatDecimal(locale, Math.abs(diff), 1),
    };
  }
  if (diff >= 1) {
    return {
      inProgress: false,
      covers,
      netSales,
      trend: "slower",
      minutes: formatDecimal(locale, diff, 1),
    };
  }
  return {
    inProgress: false,
    covers,
    netSales,
    trend: "steady",
    minutes: formatDecimal(locale, current, 0),
  };
}

/** Rounded "nice" count axis: top plus 2–4 evenly spaced integer ticks starting at 0. */
export function niceCountScale(maxValue: number): { top: number; ticks: number[] } {
  const max = Math.max(1, Math.ceil(maxValue));
  if (max <= 4) {
    return { top: max, ticks: Array.from({ length: max + 1 }, (_, index) => index) };
  }
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const steps = [0.5, 1, 2, 2.5, 5]
    .map((factor) => factor * magnitude)
    .filter((step) => Number.isInteger(step) && step >= 1);
  let step = magnitude;
  for (const candidate of steps) {
    const count = Math.ceil(max / candidate);
    if (count >= 2 && count <= 4) {
      step = candidate;
      break;
    }
  }
  let count = Math.ceil(max / step);
  if (count > 4) {
    step *= 2;
    count = Math.ceil(max / step);
  }
  const top = step * Math.max(1, count);
  const ticks: number[] = [];
  for (let value = 0; value <= top; value += step) {
    ticks.push(value);
  }
  return { top, ticks };
}

export const TURN_BUCKET_KEYS: Record<TurnBucketId, string> = {
  lt90: "turnBucketUnder90",
  "90_119": "turnBucket90To119",
  "120_149": "turnBucket120To149",
  "150_plus": "turnBucket150Plus",
};

export const TURN_BUCKET_SHORT_LABELS: Record<TurnBucketId, string> = {
  lt90: "< 90",
  "90_119": "90–119",
  "120_149": "120–149",
  "150_plus": "150 +",
};

export const SALES_MIX_COLORS = [
  { bar: "bg-accent", dot: "bg-accent" },
  { bar: "bg-moss", dot: "bg-moss" },
  { bar: "bg-indigo", dot: "bg-indigo" },
  { bar: "bg-violet", dot: "bg-violet" },
  { bar: "bg-stone", dot: "bg-stone" },
  { bar: "bg-ink-2", dot: "bg-ink-2" },
] as const;

export function salesMixColor(index: number): (typeof SALES_MIX_COLORS)[number] {
  return SALES_MIX_COLORS[Math.min(index, SALES_MIX_COLORS.length - 1)] ?? SALES_MIX_COLORS[0];
}

export const WAITLIST_STAGE_KEYS: Record<"added" | "called" | "seated", string> = {
  added: "waitlistStageAdded",
  called: "waitlistStageCalled",
  seated: "waitlistStageSeated",
};

export const WAITLIST_STAGE_BAR_CLASSES: Record<"added" | "called" | "seated", string> = {
  added: "bg-ink-2",
  called: "bg-indigo",
  seated: "bg-moss",
};

export type InsightTone = "amber" | "moss" | "indigo";

export function insightTone(severity: ServiceInsight["severity"]): InsightTone {
  if (severity === "warning") {
    return "amber";
  }
  return severity === "positive" ? "moss" : "indigo";
}

export const INSIGHT_MESSAGE_KEYS: Record<ServiceInsight["code"], string> = {
  no_show_rate_high: "insightNoShowHigh",
  turn_slower: "insightTurnSlower",
  turn_faster: "insightTurnFaster",
  waitlist_below_target: "insightWaitlistBelow",
  waitlist_above_target: "insightWaitlistAbove",
  sales_mix_top: "insightSalesMixTop",
  covers_peak: "insightCoversPeak",
};

export const SEVERITY_LABEL_KEYS: Record<ServiceInsight["severity"], string> = {
  warning: "severityWarning",
  positive: "severityPositive",
  info: "severityInfo",
};

export const INSIGHT_EVIDENCE_KEYS: Record<ServiceInsightEvidence, string> = {
  "no-show": "evidenceNoShow",
  turn: "evidenceTurn",
  waitlist: "evidenceWaitlist",
  "sales-mix": "evidenceSalesMix",
  covers: "evidenceCovers",
};

/** Evidence links point at the chart anchor that proves the finding, or at the reservations module. */
export function insightEvidenceHref(evidence: ServiceInsightEvidence): string {
  if (evidence === "no-show") {
    return "/reservations";
  }
  const anchor: Record<Exclude<ServiceInsightEvidence, "no-show">, string> = {
    turn: "chart-turns",
    waitlist: "chart-waitlist",
    "sales-mix": "chart-sales-mix",
    covers: "chart-covers",
  };
  return `#${anchor[evidence]}`;
}

/** Localized interpolation values for each deterministic insight template. */
export function insightMessageValues(
  insight: ServiceInsight,
  locale: string,
): Record<string, string | number> {
  const params = insight.params;
  const numberOf = (key: string): number => {
    const value = params[key];
    return typeof value === "number" ? value : Number(value ?? 0);
  };
  const textOf = (key: string): string => {
    const value = params[key];
    return typeof value === "string" ? value : String(value ?? "");
  };
  switch (insight.code) {
    case "no_show_rate_high":
      return {
        rate: formatPercentRate(locale, numberOf("rate") / 100),
        noShow: numberOf("noShow"),
        expected: numberOf("expected"),
        target: formatPercentRate(locale, numberOf("target") / 100, 0),
      };
    case "turn_slower":
    case "turn_faster":
      return {
        minutes: formatDecimal(locale, numberOf("minutes"), 1),
        comparison: formatComparisonDate(locale, textOf("comparisonDate")),
      };
    case "waitlist_below_target":
    case "waitlist_above_target":
      return {
        rate: formatPercentRate(locale, numberOf("rate") / 100),
        seated: numberOf("seated"),
        total: numberOf("total"),
        target: formatPercentRate(locale, numberOf("target") / 100, 0),
      };
    case "sales_mix_top":
      return {
        category: locale.startsWith("fr") ? textOf("categoryFr") : textOf("categoryEn"),
        share: formatPercentRate(locale, numberOf("share") / 100),
        revenue: formatCurrencyCAD(locale, numberOf("revenueCents")),
      };
    case "covers_peak":
      return {
        hour: formatHourLabel(locale, numberOf("hour")),
        covers: formatInteger(locale, numberOf("covers")),
        share: formatPercentRate(locale, numberOf("share") / 100),
      };
  }
}
