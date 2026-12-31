export const REPORT_IDS = [
  "sales",
  "revpash",
  "turns",
  "sales-mix",
  "menu-engineering",
  "voids",
  "discounts",
  "server-performance",
  "waitlist",
  "86-impact",
  "tax",
  "tips",
] as const;

export type ReportId = (typeof REPORT_IDS)[number];

export type ReportUnit =
  "count" | "money" | "money_per_hour" | "minutes" | "percent" | "decimal" | "date" | "text";

export type ReportServiceFilter = "all" | "dinner" | "brunch";

export interface LocalizedText {
  fr: string;
  en: string;
}

export type ReportCell = string | number | null | LocalizedText;

export interface ReportVenue {
  id: string;
  name: string;
  timezone: string;
  currency: string;
}

export interface ReportRange {
  from: string;
  to: string;
  days: number;
  defaulted: boolean;
}

export interface ReportKpi {
  key: string;
  label: LocalizedText;
  value: number | null;
  unit: ReportUnit;
  definition: LocalizedText;
  formula: LocalizedText | null;
  basis: LocalizedText | null;
}

export interface ReportColumn {
  key: string;
  label: LocalizedText;
  unit: ReportUnit;
}

export interface ReportTable {
  id: string;
  title: LocalizedText;
  columns: ReportColumn[];
  rows: Array<Record<string, ReportCell>>;
  totals: Record<string, ReportCell> | null;
}

export interface ReportChartPoint {
  key: string;
  label: LocalizedText;
  value: number;
  format?: "date";
  meta?: LocalizedText;
}

export type ReportChartKind = "bar" | "hbar" | "funnel" | "quadrant";

export interface ReportChart {
  id: string;
  kind: ReportChartKind;
  title: LocalizedText;
  subtitle: LocalizedText;
  ariaSummary: LocalizedText;
  unit: ReportUnit;
  points: ReportChartPoint[];
  table: ReportTable;
}

export interface ReportSection {
  id: string;
  title: LocalizedText;
  description: LocalizedText | null;
  table: ReportTable;
}

export type MenuEngineeringClass = "star" | "plowhorse" | "puzzle" | "dog";
export type MenuEngineeringAction = "protect" | "reprice" | "promote" | "remove";

export interface MenuEngineeringItem {
  id: string;
  categoryId: string;
  nameFr: string;
  nameEn: string;
  priceCents: number;
  costCents: number;
  cmCents: number;
  cmPercent: number;
  marginCents: number;
  qtySold: number;
  revenueCents: number;
  popularityShare: number;
  popularityThresholdShare: number;
  classification: MenuEngineeringClass;
  recommendation: MenuEngineeringAction | null;
}

export interface MenuEngineeringCategory {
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
  ariaSummary: LocalizedText;
  items: MenuEngineeringItem[];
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

export interface ReportDocument {
  report: ReportId;
  title: LocalizedText;
  definition: LocalizedText;
  venue: ReportVenue;
  range: ReportRange;
  service: ReportServiceFilter;
  generatedAt: string;
  boundaryHour: 4;
  smallSample: boolean;
  empty: boolean;
  kpis: ReportKpi[];
  charts: ReportChart[];
  sections: ReportSection[];
  recommendations: MenuEngineeringRecommendation[];
  matrix: { categories: MenuEngineeringCategory[] } | null;
}

export interface ReportExportResponse {
  export: {
    report: ReportId;
    filename: string;
    token: string;
    url: string;
    expiresAt: string;
    expiresInSeconds: number;
  };
}
