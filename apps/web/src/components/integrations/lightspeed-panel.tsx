"use client";

import { Badge, Button, Card, StatusDot } from "@vif/ui";
import { AlertTriangle, CheckCircle2, Link2, Lock, RefreshCw, Table2, Unplug } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  connectLightspeed,
  disconnectLightspeed,
  fetchLightspeedStatus,
  LightspeedApiError,
  retryLightspeed,
  syncLightspeed,
} from "@/features/integrations/client";
import {
  discrepancyFieldKey,
  formatMoneyCents,
  formatVariancePercent,
  LIGHTSPEED_POLL_INTERVAL_MS,
  type LightspeedStatus,
  lightspeedErrorKey,
  lightspeedJobStatusKey,
  lightspeedJobStatusTone,
  lightspeedJobTypeKey,
  lightspeedStateLabelKey,
  lightspeedStateTone,
} from "@/features/integrations/model";
import { formatSyncTimestamp } from "@/features/sync/model";

type NoticeKey =
  | "actionConnectSuccess"
  | "actionDisconnectSuccess"
  | "actionSyncSuccess"
  | "actionRetrySuccess"
  | "actionFailed"
  | "errorReauth"
  | "errorNotConnected"
  | "errorUnavailable"
  | "errorGeneric";

interface Notice {
  tone: "success" | "error";
  key: NoticeKey;
}

function recordNumber(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function recordString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === "string" ? value : "";
}

