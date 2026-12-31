"use client";

import { Button, buttonVariants, cn, Input, SegmentedControl, Tooltip } from "@vif/ui";
import {
  CalendarOff,
  CloudOff,
  Download,
  Info,
  Lock,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import type { ReportFilters } from "@/features/reports/model";
import {
  formatReportDate,
  formatReportKpi,
  formatReportTimestamp,
  localized,
  REPORT_NAV_KEYS,
  REPORT_NAV_ORDER,
  recommendationActionKey,
  reportApiPath,
  reportExportApiPath,
  reportExportDownloadPath,
  reportHasSmallSampleWarning,
  reportsPageHref,
  serviceLabelKey,
} from "@/features/reports/model";
import type {
  ReportDocument,
  ReportExportResponse,
  ReportId,
  ReportServiceFilter,
} from "@/features/reports/types";
import { ReportCharts, ReportDataTable } from "./reports-charts";

export type ReportsErrorCode = "unreachable" | "forbidden";

export interface ReportsWorkspaceProps {
  venueId: string;
  canExport: boolean;
  initialDocument: ReportDocument | null;
  initialError: ReportsErrorCode | null;
  initialFilters: ReportFilters;
}

function ReportsSkeleton({ label }: { label: string }) {
  return (
    <div
      className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 sm:p-6"
      data-testid="reports-loading"
      aria-busy="true"
    >
      <p className="sr-only" role="status">
        {label}
      </p>
      <div className="h-6 w-52 animate-pulse rounded-sm bg-surface-sunken" aria-hidden="true" />
      <div className="h-16 w-full animate-pulse rounded-md bg-surface-sunken" aria-hidden="true" />
      <div className="grid grid-cols-1 gap-px bg-line sm:grid-cols-3" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5].map((entry) => (
          <div key={entry} className="h-24 bg-surface p-4">
            <div className="h-3 w-24 animate-pulse rounded-xs bg-surface-sunken" />
            <div className="mt-3 h-7 w-28 animate-pulse rounded-xs bg-surface-sunken" />
          </div>
        ))}
      </div>
      <div className="h-56 w-full animate-pulse rounded-md bg-surface-sunken" aria-hidden="true" />
    </div>
  );
}

function ReportsMessagePanel({
  icon,
  title,
  description,
  testId,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  testId: string;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface" data-testid={testId}>
      <div className="flex flex-col items-center justify-center gap-4 px-5 py-12 text-center sm:px-6">
        <div
          className="flex size-16 shrink-0 items-center justify-center rounded-full bg-stone-soft text-stone"
          aria-hidden="true"
        >
          <span className="flex [&>svg]:size-icon-2xl">{icon}</span>
        </div>
        <div className="max-w-md">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          <p className="mt-1 text-balance text-base font-normal text-ink-2">{description}</p>
        </div>
        {children}
      </div>
    </div>
  );
}

function ReportsErrorPanel({ error, onRetry }: { error: ReportsErrorCode; onRetry: () => void }) {
  const t = useTranslations("reports");
  const forbidden = error === "forbidden";
  return (
    <div
      className="rounded-xl border border-line bg-surface"
      data-testid="reports-error"
      role="alert"
    >
      <div className="flex flex-col items-center gap-4 px-6 py-12 text-center">
        <div
          className={cn(
            "flex size-16 shrink-0 items-center justify-center rounded-full",
            forbidden ? "bg-stone-soft text-stone" : "bg-red-soft text-red",
          )}
          aria-hidden="true"
        >
          {forbidden ? (
            <Lock className="size-icon-2xl" strokeWidth={1.75} />
          ) : (
            <CloudOff className="size-icon-2xl" strokeWidth={1.75} />
          )}
        </div>
        <div className="max-w-md">
          <h2 className="text-lg font-semibold text-ink">
            {forbidden ? t("permissionTitle") : t("loadErrorTitle")}
          </h2>
          <p className="mt-1 text-base font-normal text-ink-2">
            {forbidden ? t("permissionBody") : t("loadErrorBody")}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {forbidden ? null : (
            <Button
              type="button"
              size="md"
              leadingIcon={
                <RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
              }
              onClick={onRetry}
              data-testid="reports-retry"
            >
              {t("retry")}
            </Button>
          )}
          <a href="/reservations" className={buttonVariants({ variant: "secondary", size: "md" })}>
            {forbidden ? t("permissionAction") : t("openReservations")}
          </a>
        </div>
      </div>
    </div>
  );
}

