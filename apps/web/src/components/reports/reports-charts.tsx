"use client";

import { Button, cn } from "@vif/ui";
import { ChartColumn, Table2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import {
  categoryName,
  classificationLabelKey,
  formatReportCell,
  formatReportDate,
  formatReportValue,
  localized,
  matrixClassCounts,
  matrixPointPosition,
} from "@/features/reports/model";
import type {
  MenuEngineeringCategory,
  MenuEngineeringClass,
  MenuEngineeringItem,
  ReportCell,
  ReportChart,
  ReportChartPoint,
  ReportColumn,
  ReportDocument,
  ReportTable,
} from "@/features/reports/types";

export function ReportDataTable({ table }: { table: ReportTable }) {
  const t = useTranslations("reports");
  const locale = useLocale();
  if (table.rows.length === 0 && !table.totals) {
    return (
      <p
        className="rounded-md border border-line bg-surface-sunken px-4 py-6 text-center text-sm text-ink-2"
        data-testid={`report-table-${table.id}`}
      >
        {t("tableEmpty")}
      </p>
    );
  }
  const alignClass = (column: ReportColumn): string =>
    column.unit === "text" || column.unit === "date" ? "text-left" : "text-right";
  const cellFor = (
    column: ReportColumn,
    row: Record<string, ReportCell>,
    isTotal: boolean,
    index: number,
  ): string => {
    const value = row[column.key];
    if (isTotal && index === 0 && (value === null || value === undefined)) {
      return t("tableTotal");
    }
    return formatReportCell(column, value, locale);
  };
  return (
    <div
      className="overflow-x-auto rounded-md border border-line"
      data-testid={`report-table-${table.id}`}
    >
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{localized(table.title, locale)}</caption>
        <thead>
          <tr className="h-10 border-b border-line bg-surface-sunken">
            {table.columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  "whitespace-nowrap px-3 text-xs font-medium text-ink-2",
                  alignClass(column),
                )}
              >
                {localized(column.label, locale)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr
              key={`${table.id}-${JSON.stringify(row)}`}
              className="h-11 border-b border-line last:border-b-0"
            >
              {table.columns.map((column) => (
                <td
                  key={column.key}
                  className={cn(
                    "px-3 py-2 align-middle text-ink",
                    column.unit === "text" || column.unit === "date"
                      ? "text-left"
                      : "vif-tabular text-right",
                  )}
                >
                  {formatReportCell(column, row[column.key], locale)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {table.totals ? (
          <tfoot>
            <tr className="h-11 border-t border-line-strong bg-surface-sunken">
              {table.columns.map((column, index) => (
                <td
                  key={column.key}
                  className={cn(
                    "px-3 py-2 align-middle font-medium text-ink",
                    column.unit === "text" || column.unit === "date"
                      ? "text-left"
                      : "vif-tabular text-right",
                  )}
                >
                  {table.totals ? cellFor(column, table.totals, true, index) : null}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}

function ChartEmpty() {
  const t = useTranslations("reports");
  return (
    <div className="flex min-h-36 items-center justify-center rounded-md border border-line bg-surface-sunken px-4 py-6 text-center">
      <p className="max-w-xs text-sm text-ink-2">{t("chartEmpty")}</p>
    </div>
  );
}

function pointLabel(point: ReportChartPoint, locale: string): string {
  return point.format === "date"
    ? formatReportDate(locale, point.key)
    : localized(point.label, locale);
}

function shortPointLabel(point: ReportChartPoint, locale: string): string {
  if (point.format === "date") {
    const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(point.key);
    return match ? `${match[2]}/${match[1]}` : point.key;
  }
  return localized(point.label, locale);
}

function VerticalBarChart({ chart }: { chart: ReportChart }) {
  const locale = useLocale();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(...chart.points.map((point) => point.value), 0);
  if (chart.points.length === 0 || max <= 0) {
    return <ChartEmpty />;
  }
  const activePoint = active === null ? null : (chart.points[active] ?? null);
  const labelStep = Math.ceil(
    chart.points.length / (chart.points.length > 14 ? 7 : chart.points.length),
  );
  return (
    <div data-testid={`chart-${chart.id}-visual`}>
      <div className="relative h-52">
        <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-between text-2xs text-ink-2">
          <span className="vif-tabular">{formatReportValue(chart.unit, max, locale)}</span>
          <span className="vif-tabular">0</span>
        </div>
        <div className="absolute inset-x-0 top-3 bottom-0">
          <div className="absolute inset-x-0 top-0 border-t border-line" aria-hidden="true" />
          <div className="absolute inset-x-0 top-1/2 border-t border-line" aria-hidden="true" />
          <div
            className="absolute inset-x-0 bottom-0 border-t border-line-strong"
            aria-hidden="true"
          />
          <div className="relative flex h-full items-end gap-px">
            {chart.points.map((point, index) => {
              const heightPct = Math.max(1.5, (point.value / max) * 100);
              const valueText = formatReportValue(chart.unit, point.value, locale);
              const labelText = pointLabel(point, locale);
              const metaText = point.meta ? localized(point.meta, locale) : "";
              return (
                <button
                  key={point.key}
                  type="button"
                  aria-label={`${labelText} : ${valueText}${metaText ? `. ${metaText}` : ""}`}
                  className="vif-focus-ring relative h-full min-w-0 flex-1 cursor-default rounded-xs"
                  onMouseEnter={() => setActive(index)}
                  onMouseLeave={() => setActive((current) => (current === index ? null : current))}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive((current) => (current === index ? null : current))}
                  data-testid={`report-chart-bar-${point.key}`}
                >
                  {chart.points.length <= 8 && point.value > 0 ? (
                    <span
                      className="vif-tabular pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 text-2xs leading-none text-ink-2"
                      style={{ bottom: `calc(${heightPct}% + 4px)` }}
                    >
                      {valueText}
                    </span>
                  ) : null}
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-1/2 w-full max-w-8 -translate-x-1/2 rounded-t-xs bg-accent"
                    style={{ height: `${point.value > 0 ? heightPct : 0}%` }}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="mt-1 flex" aria-hidden="true">
        {chart.points.map((point, index) => (
          <span
            key={point.key}
            className="min-w-0 flex-1 whitespace-nowrap text-center text-2xs leading-tight text-ink-2"
          >
            {index % labelStep === 0 || index === chart.points.length - 1
              ? shortPointLabel(point, locale)
              : ""}
          </span>
        ))}
      </div>
      <p className="mt-2 min-h-5 text-xs text-ink-2" role="status" aria-live="polite">
        {activePoint
          ? `${pointLabel(activePoint, locale)} : ${formatReportValue(chart.unit, activePoint.value, locale)}${activePoint.meta ? ` · ${localized(activePoint.meta, locale)}` : ""}`
          : ""}
      </p>
    </div>
  );
}

function HorizontalBarChart({
  chart,
  variant = "hbar",
}: {
  chart: ReportChart;
  variant?: "hbar" | "funnel";
}) {
  const locale = useLocale();
  if (chart.points.length === 0) {
    return <ChartEmpty />;
  }
  const max = Math.max(...chart.points.map((point) => point.value), 0);
  if (max <= 0) {
    return <ChartEmpty />;
  }
  return (
    <div data-testid={`chart-${chart.id}-visual`} className="flex flex-col gap-3.5">
      {chart.points.map((point, index) => {
        const width = Math.min(100, Math.max(0, (point.value / max) * 100));
        const labelText = pointLabel(point, locale);
        const valueText = formatReportValue(chart.unit, point.value, locale);
        const metaText = point.meta ? localized(point.meta, locale) : "";
        return (
          <div key={point.key} className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <span className="min-w-0 break-words text-sm font-medium text-ink">{labelText}</span>
              <span className="vif-tabular shrink-0 text-sm text-ink">
                <span className="font-semibold">{valueText}</span>
                {metaText ? (
                  <span className="text-ink-2">
                    {" — "}
                    {metaText}
                  </span>
                ) : null}
              </span>
            </div>
            <div
              aria-hidden="true"
              className={cn(
                "w-full overflow-hidden rounded-xs bg-surface-sunken",
                variant === "funnel" ? "h-6" : "h-3",
              )}
            >
              <div
                className={cn(
                  "h-full rounded-xs",
                  variant === "funnel" && index === chart.points.length - 1
                    ? "bg-moss"
                    : "bg-accent",
                )}
                style={{ width: `${width}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

const CLASS_COLOR: Record<MenuEngineeringClass, string> = {
  star: "var(--moss)",
  plowhorse: "var(--indigo)",
  puzzle: "var(--amber)",
  dog: "var(--stone)",
};

function MatrixShape({ classification }: { classification: MenuEngineeringClass }) {
  if (classification === "star") {
    return (
      <circle cx={0} cy={0} r={5} fill="currentColor" stroke="var(--surface)" strokeWidth={1.5} />
    );
  }
  if (classification === "plowhorse") {
    return (
      <rect
        x={-5}
        y={-5}
        width={10}
        height={10}
        fill="currentColor"
        stroke="var(--surface)"
        strokeWidth={1.5}
      />
    );
  }
  if (classification === "puzzle") {
    return (
      <polygon
        points="0,-6 6,5 -6,5"
        fill="currentColor"
        stroke="var(--surface)"
        strokeWidth={1.5}
      />
    );
  }
  return (
    <polygon
      points="0,-6 6,0 0,6 -6,0"
      fill="currentColor"
      stroke="var(--surface)"
      strokeWidth={1.5}
    />
  );
}

function LegendShape({
  classification,
  color,
}: {
  classification: MenuEngineeringClass;
  color: string;
}) {
  return (
    <svg width={14} height={14} viewBox="-8 -8 16 16" aria-hidden="true" style={{ color }}>
      <MatrixShape classification={classification} />
    </svg>
  );
}

function matrixPointLabel(
  item: MenuEngineeringItem,
  locale: string,
  t: ReturnType<typeof useTranslations>,
): string {
  const itemName = locale.startsWith("fr") ? item.nameFr : item.nameEn;
  return t("matrixPointLabel", {
    item: itemName,
    className: t(classificationLabelKey(item.classification)),
    margin: formatReportValue("money", item.cmCents, locale),
    popularity: formatReportValue("percent", item.popularityShare, locale),
  });
}

function QuadrantChart({
  chart,
  categories,
}: {
  chart: ReportChart;
  categories: ReadonlyArray<MenuEngineeringCategory> | null;
}) {
  const t = useTranslations("reports");
  const locale = useLocale();
  const [selectedId, setSelectedId] = useState<string>(categories?.[0]?.categoryId ?? "");
  if (!categories || categories.length === 0) {
    return <ChartEmpty />;
  }
  const selected = categories.find((entry) => entry.categoryId === selectedId) ?? categories[0];
  if (!selected) {
    return <ChartEmpty />;
  }
  const counts = matrixClassCounts(selected);
  const positions = selected.items.map((item) => ({
    item,
    position: matrixPointPosition(item, selected),
  }));
  positions.sort((a, b) => {
    const order: Record<MenuEngineeringClass, number> = {
      dog: 0,
      puzzle: 1,
      plowhorse: 2,
      star: 3,
    };
    return order[a.item.classification] - order[b.item.classification];
  });
  const plotted = positions.map((entry) => ({
    ...entry,
    px: 52 + (entry.position.x / 100) * 568,
    py: 18 + (1 - entry.position.y / 100) * 246,
  }));
  const thresholdX = 52 + ((positions[0]?.position.thresholdX ?? 0) / 100) * 568;
  const thresholdY = 18 + (1 - (positions[0]?.position.thresholdY ?? 0) / 100) * 246;
  const classes: ReadonlyArray<MenuEngineeringClass> = ["star", "plowhorse", "puzzle", "dog"];
  return (
    <div data-testid={`chart-${chart.id}-visual`}>
      <div className="mb-4 max-w-xs">
        <label htmlFor="menu-matrix-category" className="mb-1.5 block text-sm font-medium text-ink">
          {t("matrixCategoryLabel")}
        </label>
        <select
          id="menu-matrix-category"
          data-testid="menu-matrix-category"
          value={selected.categoryId}
          onChange={(event) => setSelectedId(event.target.value)}
          className="vif-focus-ring h-11 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink"
        >
          {categories.map((category) => (
            <option key={category.categoryId} value={category.categoryId}>
              {categoryName(category, locale)}
            </option>
          ))}
        </select>
      </div>
      <div className="overflow-x-auto">
        <svg
          viewBox="0 0 640 320"
          role="img"
          aria-label={localized(selected.ariaSummary, locale)}
          className="h-auto w-full min-w-[420px]"
        >
          <rect x={52} y={18} width={568} height={246} fill="var(--surface-sunken)" rx={4} />
          <line
            x1={52}
            y1={18 + 246}
            x2={620}
            y2={18 + 246}
            stroke="var(--line-strong)"
            strokeWidth={1}
          />
          <line x1={52} y1={18} x2={52} y2={18 + 246} stroke="var(--line-strong)" strokeWidth={1} />
          <line
            x1={thresholdX}
            y1={18}
            x2={thresholdX}
            y2={18 + 246}
            stroke="var(--ink-3)"
            strokeDasharray="4 4"
            strokeWidth={1}
          />
          <line
            x1={52}
            y1={thresholdY}
            x2={620}
            y2={thresholdY}
            stroke="var(--ink-3)"
            strokeDasharray="4 4"
            strokeWidth={1}
          />
          <text x={612} y={36} textAnchor="end" fontSize={11} fill="var(--moss)">
            {t("classStar")}
          </text>
          <text x={612} y={258} textAnchor="end" fontSize={11} fill="var(--ink-2)">
            {t("classPlowhorse")}
          </text>
          <text x={60} y={36} fontSize={11} fill="var(--ink-2)">
            {t("classPuzzle")}
          </text>
          <text x={60} y={258} fontSize={11} fill="var(--ink-3)">
            {t("classDog")}
          </text>
          <text x={336} y={306} textAnchor="middle" fontSize={11} fill="var(--ink-2)">
            {t("matrixAxisX")}
          </text>
          <text
            x={14}
            y={141}
            textAnchor="middle"
            fontSize={11}
            fill="var(--ink-2)"
            transform="rotate(-90 14 141)"
          >
            {t("matrixAxisY")}
          </text>
          {plotted.map(({ item, px, py }) => {
            const itemName = locale.startsWith("fr") ? item.nameFr : item.nameEn;
            const label = matrixPointLabel(item, locale, t);
            return (
              <g
                key={item.id}
                transform={`translate(${px},${py})`}
                aria-label={label}
                style={{ color: CLASS_COLOR[item.classification] }}
                data-testid={`matrix-point-${item.id}`}
              >
                <title>{`${itemName} — ${label}`}</title>
                <MatrixShape classification={item.classification} />
              </g>
            );
          })}
        </svg>
      </div>
      <ul
        className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-ink-2"
        aria-label={t("classLabel")}
      >
        {classes.map((classification) => (
          <li key={classification} className="inline-flex items-center gap-1.5">
            <LegendShape classification={classification} color={CLASS_COLOR[classification]} />
            <span>
              {t(classificationLabelKey(classification))} ({counts[classification]})
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-2" data-testid="menu-matrix-summary">
        {localized(selected.ariaSummary, locale)}
      </p>
    </div>
  );
}

function ChartVisual({ chart, document }: { chart: ReportChart; document: ReportDocument }) {
  if (chart.kind === "quadrant") {
    return <QuadrantChart chart={chart} categories={document.matrix?.categories ?? null} />;
  }
  if (chart.kind === "bar") {
    return <VerticalBarChart chart={chart} />;
  }
  if (chart.kind === "funnel") {
    return <HorizontalBarChart chart={chart} variant="funnel" />;
  }
  return <HorizontalBarChart chart={chart} />;
}

function ChartFigure({ chart, document }: { chart: ReportChart; document: ReportDocument }) {
  const t = useTranslations("reports");
  const locale = useLocale();
  const [showTable, setShowTable] = useState(false);
  const titleId = `report-chart-${chart.id}-title`;
  const summaryId = `report-chart-${chart.id}-summary`;
  return (
    <figure
      id={`report-chart-${chart.id}`}
      aria-labelledby={titleId}
      aria-describedby={summaryId}
      className="scroll-mt-36 border-b border-line p-5 last:border-b-0 sm:p-6"
      data-testid={`report-figure-${chart.id}`}
    >
      <figcaption className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 id={titleId} className="text-lg font-semibold text-ink">
            {localized(chart.title, locale)}
          </h3>
          <p className="mt-0.5 max-w-prose text-sm font-normal text-ink-2">
            {localized(chart.subtitle, locale)}
          </p>
        </div>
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
          data-testid={`report-chart-${chart.id}-table-toggle`}
        >
          {showTable ? t("viewChart") : t("viewTable")}
        </Button>
      </figcaption>
      <p id={summaryId} className="sr-only">
        {localized(chart.ariaSummary, locale)}
      </p>
      <div className="mt-4">
        {showTable ? (
          <ReportDataTable table={chart.table} />
        ) : (
          <ChartVisual chart={chart} document={document} />
        )}
      </div>
      <p className="mt-3 text-xs text-ink-2">{localized(chart.ariaSummary, locale)}</p>
    </figure>
  );
}

export function ReportCharts({ document }: { document: ReportDocument }) {
  const t = useTranslations("reports");
  if (document.charts.length === 0) {
    return null;
  }
  return (
    <section
      className="border-t border-line"
      data-testid="report-charts"
      aria-label={t("chartsLabel")}
    >
      {document.charts.map((chart) => (
        <ChartFigure key={chart.id} chart={chart} document={document} />
      ))}
    </section>
  );
}
