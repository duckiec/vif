export type ReportService = "all" | "dinner" | "brunch";
export type CompareMode = "previous" | "none";
export type ReportCsvSection = "kpis" | "covers" | "turns" | "sales-mix" | "waitlist";
export type ReportKpiMetric = "covers" | "check_average" | "turn_time" | "revpash";
export type DashboardDataState = "final" | "in_progress" | "pre_service" | "no_data" | "closed_day";

export type TurnBucketId = "lt90" | "90_119" | "120_149" | "150_plus";

export interface DashboardKpiFigure {
  value: number | null;
  previous: number | null;
  deltaPct: number | null;
  deltaValue: number | null;
}

export interface CoversByHourRow {
  hour: number;
  covers: number;
  sessions: number;
  share: number;
}

export interface TurnDistributionRow {
  bucket: TurnBucketId;
  minMinutes: number;
  maxMinutes: number | null;
  sessions: number;
  share: number;
}

export interface SalesMixSeries {
  categoryId: string | null;
  isOther: boolean;
  nameFr: string;
  nameEn: string;
  itemsSold: number;
  grossRevenueCents: number;
  share: number;
  categoryCount: number;
}

export interface SalesMixResult {
  series: SalesMixSeries[];
  totalGrossCents: number;
  totalItemsSold: number;
}

export interface WaitlistFunnelStage {
  stage: "added" | "called" | "seated";
  count: number;
  share: number;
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

export interface DashboardSummary {
  venue: { id: string; name: string; timezone: string; currency: string };
  date: string;
  dateDefaulted: boolean;
  today: string;
  boundaryHour: number;
  generatedAt: string;
  service: ReportService;
  compare: CompareMode;
  dataState: DashboardDataState;
  isClosedDay: boolean;
  hoursOpen: number;
  latestServiceDate: string | null;
  comparison: { date: string | null; hasData: boolean };
  kpis: {
    covers: DashboardKpiFigure;
    checkAverage: DashboardKpiFigure;
    turnTime: DashboardKpiFigure;
    revPash: DashboardKpiFigure;
    netSalesCents: number;
    netSalesPreviousCents: number | null;
    netSalesDeltaPct: number | null;
    hoursOpen: number;
    availableSeats: number;
    seatHours: number;
    sessionsCount: number;
    openSessionsCount: number;
    checksCount: number;
  };
  charts: {
    coversByHour: CoversByHourRow[];
    turnDistribution: TurnDistributionRow[];
    salesMix: SalesMixResult;
    waitlistFunnel: WaitlistFunnelStage[];
  };
  reservations: {
    total: number;
    reservedCovers: number;
    completed: number;
    confirmed: number;
    pending: number;
    seated: number;
    cancelled: number;
    noShow: number;
    noShowCoversLost: number;
    expected: number;
    noShowRate: number | null;
  };
  waitlist: {
    total: number;
    waiting: number;
    called: number;
    seated: number;
    conversionRate: number | null;
    avgActualWaitMin: number;
  };
  insights: ServiceInsight[];
}
