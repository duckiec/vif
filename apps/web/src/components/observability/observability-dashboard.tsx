"use client";

import { Badge, Button, buttonVariants, Card, StatusDot } from "@vif/ui";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CreditCard,
  Download,
  ExternalLink,
  LifeBuoy,
  RefreshCw,
  Server,
  ShieldCheck,
  UtensilsCrossed,
} from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import {
  downloadDiagnostics,
  evaluateObservabilityAlerts,
  fetchOverview,
} from "@/features/observability/client";
import {
  alertRuleKey,
  alertSeverityTone,
  checkText,
  formatObservabilityTime,
  healthLabelKey,
  healthTone,
  type ObservabilityComponentKey,
  type ObservabilityOverview,
  overallTone,
} from "@/features/observability/model";

const POLL_INTERVAL_MS = 15_000;

/** Helpers return full catalog keys for createTranslator; next-intl namespace expects relative keys. */
function relativeKey(key: string): string {
  return key.startsWith("observability.") ? key.slice("observability.".length) : key;
}

type Notice =
  | { tone: "success"; key: "evaluateSuccess" | "evaluateNone"; count?: number }
  | { tone: "error"; key: "evaluateError" | "exportError" };

interface ObservabilityDashboardProps {
  venueId: string;
  initialOverview: ObservabilityOverview | null;
  initialError: "unreachable" | "forbidden" | "generic" | null;
  canManage: boolean;
}

function overallLabelKey(
  state: ObservabilityOverview["overall"],
): "overallOk" | "overallDegraded" | "overallDown" | "overallUnknown" {
  switch (state) {
    case "ok":
      return "overallOk";
    case "degraded":
      return "overallDegraded";
    case "down":
      return "overallDown";
    default:
      return "overallUnknown";
  }
}

function HealthCard({
  component,
  title,
  icon,
  status,
  children,
}: {
  component: ObservabilityComponentKey;
  title: string;
  icon: ReactNode;
  status: ObservabilityOverview["overall"];
  children: ReactNode;
}) {
  const t = useTranslations("observability");
  return (
    <Card
      padding="lg"
      data-testid={`health-card-${component}`}
      data-health={status}
      className="flex flex-col gap-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-ink-2" aria-hidden="true">
            {icon}
          </span>
          <h2 className="text-base font-semibold text-ink">{title}</h2>
        </div>
        <StatusDot
          label={t(relativeKey(healthLabelKey(status)))}
          tone={healthTone(status)}
          labelClassName="font-semibold"
        />
      </div>
      <div className="flex flex-col gap-1.5 text-sm text-ink-2">{children}</div>
    </Card>
  );
}

