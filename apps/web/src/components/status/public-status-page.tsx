"use client";

import {
  createTranslator,
  htmlLang,
  isLocale,
  type Locale,
  localeShortLabels,
  locales,
  type MessageKey,
} from "@vif/i18n";
import { Badge, Button, Card, SegmentedControl, StatusDot } from "@vif/ui";
import { Activity, LifeBuoy, LogIn, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchPublicStatus } from "@/features/observability/client";
import {
  alertRuleKey,
  alertSeverityTone,
  type ObservabilityComponentKey,
  type PublicStatus,
} from "@/features/observability/model";

const COMPONENTS: ReadonlyArray<ObservabilityComponentKey> = [
  "api",
  "sync",
  "kds",
  "payments",
  "hub",
];

const POLL_INTERVAL_MS = 30_000;

function stateTone(state: PublicStatus["status"]): "moss" | "amber" | "red" | "stone" {
  if (state === "ok") {
    return "moss";
  }
  if (state === "degraded") {
    return "amber";
  }
  if (state === "down") {
    return "red";
  }
  return "stone";
}

function stateKey(state: PublicStatus["status"]): MessageKey {
  if (state === "ok") {
    return "observability.states.ok";
  }
  if (state === "degraded") {
    return "observability.states.degraded";
  }
  if (state === "down") {
    return "observability.states.down";
  }
  return "observability.states.unknown";
}

function componentLabelKey(component: ObservabilityComponentKey): MessageKey {
  const keys: Record<ObservabilityComponentKey, MessageKey> = {
    api: "observability.components.api",
    sync: "observability.components.sync",
    kds: "observability.components.kds",
    payments: "observability.components.payments",
    hub: "observability.components.hub",
  };
  return keys[component];
}

function unreachableStatus(): PublicStatus {
  return {
    status: "down",
    updatedAt: new Date().toISOString(),
    components: {
      api: { status: "down" },
      sync: { status: "unknown" },
      kds: { status: "unknown" },
      payments: { status: "unknown" },
      hub: { status: "unknown" },
    },
    alerts: [],
    supportPath: "/support",
  };
}

function formatTime(iso: string, locale: Locale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

export function PublicStatusPage({ initialLocale }: { initialLocale: Locale }) {
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const tr = useMemo(() => createTranslator(locale), [locale]);
  const t = tr.t;
  const [status, setStatus] = useState<PublicStatus | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async (): Promise<void> => {
    setRefreshing(true);
    try {
      const next = await fetchPublicStatus();
      setStatus(next);
      setLoadError(false);
    } catch {
      setLoadError(true);
      setStatus((current) => current ?? unreachableStatus());
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = htmlLang[locale];
  }, [locale]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, POLL_INTERVAL_MS);
    return () => {
      clearInterval(timer);
    };
  }, [refresh]);

  const current = status;
  const handleRefresh = useCallback((): void => {
    void refresh();
  }, [refresh]);

  return (
    <main className="min-h-dvh bg-canvas text-ink" data-testid="status-page">
      <div className="mx-auto flex w-full max-w-[880px] flex-col gap-6 px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
            <Activity className="size-icon-md text-accent" strokeWidth={1.75} aria-hidden="true" />
            {t("common.venueName")} — {t("common.appName")}
          </p>
          <SegmentedControl
            label={t("status.languageLabel")}
            value={locale}
            size="lg"
            fullWidth={false}
            className="w-28"
            options={locales.map((value) => ({ value, label: localeShortLabels[value] }))}
            onValueChange={(value) => {
              if (isLocale(value)) {
                setLocale(value);
              }
            }}
          />
        </header>

        <Card padding="lg" className="flex flex-col gap-4">
          <div className="border-t-2 border-accent pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-accent">
              {t("status.eyebrow")}
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-ink sm:text-3xl">
              {t("status.title")}
            </h1>
            <p className="mt-2 max-w-[68ch] text-md text-ink-2">{t("status.intro")}</p>
          </div>

          {!current ? (
            <p className="text-sm text-ink-2">{t("status.loading")}</p>
          ) : (
            <>
              <div
                data-testid="status-overall"
                data-status={current.status}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface-sunken p-4"
              >
                <div className="flex flex-col gap-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-2">
                    {t("status.overallLabel")}
                  </p>
                  <StatusDot
                    label={t(stateKey(current.status))}
                    tone={stateTone(current.status)}
                    labelClassName="text-base font-semibold"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="tag" size="sm">
                    {t("status.updatedAt", { time: formatTime(current.updatedAt, locale) })}
                  </Badge>
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    loading={refreshing}
                    onClick={handleRefresh}
                    leadingIcon={
                      <RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                    }
                    data-testid="status-refresh"
                  >
                    {t("status.refresh")}
                  </Button>
                </div>
              </div>

              {loadError ? (
                <p role="alert" className="text-sm font-medium text-red">
                  {t("status.loadError")}
                </p>
              ) : null}

              <section className="flex flex-col gap-3">
                <h2 className="text-base font-semibold text-ink">{t("status.componentsTitle")}</h2>
                <ul className="grid gap-3 md:grid-cols-2">
                  {COMPONENTS.map((component) => {
                    const state = current.components[component].status;
                    return (
                      <li
                        key={component}
                        data-testid={`status-component-${component}`}
                        data-status={state}
                        className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface-sunken px-4 py-3"
                      >
                        <span className="text-sm font-medium text-ink">
                          {t(componentLabelKey(component))}
                        </span>
                        <StatusDot
                          label={t(stateKey(state))}
                          tone={stateTone(state)}
                          labelClassName="font-semibold"
                        />
                      </li>
                    );
                  })}
                </ul>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="text-base font-semibold text-ink">{t("status.alertsTitle")}</h2>
                {current.alerts.length === 0 ? (
                  <p data-testid="status-alerts-empty" className="text-sm text-ink-2">
                    {t("status.alertsEmpty")}
                  </p>
                ) : (
                  <ul data-testid="status-alerts" className="flex flex-col gap-2">
                    {current.alerts.map((alert) => (
                      <li
                        key={alert.ruleId}
                        className="flex flex-wrap items-center gap-2 rounded-md border border-amber bg-amber-soft p-3 text-sm text-ink"
                      >
                        <Badge variant="status" size="sm" tone={alertSeverityTone(alert.severity)}>
                          {alert.severity === "critical"
                            ? tr.t("observability.alertSeverityCritical")
                            : tr.t("observability.alertSeverityWarning")}
                        </Badge>
                        <span>{t(alertRuleKey(alert.ruleId) as MessageKey)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}

          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4 text-sm">
            <Link
              href="/support"
              className="inline-flex min-h-11 items-center gap-2 font-medium text-accent underline underline-offset-4"
              data-testid="status-support-link"
            >
              <LifeBuoy className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
              {t("status.supportLink")}
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center gap-2 font-medium text-ink-2 underline underline-offset-4"
              data-testid="status-login-link"
            >
              <LogIn className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
              {t("status.backToLogin")}
            </Link>
          </div>
        </Card>
      </div>
    </main>
  );
}
