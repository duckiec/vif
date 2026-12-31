import type { MenuEngineeringAction, MenuEngineeringClass } from "@vif/domain";

/** Range reports available in the v2 reports workspace (PLAN 6.9, DESIGN 9.15). */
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

export const REPORT_UNITS = [
  "count",
  "money",
  "money_per_hour",
  "minutes",
  "percent",
  "decimal",
  "date",
  "text",
] as const;

export type ReportUnit = (typeof REPORT_UNITS)[number];

export interface LocalizedText {
  fr: string;
  en: string;
}

export interface ReportVenueDto {
  id: string;
  name: string;
  timezone: string;
  currency: string;
}

export interface ReportRangeDto {
  from: string;
  to: string;
  days: number;
  defaulted: boolean;
}

export interface ReportKpiDto {
  key: string;
  label: LocalizedText;
  value: number | null;
  unit: ReportUnit;
  definition: LocalizedText;
  formula: LocalizedText | null;
  basis: LocalizedText | null;
}

export interface ReportColumnDto {
  key: string;
  label: LocalizedText;
  unit: ReportUnit;
}

export type ReportCell = string | number | null | LocalizedText;

export interface ReportTableDto {
  id: string;
  title: LocalizedText;
  columns: ReportColumnDto[];
  rows: Array<Record<string, ReportCell>>;
  totals: Record<string, ReportCell> | null;
}

export interface ReportChartPointDto {
  key: string;
  label: LocalizedText;
  value: number;
  format?: "date";
  meta?: LocalizedText;
}

export interface ReportChartDto {
  id: string;
  kind: "bar" | "hbar" | "funnel" | "quadrant";
  title: LocalizedText;
  subtitle: LocalizedText;
  ariaSummary: LocalizedText;
  unit: ReportUnit;
  points: ReportChartPointDto[];
  table: ReportTableDto;
}

export interface ReportSectionDto {
  id: string;
  title: LocalizedText;
  description: LocalizedText | null;
  table: ReportTableDto;
}

