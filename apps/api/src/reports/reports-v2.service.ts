import { Inject, Injectable } from "@nestjs/common";
import {
  addDaysIso,
  availableSeatsFromFloors,
  buildMenuEngineering,
  buildSalesMix,
  buildTurnDistribution,
  buildWaitlistFunnel,
  computeAverageTurnMinutes,
  computeCheckAverageCents,
  computeRateOrNull,
  computeRevPashCents,
  computeRevPashFromSeatHoursCents,
  formatCsv,
  listReportDates,
  MENU_ENGINEERING_SMALL_SAMPLE_DAYS,
  REPORT_EXPORT_TTL_SECONDS,
  REPORT_RANGE_DEFAULT_DAYS,
  type ReportService,
  reportRangeDayCount,
  reportWindow,
  serviceDateForInstant,
  serviceDayBounds,
} from "@vif/domain";
import type { PoolClient } from "pg";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { API_CONFIG } from "../config/config.module.js";
import { DatabaseService } from "../database/database.service.js";
import type { ApiConfig } from "../env.js";
import { ProblemException } from "../problem.js";
import { createReportExportToken, verifyReportExportToken } from "./export-token.js";
import {
  type BuiltReport,
  type LocalizedText,
  type MenuEngineeringCategoryDto,
  type MenuEngineeringItemDto,
  type MenuEngineeringRecommendationDto,
  REPORT_META,
  type ReportChartDto,
  type ReportChartPointDto,
  type ReportColumnDto,
  type ReportDocumentDto,
  type ReportId,
  type ReportKpiDto,
  type ReportRangeDto,
  type ReportSectionDto,
  type ReportTableDto,
  type ReportUnit,
  type ReportVenueDto,
} from "./report-documents.js";
import type { ReportExportInput, ReportExportResponse, ReportQuery } from "./reports.js";

interface VenueRow {
  id: string;
  name: string;
  slug: string | null;
  timezone: string;
  currency: string;
}

interface ReportContext {
  client: PoolClient;
  venue: VenueRow;
  service: ReportService;
  timezone: string;
  from: string;
  to: string;
  dates: string[];
  days: number;
  defaulted: boolean;
  rangeStart: Date;
  rangeEnd: Date;
  now: Date;
  smallSample: boolean;
}

interface ReportBody {
  kpis: ReportKpiDto[];
  charts: ReportChartDto[];
  sections: ReportSectionDto[];
  recommendations: MenuEngineeringRecommendationDto[];
  matrix: { categories: MenuEngineeringCategoryDto[] } | null;
  empty: boolean;
}

interface BodyResult {
  body: ReportBody;
  csv: string;
}

function l(fr: string, en: string): LocalizedText {
  return { fr, en };
}

