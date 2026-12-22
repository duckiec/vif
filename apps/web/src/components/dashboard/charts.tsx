"use client";

import { Button, buttonVariants, cn } from "@vif/ui";
import { ChartColumn, Download, Table2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import {
  dashboardCsvHref,
  formatCurrencyCAD,
  formatDurationMinutes,
  formatHourLabel,
  formatInteger,
  formatPercentRate,
  niceCountScale,
  salesMixColor,
  TURN_BUCKET_KEYS,
  TURN_BUCKET_SHORT_LABELS,
  WAITLIST_STAGE_BAR_CLASSES,
  WAITLIST_STAGE_KEYS,
} from "@/features/dashboard/model";
import type {
  CoversByHourRow,
  DashboardSummary,
  ReportCsvSection,
  SalesMixResult,
  TurnDistributionRow,
  WaitlistFunnelStage,
} from "@/features/dashboard/types";

interface ChartFigureProps {
  id: string;
  title: string;
  subtitle: string;
  csvHref: string | null;
  chart: ReactNode;
  table: ReactNode;
}

/**
 * Printed figure inside the dashboard sheet: title, one-line caption, a
 * table-view toggle (DESIGN.md 7.32 / AT-REP-12), and a per-card CSV export.
 */
function ChartFigure({ id, title, subtitle, csvHref, chart, table }: ChartFigureProps) {
  const t = useTranslations("dashboard");
  const [showTable, setShowTable] = useState(false);
  const titleId = `${id}-title`;

  return (
    <figure
      id={id}
      aria-labelledby={titleId}
      aria-describedby={`${id}-summary`}
      className="scroll-mt-36 bg-surface p-5 sm:p-6"
      data-testid={`figure-${id}`}
    >
      <figcaption className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 id={titleId} className="text-lg font-semibold text-ink">
            {title}
          </h3>
          <p className="mt-0.5 max-w-prose text-sm font-normal text-ink-2">{subtitle}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="md"
            aria-pressed={showTable}
            leadingIcon={
              showTable ? (
                <ChartColumn className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Table2 className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
              )
            }
            onClick={() => setShowTable((value) => !value)}
            data-testid={`${id}-table-toggle`}
          >
            {showTable ? t("viewChart") : t("viewTable")}
          </Button>
          {csvHref ? (
            <a
              href={csvHref}
              download
              className={buttonVariants({ variant: "ghost", size: "md" })}
              aria-label={t("exportChartCsv", { chart: title })}
              data-testid={`${id}-csv`}
            >
              <Download className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
              <span>{t("csvShort")}</span>
            </a>
          ) : null}
        </div>
      </figcaption>
      <div className="mt-4" data-testid={`${id}-body`}>
        {showTable ? table : chart}
      </div>
    </figure>
  );
}

interface ChartTableColumn {
  key: string;
  header: string;
  numeric?: boolean;
}

interface ChartTableRow {
  id: string;
  cells: Record<string, ReactNode>;
}

function ChartTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: ReadonlyArray<ChartTableColumn>;
  rows: ReadonlyArray<ChartTableRow>;
}) {
  return (
    <div className="overflow-x-auto rounded-md border border-line">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="h-10 border-b border-line bg-surface-sunken">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  "whitespace-nowrap px-3 text-xs font-medium text-ink-2",
                  column.numeric ? "text-right" : "text-left",
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="h-11 border-b border-line last:border-b-0">
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={cn(
                    "px-3 py-2 align-middle text-ink",
                    column.numeric ? "vif-tabular text-right" : "text-left",
                  )}
                >
                  {row.cells[column.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ChartEmpty({ message }: { message: string }) {
  return (
    <div className="flex min-h-36 items-center justify-center rounded-md border border-line bg-surface-sunken px-4 py-6 text-center">
      <p className="max-w-xs text-sm text-ink-2">{message}</p>
    </div>
  );
}

interface VerticalBarDatum {
  key: string;
  axisLabel: string;
  value: number;
  directLabel: string;
  tooltipTitle: string;
  tooltipMeta: string;
  ariaLabel: string;
}

/**
 * Shared vertical bar plot for the two count charts: horizontal hairlines only,
 * 1 px `line`, radius-4 tops capped at 32 px, direct value labels, and a
 * surface-raised tooltip on hover/focus (DESIGN.md 7.32).
 */
function VerticalBarPlot({
  summaryId,
  ariaLabel,
  data,
  barClassName,
}: {
  summaryId: string;
  ariaLabel: string;
  data: ReadonlyArray<VerticalBarDatum>;
  barClassName: string;
}) {
  const locale = useLocale();
  const [active, setActive] = useState<number | null>(null);
  const scale = niceCountScale(Math.max(...data.map((row) => row.value), 0));
  const activeRow = active !== null ? data[active] : null;

  return (
    <div>
      <p id={summaryId} className="sr-only">
        {ariaLabel}
      </p>
      <div className="flex gap-2">
        <div className="relative h-44 w-8 shrink-0" aria-hidden="true">
          {scale.ticks.map((tick) => (
            <span
              key={tick}
              className="vif-tabular absolute right-0 translate-y-1/2 text-2xs leading-none text-ink-2"
              style={{ bottom: `${(tick / scale.top) * 100}%` }}
            >
              {formatInteger(locale, tick)}
            </span>
          ))}
        </div>
        <div className="relative h-44 min-w-0 flex-1">
          {scale.ticks.map((tick) => (
            <div
              key={tick}
              aria-hidden="true"
              className="absolute inset-x-0 border-t border-line"
              style={{ bottom: `${(tick / scale.top) * 100}%` }}
            />
          ))}
          <div className="absolute inset-0 flex items-end gap-0.5">
            {data.map((row, index) => {
              const heightPct = Math.min(100, (row.value / scale.top) * 100);
              return (
                <button
                  key={row.key}
                  type="button"
                  aria-label={row.ariaLabel}
                  className="vif-focus-ring relative h-full min-w-0 flex-1 cursor-default rounded-xs"
                  onMouseEnter={() => setActive(index)}
                  onMouseLeave={() => setActive((current) => (current === index ? null : current))}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive((current) => (current === index ? null : current))}
                >
                  {row.value > 0 ? (
                    <span
                      className="vif-tabular pointer-events-none absolute left-1/2 -translate-x-1/2 text-2xs leading-none text-ink-2"
                      style={{ bottom: `calc(${heightPct}% + 4px)` }}
                    >
                      {row.directLabel}
                    </span>
                  ) : null}
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute bottom-0 left-1/2 w-full max-w-8 -translate-x-1/2 rounded-t-xs",
                      barClassName,
                    )}
                    style={{ height: `${row.value > 0 ? Math.max(heightPct, 1.5) : 0}%` }}
                  />
                </button>
              );
            })}
          </div>
          {activeRow && active !== null ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-2 z-dropdown min-w-44 rounded-md border border-line bg-surface-raised px-2.5 py-1.5 text-xs text-ink shadow-2"
              style={
                active === 0
                  ? { left: 0 }
                  : active === data.length - 1
                    ? { right: 0 }
                    : {
                        left: `${((active + 0.5) / data.length) * 100}%`,
                        transform: "translateX(-50%)",
                      }
              }
              data-testid="dashboard-chart-tooltip"
            >
              <p className="vif-tabular font-medium">{activeRow.tooltipTitle}</p>
              <p className="vif-tabular text-ink-2">{activeRow.tooltipMeta}</p>
            </div>
          ) : null}
        </div>
      </div>
      <div className="mt-2 flex gap-2" aria-hidden="true">
        <div className="w-8 shrink-0" />
        <div className="flex min-w-0 flex-1 gap-0.5">
          {data.map((row) => (
            <span
              key={row.key}
              className="vif-tabular min-w-0 flex-1 whitespace-nowrap text-center text-2xs leading-tight text-ink-2"
            >
              {row.axisLabel}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function CoversByHourChart({ rows }: { rows: ReadonlyArray<CoversByHourRow> }) {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const total = rows.reduce((sum, row) => sum + row.covers, 0);
  if (rows.length === 0 || total === 0) {
    return <ChartEmpty message={t("chartCoversEmpty")} />;
  }
  const peak = rows.reduce(
    (best, row) => (row.covers > best.covers ? row : best),
    rows[0] as CoversByHourRow,
  );
  const data: VerticalBarDatum[] = rows.map((row) => {
    const hour = formatHourLabel(locale, row.hour);
    const covers = formatInteger(locale, row.covers);
    const tooltipTitle = t("coversTooltipTitle", { hour, covers });
    const tooltipMeta = t("coversTooltipMeta", {
      sessions: formatInteger(locale, row.sessions),
      share: formatPercentRate(locale, row.share),
    });
    return {
      key: String(row.hour),
      axisLabel: hour,
      value: row.covers,
      directLabel: covers,
      tooltipTitle,
      tooltipMeta,
      ariaLabel: `${tooltipTitle}. ${tooltipMeta}`,
    };
  });

  return (
    <div data-testid="chart-covers-visual">
      <VerticalBarPlot
        summaryId="chart-covers-summary"
        ariaLabel={t("chartCoversAria", {
          total: formatInteger(locale, total),
          hour: formatHourLabel(locale, peak.hour),
          peak: formatInteger(locale, peak.covers),
        })}
        data={data}
        barClassName="bg-accent"
      />
      <p className="mt-3 text-xs text-ink-2">
        {t("chartCoversSummary", {
          hour: formatHourLabel(locale, peak.hour),
          covers: formatInteger(locale, peak.covers),
        })}
      </p>
    </div>
  );
}

function CoversTable({
  rows,
  serviceDate,
}: {
  rows: ReadonlyArray<CoversByHourRow>;
  serviceDate: string;
}) {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  if (rows.length === 0) {
    return <ChartEmpty message={t("chartCoversEmpty")} />;
  }
  return (
    <ChartTable
      caption={`${t("chartCoversTitle")} — ${serviceDate}`}
      columns={[
        { key: "hour", header: t("tableHour") },
        { key: "covers", header: t("tableCovers"), numeric: true },
        { key: "sessions", header: t("tableSessions"), numeric: true },
        { key: "share", header: t("tableShare"), numeric: true },
      ]}
      rows={rows.map((row) => ({
        id: String(row.hour),
        cells: {
          hour: formatHourLabel(locale, row.hour),
          covers: formatInteger(locale, row.covers),
          sessions: formatInteger(locale, row.sessions),
          share: formatPercentRate(locale, row.share),
        },
      }))}
    />
  );
}

function TurnDistributionChart({
  rows,
  averageMinutes,
  sessions,
}: {
  rows: ReadonlyArray<TurnDistributionRow>;
  averageMinutes: number | null;
  sessions: number;
}) {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const total = rows.reduce((sum, row) => sum + row.sessions, 0);
  if (rows.length === 0 || total === 0) {
    return <ChartEmpty message={t("chartTurnsEmpty")} />;
  }
  const data: VerticalBarDatum[] = rows.map((row) => {
    const bucket = t(TURN_BUCKET_KEYS[row.bucket]);
    const tooltipTitle = t("turnsTooltipTitle", { bucket });
    const tooltipMeta = t("turnsTooltipMeta", {
      sessions: formatInteger(locale, row.sessions),
      share: formatPercentRate(locale, row.share),
    });
    return {
      key: row.bucket,
      axisLabel: TURN_BUCKET_SHORT_LABELS[row.bucket],
      value: row.sessions,
      directLabel: formatInteger(locale, row.sessions),
      tooltipTitle,
      tooltipMeta,
      ariaLabel: `${tooltipTitle}. ${tooltipMeta}`,
    };
  });
  const averageLabel =
    averageMinutes === null ? "—" : formatInteger(locale, Math.round(averageMinutes));

  return (
    <div data-testid="chart-turns-visual">
      <VerticalBarPlot
        summaryId="chart-turns-summary"
        ariaLabel={t("chartTurnsAria", {
          average: averageLabel,
          sessions: formatInteger(locale, sessions),
        })}
        data={data}
        barClassName="bg-ink-2"
      />
      <p className="vif-tabular mt-3 text-xs text-ink-2">
        {t("chartTurnsSummary", { average: averageLabel })}
      </p>
    </div>
  );
}

function TurnsTable({
  rows,
  serviceDate,
}: {
  rows: ReadonlyArray<TurnDistributionRow>;
  serviceDate: string;
}) {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  if (rows.length === 0) {
    return <ChartEmpty message={t("chartTurnsEmpty")} />;
  }
  return (
    <ChartTable
      caption={`${t("chartTurnsTitle")} — ${serviceDate}`}
      columns={[
        { key: "bucket", header: t("tableDuration") },
        { key: "sessions", header: t("tableSessions"), numeric: true },
        { key: "share", header: t("tableShare"), numeric: true },
      ]}
      rows={rows.map((row) => ({
        id: row.bucket,
        cells: {
          bucket: t(TURN_BUCKET_KEYS[row.bucket]),
          sessions: formatInteger(locale, row.sessions),
          share: formatPercentRate(locale, row.share),
        },
      }))}
    />
  );
}

function salesMixName(
  entry: SalesMixResult["series"][number],
  locale: string,
  otherLabel: string,
): string {
  if (entry.isOther) {
    return otherLabel;
  }
  return locale.startsWith("fr") ? entry.nameFr : entry.nameEn;
}

function SalesMixChart({ salesMix }: { salesMix: SalesMixResult }) {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const { series, totalGrossCents } = salesMix;
  if (series.length === 0 || totalGrossCents <= 0) {
    return <ChartEmpty message={t("chartSalesMixEmpty")} />;
  }
  const otherLabel = (entry: SalesMixResult["series"][number]): string =>
    t("salesMixOther", { count: entry.categoryCount });
  const top = series[0];
  const topName = top ? salesMixName(top, locale, otherLabel(top)) : "";
  const topShare = top ? formatPercentRate(locale, top.share) : formatPercentRate(locale, 0);

  return (
    <div data-testid="chart-sales-mix-visual">
      <p id="chart-sales-mix-summary" className="sr-only">
        {t("chartSalesMixAria", { top: topName, share: topShare })}
      </p>
      <div className="flex flex-col gap-4">
        {series.map((entry, index) => {
          const color = salesMixColor(index);
          const sharePct = Math.max(entry.share * 100, 1);
          return (
            <div key={entry.categoryId ?? "other"} className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-ink">
                  <span
                    aria-hidden="true"
                    className={cn("size-2.5 shrink-0 rounded-xs", color.dot)}
                  />
                  <span className="min-w-0 break-words">
                    {salesMixName(entry, locale, otherLabel(entry))}
                  </span>
                </span>
                <span className="vif-tabular shrink-0 text-sm text-ink">
                  <span className="font-semibold">{formatPercentRate(locale, entry.share)}</span>
                  <span className="text-ink-2">
                    {" "}
                    · {formatCurrencyCAD(locale, entry.grossRevenueCents)}
                  </span>
                </span>
              </div>
              <div
                aria-hidden="true"
                className="h-2 w-full overflow-hidden rounded-xs bg-surface-sunken"
              >
                <div
                  className={cn("h-full rounded-xs", color.bar)}
                  style={{ width: `${Math.min(100, sharePct)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <p className="vif-tabular mt-4 text-xs text-ink-2">
        {t("chartSalesMixTotal", { total: formatCurrencyCAD(locale, totalGrossCents) })}
      </p>
    </div>
  );
}

function SalesMixTable({
  salesMix,
  serviceDate,
}: {
  salesMix: SalesMixResult;
  serviceDate: string;
}) {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const { series, totalGrossCents, totalItemsSold } = salesMix;
  if (series.length === 0 || totalGrossCents <= 0) {
    return <ChartEmpty message={t("chartSalesMixEmpty")} />;
  }
  const otherLabel = (entry: SalesMixResult["series"][number]): string =>
    t("salesMixOther", { count: entry.categoryCount });
  return (
    <ChartTable
      caption={`${t("chartSalesMixTitle")} — ${serviceDate}`}
      columns={[
        { key: "category", header: t("tableCategory") },
        { key: "items", header: t("tableItemsSold"), numeric: true },
        { key: "revenue", header: t("tableGrossRevenue"), numeric: true },
        { key: "share", header: t("tableShare"), numeric: true },
      ]}
      rows={[
        ...series.map((entry, index) => ({
          id: entry.categoryId ?? `other-${index}`,
          cells: {
            category: (
              <span className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={cn("size-2.5 shrink-0 rounded-xs", salesMixColor(index).dot)}
                />
                {salesMixName(entry, locale, otherLabel(entry))}
              </span>
            ),
            items: formatInteger(locale, entry.itemsSold),
            revenue: formatCurrencyCAD(locale, entry.grossRevenueCents),
            share: formatPercentRate(locale, entry.share),
          },
        })),
        {
          id: "total",
          cells: {
            category: <span className="font-medium">{t("tableTotal")}</span>,
            items: formatInteger(locale, totalItemsSold),
            revenue: formatCurrencyCAD(locale, totalGrossCents),
            share: formatPercentRate(locale, 1, 0),
          },
        },
      ]}
    />
  );
}

function WaitlistFunnelChart({
  stages,
  conversionRate,
  avgActualWaitMin,
}: {
  stages: ReadonlyArray<WaitlistFunnelStage>;
  conversionRate: number | null;
  avgActualWaitMin: number;
}) {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const total = stages[0]?.count ?? 0;
  if (total <= 0) {
    return <ChartEmpty message={t("chartWaitlistEmpty")} />;
  }
  const seated = stages.find((stage) => stage.stage === "seated")?.count ?? 0;
  const rateLabel = conversionRate === null ? "—" : formatPercentRate(locale, conversionRate);
  return (
    <div data-testid="chart-waitlist-visual">
      <p id="chart-waitlist-summary" className="sr-only">
        {t("chartWaitlistAria", {
          total: formatInteger(locale, total),
          seated: formatInteger(locale, seated),
          rate: rateLabel,
        })}
      </p>
      <div className="flex flex-col gap-3.5">
        {stages.map((stage) => (
          <div key={stage.stage} className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <span className="text-sm font-medium text-ink">
                {t(WAITLIST_STAGE_KEYS[stage.stage])}
              </span>
              <span className="vif-tabular shrink-0 text-sm text-ink">
                <span className="font-semibold">{formatInteger(locale, stage.count)}</span>
                <span className="text-ink-2"> · {formatPercentRate(locale, stage.share)}</span>
              </span>
            </div>
            <div
              aria-hidden="true"
              className="h-6 w-full overflow-hidden rounded-xs bg-surface-sunken"
            >
              <div
                className={cn("h-full rounded-xs", WAITLIST_STAGE_BAR_CLASSES[stage.stage])}
                style={{
                  width: `${Math.min(100, Math.max(stage.share * 100, stage.count > 0 ? 2 : 0))}%`,
                }}
              />
            </div>
          </div>
        ))}
      </div>
      <p className="vif-tabular mt-4 text-xs text-ink-2">
        {t("chartWaitlistSummary", {
          rate: rateLabel,
          wait: formatDurationMinutes(locale, avgActualWaitMin),
        })}
      </p>
    </div>
  );
}

function WaitlistTable({
  stages,
  serviceDate,
}: {
  stages: ReadonlyArray<WaitlistFunnelStage>;
  serviceDate: string;
}) {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const total = stages[0]?.count ?? 0;
  if (stages.length === 0 || total <= 0) {
    return <ChartEmpty message={t("chartWaitlistEmpty")} />;
  }
  return (
    <ChartTable
      caption={`${t("chartWaitlistTitle")} — ${serviceDate}`}
      columns={[
        { key: "stage", header: t("tableStage") },
        { key: "count", header: t("tableParties"), numeric: true },
        { key: "share", header: t("tableShare"), numeric: true },
      ]}
      rows={stages.map((stage) => ({
        id: stage.stage,
        cells: {
          stage: t(WAITLIST_STAGE_KEYS[stage.stage]),
          count: formatInteger(locale, stage.count),
          share: formatPercentRate(locale, stage.share),
        },
      }))}
    />
  );
}

export function DashboardCharts({
  summary,
  canExport,
}: {
  summary: DashboardSummary;
  canExport: boolean;
}) {
  const t = useTranslations("dashboard");
  const { charts, date, kpis } = summary;
  const csvFor = (section: ReportCsvSection): string | null =>
    canExport ? dashboardCsvHref(summary, section) : null;

  return (
    <div
      className="grid grid-cols-1 gap-px border-t border-line bg-line lg:grid-cols-2"
      data-testid="dashboard-charts"
    >
      <ChartFigure
        id="chart-covers"
        title={t("chartCoversTitle")}
        subtitle={t("chartCoversSubtitle")}
        csvHref={csvFor("covers")}
        chart={<CoversByHourChart rows={charts.coversByHour} />}
        table={<CoversTable rows={charts.coversByHour} serviceDate={date} />}
      />
      <ChartFigure
        id="chart-turns"
        title={t("chartTurnsTitle")}
        subtitle={t("chartTurnsSubtitle")}
        csvHref={csvFor("turns")}
        chart={
          <TurnDistributionChart
            rows={charts.turnDistribution}
            averageMinutes={kpis.turnTime.value}
            sessions={kpis.sessionsCount}
          />
        }
        table={<TurnsTable rows={charts.turnDistribution} serviceDate={date} />}
      />
      <ChartFigure
        id="chart-sales-mix"
        title={t("chartSalesMixTitle")}
        subtitle={t("chartSalesMixSubtitle")}
        csvHref={csvFor("sales-mix")}
        chart={<SalesMixChart salesMix={charts.salesMix} />}
        table={<SalesMixTable salesMix={charts.salesMix} serviceDate={date} />}
      />
      <ChartFigure
        id="chart-waitlist"
        title={t("chartWaitlistTitle")}
        subtitle={t("chartWaitlistSubtitle")}
        csvHref={csvFor("waitlist")}
        chart={
          <WaitlistFunnelChart
            stages={charts.waitlistFunnel}
            conversionRate={summary.waitlist.conversionRate}
            avgActualWaitMin={summary.waitlist.avgActualWaitMin}
          />
        }
        table={<WaitlistTable stages={charts.waitlistFunnel} serviceDate={date} />}
      />
    </div>
  );
}
