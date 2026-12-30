"use client";

import { Badge, Button, Card, Input, StatusDot, Textarea } from "@vif/ui";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Link2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Unplug,
  WifiOff,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatMoneyCents } from "@/features/integrations/model";
import {
  checkMonerisTerminalHealth,
  connectMoneris,
  disconnectMoneris,
  fetchMonerisStatus,
  fetchPaymentList,
  MonerisApiError,
  pairMonerisTerminal,
  refundPayment,
  retryMoneris,
  syncMoneris,
  unpairMonerisTerminal,
} from "@/features/integrations/moneris-client";
import {
  intentModeKey,
  intentStatusKey,
  intentStatusTone,
  type MonerisStatus,
  monerisErrorKey,
  monerisJobStatusKey,
  monerisJobStatusTone,
  monerisJobTypeKey,
  monerisStateLabelKey,
  monerisStateTone,
  type PaymentList,
  paymentStatusKey,
  paymentStatusTone,
  refundStatusKey,
  settlementDiscrepancyAmounts,
  settlementFieldKey,
  terminalHealthKey,
  terminalHealthTone,
} from "@/features/integrations/moneris-model";
import { formatSyncTimestamp } from "@/features/sync/model";

const POLL_INTERVAL_MS = 10_000;

type NoticeKey =
  | "actionConnectSuccess"
  | "actionDisconnectSuccess"
  | "actionPairSuccess"
  | "actionUnpairSuccess"
  | "actionHealthSuccess"
  | "actionSyncSuccess"
  | "actionRetrySuccess"
  | "actionRefundSuccess"
  | "actionFailed"
  | "errorReauth"
  | "errorNotConnected"
  | "errorUnavailable"
  | "errorTerminalOffline"
  | "errorGeneric";

interface Notice {
  tone: "success" | "error";
  key: NoticeKey;
}