export function ObservabilityDashboard({
  venueId,
  initialOverview,
  initialError,
  canManage,
}: ObservabilityDashboardProps) {
  const t = useTranslations("observability");
  const locale = useLocale();
  const [overview, setOverview] = useState<ObservabilityOverview | null>(initialOverview);
  const [loading, setLoading] = useState(initialOverview === null);
  const [loadError, setLoadError] = useState(initialError !== null && initialOverview === null);
  const [evaluating, setEvaluating] = useState(false);
  const [exportingDiagnostics, setExportingDiagnostics] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const mountedRef = useRef(true);
  const refreshInFlightRef = useRef(false);

  const refresh = useCallback(async (): Promise<void> => {
    if (!venueId || refreshInFlightRef.current) {
      return;
    }
    refreshInFlightRef.current = true;
    try {
      const next = await fetchOverview(venueId);
      if (mountedRef.current) {
        setOverview(next);
        setLoadError(false);
        setLoading(false);
      }
    } catch {
      if (mountedRef.current) {
        setLoadError(true);
        setLoading(false);
      }
    } finally {
      refreshInFlightRef.current = false;
    }
  }, [venueId]);

  useEffect(() => {
    mountedRef.current = true;
    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, POLL_INTERVAL_MS);
    return () => {
      mountedRef.current = false;
      clearInterval(timer);
    };
  }, [refresh]);

  async function handleEvaluate(): Promise<void> {
    if (!canManage || evaluating) {
      return;
    }
    setEvaluating(true);
    setNotice(null);
    try {
      const result = await evaluateObservabilityAlerts(venueId);
      const next = await fetchOverview(venueId);
      if (mountedRef.current) {
        setOverview(next);
        setLoadError(false);
        setLoading(false);
        setNotice({
          tone: "success",
          key: result.alerts.length > 0 ? "evaluateSuccess" : "evaluateNone",
          count: result.alerts.length,
        });
      }
    } catch {
      if (mountedRef.current) {
        setNotice({ tone: "error", key: "evaluateError" });
      }
    } finally {
      if (mountedRef.current) {
        setEvaluating(false);
      }
    }
  }

  async function handleDiagnostics(): Promise<void> {
    if (exportingDiagnostics) {
      return;
    }
    setExportingDiagnostics(true);
    setNotice(null);
    try {
      await downloadDiagnostics(venueId);
    } catch {
      if (mountedRef.current) {
        setNotice({ tone: "error", key: "exportError" });
      }
    } finally {
      if (mountedRef.current) {
        setExportingDiagnostics(false);
      }
    }
  }

  const noticeText =
    notice === null
      ? null
      : notice.key === "evaluateSuccess"
        ? t("evaluateSuccess", { count: notice.count ?? 0 })
        : notice.key === "evaluateNone"
          ? t("evaluateNone")
          : t(notice.key);

  return (
    <div data-testid="observability-dashboard" className="flex flex-col gap-5">
      {loading && !overview ? <p className="text-sm text-ink-2">{t("loading")}</p> : null}
      {loadError && !overview ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 text-sm font-medium text-red"
        >
          <span>{t("loadError")}</span>
          <Button type="button" variant="secondary" size="md" onClick={() => void refresh()}>
            {t("retry")}
          </Button>
        </div>
      ) : null}

      {overview ? (
        <>
          <Card padding="lg" data-testid="observability-overall" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex flex-col gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-2">
                  {t("overallLabel")}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusDot
                    label={t(overallLabelKey(overview.overall))}
                    tone={overallTone(overview.overall)}
                    labelClassName="text-base font-semibold"
                  />
                  <Badge variant="tag" size="sm">
                    {t("updatedAt", {
                      time: formatObservabilityTime(overview.serverTime, locale),
                    })}
                  </Badge>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  onClick={() => void refresh()}
                  leadingIcon={
                    <RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                  }
                  data-testid="observability-refresh"
                >
                  {t("refresh")}
                </Button>
                {canManage ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    loading={evaluating}
                    onClick={() => void handleEvaluate()}
                    leadingIcon={
                      <AlertTriangle
                        className="size-icon-md"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    }
                    data-testid="observability-evaluate-alerts"
                  >
                    {evaluating ? t("evaluating") : t("evaluateAlerts")}
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {canManage ? (
                <Link
                  href={`/api/venues/${encodeURIComponent(venueId)}/observability/log-bundle`}
                  className={buttonVariants({ variant: "secondary", size: "md" })}
                  data-testid="observability-export-bundle"
                >
                  <Download className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                  {t("exportBundle")}
                </Link>
              ) : null}
              <Button
                type="button"
                variant="secondary"
                size="md"
                loading={exportingDiagnostics}
                onClick={() => void handleDiagnostics()}
                leadingIcon={
                  <Download className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                }
                data-testid="observability-export-diagnostics"
              >
                {t("exportDiagnostics")}
              </Button>
              <Link
                href="/status"
                className={buttonVariants({ variant: "ghost", size: "md" })}
                data-testid="observability-status-link"
              >
                <ExternalLink className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                {t("statusPageLink")}
              </Link>
              <Link
                href="/support"
                className={buttonVariants({ variant: "ghost", size: "md" })}
                data-testid="observability-support-link"
              >
                <LifeBuoy className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                {t("supportRunbookLink")}
              </Link>
            </div>

            {noticeText ? (
              <p
                role={notice?.tone === "error" ? "alert" : "status"}
                aria-live={notice?.tone === "error" ? "assertive" : "polite"}
                data-testid="observability-notice"
                className={
                  notice?.tone === "error"
                    ? "text-sm font-medium text-red"
                    : "text-sm font-medium text-moss"
                }
              >
                {noticeText}
              </p>
            ) : null}
          </Card>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <HealthCard
              component="api"
              title={t("components.api")}
              icon={<Server className="size-icon-md" strokeWidth={1.75} />}
              status={overview.components.api.status}
            >
              <p data-testid="health-api-requests">
                {t("apiRequests", {
                  count: overview.components.api.requestCount,
                  minutes: overview.components.api.windowMinutes,
                })}
              </p>
              <p className="vif-tabular">
                {t("apiErrors", {
                  rate: overview.components.api.errorRatePct,
                  p95: overview.components.api.p95Ms,
                })}
              </p>
              <p>
                {t("apiDatabase", {
                  status:
                    overview.components.api.database.status === "up" ? t("apiUp") : t("apiDown"),
                  latency: overview.components.api.database.latencyMs,
                })}
              </p>
              <p>
                {t("apiRedis", {
                  status: overview.components.api.redis.status === "up" ? t("apiUp") : t("apiDown"),
                  latency: overview.components.api.redis.latencyMs,
                })}
              </p>
            </HealthCard>

            <HealthCard
              component="sync"
              title={t("components.sync")}
              icon={<Cloud className="size-icon-md" strokeWidth={1.75} />}
              status={overview.components.sync.status}
            >
              <p className="vif-tabular" data-testid="health-sync-pending">
                {t("syncPending", {
                  count: overview.components.sync.pendingCount,
                  failed: overview.components.sync.failedCount,
                  dlq: overview.components.sync.dlqCount,
                })}
              </p>
              <p className="vif-tabular">
                {t("syncConflicts", { count: overview.components.sync.openConflicts })}
              </p>
              <p className="vif-tabular">
                {t("syncLag", { seconds: overview.components.sync.lagSeconds })}
              </p>
              <p>
                {overview.components.sync.lastSyncAt
                  ? t("syncLast", {
                      time: formatObservabilityTime(overview.components.sync.lastSyncAt, locale),
                    })
                  : t("syncNever")}
              </p>
            </HealthCard>

            <HealthCard
              component="kds"
              title={t("components.kds")}
              icon={<UtensilsCrossed className="size-icon-md" strokeWidth={1.75} />}
              status={overview.components.kds.status}
            >
              <p data-testid="health-kds-online">
                {overview.components.kds.online
                  ? t("kdsOnline", { viewers: overview.components.kds.viewers })
                  : t("kdsOffline")}
              </p>
              <p className="vif-tabular">
                {t("kdsTickets", {
                  active: overview.components.kds.activeTickets,
                  late: overview.components.kds.lateTickets,
                })}
              </p>
              <p className="vif-tabular">
                {t("kdsOldest", { minutes: overview.components.kds.oldestTicketMinutes })}
              </p>
            </HealthCard>

            <HealthCard
              component="payments"
              title={t("components.payments")}
              icon={<CreditCard className="size-icon-md" strokeWidth={1.75} />}
              status={overview.components.payments.status}
            >
              {overview.components.payments.terminalCount === 0 &&
              overview.components.payments.intentsLastWindow === 0 ? (
                <p>{t("paymentsNoData")}</p>
              ) : (
                <>
                  <p className="vif-tabular">
                    {t("paymentsTerminals", {
                      healthy: Math.max(
                        0,
                        overview.components.payments.terminalCount -
                          overview.components.payments.unhealthyTerminals,
                      ),
                      total: overview.components.payments.terminalCount,
                    })}
                  </p>
                  {overview.components.payments.offlineTerminals > 0 ? (
                    <p className="vif-tabular">
                      {t("paymentsOffline", {
                        count: overview.components.payments.offlineTerminals,
                      })}
                    </p>
                  ) : null}
                  <p className="vif-tabular">
                    {t("paymentsIntents", {
                      count: overview.components.payments.intentsLastWindow,
                      minutes: overview.components.payments.windowMinutes,
                    })}
                  </p>
                  <p className="vif-tabular">
                    {t("paymentsFailures", {
                      failures: overview.components.payments.failuresLastWindow,
                      rate: overview.components.payments.failureRatePct,
                    })}
                  </p>
                </>
              )}
            </HealthCard>

            <HealthCard
              component="hub"
              title={t("components.hub")}
              icon={<ShieldCheck className="size-icon-md" strokeWidth={1.75} />}
              status={overview.components.hub.status}
            >
              <p data-testid="health-hub-seen">
                {overview.components.hub.lastSeenSeconds !== null
                  ? t("hubLastSeen", { seconds: overview.components.hub.lastSeenSeconds })
                  : t("hubNever")}
              </p>
              {overview.components.hub.instanceName || overview.components.hub.version ? (
                <p>
                  {t("hubVersion", {
                    version: overview.components.hub.version ?? "—",
                    name: overview.components.hub.instanceName ?? "—",
                  })}
                </p>
              ) : null}
              <p className="vif-tabular">
                {t("hubLag", { seconds: Math.round(overview.components.hub.syncLagMs / 1000) })}
              </p>
              <p>
                {t("hubReported", {
                  status: t(relativeKey(healthLabelKey(overview.components.hub.status))),
                })}
              </p>
              <p>
                {t("hubChecks", {
                  database: checkText(overview.components.hub.checks.database),
                  disk: checkText(overview.components.hub.checks.disk),
                  printer: checkText(overview.components.hub.checks.printer),
                  sync: checkText(overview.components.hub.checks.sync),
                })}
              </p>
            </HealthCard>

            <Card padding="lg" data-testid="observability-alerts" className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                {overview.alerts.length === 0 ? (
                  <CheckCircle2
                    className="size-icon-md text-moss"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                ) : (
                  <Activity
                    className="size-icon-md text-amber"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                )}
                <h2 className="text-base font-semibold text-ink">{t("alertsTitle")}</h2>
                {overview.alerts.length > 0 ? (
                  <Badge variant="count" size="sm">
                    {overview.alerts.length}
                  </Badge>
                ) : null}
              </div>
              {overview.alerts.length === 0 ? (
                <p data-testid="observability-no-alerts" className="text-sm text-ink-2">
                  {t("alertsEmpty")}
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {overview.alerts.map((alert) => (
                    <li
                      key={`${alert.ruleId}-${alert.firedAt}`}
                      data-testid={`observability-alert-${alert.ruleId}`}
                      className="flex flex-col gap-1 rounded-md border border-line bg-surface-sunken p-3"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="status" size="sm" tone={alertSeverityTone(alert.severity)}>
                          {alert.severity === "critical"
                            ? t("alertSeverityCritical")
                            : t("alertSeverityWarning")}
                        </Badge>
                        <span className="text-sm font-semibold text-ink">
                          {t(relativeKey(alertRuleKey(alert.ruleId)))}
                        </span>
                      </div>
                      <span className="vif-tabular text-xs text-ink-2">
                        {t("alertDetail", { value: alert.value, threshold: alert.threshold })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card
            padding="lg"
            data-testid="observability-diagnostics"
            className="flex flex-col gap-2"
          >
            <h2 className="text-base font-semibold text-ink">{t("diagnosticsTitle")}</h2>
            <p className="text-sm text-ink-2">
              {t("diagnosticsEnvironment", { environment: overview.environment })}
            </p>
            <p className="text-sm text-ink-2">
              {t("diagnosticsRelease", { release: overview.release })}
            </p>
            <p className="vif-tabular text-sm text-ink-2">
              {t("diagnosticsUptime", { seconds: overview.uptimeSeconds })}
            </p>
            <p className="text-sm text-ink-2">{t("diagnosticsSupport")}</p>
            <p className="text-xs text-ink-2">{t("diagnosticsRedaction")}</p>
          </Card>
        </>
      ) : null}
    </div>
  );
}