export function ReportsReserved() {
  const t = useTranslations("reports");
  return (
    <ReportsMessagePanel
      icon={<Lock strokeWidth={1.75} />}
      title={t("permissionTitle")}
      description={t("permissionBody")}
      testId="reports-permission"
    >
      <a href="/reservations" className={buttonVariants({ variant: "primary", size: "md" })}>
        {t("permissionAction")}
      </a>
    </ReportsMessagePanel>
  );
}

function KpiBand({ document }: { document: ReportDocument }) {
  const t = useTranslations("reports");
  const locale = useLocale();
  return (
    <section
      aria-label={t("kpisLabel")}
      className="grid grid-cols-1 gap-px border-t border-line bg-line sm:grid-cols-2 xl:grid-cols-3"
      data-testid="report-kpis"
    >
      {document.kpis.map((entry) => {
        const label = localized(entry.label, locale);
        const formula = entry.formula ? localized(entry.formula, locale) : "";
        const tooltip = formula
          ? `${localized(entry.definition, locale)} — ${t("formulaLabel")} : ${formula}`
          : localized(entry.definition, locale);
        return (
          <div
            key={entry.key}
            className="flex flex-col gap-1.5 bg-surface px-4 py-4 sm:px-5"
            data-testid={`report-kpi-${entry.key}`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-x-0.5">
                <p className="text-xs font-medium text-ink-2">{label}</p>
                <Tooltip content={tooltip}>
                  <button
                    type="button"
                    aria-label={t("kpiInfoLabel", { metric: label })}
                    className="vif-focus-ring -mx-2.5 -my-3 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink-2 transition-colors duration-[var(--motion-fast)] hover:text-ink"
                    data-testid={`report-kpi-info-${entry.key}`}
                  >
                    <Info className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </Tooltip>
              </div>
            </div>
            <p className="vif-tabular text-2xl font-semibold text-ink">
              {formatReportKpi(entry.value, entry.unit, locale)}
            </p>
            {entry.basis ? (
              <p className="text-xs font-normal text-ink-2">{localized(entry.basis, locale)}</p>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

function RecommendationsPanel({ document }: { document: ReportDocument }) {
  const t = useTranslations("reports");
  const locale = useLocale();
  if (document.recommendations.length === 0) {
    return null;
  }
  const actions = ["protect", "reprice", "promote", "remove"] as const;
  return (
    <section
      aria-labelledby="report-recommendations-title"
      className="border-t border-line px-5 py-5 sm:px-6 sm:py-6"
      data-testid="report-recommendations"
    >
      <div className="flex flex-col gap-1">
        <h3 id="report-recommendations-title" className="text-lg font-semibold text-ink">
          {t("recommendationsTitle")}
        </h3>
        <p className="max-w-prose text-sm font-normal text-ink-2">{t("recommendationsSubtitle")}</p>
      </div>
      <div className="mt-4 flex flex-col gap-4">
        {actions.map((action) => {
          const items = document.recommendations.filter((entry) => entry.action === action);
          if (items.length === 0) {
            return null;
          }
          return (
            <div key={action} data-testid={`report-recommendations-${action}`}>
              <h4 className="text-sm font-medium text-ink">{t(recommendationActionKey(action))}</h4>
              <ul className="mt-2 flex flex-wrap gap-2">
                {items.map((entry) => (
                  <li
                    key={entry.itemId}
                    className="inline-flex max-w-full flex-wrap items-baseline gap-x-1.5 rounded-full border border-line bg-surface-sunken px-3 py-1.5 text-sm text-ink"
                    data-testid={`report-recommendation-${entry.itemId}`}
                  >
                    <span className="font-medium">
                      {localized({ fr: entry.nameFr, en: entry.nameEn }, locale)}
                    </span>
                    <span className="text-ink-2">
                      {"·"}{" "}
                      {localized({ fr: entry.categoryNameFr, en: entry.categoryNameEn }, locale)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ReportSheet({ document }: { document: ReportDocument }) {
  const t = useTranslations("reports");
  const locale = useLocale();
  const hasWarning = reportHasSmallSampleWarning(document);
  return (
    <article
      className="overflow-hidden rounded-xl border border-line bg-surface"
      data-testid="report-sheet"
      data-report={document.report}
      data-empty={document.empty ? "true" : "false"}
    >
      <header className="flex flex-col gap-4 px-5 py-5 sm:px-6 sm:py-6">
        <h2
          className="text-xl font-semibold tracking-[-0.01em] text-ink"
          data-testid="report-title"
        >
          {localized(document.title, locale)}
        </h2>
        <dl
          className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3"
          data-testid="report-meta"
        >
          <div className="sm:col-span-2 lg:col-span-3">
            <dt className="text-2xs font-medium uppercase tracking-[0.02em] text-ink-2">
              {t("definitionLabel")}
            </dt>
            <dd className="mt-0.5 max-w-prose text-base text-ink" data-testid="report-definition">
              {localized(document.definition, locale)}
            </dd>
          </div>
          <div>
            <dt className="text-2xs font-medium uppercase tracking-[0.02em] text-ink-2">
              {t("venueLabel")}
            </dt>
            <dd className="mt-0.5 text-ink" data-testid="report-venue">
              {document.venue.name}
            </dd>
          </div>
          <div>
            <dt className="text-2xs font-medium uppercase tracking-[0.02em] text-ink-2">
              {t("rangeLabel")}
            </dt>
            <dd className="mt-0.5 text-ink" data-testid="report-range">
              {t("rangeValue", {
                from: formatReportDate(locale, document.range.from),
                to: formatReportDate(locale, document.range.to),
                days: document.range.days,
              })}
              {" · "}
              {t(serviceLabelKey(document.service))}
            </dd>
          </div>
          <div>
            <dt className="text-2xs font-medium uppercase tracking-[0.02em] text-ink-2">
              {t("generatedAtLabel")}
            </dt>
            <dd className="vif-tabular mt-0.5 text-ink" data-testid="report-generated-at">
              {formatReportTimestamp(locale, document.venue.timezone, document.generatedAt)}
            </dd>
          </div>
        </dl>
      </header>

      {hasWarning ? (
        <div
          role="status"
          className="mx-5 mb-5 flex items-start gap-2.5 rounded-md border border-amber bg-amber-soft px-3.5 py-3 text-sm text-ink sm:mx-6 sm:mb-6"
          data-testid="report-small-sample"
        >
          <TriangleAlert
            className="mt-0.5 size-icon-md shrink-0 text-amber"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div>
            <p className="font-medium">{t("smallSampleTitle")}</p>
            <p className="mt-0.5 text-ink-2">{t("smallSampleBody")}</p>
          </div>
        </div>
      ) : null}

      {document.empty ? (
        <div className="border-t border-line" data-testid="report-empty">
          <ReportsMessagePanel
            icon={<CalendarOff strokeWidth={1.75} />}
            title={t("emptyTitle")}
            description={t("emptyBody")}
            testId="report-empty-panel"
          />
        </div>
      ) : (
        <>
          <KpiBand document={document} />
          <RecommendationsPanel document={document} />
          <ReportCharts document={document} />
          {document.sections.map((section) => (
            <section
              key={section.id}
              id={`report-section-${section.id}`}
              aria-labelledby={`report-section-${section.id}-title`}
              className="scroll-mt-36 border-t border-line px-5 py-5 sm:px-6 sm:py-6"
              data-testid={`report-section-${section.id}`}
            >
              <div className="flex flex-col gap-1">
                <h3
                  id={`report-section-${section.id}-title`}
                  className="text-lg font-semibold text-ink"
                >
                  {localized(section.title, locale)}
                </h3>
                {section.description ? (
                  <p className="max-w-prose text-sm font-normal text-ink-2">
                    {localized(section.description, locale)}
                  </p>
                ) : null}
              </div>
              <div className="mt-4">
                <ReportDataTable table={section.table} />
              </div>
            </section>
          ))}
        </>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line px-5 py-3 text-2xs text-ink-2 sm:px-6">
        <p className="vif-tabular">
          {t("generatedAt", {
            date: formatReportTimestamp(locale, document.venue.timezone, document.generatedAt),
          })}
        </p>
        <p>{t("boundaryNote", { timezone: document.venue.timezone })}</p>
      </footer>
    </article>
  );
}

export function ReportsWorkspace({
  venueId,
  canExport,
  initialDocument,
  initialError,
  initialFilters,
}: ReportsWorkspaceProps) {
  const t = useTranslations("reports");
  const locale = useLocale();
  const [filters, setFilters] = useState<ReportFilters>(() =>
    initialDocument
      ? {
          report: initialDocument.report,
          from: initialDocument.range.from,
          to: initialDocument.range.to,
          service: initialDocument.service,
        }
      : initialFilters,
  );
  const [reportDoc, setReportDoc] = useState<ReportDocument | null>(initialDocument);
  const [error, setError] = useState<ReportsErrorCode | null>(initialError);
  const [loading, setLoading] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [rangeInvalid, setRangeInvalid] = useState(false);
  const [offline, setOffline] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportReady, setExportReady] = useState<string | null>(null);
  const [exportFailed, setExportFailed] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const requestSeq = useRef(0);
  const filtersRef = useRef(filters);
  const wasOfflineRef = useRef(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  useEffect(() => {
    if (!loading) {
      setShowSkeleton(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setShowSkeleton(true), 300);
    return () => window.clearTimeout(timer);
  }, [loading]);

  const loadReport = useCallback(
    async (next: ReportFilters) => {
      const requestId = requestSeq.current + 1;
      requestSeq.current = requestId;
      setLoading(true);
      setError(null);
      setExportReady(null);
      setExportFailed(false);
      try {
        const response = await fetch(
          reportApiPath(venueId, next.report, {
            from: next.from,
            to: next.to,
            service: next.service,
          }),
          { headers: { accept: "application/json" }, cache: "no-store" },
        );
        if (requestId !== requestSeq.current) {
          return;
        }
        if (response.status === 403) {
          setError("forbidden");
          return;
        }
        if (response.status === 422) {
          setRangeInvalid(true);
          return;
        }
        if (!response.ok) {
          setError("unreachable");
          return;
        }
        const data = (await response.json()) as ReportDocument;
        if (requestId !== requestSeq.current) {
          return;
        }
        setReportDoc(data);
        setError(null);
        setRangeInvalid(false);
        const resolved: ReportFilters = {
          report: data.report,
          from: data.range.from,
          to: data.range.to,
          service: data.service,
        };
        filtersRef.current = resolved;
        setFilters(resolved);
        window.history.replaceState(null, "", reportsPageHref(resolved));
      } catch {
        if (requestId === requestSeq.current) {
          setError("unreachable");
        }
      } finally {
        if (requestId === requestSeq.current) {
          setLoading(false);
        }
      }
    },
    [venueId],
  );

  useEffect(() => {
    const handleOnline = () => {
      setOffline(false);
      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        void loadReport(filtersRef.current);
      }
    };
    const handleOffline = () => {
      wasOfflineRef.current = true;
      setOffline(true);
    };
    setOffline(typeof navigator !== "undefined" && navigator.onLine === false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [loadReport]);

  const applyFilters = (patch: Partial<ReportFilters>) => {
    const next: ReportFilters = { ...filtersRef.current, ...patch };
    filtersRef.current = next;
    setFilters(next);
    if (!next.from || !next.to) {
      return;
    }
    if (next.from > next.to) {
      // Cancel any in-flight report response so it cannot overwrite the invalid range state.
      requestSeq.current += 1;
      setLoading(false);
      setShowSkeleton(false);
      setRangeInvalid(true);
      return;
    }
    setRangeInvalid(false);
    void loadReport(next);
  };

  const selectReport = (report: ReportId) => {
    applyFilters({ report });
  };

  const handleExport = async () => {
    if (!reportDoc) {
      return;
    }
    setExporting(true);
    setExportReady(null);
    setExportFailed(false);
    try {
      const response = await fetch(reportExportApiPath(venueId, reportDoc.report), {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          from: reportDoc.range.from,
          to: reportDoc.range.to,
          service: reportDoc.service,
        }),
      });
      if (!response.ok) {
        setExportFailed(true);
        return;
      }
      const payload = (await response.json()) as ReportExportResponse;
      const anchor = window.document.createElement("a");
      anchor.href = reportExportDownloadPath(payload.export.token);
      anchor.download = payload.export.filename;
      anchor.style.display = "none";
      window.document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setExportReady(payload.export.expiresAt);
    } catch {
      setExportFailed(true);
    } finally {
      setExporting(false);
    }
  };

  const canDownload = canExport && !offline && reportDoc !== null && !exporting;
  const exportTime =
    exportReady && reportDoc
      ? formatReportTimestamp(locale, reportDoc.venue.timezone, exportReady)
      : "";

  let content: ReactNode;
  if (showSkeleton) {
    content = <ReportsSkeleton label={t("loadingSkeleton")} />;
  } else if (error) {
    content = <ReportsErrorPanel error={error} onRetry={() => void loadReport(filters)} />;
  } else if (!reportDoc) {
    content = <ReportsErrorPanel error="unreachable" onRetry={() => void loadReport(filters)} />;
  } else {
    content = (
      <div
        key={`${reportDoc.report}-${reportDoc.range.from}-${reportDoc.range.to}-${reportDoc.service}-${reportDoc.generatedAt}`}
      >
        <ReportSheet document={reportDoc} />
      </div>
    );
  }

  return (
    <div data-testid="reports" data-hydrated={hydrated ? "true" : "false"}>
      <header className="sticky top-14 z-sticky border-b border-line bg-canvas">
        <div className="mx-auto flex min-h-16 w-full max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-ink">{t("title")}</h1>
            <p className="text-sm font-normal text-ink-2">{t("subtitle")}</p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            {canExport ? (
              <Button
                type="button"
                variant="primary"
                size="md"
                disabled={!canDownload}
                leadingIcon={
                  <Download className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                }
                onClick={() => void handleExport()}
                data-testid="reports-export"
              >
                {exporting ? t("exporting") : t("exportCsv")}
              </Button>
            ) : (
              <Tooltip content={t("exportLockedHint")}>
                <button
                  type="button"
                  aria-disabled="true"
                  className="vif-focus-ring inline-flex h-11 cursor-not-allowed items-center gap-2 rounded-md border border-line bg-surface-sunken px-4 text-sm font-medium text-ink-2"
                  data-testid="reports-export-locked"
                >
                  <Lock className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                  {t("exportLocked")}
                </button>
              </Tooltip>
            )}
            {exportReady ? (
              <p
                role="status"
                className="max-w-64 text-right text-2xs text-ink-2"
                data-testid="reports-export-status"
              >
                {t("exportReady", { time: exportTime })}
              </p>
            ) : null}
            {exportFailed ? (
              <p
                role="alert"
                className="max-w-64 text-right text-2xs text-red"
                data-testid="reports-export-error"
              >
                {t("exportError")}
              </p>
            ) : null}
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
        {offline ? (
          <div
            role="status"
            className="flex min-h-10 items-center gap-2.5 rounded-md border border-line-strong bg-stone-soft px-3.5 py-2 text-sm text-ink"
            data-testid="reports-offline"
          >
            <CloudOff
              className="size-icon-md shrink-0 text-ink-2"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <p>{t("offlineBanner")}</p>
          </div>
        ) : null}

        <section
          aria-label={t("filtersLabel")}
          className="flex flex-wrap items-end gap-3"
          data-testid="reports-filters"
        >
          <div className="w-full sm:w-44">
            <Input
              label={t("fromLabel")}
              type="date"
              value={filters.from ?? ""}
              inputSize="md"
              disabled={offline}
              onChange={(event) => {
                if (event.target.value) {
                  applyFilters({ from: event.target.value });
                }
              }}
              data-testid="reports-from"
            />
          </div>
          <div className="w-full sm:w-44">
            <Input
              label={t("toLabel")}
              type="date"
              value={filters.to ?? ""}
              inputSize="md"
              disabled={offline}
              onChange={(event) => {
                if (event.target.value) {
                  applyFilters({ to: event.target.value });
                }
              }}
              data-testid="reports-to"
            />
          </div>
          <div className="w-full sm:w-auto sm:min-w-64">
            <p className="mb-1.5 text-sm font-medium text-ink">{t("serviceLabel")}</p>
            <SegmentedControl
              label={t("serviceLabel")}
              value={filters.service}
              size="md"
              options={[
                { value: "all", label: t("serviceAllShort"), disabled: offline },
                { value: "dinner", label: t("serviceDinner"), disabled: offline },
                { value: "brunch", label: t("serviceBrunch"), disabled: offline },
              ]}
              onValueChange={(value) => {
                if (value === "all" || value === "dinner" || value === "brunch") {
                  applyFilters({ service: value as ReportServiceFilter });
                }
              }}
            />
          </div>
        </section>

        {rangeInvalid ? (
          <p
            role="alert"
            className="rounded-md border border-red bg-red-soft px-3.5 py-2 text-sm text-red"
            data-testid="reports-range-invalid"
          >
            {t("rangeInvalid")}
          </p>
        ) : null}

        <p className="sr-only" role="status" aria-live="polite">
          {loading ? t("updating") : ""}
        </p>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <aside className="w-full shrink-0 lg:w-60" data-testid="reports-nav-aside">
            <nav
              aria-label={t("navLabel")}
              className="flex gap-1 overflow-x-auto rounded-xl border border-line bg-surface p-2 lg:flex-col lg:overflow-visible"
              data-testid="reports-nav"
            >
              {REPORT_NAV_ORDER().map((report) => {
                const active = filters.report === report;
                return (
                  <a
                    key={report}
                    href={reportsPageHref({ ...filters, report })}
                    aria-current={active ? "page" : undefined}
                    data-testid={`report-nav-${report}`}
                    className={cn(
                      "vif-focus-ring inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors duration-[var(--motion-fast)]",
                      active
                        ? "bg-accent-soft text-accent-ink"
                        : "text-ink-2 hover:bg-surface-sunken hover:text-ink",
                    )}
                    onClick={(event) => {
                      if (
                        event.metaKey ||
                        event.ctrlKey ||
                        event.shiftKey ||
                        event.altKey ||
                        event.button !== 0
                      ) {
                        return;
                      }
                      event.preventDefault();
                      if (!active) {
                        selectReport(report);
                      }
                    }}
                  >
                    {t(REPORT_NAV_KEYS[report])}
                  </a>
                );
              })}
            </nav>
          </aside>

          <div className="min-w-0 flex-1" aria-busy={loading || undefined}>
            {content}
          </div>
        </div>
      </div>
    </div>
  );
}