export function MonerisPanel({ venueId, canManage }: { venueId: string; canManage: boolean }) {
  const t = useTranslations("moneris");
  const locale = useLocale();
  const [status, setStatus] = useState<MonerisStatus | null>(null);
  const [payments, setPayments] = useState<PaymentList | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [action, setAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [terminalId, setTerminalId] = useState("");
  const [terminalLabel, setTerminalLabel] = useState("");
  const [refundTarget, setRefundTarget] = useState<string | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const mountedRef = useRef(true);
  const refreshInFlightRef = useRef(false);

  const refreshPayments = useCallback(async (): Promise<void> => {
    if (!venueId) {
      return;
    }
    try {
      const next = await fetchPaymentList(venueId);
      if (mountedRef.current) {
        setPayments(next);
      }
    } catch {
      // Payments refresh is best-effort; status exposes integration errors.
    }
  }, [venueId]);

  const refresh = useCallback(async (): Promise<void> => {
    if (!venueId || refreshInFlightRef.current) {
      return;
    }
    refreshInFlightRef.current = true;
    try {
      const [nextStatus, nextPayments] = await Promise.all([
        fetchMonerisStatus(venueId),
        fetchPaymentList(venueId),
      ]);
      if (!mountedRef.current) {
        return;
      }
      setStatus(nextStatus);
      setPayments(nextPayments);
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
    }, POLL_INTERVAL_MS);
    return () => {
      mountedRef.current = false;
      window.clearInterval(interval);
    };
  }, [canManage, refresh, venueId]);

  async function runAction(
    actionKey: string,
    request: () => Promise<MonerisStatus>,
    successKey: NoticeKey,
    onSuccess?: () => void,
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
        onSuccess?.();
      }
      await refreshPayments();
    } catch (error) {
      if (mountedRef.current) {
        const code = error instanceof MonerisApiError ? error.code : null;
        const key: NoticeKey =
          code === "reauth_required"
            ? "errorReauth"
            : code === "not_connected"
              ? "errorNotConnected"
              : code === "integration_error" || code === "network"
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

  async function submitRefund(paymentId: string): Promise<void> {
    if (action || refundReason.trim().length < 3) {
      return;
    }
    setAction("refund");
    setNotice(null);
    try {
      await refundPayment(venueId, paymentId, { reason: refundReason });
      if (mountedRef.current) {
        setRefundTarget(null);
        setRefundReason("");
        setNotice({ tone: "success", key: "actionRefundSuccess" });
      }
      await refresh();
    } catch (error) {
      if (mountedRef.current) {
        const code = error instanceof MonerisApiError ? error.code : null;
        setNotice({
          tone: "error",
          key: code === "reauth_required" ? "errorReauth" : "actionFailed",
        });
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
        <Button variant="secondary" onClick={() => void refresh()} data-testid="moneris-reload">
          {loadError ? t("refresh") : t("loading")}
        </Button>
      </Card>
    );
  }

  const busy = action !== null;
  const stateLabel = t(monerisStateLabelKey(status.state));
  const lastSyncText = status.lastSyncAt
    ? formatSyncTimestamp(status.lastSyncAt, locale)
    : t("neverSynced");
  const settlement = status.settlement;
  const errors = status.errors;
  const paymentRecords = payments?.payments ?? [];
  const intents = payments?.intents ?? [];

  return (
    <div data-testid="moneris-panel" className="flex flex-col gap-4">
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
            data-testid="moneris-status"
            data-state={status.state}
            className="flex flex-col items-start gap-1 sm:items-end"
          >
            <StatusDot label={stateLabel} tone={monerisStateTone(status.state)} />
            <span className="text-xs text-ink-2">
              {t("lastSync")} : {lastSyncText}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status.connected ? (
            <Button
              onClick={() =>
                void runAction("sync", () => syncMoneris(venueId), "actionSyncSuccess")
              }
              loading={action === "sync"}
              disabled={busy}
              data-testid="moneris-sync"
              leadingIcon={
                <RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
              }
            >
              {action === "sync" ? t("syncing") : t("syncSettlement")}
            </Button>
          ) : (
            <Button
              onClick={() =>
                void runAction("connect", () => connectMoneris(venueId), "actionConnectSuccess")
              }
              loading={action === "connect"}
              disabled={busy}
              data-testid="moneris-connect"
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
                void runAction("retry", () => retryMoneris(venueId), "actionRetrySuccess")
              }
              loading={action === "retry"}
              disabled={busy}
              data-testid="moneris-retry"
              leadingIcon={
                <RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
              }
            >
              {action === "retry" ? t("retrying") : t("retryErrors")}
            </Button>
          ) : null}
          <Button
            variant="secondary"
            onClick={() => void refresh()}
            loading={action === "refresh"}
            disabled={busy}
            data-testid="moneris-refresh"
          >
            {t("refresh")}
          </Button>
          {status.state !== "disconnected" ? (
            <Button
              variant="secondary"
              onClick={() =>
                void runAction(
                  "disconnect",
                  () => disconnectMoneris(venueId),
                  "actionDisconnectSuccess",
                )
              }
              loading={action === "disconnect"}
              disabled={busy}
              data-testid="moneris-disconnect"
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
            data-testid="moneris-notice"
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
              {t("tokenExpires", { time: formatSyncTimestamp(status.token.expiresAt, locale) })}
            </span>
          ) : null}
          {status.token?.refreshedAt ? (
            <span>
              {t("tokenRefreshed", {
                time: formatSyncTimestamp(status.token.refreshedAt, locale),
              })}
            </span>
          ) : null}
          <span>{t("credentialsHint")}</span>
          <span>{t("noCardDataNote")}</span>
          <span>{t("auditNote")}</span>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card padding="lg" className="flex flex-col gap-3" title={t("terminalsTitle")}>
          <div className="flex flex-wrap items-end gap-3">
            <Input
              label={t("terminalIdLabel")}
              placeholder={t("terminalIdPlaceholder")}
              value={terminalId}
              onChange={(event) => setTerminalId(event.target.value)}
              inputSize="lg"
              containerClassName="min-w-48 flex-1"
              data-testid="moneris-terminal-id"
            />
            <Input
              label={t("terminalLabelLabel")}
              placeholder={t("terminalLabelPlaceholder")}
              value={terminalLabel}
              onChange={(event) => setTerminalLabel(event.target.value)}
              inputSize="lg"
              containerClassName="min-w-40 flex-1"
              data-testid="moneris-terminal-label"
            />
            <Button
              onClick={() => {
                const id = terminalId.trim();
                const label = terminalLabel.trim();
                if (!id) {
                  return;
                }
                void runAction(
                  "pair",
                  () =>
                    pairMonerisTerminal(venueId, {
                      terminalId: id,
                      ...(label ? { label } : {}),
                    }),
                  "actionPairSuccess",
                  () => {
                    setTerminalId("");
                    setTerminalLabel("");
                  },
                );
              }}
              loading={action === "pair"}
              disabled={busy || terminalId.trim().length < 2}
              data-testid="moneris-pair"
            >
              {action === "pair" ? t("pairing") : t("pairTerminal")}
            </Button>
          </div>
          <p className="text-xs text-ink-2">
            {t("connectivitySummary", {
              paired: status.connectivity.pairedTerminals,
              healthy: status.connectivity.healthyTerminals,
              offline: status.connectivity.offlineTerminals,
            })}
          </p>
          <div data-testid="moneris-terminals">
            {status.terminals.length === 0 ? (
              <p className="text-sm text-ink-2">{t("noTerminals")}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {status.terminals.map((terminal) => (
                  <li
                    key={terminal.id}
                    data-testid={`moneris-terminal-${terminal.terminalId}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface-sunken px-3 py-2"
                  >
                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-ink">{terminal.label}</span>
                        <span className="text-xs text-ink-2">{terminal.terminalId}</span>
                        <Badge tone={terminal.status === "paired" ? "moss" : "stone"}>
                          {terminal.status === "paired"
                            ? t("terminalStatusPaired")
                            : t("terminalStatusUnpaired")}
                        </Badge>
                        <span data-testid={`moneris-terminal-health-${terminal.terminalId}`}>
                          <Badge
                            tone={terminalHealthTone(terminal.health)}
                            icon={
                              terminal.health === "offline" ? (
                                <WifiOff
                                  className="size-icon-sm"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                              ) : terminal.health === "healthy" ? (
                                <ShieldCheck
                                  className="size-icon-sm"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                              ) : undefined
                            }
                          >
                            {t(terminalHealthKey(terminal.health))}
                          </Badge>
                        </span>
                      </div>
                      <span className="text-xs text-ink-2">
                        {terminal.lastHealthCheckAt
                          ? t("lastHealthCheck", {
                              time: formatSyncTimestamp(terminal.lastHealthCheckAt, locale),
                            })
                          : t("neverChecked")}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={action === `health:${terminal.terminalId}`}
                        disabled={busy || terminal.status !== "paired"}
                        data-testid={`moneris-terminal-health-button-${terminal.terminalId}`}
                        onClick={() =>
                          void runAction(
                            `health:${terminal.terminalId}`,
                            () => checkMonerisTerminalHealth(venueId, terminal.terminalId),
                            "actionHealthSuccess",
                          )
                        }
                      >
                        {action === `health:${terminal.terminalId}`
                          ? t("checkingHealth")
                          : t("checkHealth")}
                      </Button>
                      {terminal.status === "paired" ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={action === `unpair:${terminal.terminalId}`}
                          disabled={busy}
                          data-testid={`moneris-terminal-unpair-${terminal.terminalId}`}
                          onClick={() =>
                            void runAction(
                              `unpair:${terminal.terminalId}`,
                              () => unpairMonerisTerminal(venueId, terminal.terminalId),
                              "actionUnpairSuccess",
                            )
                          }
                        >
                          {action === `unpair:${terminal.terminalId}`
                            ? t("unpairing")
                            : t("unpair")}
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card padding="lg" className="flex flex-col gap-3" title={t("settlementTitle")}>
          <div
            data-testid="moneris-offline-queue"
            className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface-sunken px-3 py-2 text-sm"
          >
            <span className="font-medium text-ink">{t("offlineQueueTitle")}</span>
            <span className="text-xs text-ink-2">
              {status.offlineQueue.queuedCount > 0
                ? t("offlineQueueSummary", {
                    count: status.offlineQueue.queuedCount,
                    limit: formatMoneyCents(locale, status.offlineQueue.limitCents),
                  })
                : t("offlineQueueEmpty")}
            </span>
          </div>
          {!settlement ? (
            <p className="text-sm text-ink-2">{t("settlementEmpty")}</p>
          ) : (
            <div
              data-testid="moneris-settlement"
              data-status={settlement.status}
              className="flex flex-col gap-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <p className="text-sm text-ink-2">
                    {t("settlementDate", { date: settlement.businessDate })}
                  </p>
                  <p className="text-xs text-ink-2">
                    {t("settlementBatch", { batch: settlement.batchRef })}
                  </p>
                </div>
                <span data-testid="moneris-settlement-status">
                  <Badge
                    tone={settlement.status === "matched" ? "moss" : "red"}
                    icon={
                      settlement.status === "matched" ? (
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
                    {settlement.status === "matched"
                      ? t("settlementMatched")
                      : t("settlementDiscrepancy", {
                          count: settlement.discrepancies.length,
                        })}
                  </Badge>
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-ink-2">
                    <tr>
                      <th className="pb-2 font-medium" />
                      <th className="pb-2 text-right font-medium">{t("settlementMoneris")}</th>
                      <th className="pb-2 text-right font-medium">{t("settlementVif")}</th>
                    </tr>
                  </thead>
                  <tbody className="vif-tabular">
                    <tr className="border-t border-line">
                      <th scope="row" className="py-2 font-normal text-ink-2">
                        {t("settlementGross")}
                      </th>
                      <td className="py-2 text-right text-ink">
                        {formatMoneyCents(locale, settlement.remoteGrossCents)}
                      </td>
                      <td className="py-2 text-right text-ink">
                        {formatMoneyCents(locale, settlement.localGrossCents)}
                      </td>
                    </tr>
                    <tr className="border-t border-line">
                      <th scope="row" className="py-2 font-normal text-ink-2">
                        {t("settlementRefunds")}
                      </th>
                      <td className="py-2 text-right text-ink">
                        {formatMoneyCents(locale, settlement.remoteRefundCents)}
                      </td>
                      <td className="py-2 text-right text-ink">
                        {formatMoneyCents(locale, settlement.localRefundCents)}
                      </td>
                    </tr>
                    <tr className="border-t border-line">
                      <th scope="row" className="py-2 font-medium text-ink">
                        {t("settlementNet")}
                      </th>
                      <td className="py-2 text-right font-medium text-ink">
                        {formatMoneyCents(locale, settlement.remoteNetCents)}
                      </td>
                      <td className="py-2 text-right font-medium text-ink">
                        {formatMoneyCents(locale, settlement.localNetCents)}
                      </td>
                    </tr>
                    {settlement.posSalesCents !== null ? (
                      <tr className="border-t border-line">
                        <th scope="row" className="py-2 font-normal text-ink-2">
                          {t("settlementPosSales")}
                        </th>
                        <td className="py-2 text-right text-ink">
                          {formatMoneyCents(locale, settlement.posSalesCents)}
                        </td>
                        <td className="py-2 text-right text-ink-2" />
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
              {settlement.discrepancies.length > 0 ? (
                <div
                  data-testid="moneris-discrepancies"
                  className="flex flex-col gap-2 rounded-md border border-red bg-red-soft px-3 py-2"
                >
                  <h3 className="text-sm font-medium text-red">
                    {t("settlementDiscrepanciesTitle")}
                  </h3>
                  <ul className="flex flex-col gap-1">
                    {settlement.discrepancies.map((entry) => {
                      const amounts = settlementDiscrepancyAmounts(entry, locale);
                      return (
                        <li
                          key={`${entry.field}-${entry.localCents ?? 0}-${entry.remoteCents ?? 0}`}
                          className="text-xs text-red"
                        >
                          {t("settlementDiscrepancyLine", {
                            field: t(settlementFieldKey(entry.field)),
                            local: amounts.local,
                            other: amounts.other,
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
        <div data-testid="moneris-errors" className="flex flex-col gap-2">
          {errors.length === 0 ? (
            <p className="text-sm text-ink-2">{t("errorsEmpty")}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {errors.map((job) => (
                <li
                  key={job.id}
                  data-testid={`moneris-error-${job.id}`}
                  data-status={job.status}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface-sunken px-3 py-2"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={monerisJobStatusTone(job.status)}>
                        {t(monerisJobStatusKey(job.status))}
                      </Badge>
                      <span className="text-sm font-medium text-ink">
                        {t(monerisJobTypeKey(job.jobType))}
                      </span>
                      <span className="text-xs text-ink-2">
                        {t("jobAttempts", { attempts: job.attempts, max: job.maxAttempts })}
                      </span>
                    </div>
                    <p className="text-xs text-ink">{t(monerisErrorKey(job.lastError))}</p>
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
                    data-testid={`moneris-retry-${job.id}`}
                    onClick={() =>
                      void runAction(
                        `retry:${job.id}`,
                        () => retryMoneris(venueId, { jobId: job.id }),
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

      <Card padding="lg" className="flex flex-col gap-3" title={t("paymentsTitle")}>
        <div data-testid="moneris-payments" className="flex flex-col gap-3">
          {paymentRecords.length === 0 ? (
            <p className="text-sm text-ink-2">{t("paymentsEmpty")}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {paymentRecords.map((payment) => {
                const canRefund =
                  payment.provider === "moneris" &&
                  payment.refundStatus !== "full" &&
                  !["declined", "failed", "voided"].includes(payment.status);
                return (
                  <li
                    key={payment.id}
                    data-testid={`moneris-payment-${payment.id}`}
                    data-status={payment.status}
                    className="flex flex-col gap-2 rounded-md border border-line px-3 py-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <CreditCard
                            className="size-icon-md text-ink-2"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span className="text-sm font-medium text-ink">{payment.provider}</span>
                          <Badge tone={paymentStatusTone(payment.status)}>
                            {t(paymentStatusKey(payment.status), { status: payment.status })}
                          </Badge>
                          {payment.refundStatus !== "none" ? (
                            <Badge tone={payment.refundStatus === "full" ? "red" : "amber"}>
                              {t(refundStatusKey(payment.refundStatus))}
                            </Badge>
                          ) : null}
                        </div>
                        <div className="vif-tabular flex flex-wrap gap-3 text-xs text-ink-2">
                          <span>
                            {t("paymentAmount")} : {formatMoneyCents(locale, payment.amountCents)}
                          </span>
                          <span>
                            {t("paymentTip")} : {formatMoneyCents(locale, payment.tipCents)}
                          </span>
                          <span>
                            {t("paymentTotal")} : {formatMoneyCents(locale, payment.totalCents)}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-3 text-xs text-ink-2">
                          {payment.providerRef ? (
                            <span>{t("providerRef", { ref: payment.providerRef })}</span>
                          ) : null}
                          {payment.authCode ? (
                            <span>{t("refundAuth", { code: payment.authCode })}</span>
                          ) : null}
                        </div>
                      </div>
                      {canRefund ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          data-testid={`moneris-refund-${payment.id}`}
                          onClick={() => {
                            setRefundTarget(payment.id);
                            setRefundReason("");
                          }}
                        >
                          {t("refundButton")}
                        </Button>
                      ) : null}
                    </div>
                    {payment.refunds.length > 0 ? (
                      <ul className="flex flex-col gap-1 border-t border-line pt-2">
                        {payment.refunds.map((refund) => (
                          <li
                            key={refund.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2"
                          >
                            <span>{t("providerRef", { ref: refund.providerRef })}</span>
                            <span className="vif-tabular text-ink">
                              {formatMoneyCents(locale, refund.amountCents)}
                            </span>
                            <span>{refund.reason}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {refundTarget === payment.id ? (
                      <div className="flex flex-col gap-2 rounded-md border border-line bg-surface-sunken p-3">
                        <h3 className="text-sm font-medium text-ink">{t("refundDialogTitle")}</h3>
                        <Textarea
                          label={t("refundReasonLabel")}
                          placeholder={t("refundReasonPlaceholder")}
                          value={refundReason}
                          onChange={(event) => setRefundReason(event.target.value)}
                          textareaSize="sm"
                          data-testid={`moneris-refund-reason-${payment.id}`}
                        />
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            loading={action === "refund"}
                            disabled={busy || refundReason.trim().length < 3}
                            data-testid={`moneris-refund-confirm-${payment.id}`}
                            onClick={() => void submitRefund(payment.id)}
                          >
                            {action === "refund" ? t("refunding") : t("refundConfirm")}
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busy}
                            data-testid="moneris-refund-cancel"
                            onClick={() => {
                              setRefundTarget(null);
                              setRefundReason("");
                            }}
                          >
                            {t("refundCancel")}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div
          data-testid="moneris-intents"
          className="flex flex-col gap-2 border-t border-line pt-3"
        >
          <h3 className="text-sm font-medium text-ink">{t("intentsTitle")}</h3>
          {intents.length === 0 ? (
            <p className="text-sm text-ink-2">{t("intentsEmpty")}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {intents.map((intent) => (
                <li
                  key={intent.id}
                  data-testid={`moneris-intent-${intent.id}`}
                  data-status={intent.status}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface-sunken px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={intentStatusTone(intent.status)}>
                      {t(intentStatusKey(intent.status), { status: intent.status })}
                    </Badge>
                    <span className="text-ink-2">{t(intentModeKey(intent.mode))}</span>
                    <span className="vif-tabular text-ink">
                      {formatMoneyCents(locale, intent.chargeCents)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 text-ink-2">
                    {intent.providerRef ? (
                      <span>{t("providerRef", { ref: intent.providerRef })}</span>
                    ) : null}
                    {intent.authCode ? (
                      <span>{t("refundAuth", { code: intent.authCode })}</span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </div>
  );
}
