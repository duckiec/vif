"use client";

import { Badge, Button, Card, StatusDot } from "@vif/ui";
import {
  AlertTriangle,
  Bell,
  Link2,
  Lock,
  Mail,
  MessageSquare,
  RefreshCw,
  Send,
  Unplug,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  connectNotificationProvider,
  disconnectNotificationProvider,
  fetchNotificationsStatus,
  NotificationsApiError,
  processDueNotifications,
  retryNotifications,
} from "@/features/integrations/notifications-client";
import {
  isLogDriver,
  NOTIFICATIONS_POLL_INTERVAL_MS,
  type NotificationProviderStatus,
  type NotificationRecord,
  type NotificationsStatus,
  notificationChannelKey,
  notificationDriverKey,
  notificationProviderKey,
  notificationProviderSubtitleKey,
  notificationStatusKey,
  notificationStatusTone,
  notificationsErrorKey,
  notificationsStateKey,
  notificationsStateTone,
  notificationTemplateKey,
  suppressionReasonKey,
} from "@/features/integrations/notifications-model";
import { formatSyncTimestamp } from "@/features/sync/model";

type NoticeKey =
  | "actionConnectSuccess"
  | "actionDisconnectSuccess"
  | "actionRetrySuccess"
  | "actionProcessSuccess"
  | "actionFailed"
  | "errorReauth"
  | "errorNotConnected"
  | "errorUnavailable"
  | "errorGeneric";

interface Notice {
  tone: "success" | "error";
  key: NoticeKey;
}

function errorKey(error: unknown): NoticeKey {
  if (error instanceof NotificationsApiError) {
    return notificationsErrorKey(error.code);
  }
  return "errorGeneric";
}

