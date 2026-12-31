/**
 * Pure reporting helpers for the manager dashboard (STEP-013, PLAN §6.9,
 * DESIGN.md §9.14). Every KPI in the dashboard is defined once here so the API,
 * the web page, the CSV exports, and the tests agree on the same formulas:
 *
 * - Net sales = check subtotal − discounts/comps (tax, tips and service charges excluded).
 * - Check average = net sales ÷ covers served.
 * - Turn time = session closed − session opened.
 * - RevPASH = net sales ÷ (available seats × hours open).
 * - No-show rate = no-shows ÷ expected reservations.
 * - Waitlist conversion = seated entries ÷ waitlist entries.
 *
 * Service days run from 04:00 to 04:00 in the venue timezone, never midnight.
 */
import {
  addDaysIso,
  isPatioClosed,
  isValidDateIso,
  localDateIso,
  localMinutesOfDay,
  minutesToHHMM,
  parseVenueLocalDateTime,
  serviceWindowForDate,
} from "./reservations.js";

export const SERVICE_DAY_BOUNDARY_HOUR = 4;
export const REPORT_SERVICES = ["all", "dinner", "brunch"] as const;
export type ReportService = (typeof REPORT_SERVICES)[number];

/** Pilot targets from docs/maison-orme.md §6.1, used by deterministic insight rules. */
export const DASHBOARD_TARGETS = {
  turnMinutes: 95,
  noShowRate: 0.07,
  waitlistConversionRate: 0.24,
  revPashCents: 2900,
} as const;

/** Five-hour dinner (17:00–22:00) and four-hour brunch (10:00–14:00) windows. */
export type ReportWindowService = "dinner" | "brunch";

export interface ReportWindow {
  start: Date;
  end: Date;
  /** Business hours open for the selected service on that date; 0 on a closed day. */
  hoursOpen: number;
  /** Service windows that exist for the date, in chronological order. */
  windows: ReadonlyArray<{
    service: ReportWindowService;
    startMinute: number;
    endMinute: number;
    hours: number;
  }>;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/**
 * Service date for an instant: the venue-local calendar date, shifted back one
 * day when the local clock is still before the 04:00 service-day boundary.
 */
export function serviceDateForInstant(
  instant: Date,
  timeZone: string,
  boundaryHour: number = SERVICE_DAY_BOUNDARY_HOUR,
): string {
  const localDate = localDateIso(instant, timeZone);
  const localMinutes = localMinutesOfDay(instant, timeZone);
  return localMinutes < boundaryHour * 60 ? addDaysIso(localDate, -1) : localDate;
}

/** UTC boundaries of a venue-local service day (04:00 → next 04:00), DST-safe. */
export function serviceDayBounds(
  dateIso: string,
  timeZone: string,
  boundaryHour: number = SERVICE_DAY_BOUNDARY_HOUR,
): { start: Date; end: Date } | null {
  if (!isValidDateIso(dateIso)) {
    return null;
  }
  const boundary = `${String(boundaryHour).padStart(2, "0")}:00`;
  const start = parseVenueLocalDateTime(dateIso, boundary, timeZone);
  const end = parseVenueLocalDateTime(addDaysIso(dateIso, 1), boundary, timeZone);
  if (!start || !end) {
    return null;
  }
  return { start, end };
}

/**
 * Reporting window for a date and service filter. `all` covers the whole
 * service day (04:00 → 04:00) and reports the summed business hours of the
 * day's service windows. Returns null when the venue is closed for that
 * service (Monday, or brunch outside Saturday/Sunday).
 */
export function reportWindow(
  dateIso: string,
  timeZone: string,
  service: ReportService,
): ReportWindow | null {
  if (!isValidDateIso(dateIso)) {
    return null;
  }
  if (service === "dinner" || service === "brunch") {
    const window = serviceWindowForDate(dateIso, service);
    if (!window) {
      return null;
    }
    const start = parseVenueLocalDateTime(dateIso, minutesToHHMM(window.startMinute), timeZone);
    const end = parseVenueLocalDateTime(dateIso, minutesToHHMM(window.endMinute), timeZone);
    if (!start || !end) {
      return null;
    }
    const hours = (window.endMinute - window.startMinute) / 60;
    return {
      start,
      end,
      hoursOpen: hours,
      windows: [
        {
          service,
          startMinute: window.startMinute,
          endMinute: window.endMinute,
          hours,
        },
      ],
    };
  }
  const bounds = serviceDayBounds(dateIso, timeZone);
  if (!bounds) {
    return null;
  }
  const windows: Array<ReportWindow["windows"][number]> = [];
  for (const candidate of ["brunch", "dinner"] as const) {
    const window = serviceWindowForDate(dateIso, candidate);
    if (window) {
      windows.push({
        service: candidate,
        startMinute: window.startMinute,
        endMinute: window.endMinute,
        hours: (window.endMinute - window.startMinute) / 60,
      });
    }
  }
  const hoursOpen = windows.reduce((sum, entry) => sum + entry.hours, 0);
  return { start: bounds.start, end: bounds.end, hoursOpen, windows };
}

/** Hour buckets (0–23) that charts should always show for a window. */
export function windowHours(window: ReportWindow): number[] {
  const hours = new Set<number>();
  for (const entry of window.windows) {
    const first = Math.floor(entry.startMinute / 60);
    const last = Math.ceil(entry.endMinute / 60) - 1;
    for (let hour = first; hour <= last; hour += 1) {
      hours.add(hour);
    }
  }
  return [...hours].sort((a, b) => a - b);
}

/** Previous comparable service: same weekday, one week earlier. */
export function previousComparableDateIso(dateIso: string): string {
  return addDaysIso(dateIso, -7);
}

export function computeCheckAverageCents(netSalesCents: number, covers: number): number | null {
  if (covers <= 0) {
    return null;
  }
  return Math.round(netSalesCents / covers);
}

export function computeRevPashCents(
  netSalesCents: number,
  availableSeats: number,
  hoursOpen: number,
): number | null {
  if (availableSeats <= 0 || hoursOpen <= 0) {
    return null;
  }
  return Math.round(netSalesCents / (availableSeats * hoursOpen));
}

export function computeAverageTurnMinutes(
  totalTurnSeconds: number,
  sessions: number,
): number | null {
  if (sessions <= 0) {
    return null;
  }
  return round1(totalTurnSeconds / 60 / sessions);
}

/** Signed percent change, rounded to one decimal. Null when not comparable. */
export function computeDeltaPct(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous === 0) {
    return null;
  }
  return round1(((current - previous) / previous) * 100);
}