function num(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function cents(value: unknown): number {
  return Math.round(num(value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function money(centsValue: number | null): string {
  return centsValue === null ? "" : (centsValue / 100).toFixed(2);
}

function fixed1(value: number | null): string {
  return value === null ? "" : value.toFixed(1);
}

function fixed2(value: number | null): string {
  return value === null ? "" : value.toFixed(2);
}

function percent(rate: number | null): string {
  return rate === null ? "" : (rate * 100).toFixed(1);
}

function integer(value: number | null): string {
  return value === null ? "" : String(Math.round(value));
}

function localMoney(locale: "fr" | "en", centsValue: number): string {
  return new Intl.NumberFormat(locale === "fr" ? "fr-CA" : "en-CA", {
    style: "currency",
    currency: "CAD",
  }).format(centsValue / 100);
}

function localizedChartDate(dateIso: string): LocalizedText {
  const date = new Date(`${dateIso}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    return l(dateIso, dateIso);
  }
  const format = (locale: string) =>
    new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }).format(date);
  return l(format("fr-CA"), format("en-CA"));
}

function localMinutesSql(column: string, tzParam: string): string {
  return `(extract(hour from (${column} at time zone ${tzParam}))::int * 60 + extract(minute from (${column} at time zone ${tzParam}))::int)`;
}

function serviceTimeSql(column: string, tzParam: string, service: ReportService): string {
  if (service === "all") {
    // Keep the venue timezone parameter referenced so pg accepts all 4 scope parameters.
    return ` and ${tzParam}::text is not null`;
  }
  const [start, end] = service === "dinner" ? [1020, 1320] : [600, 840];
  return ` and ${localMinutesSql(column, tzParam)} >= ${start} and ${localMinutesSql(column, tzParam)} < ${end}`;
}

function serviceDateSql(column: string, tzParam: string): string {
  return `to_char(((${column} at time zone ${tzParam}) - interval '4 hours'), 'YYYY-MM-DD')`;
}

type MetricKey =
  | "covers"
  | "checkAverage"
  | "netSales"
  | "gst"
  | "qst"
  | "tax"
  | "tips"
  | "discounts"
  | "serviceCharge"
  | "revPash"
  | "seatHours"
  | "hoursOpen"
  | "availableSeats"
  | "avgTurn"
  | "sessions"
  | "grossSales"
  | "itemsSold"
  | "topShare"
  | "totalRecords"
  | "voidRecords"
  | "compRecords"
  | "discountRecords"
  | "voidAmount"
  | "discountAmount"
  | "totalMargin"
  | "itemCount"
  | "starCount"
  | "dogCount"
  | "serverCount"
  | "noShowRate"
  | "waitlistConversion"
  | "expectedReservations"
  | "noShows"
  | "waitlistTotal"
  | "waitlistSeated"
  | "avgWait"
  | "events86"
  | "items86"
  | "downtime"
  | "estimatedLostUnits"
  | "estimatedLostRevenue"
  | "estimatedLostMargin"
  | "taxableBase"
  | "totalTax"
  | "totalPayments"
  | "tipRate"
  | "avgTip"
  | "cashTips"
  | "cardTips";

interface MetricDefinition {
  label: LocalizedText;
  unit: ReportUnit;
  definition: LocalizedText;
  formula: LocalizedText;
}

const METRIC_CATALOG: Record<MetricKey, MetricDefinition> = {
  covers: {
    label: l("Couverts", "Covers"),
    unit: "count",
    definition: l(
      "Total des couverts des tables fermées pendant la période et le service sélectionnés.",
      "Total covers of closed tables in the selected period and service.",
    ),
    formula: l("Somme des couverts des tables fermées", "Sum of covers on closed tables"),
  },
  checkAverage: {
    label: l("Addition moyenne", "Check average"),
    unit: "money",
    definition: l(
      "Ventes nettes ÷ couverts servis. Les ventes nettes excluent taxes, pourboires et service; les rabais et comps sont déduits.",
      "Net sales ÷ covers served. Net sales exclude tax, tips, and service charge; discounts and comps are deducted.",
    ),
    formula: l("Ventes nettes ÷ couverts servis", "Net sales ÷ covers served"),
  },
  netSales: {
    label: l("Ventes nettes", "Net sales"),
    unit: "money",
    definition: l(
      "Sous-total moins rabais et comps des additions fermées; taxes, pourboires et frais de service exclus.",
      "Subtotal less discounts and comps on closed checks; tax, tips, and service charges excluded.",
    ),
    formula: l("Sous-total − rabais et comps", "Subtotal − discounts and comps"),
  },
  gst: {
    label: l("TPS (GST)", "GST"),
    unit: "money",
    definition: l(
      "Taxe fédérale de 5 % perçue sur la base taxable (sous-total − rabais), hors pourboires.",
      "5% federal tax collected on the taxable base (subtotal − discounts), excluding tips.",
    ),
    formula: l("Base taxable × 5 %", "Taxable base × 5%"),
  },
  qst: {
    label: l("TVQ (QST)", "QST"),
    unit: "money",
    definition: l(
      "Taxe provinciale de 9,975 % perçue sur la base taxable (sous-total − rabais), hors pourboires.",
      "9.975% provincial tax collected on the taxable base (subtotal − discounts), excluding tips.",
    ),
    formula: l("Base taxable × 9,975 %", "Taxable base × 9.975%"),
  },
  tax: {
    label: l("Taxes", "Tax"),
    unit: "money",
    definition: l(
      "Total des taxes perçues (GST + QST) sur les additions fermées; les pourboires ne font pas partie de la base taxable.",
      "Total tax collected (GST + QST) on closed checks; tips are not part of the taxable base.",
    ),
    formula: l("GST + QST", "GST + QST"),
  },
  tips: {
    label: l("Pourboires", "Tips"),
    unit: "money",
    definition: l(
      "Pourboires enregistrés sur les additions fermées; exclus des ventes nettes et de la base taxable.",
      "Tips recorded on closed checks; excluded from net sales and the taxable base.",
    ),
    formula: l("Somme des pourboires", "Sum of tips"),
  },
  discounts: {
    label: l("Rabais et comps", "Discounts and comps"),
    unit: "money",
    definition: l(
      "Rabais et comps appliqués aux additions fermées; ils réduisent les ventes nettes sans retirer les articles des quantités vendues.",
      "Discounts and comps applied to closed checks; they reduce net sales without removing items from quantities sold.",
    ),
    formula: l("Somme des rabais et comps", "Sum of discounts and comps"),
  },
  serviceCharge: {
    label: l("Frais de service", "Service charge"),
    unit: "money",
    definition: l(
      "Frais de service obligatoires ajoutés aux additions (non taxables, traités comme pourboire).",
      "Mandatory service charges added to checks (non-taxable, treated as tips).",
    ),
    formula: l("Somme des frais de service", "Sum of service charges"),
  },
  revPash: {
    label: l("RevPASH", "RevPASH"),
    unit: "money_per_hour",
    definition: l(
      "Ventes nettes ÷ (places disponibles × heures d’ouverture). Les places des terrasses fermées et des étages non publiés sont exclues.",
      "Net sales ÷ (available seats × hours open). Seats on closed patios and unpublished floors are excluded.",
    ),
    formula: l(
      "Ventes nettes ÷ (places disponibles × heures d’ouverture)",
      "Net sales ÷ (available seats × hours open)",
    ),
  },
  seatHours: {
    label: l("Places-heures", "Seat-hours"),
    unit: "decimal",
    definition: l(
      "Somme quotidienne des places disponibles × heures d’ouverture de la période.",
      "Daily sum of available seats × hours open over the period.",
    ),
    formula: l("Σ (places disponibles × heures d’ouverture)", "Σ (available seats × hours open)"),
  },
  hoursOpen: {
    label: l("Heures d’ouverture", "Hours open"),
    unit: "decimal",
    definition: l(
      "Somme des heures des fenêtres de service (dîner 17 h-22 h, brunch 10 h-14 h) pour la période.",
      "Sum of service window hours (dinner 17:00-22:00, brunch 10:00-14:00) over the period.",
    ),
    formula: l("Σ heures de service", "Σ service hours"),
  },
  availableSeats: {
    label: l("Places disponibles", "Available seats"),
    unit: "decimal",
    definition: l(
      "Moyenne pondérée des places disponibles par heure d’ouverture; terrasses fermées et étages non publiés exclus.",
      "Weighted average of available seats per hour open; closed patios and unpublished floors excluded.",
    ),
    formula: l("Places-heures ÷ heures d’ouverture", "Seat-hours ÷ hours open"),
  },
  avgTurn: {
    label: l("Temps de table moyen", "Average turn time"),
    unit: "minutes",
    definition: l(
      "Temps de table = fermeture de la table − ouverture; moyenne des tables fermées de la période.",
      "Turn time = table close − table open; average of closed tables in the period.",
    ),
    formula: l("Moyenne de fermeture − ouverture", "Average of close − open"),
  },
  sessions: {
    label: l("Tables fermées", "Closed tables"),
    unit: "count",
    definition: l(
      "Nombre de tables (sessions) fermées pendant la période et le service sélectionnés.",
      "Number of tables (sessions) closed during the selected period and service.",
    ),
    formula: l("Compte des tables fermées", "Count of closed tables"),
  },
  grossSales: {
    label: l("Ventes brutes d’articles", "Gross item sales"),
    unit: "money",
    definition: l(
      "Ventes brutes d’articles avant rabais et comps; articles annulés exclus, suppléments inclus.",
      "Gross item sales before discounts and comps; voided items excluded, modifiers included.",
    ),
    formula: l("Σ quantité × (prix + suppléments)", "Σ quantity × (price + modifiers)"),
  },
  itemsSold: {
    label: l("Articles vendus", "Items sold"),
    unit: "count",
    definition: l(
      "Quantité totale d’articles vendus sur les tables fermées, articles annulés exclus.",
      "Total quantity of items sold on closed tables, voided items excluded.",
    ),
    formula: l("Σ quantités vendues", "Σ quantities sold"),
  },
  topShare: {
    label: l("Part de la 1re catégorie", "Top category share"),
    unit: "percent",
    definition: l(
      "Part des ventes brutes d’articles détenue par la catégorie la plus forte.",
      "Share of gross item sales held by the largest category.",
    ),
    formula: l("Ventes de la catégorie ÷ ventes brutes", "Category sales ÷ gross sales"),
  },
  totalRecords: {
    label: l("Total des événements", "Total records"),
    unit: "count",
    definition: l(
      "Total des annulations, comps et rabais de la période.",
      "Total voids, comps, and discounts in the period.",
    ),
    formula: l("Annulations + comps + rabais", "Voids + comps + discounts"),
  },
  voidRecords: {
    label: l("Annulations", "Voids"),
    unit: "count",
    definition: l(
      "Articles annulés consignés au journal des annulations pendant la période.",
      "Voided items recorded in the void log during the period.",
    ),
    formula: l("Compte des annulations", "Count of voids"),
  },
  compRecords: {
    label: l("Comps", "Comps"),
    unit: "count",
    definition: l(
      "Comps appliqués aux additions fermées pendant la période.",
      "Comps applied to closed checks during the period.",
    ),
    formula: l("Compte des comps", "Count of comps"),
  },
  discountRecords: {
    label: l("Rabais", "Discounts"),
    unit: "count",
    definition: l(
      "Rabais appliqués aux additions fermées pendant la période.",
      "Discounts applied to closed checks during the period.",
    ),
    formula: l("Compte des rabais", "Count of discounts"),
  },
  voidAmount: {
    label: l("Valeur des annulations", "Void value"),
    unit: "money",
    definition: l(
      "Valeur des articles annulés : quantité × (prix de l’article + suppléments).",
      "Value of voided items: quantity × (item price + modifiers).",
    ),
    formula: l("Σ quantité × (prix + suppléments)", "Σ quantity × (price + modifiers)"),
  },
  discountAmount: {
    label: l("Montant des comps et rabais", "Comp and discount amount"),
    unit: "money",
    definition: l(
      "Montant total des comps et rabais appliqués aux additions fermées.",
      "Total amount of comps and discounts applied to closed checks.",
    ),
    formula: l("Σ montants des comps et rabais", "Σ comp and discount amounts"),
  },
  totalMargin: {
    label: l("Marge totale", "Total margin"),
    unit: "money",
    definition: l(
      "Marge sur coût variable totale : quantité vendue × (prix − coût de l’article).",
      "Total contribution margin: quantity sold × (item price − item cost).",
    ),
    formula: l("Σ quantité × marge unitaire", "Σ quantity × unit margin"),
  },
  itemCount: {
    label: l("Articles analysés", "Items analyzed"),
    unit: "count",
    definition: l(
      "Articles vendus au moins une fois pendant la période, avec coût configuré.",
      "Items sold at least once during the period with a configured cost.",
    ),
    formula: l("Compte des articles vendus", "Count of items sold"),
  },
  starCount: {
    label: l("Étoiles", "Stars"),
    unit: "count",
    definition: l(
      "Articles populaires et à marge élevée selon les seuils de leur catégorie.",
      "Items with high popularity and high margin against their category thresholds.",
    ),
    formula: l(
      "Populaire et marge ≥ moyenne de la catégorie",
      "Popular and margin ≥ category average",
    ),
  },
  dogCount: {
    label: l("Chiens", "Dogs"),
    unit: "count",
    definition: l(
      "Articles peu populaires et à faible marge selon les seuils de leur catégorie.",
      "Items with low popularity and low margin against their category thresholds.",
    ),
    formula: l(
      "Peu populaire et marge < moyenne de la catégorie",
      "Low popularity and margin < category average",
    ),
  },
  serverCount: {
    label: l("Serveurs actifs", "Active servers"),
    unit: "count",
    definition: l(
      "Serveurs ayant au moins une table fermée pendant la période.",
      "Servers with at least one closed table during the period.",
    ),
    formula: l("Compte des serveurs", "Count of servers"),
  },
  noShowRate: {
    label: l("Taux de non-présentation", "No-show rate"),
    unit: "percent",
    definition: l(
      "Non-présentations ÷ réservations attendues (terminées, installées, non-présentations et confirmées; annulations exclues).",
      "No-shows ÷ expected reservations (completed, seated, no-shows, and confirmed; cancellations excluded).",
    ),
    formula: l("Non-présentations ÷ attendues", "No-shows ÷ expected"),
  },
  waitlistConversion: {
    label: l("Conversion de la file d’attente", "Waitlist conversion"),
    unit: "percent",
    definition: l(
      "Partys installés ÷ entrées de file d’attente créées pendant la période.",
      "Parties seated ÷ waitlist entries created during the period.",
    ),
    formula: l("Installés ÷ entrées", "Seated ÷ entries"),
  },
  expectedReservations: {
    label: l("Réservations attendues", "Expected reservations"),
    unit: "count",
    definition: l(
      "Réservations terminées, installées, non-présentées ou confirmées; les annulations sont exclues.",
      "Completed, seated, no-show, or confirmed reservations; cancellations are excluded.",
    ),
    formula: l(
      "Terminées + installées + non-présentées + confirmées",
      "Completed + seated + no-shows + confirmed",
    ),
  },
  noShows: {
    label: l("Non-présentations", "No-shows"),
    unit: "count",
    definition: l(
      "Réservations marquées non présentées pendant la période.",
      "Reservations marked as no-show during the period.",
    ),
    formula: l("Compte des non-présentations", "Count of no-shows"),
  },
  waitlistTotal: {
    label: l("Entrées en file d’attente", "Waitlist entries"),
    unit: "count",
    definition: l(
      "Entrées de file d’attente créées pendant la période.",
      "Waitlist entries created during the period.",
    ),
    formula: l("Compte des entrées", "Count of entries"),
  },
  waitlistSeated: {
    label: l("Partys installés", "Parties seated"),
    unit: "count",
    definition: l(
      "Entrées de file d’attente installées pendant la période.",
      "Waitlist entries seated during the period.",
    ),
    formula: l("Compte des partys installés", "Count of parties seated"),
  },
  avgWait: {
    label: l("Attente réelle moyenne", "Average actual wait"),
    unit: "minutes",
    definition: l(
      "Attente réelle moyenne des partys installés (attente enregistrée ou heure installée − heure d’arrivée).",
      "Average actual wait of seated parties (recorded wait or seated time − arrival time).",
    ),
    formula: l("Moyenne de l’attente réelle", "Average of actual wait"),
  },
  events86: {
    label: l("Événements 86", "86 events"),
    unit: "count",
    definition: l(
      "Événements 86 (articles) commencés pendant la période.",
      "Item-level 86 events started during the period.",
    ),
    formula: l("Compte des événements 86", "Count of 86 events"),
  },
  items86: {
    label: l("Articles touchés", "Items affected"),
    unit: "count",
    definition: l(
      "Articles distincts ayant connu au moins une rupture 86 pendant la période.",
      "Distinct items with at least one 86 event during the period.",
    ),
    formula: l("Compte des articles distincts", "Count of distinct items"),
  },
  downtime: {
    label: l("Minutes en rupture", "Downtime minutes"),
    unit: "minutes",
    definition: l(
      "Durée totale entre la mise en 86 et le rétablissement de l’article.",
      "Total time between marking an item 86 and restoring it.",
    ),
    formula: l("Σ (rétablissement − début 86)", "Σ (restored − 86 start)"),
  },
  estimatedLostUnits: {
    label: l("Unités perdues estimées", "Estimated lost units"),
    unit: "decimal",
    definition: l(
      "Débit horaire de l’article (quantité vendue ÷ heures d’ouverture) × heures passées en rupture.",
      "Item hourly velocity (quantity sold ÷ hours open) × hours spent unavailable.",
    ),
    formula: l("Débit horaire × heures 86", "Hourly velocity × 86 hours"),
  },
  estimatedLostRevenue: {
    label: l("Ventes perdues estimées", "Estimated lost revenue"),
    unit: "money",
    definition: l(
      "Unités perdues estimées × prix de l’article.",
      "Estimated lost units × item price.",
    ),
    formula: l("Unités perdues × prix", "Lost units × price"),
  },
  estimatedLostMargin: {
    label: l("Marge perdue estimée", "Estimated lost margin"),
    unit: "money",
    definition: l(
      "Unités perdues estimées × marge unitaire (prix − coût).",
      "Estimated lost units × unit margin (price − cost).",
    ),
    formula: l("Unités perdues × (prix − coût)", "Lost units × (price − cost)"),
  },
  taxableBase: {
    label: l("Base taxable", "Taxable base"),
    unit: "money",
    definition: l(
      "Sous-total moins rabais et comps des additions fermées; les pourboires et frais de service sont exclus.",
      "Subtotal less discounts and comps on closed checks; tips and service charges are excluded.",
    ),
    formula: l("Sous-total − rabais et comps", "Subtotal − discounts and comps"),
  },
  totalTax: {
    label: l("Taxes totales", "Total tax"),
    unit: "money",
    definition: l(
      "Total des taxes perçues (GST + QST) sur la base taxable.",
      "Total tax collected (GST + QST) on the taxable base.",
    ),
    formula: l("GST + QST", "GST + QST"),
  },
  totalPayments: {
    label: l("Paiements", "Payments"),
    unit: "count",
    definition: l(
      "Paiements approuvés enregistrés sur les additions fermées de la période.",
      "Approved payments recorded on closed checks in the period.",
    ),
    formula: l("Compte des paiements approuvés", "Count of approved payments"),
  },
  tipRate: {
    label: l("Taux de pourboire", "Tip rate"),
    unit: "percent",
    definition: l(
      "Pourboires ÷ ventes nettes des additions fermées de la période.",
      "Tips ÷ net sales of closed checks in the period.",
    ),
    formula: l("Pourboires ÷ ventes nettes", "Tips ÷ net sales"),
  },
  avgTip: {
    label: l("Pourboire moyen", "Average tip"),
    unit: "money",
    definition: l(
      "Pourboires totaux ÷ nombre de paiements approuvés.",
      "Total tips ÷ number of approved payments.",
    ),
    formula: l("Pourboires ÷ paiements", "Tips ÷ payments"),
  },
  cashTips: {
    label: l("Pourboires comptant", "Cash tips"),
    unit: "money",
    definition: l(
      "Pourboires enregistrés sur les paiements en espèces.",
      "Tips recorded on cash payments.",
    ),
    formula: l("Somme des pourboires comptant", "Sum of cash tips"),
  },
  cardTips: {
    label: l("Pourboires carte", "Card tips"),
    unit: "money",
    definition: l(
      "Pourboires enregistrés sur les paiements par carte.",
      "Tips recorded on card payments.",
    ),
    formula: l("Somme des pourboires carte", "Sum of card tips"),
  },
};

function kpi(
  key: MetricKey,
  value: number | null,
  basis: LocalizedText | null = null,
): ReportKpiDto {
  const definition = METRIC_CATALOG[key];
  return {
    key,
    label: definition.label,
    value,
    unit: definition.unit,
    definition: definition.definition,
    formula: definition.formula,
    basis,
  };
}

function dateCellLabel(date: string): LocalizedText {
  return localizedChartDate(date);
}

function column(key: string, fr: string, en: string, unit: ReportUnit): ReportColumnDto {
  return { key, label: l(fr, en), unit };
}

function chartPoint(
  key: string,
  label: LocalizedText,
  value: number,
  options: { format?: "date"; meta?: LocalizedText } = {},
): ReportChartPointDto {
  const point: ReportChartPointDto = { key, label, value };
  if (options.format) {
    point.format = options.format;
  }
  if (options.meta) {
    point.meta = options.meta;
  }
  return point;
}

@Injectable()
export class ReportsV2Service {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  async getReport(
    actor: Actor,
    venueId: string,
    report: ReportId,
    query: ReportQuery,
    meta: RequestMeta,
  ): Promise<ReportDocumentDto> {
    await this.assertRead(actor, venueId, meta);
    const built = await this.database.withAppContext({ tenantId: actor.tenantId }, (client) =>
      this.buildReport(client, venueId, report, query, new Date()),
    );
    return built.document;
  }

  async createExport(
    actor: Actor,
    venueId: string,
    report: ReportId,
    input: ReportExportInput,
    meta: RequestMeta,
  ): Promise<ReportExportResponse> {
    await this.assertRead(actor, venueId, meta);
    await this.policies.assert(actor, "export_reports", {}, meta, { venueId });
    await this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      await this.loadVenue(client, venueId);
    });
    const now = new Date();
    const { token, expiresAt } = createReportExportToken(
      {
        tenantId: actor.tenantId,
        venueId,
        report,
        from: input.from,
        to: input.to,
        service: input.service,
      },
      this.config.auth.jwtSecret,
      now.getTime(),
    );
    return {
      export: {
        report,
        filename: this.exportFilename(venueId, report, input.from, input.to, input.service),
        token,
        url: `/v1/reports/exports/${token}`,
        expiresAt: expiresAt.toISOString(),
        expiresInSeconds: REPORT_EXPORT_TTL_SECONDS,
      },
    };
  }

  async downloadExport(
    token: string,
    now: Date = new Date(),
  ): Promise<{ content: string; filename: string; expiresAt: string }> {
    const payload = verifyReportExportToken(token, this.config.auth.jwtSecret, now.getTime());
    if (!payload) {
      throw new ProblemException("not_found", {
        detail: "Export link not found or expired.",
      });
    }
    const built = await this.database.withAppContext({ tenantId: payload.tid }, (client) =>
      this.buildReport(
        client,
        payload.vid,
        payload.report,
        {
          from: payload.from,
          to: payload.to,
          service: payload.service,
        },
        now,
      ),
    );
    return {
      content: built.csv,
      filename: built.filename,
      expiresAt: new Date(payload.exp * 1000).toISOString(),
    };
  }

  private exportFilename(
    venueId: string,
    report: ReportId,
    from: string,
    to: string,
    service: ReportService,
  ): string {
    return `vif-report-${venueId}-${report}-${from}-${to}-${service}.csv`;
  }

  private async assertRead(actor: Actor, venueId: string, meta: RequestMeta): Promise<void> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "view_reports", { readOnly: true }, meta, { venueId });
  }

  private async loadVenue(client: PoolClient, venueId: string): Promise<VenueRow> {
    const result = await client.query<VenueRow>(
      `select id, name, slug, timezone, currency from venue where id = $1`,
      [venueId],
    );
    const venue = result.rows[0];
    if (!venue) {
      throw new ProblemException("not_found", { detail: "Venue not found." });
    }
    return venue;
  }

  private async loadLatestServiceDate(
    client: PoolClient,
    venueId: string,
    timezone: string,
  ): Promise<string | null> {
    const result = await client.query<{ opened_at: Date }>(
      `select opened_at
       from table_session
       where venue_id = $1 and status = 'closed' and closed_at is not null
       order by opened_at desc
       limit 1`,
      [venueId],
    );
    const latest = result.rows[0];
    return latest ? serviceDateForInstant(new Date(latest.opened_at), timezone) : null;
  }

  private async resolveRange(
    client: PoolClient,
    venueId: string,
    timezone: string,
    query: ReportQuery,
    now: Date,
  ): Promise<ReportRangeDto> {
    const today = serviceDateForInstant(now, timezone);
    let from: string;
    let to: string;
    let defaulted = false;
    if (!query.from && !query.to) {
      const latest = await this.loadLatestServiceDate(client, venueId, timezone);
      to = latest ?? today;
      from = addDaysIso(to, -(REPORT_RANGE_DEFAULT_DAYS - 1));
      defaulted = true;
    } else {
      from = query.from ?? (query.to as string);
      to = query.to ?? (query.from as string);
    }
    const days = reportRangeDayCount(from, to);
    if (days === null || days < 1) {
      throw new ProblemException("validation", {
        detail: "from must be on or before to.",
      });
    }
    return { from, to, days, defaulted };
  }

  private async buildReport(
    client: PoolClient,
    venueId: string,
    report: ReportId,
    query: ReportQuery,
    now: Date,
  ): Promise<BuiltReport> {
    const venue = await this.loadVenue(client, venueId);
    const timezone = venue.timezone;
    const range = await this.resolveRange(client, venueId, timezone, query, now);
    const start = serviceDayBounds(range.from, timezone)?.start;
    const end = serviceDayBounds(range.to, timezone)?.end;
    if (!start || !end) {
      throw new ProblemException("validation", { detail: "Invalid report date range." });
    }
    const dates = listReportDates(range.from, range.to);
    const ctx: ReportContext = {
      client,
      venue,
      service: query.service,
      timezone,
      from: range.from,
      to: range.to,
      dates,
      days: range.days,
      defaulted: range.defaulted,
      rangeStart: start,
      rangeEnd: end,
      now,
      smallSample: range.days < MENU_ENGINEERING_SMALL_SAMPLE_DAYS,
    };

    let result: BodyResult;
    switch (report) {
      case "sales":
        result = await this.buildSales(ctx);
        break;
      case "revpash":
        result = await this.buildRevPash(ctx);
        break;
      case "turns":
        result = await this.buildTurns(ctx);
        break;
      case "sales-mix":
        result = await this.buildSalesMix(ctx);
        break;
      case "menu-engineering":
        result = await this.buildMenuEngineering(ctx);
        break;
      case "voids":
        result = await this.buildVoids(ctx, true);
        break;
      case "discounts":
        result = await this.buildVoids(ctx, false);
        break;
      case "server-performance":
        result = await this.buildServerPerformance(ctx);
        break;
      case "waitlist":
        result = await this.buildWaitlist(ctx);
        break;
      case "86-impact":
        result = await this.buildImpact86(ctx);
        break;
      case "tax":
        result = await this.buildTax(ctx);
        break;
      case "tips":
        result = await this.buildTips(ctx);
        break;
    }

    const meta = REPORT_META[report];
    const venueDto: ReportVenueDto = {
      id: venue.id,
      name: venue.name,
      timezone,
      currency: venue.currency,
    };
    const document: ReportDocumentDto = {
      report,
      title: meta.title,
      definition: meta.definition,
      venue: venueDto,
      range,
      service: query.service,
      generatedAt: now.toISOString(),
      boundaryHour: 4,
      smallSample: ctx.smallSample,
      empty: result.body.empty,
      kpis: result.body.kpis,
      charts: result.body.charts,
      sections: result.body.sections,
      recommendations: result.body.recommendations,
      matrix: result.body.matrix,
    };
    return {
      document,
      csv: result.csv,
      filename: this.exportFilename(venueId, report, range.from, range.to, query.service),
    };
  }

  // -------------------------------------------------------------------------
  // Shared loaders
  // -------------------------------------------------------------------------

  private async loadFloors(
    client: PoolClient,
    venueId: string,
  ): Promise<Array<{ name: string; seats: number }>> {
    const result = await client.query<{ name: string; seats: number }>(
      `select f.name, coalesce(sum(t.seats), 0)::int as seats
       from (
         select distinct on (name) id, name
         from floor
         where venue_id = $1 and status = 'published'
         order by name, version desc
       ) f
       join "table" t on t.floor_id = f.id
       group by f.name`,
      [venueId],
    );
    return result.rows.map((row) => ({ name: row.name, seats: Number(row.seats) }));
  }

  private async loadDailySales(ctx: ReportContext): Promise<DailySalesRow[]> {
    const { client, venue, service, timezone, rangeStart, rangeEnd } = ctx;
    const sessions = await client.query<{
      date: string;
      sessions: number;
      covers: number;
      turn_seconds: number;
    }>(
      `select ${serviceDateSql("s.opened_at", "$4")} as date,
              count(*)::int as sessions,
              coalesce(sum(s.covers), 0)::int as covers,
              coalesce(sum(extract(epoch from (s.closed_at - s.opened_at))), 0)::float8 as turn_seconds
       from table_session s
       where s.venue_id = $1 and s.status = 'closed' and s.closed_at is not null
         and s.opened_at >= $2 and s.opened_at < $3
         ${serviceTimeSql("s.opened_at", "$4", service)}
       group by 1`,
      [venue.id, rangeStart, rangeEnd, timezone],
    );
    const checks = await client.query<{
      date: string;
      checks: number;
      subtotal_cents: number;
      discount_cents: number;
      gst_cents: number;
      qst_cents: number;
      tax_cents: number;
      service_charge_cents: number;
      tip_cents: number;
      total_cents: number;
    }>(
      `select ${serviceDateSql("s.opened_at", "$4")} as date,
              count(c.id)::int as checks,
              coalesce(sum(c.subtotal_cents), 0)::float8 as subtotal_cents,
              coalesce(sum(c.discount_cents), 0)::float8 as discount_cents,
              coalesce(sum(c.gst_cents), 0)::float8 as gst_cents,
              coalesce(sum(c.qst_cents), 0)::float8 as qst_cents,
              coalesce(sum(c.tax_cents), 0)::float8 as tax_cents,
              coalesce(sum(c.service_charge_cents), 0)::float8 as service_charge_cents,
              coalesce(sum(c.tip_cents), 0)::float8 as tip_cents,
              coalesce(sum(c.total_cents), 0)::float8 as total_cents
       from table_session s
       join "order" o on o.table_session_id = s.id
       join "check" c on c.order_id = o.id
       where s.venue_id = $1 and s.status = 'closed' and s.closed_at is not null
         and c.status = 'closed'
         and s.opened_at >= $2 and s.opened_at < $3
         ${serviceTimeSql("s.opened_at", "$4", service)}
       group by 1`,
      [venue.id, rangeStart, rangeEnd, timezone],
    );
    const sessionsByDate = new Map(sessions.rows.map((row) => [row.date, row]));
    const checksByDate = new Map(checks.rows.map((row) => [row.date, row]));
    return ctx.dates.map((date) => {
      const session = sessionsByDate.get(date);
      const check = checksByDate.get(date);
      const subtotalCents = cents(check?.subtotal_cents);
      const discountCents = cents(check?.discount_cents);
      const covers = num(session?.covers);
      const netSalesCents = subtotalCents - discountCents;
      return {
        date,
        sessions: num(session?.sessions),
        covers,
        turnSeconds: num(session?.turn_seconds),
        checks: num(check?.checks),
        subtotalCents,
        discountCents,
        netSalesCents,
        gstCents: cents(check?.gst_cents),
        qstCents: cents(check?.qst_cents),
        taxCents: cents(check?.tax_cents),
        serviceChargeCents: cents(check?.service_charge_cents),
        tipsCents: cents(check?.tip_cents),
        totalCents: cents(check?.total_cents),
        checkAverageCents: computeCheckAverageCents(netSalesCents, covers),
      };
    });
  }

  private summarizeDailySales(rows: ReadonlyArray<DailySalesRow>): DailySalesTotals {
    const totals = rows.reduce<DailySalesTotals>(
      (acc, row) => ({
        sessions: acc.sessions + row.sessions,
        covers: acc.covers + row.covers,
        turnSeconds: acc.turnSeconds + row.turnSeconds,
        checks: acc.checks + row.checks,
        subtotalCents: acc.subtotalCents + row.subtotalCents,
        discountCents: acc.discountCents + row.discountCents,
        netSalesCents: acc.netSalesCents + row.netSalesCents,
        gstCents: acc.gstCents + row.gstCents,
        qstCents: acc.qstCents + row.qstCents,
        taxCents: acc.taxCents + row.taxCents,
        serviceChargeCents: acc.serviceChargeCents + row.serviceChargeCents,
        tipsCents: acc.tipsCents + row.tipsCents,
        totalCents: acc.totalCents + row.totalCents,
      }),
      {
        sessions: 0,
        covers: 0,
        turnSeconds: 0,
        checks: 0,
        subtotalCents: 0,
        discountCents: 0,
        netSalesCents: 0,
        gstCents: 0,
        qstCents: 0,
        taxCents: 0,
        serviceChargeCents: 0,
        tipsCents: 0,
        totalCents: 0,
      },
    );
    return totals;
  }

  private async loadPaymentsByProvider(ctx: ReportContext): Promise<ProviderRow[]> {
    const result = await ctx.client.query<{
      provider: string;
      payments: number;
      amount_cents: number;
      tip_cents: number;
    }>(
      `select p.provider,
              count(*)::int as payments,
              coalesce(sum(p.amount_cents), 0)::float8 as amount_cents,
              coalesce(sum(p.tip_cents), 0)::float8 as tip_cents
       from payment p
       join "check" c on c.id = p.check_id
       join "order" o on o.id = c.order_id
       join table_session s on s.id = o.table_session_id
       where s.venue_id = $1 and s.status = 'closed' and s.closed_at is not null
         and c.status = 'closed' and p.status = 'approved'
         and s.opened_at >= $2 and s.opened_at < $3
         ${serviceTimeSql("s.opened_at", "$4", ctx.service)}
       group by p.provider
       order by sum(p.tip_cents) desc, p.provider`,
      [ctx.venue.id, ctx.rangeStart, ctx.rangeEnd, ctx.timezone],
    );
    return result.rows.map((row) => ({
      provider: row.provider,
      payments: num(row.payments),
      amountCents: cents(row.amount_cents),
      tipCents: cents(row.tip_cents),
    }));
  }

  private providerLabel(provider: string): LocalizedText {
    const key = provider.toLowerCase();
    if (key === "cash") {
      return l("Comptant", "Cash");
    }
    if (key === "card" || key === "moneris" || key === "credit" || key === "debit") {
      return l("Carte", "Card");
    }
    return l(provider, provider);
  }

  private openHoursTotal(ctx: ReportContext): number {
    return ctx.dates.reduce((sum, date) => {
      const window = reportWindow(date, ctx.timezone, ctx.service);
      return sum + (window?.hoursOpen ?? 0);
    }, 0);
  }

  // -------------------------------------------------------------------------
  // Sales
  // -------------------------------------------------------------------------

  private async buildSales(ctx: ReportContext): Promise<BodyResult> {
    const daily = await this.loadDailySales(ctx);
    const totals = this.summarizeDailySales(daily);
    const providers = await this.loadPaymentsByProvider(ctx);
    const checkAverage = computeCheckAverageCents(totals.netSalesCents, totals.covers);
    const kpis = [
      kpi(
        "covers",
        totals.covers,
        l(
          `${integer(totals.sessions)} tables fermées`,
          `${integer(totals.sessions)} closed tables`,
        ),
      ),
      kpi("checkAverage", checkAverage),
      kpi("netSales", totals.netSalesCents),
      kpi("tax", totals.taxCents),
      kpi("tips", totals.tipsCents),
      kpi("discounts", totals.discountCents),
    ];
    const dailyTable = this.buildSalesDailyTable(daily, totals);
    const best = daily.reduce<DailySalesRow | null>(
      (top, row) => (top === null || row.netSalesCents > top.netSalesCents ? row : top),
      null,
    );
    const ariaSummary = l(
      `Ventes nettes quotidiennes du ${ctx.from} au ${ctx.to} : ${localMoney("fr", totals.netSalesCents)} au total${best && best.netSalesCents > 0 ? `, meilleur jour le ${best.date} avec ${localMoney("fr", best.netSalesCents)}` : ""}.`,
      `Daily net sales from ${ctx.from} to ${ctx.to}: ${localMoney("en", totals.netSalesCents)} total${best && best.netSalesCents > 0 ? `, best day ${best.date} with ${localMoney("en", best.netSalesCents)}` : ""}.`,
    );
    const chart: ReportChartDto = {
      id: "sales-daily",
      kind: "bar",
      title: l("Ventes nettes par jour", "Net sales by day"),
      subtitle: l(
        "Journées de service de 04:00 à 04:00, ventes nettes hors taxes et pourboires.",
        "Service days from 04:00 to 04:00, net sales excluding tax and tips.",
      ),
      ariaSummary,
      unit: "money",
      points: daily.map((row) =>
        chartPoint(row.date, dateCellLabel(row.date), row.netSalesCents, {
          format: "date",
          meta: l(
            `${integer(row.covers)} couverts · ${integer(row.sessions)} tables`,
            `${integer(row.covers)} covers · ${integer(row.sessions)} tables`,
          ),
        }),
      ),
      table: dailyTable,
    };
    const providerTotals = providers.reduce(
      (acc, row) => ({
        payments: acc.payments + row.payments,
        amountCents: acc.amountCents + row.amountCents,
        tipCents: acc.tipCents + row.tipCents,
      }),
      { payments: 0, amountCents: 0, tipCents: 0 },
    );
    const providerTable: ReportTableDto = {
      id: "sales-payments",
      title: l("Encaissements par mode de paiement", "Collections by payment method"),
      columns: [
        column("provider", "Mode", "Method", "text"),
        column("payments", "Paiements", "Payments", "count"),
        column("amount", "Montant encaissé", "Amount collected", "money"),
        column("tips", "Pourboires", "Tips", "money"),
      ],
      rows: providers.map((row) => ({
        provider: this.providerLabel(row.provider),
        payments: row.payments,
        amount: row.amountCents,
        tips: row.tipCents,
      })),
      totals: {
        provider: l("Total", "Total"),
        payments: providerTotals.payments,
        amount: providerTotals.amountCents,
        tips: providerTotals.tipCents,
      },
    };
    const csv = formatCsv(
      [
        "date",
        "sessions",
        "covers",
        "checks",
        "check_average",
        "subtotal",
        "discounts",
        "net_sales",
        "gst",
        "qst",
        "tax",
        "tips",
        "service_charge",
        "total",
      ],
      [
        ...daily.map((row) => ({
          date: row.date,
          sessions: row.sessions,
          covers: row.covers,
          checks: row.checks,
          check_average: money(row.checkAverageCents),
          subtotal: money(row.subtotalCents),
          discounts: money(row.discountCents),
          net_sales: money(row.netSalesCents),
          gst: money(row.gstCents),
          qst: money(row.qstCents),
          tax: money(row.taxCents),
          tips: money(row.tipsCents),
          service_charge: money(row.serviceChargeCents),
          total: money(row.totalCents),
        })),
        {
          date: "TOTAL",
          sessions: totals.sessions,
          covers: totals.covers,
          checks: totals.checks,
          check_average: money(checkAverage),
          subtotal: money(totals.subtotalCents),
          discounts: money(totals.discountCents),
          net_sales: money(totals.netSalesCents),
          gst: money(totals.gstCents),
          qst: money(totals.qstCents),
          tax: money(totals.taxCents),
          tips: money(totals.tipsCents),
          service_charge: money(totals.serviceChargeCents),
          total: money(totals.totalCents),
        },
      ],
    );
    return {
      body: {
        kpis,
        charts: [chart],
        sections: [
          {
            id: "sales-payments",
            title: l("Encaissements par mode de paiement", "Collections by payment method"),
            description: l(
              "Paiements approuvés des additions fermées de la période.",
              "Approved payments on closed checks in the period.",
            ),
            table: providerTable,
          },
        ],
        recommendations: [],
        matrix: null,
        empty: totals.checks === 0 && totals.sessions === 0,
      },
      csv,
    };
  }

  private buildSalesDailyTable(
    daily: ReadonlyArray<DailySalesRow>,
    totals: DailySalesTotals,
  ): ReportTableDto {
    return {
      id: "sales-daily-table",
      title: l("Détail quotidien des ventes", "Daily sales detail"),
      columns: [
        column("date", "Date", "Date", "date"),
        column("sessions", "Tables", "Tables", "count"),
        column("covers", "Couverts", "Covers", "count"),
        column("checks", "Additions", "Checks", "count"),
        column("check_average", "Addition moyenne", "Check average", "money"),
        column("subtotal", "Sous-total", "Subtotal", "money"),
        column("discounts", "Rabais", "Discounts", "money"),
        column("net_sales", "Ventes nettes", "Net sales", "money"),
        column("gst", "TPS", "GST", "money"),
        column("qst", "TVQ", "QST", "money"),
        column("tax", "Taxes", "Tax", "money"),
        column("tips", "Pourboires", "Tips", "money"),
        column("service_charge", "Frais de service", "Service charge", "money"),
        column("total", "Total", "Total", "money"),
      ],
      rows: daily.map((row) => ({
        date: row.date,
        sessions: row.sessions,
        covers: row.covers,
        checks: row.checks,
        check_average: row.checkAverageCents,
        subtotal: row.subtotalCents,
        discounts: row.discountCents,
        net_sales: row.netSalesCents,
        gst: row.gstCents,
        qst: row.qstCents,
        tax: row.taxCents,
        tips: row.tipsCents,
        service_charge: row.serviceChargeCents,
        total: row.totalCents,
      })),
      totals: {
        date: l("Total", "Total"),
        sessions: totals.sessions,
        covers: totals.covers,
        checks: totals.checks,
        check_average: computeCheckAverageCents(totals.netSalesCents, totals.covers),
        subtotal: totals.subtotalCents,
        discounts: totals.discountCents,
        net_sales: totals.netSalesCents,
        gst: totals.gstCents,
        qst: totals.qstCents,
        tax: totals.taxCents,
        tips: totals.tipsCents,
        service_charge: totals.serviceChargeCents,
        total: totals.totalCents,
      },
    };
  }

  // -------------------------------------------------------------------------
  // RevPASH
  // -------------------------------------------------------------------------

  private async buildRevPash(ctx: ReportContext): Promise<BodyResult> {
    const dailySales = await this.loadDailySales(ctx);
    const floors = await this.loadFloors(ctx.client, ctx.venue.id);
    const rows: RevPashRow[] = dailySales.map((row) => {
      const window = reportWindow(row.date, ctx.timezone, ctx.service);
      const hoursOpen = window?.hoursOpen ?? 0;
      const availableSeats = availableSeatsFromFloors(floors, row.date);
      const seatHours = availableSeats * hoursOpen;
      return {
        date: row.date,
        netSalesCents: row.netSalesCents,
        hoursOpen,
        availableSeats,
        seatHours,
        revPashCents: computeRevPashCents(row.netSalesCents, availableSeats, hoursOpen),
      };
    });
    const netSalesCents = rows.reduce((sum, row) => sum + row.netSalesCents, 0);
    const hoursOpen = round1(rows.reduce((sum, row) => sum + row.hoursOpen, 0));
    const seatHours = Math.round(rows.reduce((sum, row) => sum + row.seatHours, 0));
    const weightedSeats = hoursOpen > 0 ? round1(seatHours / hoursOpen) : 0;
    const revPash = computeRevPashFromSeatHoursCents(netSalesCents, seatHours);
    const kpis = [
      kpi("revPash", revPash),
      kpi("netSales", netSalesCents),
      kpi("seatHours", seatHours),
      kpi("hoursOpen", hoursOpen),
      kpi("availableSeats", weightedSeats),
    ];
    const table = this.buildRevPashTable(rows, {
      netSalesCents,
      hoursOpen,
      availableSeats: weightedSeats,
      seatHours,
      revPashCents: revPash,
    });
    const best = rows.reduce<RevPashRow | null>(
      (top, row) =>
        row.revPashCents !== null && (top === null || (top.revPashCents ?? -1) < row.revPashCents)
          ? row
          : top,
      null,
    );
    const chart: ReportChartDto = {
      id: "revpash-daily",
      kind: "bar",
      title: l("RevPASH par jour", "RevPASH by day"),
      subtitle: l(
        "Ventes nettes ÷ (places disponibles × heures d’ouverture).",
        "Net sales ÷ (available seats × hours open).",
      ),
      ariaSummary: l(
        `RevPASH quotidien du ${ctx.from} au ${ctx.to} : moyenne pondérée ${revPash === null ? "sans données" : `${localMoney("fr", revPash)} par place-heure`}${best ? `, meilleur jour le ${best.date} avec ${localMoney("fr", best.revPashCents ?? 0)}` : ""}.`,
        `Daily RevPASH from ${ctx.from} to ${ctx.to}: weighted average ${revPash === null ? "no data" : `${localMoney("en", revPash)} per seat-hour`}${best ? `, best day ${best.date} with ${localMoney("en", best.revPashCents ?? 0)}` : ""}.`,
      ),
      unit: "money_per_hour",
      points: rows.map((row) =>
        chartPoint(row.date, dateCellLabel(row.date), row.revPashCents ?? 0, {
          format: "date",
          meta: l(
            `${fixed1(row.hoursOpen)} h × ${integer(row.availableSeats)} places · ${localMoney("fr", row.netSalesCents)}`,
            `${fixed1(row.hoursOpen)} h × ${integer(row.availableSeats)} seats · ${localMoney("en", row.netSalesCents)}`,
          ),
        }),
      ),
      table,
    };
    const csv = formatCsv(
      ["date", "hours_open", "available_seats", "seat_hours", "net_sales", "revpash"],
      [
        ...rows.map((row) => ({
          date: row.date,
          hours_open: fixed1(row.hoursOpen),
          available_seats: integer(row.availableSeats),
          seat_hours: fixed2(row.seatHours),
          net_sales: money(row.netSalesCents),
          revpash: money(row.revPashCents),
        })),
        {
          date: "TOTAL",
          hours_open: fixed1(hoursOpen),
          available_seats: fixed1(weightedSeats),
          seat_hours: fixed2(seatHours),
          net_sales: money(netSalesCents),
          revpash: money(revPash),
        },
      ],
    );
    return {
      body: {
        kpis,
        charts: [chart],
        sections: [
          {
            id: "revpash-daily",
            title: l("Détail quotidien du RevPASH", "Daily RevPASH detail"),
            description: l(
              "Les terrasses fermées et les étages non publiés sont exclus des places disponibles.",
              "Closed patios and unpublished floors are excluded from available seats.",
            ),
            table,
          },
        ],
        recommendations: [],
        matrix: null,
        empty: netSalesCents === 0 && rows.every((row) => row.hoursOpen === 0),
      },
      csv,
    };
  }

  private buildRevPashTable(
    rows: ReadonlyArray<RevPashRow>,
    totals: {
      netSalesCents: number;
      hoursOpen: number;
      availableSeats: number;
      seatHours: number;
      revPashCents: number | null;
    },
  ): ReportTableDto {
    return {
      id: "revpash-daily-table",
      title: l("Détail quotidien du RevPASH", "Daily RevPASH detail"),
      columns: [
        column("date", "Date", "Date", "date"),
        column("hours_open", "Heures d’ouverture", "Hours open", "decimal"),
        column("available_seats", "Places disponibles", "Available seats", "decimal"),
        column("seat_hours", "Places-heures", "Seat-hours", "decimal"),
        column("net_sales", "Ventes nettes", "Net sales", "money"),
        column("revpash", "RevPASH", "RevPASH", "money_per_hour"),
      ],
      rows: rows.map((row) => ({
        date: row.date,
        hours_open: row.hoursOpen,
        available_seats: row.availableSeats,
        seat_hours: row.seatHours,
        net_sales: row.netSalesCents,
        revpash: row.revPashCents,
      })),
      totals: {
        date: l("Total", "Total"),
        hours_open: totals.hoursOpen,
        available_seats: totals.availableSeats,
        seat_hours: totals.seatHours,
        net_sales: totals.netSalesCents,
        revpash: totals.revPashCents,
      },
    };
  }

  // -------------------------------------------------------------------------
  // Turns
  // -------------------------------------------------------------------------

  private async buildTurns(ctx: ReportContext): Promise<BodyResult> {
    const result = await ctx.client.query<{
      party_size: number;
      minutes: number;
    }>(
      `select s.covers as party_size,
              ((extract(epoch from (s.closed_at - s.opened_at))) / 60)::float8 as minutes
       from table_session s
       where s.venue_id = $1 and s.status = 'closed' and s.closed_at is not null
         and s.opened_at >= $2 and s.opened_at < $3
         ${serviceTimeSql("s.opened_at", "$4", ctx.service)}`,
      [ctx.venue.id, ctx.rangeStart, ctx.rangeEnd, ctx.timezone],
    );
    const rows = result.rows.map((row) => ({
      partySize: num(row.party_size),
      minutes: num(row.minutes),
    }));
    const sessions = rows.length;
    const totalMinutes = rows.reduce((sum, row) => sum + row.minutes, 0);
    const totalCovers = rows.reduce((sum, row) => sum + row.partySize, 0);
    const avgTurn = computeAverageTurnMinutes(totalMinutes * 60, sessions);
    const partyMap = new Map<number, { sessions: number; covers: number; minutes: number }>();
    for (const row of rows) {
      const entry = partyMap.get(row.partySize) ?? { sessions: 0, covers: 0, minutes: 0 };
      entry.sessions += 1;
      entry.covers += row.partySize;
      entry.minutes += row.minutes;
      partyMap.set(row.partySize, entry);
    }
    const partyRows = [...partyMap.entries()]
      .sort(([a], [b]) => a - b)
      .map(([partySize, entry]) => ({
        partySize,
        sessions: entry.sessions,
        covers: entry.covers,
        avgTurnMinutes: round1(entry.minutes / entry.sessions),
        share: sessions > 0 ? round4(entry.sessions / sessions) : 0,
      }));
    const table: ReportTableDto = {
      id: "turns-party-size-table",
      title: l("Temps de table par taille de parti", "Turn time by party size"),
      columns: [
        column("party_size", "Taille du parti", "Party size", "count"),
        column("sessions", "Tables", "Tables", "count"),
        column("covers", "Couverts", "Covers", "count"),
        column("avg_turn_minutes", "Temps moyen", "Average time", "minutes"),
        column("share", "Part des tables", "Share of tables", "percent"),
      ],
      rows: partyRows.map((row) => ({
        party_size: row.partySize,
        sessions: row.sessions,
        covers: row.covers,
        avg_turn_minutes: row.avgTurnMinutes,
        share: row.share,
      })),
      totals: {
        party_size: null,
        sessions,
        covers: totalCovers,
        avg_turn_minutes: avgTurn,
        share: sessions > 0 ? 1 : 0,
      },
    };
    const buckets = buildTurnDistribution(rows.map((row) => row.minutes));
    const bucketLabels: Record<string, LocalizedText> = {
      lt90: l("Moins de 90 min", "Under 90 min"),
      "90_119": l("90-119 min", "90-119 min"),
      "120_149": l("120-149 min", "120-149 min"),
      "150_plus": l("150 min et plus", "150 min and over"),
    };
    const bucketTable: ReportTableDto = {
      id: "turns-distribution-table",
      title: l("Répartition des temps de table", "Turn-time distribution"),
      columns: [
        column("bucket", "Durée", "Duration", "text"),
        column("sessions", "Tables", "Tables", "count"),
        column("share", "Part", "Share", "percent"),
      ],
      rows: buckets.map((row) => ({
        bucket: bucketLabels[row.bucket] ?? l(row.bucket, row.bucket),
        sessions: row.sessions,
        share: row.share,
      })),
      totals: {
        bucket: l("Total", "Total"),
        sessions: buckets.reduce((sum, row) => sum + row.sessions, 0),
        share: 1,
      },
    };
    const chart: ReportChartDto = {
      id: "turns-by-party-size",
      kind: "hbar",
      title: l("Temps de table par taille de parti", "Turn time by party size"),
      subtitle: l(
        "Moyenne de fermeture − ouverture pour les tables fermées, par nombre de couverts.",
        "Average close − open for closed tables, by number of covers.",
      ),
      ariaSummary: l(
        `Temps de table moyen : ${fixed1(avgTurn)} min sur ${sessions} tables fermées. Répartition par taille de parti : ${partyRows.map((row) => `${row.partySize} personnes ${fixed1(row.avgTurnMinutes)} min (${row.sessions} tables)`).join("; ")}.`,
        `Average turn time: ${fixed1(avgTurn)} min across ${sessions} closed tables. Party-size breakdown: ${partyRows.map((row) => `${row.partySize} guests ${fixed1(row.avgTurnMinutes)} min (${row.sessions} tables)`).join("; ")}.`,
      ),
      unit: "minutes",
      points: partyRows.map((row) =>
        chartPoint(
          String(row.partySize),
          l(`${row.partySize} pers.`, `${row.partySize} guests`),
          row.avgTurnMinutes,
          {
            meta: l(
              `${integer(row.sessions)} tables · ${integer(row.covers)} couverts`,
              `${integer(row.sessions)} tables · ${integer(row.covers)} covers`,
            ),
          },
        ),
      ),
      table,
    };
    const kpis = [kpi("avgTurn", avgTurn), kpi("sessions", sessions), kpi("covers", totalCovers)];
    const csv = formatCsv(
      ["party_size", "sessions", "covers", "avg_turn_minutes", "share_percent"],
      [
        ...partyRows.map((row) => ({
          party_size: row.partySize,
          sessions: row.sessions,
          covers: row.covers,
          avg_turn_minutes: fixed1(row.avgTurnMinutes),
          share_percent: percent(row.share),
        })),
        {
          party_size: "TOTAL",
          sessions,
          covers: totalCovers,
          avg_turn_minutes: fixed1(avgTurn),
          share_percent: sessions > 0 ? "100.0" : "0.0",
        },
      ],
    );
    return {
      body: {
        kpis,
        charts: [chart],
        sections: [
          {
            id: "turns-distribution",
            title: l("Répartition par durée", "Distribution by duration"),
            description: null,
            table: bucketTable,
          },
        ],
        recommendations: [],
        matrix: null,
        empty: sessions === 0,
      },
      csv,
    };
  }

  // -------------------------------------------------------------------------
  // Sales mix
  // -------------------------------------------------------------------------

  private async buildSalesMix(ctx: ReportContext): Promise<BodyResult> {
    const result = await ctx.client.query<{
      categoryId: string;
      nameFr: string;
      nameEn: string;
      itemsSold: number;
      grossRevenueCents: number;
    }>(
      `select mi.category_id as "categoryId",
              cat.name as "nameFr",
              coalesce(nullif(cat.name_en, ''), cat.name) as "nameEn",
              coalesce(sum(oi.qty), 0)::int as "itemsSold",
              coalesce(sum((oi.qty::float8) * (oi.price_cents + coalesce(mods.delta_cents, 0))), 0)::float8 as "grossRevenueCents"
       from table_session s
       join "order" o on o.table_session_id = s.id
       join order_item oi on oi.order_id = o.id
       join menu_item mi on mi.id = oi.menu_item_id
       join category cat on cat.id = mi.category_id
       left join (
         select order_item_id, sum(price_delta_cents)::int as delta_cents
         from order_item_modifier
         group by order_item_id
       ) mods on mods.order_item_id = oi.id
       where s.venue_id = $1 and s.status = 'closed' and s.closed_at is not null
         and s.opened_at >= $2 and s.opened_at < $3
         ${serviceTimeSql("s.opened_at", "$4", ctx.service)}
         and oi.status <> 'voided'
       group by mi.category_id, cat.name, cat.name_en`,
      [ctx.venue.id, ctx.rangeStart, ctx.rangeEnd, ctx.timezone],
    );
    const mix = buildSalesMix(
      result.rows.map((row) => ({
        categoryId: row.categoryId,
        nameFr: row.nameFr,
        nameEn: row.nameEn,
        itemsSold: num(row.itemsSold),
        grossRevenueCents: cents(row.grossRevenueCents),
      })),
      { limit: 5 },
    );
    const top = mix.series[0];
    const table: ReportTableDto = {
      id: "sales-mix-table",
      title: l("Mix des ventes par catégorie", "Sales mix by category"),
      columns: [
        column("category", "Catégorie", "Category", "text"),
        column("items_sold", "Articles vendus", "Items sold", "count"),
        column("gross_revenue", "Ventes brutes", "Gross sales", "money"),
        column("share", "Part", "Share", "percent"),
      ],
      rows: mix.series.map((series) => ({
        category: series.isOther
          ? l(
              `Autres (${series.categoryCount} catégories)`,
              `Other (${series.categoryCount} categories)`,
            )
          : l(series.nameFr, series.nameEn),
        items_sold: series.itemsSold,
        gross_revenue: series.grossRevenueCents,
        share: series.share,
      })),
      totals: {
        category: l("Total", "Total"),
        items_sold: mix.totalItemsSold,
        gross_revenue: mix.totalGrossCents,
        share: mix.totalGrossCents > 0 ? 1 : 0,
      },
    };
    const chart: ReportChartDto = {
      id: "sales-mix",
      kind: "hbar",
      title: l("Mix des ventes", "Sales mix"),
      subtitle: l(
        "Part des ventes brutes d’articles par catégorie, avant rabais et comps.",
        "Share of gross item sales by category, before discounts and comps.",
      ),
      ariaSummary: l(
        `Mix des ventes : ${integer(mix.totalItemsSold)} articles pour ${localMoney("fr", mix.totalGrossCents)} de ventes brutes${top ? `; ${top.nameFr} mène avec ${percent(top.share)} %` : ""}.`,
        `Sales mix: ${integer(mix.totalItemsSold)} items for ${localMoney("en", mix.totalGrossCents)} in gross sales${top ? `; ${top.nameEn} leads with ${percent(top.share)}%` : ""}.`,
      ),
      unit: "money",
      points: mix.series.map((series, index) =>
        chartPoint(
          series.categoryId ?? `other-${index}`,
          series.isOther ? l("Autres", "Other") : l(series.nameFr, series.nameEn),
          series.grossRevenueCents,
          {
            meta: l(
              `${integer(series.itemsSold)} articles · ${percent(series.share)} %`,
              `${integer(series.itemsSold)} items · ${percent(series.share)}%`,
            ),
          },
        ),
      ),
      table,
    };
    const kpis = [
      kpi("grossSales", mix.totalGrossCents),
      kpi("itemsSold", mix.totalItemsSold),
      kpi("topShare", top ? top.share : null),
    ];
    const csv = formatCsv(
      ["category_id", "category_fr", "category_en", "items_sold", "gross_revenue", "share_percent"],
      [
        ...mix.series.map((series) => ({
          category_id: series.categoryId ?? "",
          category_fr: series.isOther ? "Autres" : series.nameFr,
          category_en: series.isOther ? "Other" : series.nameEn,
          items_sold: series.itemsSold,
          gross_revenue: money(series.grossRevenueCents),
          share_percent: percent(series.share),
        })),
        {
          category_id: "",
          category_fr: "TOTAL",
          category_en: "TOTAL",
          items_sold: mix.totalItemsSold,
          gross_revenue: money(mix.totalGrossCents),
          share_percent: mix.totalGrossCents > 0 ? "100.0" : "0.0",
        },
      ],
    );
    return {
      body: {
        kpis,
        charts: [chart],
        sections: [],
        recommendations: [],
        matrix: null,
        empty: mix.totalItemsSold === 0,
      },
      csv,
    };
  }

  // -------------------------------------------------------------------------
  // Menu engineering
  // -------------------------------------------------------------------------

  private async buildMenuEngineering(ctx: ReportContext): Promise<BodyResult> {
    const result = await ctx.client.query<{
      id: string;
      category_id: string;
      category_fr: string;
      category_en: string;
      name_fr: string;
      name_en: string;
      price_cents: number;
      cost_cents: number;
      qty: number;
      revenue_cents: number;
    }>(
      `select mi.id,
              cat.id as category_id,
              cat.name as category_fr,
              coalesce(nullif(cat.name_en, ''), cat.name) as category_en,
              mi.name_fr,
              mi.name_en,
              mi.price_cents,
              mi.cost_cents,
              coalesce(sum(oi.qty), 0)::int as qty,
              coalesce(sum((oi.qty::float8) * (oi.price_cents + coalesce(mods.delta_cents, 0))), 0)::float8 as revenue_cents
       from menu_item mi
       join category cat on cat.id = mi.category_id
       join order_item oi on oi.menu_item_id = mi.id
       join "order" o on o.id = oi.order_id
       join table_session s on s.id = o.table_session_id
       left join (
         select order_item_id, sum(price_delta_cents)::int as delta_cents
         from order_item_modifier
         group by order_item_id
       ) mods on mods.order_item_id = oi.id
       where mi.venue_id = $1 and s.venue_id = $1
         and s.status = 'closed' and s.closed_at is not null
         and s.opened_at >= $2 and s.opened_at < $3
         ${serviceTimeSql("s.opened_at", "$4", ctx.service)}
         and oi.status <> 'voided'
       group by mi.id, cat.id, cat.name, cat.name_en, mi.name_fr, mi.name_en,
                mi.price_cents, mi.cost_cents
       having sum(oi.qty) > 0`,
      [ctx.venue.id, ctx.rangeStart, ctx.rangeEnd, ctx.timezone],
    );
    const resultDoc = buildMenuEngineering(
      result.rows.map((row) => ({
        id: row.id,
        categoryId: row.category_id,
        categoryNameFr: row.category_fr,
        categoryNameEn: row.category_en,
        nameFr: row.name_fr,
        nameEn: row.name_en,
        priceCents: num(row.price_cents),
        costCents: num(row.cost_cents),
        qtySold: num(row.qty),
        revenueCents: cents(row.revenue_cents),
      })),
      { smallSample: ctx.smallSample },
    );
    const categories: MenuEngineeringCategoryDto[] = resultDoc.categories.map((category) => {
      const counts = { star: 0, plowhorse: 0, puzzle: 0, dog: 0 };
      for (const item of category.items) {
        counts[item.classification] += 1;
      }
      const thresholdPct = percent(category.popularityThresholdShare);
      return {
        categoryId: category.categoryId,
        nameFr: category.nameFr,
        nameEn: category.nameEn,
        itemCount: category.itemCount,
        totalQty: category.totalQty,
        totalRevenueCents: category.totalRevenueCents,
        totalMarginCents: category.totalMarginCents,
        averageQty: category.averageQty,
        popularityThresholdQty: category.popularityThresholdQty,
        popularityThresholdShare: category.popularityThresholdShare,
        avgCmCents: category.avgCmCents,
        ariaSummary: l(
          `${category.nameFr} : ${counts.star} étoiles, ${counts.plowhorse} chevaux de labour, ${counts.puzzle} énigmes et ${counts.dog} chiens. Seuil de popularité ${thresholdPct} %; marge unitaire moyenne ${localMoney("fr", Math.round(category.avgCmCents))}.`,
          `${category.nameEn}: ${counts.star} stars, ${counts.plowhorse} plowhorses, ${counts.puzzle} puzzles, and ${counts.dog} dogs. Popularity threshold ${thresholdPct}%; average unit margin ${localMoney("en", Math.round(category.avgCmCents))}.`,
        ),
        items: category.items.map(
          (item): MenuEngineeringItemDto => ({
            id: item.id,
            categoryId: item.categoryId,
            nameFr: item.nameFr,
            nameEn: item.nameEn,
            priceCents: item.priceCents,
            costCents: item.costCents,
            cmCents: item.cmCents,
            cmPercent: item.cmPercent,
            marginCents: item.marginCents,
            qtySold: item.qtySold,
            revenueCents: item.revenueCents,
            popularityShare: item.popularityShare,
            popularityThresholdShare: item.popularityThresholdShare,
            classification: item.classification,
            recommendation: item.recommendation,
          }),
        ),
      };
    });
    const recommendations: MenuEngineeringRecommendationDto[] = resultDoc.recommendations.map(
      (entry) => ({ ...entry }),
    );
    const allItems = categories.flatMap((category) => category.items);
    const starCount = allItems.filter((item) => item.classification === "star").length;
    const dogCount = allItems.filter((item) => item.classification === "dog").length;
    const classLabel = (classification: string): LocalizedText =>
      classification === "star"
        ? l("Étoile", "Star")
        : classification === "plowhorse"
          ? l("Cheval de labour", "Plowhorse")
          : classification === "puzzle"
            ? l("Énigme", "Puzzle")
            : l("Chien", "Dog");
    const matrixTableColumns: ReportColumnDto[] = [
      column("category", "Catégorie", "Category", "text"),
      column("item", "Article", "Item", "text"),
      column("class", "Classe", "Class", "text"),
      column("cm", "Marge unitaire", "Unit margin", "money"),
      column("cm_percent", "Marge unitaire (%)", "Unit margin (%)", "decimal"),
      column("popularity", "Popularité", "Popularity", "percent"),
      column("popularity_threshold", "Seuil de popularité", "Popularity threshold", "percent"),
      column("qty", "Quantité", "Quantity", "count"),
      column("revenue", "Ventes", "Revenue", "money"),
      column("margin", "Marge totale", "Total margin", "money"),
    ];
    const matrixTable: ReportTableDto = {
      id: "menu-engineering-matrix",
      title: l("Matrice d’ingénierie de menu", "Menu engineering matrix"),
      columns: matrixTableColumns,
      rows: categories.flatMap((category) =>
        category.items.map((item) => ({
          category: l(category.nameFr, category.nameEn),
          item: l(item.nameFr, item.nameEn),
          class: classLabel(item.classification),
          cm: item.cmCents,
          cm_percent: item.cmPercent,
          popularity: item.popularityShare,
          popularity_threshold: item.popularityThresholdShare,
          qty: item.qtySold,
          revenue: item.revenueCents,
          margin: item.marginCents,
        })),
      ),
      totals: {
        category: l("Total", "Total"),
        item: null,
        class: null,
        cm: null,
        cm_percent: null,
        popularity: 1,
        popularity_threshold: null,
        qty: resultDoc.totals.qtySold,
        revenue: resultDoc.totals.revenueCents,
        margin: resultDoc.totals.marginCents,
      },
    };
    const thresholdsTable: ReportTableDto = {
      id: "menu-engineering-thresholds",
      title: l("Seuils par catégorie", "Thresholds by category"),
      columns: [
        column("category", "Catégorie", "Category", "text"),
        column("avg_cm", "Marge moyenne", "Average margin", "money"),
        column("popularity_threshold", "Seuil de popularité", "Popularity threshold", "percent"),
        column("threshold_qty", "Quantité seuil", "Threshold quantity", "decimal"),
        column("items", "Articles", "Items", "count"),
        column("qty", "Quantité", "Quantity", "count"),
        column("revenue", "Ventes", "Revenue", "money"),
        column("margin", "Marge totale", "Total margin", "money"),
      ],
      rows: categories.map((category) => ({
        category: l(category.nameFr, category.nameEn),
        avg_cm: Math.round(category.avgCmCents),
        popularity_threshold: category.popularityThresholdShare,
        threshold_qty: category.popularityThresholdQty,
        items: category.itemCount,
        qty: category.totalQty,
        revenue: category.totalRevenueCents,
        margin: category.totalMarginCents,
      })),
      totals: {
        category: l("Total", "Total"),
        avg_cm: null,
        popularity_threshold: null,
        threshold_qty: null,
        items: resultDoc.totals.itemCount,
        qty: resultDoc.totals.qtySold,
        revenue: resultDoc.totals.revenueCents,
        margin: resultDoc.totals.marginCents,
      },
    };
    const chart: ReportChartDto = {
      id: "menu-engineering-quadrant",
      kind: "quadrant",
      title: l("Matrice d’ingénierie de menu", "Menu engineering matrix"),
      subtitle: l(
        "Popularité (part des quantités de la catégorie) × marge unitaire, seuils par catégorie (70 % de la moyenne).",
        "Popularity (share of category quantity) × unit margin, per-category thresholds (70% of average).",
      ),
      ariaSummary: l(
        `Matrice d’ingénierie de menu : ${starCount} étoiles, ${allItems.filter((item) => item.classification === "plowhorse").length} chevaux de labour, ${allItems.filter((item) => item.classification === "puzzle").length} énigmes et ${dogCount} chiens sur ${allItems.length} articles.`,
        `Menu engineering matrix: ${starCount} stars, ${allItems.filter((item) => item.classification === "plowhorse").length} plowhorses, ${allItems.filter((item) => item.classification === "puzzle").length} puzzles, and ${dogCount} dogs across ${allItems.length} items.`,
      ),
      unit: "decimal",
      points: [],
      table: matrixTable,
    };
    const kpis = [
      kpi("itemCount", resultDoc.totals.itemCount),
      kpi("itemsSold", resultDoc.totals.qtySold),
      kpi("grossSales", resultDoc.totals.revenueCents),
      kpi("totalMargin", resultDoc.totals.marginCents),
      kpi("starCount", starCount),
      kpi("dogCount", dogCount),
    ];
    const csv = formatCsv(
      [
        "category_fr",
        "category_en",
        "item_id",
        "item_fr",
        "item_en",
        "class",
        "cm",
        "cm_percent",
        "popularity",
        "popularity_threshold",
        "qty",
        "revenue",
        "margin",
      ],
      [
        ...categories.flatMap((category) =>
          category.items.map((item) => ({
            category_fr: category.nameFr,
            category_en: category.nameEn,
            item_id: item.id,
            item_fr: item.nameFr,
            item_en: item.nameEn,
            class: item.classification,
            cm: money(item.cmCents),
            cm_percent: fixed1(item.cmPercent),
            popularity: percent(item.popularityShare),
            popularity_threshold: percent(item.popularityThresholdShare),
            qty: item.qtySold,
            revenue: money(item.revenueCents),
            margin: money(item.marginCents),
          })),
        ),
        {
          category_fr: "TOTAL",
          category_en: "TOTAL",
          item_id: "",
          item_fr: "",
          item_en: "",
          class: "",
          cm: "",
          cm_percent: "",
          popularity: "",
          popularity_threshold: "",
          qty: resultDoc.totals.qtySold,
          revenue: money(resultDoc.totals.revenueCents),
          margin: money(resultDoc.totals.marginCents),
        },
      ],
    );
    return {
      body: {
        kpis,
        charts: [chart],
        sections: [
          {
            id: "menu-engineering-thresholds",
            title: l("Seuils par catégorie", "Thresholds by category"),
            description: l(
              "Popularité : quantité ≥ 70 % de la moyenne de la catégorie. Marge élevée : marge unitaire ≥ moyenne de la catégorie.",
              "Popularity: quantity ≥ 70% of the category average. High margin: unit margin ≥ the category average.",
            ),
            table: thresholdsTable,
          },
        ],
        recommendations: ctx.smallSample ? [] : recommendations,
        matrix: { categories },
        empty: allItems.length === 0,
      },
      csv,
    };
  }

  // -------------------------------------------------------------------------
  // Voids and discounts
  // -------------------------------------------------------------------------

  private async loadVoidDiscountRows(ctx: ReportContext): Promise<EventGroupRow[]> {
    const voidRows = await ctx.client.query<{
      kind: string;
      reason: string;
      actor: string;
      approver: string;
      events: number;
      amount_cents: number;
    }>(
      `select 'void' as kind,
              v.reason,
              coalesce(actor.name, '') as actor,
              coalesce(approver.name, '') as approver,
              count(*)::int as events,
              coalesce(sum(oi.qty::float8 * (oi.price_cents + coalesce(mods.delta_cents, 0))), 0)::float8 as amount_cents
       from void_log v
       join order_item oi on oi.id = v.order_item_id
       join "order" o on o.id = oi.order_id
       join table_session s on s.id = o.table_session_id
       left join app_user actor on actor.id = v.actor_id
       left join app_user approver on approver.id = v.approved_by
       left join (
         select order_item_id, sum(price_delta_cents)::int as delta_cents
         from order_item_modifier
         group by order_item_id
       ) mods on mods.order_item_id = oi.id
       where v.venue_id = $1 and s.venue_id = $1
         and s.opened_at >= $2 and s.opened_at < $3
         ${serviceTimeSql("s.opened_at", "$4", ctx.service)}
       group by v.reason, actor.name, approver.name`,
      [ctx.venue.id, ctx.rangeStart, ctx.rangeEnd, ctx.timezone],
    );
    const discountRows = await ctx.client.query<{
      kind: string;
      reason: string;
      approver: string;
      events: number;
      amount_cents: number;
    }>(
      `select d.type as kind,
              d.reason,
              coalesce(approver.name, '') as approver,
              count(*)::int as events,
              coalesce(sum(d.amount_cents), 0)::float8 as amount_cents
       from discount d
       join "check" c on c.id = d.check_id
       join "order" o on o.id = c.order_id
       join table_session s on s.id = o.table_session_id
       left join app_user approver on approver.id = d.approved_by
       where d.venue_id = $1 and s.venue_id = $1
         and c.status = 'closed'
         and s.opened_at >= $2 and s.opened_at < $3
         ${serviceTimeSql("s.opened_at", "$4", ctx.service)}
       group by d.type, d.reason, approver.name`,
      [ctx.venue.id, ctx.rangeStart, ctx.rangeEnd, ctx.timezone],
    );
    const all: EventGroupRow[] = [
      ...voidRows.rows.map((row) => ({
        kind: "void",
        reason: row.reason,
        actor: row.actor ?? "",
        approver: row.approver ?? "",
        events: num(row.events),
        amountCents: cents(row.amount_cents),
      })),
      ...discountRows.rows.map((row) => ({
        kind: row.kind,
        reason: row.reason,
        actor: "",
        approver: row.approver ?? "",
        events: num(row.events),
        amountCents: cents(row.amount_cents),
      })),
    ];
    return all;
  }

  private async buildVoids(ctx: ReportContext, includeVoids: boolean): Promise<BodyResult> {
    const allRows = await this.loadVoidDiscountRows(ctx);
    const rows = includeVoids
      ? allRows
      : allRows.filter((row) => row.kind === "comp" || row.kind === "discount");
    const kindLabel = (kind: string): LocalizedText =>
      kind === "void"
        ? l("Annulation", "Void")
        : kind === "comp"
          ? l("Comp", "Comp")
          : l("Rabais", "Discount");
    const actorLabel = (actor: string): LocalizedText =>
      actor.length > 0 ? l(actor, actor) : l("Non attribué", "Unassigned");
    const approverLabel = (approver: string): LocalizedText =>
      approver.length > 0 ? l(approver, approver) : l("Non requis", "Not required");
    const totalEvents = rows.reduce((sum, row) => sum + row.events, 0);
    const totalAmountCents = rows.reduce((sum, row) => sum + row.amountCents, 0);
    const kindOrder = includeVoids ? ["void", "comp", "discount"] : ["comp", "discount"];
    const aggregate = (
      keyOf: (row: EventGroupRow) => string,
    ): Array<{ key: string; events: number; amountCents: number }> => {
      const map = new Map<string, { events: number; amountCents: number }>();
      for (const row of rows) {
        const key = keyOf(row);
        const entry = map.get(key) ?? { events: 0, amountCents: 0 };
        entry.events += row.events;
        entry.amountCents += row.amountCents;
        map.set(key, entry);
      }
      return [...map.entries()]
        .map(([key, entry]) => ({ key, ...entry }))
        .sort(
          (a, b) =>
            b.events - a.events || b.amountCents - a.amountCents || a.key.localeCompare(b.key),
        );
    };
    const byKind = kindOrder
      .map((kind) => {
        const entries = rows.filter((row) => row.kind === kind);
        return {
          key: kind,
          events: entries.reduce((sum, row) => sum + row.events, 0),
          amountCents: entries.reduce((sum, row) => sum + row.amountCents, 0),
        };
      })
      .filter((row) => row.events > 0);
    const byActor = aggregate((row) => row.actor);
    const byReason = aggregate((row) => row.reason);
    const byApprover = aggregate((row) => row.approver);
    const share = (events: number): number => (totalEvents > 0 ? round4(events / totalEvents) : 0);

    const dimensionTable = (
      id: string,
      titleFr: string,
      titleEn: string,
      dimensionKey: string,
      dimensionFr: string,
      dimensionEn: string,
      entries: Array<{ key: string; events: number; amountCents: number }>,
      label: (key: string) => LocalizedText,
    ): ReportTableDto => ({
      id,
      title: l(titleFr, titleEn),
      columns: [
        column(dimensionKey, dimensionFr, dimensionEn, "text"),
        column("events", "Événements", "Records", "count"),
        column("amount", "Montant", "Amount", "money"),
        column("share", "Part", "Share", "percent"),
      ],
      rows: entries.map((entry) => ({
        [dimensionKey]: label(entry.key),
        events: entry.events,
        amount: entry.amountCents,
        share: share(entry.events),
      })),
      totals: {
        [dimensionKey]: l("Total", "Total"),
        events: totalEvents,
        amount: totalAmountCents,
        share: totalEvents > 0 ? 1 : 0,
      },
    });
    const kindTable = dimensionTable(
      "events-by-kind",
      includeVoids ? "Événements par type" : "Comps et rabais par type",
      includeVoids ? "Records by type" : "Comps and discounts by type",
      "kind",
      "Type",
      "Type",
      byKind,
      kindLabel,
    );
    const actorTable = dimensionTable(
      "events-by-actor",
      "Événements par acteur",
      "Records by actor",
      "actor",
      "Acteur",
      "Actor",
      byActor,
      actorLabel,
    );
    const reasonTable = dimensionTable(
      "events-by-reason",
      "Événements par raison",
      "Records by reason",
      "reason",
      "Raison",
      "Reason",
      byReason,
      (key) => l(key, key),
    );
    const approverTable = dimensionTable(
      "events-by-approver",
      "Événements par approbateur",
      "Records by approver",
      "approver",
      "Approbateur",
      "Approver",
      byApprover,
      approverLabel,
    );
    const detailTable: ReportTableDto = {
      id: "events-detail",
      title: l("Détail par acteur, raison et approbateur", "Detail by actor, reason, and approver"),
      columns: [
        column("kind", "Type", "Type", "text"),
        column("actor", "Acteur", "Actor", "text"),
        column("reason", "Raison", "Reason", "text"),
        column("approver", "Approbateur", "Approver", "text"),
        column("events", "Événements", "Records", "count"),
        column("amount", "Montant", "Amount", "money"),
        column("share", "Part", "Share", "percent"),
      ],
      rows: [...rows]
        .sort(
          (a, b) =>
            kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind) ||
            b.events - a.events ||
            a.reason.localeCompare(b.reason, "fr-CA"),
        )
        .map((row) => ({
          kind: kindLabel(row.kind),
          actor: actorLabel(row.actor),
          reason: l(row.reason, row.reason),
          approver: approverLabel(row.approver),
          events: row.events,
          amount: row.amountCents,
          share: share(row.events),
        })),
      totals: {
        kind: l("Total", "Total"),
        actor: null,
        reason: null,
        approver: null,
        events: totalEvents,
        amount: totalAmountCents,
        share: totalEvents > 0 ? 1 : 0,
      },
    };
    const voidCount = byKind.find((row) => row.key === "void")?.events ?? 0;
    const compCount = byKind.find((row) => row.key === "comp")?.events ?? 0;
    const discountCount = byKind.find((row) => row.key === "discount")?.events ?? 0;
    const voidAmountCents = allRows
      .filter((row) => row.kind === "void")
      .reduce((sum, row) => sum + row.amountCents, 0);
    const discountAmountCents = rows
      .filter((row) => row.kind !== "void")
      .reduce((sum, row) => sum + row.amountCents, 0);
    const kpis = includeVoids
      ? [
          kpi("totalRecords", totalEvents),
          kpi("voidRecords", voidCount),
          kpi("compRecords", compCount),
          kpi("discountRecords", discountCount),
          kpi("voidAmount", voidAmountCents),
          kpi("discountAmount", discountAmountCents),
        ]
      : [
          kpi("totalRecords", totalEvents),
          kpi("compRecords", compCount),
          kpi("discountRecords", discountCount),
          kpi("discountAmount", discountAmountCents),
        ];
    const chart: ReportChartDto = {
      id: "events-by-kind-chart",
      kind: "hbar",
      title: l("Événements par type", "Records by type"),
      subtitle: l(
        "Nombre d’annulations, de comps et de rabais de la période.",
        "Count of voids, comps, and discounts in the period.",
      ),
      ariaSummary: l(
        `Événements de la période : ${totalEvents} au total (${byKind.map((row) => `${row.events} ${row.key === "void" ? "annulations" : row.key === "comp" ? "comps" : "rabais"}`).join(", ")}), montant total ${localMoney("fr", totalAmountCents)}.`,
        `Period records: ${totalEvents} total (${byKind.map((row) => `${row.events} ${row.key === "void" ? "voids" : row.key === "comp" ? "comps" : "discounts"}`).join(", ")}), total amount ${localMoney("en", totalAmountCents)}.`,
      ),
      unit: "count",
      points: byKind.map((row) =>
        chartPoint(row.key, kindLabel(row.key), row.events, {
          meta: l(
            `${percent(share(row.events))} % · ${localMoney("fr", row.amountCents)}`,
            `${percent(share(row.events))}% · ${localMoney("en", row.amountCents)}`,
          ),
        }),
      ),
      table: kindTable,
    };
    const sections: ReportSectionDto[] = includeVoids
      ? [
          { id: "voids-by-actor", title: actorTable.title, description: null, table: actorTable },
          {
            id: "voids-by-reason",
            title: reasonTable.title,
            description: null,
            table: reasonTable,
          },
          {
            id: "voids-by-approver",
            title: approverTable.title,
            description: null,
            table: approverTable,
          },
          { id: "voids-detail", title: detailTable.title, description: null, table: detailTable },
        ]
      : [
          {
            id: "discounts-by-reason",
            title: reasonTable.title,
            description: null,
            table: reasonTable,
          },
          {
            id: "discounts-by-approver",
            title: approverTable.title,
            description: null,
            table: approverTable,
          },
          {
            id: "discounts-detail",
            title: detailTable.title,
            description: null,
            table: detailTable,
          },
        ];
    const csv = includeVoids
      ? formatCsv(
          ["kind", "actor", "reason", "approver", "count", "amount", "share_percent"],
          [
            ...rows
              .slice()
              .sort(
                (a, b) =>
                  kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind) ||
                  b.events - a.events ||
                  a.reason.localeCompare(b.reason, "fr-CA"),
              )
              .map((row) => ({
                kind: row.kind,
                actor: row.actor,
                reason: row.reason,
                approver: row.approver,
                count: row.events,
                amount: money(row.amountCents),
                share_percent: percent(share(row.events)),
              })),
            {
              kind: "TOTAL",
              actor: "",
              reason: "",
              approver: "",
              count: totalEvents,
              amount: money(totalAmountCents),
              share_percent: totalEvents > 0 ? "100.0" : "0.0",
            },
          ],
        )
      : formatCsv(
          ["type", "reason", "approver", "count", "amount", "share_percent"],
          [
            ...rows
              .slice()
              .sort(
                (a, b) =>
                  kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind) ||
                  b.events - a.events ||
                  a.reason.localeCompare(b.reason, "fr-CA"),
              )
              .map((row) => ({
                type: row.kind,
                reason: row.reason,
                approver: row.approver,
                count: row.events,
                amount: money(row.amountCents),
                share_percent: percent(share(row.events)),
              })),
            {
              type: "TOTAL",
              reason: "",
              approver: "",
              count: totalEvents,
              amount: money(totalAmountCents),
              share_percent: totalEvents > 0 ? "100.0" : "0.0",
            },
          ],
        );
    return {
      body: {
        kpis,
        charts: [chart],
        sections,
        recommendations: [],
        matrix: null,
        empty: totalEvents === 0,
      },
      csv,
    };
  }

  // -------------------------------------------------------------------------
  // Server performance
  // -------------------------------------------------------------------------

  private async buildServerPerformance(ctx: ReportContext): Promise<BodyResult> {
    const { client, venue, rangeStart, rangeEnd, timezone, service } = ctx;
    const params = [venue.id, rangeStart, rangeEnd, timezone];
    const sessions = await client.query<{
      server_id: string | null;
      server_name: string;
      sessions: number;
      covers: number;
      turn_seconds: number;
    }>(
      `select s.server_id,
              coalesce(u.name, '') as server_name,
              count(*)::int as sessions,
              coalesce(sum(s.covers), 0)::int as covers,
              coalesce(sum(extract(epoch from (s.closed_at - s.opened_at))), 0)::float8 as turn_seconds
       from table_session s
       left join app_user u on u.id = s.server_id
       where s.venue_id = $1 and s.status = 'closed' and s.closed_at is not null
         and s.opened_at >= $2 and s.opened_at < $3
         ${serviceTimeSql("s.opened_at", "$4", service)}
       group by s.server_id, u.name`,
      params,
    );
    const sales = await client.query<{
      server_id: string | null;
      checks: number;
      net_cents: number;
      tip_cents: number;
      discount_cents: number;
    }>(
      `select s.server_id,
              count(c.id)::int as checks,
              coalesce(sum((c.subtotal_cents - c.discount_cents)::float8), 0)::float8 as net_cents,
              coalesce(sum(c.tip_cents), 0)::float8 as tip_cents,
              coalesce(sum(c.discount_cents), 0)::float8 as discount_cents
       from table_session s
       join "order" o on o.table_session_id = s.id
       join "check" c on c.order_id = o.id
       where s.venue_id = $1 and s.status = 'closed' and s.closed_at is not null
         and c.status = 'closed'
         and s.opened_at >= $2 and s.opened_at < $3
         ${serviceTimeSql("s.opened_at", "$4", service)}
       group by s.server_id`,
      params,
    );
    const voidRows = await client.query<{ server_id: string | null; voids: number }>(
      `select s.server_id, count(*)::int as voids
       from void_log v
       join order_item oi on oi.id = v.order_item_id
       join "order" o on o.id = oi.order_id
       join table_session s on s.id = o.table_session_id
       where v.venue_id = $1 and s.venue_id = $1
         and s.opened_at >= $2 and s.opened_at < $3
         ${serviceTimeSql("s.opened_at", "$4", service)}
       group by s.server_id`,
      params,
    );
    const discountRows = await client.query<{
      server_id: string | null;
      comps: number;
      discounts: number;
    }>(
      `select s.server_id,
              count(*) filter (where d.type = 'comp')::int as comps,
              count(*) filter (where d.type = 'discount')::int as discounts
       from discount d
       join "check" c on c.id = d.check_id
       join "order" o on o.id = c.order_id
       join table_session s on s.id = o.table_session_id
       where d.venue_id = $1 and s.venue_id = $1 and c.status = 'closed'
         and s.opened_at >= $2 and s.opened_at < $3
         ${serviceTimeSql("s.opened_at", "$4", service)}
       group by s.server_id`,
      params,
    );
    const keyOf = (serverId: string | null): string => serverId ?? "__unassigned__";
    interface ServerAccumulator {
      serverId: string | null;
      name: string;
      sessions: number;
      covers: number;
      turnSeconds: number;
      checks: number;
      netCents: number;
      tipCents: number;
      discountCents: number;
      voids: number;
      comps: number;
      discounts: number;
    }
    const map = new Map<string, ServerAccumulator>();
    const ensure = (serverId: string | null, name = ""): ServerAccumulator => {
      const key = keyOf(serverId);
      let entry = map.get(key);
      if (!entry) {
        entry = {
          serverId,
          name,
          sessions: 0,
          covers: 0,
          turnSeconds: 0,
          checks: 0,
          netCents: 0,
          tipCents: 0,
          discountCents: 0,
          voids: 0,
          comps: 0,
          discounts: 0,
        };
        map.set(key, entry);
      }
      if (name) {
        entry.name = name;
      }
      return entry;
    };
    for (const row of sessions.rows) {
      const entry = ensure(row.server_id, row.server_name ?? "");
      entry.sessions += num(row.sessions);
      entry.covers += num(row.covers);
      entry.turnSeconds += num(row.turn_seconds);
    }
    for (const row of sales.rows) {
      const entry = ensure(row.server_id);
      entry.checks += num(row.checks);
      entry.netCents += cents(row.net_cents);
      entry.tipCents += cents(row.tip_cents);
      entry.discountCents += cents(row.discount_cents);
    }
    for (const row of voidRows.rows) {
      ensure(row.server_id).voids += num(row.voids);
    }
    for (const row of discountRows.rows) {
      const entry = ensure(row.server_id);
      entry.comps += num(row.comps);
      entry.discounts += num(row.discounts);
    }
    const totalNet = [...map.values()].reduce((sum, entry) => sum + entry.netCents, 0);
    const rows = [...map.values()]
      .map((entry) => ({
        serverId: entry.serverId,
        name: entry.name
          ? l(entry.name, entry.name)
          : entry.serverId === null
            ? l("Non attribué", "Unassigned")
            : l("Serveur", "Server"),
        sessions: entry.sessions,
        covers: entry.covers,
        checks: entry.checks,
        netCents: entry.netCents,
        checkAverageCents: computeCheckAverageCents(entry.netCents, entry.covers),
        tipCents: entry.tipCents,
        avgTurnMinutes: entry.sessions > 0 ? round1(entry.turnSeconds / 60 / entry.sessions) : null,
        turnSeconds: entry.turnSeconds,
        voids: entry.voids,
        comps: entry.comps,
        discounts: entry.discounts,
        share: totalNet > 0 ? round4(entry.netCents / totalNet) : 0,
      }))
      .sort((a, b) => b.netCents - a.netCents || a.name.fr.localeCompare(b.name.fr, "fr-CA"));
    const totals = rows.reduce(
      (acc, row) => ({
        sessions: acc.sessions + row.sessions,
        covers: acc.covers + row.covers,
        netCents: acc.netCents + row.netCents,
        tipCents: acc.tipCents + row.tipCents,
        voids: acc.voids + row.voids,
        comps: acc.comps + row.comps,
        discounts: acc.discounts + row.discounts,
        turnSeconds: acc.turnSeconds + row.turnSeconds,
      }),
      {
        sessions: 0,
        covers: 0,
        netCents: 0,
        tipCents: 0,
        voids: 0,
        comps: 0,
        discounts: 0,
        turnSeconds: 0,
      },
    );
    const totalAvgTurn =
      totals.sessions > 0 ? round1(totals.turnSeconds / 60 / totals.sessions) : null;
    const totalCheckAverage = computeCheckAverageCents(totals.netCents, totals.covers);
    const table: ReportTableDto = {
      id: "server-performance-table",
      title: l("Performance par serveur", "Performance by server"),
      columns: [
        column("server", "Serveur", "Server", "text"),
        column("sessions", "Tables", "Tables", "count"),
        column("covers", "Couverts", "Covers", "count"),
        column("net_sales", "Ventes nettes", "Net sales", "money"),
        column("check_average", "Addition moyenne", "Check average", "money"),
        column("tips", "Pourboires", "Tips", "money"),
        column("avg_turn_minutes", "Temps moyen", "Average time", "minutes"),
        column("voids", "Annulations", "Voids", "count"),
        column("comps", "Comps", "Comps", "count"),
        column("discounts", "Rabais", "Discounts", "count"),
      ],
      rows: rows.map((row) => ({
        server: row.name,
        sessions: row.sessions,
        covers: row.covers,
        net_sales: row.netCents,
        check_average: row.checkAverageCents,
        tips: row.tipCents,
        avg_turn_minutes: row.avgTurnMinutes,
        voids: row.voids,
        comps: row.comps,
        discounts: row.discounts,
      })),
      totals: {
        server: l("Total", "Total"),
        sessions: totals.sessions,
        covers: totals.covers,
        net_sales: totals.netCents,
        check_average: totalCheckAverage,
        tips: totals.tipCents,
        avg_turn_minutes: totalAvgTurn,
        voids: totals.voids,
        comps: totals.comps,
        discounts: totals.discounts,
      },
    };
    const top = rows[0];
    const chart: ReportChartDto = {
      id: "server-performance-chart",
      kind: "hbar",
      title: l("Ventes nettes par serveur", "Net sales by server"),
      subtitle: l(
        "Tables fermées de la période, triées par ventes nettes.",
        "Closed tables in the period, sorted by net sales.",
      ),
      ariaSummary: l(
        `Performance des serveurs : ${localMoney("fr", totals.netCents)} de ventes nettes sur ${integer(totals.sessions)} tables${top ? `; ${top.name.fr} mène avec ${localMoney("fr", top.netCents)}` : ""}.`,
        `Server performance: ${localMoney("en", totals.netCents)} in net sales across ${integer(totals.sessions)} tables${top ? `; ${top.name.en} leads with ${localMoney("en", top.netCents)}` : ""}.`,
      ),
      unit: "money",
      points: rows.map((row) =>
        chartPoint(row.serverId ?? "__unassigned__", row.name, row.netCents, {
          meta: l(
            `${integer(row.covers)} couverts · ${percent(row.share)} %`,
            `${integer(row.covers)} covers · ${percent(row.share)}%`,
          ),
        }),
      ),
      table,
    };
    const kpis = [
      kpi("netSales", totals.netCents),
      kpi("covers", totals.covers),
      kpi("checkAverage", totalCheckAverage),
      kpi("tips", totals.tipCents),
      kpi("avgTurn", totalAvgTurn),
      kpi("sessions", totals.sessions),
    ];
    const csv = formatCsv(
      [
        "server",
        "sessions",
        "covers",
        "net_sales",
        "check_average",
        "tips",
        "avg_turn_minutes",
        "voids",
        "comps",
        "discounts",
        "share_percent",
      ],
      [
        ...rows.map((row) => ({
          server: row.name.fr,
          sessions: row.sessions,
          covers: row.covers,
          net_sales: money(row.netCents),
          check_average: money(row.checkAverageCents),
          tips: money(row.tipCents),
          avg_turn_minutes: fixed1(row.avgTurnMinutes),
          voids: row.voids,
          comps: row.comps,
          discounts: row.discounts,
          share_percent: percent(row.share),
        })),
        {
          server: "TOTAL",
          sessions: totals.sessions,
          covers: totals.covers,
          net_sales: money(totals.netCents),
          check_average: money(totalCheckAverage),
          tips: money(totals.tipCents),
          avg_turn_minutes: fixed1(totalAvgTurn),
          voids: totals.voids,
          comps: totals.comps,
          discounts: totals.discounts,
          share_percent: totals.netCents > 0 ? "100.0" : "0.0",
        },
      ],
    );
    return {
      body: {
        kpis,
        charts: [chart],
        sections: [
          {
            id: "server-performance-table",
            title: table.title,
            description: null,
            table,
          },
        ],
        recommendations: [],
        matrix: null,
        empty: rows.length === 0,
      },
      csv,
    };
  }

  // -------------------------------------------------------------------------
  // Waitlist and no-shows
  // -------------------------------------------------------------------------

  private async buildWaitlist(ctx: ReportContext): Promise<BodyResult> {
    const reservations = await ctx.client.query<{
      date: string;
      status: string;
      count: number;
      covers: number;
    }>(
      `select ${serviceDateSql("r.start_at", "$4")} as date,
              r.status,
              count(*)::int as count,
              coalesce(sum(r.party_size), 0)::int as covers
       from reservation r
       where r.venue_id = $1 and r.start_at >= $2 and r.start_at < $3
         ${serviceTimeSql("r.start_at", "$4", ctx.service)}
       group by 1, 2`,
      [ctx.venue.id, ctx.rangeStart, ctx.rangeEnd, ctx.timezone],
    );
    const waitlist = await ctx.client.query<{
      date: string;
      total: number;
      called: number;
      seated: number;
      wait_minutes: number;
      wait_count: number;
    }>(
      `select ${serviceDateSql("w.created_at", "$4")} as date,
              count(*)::int as total,
              count(*) filter (where w.status = 'seated' or w.called_at is not null)::int as called,
              count(*) filter (where w.status = 'seated')::int as seated,
              coalesce(sum(case
                when w.status = 'seated' and (w.actual_wait_min is not null or w.seated_at is not null)
                  then coalesce(w.actual_wait_min::float8, extract(epoch from (w.seated_at - w.created_at)) / 60)
                else 0
              end), 0)::float8 as wait_minutes,
              count(*) filter (where w.status = 'seated' and (w.actual_wait_min is not null or w.seated_at is not null))::int as wait_count
       from waitlist_entry w
       where w.venue_id = $1 and w.created_at >= $2 and w.created_at < $3
         ${serviceTimeSql("w.created_at", "$4", ctx.service)}
       group by 1`,
      [ctx.venue.id, ctx.rangeStart, ctx.rangeEnd, ctx.timezone],
    );
    const resByDate = new Map<string, Array<{ status: string; count: number }>>();
    for (const row of reservations.rows) {
      const list = resByDate.get(row.date) ?? [];
      list.push({ status: row.status, count: num(row.count) });
      resByDate.set(row.date, list);
    }
    const waitByDate = new Map(waitlist.rows.map((row) => [row.date, row]));
    const daily: WaitlistDailyRow[] = ctx.dates.map((date) => {
      const statuses = resByDate.get(date) ?? [];
      const countOf = (status: string): number =>
        statuses.find((entry) => entry.status === status)?.count ?? 0;
      const completed = countOf("completed");
      const seatedRes = countOf("seated");
      const noShow = countOf("no_show");
      const confirmed = countOf("confirmed");
      const pending = countOf("pending");
      const cancelled = countOf("cancelled");
      const reservationsTotal = statuses.reduce((sum, entry) => sum + entry.count, 0);
      const expected = completed + seatedRes + noShow + confirmed;
      const wait = waitByDate.get(date);
      const waitlistTotal = num(wait?.total);
      const waitlistCalled = num(wait?.called);
      const waitlistSeated = num(wait?.seated);
      const waitMinutes = num(wait?.wait_minutes);
      const waitCount = num(wait?.wait_count);
      return {
        date,
        reservationsTotal,
        completed,
        seatedReservations: seatedRes,
        confirmed,
        pending,
        cancelled,
        noShow,
        expected,
        noShowRate: computeRateOrNull(noShow, expected),
        waitlistTotal,
        waitlistCalled,
        waitlistSeated,
        waitlistConversion: computeRateOrNull(waitlistSeated, waitlistTotal),
        avgWaitMin: waitCount > 0 ? round1(waitMinutes / waitCount) : null,
        waitMinutes,
        waitCount,
      };
    });
    const sum = (selector: (row: WaitlistDailyRow) => number) =>
      daily.reduce((acc, row) => acc + selector(row), 0);
    const totals = {
      reservationsTotal: sum((row) => row.reservationsTotal),
      completed: sum((row) => row.completed),
      noShow: sum((row) => row.noShow),
      cancelled: sum((row) => row.cancelled),
      expected: sum((row) => row.expected),
      waitlistTotal: sum((row) => row.waitlistTotal),
      waitlistCalled: sum((row) => row.waitlistCalled),
      waitlistSeated: sum((row) => row.waitlistSeated),
      waitMinutes: sum((row) => row.waitMinutes),
      waitCount: sum((row) => row.waitCount),
    };
    const noShowRate = computeRateOrNull(totals.noShow, totals.expected);
    const waitlistConversion = computeRateOrNull(totals.waitlistSeated, totals.waitlistTotal);
    const avgWaitMin = totals.waitCount > 0 ? round1(totals.waitMinutes / totals.waitCount) : null;
    const dailyTable: ReportTableDto = {
      id: "waitlist-daily-table",
      title: l(
        "Détail quotidien des réservations et de la file d’attente",
        "Daily reservations and waitlist detail",
      ),
      columns: [
        column("date", "Date", "Date", "date"),
        column("reservations", "Réservations", "Reservations", "count"),
        column("expected", "Attendues", "Expected", "count"),
        column("no_show", "Non-présentations", "No-shows", "count"),
        column("no_show_rate", "Taux de non-présentation", "No-show rate", "percent"),
        column("waitlist_total", "Entrées file d’attente", "Waitlist entries", "count"),
        column("waitlist_called", "Appelées ou installées", "Called or seated", "count"),
        column("waitlist_seated", "Installées", "Seated", "count"),
        column("waitlist_conversion", "Conversion", "Conversion", "percent"),
        column("avg_wait_min", "Attente moyenne", "Average wait", "minutes"),
      ],
      rows: daily.map((row) => ({
        date: row.date,
        reservations: row.reservationsTotal,
        expected: row.expected,
        no_show: row.noShow,
        no_show_rate: row.noShowRate,
        waitlist_total: row.waitlistTotal,
        waitlist_called: row.waitlistCalled,
        waitlist_seated: row.waitlistSeated,
        waitlist_conversion: row.waitlistConversion,
        avg_wait_min: row.avgWaitMin,
      })),
      totals: {
        date: l("Total", "Total"),
        reservations: totals.reservationsTotal,
        expected: totals.expected,
        no_show: totals.noShow,
        no_show_rate: noShowRate,
        waitlist_total: totals.waitlistTotal,
        waitlist_called: totals.waitlistCalled,
        waitlist_seated: totals.waitlistSeated,
        waitlist_conversion: waitlistConversion,
        avg_wait_min: avgWaitMin,
      },
    };
    const funnel = buildWaitlistFunnel({
      total: totals.waitlistTotal,
      called: totals.waitlistCalled,
      seated: totals.waitlistSeated,
    });
    const stageLabels: Record<string, LocalizedText> = {
      added: l("Ajoutées", "Added"),
      called: l("Appelées ou installées", "Called or seated"),
      seated: l("Installées", "Seated"),
    };
    const funnelTable: ReportTableDto = {
      id: "waitlist-funnel-table",
      title: l("Entonnoir de la file d’attente", "Waitlist funnel"),
      columns: [
        column("stage", "Étape", "Stage", "text"),
        column("count", "Partys", "Parties", "count"),
        column("share", "Part", "Share", "percent"),
      ],
      rows: funnel.map((stage) => ({
        stage: stageLabels[stage.stage] ?? l(stage.stage, stage.stage),
        count: stage.count,
        share: stage.share,
      })),
      totals: null,
    };
    const chart: ReportChartDto = {
      id: "waitlist-funnel-chart",
      kind: "funnel",
      title: l("File d’attente", "Waitlist"),
      subtitle: l(
        "Entrées créées pendant la période jusqu’à l’installation.",
        "Entries created during the period through to seating.",
      ),
      ariaSummary: l(
        `Entonnoir de la file d’attente : ${integer(totals.waitlistTotal)} entrées, ${integer(totals.waitlistCalled)} appelées ou installées, ${integer(totals.waitlistSeated)} installées (${percent(waitlistConversion)} % de conversion).`,
        `Waitlist funnel: ${integer(totals.waitlistTotal)} entries, ${integer(totals.waitlistCalled)} called or seated, ${integer(totals.waitlistSeated)} seated (${percent(waitlistConversion)}% conversion).`,
      ),
      unit: "count",
      points: funnel.map((stage) =>
        chartPoint(
          stage.stage,
          stageLabels[stage.stage] ?? l(stage.stage, stage.stage),
          stage.count,
          {
            meta: l(`${percent(stage.share)} %`, `${percent(stage.share)}%`),
          },
        ),
      ),
      table: funnelTable,
    };
    const kpis = [
      kpi("noShowRate", noShowRate),
      kpi("waitlistConversion", waitlistConversion),
      kpi("expectedReservations", totals.expected),
      kpi("noShows", totals.noShow),
      kpi("waitlistTotal", totals.waitlistTotal),
      kpi("waitlistSeated", totals.waitlistSeated),
      kpi("avgWait", avgWaitMin),
    ];
    const csv = formatCsv(
      [
        "date",
        "reservations",
        "expected",
        "no_show",
        "no_show_rate",
        "waitlist_total",
        "waitlist_called",
        "waitlist_seated",
        "waitlist_conversion",
        "avg_wait_min",
      ],
      [
        ...daily.map((row) => ({
          date: row.date,
          reservations: row.reservationsTotal,
          expected: row.expected,
          no_show: row.noShow,
          no_show_rate: percent(row.noShowRate),
          waitlist_total: row.waitlistTotal,
          waitlist_called: row.waitlistCalled,
          waitlist_seated: row.waitlistSeated,
          waitlist_conversion: percent(row.waitlistConversion),
          avg_wait_min: fixed1(row.avgWaitMin),
        })),
        {
          date: "TOTAL",
          reservations: totals.reservationsTotal,
          expected: totals.expected,
          no_show: totals.noShow,
          no_show_rate: percent(noShowRate),
          waitlist_total: totals.waitlistTotal,
          waitlist_called: totals.waitlistCalled,
          waitlist_seated: totals.waitlistSeated,
          waitlist_conversion: percent(waitlistConversion),
          avg_wait_min: fixed1(avgWaitMin),
        },
      ],
    );
    return {
      body: {
        kpis,
        charts: [chart],
        sections: [
          {
            id: "waitlist-daily",
            title: dailyTable.title,
            description: l(
              "Les annulations sont exclues du dénominateur du taux de non-présentation.",
              "Cancellations are excluded from the no-show rate denominator.",
            ),
            table: dailyTable,
          },
        ],
        recommendations: [],
        matrix: null,
        empty: totals.reservationsTotal === 0 && totals.waitlistTotal === 0,
      },
      csv,
    };
  }

  // -------------------------------------------------------------------------
  // 86 impact
  // -------------------------------------------------------------------------

  private async buildImpact86(ctx: ReportContext): Promise<BodyResult> {
    const events = await ctx.client.query<{
      menu_item_id: string;
      name_fr: string;
      name_en: string;
      price_cents: number;
      cost_cents: number;
      reason: string;
      downtime_minutes: number;
    }>(
      `select i.menu_item_id,
              mi.name_fr,
              mi.name_en,
              mi.price_cents,
              mi.cost_cents,
              i.reason,
              greatest(0, extract(epoch from (coalesce(i.ended_at, $5::timestamptz) - i.started_at)) / 60)::float8 as downtime_minutes
       from item_86 i
       join menu_item mi on mi.id = i.menu_item_id
       where i.venue_id = $1 and i.scope = 'item'
         and i.started_at >= $2 and i.started_at < $3
         ${serviceTimeSql("i.started_at", "$4", ctx.service)}`,
      [ctx.venue.id, ctx.rangeStart, ctx.rangeEnd, ctx.timezone, ctx.now],
    );
    const sales = await ctx.client.query<{
      menu_item_id: string;
      qty: number;
    }>(
      `select oi.menu_item_id, coalesce(sum(oi.qty), 0)::int as qty
       from table_session s
       join "order" o on o.table_session_id = s.id
       join order_item oi on oi.order_id = o.id
       where s.venue_id = $1 and s.status = 'closed' and s.closed_at is not null
         and s.opened_at >= $2 and s.opened_at < $3
         ${serviceTimeSql("s.opened_at", "$4", ctx.service)}
         and oi.status <> 'voided'
       group by oi.menu_item_id`,
      [ctx.venue.id, ctx.rangeStart, ctx.rangeEnd, ctx.timezone],
    );
    const openHours = this.openHoursTotal(ctx);
    const soldByItem = new Map(sales.rows.map((row) => [row.menu_item_id, num(row.qty)]));
    const byItem = new Map<
      string,
      {
        menuItemId: string;
        nameFr: string;
        nameEn: string;
        priceCents: number;
        costCents: number;
        events: number;
        downtimeMinutes: number;
      }
    >();
    const byReason = new Map<string, { events: number; downtimeMinutes: number }>();
    for (const row of events.rows) {
      let item = byItem.get(row.menu_item_id);
      if (!item) {
        item = {
          menuItemId: row.menu_item_id,
          nameFr: row.name_fr,
          nameEn: row.name_en,
          priceCents: num(row.price_cents),
          costCents: num(row.cost_cents),
          events: 0,
          downtimeMinutes: 0,
        };
        byItem.set(row.menu_item_id, item);
      }
      item.events += 1;
      item.downtimeMinutes += num(row.downtime_minutes);
      const reason = byReason.get(row.reason) ?? { events: 0, downtimeMinutes: 0 };
      reason.events += 1;
      reason.downtimeMinutes += num(row.downtime_minutes);
      byReason.set(row.reason, reason);
    }
    const items = [...byItem.values()]
      .map((item) => {
        const qtySold = soldByItem.get(item.menuItemId) ?? 0;
        const velocity = openHours > 0 ? qtySold / openHours : 0;
        const downtimeHours = item.downtimeMinutes / 60;
        const lostUnitsRaw = velocity * downtimeHours;
        const cmCents = item.priceCents - item.costCents;
        return {
          ...item,
          qtySold,
          estimatedLostUnits: round1(lostUnitsRaw),
          estimatedLostRevenueCents: Math.round(lostUnitsRaw * item.priceCents),
          estimatedLostMarginCents: Math.round(lostUnitsRaw * cmCents),
        };
      })
      .sort(
        (a, b) =>
          b.estimatedLostRevenueCents - a.estimatedLostRevenueCents ||
          b.downtimeMinutes - a.downtimeMinutes ||
          a.nameFr.localeCompare(b.nameFr, "fr-CA"),
      );
    const totalEvents = items.reduce((sum, item) => sum + item.events, 0);
    const totalDowntime = items.reduce((sum, item) => sum + item.downtimeMinutes, 0);
    const totalLostUnits = round1(items.reduce((sum, item) => sum + item.estimatedLostUnits, 0));
    const totalLostRevenue = items.reduce((sum, item) => sum + item.estimatedLostRevenueCents, 0);
    const totalLostMargin = items.reduce((sum, item) => sum + item.estimatedLostMarginCents, 0);
    const itemsTable: ReportTableDto = {
      id: "impact-86-items",
      title: l("Impact par article", "Impact by item"),
      columns: [
        column("item", "Article", "Item", "text"),
        column("events", "Événements 86", "86 events", "count"),
        column("downtime_minutes", "Minutes en rupture", "Downtime minutes", "minutes"),
        column("avg_downtime_minutes", "Durée moyenne", "Average duration", "minutes"),
        column("baseline_qty", "Quantité vendue", "Quantity sold", "count"),
        column(
          "estimated_lost_units",
          "Unités perdues estimées",
          "Estimated lost units",
          "decimal",
        ),
        column(
          "estimated_lost_revenue",
          "Ventes perdues estimées",
          "Estimated lost revenue",
          "money",
        ),
        column("estimated_lost_margin", "Marge perdue estimée", "Estimated lost margin", "money"),
      ],
      rows: items.map((item) => ({
        item: l(item.nameFr, item.nameEn),
        events: item.events,
        downtime_minutes: round1(item.downtimeMinutes),
        avg_downtime_minutes: item.events > 0 ? round1(item.downtimeMinutes / item.events) : null,
        baseline_qty: item.qtySold,
        estimated_lost_units: item.estimatedLostUnits,
        estimated_lost_revenue: item.estimatedLostRevenueCents,
        estimated_lost_margin: item.estimatedLostMarginCents,
      })),
      totals: {
        item: l("Total", "Total"),
        events: totalEvents,
        downtime_minutes: round1(totalDowntime),
        avg_downtime_minutes: totalEvents > 0 ? round1(totalDowntime / totalEvents) : null,
        baseline_qty: items.reduce((sum, item) => sum + item.qtySold, 0),
        estimated_lost_units: totalLostUnits,
        estimated_lost_revenue: totalLostRevenue,
        estimated_lost_margin: totalLostMargin,
      },
    };
    const reasonRows = [...byReason.entries()]
      .map(([reason, entry]) => ({ reason, ...entry }))
      .sort((a, b) => b.events - a.events || b.downtimeMinutes - a.downtimeMinutes);
    const reasonTable: ReportTableDto = {
      id: "impact-86-reasons",
      title: l("Ruptures par raison", "86 events by reason"),
      columns: [
        column("reason", "Raison", "Reason", "text"),
        column("events", "Événements 86", "86 events", "count"),
        column("downtime_minutes", "Minutes en rupture", "Downtime minutes", "minutes"),
      ],
      rows: reasonRows.map((row) => ({
        reason: l(row.reason, row.reason),
        events: row.events,
        downtime_minutes: round1(row.downtimeMinutes),
      })),
      totals: {
        reason: l("Total", "Total"),
        events: totalEvents,
        downtime_minutes: round1(totalDowntime),
      },
    };
    const chart: ReportChartDto = {
      id: "impact-86-chart",
      kind: "hbar",
      title: l("Ventes perdues estimées par article", "Estimated lost revenue by item"),
      subtitle: l(
        "Débit horaire de l’article × heures en rupture × prix.",
        "Item hourly velocity × hours unavailable × price.",
      ),
      ariaSummary: l(
        `Impact des ruptures 86 : ${totalEvents} événements sur ${items.length} articles, ${fixed1(totalDowntime / 60)} heures en rupture, ${localMoney("fr", totalLostRevenue)} de ventes perdues estimées.`,
        `86 impact: ${totalEvents} events across ${items.length} items, ${fixed1(totalDowntime / 60)} hours unavailable, ${localMoney("en", totalLostRevenue)} in estimated lost revenue.`,
      ),
      unit: "money",
      points: items.map((item) =>
        chartPoint(item.menuItemId, l(item.nameFr, item.nameEn), item.estimatedLostRevenueCents, {
          meta: l(
            `${integer(item.events)} événements · ${fixed1(item.downtimeMinutes)} min`,
            `${integer(item.events)} events · ${fixed1(item.downtimeMinutes)} min`,
          ),
        }),
      ),
      table: itemsTable,
    };
    const kpis = [
      kpi("events86", totalEvents),
      kpi("items86", items.length),
      kpi("downtime", round1(totalDowntime)),
      kpi("estimatedLostUnits", totalLostUnits),
      kpi("estimatedLostRevenue", totalLostRevenue),
      kpi("estimatedLostMargin", totalLostMargin),
    ];
    const csv = formatCsv(
      [
        "item_fr",
        "item_en",
        "events",
        "downtime_minutes",
        "avg_downtime_minutes",
        "baseline_qty",
        "estimated_lost_units",
        "estimated_lost_revenue",
        "estimated_lost_margin",
      ],
      [
        ...items.map((item) => ({
          item_fr: item.nameFr,
          item_en: item.nameEn,
          events: item.events,
          downtime_minutes: fixed1(item.downtimeMinutes),
          avg_downtime_minutes: fixed1(item.events > 0 ? item.downtimeMinutes / item.events : null),
          baseline_qty: item.qtySold,
          estimated_lost_units: fixed1(item.estimatedLostUnits),
          estimated_lost_revenue: money(item.estimatedLostRevenueCents),
          estimated_lost_margin: money(item.estimatedLostMarginCents),
        })),
        {
          item_fr: "TOTAL",
          item_en: "TOTAL",
          events: totalEvents,
          downtime_minutes: fixed1(totalDowntime),
          avg_downtime_minutes: fixed1(totalEvents > 0 ? totalDowntime / totalEvents : null),
          baseline_qty: items.reduce((sum, item) => sum + item.qtySold, 0),
          estimated_lost_units: fixed1(totalLostUnits),
          estimated_lost_revenue: money(totalLostRevenue),
          estimated_lost_margin: money(totalLostMargin),
        },
      ],
    );
    return {
      body: {
        kpis,
        charts: [chart],
        sections: [
          {
            id: "impact-86-reasons",
            title: reasonTable.title,
            description: null,
            table: reasonTable,
          },
          {
            id: "impact-86-items",
            title: l("Détail par article", "Detail by item"),
            description: null,
            table: itemsTable,
          },
        ],
        recommendations: [],
        matrix: null,
        empty: totalEvents === 0,
      },
      csv,
    };
  }

  // -------------------------------------------------------------------------
  // Tax
  // -------------------------------------------------------------------------

  private async buildTax(ctx: ReportContext): Promise<BodyResult> {
    const daily = await this.loadDailySales(ctx);
    const totals = this.summarizeDailySales(daily);
    const taxableBaseCents = totals.subtotalCents - totals.discountCents;
    const table = this.buildTaxDailyTable(daily, totals);
    const chart: ReportChartDto = {
      id: "tax-daily",
      kind: "bar",
      title: l("Taxes par jour", "Tax by day"),
      subtitle: l(
        "GST 5 % et QST 9,975 % perçues sur la base taxable, hors pourboires.",
        "GST 5% and QST 9.975% collected on the taxable base, excluding tips.",
      ),
      ariaSummary: l(
        `Taxes de la période : GST ${localMoney("fr", totals.gstCents)}, QST ${localMoney("fr", totals.qstCents)}, total ${localMoney("fr", totals.taxCents)} sur une base taxable de ${localMoney("fr", taxableBaseCents)}; pourboires exclus de la base.`,
        `Period tax: GST ${localMoney("en", totals.gstCents)}, QST ${localMoney("en", totals.qstCents)}, total ${localMoney("en", totals.taxCents)} on a taxable base of ${localMoney("en", taxableBaseCents)}; tips excluded from the base.`,
      ),
      unit: "money",
      points: daily.map((row) =>
        chartPoint(row.date, dateCellLabel(row.date), row.taxCents, {
          format: "date",
          meta: l(
            `Base ${localMoney("fr", row.subtotalCents - row.discountCents)}`,
            `Base ${localMoney("en", row.subtotalCents - row.discountCents)}`,
          ),
        }),
      ),
      table,
    };
    const ratesTable: ReportTableDto = {
      id: "tax-rates",
      title: l("Taux de taxe", "Tax rates"),
      columns: [
        column("tax", "Taxe", "Tax", "text"),
        column("rate_percent", "Taux (%)", "Rate (%)", "decimal"),
        column("taxable_base", "Base taxable", "Taxable base", "money"),
        column("collected", "Perçu", "Collected", "money"),
      ],
      rows: [
        {
          tax: l("TPS (GST)", "GST"),
          rate_percent: 5,
          taxable_base: taxableBaseCents,
          collected: totals.gstCents,
        },
        {
          tax: l("TVQ (QST)", "QST"),
          rate_percent: 9.975,
          taxable_base: taxableBaseCents,
          collected: totals.qstCents,
        },
      ],
      totals: {
        tax: l("Total", "Total"),
        rate_percent: null,
        taxable_base: taxableBaseCents,
        collected: totals.taxCents,
      },
    };
    const kpis = [
      kpi("taxableBase", taxableBaseCents),
      kpi("gst", totals.gstCents),
      kpi("qst", totals.qstCents),
      kpi("totalTax", totals.taxCents),
      kpi("tips", totals.tipsCents),
      kpi("serviceCharge", totals.serviceChargeCents),
    ];
    const csv = formatCsv(
      ["date", "taxable_base", "gst", "qst", "tax", "tips", "service_charge", "total"],
      [
        ...daily.map((row) => ({
          date: row.date,
          taxable_base: money(row.subtotalCents - row.discountCents),
          gst: money(row.gstCents),
          qst: money(row.qstCents),
          tax: money(row.taxCents),
          tips: money(row.tipsCents),
          service_charge: money(row.serviceChargeCents),
          total: money(row.totalCents),
        })),
        {
          date: "TOTAL",
          taxable_base: money(taxableBaseCents),
          gst: money(totals.gstCents),
          qst: money(totals.qstCents),
          tax: money(totals.taxCents),
          tips: money(totals.tipsCents),
          service_charge: money(totals.serviceChargeCents),
          total: money(totals.totalCents),
        },
      ],
    );
    return {
      body: {
        kpis,
        charts: [chart],
        sections: [
          {
            id: "tax-rates",
            title: ratesTable.title,
            description: l(
              "Les pourboires et frais de service ne font pas partie de la base taxable.",
              "Tips and service charges are not part of the taxable base.",
            ),
            table: ratesTable,
          },
          {
            id: "tax-daily",
            title: l("Détail quotidien des taxes", "Daily tax detail"),
            description: null,
            table,
          },
        ],
        recommendations: [],
        matrix: null,
        empty: totals.checks === 0 && totals.sessions === 0,
      },
      csv,
    };
  }

  private buildTaxDailyTable(
    daily: ReadonlyArray<DailySalesRow>,
    totals: DailySalesTotals,
  ): ReportTableDto {
    return {
      id: "tax-daily-table",
      title: l("Détail quotidien des taxes", "Daily tax detail"),
      columns: [
        column("date", "Date", "Date", "date"),
        column("taxable_base", "Base taxable", "Taxable base", "money"),
        column("gst", "TPS", "GST", "money"),
        column("qst", "TVQ", "QST", "money"),
        column("tax", "Taxes", "Tax", "money"),
        column("tips", "Pourboires (non taxables)", "Tips (non-taxable)", "money"),
        column(
          "service_charge",
          "Frais de service (non taxables)",
          "Service charge (non-taxable)",
          "money",
        ),
        column("total", "Total des additions", "Check total", "money"),
      ],
      rows: daily.map((row) => ({
        date: row.date,
        taxable_base: row.subtotalCents - row.discountCents,
        gst: row.gstCents,
        qst: row.qstCents,
        tax: row.taxCents,
        tips: row.tipsCents,
        service_charge: row.serviceChargeCents,
        total: row.totalCents,
      })),
      totals: {
        date: l("Total", "Total"),
        taxable_base: totals.subtotalCents - totals.discountCents,
        gst: totals.gstCents,
        qst: totals.qstCents,
        tax: totals.taxCents,
        tips: totals.tipsCents,
        service_charge: totals.serviceChargeCents,
        total: totals.totalCents,
      },
    };
  }

  // -------------------------------------------------------------------------
  // Tips
  // -------------------------------------------------------------------------

  private async buildTips(ctx: ReportContext): Promise<BodyResult> {
    const providers = await this.loadPaymentsByProvider(ctx);
    const daily = await this.loadDailySales(ctx);
    const salesTotals = this.summarizeDailySales(daily);
    const totalTips = providers.reduce((sum, row) => sum + row.tipCents, 0);
    const totalPayments = providers.reduce((sum, row) => sum + row.payments, 0);
    const totalAmount = providers.reduce((sum, row) => sum + row.amountCents, 0);
    const cashTips = providers
      .filter((row) => row.provider.toLowerCase() === "cash")
      .reduce((sum, row) => sum + row.tipCents, 0);
    const cardTips = totalTips - cashTips;
    const tipRate = computeRateOrNull(totalTips, salesTotals.netSalesCents);
    const avgTip = totalPayments > 0 ? Math.round(totalTips / totalPayments) : null;
    const shareTips = (tips: number): number => (totalTips > 0 ? round4(tips / totalTips) : 0);
    const table: ReportTableDto = {
      id: "tips-provider-table",
      title: l("Pourboires par mode de paiement", "Tips by payment method"),
      columns: [
        column("provider", "Mode de paiement", "Payment method", "text"),
        column("payments", "Paiements", "Payments", "count"),
        column("amount", "Montant encaissé", "Amount collected", "money"),
        column("tips", "Pourboires", "Tips", "money"),
        column("share", "Part des pourboires", "Share of tips", "percent"),
        column("avg_tip", "Pourboire moyen", "Average tip", "money"),
      ],
      rows: providers.map((row) => ({
        provider: this.providerLabel(row.provider),
        payments: row.payments,
        amount: row.amountCents,
        tips: row.tipCents,
        share: shareTips(row.tipCents),
        avg_tip: row.payments > 0 ? Math.round(row.tipCents / row.payments) : null,
      })),
      totals: {
        provider: l("Total", "Total"),
        payments: totalPayments,
        amount: totalAmount,
        tips: totalTips,
        share: totalTips > 0 ? 1 : 0,
        avg_tip: avgTip,
      },
    };
    const chart: ReportChartDto = {
      id: "tips-provider-chart",
      kind: "hbar",
      title: l("Pourboires par mode de paiement", "Tips by payment method"),
      subtitle: l(
        "Pourboires enregistrés sur les paiements approuvés de la période.",
        "Tips recorded on approved payments in the period.",
      ),
      ariaSummary: l(
        `Pourboires de la période : ${localMoney("fr", totalTips)} sur ${integer(totalPayments)} paiements, soit ${percent(tipRate)} % des ventes nettes; comptant ${localMoney("fr", cashTips)}, carte ${localMoney("fr", cardTips)}.`,
        `Period tips: ${localMoney("en", totalTips)} across ${integer(totalPayments)} payments, or ${percent(tipRate)}% of net sales; cash ${localMoney("en", cashTips)}, card ${localMoney("en", cardTips)}.`,
      ),
      unit: "money",
      points: providers.map((row) =>
        chartPoint(row.provider, this.providerLabel(row.provider), row.tipCents, {
          meta: l(
            `${integer(row.payments)} paiements · ${percent(shareTips(row.tipCents))} %`,
            `${integer(row.payments)} payments · ${percent(shareTips(row.tipCents))}%`,
          ),
        }),
      ),
      table,
    };
    const kpis = [
      kpi("tips", totalTips),
      kpi("tipRate", tipRate),
      kpi("avgTip", avgTip),
      kpi("totalPayments", totalPayments),
      kpi("cashTips", cashTips),
      kpi("cardTips", cardTips),
    ];
    const csv = formatCsv(
      ["provider", "payments", "amount", "tips", "share_percent", "avg_tip"],
      [
        ...providers.map((row) => ({
          provider: row.provider,
          payments: row.payments,
          amount: money(row.amountCents),
          tips: money(row.tipCents),
          share_percent: percent(shareTips(row.tipCents)),
          avg_tip: money(row.payments > 0 ? Math.round(row.tipCents / row.payments) : null),
        })),
        {
          provider: "TOTAL",
          payments: totalPayments,
          amount: money(totalAmount),
          tips: money(totalTips),
          share_percent: totalTips > 0 ? "100.0" : "0.0",
          avg_tip: money(avgTip),
        },
      ],
    );
    return {
      body: {
        kpis,
        charts: [chart],
        sections: [{ id: "tips-providers", title: table.title, description: null, table }],
        recommendations: [],
        matrix: null,
        empty: totalPayments === 0,
      },
      csv,
    };
  }
}

interface DailySalesRow {
  date: string;
  sessions: number;
  covers: number;
  turnSeconds: number;
  checks: number;
  subtotalCents: number;
  discountCents: number;
  netSalesCents: number;
  gstCents: number;
  qstCents: number;
  taxCents: number;
  serviceChargeCents: number;
  tipsCents: number;
  totalCents: number;
  checkAverageCents: number | null;
}

interface DailySalesTotals {
  sessions: number;
  covers: number;
  turnSeconds: number;
  checks: number;
  subtotalCents: number;
  discountCents: number;
  netSalesCents: number;
  gstCents: number;
  qstCents: number;
  taxCents: number;
  serviceChargeCents: number;
  tipsCents: number;
  totalCents: number;
}

interface ProviderRow {
  provider: string;
  payments: number;
  amountCents: number;
  tipCents: number;
}

interface RevPashRow {
  date: string;
  netSalesCents: number;
  hoursOpen: number;
  availableSeats: number;
  seatHours: number;
  revPashCents: number | null;
}

interface EventGroupRow {
  kind: string;
  reason: string;
  actor: string;
  approver: string;
  events: number;
  amountCents: number;
}

interface WaitlistDailyRow {
  date: string;
  reservationsTotal: number;
  completed: number;
  seatedReservations: number;
  confirmed: number;
  pending: number;
  cancelled: number;
  noShow: number;
  expected: number;
  noShowRate: number | null;
  waitlistTotal: number;
  waitlistCalled: number;
  waitlistSeated: number;
  waitlistConversion: number | null;
  avgWaitMin: number | null;
  waitMinutes: number;
  waitCount: number;
}
