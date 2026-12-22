"use client";

import { Button, cn, Dialog, Tooltip } from "@vif/ui";
import { ArrowDownRight, ArrowUpRight, Download, Info, Minus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import {
  dashboardCsvHref,
  formatComparisonDate,
  formatCurrencyCAD,
  formatDecimal,
  formatInteger,
  KPI_CSV_METRIC,
  KPI_METRICS,
  type KpiMetric,
  kpiDeltaDisplay,
  kpiValueText,
} from "@/features/dashboard/model";
import type { DashboardSummary } from "@/features/dashboard/types";

const KPI_KEYS: Record<KpiMetric, { label: string; definition: string; formula: string }> = {
  covers: {
    label: "kpiCovers",
    definition: "kpiCoversDefinition",
    formula: "kpiCoversFormula",
  },
  checkAverage: {
    label: "kpiCheckAverage",
    definition: "kpiCheckAverageDefinition",
    formula: "kpiCheckAverageFormula",
  },
  turnTime: {
    label: "kpiTurnTime",
    definition: "kpiTurnTimeDefinition",
    formula: "kpiTurnTimeFormula",
  },
  revPash: {
    label: "kpiRevPash",
    definition: "kpiRevPashDefinition",
    formula: "kpiRevPashFormula",
  },
};

export interface KpiBandProps {
  summary: DashboardSummary;
  canExport: boolean;
}

/**
 * Hairline-ruled KPI band at the top of the morning-after sheet: four figures
 * separated by 1 px `line` hairlines (no nested cards). Each cell is a full
 * drill-down target, carries its own definition tooltip, a signed delta against
 * the previous comparable service, and an explicit comparison line.
 */
export function KpiBand({ summary, canExport }: KpiBandProps) {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const [detail, setDetail] = useState<KpiMetric | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  // DESIGN.md 7.30: closing the drill-down returns focus to the KPI cell that opened it.
  useEffect(() => {
    if (detail === null && triggerRef.current) {
      triggerRef.current.focus();
      triggerRef.current = null;
    }
  }, [detail]);

  const comparisonText =
    summary.compare === "none"
      ? t("comparisonDisabled")
      : summary.comparison.hasData && summary.comparison.date
        ? t("comparisonVs", { date: formatComparisonDate(locale, summary.comparison.date) })
        : t("noComparison");

  const detailFigure = detail ? summary.kpis[detail] : null;
  const detailValue = detail && detailFigure ? kpiValueText(detail, detailFigure, locale) : "";
  const detailDelta = detail && detailFigure ? kpiDeltaDisplay(detail, detailFigure, locale) : null;

  let previousText = t("previousUnavailable");
  if (
    detail &&
    detailFigure &&
    summary.compare === "previous" &&
    summary.comparison.hasData &&
    detailFigure.previous !== null
  ) {
    const previousValue = kpiValueText(
      detail,
      { value: detailFigure.previous, previous: null, deltaPct: null, deltaValue: null },
      locale,
    );
    previousText = detailDelta
      ? t("previousValue", { value: previousValue, delta: detailDelta.label })
      : previousValue;
  }

  const basisText = (() => {
    if (!detail) {
      return "";
    }
    const kpis = summary.kpis;
    if (detail === "covers" || detail === "turnTime") {
      return t("basisSessions", { sessions: formatInteger(locale, kpis.sessionsCount) });
    }
    if (detail === "checkAverage") {
      return kpis.netSalesCents > 0 || kpis.sessionsCount > 0
        ? t("basisNetSales", { netSales: formatCurrencyCAD(locale, kpis.netSalesCents) })
        : t("basisUnavailable");
    }
    if (kpis.availableSeats <= 0 || kpis.hoursOpen <= 0) {
      return t("basisUnavailable");
    }
    return t("basisRevPash", {
      netSales: formatCurrencyCAD(locale, kpis.netSalesCents),
      seats: formatInteger(locale, kpis.availableSeats),
      hours: formatDecimal(locale, kpis.hoursOpen, 1),
    });
  })();

  return (
    <>
      <section
        aria-label={t("kpisLabel")}
        className="grid grid-cols-1 gap-px border-t border-line bg-line md:grid-cols-2 lg:grid-cols-4"
        data-testid="dashboard-kpis"
      >
        {KPI_METRICS.map((metric) => {
          const figure = summary.kpis[metric];
          const keys = KPI_KEYS[metric];
          const label = t(keys.label);
          const valueText = kpiValueText(metric, figure, locale);
          const delta = kpiDeltaDisplay(metric, figure, locale);
          const DeltaIcon =
            delta?.direction === "up"
              ? ArrowUpRight
              : delta?.direction === "down"
                ? ArrowDownRight
                : Minus;
          return (
            <div
              key={metric}
              className="relative flex flex-col gap-1.5 bg-surface px-4 py-4 transition-colors duration-[var(--motion-fast)] hover:bg-surface-raised sm:px-5 xl:px-6"
              data-testid={`kpi-${metric}`}
            >
              <div className="pointer-events-none relative z-10 flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-x-0.5">
                  <p className="text-xs font-medium text-ink-2">{label}</p>
                  <Tooltip content={t(keys.definition)}>
                    <button
                      type="button"
                      aria-label={t("kpiDefinitionLabel", { metric: label })}
                      className="vif-focus-ring pointer-events-auto -my-3 -mx-2.5 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink-2 transition-colors duration-[var(--motion-fast)] hover:text-ink"
                      data-testid={`kpi-info-${metric}`}
                    >
                      <Info className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </Tooltip>
                </div>
                {delta ? (
                  <span
                    className={cn(
                      "vif-tabular inline-flex shrink-0 items-center gap-0.5 pt-0.5 text-xs font-medium",
                      delta.tone === "moss" && "text-moss",
                      delta.tone === "red" && "text-red",
                      delta.tone === "stone" && "text-ink-2",
                    )}
                    data-testid={`kpi-delta-${metric}`}
                  >
                    <DeltaIcon className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
                    {delta.label}
                  </span>
                ) : null}
              </div>
              <p className="vif-tabular pointer-events-none relative z-10 text-2xl font-semibold text-ink">
                {valueText}
              </p>
              <p
                className="pointer-events-none relative z-10 text-xs font-normal text-ink-2"
                data-testid={`kpi-comparison-${metric}`}
              >
                {comparisonText}
              </p>
              <button
                type="button"
                className="vif-focus-ring absolute inset-0 z-0 focus-visible:z-20"
                aria-haspopup="dialog"
                aria-label={t("kpiDrilldownLabel", {
                  metric: label,
                  value: valueText,
                  comparison: comparisonText,
                })}
                onClick={(event) => {
                  triggerRef.current = event.currentTarget;
                  setDetail(metric);
                }}
                data-testid={`kpi-open-${metric}`}
              />
            </div>
          );
        })}
      </section>

      <Dialog
        open={detail !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDetail(null);
          }
        }}
        title={detail ? t(KPI_KEYS[detail].label) : ""}
        description={detail ? t(KPI_KEYS[detail].definition) : ""}
        closeLabel={t("close")}
        footer={
          detail ? (
            <>
              <Button type="button" variant="secondary" size="md" onClick={() => setDetail(null)}>
                {t("close")}
              </Button>
              {canExport ? (
                <Button
                  asChild
                  variant="primary"
                  size="md"
                  leadingIcon={
                    <Download className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                  }
                >
                  <a
                    href={dashboardCsvHref(summary, "kpis", KPI_CSV_METRIC[detail])}
                    download
                    data-testid="kpi-detail-export"
                  >
                    {t("exportCsv")}
                  </a>
                </Button>
              ) : null}
            </>
          ) : undefined
        }
      >
        {detail ? (
          <div className="flex flex-col gap-5" data-testid="kpi-detail-dialog">
            <div>
              <p className="vif-tabular text-3xl font-semibold text-ink">{detailValue}</p>
              <p className="mt-1 text-sm text-ink-2">{comparisonText}</p>
            </div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-[160px_minmax(0,1fr)]">
              <dt className="text-ink-2">{t("detailComparison")}</dt>
              <dd className="vif-tabular text-ink">{previousText}</dd>
              <dt className="text-ink-2">{t("detailFormula")}</dt>
              <dd className="text-ink">{t(KPI_KEYS[detail].formula)}</dd>
              <dt className="text-ink-2">{t("detailBasis")}</dt>
              <dd className="vif-tabular text-ink">{basisText}</dd>
            </dl>
          </div>
        ) : null}
      </Dialog>
    </>
  );
}
