"use client";

import { Button, buttonVariants, cn, Input, SegmentedControl, Select, Tooltip } from "@vif/ui";
import {
  ArrowRight,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  CircleCheck,
  Clock,
  CloudOff,
  Download,
  History,
  Info,
  Lock,
  RefreshCw,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import {
  type DashboardFilters,
  dashboardApiPath,
  dashboardCsvHref,
  dashboardPageHref,
  formatGeneratedAt,
  formatLongDate,
  INSIGHT_EVIDENCE_KEYS,
  INSIGHT_MESSAGE_KEYS,
  insightEvidenceHref,
  insightMessageValues,
  insightTone,
  SEVERITY_LABEL_KEYS,
  verdictTokens,
} from "@/features/dashboard/model";
import type {
  CompareMode,
  DashboardSummary,
  ReportService,
  ServiceInsight,
} from "@/features/dashboard/types";
import { DashboardCharts } from "./charts";
import { DashboardSkeleton } from "./dashboard-skeleton";
import { KpiBand } from "./kpi-band";

export type DashboardErrorCode = "unreachable" | "forbidden" | "generic";

export interface DashboardProps {
  venueId: string;
  canExport: boolean;
  initialSummary: DashboardSummary | null;
  initialError: DashboardErrorCode | null;
  initialFilters: DashboardFilters;
}

function serviceLabelKey(service: ReportService): string {
  if (service === "dinner") {
    return "serviceDinner";
  }
  if (service === "brunch") {
    return "serviceBrunch";
  }
  return "serviceAll";
}

function isMonday(dateIso: string): boolean {
  return new Date(`${dateIso}T12:00:00.000Z`).getUTCDay() === 1;
}

function hasSheetData(summary: DashboardSummary): boolean {
  return summary.dataState === "final" || summary.dataState === "in_progress";
}

function InsightList({ insights }: { insights: ReadonlyArray<ServiceInsight> }) {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  if (insights.length === 0) {
    return (
      <p
        className="mt-3 flex items-center gap-2 text-sm text-ink-2"
        data-testid="dashboard-insights-empty"
      >
        <CircleCheck
          className="size-icon-md shrink-0 text-moss"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        {t("insightsEmpty")}
      </p>
    );
  }
  return (
    <ul className="mt-3 flex flex-col divide-y divide-line">
      {insights.map((insight) => {
        const tone = insightTone(insight.severity);
        const toneClass =
          tone === "amber" ? "text-amber" : tone === "moss" ? "text-moss" : "text-indigo";
        const Icon =
          insight.severity === "warning"
            ? TriangleAlert
            : insight.severity === "positive"
              ? TrendingUp
              : Info;
        const message = t(
          INSIGHT_MESSAGE_KEYS[insight.code],
          insightMessageValues(insight, locale),
        );
        return (
          <li
            key={insight.code}
            className="flex flex-col gap-1.5 py-3.5 first:pt-0 last:pb-0 md:flex-row md:items-center md:justify-between md:gap-6"
            data-testid={`dashboard-insight-${insight.code}`}
          >
            <div className="flex items-start gap-3">
              <Icon
                className={cn("mt-0.5 size-icon-md shrink-0", toneClass)}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className={cn("text-2xs font-medium", toneClass)}>
                  {t(SEVERITY_LABEL_KEYS[insight.severity])}
                </p>
                <p className="mt-0.5 text-base text-ink">{message}</p>
              </div>
            </div>
            <a
              href={insightEvidenceHref(insight.evidence)}
              className="vif-focus-ring -mx-2 inline-flex min-h-11 shrink-0 items-center gap-1.5 self-start rounded-md px-2 text-sm font-medium text-accent-hover underline decoration-accent-hover/50 underline-offset-4 transition-colors duration-[var(--motion-fast)] hover:decoration-accent-hover md:self-center"
            >
              {t(INSIGHT_EVIDENCE_KEYS[insight.evidence])}
              <ArrowRight className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function DashboardSheet({ summary, canExport }: { summary: DashboardSummary; canExport: boolean }) {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const tokens = verdictTokens(summary, locale);
  const trendKey =
    tokens.trend === "faster"
      ? "verdictTrendFaster"
      : tokens.trend === "slower"
        ? "verdictTrendSlower"
        : tokens.trend === "steady"
          ? "verdictTrendSteady"
          : "verdictTrendUnknown";
  const verdict = tokens.inProgress
    ? t("verdictInProgress")
    : t("verdictFinal", {
        covers: tokens.covers,
        netSales: tokens.netSales,
        trend: t(trendKey, { minutes: tokens.minutes }),
      });
  const inProgress = summary.dataState === "in_progress";

  return (
    <article
      key={`${summary.date}-${summary.service}-${summary.compare}-${summary.generatedAt}`}
      className="overflow-hidden rounded-xl border border-line bg-surface"
      style={{ animation: "vif-fade-in var(--motion-base) var(--ease-standard)" }}
      data-testid="dashboard-sheet"
      data-state={summary.dataState}
    >
      <header className="flex flex-col gap-3 px-5 py-5 sm:px-6 sm:py-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-medium text-ink-2">
            <CalendarDays className="size-icon-md shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span data-testid="dashboard-dateline">
              {t(serviceLabelKey(summary.service))} · {formatLongDate(locale, summary.date)}
            </span>
          </p>
          <span
            className={cn(
              "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2 text-2xs font-medium",
              inProgress ? "bg-amber-soft text-amber" : "bg-moss-soft text-moss",
            )}
            data-testid="dashboard-status"
          >
            {inProgress ? (
              <Clock className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <CircleCheck className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
            )}
            {inProgress ? t("statusInProgress") : t("statusFinal")}
          </span>
        </div>
        <p
          className="vif-tabular max-w-[64ch] text-balance text-xl font-semibold leading-[30px] tracking-[-0.02em] text-ink sm:text-2xl sm:leading-[34px]"
          data-testid="dashboard-verdict"
        >
          {verdict}
        </p>
        {inProgress ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-md border border-amber bg-amber-soft px-3.5 py-2.5 text-sm text-ink"
            data-testid="dashboard-in-progress"
          >
            <Clock
              className="mt-0.5 size-icon-md shrink-0 text-amber"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <p>{t("inProgressBanner")}</p>
          </div>
        ) : null}
      </header>

      <KpiBand summary={summary} canExport={canExport} />

      <DashboardCharts summary={summary} canExport={canExport} />

      <section
        aria-label={t("insightsLabel")}
        className="border-t border-line px-5 py-5 sm:px-6 sm:py-6"
        data-testid="dashboard-insights"
      >
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-ink">{t("insightsTitle")}</h2>
          <p className="max-w-prose text-sm font-normal text-ink-2">{t("insightsSubtitle")}</p>
        </div>
        <InsightList insights={summary.insights} />
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line px-5 py-3 text-2xs text-ink-2 sm:px-6">
        <p className="vif-tabular">
          {t("generatedAt", {
            date: formatGeneratedAt(locale, summary.venue.timezone, summary.generatedAt),
          })}
        </p>
        <p>{t("boundaryNote", { timezone: summary.venue.timezone })}</p>
      </footer>
    </article>
  );
}

function DashboardEmpty({
  summary,
  onPickDate,
}: {
  summary: DashboardSummary;
  onPickDate: (date: string) => void;
}) {
  const t = useTranslations("dashboard");
  const showLatest =
    summary.latestServiceDate !== null && summary.latestServiceDate !== summary.date;

  let icon: ReactNode = <CalendarClock strokeWidth={1.75} />;
  let tone: "indigo" | "stone" = "indigo";
  let title: string = t("preServiceTitle");
  let description: string = t("preServiceBody");
  if (summary.dataState === "no_data") {
    icon = <CalendarOff strokeWidth={1.75} />;
    tone = "stone";
    title = t("noDataTitle");
    description = t("noDataBody");
  } else if (summary.dataState === "closed_day") {
    icon = <CalendarOff strokeWidth={1.75} />;
    tone = "stone";
    title = t("closedDayTitle");
    description =
      summary.service === "brunch"
        ? t("closedDayBrunchBody")
        : isMonday(summary.date)
          ? t("closedDayMondayBody")
          : t("closedDayOtherBody");
  }

  const showBookLine =
    summary.dataState === "pre_service" &&
    (summary.reservations.total > 0 || summary.waitlist.waiting > 0);

  const reservationsLink = (
    <a href="/reservations" className={buttonVariants({ variant: "secondary", size: "md" })}>
      {t("openReservations")}
    </a>
  );
  const latestButton = summary.latestServiceDate ? (
    <Button
      type="button"
      size="md"
      leadingIcon={<History className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />}
      onClick={() => onPickDate(summary.latestServiceDate as string)}
      data-testid="dashboard-open-latest"
    >
      {t("latestService")}
    </Button>
  ) : null;

  return (
    <DashboardMessagePanel
      icon={icon}
      tone={tone}
      title={title}
      description={description}
      testId="dashboard-empty"
      dataState={summary.dataState}
    >
      <div className="flex flex-wrap items-center justify-center gap-2">
        {showLatest && latestButton ? (
          <>
            {latestButton}
            {reservationsLink}
          </>
        ) : (
          <>
            {reservationsLink}
            {summary.date !== summary.today ? (
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => onPickDate(summary.today)}
              >
                {t("today")}
              </Button>
            ) : null}
          </>
        )}
      </div>
      {showBookLine ? (
        <div
          className="vif-tabular flex max-w-lg flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm text-ink-2"
          data-testid="dashboard-pre-service-book"
        >
          <span className="whitespace-nowrap">
            {t("preServiceBookReservations", {
              reservations: summary.reservations.total,
              covers: summary.reservations.reservedCovers,
            })}
          </span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">
            {t("preServiceBookWaitlist", { waiting: summary.waitlist.waiting })}
          </span>
        </div>
      ) : null}
    </DashboardMessagePanel>
  );
}

/**
 * Local message panel (empty, permission): DESIGN.md 7.26 anatomy without the
 * 2-line clamp, so French copy that grows +30 % wraps instead of truncating.
 */
function DashboardMessagePanel({
  icon,
  tone = "stone",
  title,
  description,
  testId,
  dataState,
  children,
}: {
  icon: ReactNode;
  tone?: "indigo" | "stone";
  title: string;
  description: string;
  testId: string;
  dataState?: string;
  children?: ReactNode;
}) {
  return (
    <div
      className="rounded-xl border border-line bg-surface"
      data-testid={testId}
      data-state={dataState}
    >
      <div className="flex flex-col items-center justify-center gap-4 px-5 py-12 text-center sm:px-6">
        <div
          className={cn(
            "flex size-16 shrink-0 items-center justify-center rounded-full",
            tone === "indigo" ? "bg-indigo-soft text-indigo" : "bg-stone-soft text-stone",
          )}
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

function DashboardErrorPanel({
  error,
  onRetry,
}: {
  error: DashboardErrorCode;
  onRetry: () => void;
}) {
  const t = useTranslations("dashboard");
  const forbidden = error === "forbidden";
  return (
    <div
      className="rounded-xl border border-line bg-surface"
      data-testid="dashboard-error"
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
              data-testid="dashboard-retry"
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

/**
 * Manager dashboard v1 (STEP-013, DESIGN.md 9.14): the morning-after account of
 * one service. Date, service, and comparison live in the URL; filters refresh
 * through the same-origin API proxy without a full reload; loading shows a
 * layout-matching skeleton only after 300 ms; going offline flips the sheet to
 * read-only with a calm banner.
 */
export function Dashboard({
  venueId,
  canExport,
  initialSummary,
  initialError,
  initialFilters,
}: DashboardProps) {
  const t = useTranslations("dashboard");
  const [filters, setFilters] = useState<DashboardFilters>(initialFilters);
  const [summary, setSummary] = useState<DashboardSummary | null>(initialSummary);
  const [error, setError] = useState<DashboardErrorCode | null>(initialError);
  const [loading, setLoading] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [offline, setOffline] = useState(false);
  const requestSeq = useRef(0);
  const summaryRef = useRef<DashboardSummary | null>(initialSummary);
  const filtersRef = useRef<DashboardFilters>(initialFilters);
  const wasOfflineRef = useRef(false);

  useEffect(() => {
    summaryRef.current = summary;
  }, [summary]);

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

  const loadSummary = useCallback(
    async (next: DashboardFilters) => {
      const requestId = requestSeq.current + 1;
      requestSeq.current = requestId;
      setLoading(true);
      setError(null);
      const requestFilters = {
        date: next.date ?? summaryRef.current?.date ?? null,
        service: next.service,
        compare: next.compare,
      };
      try {
        const response = await fetch(dashboardApiPath(venueId, requestFilters), {
          headers: { accept: "application/json" },
          cache: "no-store",
        });
        if (requestId !== requestSeq.current) {
          return;
        }
        if (response.status === 403) {
          setError("forbidden");
          return;
        }
        if (!response.ok) {
          setError("unreachable");
          return;
        }
        const data = (await response.json()) as DashboardSummary;
        if (requestId !== requestSeq.current) {
          return;
        }
        setSummary(data);
        setError(null);
        window.history.replaceState(
          null,
          "",
          dashboardPageHref({ date: data.date, service: data.service, compare: data.compare }),
        );
      } catch {
        if (requestId !== requestSeq.current) {
          return;
        }
        setError("unreachable");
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
        void loadSummary(filtersRef.current);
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
  }, [loadSummary]);

  const applyFilters = (patch: Partial<DashboardFilters>) => {
    const next: DashboardFilters = { ...filters, ...patch };
    setFilters(next);
    void loadSummary(next);
  };

  const effectiveDate = filters.date ?? summary?.date ?? "";
  const canDownload = Boolean(canExport && !offline && summary && hasSheetData(summary));

  let content: ReactNode;
  if (showSkeleton) {
    content = <DashboardSkeleton loadingLabel={t("loadingSkeleton")} />;
  } else if (error) {
    content = <DashboardErrorPanel error={error} onRetry={() => void loadSummary(filters)} />;
  } else if (!summary) {
    content = <DashboardErrorPanel error="unreachable" onRetry={() => void loadSummary(filters)} />;
  } else if (hasSheetData(summary)) {
    content = <DashboardSheet summary={summary} canExport={canExport} />;
  } else {
    content = <DashboardEmpty summary={summary} onPickDate={(date) => applyFilters({ date })} />;
  }

  return (
    <div data-testid="dashboard">
      <header className="sticky top-14 z-sticky border-b border-line bg-canvas">
        <div className="mx-auto flex min-h-16 w-full max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-ink">{t("title")}</h1>
            <p className="text-sm font-normal text-ink-2">{t("subtitle")}</p>
          </div>
          <div className="shrink-0">
            {canExport ? (
              canDownload && summary ? (
                <a
                  href={dashboardCsvHref(summary, "kpis")}
                  download
                  className={buttonVariants({ variant: "primary", size: "md" })}
                  data-testid="dashboard-export"
                >
                  <Download className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                  {t("exportCsv")}
                </a>
              ) : (
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  disabled
                  leadingIcon={
                    <Download className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                  }
                  data-testid="dashboard-export"
                >
                  {t("exportCsv")}
                </Button>
              )
            ) : (
              <Tooltip content={t("exportLockedHint")}>
                <button
                  type="button"
                  aria-disabled="true"
                  className="vif-focus-ring inline-flex h-11 cursor-not-allowed items-center gap-2 rounded-md border border-line bg-surface-sunken px-4 text-sm font-medium text-ink-2"
                  data-testid="dashboard-export-locked"
                >
                  <Lock className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                  {t("exportLocked")}
                </button>
              </Tooltip>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
        {offline ? (
          <div
            role="status"
            className="flex min-h-10 items-center gap-2.5 rounded-md border border-line-strong bg-stone-soft px-3.5 py-2 text-sm text-ink"
            data-testid="dashboard-offline"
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
          data-testid="dashboard-filters"
        >
          <div className="w-full sm:w-44">
            <Input
              label={t("dateLabel")}
              type="date"
              value={effectiveDate}
              inputSize="md"
              disabled={offline}
              onChange={(event) => {
                const value = event.target.value;
                if (value) {
                  applyFilters({ date: value });
                }
              }}
              data-testid="dashboard-date"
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
                  applyFilters({ service: value });
                }
              }}
            />
          </div>
          <div className="w-full sm:w-80">
            <Select
              label={t("compareLabel")}
              value={filters.compare}
              selectSize="md"
              disabled={offline}
              options={[
                { value: "previous", label: t("comparePrevious") },
                { value: "none", label: t("compareNone") },
              ]}
              onValueChange={(value) => {
                if (value === "previous" || value === "none") {
                  applyFilters({ compare: value as CompareMode });
                }
              }}
            />
          </div>
        </section>

        <p className="sr-only" role="status" aria-live="polite">
          {loading ? t("updating") : ""}
        </p>

        <div aria-busy={loading || undefined}>{content}</div>
      </div>
    </div>
  );
}

export function DashboardReserved() {
  const t = useTranslations("dashboard");
  return (
    <DashboardMessagePanel
      icon={<Lock strokeWidth={1.75} />}
      title={t("permissionTitle")}
      description={t("permissionBody")}
      testId="dashboard-permission"
    >
      <a href="/reservations" className={buttonVariants({ variant: "primary", size: "md" })}>
        {t("permissionAction")}
      </a>
    </DashboardMessagePanel>
  );
}