function ProviderCard({
  provider,
  driver,
  action,
  onConnect,
  onDisconnect,
}: {
  provider: NotificationProviderStatus;
  driver: string;
  action: string | null;
  onConnect: (provider: "twilio" | "postmark") => void;
  onDisconnect: (provider: "twilio" | "postmark") => void;
}) {
  const t = useTranslations("notificationSettings");
  const locale = useLocale();
  const label = t(notificationProviderKey(provider.provider));
  const lastSync = provider.lastSyncAt
    ? formatSyncTimestamp(provider.lastSyncAt, locale)
    : t("never");
  const stateLabel = t(notificationsStateKey(provider.state));
  const localDriver = isLogDriver(driver);
  return (
    <Card
      padding="md"
      className="flex flex-col gap-3"
      data-testid={`notifications-provider-${provider.provider}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          {provider.provider === "twilio" ? (
            <MessageSquare
              className="mt-0.5 size-icon-md text-ink-2"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          ) : (
            <Mail
              className="mt-0.5 size-icon-md text-ink-2"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          )}
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-ink">{label}</h3>
              <span data-testid={`notifications-provider-driver-${provider.provider}`}>
                <Badge tone={localDriver ? "stone" : "indigo"}>
                  {localDriver ? t("localDriverBadge") : t(notificationDriverKey(driver))}
                </Badge>
              </span>
            </div>
            <p className="text-sm text-ink-2">
              {t(notificationProviderSubtitleKey(provider.provider))}
            </p>
          </div>
        </div>
        <span data-testid={`notifications-provider-state-${provider.provider}`}>
          <StatusDot label={stateLabel} tone={notificationsStateTone(provider.state)} />
        </span>
      </div>
      {localDriver ? (
        <p className="text-xs text-ink-2">{t("localLogNote")}</p>
      ) : driver === "smtp" ? (
        <p className="text-xs text-ink-2">{t("smtpDriverNote")}</p>
      ) : !provider.connected ? (
        <p className="text-xs text-ink-2">{t("providerNotConfigured")}</p>
      ) : null}
      <dl className="grid grid-cols-1 gap-1 text-xs text-ink-2 sm:grid-cols-2">
        <div>
          <dt className="inline">{t("lastSync")}: </dt>
          <dd className="inline font-medium text-ink">{lastSync}</dd>
        </div>
        <div>
          <dt className="inline">{t("fromLabel")}: </dt>
          <dd className="inline font-medium text-ink">{provider.fromAddress}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button
          variant={provider.connected ? "secondary" : "primary"}
          size="md"
          onClick={() => onConnect(provider.provider)}
          disabled={action !== null}
          leadingIcon={<Link2 className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />}
          data-testid={`notifications-connect-${provider.provider}`}
        >
          {t("connect")}
        </Button>
        <Button
          variant="secondary"
          size="md"
          onClick={() => onDisconnect(provider.provider)}
          disabled={action !== null || !provider.connection}
          leadingIcon={<Unplug className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />}
          data-testid={`notifications-disconnect-${provider.provider}`}
        >
          {t("disconnect")}
        </Button>
      </div>
      <p className="text-xs text-ink-2">{t("auditNote")}</p>
    </Card>
  );
}

function RecentRow({
  record,
  action,
  onRetry,
}: {
  record: NotificationRecord;
  action: string | null;
  onRetry: (notificationId: string) => void;
}) {
  const t = useTranslations("notificationSettings");
  const locale = useLocale();
  const canRetry = ["failed", "dlq", "retry"].includes(record.status);
  return (
    <tr data-testid={`notifications-row-${record.id}`}>
      <td className="px-3 py-2">{t(notificationChannelKey(record.channel))}</td>
      <td className="px-3 py-2">{t(notificationTemplateKey(record.template))}</td>
      <td className="px-3 py-2 font-mono text-xs">{record.recipientMasked}</td>
      <td className="px-3 py-2">
        <Badge tone={notificationStatusTone(record.status)}>
          {t(notificationStatusKey(record.status))}
        </Badge>
      </td>
      <td className="px-3 py-2 tabular-nums">
        {record.attempts}/{record.maxAttempts}
      </td>
      <td className="px-3 py-2">{formatSyncTimestamp(record.createdAt, locale)}</td>
      <td className="px-3 py-2 text-xs text-ink-2">{record.lastError ?? ""}</td>
      <td className="px-3 py-2">
        {canRetry ? (
          <Button
            variant="secondary"
            size="sm"
            disabled={action !== null}
            onClick={() => onRetry(record.id)}
            data-testid={`notifications-row-retry-${record.id}`}
          >
            {t("retryOne")}
          </Button>
        ) : null}
      </td>
    </tr>
  );
}

export function NotificationsPanel({
  venueId,
  canManage,
}: {
  venueId: string;
  canManage: boolean;
}) {
  const t = useTranslations("notificationSettings");
  const locale = useLocale();
  const [status, setStatus] = useState<NotificationsStatus | null>(null);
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
      const next = await fetchNotificationsStatus(venueId);
      if (!mountedRef.current) {
        return;
      }
      setStatus(next);
      setLoadError(false);
      setLoading(false);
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
    if (!canManage || !venueId) {
      setLoading(false);
      return () => {
        mountedRef.current = false;
      };
    }
    void refresh();
    const interval = window.setInterval(() => {
      void refresh();
    }, NOTIFICATIONS_POLL_INTERVAL_MS);
    return () => {
      mountedRef.current = false;
      window.clearInterval(interval);
    };
  }, [canManage, refresh, venueId]);

  async function runAction(
    actionKey: string,
    request: () => Promise<NotificationsStatus>,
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
        setNotice({ tone: "error", key: errorKey(error) });
      }
    } finally {
      if (mountedRef.current) {
        setAction(null);
      }
    }
  }

  if (!canManage) {
    return (
      <Card
        padding="lg"
        className="flex min-h-[200px] items-center justify-center"
        data-testid="notifications-panel"
      >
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
      <Card
        padding="lg"
        className="flex min-h-[200px] items-center justify-center"
        data-testid="notifications-panel"
      >
        <div className="flex flex-col items-center gap-3">
          <RefreshCw
            className="size-icon-lg animate-spin text-ink-2"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <p className="text-sm text-ink-2">{t("loading")}</p>
        </div>
      </Card>
    );
  }

  if (!status) {
    return (
      <Card padding="lg" className="flex flex-col gap-3" data-testid="notifications-panel">
        <div className="flex items-center gap-2">
          <AlertTriangle className="size-icon-md text-red" strokeWidth={1.75} aria-hidden="true" />
          <h2 className="text-lg font-semibold text-ink">{t("alertsTitle")}</h2>
        </div>
        <p className="text-sm text-ink-2">
          {loadError ? t("errorGeneric") : t("errorUnavailable")}
        </p>
        <Button
          variant="secondary"
          size="md"
          onClick={() => void refresh()}
          data-testid="notifications-reload"
        >
          {t("refresh")}
        </Button>
      </Card>
    );
  }

  const stateLabel = t(notificationsStateKey(status.state));
  const failedTotal = status.counts.failed + status.counts.dlq;
  const localLogActive = isLogDriver(status.drivers.sms) || isLogDriver(status.drivers.email);
  const latestProviderSync =
    [status.providers.twilio.lastSyncAt, status.providers.postmark.lastSyncAt]
      .filter((value): value is string => Boolean(value))
      .sort()
      .at(-1) ?? null;
  return (
    <div data-testid="notifications-panel" className="flex flex-col gap-4">
      <Card padding="lg" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex max-w-2xl flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <Bell className="size-icon-md text-ink-2" strokeWidth={1.75} aria-hidden="true" />
              <h2 className="text-lg font-semibold text-ink">{t("title")}</h2>
              <Badge tone="indigo">{t("sandboxBadge")}</Badge>
            </div>
            <p className="text-sm text-ink-2">{t("subtitle")}</p>
            <div
              data-testid="notifications-drivers"
              className="flex flex-wrap items-center gap-2 text-xs text-ink-2"
            >
              <span>{t("driversLabel")} :</span>
              <Badge tone="stone">
                {t("driverSummary", {
                  sms: t(notificationDriverKey(status.drivers.sms)),
                  email: t(notificationDriverKey(status.drivers.email)),
                })}
              </Badge>
            </div>
            {localLogActive ? (
              <p data-testid="notifications-local-note" className="text-xs text-ink-2">
                {t("localLogNote")}
              </p>
            ) : null}
          </div>
          <div
            data-testid="notifications-status"
            data-state={status.state}
            className="flex flex-col items-start gap-1 sm:items-end"
          >
            <StatusDot label={stateLabel} tone={notificationsStateTone(status.state)} />
            <span className="text-xs text-ink-2">
              {t("lastSync")}:{" "}
              {latestProviderSync ? formatSyncTimestamp(latestProviderSync, locale) : t("never")}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="md"
            onClick={() => void refresh()}
            disabled={action !== null}
            leadingIcon={
              <RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
            }
            data-testid="notifications-refresh"
          >
            {action === "refresh" ? t("refreshing") : t("refresh")}
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={() =>
              void runAction(
                "process",
                () => processDueNotifications(venueId),
                "actionProcessSuccess",
              )
            }
            disabled={action !== null}
            leadingIcon={<Send className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />}
            data-testid="notifications-process"
          >
            {t("processDue")}
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={() =>
              void runAction("retry", () => retryNotifications(venueId), "actionRetrySuccess")
            }
            disabled={action !== null || failedTotal + status.counts.retry === 0}
            leadingIcon={
              <RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
            }
            data-testid="notifications-retry"
          >
            {t("retryAll")}
          </Button>
        </div>
        {notice ? (
          <p
            data-testid="notifications-notice"
            data-tone={notice.tone}
            role={notice.tone === "error" ? "alert" : "status"}
            className={[
              "flex items-center gap-2 rounded-md border px-3 py-2 text-sm",
              notice.tone === "error"
                ? "border-red bg-red-soft text-red"
                : "border-moss bg-moss-soft text-moss",
            ].join(" ")}
          >
            {t(notice.key)}
          </p>
        ) : null}
        {loadError ? (
          <p role="alert" className="text-sm text-red">
            {t("errorGeneric")}
          </p>
        ) : null}
      </Card>

      {status.alerts.length > 0 ? (
        <Card
          padding="lg"
          data-testid="notifications-alerts"
          className="flex flex-col gap-3 border-red"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle
              className="size-icon-md text-red"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <h3 className="text-base font-semibold text-ink">{t("alertsTitle")}</h3>
          </div>
          <p className="text-sm text-ink-2">{t("alertsBody", { count: status.alerts.length })}</p>
          <ul className="flex flex-col gap-2">
            {status.alerts.map((alert) => (
              <li
                key={alert.id}
                data-testid={`notifications-alert-${alert.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface-sunken px-3 py-2 text-sm"
              >
                <span>
                  {t(notificationTemplateKey(alert.template))} ·{" "}
                  {t(notificationStatusKey(alert.status))}
                </span>
                <span className="text-xs text-ink-2">{alert.lastError ?? ""}</span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={action !== null}
                  onClick={() =>
                    void runAction(
                      `retry:${alert.id}`,
                      () => retryNotifications(venueId, alert.id),
                      "actionRetrySuccess",
                    )
                  }
                  data-testid={`notifications-alert-retry-${alert.id}`}
                >
                  {t("retryOne")}
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <Card
          padding="md"
          data-testid="notifications-alerts-empty"
          className="flex items-center gap-2"
        >
          <AlertTriangle
            className="size-icon-md text-ink-2"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <p className="text-sm text-ink-2">{t("alertsNone")}</p>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ProviderCard
          provider={status.providers.twilio}
          driver={status.drivers.sms}
          action={action}
          onConnect={(provider) =>
            void runAction(
              `connect:${provider}`,
              () => connectNotificationProvider(venueId, provider),
              "actionConnectSuccess",
            )
          }
          onDisconnect={(provider) =>
            void runAction(
              `disconnect:${provider}`,
              () => disconnectNotificationProvider(venueId, provider),
              "actionDisconnectSuccess",
            )
          }
        />
        <ProviderCard
          provider={status.providers.postmark}
          driver={status.drivers.email}
          action={action}
          onConnect={(provider) =>
            void runAction(
              `connect:${provider}`,
              () => connectNotificationProvider(venueId, provider),
              "actionConnectSuccess",
            )
          }
          onDisconnect={(provider) =>
            void runAction(
              `disconnect:${provider}`,
              () => disconnectNotificationProvider(venueId, provider),
              "actionDisconnectSuccess",
            )
          }
        />
      </div>

      <div
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
        data-testid="notifications-counts"
      >
        {(
          [
            ["countDelivered", status.counts.delivered],
            ["countRetry", status.counts.retry],
            ["countFailed", status.counts.failed],
            ["countDlq", status.counts.dlq],
            ["countBounced", status.counts.bounced],
            ["countComplained", status.counts.complained],
          ] as const
        ).map(([key, count]) => (
          <Card key={key} padding="md" className="flex flex-col gap-1">
            <span className="text-xs text-ink-2">{t(key)}</span>
            <span className="text-2xl font-semibold tabular-nums text-ink">{count}</span>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card padding="lg" data-testid="notifications-limits" className="flex flex-col gap-2">
          <h3 className="text-base font-semibold text-ink">{t("rateLimitsTitle")}</h3>
          <p className="text-sm text-ink-2">
            {t("rateLimitRecipient", { count: status.rateLimits.recipientPerHour })}
          </p>
          <p className="text-sm text-ink-2">
            {t("rateLimitVenue", { count: status.rateLimits.venuePerMinute })}
          </p>
          <p className="text-xs text-ink-2">
            {t("retryPolicyLabel", { attempts: status.retryPolicy.maxAttempts })}
          </p>
        </Card>
        <Card padding="lg" data-testid="notifications-suppressions" className="flex flex-col gap-2">
          <h3 className="text-base font-semibold text-ink">{t("suppressionsTitle")}</h3>
          {status.suppressions.length === 0 ? (
            <p className="text-sm text-ink-2">{t("suppressionsNone")}</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {status.suppressions.map((entry) => (
                <li
                  key={entry.id}
                  data-testid={`notifications-suppression-${entry.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface-sunken px-3 py-2"
                >
                  <span>
                    {t(notificationChannelKey(entry.channel))} · {entry.recipientMasked}
                  </span>
                  <Badge tone="amber">{t(suppressionReasonKey(entry.reason))}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card padding="lg" data-testid="notifications-recent" className="flex flex-col gap-3">
        <h3 className="text-base font-semibold text-ink">{t("recentTitle")}</h3>
        {status.recent.length === 0 ? (
          <p className="text-sm text-ink-2" data-testid="notifications-recent-empty">
            {t("recentEmpty")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-ink-2">
                  <th className="px-3 py-2 font-medium">{t("columnChannel")}</th>
                  <th className="px-3 py-2 font-medium">{t("columnTemplate")}</th>
                  <th className="px-3 py-2 font-medium">{t("columnRecipient")}</th>
                  <th className="px-3 py-2 font-medium">{t("columnStatus")}</th>
                  <th className="px-3 py-2 font-medium">{t("columnAttempts")}</th>
                  <th className="px-3 py-2 font-medium">{t("columnCreated")}</th>
                  <th className="px-3 py-2 font-medium">{t("columnError")}</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {status.recent.map((record) => (
                  <RecentRow
                    key={record.id}
                    record={record}
                    action={action}
                    onRetry={(notificationId) =>
                      void runAction(
                        `retry:${notificationId}`,
                        () => retryNotifications(venueId, notificationId),
                        "actionRetrySuccess",
                      )
                    }
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