export interface MenuEngineeringItemDto {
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

export interface MenuEngineeringCategoryDto {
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
  items: MenuEngineeringItemDto[];
}

export interface MenuEngineeringRecommendationDto {
  itemId: string;
  categoryId: string;
  categoryNameFr: string;
  categoryNameEn: string;
  nameFr: string;
  nameEn: string;
  classification: MenuEngineeringClass;
  action: MenuEngineeringAction;
}

export interface ReportDocumentDto {
  report: ReportId;
  title: LocalizedText;
  definition: LocalizedText;
  venue: ReportVenueDto;
  range: ReportRangeDto;
  service: "all" | "dinner" | "brunch";
  generatedAt: string;
  boundaryHour: 4;
  smallSample: boolean;
  empty: boolean;
  kpis: ReportKpiDto[];
  charts: ReportChartDto[];
  sections: ReportSectionDto[];
  recommendations: MenuEngineeringRecommendationDto[];
  matrix: { categories: MenuEngineeringCategoryDto[] } | null;
}

export interface BuiltReport {
  document: ReportDocumentDto;
  csv: string;
  filename: string;
}

export interface ReportMeta {
  title: LocalizedText;
  definition: LocalizedText;
}

/** Report title and visible definition for every report (DESIGN 9.15). */
export const REPORT_META: Record<ReportId, ReportMeta> = {
  sales: {
    title: { fr: "Résumé des ventes", en: "Sales summary" },
    definition: {
      fr: "Ventes nettes des tables fermées de la période : sous-total moins rabais et comps, taxes, pourboires et frais de service exclus. Chaque journée de service va de 04:00 à 04:00 dans le fuseau de l’établissement.",
      en: "Net sales of closed tables in the period: subtotal less discounts and comps, excluding tax, tips, and service charges. Each service day runs from 04:00 to 04:00 in the venue timezone.",
    },
  },
  revpash: {
    title: { fr: "RevPASH", en: "RevPASH" },
    definition: {
      fr: "RevPASH = ventes nettes ÷ (places disponibles × heures d’ouverture). Les places des terrasses fermées et des étages non publiés sont exclues; les heures suivent les fenêtres de service de chaque journée.",
      en: "RevPASH = net sales ÷ (available seats × hours open). Seats on closed patios and unpublished floors are excluded; hours follow each day’s service windows.",
    },
  },
  turns: {
    title: { fr: "Temps de table", en: "Turn times" },
    definition: {
      fr: "Temps de table = fermeture de la table − ouverture, moyenne des tables fermées de la période et répartition par taille de parti. Les tables encore ouvertes sont exclues.",
      en: "Turn time = table close − table open, averaged over closed tables in the period and broken down by party size. Tables still open are excluded.",
    },
  },
  "sales-mix": {
    title: { fr: "Mix des ventes", en: "Sales mix" },
    definition: {
      fr: "Part des ventes brutes d’articles par catégorie : articles annulés exclus, suppléments inclus, avant rabais et comps. Les catégories hors du top 5 sont regroupées dans « Autres ».",
      en: "Share of gross item sales by category: voided items excluded, modifiers included, before discounts and comps. Categories outside the top 5 are grouped under “Other”.",
    },
  },
  "menu-engineering": {
    title: { fr: "Ingénierie de menu", en: "Menu engineering" },
    definition: {
      fr: "Matrice marge sur coût variable × popularité, seuils calculés par catégorie. Marge unitaire = prix − coût de l’article; un article est populaire si sa quantité vendue atteint 70 % de la moyenne de sa catégorie, et à marge élevée si sa marge unitaire atteint la moyenne de sa catégorie. Étoile = forte popularité et forte marge; Cheval de labour = forte popularité et faible marge; Énigme = faible popularité et forte marge; Chien = faible popularité et faible marge.",
      en: "Contribution-margin × popularity matrix with thresholds calculated per category. Unit margin = item price − item cost; an item is popular when its quantity sold reaches 70% of its category average, and high-margin when its unit margin reaches its category average. Star = high popularity and high margin; Plowhorse = high popularity and low margin; Puzzle = low popularity and high margin; Dog = low popularity and low margin.",
    },
  },
  voids: {
    title: { fr: "Annulations et comps", en: "Voids and comps" },
    definition: {
      fr: "Annulations, comps et rabais de la période, regroupés par acteur, raison et approbateur. Les comps réduisent les ventes nettes sans retirer l’article des quantités vendues; les montants annulés valent quantité × prix de l’article et suppléments.",
      en: "Voids, comps, and discounts in the period, grouped by actor, reason, and approver. Comps reduce net sales without removing the item from quantities sold; void amounts equal quantity × item price plus modifiers.",
    },
  },
  discounts: {
    title: { fr: "Comps et rabais", en: "Comps and discounts" },
    definition: {
      fr: "Comps et rabais appliqués aux additions fermées de la période, regroupés par type, raison et approbateur. Ils réduisent les ventes nettes sans changer les quantités d’articles vendus.",
      en: "Comps and discounts applied to closed checks in the period, grouped by type, reason, and approver. They reduce net sales without changing item quantities sold.",
    },
  },
  "server-performance": {
    title: { fr: "Performance des serveurs", en: "Server performance" },
    definition: {
      fr: "Tables fermées, couverts, ventes nettes, addition moyenne, pourboires, temps de table moyen, annulations et comps par serveur. Les tables sans serveur sont regroupées sous « Non attribué ».",
      en: "Closed tables, covers, net sales, check average, tips, average turn time, voids, and comps by server. Tables without a server are grouped under “Unassigned”.",
    },
  },
  waitlist: {
    title: { fr: "File d’attente et absences", en: "Waitlist and no-shows" },
    definition: {
      fr: "Taux de non-présentation = non-présentations ÷ réservations attendues (terminées, installées, non-présentations et confirmées; les annulations sont exclues). Conversion de la file d’attente = partys installés ÷ entrées créées pendant la période.",
      en: "No-show rate = no-shows ÷ expected reservations (completed, seated, no-shows, and confirmed; cancellations excluded). Waitlist conversion = parties seated ÷ entries created during the period.",
    },
  },
  "86-impact": {
    title: { fr: "Impact des ruptures 86", en: "86 impact" },
    definition: {
      fr: "Événements 86 commencés pendant la période, durée jusqu’au rétablissement et estimation des pertes. Unités perdues estimées = débit horaire de l’article (quantité vendue ÷ heures d’ouverture) × heures passées en rupture; pertes valorisées au prix et à la marge unitaire.",
      en: "86 events started in the period, time until restored, and estimated impact. Estimated lost units = item hourly velocity (quantity sold ÷ hours open) × hours unavailable; losses valued at item price and unit margin.",
    },
  },
  tax: {
    title: { fr: "Sommaire des taxes", en: "Tax summary" },
    definition: {
      fr: "Taxes perçues sur la base taxable (sous-total − rabais) des additions fermées. GST 5 % et QST 9,975 % sont présentées séparément. Les pourboires et frais de service ne font pas partie de la base taxable.",
      en: "Tax collected on the taxable base (subtotal − discounts) of closed checks. GST 5% and QST 9.975% are shown separately. Tips and service charges are not part of the taxable base.",
    },
  },
  tips: {
    title: { fr: "Pourboires", en: "Tips" },
    definition: {
      fr: "Pourboires enregistrés sur les paiements approuvés de la période, regroupés par mode de paiement. Le taux de pourboire est calculé sur les ventes nettes; les pourboires ne font pas partie de la base taxable.",
      en: "Tips recorded on approved payments in the period, grouped by payment method. Tip rate is calculated on net sales; tips are not part of the taxable base.",
    },
  },
};

export function isReportId(value: string): value is ReportId {
  return (REPORT_IDS as ReadonlyArray<string>).includes(value);
}