export function LightspeedPanel({ venueId, canManage }: { venueId: string; canManage: boolean }) {
  const t = useTranslations("integrations");
  const locale = useLocale();
  const [status, setStatus] = useState<LightspeedStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [action, setAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const mountedRef = useRef(true);
  const refreshInFlightRef = useRef(false);

  const refresh = useCallback(async (): Promise<void> => {
    if (!venueId || refreshInFlightRef.current) {
      return;
    }
    refreshInFlightRef.current = true;
    try {
      const next = await fetchLightspeedStatus(venueId);
      if (!mountedRef.current) {
        return;
      }
      setStatus(next);
      setLoadError(false);
      setLoading(false);
    } catch {
      if (!mountedRef.current) {
        return;
      }
      setLoadError(true);
      setLoading(false);
    } finally {
      refreshInFlightRef.current = false;
    }
  }, [venueId]);

  useEffect(() => {
    mountedRef.current = true;
    if (!canManage || !venueId) {
      setLoading(false);
      return () => {
        mountedRef.current = false;
      };
    }
    void refresh();
    const interval = window.setInterval(() => {
      void refresh();
    }, LIGHTSPEED_POLL_INTERVAL_MS);
    return () => {
      mountedRef.current = false;
      window.clearInterval(interval);
    };
  }, [canManage, refresh, venueId]);

  async function runAction(
    actionKey: string,
    request: () => Promise<LightspeedStatus>,
    successKey: NoticeKey,
  ): Promise<void> {
    if (action) {
      return;
    }
    setAction(actionKey);
    setNotice(null);
    try {
      const next = await request();
      if (mountedRef.current) {
        setStatus(next);
        setLoadError(false);
        setNotice({ tone: "success", key: successKey });
      }
    } catch (error) {
      if (mountedRef.current) {
        const code = error instanceof LightspeedApiError ? error.code : null;
        const key: NoticeKey =
          code === "reauth_required"
            ? "errorReauth"
            : code === "not_connected"
              ? "errorNotConnected"
              : code === "lightspeed_unavailable" || code === "network"
                ? "errorUnavailable"
                : "actionFailed";
        setNotice({ tone: "error", key });
        if (code === "reauth_required") {
          void refresh();
        }
      }
    } finally {
      if (mountedRef.current) {
        setAction(null);
      }
    }
  }

  if (!canManage) {
    return (
      <Card padding="lg" className="flex min-h-[240px] items-center justify-center">
        <div className="flex max-w-md flex-col items-center gap-3 text-center">
          <Lock className="size-icon-xl text-ink-2" strokeWidth={1.75} aria-hidden="true" />
          <h2 className="text-lg font-semibold text-ink">{t("lockedTitle")}</h2>
          <p className="text-sm text-ink-2">{t("lockedBody")}</p>
        </div>
      </Card>
    );
  }

  if (loading && !status) {
    return (
      <Card padding="lg" className="flex min-h-[200px] items-center justify-center">
        <p className="text-sm text-ink-2">{t("loading")}</p>
      </Card>
    );
  }

  if (!status) {
    return (
      <Card padding="lg" className="flex min-h-[200px] flex-col items-center justify-center gap-3">
        <AlertTriangle className="size-icon-lg text-red" strokeWidth={1.75} aria-hidden="true" />
        <p className="text-sm text-ink-2">{t("actionFailed")}</p>
        <Button variant="secondary" onClick={() => void refresh()} data-testid="lightspeed-reload">
          {loadError ? t("retry") : t("loading")}
        </Button>
      </Card>
    );
  }

  const busy = action !== null;
  const stateLabel = t(lightspeedStateLabelKey(status.state));
  const lastSyncText = status.lastSyncAt
    ? formatSyncTimestamp(status.lastSyncAt, locale)
    : t("neverSynced");
  const reconciliation = status.salesReconciliation;
  const lastMenu = status.lastMenuSync;
  const unmatchedCount = lastMenu?.unmatchedItems.length ?? 0;
  const errors = status.errors;

  return (
    <div data-testid="lightspeed-panel" className="flex flex-col gap-4">
      <Card padding="lg" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex max-w-2xl flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold text-ink">{t("title")}</h2>
              <Badge tone="stone">{t("sandboxBadge")}</Badge>
            </div>
            <p className="text-sm text-ink-2">{t("subtitle")}</p>
          </div>
          <div
            data-testid="lightspeed-status"
            data-state={status.state}
            className="flex flex-col items-start gap-1 sm:items-end"
          >
            <StatusDot label={stateLabel} tone={lightspeedStateTone(status.state)} />
            <span className="text-xs text-ink-2">
              {t("lastSync")} : {lastSyncText}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status.connected ? (
            <Button
              onClick={() =>
                void runAction("sync", () => syncLightspeed(venueId), "actionSyncSuccess")
              }
              loading={action === "sync"}
              disabled={busy}
              data-testid="lightspeed-sync"
              leadingIcon={
                <RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
              }
            >
              {action === "sync" ? t("syncing") : t("sync")}
            </Button>
          ) : (
            <Button
              onClick={() =>
                void runAction("connect", () => connectLightspeed(venueId), "actionConnectSuccess")
              }
              loading={action === "connect"}
              disabled={busy}
              data-testid="lightspeed-connect"
              leadingIcon={<Link2 className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />}
            >
              {action === "connect"
                ? t("connecting")
                : status.reauthRequired
                  ? t("reconnect")
                  : t("connect")}
            </Button>
          )}
          {status.connected && errors.length > 0 ? (
            <Button
              variant="secondary"
              onClick={() =>
                void runAction("retry", () => retryLightspeed(venueId), "actionRetrySuccess")
              }
              loading={action === "retry"}
              disabled={busy}
              data-testid="lightspeed-retry"
              leadingIcon={
                <RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
              }
            >
              {action === "retry" ? t("retrying") : t("retry")}
            </Button>
          ) : null}
          {status.state !== "disconnected" ? (
            <Button
              variant="secondary"
              onClick={() =>
                void runAction(
                  "disconnect",
                  () => disconnectLightspeed(venueId),
                  "actionDisconnectSuccess",
                )
              }
              loading={action === "disconnect"}
              disabled={busy}
              data-testid="lightspeed-disconnect"
              leadingIcon={
                <Unplug className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
              }
            >
              {action === "disconnect" ? t("disconnecting") : t("disconnect")}
            </Button>
          ) : null}
        </div>

        {notice ? (
          <div
            data-testid="lightspeed-notice"
            data-tone={notice.tone}
            role={notice.tone === "error" ? "alert" : "status"}
            className={[
              "flex items-center gap-2 rounded-md border px-3 py-2 text-sm",
              notice.tone === "error"
                ? "border-red bg-red-soft text-red"
                : "border-moss bg-moss-soft text-moss",
            ].join(" ")}
          >
            {notice.tone === "error" ? (
              <AlertTriangle
                className="size-icon-md shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2
                className="size-icon-md shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            )}
            <span>{t(notice.key)}</span>
          </div>
        ) : null}

        <div className="flex flex-col gap-1 border-t border-line pt-3 text-xs text-ink-2">
          {status.token?.expiresAt ? (
            <span>
              {t("tokenExpires", {
                time: formatSyncTimestamp(status.token.expiresAt, locale),
              })}
            </span>
          ) : null}
          {status.token?.refreshedAt ? (
            <span>
              {t("tokenRefreshed", {
                time: formatSyncTimestamp(status.token.refreshedAt, locale),
              })}
            </span>
          ) : null}
          <span>{t("oauthHint")}</span>
          <span>{t("auditNote")}</span>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card padding="lg" className="flex flex-col gap-3" title={t("menuSyncTitle")}>
          {lastMenu ? (
            <>
              <p data-testid="lightspeed-menu-summary" className="text-sm font-medium text-ink">
                {t("menuSyncSummary", {
                  mapped: lastMenu.mappedItems,
                  total: lastMenu.totalItems,
                  categories: lastMenu.mappedCategories,
                  modifiers: lastMenu.mappedModifierOptions,
                })}
              </p>
              <div
                data-testid="lightspeed-tables"
                className="flex items-center gap-2 text-sm text-ink-2"
              >
                <Table2 className="size-icon-md shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {t("tablesTitle")} :{" "}
                  {t("tablesSummary", {
                    mapped: status.tableMapping.mappedTables,
                    total: status.tableMapping.totalTables,
                  })}
                </span>
              </div>
              <div
                data-testid="lightspeed-unmatched"
                className="flex flex-col gap-2 border-t border-line pt-3"
              >
                <h3 className="text-sm font-medium text-ink">
                  {t("unmatchedTitle", { count: unmatchedCount })}
                </h3>
                {unmatchedCount === 0 ? (
                  <p className="text-sm text-ink-2">{t("unmatchedEmpty")}</p>
                ) : (
                  <ul className="flex flex-col gap-1.5">
                    {lastMenu.unmatchedItems.map((item) => (
                      <li
                        key={item.itemId}
                        data-testid={`lightspeed-unmatched-${item.itemId}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface-sunken px-3 py-2 text-sm"
                      >
                        <span className="font-medium text-ink">
                          {locale === "en-CA" && item.nameEn ? item.nameEn : item.nameFr}
                        </span>
                        <span className="text-xs text-ink-2">{t("unmatchedReason")}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-ink-2">{t("menuSyncEmpty")}</p>
          )}
        </Card>

        <Card padding="lg" className="flex flex-col gap-3" title={t("reconciliationTitle")}>
          {!reconciliation ? (
            <p className="text-sm text-ink-2">{t("reconciliationNone")}</p>
          ) : (
            <div
              data-testid="lightspeed-reconciliation"
              data-status={reconciliation.status}
              className="flex flex-col gap-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-ink-2">
                  {t("reconciliationDate", { date: reconciliation.businessDate })}
                </p>
                <span data-testid="lightspeed-reconciliation-status">
                  <Badge
                    tone={reconciliation.status === "matched" ? "moss" : "red"}
                    icon={
                      reconciliation.status === "matched" ? (
                        <CheckCircle2
                          className="size-icon-sm"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      ) : (
                        <AlertTriangle
                          className="size-icon-sm"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      )
                    }
                  >
                    {reconciliation.status === "matched"
                      ? t("reconciliationMatched")
                      : t("reconciliationDiscrepancy", {
                          count: reconciliation.discrepancies.length,
                        })}
                  </Badge>
                </span>
              </div>
              <p className="text-sm font-medium text-ink">
                {t("reconciliationVariance", {
                  percent: formatVariancePercent(reconciliation.varianceBps),
                })}
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-ink-2">
                    <tr>
                      <th className="pb-2 font-medium" />
                      <th className="pb-2 text-right font-medium">{t("reconciliationLocal")}</th>
                      <th className="pb-2 text-right font-medium">{t("reconciliationRemote")}</th>
                    </tr>
                  </thead>
                  <tbody className="vif-tabular">
                    <tr className="border-t border-line">
                      <th scope="row" className="py-2 font-normal text-ink-2">
                        {t("reconciliationNet")}
                      </th>
                      <td className="py-2 text-right text-ink">
                        {formatMoneyCents(locale, reconciliation.localNetCents)}
                      </td>
                      <td className="py-2 text-right text-ink">
                        {formatMoneyCents(locale, reconciliation.remoteNetCents)}
                      </td>
                    </tr>
                    <tr className="border-t border-line">
                      <th scope="row" className="py-2 font-normal text-ink-2">
                        {t("reconciliationTax")}
                      </th>
                      <td className="py-2 text-right text-ink">
                        {formatMoneyCents(locale, reconciliation.localTaxCents)}
                      </td>
                      <td className="py-2 text-right text-ink">
                        {formatMoneyCents(locale, reconciliation.remoteTaxCents)}
                      </td>
                    </tr>
                    <tr className="border-t border-line">
                      <th scope="row" className="py-2 font-normal text-ink-2">
                        {t("reconciliationTips")}
                      </th>
                      <td className="py-2 text-right text-ink">
                        {formatMoneyCents(locale, reconciliation.localTipsCents)}
                      </td>
                      <td className="py-2 text-right text-ink">
                        {formatMoneyCents(locale, reconciliation.remoteTipsCents)}
                      </td>
                    </tr>
                    <tr className="border-t border-line">
                      <th scope="row" className="py-2 font-medium text-ink">
                        {t("reconciliationTotal")}
                      </th>
                      <td className="py-2 text-right font-medium text-ink">
                        {formatMoneyCents(locale, reconciliation.localTotalCents)}
                      </td>
                      <td className="py-2 text-right font-medium text-ink">
                        {formatMoneyCents(locale, reconciliation.remoteTotalCents)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              {reconciliation.discrepancies.length > 0 ? (
                <div
                  data-testid="lightspeed-discrepancies"
                  className="flex flex-col gap-2 rounded-md border border-red bg-red-soft px-3 py-2"
                >
                  <h3 className="text-sm font-medium text-red">{t("discrepancyTitle")}</h3>
                  <ul className="flex flex-col gap-1">
                    {reconciliation.discrepancies.map((entry) => {
                      const field = recordString(entry, "field");
                      const localCents = recordNumber(entry, "localCents");
                      const remoteCents = recordNumber(entry, "remoteCents");
                      return (
                        <li
                          key={`${field}-${localCents}-${remoteCents}`}
                          className="text-xs text-red"
                        >
                          {t("discrepancyLine", {
                            field: t(discrepancyFieldKey(field)),
                            local: formatMoneyCents(locale, localCents),
                            remote: formatMoneyCents(locale, remoteCents),
                          })}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
            </div>
          )}
        </Card>
      </div>

      <Card padding="lg" className="flex flex-col gap-3" title={t("errorsTitle")}>
        <div data-testid="lightspeed-errors" className="flex flex-col gap-2">
          {errors.length === 0 ? (
            <p className="text-sm text-ink-2">{t("errorsEmpty")}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {errors.map((job) => (
                <li
                  key={job.id}
                  data-testid={`lightspeed-error-${job.id}`}
                  data-status={job.status}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface-sunken px-3 py-2"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={lightspeedJobStatusTone(job.status)}>
                        {t(lightspeedJobStatusKey(job.status))}
                      </Badge>
                      <span className="text-sm font-medium text-ink">
                        {t(lightspeedJobTypeKey(job.jobType))}
                      </span>
                      <span className="text-xs text-ink-2">
                        {t("jobAttempts", {
                          attempts: job.attempts,
                          max: job.maxAttempts,
                        })}
                      </span>
                    </div>
                    <p className="text-xs text-ink">{t(lightspeedErrorKey(job.lastError))}</p>
                    {job.lastError ? (
                      <code className="text-2xs text-ink-2">{job.lastError}</code>
                    ) : null}
                    {job.nextAttemptAt ? (
                      <span className="text-xs text-ink-2">
                        {t("jobNextAttempt", {
                          time: formatSyncTimestamp(job.nextAttemptAt, locale),
                        })}
                      </span>
                    ) : null}
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={action === `retry:${job.id}`}
                    disabled={busy}
                    data-testid={`lightspeed-retry-${job.id}`}
                    onClick={() =>
                      void runAction(
                        `retry:${job.id}`,
                        () => retryLightspeed(venueId, { jobId: job.id }),
                        "actionRetrySuccess",
                      )
                    }
                  >
                    {t("jobRetry")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <Card padding="lg" className="flex flex-col gap-3" title={t("jobsTitle")}>
        <p className="text-xs text-ink-2">
          {t("countsSummary", {
            pending: status.counts.pending,
            failed: status.counts.failed,
            dlq: status.counts.dlq,
          })}
        </p>
        <div data-testid="lightspeed-jobs" className="overflow-x-auto">
          <ul className="flex flex-col divide-y divide-line">
            {status.jobs.map((job) => (
              <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="flex items-center gap-2">
                  <Badge tone={lightspeedJobStatusTone(job.status)}>
                    {t(lightspeedJobStatusKey(job.status))}
                  </Badge>
                  <span className="text-sm text-ink">{t(lightspeedJobTypeKey(job.jobType))}</span>
                </div>
                <span className="text-xs text-ink-2">
                  {t("jobAttempts", { attempts: job.attempts, max: job.maxAttempts })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Card>
    </div>
  );
}