/** Signed absolute change, rounded to one decimal. Null when not comparable. */
export function computeDeltaValue(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null) {
    return null;
  }
  return round1(current - previous);
}

/** Non-zero-denominator rate as a 0–1 ratio rounded to four decimals. */
export function computeRateOrNull(numerator: number, denominator: number): number | null {
  if (denominator <= 0) {
    return null;
  }
  return round4(numerator / denominator);
}

export const TURN_BUCKETS = [
  { id: "lt90", minMinutes: 0, maxMinutes: 90 },
  { id: "90_119", minMinutes: 90, maxMinutes: 120 },
  { id: "120_149", minMinutes: 120, maxMinutes: 150 },
  { id: "150_plus", minMinutes: 150, maxMinutes: null },
] as const;

export type TurnBucketId = (typeof TURN_BUCKETS)[number]["id"];

export function turnBucketForMinutes(minutes: number): TurnBucketId {
  const safe = Math.max(0, minutes);
  for (const bucket of TURN_BUCKETS) {
    if (safe >= bucket.minMinutes && (bucket.maxMinutes === null || safe < bucket.maxMinutes)) {
      return bucket.id;
    }
  }
  return "150_plus";
}

export interface TurnDistributionRow {
  bucket: TurnBucketId;
  minMinutes: number;
  maxMinutes: number | null;
  sessions: number;
  share: number;
}

/**
 * Histogram of closed-session durations over four 30-minute buckets: the
 * labels stay legible on a 390 px screen and the seeded 80 / 105 / 130 minute
 * turns still land in separate buckets.
 */
export function buildTurnDistribution(
  durationsMinutes: ReadonlyArray<number>,
): TurnDistributionRow[] {
  const counts = new Map<TurnBucketId, number>();
  for (const minutes of durationsMinutes) {
    if (!Number.isFinite(minutes)) {
      continue;
    }
    const id = turnBucketForMinutes(minutes);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const total = durationsMinutes.length;
  return TURN_BUCKETS.map((bucket) => {
    const sessions = counts.get(bucket.id) ?? 0;
    return {
      bucket: bucket.id,
      minMinutes: bucket.minMinutes,
      maxMinutes: bucket.maxMinutes,
      sessions,
      share: total > 0 ? round4(sessions / total) : 0,
    };
  });
}

export interface CoversByHourRow {
  hour: number;
  covers: number;
  sessions: number;
  share: number;
}

/** Fills missing service hours with zeros so the evening shape is always visible. */
export function buildCoversByHour(
  rows: ReadonlyArray<{ hour: number; covers: number; sessions: number }>,
  hours: ReadonlyArray<number>,
): CoversByHourRow[] {
  const byHour = new Map<number, { hour: number; covers: number; sessions: number }>();
  for (const row of rows) {
    byHour.set(row.hour, row);
  }
  const allHours = [...new Set([...hours, ...rows.map((row) => row.hour)])].sort((a, b) => a - b);
  const total = rows.reduce((sum, row) => sum + row.covers, 0);
  return allHours.map((hour) => {
    const row = byHour.get(hour);
    const covers = row?.covers ?? 0;
    return {
      hour,
      covers,
      sessions: row?.sessions ?? 0,
      share: total > 0 ? round4(covers / total) : 0,
    };
  });
}

export interface SalesMixSourceRow {
  categoryId: string;
  nameFr: string;
  nameEn: string;
  itemsSold: number;
  grossRevenueCents: number;
}

export interface SalesMixSeries {
  categoryId: string | null;
  isOther: boolean;
  nameFr: string;
  nameEn: string;
  itemsSold: number;
  grossRevenueCents: number;
  share: number;
  /** Number of categories folded into this series (1 for a named category). */
  categoryCount: number;
}

export interface SalesMixResult {
  series: SalesMixSeries[];
  totalGrossCents: number;
  totalItemsSold: number;
}

/**
 * Sales mix by menu category (gross item revenue, voided items already
 * excluded upstream). Keeps the top `limit` categories (5) and folds the rest
 * into one "Autres" series so the chart never exceeds six series.
 */
export function buildSalesMix(
  rows: ReadonlyArray<SalesMixSourceRow>,
  options: { limit?: number } = {},
): SalesMixResult {
  const limit = Math.max(1, options.limit ?? 5);
  const sorted = [...rows]
    .filter((row) => row.grossRevenueCents > 0 || row.itemsSold > 0)
    .sort(
      (a, b) =>
        b.grossRevenueCents - a.grossRevenueCents ||
        b.itemsSold - a.itemsSold ||
        a.nameFr.localeCompare(b.nameFr, "fr-CA"),
    );
  const totalGrossCents = sorted.reduce((sum, row) => sum + row.grossRevenueCents, 0);
  const totalItemsSold = sorted.reduce((sum, row) => sum + row.itemsSold, 0);
  const shareOf = (cents: number): number =>
    totalGrossCents > 0 ? round4(cents / totalGrossCents) : 0;
  const toSeries = (row: SalesMixSourceRow): SalesMixSeries => ({
    categoryId: row.categoryId,
    isOther: false,
    nameFr: row.nameFr,
    nameEn: row.nameEn,
    itemsSold: row.itemsSold,
    grossRevenueCents: row.grossRevenueCents,
    share: shareOf(row.grossRevenueCents),
    categoryCount: 1,
  });
  if (sorted.length <= limit) {
    return { series: sorted.map(toSeries), totalGrossCents, totalItemsSold };
  }
  const head = sorted.slice(0, limit).map(toSeries);
  const tail = sorted.slice(limit);
  const tailCents = tail.reduce((sum, row) => sum + row.grossRevenueCents, 0);
  const tailItems = tail.reduce((sum, row) => sum + row.itemsSold, 0);
  return {
    series: [
      ...head,
      {
        categoryId: null,
        isOther: true,
        nameFr: "Autres",
        nameEn: "Other",
        itemsSold: tailItems,
        grossRevenueCents: tailCents,
        share: shareOf(tailCents),
        categoryCount: tail.length,
      },
    ],
    totalGrossCents,
    totalItemsSold,
  };
}

export interface WaitlistFunnelStage {
  stage: "added" | "called" | "seated";
  count: number;
  share: number;
}

/**
 * Waitlist funnel: entries added → parties called or directly seated → parties
 * seated. Counts are clamped monotonic so a mislabelled record can never make
 * the funnel widen.
 */
export function buildWaitlistFunnel(input: {
  total: number;
  called: number;
  seated: number;
}): WaitlistFunnelStage[] {
  const total = Math.max(0, input.total);
  const seated = Math.min(Math.max(0, input.seated), total);
  const called = Math.min(Math.max(Math.max(0, input.called), seated), total);
  const shareOf = (count: number): number => (total > 0 ? round4(count / total) : 0);
  return [
    { stage: "added", count: total, share: shareOf(total) },
    { stage: "called", count: called, share: shareOf(called) },
    { stage: "seated", count: seated, share: shareOf(seated) },
  ];
}

/** Seats available for RevPASH: latest published floor per name, patio excluded when closed. */
export function availableSeatsFromFloors(
  floors: ReadonlyArray<{ name: string; seats: number }>,
  dateIso: string,
): number {
  return floors.reduce(
    (sum, floor) => (isPatioClosed(dateIso, floor.name) ? sum : sum + floor.seats),
    0,
  );
}

export type ServiceInsightCode =
  | "no_show_rate_high"
  | "turn_slower"
  | "turn_faster"
  | "waitlist_below_target"
  | "waitlist_above_target"
  | "sales_mix_top"
  | "covers_peak";

export type ServiceInsightEvidence = "no-show" | "turn" | "waitlist" | "sales-mix" | "covers";

export interface ServiceInsight {
  code: ServiceInsightCode;
  severity: "warning" | "positive" | "info";
  evidence: ServiceInsightEvidence;
  params: Record<string, string | number>;
}

export interface ServiceInsightInput {
  comparison: { date: string | null; hasData: boolean };
  turnMinutes: number | null;
  previousTurnMinutes: number | null;
  reservationExpected: number;
  noShowCount: number;
  noShowRate: number | null;
  waitlistTotal: number;
  waitlistSeated: number;
  waitlistConversionRate: number | null;
  topSalesCategory: {
    nameFr: string;
    nameEn: string;
    share: number;
    grossRevenueCents: number;
  } | null;
  coversByHour: ReadonlyArray<{ hour: number; covers: number }>;
  coversTotal: number;
}

interface InsightCandidate {
  insight: ServiceInsight;
  warning: boolean;
}

const MIN_RESERVATION_SAMPLE = 4;
const MIN_WAITLIST_SAMPLE = 4;
const MIN_TURN_DELTA_MINUTES = 2;
const MIN_SALES_MIX_SHARE = 0.25;
const MIN_PEAK_HOUR_SHARE = 0.28;

/**
 * Deterministic, evidence-backed findings (max 3): at most two warnings, then
 * the strongest positive or neutral observation. No free-form generation — a
 * rule only fires when the underlying numbers cross its threshold, and the
 * web layer links each finding to the chart or page that proves it.
 */
export function buildServiceInsights(input: ServiceInsightInput): ServiceInsight[] {
  const warnings: InsightCandidate[] = [];
  const others: InsightCandidate[] = [];

  if (
    input.reservationExpected >= MIN_RESERVATION_SAMPLE &&
    input.noShowRate !== null &&
    input.noShowRate > DASHBOARD_TARGETS.noShowRate
  ) {
    warnings.push({
      warning: true,
      insight: {
        code: "no_show_rate_high",
        severity: "warning",
        evidence: "no-show",
        params: {
          rate: round1(input.noShowRate * 100),
          noShow: input.noShowCount,
          expected: input.reservationExpected,
          target: round1(DASHBOARD_TARGETS.noShowRate * 100),
        },
      },
    });
  }

  if (
    input.comparison.hasData &&
    input.comparison.date !== null &&
    input.turnMinutes !== null &&
    input.previousTurnMinutes !== null
  ) {
    const delta = input.turnMinutes - input.previousTurnMinutes;
    if (delta >= MIN_TURN_DELTA_MINUTES) {
      warnings.push({
        warning: true,
        insight: {
          code: "turn_slower",
          severity: "warning",
          evidence: "turn",
          params: { minutes: round1(delta), comparisonDate: input.comparison.date },
        },
      });
    } else if (-delta >= MIN_TURN_DELTA_MINUTES) {
      others.push({
        warning: false,
        insight: {
          code: "turn_faster",
          severity: "positive",
          evidence: "turn",
          params: { minutes: round1(-delta), comparisonDate: input.comparison.date },
        },
      });
    }
  }

  if (
    input.waitlistTotal >= MIN_WAITLIST_SAMPLE &&
    input.waitlistConversionRate !== null &&
    input.waitlistConversionRate < DASHBOARD_TARGETS.waitlistConversionRate
  ) {
    warnings.push({
      warning: true,
      insight: {
        code: "waitlist_below_target",
        severity: "warning",
        evidence: "waitlist",
        params: {
          rate: round1(input.waitlistConversionRate * 100),
          seated: input.waitlistSeated,
          total: input.waitlistTotal,
          target: round1(DASHBOARD_TARGETS.waitlistConversionRate * 100),
        },
      },
    });
  } else if (input.waitlistTotal >= MIN_WAITLIST_SAMPLE && input.waitlistConversionRate !== null) {
    others.push({
      warning: false,
      insight: {
        code: "waitlist_above_target",
        severity: "positive",
        evidence: "waitlist",
        params: {
          rate: round1(input.waitlistConversionRate * 100),
          seated: input.waitlistSeated,
          total: input.waitlistTotal,
          target: round1(DASHBOARD_TARGETS.waitlistConversionRate * 100),
        },
      },
    });
  }

  if (input.topSalesCategory && input.topSalesCategory.share >= MIN_SALES_MIX_SHARE) {
    others.push({
      warning: false,
      insight: {
        code: "sales_mix_top",
        severity: "info",
        evidence: "sales-mix",
        params: {
          categoryFr: input.topSalesCategory.nameFr,
          categoryEn: input.topSalesCategory.nameEn,
          share: round1(input.topSalesCategory.share * 100),
          revenueCents: input.topSalesCategory.grossRevenueCents,
        },
      },
    });
  }

  if (input.coversTotal > 0) {
    let peak: { hour: number; covers: number } | null = null;
    for (const row of input.coversByHour) {
      if (!peak || row.covers > peak.covers) {
        peak = { hour: row.hour, covers: row.covers };
      }
    }
    const share = peak ? peak.covers / input.coversTotal : 0;
    if (peak && peak.covers > 0 && share >= MIN_PEAK_HOUR_SHARE) {
      others.push({
        warning: false,
        insight: {
          code: "covers_peak",
          severity: "info",
          evidence: "covers",
          params: {
            hour: peak.hour,
            covers: peak.covers,
            share: round1(share * 100),
          },
        },
      });
    }
  }

  const picked: InsightCandidate[] = [...warnings.slice(0, 2)];
  for (const candidate of [...others, ...warnings.slice(2)]) {
    if (picked.length >= 3) {
      break;
    }
    picked.push(candidate);
  }
  return picked.map((candidate) => candidate.insight);
}

/** Inclusive YYYY-MM-DD range length (days) or null when invalid/reversed. */
export function reportRangeDayCount(from: string, to: string): number | null {
  if (!isValidDateIso(from) || !isValidDateIso(to) || from > to) {
    return null;
  }
  const start = Date.parse(`${from}T00:00:00.000Z`);
  const end = Date.parse(`${to}T00:00:00.000Z`);
  return Math.round((end - start) / 86_400_000) + 1;
}

/** Every ISO calendar date from `from` through `to`, inclusive. Empty when invalid or reversed. */
export function listReportDates(from: string, to: string): string[] {
  const count = reportRangeDayCount(from, to);
  if (count === null || count <= 0) {
    return [];
  }
  return Array.from({ length: count }, (_, index) => addDaysIso(from, index));
}

/** RevPASH over an already-multiplied seat-hour denominator (multi-day ranges). */
export function computeRevPashFromSeatHoursCents(
  netSalesCents: number,
  seatHours: number,
): number | null {
  if (seatHours <= 0) {
    return null;
  }
  return Math.round(netSalesCents / seatHours);
}

export const REPORT_EXPORT_TTL_SECONDS = 15 * 60;
export const REPORT_RANGE_DEFAULT_DAYS = 28;
export const REPORT_RANGE_MAX_DAYS = 366;
export const MENU_ENGINEERING_SMALL_SAMPLE_DAYS = 28;
export const MENU_ENGINEERING_POPULARITY_FACTOR = 0.7;

export type MenuEngineeringClass = "star" | "plowhorse" | "puzzle" | "dog";
export type MenuEngineeringAction = "protect" | "reprice" | "promote" | "remove";

export interface MenuEngineeringInputItem {
  id: string;
  categoryId: string;
  categoryNameFr: string;
  categoryNameEn: string;
  nameFr: string;
  nameEn: string;
  priceCents: number;
  costCents: number;
  qtySold: number;
  revenueCents: number;
}

export interface MenuEngineeringItemResult extends MenuEngineeringInputItem {
  cmCents: number;
  cmPercent: number;
  marginCents: number;
  popularityShare: number;
  popularityThresholdShare: number;
  popularityAboveThreshold: boolean;
  marginAboveAverage: boolean;
  classification: MenuEngineeringClass;
  recommendation: MenuEngineeringAction | null;
}

export interface MenuEngineeringCategoryResult {
  categoryId: string;
  nameFr: string;
  nameEn: string;
  itemCount: number;
  totalQty: number;
  totalRevenueCents: number;
  totalMarginCents: number;
  averageQty: number;
  popularityThresholdQty: number;
  popularityThresholdShare: number;
  avgCmCents: number;
  items: MenuEngineeringItemResult[];
}

export interface MenuEngineeringRecommendation {
  itemId: string;
  categoryId: string;
  categoryNameFr: string;
  categoryNameEn: string;
  nameFr: string;
  nameEn: string;
  classification: MenuEngineeringClass;
  action: MenuEngineeringAction;
}

export interface MenuEngineeringResult {
  smallSample: boolean;
  categories: MenuEngineeringCategoryResult[];
  totals: {
    itemCount: number;
    qtySold: number;
    revenueCents: number;
    marginCents: number;
  };
  recommendations: MenuEngineeringRecommendation[];
}

const MENU_ENGINEERING_ACTIONS: Record<MenuEngineeringClass, MenuEngineeringAction> = {
  star: "protect",
  plowhorse: "reprice",
  puzzle: "promote",
  dog: "remove",
};

const MENU_ENGINEERING_CLASS_ORDER: Record<MenuEngineeringClass, number> = {
  star: 0,
  plowhorse: 1,
  puzzle: 2,
  dog: 3,
};

/**
 * Menu engineering matrix (PLAN 6.9 BR-RP-04): contribution margin is price
 * minus recipe cost, popularity is units sold, and both thresholds are
 * calculated per category - popular if quantity >= 70 % of the category
 * average, high margin if unit contribution margin >= the category average.
 * Under four weeks of data the matrix is still calculated but recommendations
 * are withheld (AT-REP-05).
 */
export function buildMenuEngineering(
  sourceItems: ReadonlyArray<MenuEngineeringInputItem>,
  options: { smallSample?: boolean; maxRecommendationsPerClass?: number } = {},
): MenuEngineeringResult {
  const smallSample = options.smallSample === true;
  const maxPerClass = Math.max(0, options.maxRecommendationsPerClass ?? 5);
  const byCategory = new Map<string, MenuEngineeringInputItem[]>();
  for (const item of sourceItems) {
    if (item.qtySold <= 0) {
      continue;
    }
    const list = byCategory.get(item.categoryId) ?? [];
    list.push(item);
    byCategory.set(item.categoryId, list);
  }

  const categories: MenuEngineeringCategoryResult[] = [];
  for (const group of byCategory.values()) {
    const first = group[0];
    if (!first) {
      continue;
    }
    const itemCount = group.length;
    const totalQty = group.reduce((sum, item) => sum + item.qtySold, 0);
    const totalRevenueCents = group.reduce((sum, item) => sum + item.revenueCents, 0);
    const cmValues = group.map((item) => item.priceCents - item.costCents);
    const totalCmCents = cmValues.reduce((sum, cm) => sum + cm, 0);
    const avgCmRaw = totalCmCents / itemCount;
    const avgQtyRaw = totalQty / itemCount;
    const thresholdQtyRaw = MENU_ENGINEERING_POPULARITY_FACTOR * avgQtyRaw;
    const thresholdShareRaw = MENU_ENGINEERING_POPULARITY_FACTOR / itemCount;
    let totalMarginCents = 0;

    const items: MenuEngineeringItemResult[] = group.map((item, index) => {
      const cmCents = cmValues[index] ?? item.priceCents - item.costCents;
      const rise = 1e-9;
      const highPopularity = item.qtySold + rise >= thresholdQtyRaw;
      const highMargin = cmCents + rise >= avgCmRaw;
      const classification: MenuEngineeringClass =
        highPopularity && highMargin
          ? "star"
          : highPopularity && !highMargin
            ? "plowhorse"
            : !highPopularity && highMargin
              ? "puzzle"
              : "dog";
      const marginCents = item.qtySold * cmCents;
      totalMarginCents += marginCents;
      return {
        ...item,
        cmCents,
        cmPercent: item.priceCents > 0 ? round1((cmCents / item.priceCents) * 100) : 0,
        marginCents,
        popularityShare: totalQty > 0 ? round4(item.qtySold / totalQty) : 0,
        popularityThresholdShare: round4(thresholdShareRaw),
        popularityAboveThreshold: highPopularity,
        marginAboveAverage: highMargin,
        classification,
        recommendation: smallSample ? null : MENU_ENGINEERING_ACTIONS[classification],
      };
    });

    items.sort(
      (a, b) =>
        MENU_ENGINEERING_CLASS_ORDER[a.classification] -
          MENU_ENGINEERING_CLASS_ORDER[b.classification] ||
        b.marginCents - a.marginCents ||
        a.nameFr.localeCompare(b.nameFr, "fr-CA"),
    );

    categories.push({
      categoryId: first.categoryId,
      nameFr: first.categoryNameFr,
      nameEn: first.categoryNameEn,
      itemCount,
      totalQty,
      totalRevenueCents,
      totalMarginCents,
      averageQty: round4(avgQtyRaw),
      popularityThresholdQty: round1(thresholdQtyRaw),
      popularityThresholdShare: round4(thresholdShareRaw),
      avgCmCents: round1(avgCmRaw),
      items,
    });
  }

  categories.sort(
    (a, b) =>
      b.totalRevenueCents - a.totalRevenueCents || a.nameFr.localeCompare(b.nameFr, "fr-CA"),
  );

  const allItems = categories.flatMap((category) => category.items);
  const recommendations: MenuEngineeringRecommendation[] = [];
  if (!smallSample && maxPerClass > 0) {
    for (const classification of ["star", "plowhorse", "puzzle", "dog"] as const) {
      const pool = allItems.filter((item) => item.classification === classification);
      pool.sort((a, b) => {
        if (classification === "dog") {
          return a.qtySold - b.qtySold || a.marginCents - b.marginCents;
        }
        if (classification === "puzzle") {
          return b.marginCents - a.marginCents;
        }
        if (classification === "plowhorse") {
          return b.qtySold - a.qtySold;
        }
        return b.revenueCents - a.revenueCents;
      });
      for (const item of pool.slice(0, maxPerClass)) {
        recommendations.push({
          itemId: item.id,
          categoryId: item.categoryId,
          categoryNameFr: item.categoryNameFr,
          categoryNameEn: item.categoryNameEn,
          nameFr: item.nameFr,
          nameEn: item.nameEn,
          classification,
          action: MENU_ENGINEERING_ACTIONS[classification],
        });
      }
    }
  }

  return {
    smallSample,
    categories,
    totals: {
      itemCount: allItems.length,
      qtySold: allItems.reduce((sum, item) => sum + item.qtySold, 0),
      revenueCents: allItems.reduce((sum, item) => sum + item.revenueCents, 0),
      marginCents: allItems.reduce((sum, item) => sum + item.marginCents, 0),
    },
    recommendations,
  };
}
