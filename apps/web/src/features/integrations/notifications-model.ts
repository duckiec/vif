export type NotificationState = "connected" | "disconnected" | "warning" | "reauth_required";

export interface NotificationProviderStatus {
  provider: "twilio" | "postmark";
  connected: boolean;
  state: "connected" | "disconnected" | "reauth_required";
  connection: {
    id: string;
    status: string;
    lastSyncAt: string | null;
    updatedAt: string | null;
    credentialsConfigured: boolean;
  } | null;
  token: {
    expiresAt: string | null;
    refreshedAt: string | null;
    revokedAt: string | null;
    hasRefreshToken: boolean;
  } | null;
  lastSyncAt: string | null;
  fromAddress: string;
}

export interface NotificationRecord {
  id: string;
  channel: string;
  template: string;
  purpose: string;
  status: string;
  locale: string;
  recipientMasked: string;
  attempts: number;
  maxAttempts: number;
  providerRef: string | null;
  lastError: string | null;
  nextAttemptAt: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  failedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationSuppression {
  id: string;
  channel: string;
  recipientMasked: string;
  scope: string;
  reason: string;
  source: string;
  createdAt: string;
}

export interface NotificationDrivers {
  sms: string;
  email: string;
}

export interface NotificationsStatus {
  venueId: string;
  mode: "sandbox";
  drivers: NotificationDrivers;
  state: NotificationState;
  connected: boolean;
  reauthRequired: boolean;
  serverTime: string;
  providers: {
    twilio: NotificationProviderStatus;
    postmark: NotificationProviderStatus;
  };
  counts: {
    queued: number;
    processing: number;
    sent: number;
    retry: number;
    delivered: number;
    failed: number;
    dlq: number;
    bounced: number;
    complained: number;
    suppressed: number;
  };
  alerts: NotificationRecord[];
  recent: NotificationRecord[];
  suppressions: NotificationSuppression[];
  rateLimits: {
    recipientPerHour: number;
    venuePerMinute: number;
  };
  retryPolicy: {
    maxAttempts: number;
    baseMs: number;
    maxMs: number;
  };
}

export const NOTIFICATIONS_POLL_INTERVAL_MS = 15_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function parseProvider(
  value: unknown,
  provider: "twilio" | "postmark",
): NotificationProviderStatus | null {
  if (!isRecord(value)) {
    return null;
  }
  const connection = isRecord(value.connection)
    ? {
        id: asString(value.connection.id),
        status: asString(value.connection.status),
        lastSyncAt: asNullableString(value.connection.lastSyncAt),
        updatedAt: asNullableString(value.connection.updatedAt),
        credentialsConfigured: value.connection.credentialsConfigured === true,
      }
    : null;
  const token = isRecord(value.token)
    ? {
        expiresAt: asNullableString(value.token.expiresAt),
        refreshedAt: asNullableString(value.token.refreshedAt),
        revokedAt: asNullableString(value.token.revokedAt),
        hasRefreshToken: value.token.hasRefreshToken === true,
      }
    : null;
  const state = asString(value.state);
  if (state !== "connected" && state !== "disconnected" && state !== "reauth_required") {
    return null;
  }
  return {
    provider,
    connected: value.connected === true,
    state,
    connection,
    token,
    lastSyncAt: asNullableString(value.lastSyncAt),
    fromAddress: asString(value.fromAddress),
  };
}

function parseRecord(value: unknown): NotificationRecord | null {
  if (!isRecord(value) || typeof value.id !== "string") {
    return null;
  }
  return {
    id: value.id,
    channel: asString(value.channel),
    template: asString(value.template),
    purpose: asString(value.purpose),
    status: asString(value.status),
    locale: asString(value.locale),
    recipientMasked: asString(value.recipientMasked),
    attempts: asNumber(value.attempts),
    maxAttempts: asNumber(value.maxAttempts, 6),
    providerRef: asNullableString(value.providerRef),
    lastError: asNullableString(value.lastError),
    nextAttemptAt: asNullableString(value.nextAttemptAt),
    sentAt: asNullableString(value.sentAt),
    deliveredAt: asNullableString(value.deliveredAt),
    failedAt: asNullableString(value.failedAt),
    createdAt: asString(value.createdAt),
    updatedAt: asString(value.updatedAt),
  };
}

export function parseNotificationsStatus(value: unknown): NotificationsStatus | null {
  if (!isRecord(value)) {
    return null;
  }
  if (
    typeof value.venueId !== "string" ||
    typeof value.serverTime !== "string" ||
    !isRecord(value.providers) ||
    !isRecord(value.counts) ||
    !isRecord(value.rateLimits) ||
    !isRecord(value.retryPolicy)
  ) {
    return null;
  }
  const twilio = parseProvider(value.providers.twilio, "twilio");
  const postmark = parseProvider(value.providers.postmark, "postmark");
  if (!twilio || !postmark) {
    return null;
  }
  const state = asString(value.state);
  if (
    state !== "connected" &&
    state !== "disconnected" &&
    state !== "warning" &&
    state !== "reauth_required"
  ) {
    return null;
  }
  const recent = Array.isArray(value.recent)
    ? value.recent.map(parseRecord).filter((item): item is NotificationRecord => item !== null)
    : [];
  const alerts = Array.isArray(value.alerts)
    ? value.alerts.map(parseRecord).filter((item): item is NotificationRecord => item !== null)
    : [];
  const suppressions = Array.isArray(value.suppressions)
    ? value.suppressions
        .filter(isRecord)
        .map((item) => ({
          id: asString(item.id),
          channel: asString(item.channel),
          recipientMasked: asString(item.recipientMasked),
          scope: asString(item.scope),
          reason: asString(item.reason),
          source: asString(item.source),
          createdAt: asString(item.createdAt),
        }))
        .filter((item) => item.id.length > 0)
    : [];
  const drivers = isRecord(value.drivers)
    ? {
        sms: asString(value.drivers.sms, "log"),
        email: asString(value.drivers.email, "log"),
      }
    : { sms: "log", email: "log" };
  return {
    venueId: value.venueId,
    mode: "sandbox",
    drivers,
    state,
    connected: value.connected === true,
    reauthRequired: value.reauthRequired === true,
    serverTime: value.serverTime,
    providers: { twilio, postmark },
    counts: {
      queued: asNumber(value.counts.queued),
      processing: asNumber(value.counts.processing),
      sent: asNumber(value.counts.sent),
      retry: asNumber(value.counts.retry),
      delivered: asNumber(value.counts.delivered),
      failed: asNumber(value.counts.failed),
      dlq: asNumber(value.counts.dlq),
      bounced: asNumber(value.counts.bounced),
      complained: asNumber(value.counts.complained),
      suppressed: asNumber(value.counts.suppressed),
    },
    alerts,
    recent,
    suppressions,
    rateLimits: {
      recipientPerHour: asNumber(value.rateLimits.recipientPerHour),
      venuePerMinute: asNumber(value.rateLimits.venuePerMinute),
    },
    retryPolicy: {
      maxAttempts: asNumber(value.retryPolicy.maxAttempts, 6),
      baseMs: asNumber(value.retryPolicy.baseMs),
      maxMs: asNumber(value.retryPolicy.maxMs),
    },
  };
}

export function notificationDriverKey(
  driver: string,
):
  | "driverLog"
  | "driverSmtp"
  | "driverPostmark"
  | "driverTwilio"
  | "driverSandbox"
  | "driverUnknown" {
  switch (driver) {
    case "log":
      return "driverLog";
    case "smtp":
      return "driverSmtp";
    case "postmark":
      return "driverPostmark";
    case "twilio":
      return "driverTwilio";
    case "sandbox":
      return "driverSandbox";
    default:
      return "driverUnknown";
  }
}

export function isLogDriver(driver: string): boolean {
  return driver === "log";
}

export function notificationsStateKey(
  state: string,
): "stateConnected" | "stateDisconnected" | "stateReauth" | "stateWarning" {
  switch (state) {
    case "connected":
      return "stateConnected";
    case "reauth_required":
      return "stateReauth";
    case "warning":
      return "stateWarning";
    default:
      return "stateDisconnected";
  }
}

export function notificationsStateTone(state: string): "moss" | "amber" | "red" | "stone" {
  switch (state) {
    case "connected":
      return "moss";
    case "warning":
      return "amber";
    case "reauth_required":
      return "red";
    default:
      return "stone";
  }
}

export function notificationStatusKey(
  status: string,
):
  | "statusQueued"
  | "statusProcessing"
  | "statusSent"
  | "statusRetry"
  | "statusDelivered"
  | "statusFailed"
  | "statusDlq"
  | "statusBounced"
  | "statusComplained"
  | "statusSuppressed"
  | "statusUnknown" {
  switch (status) {
    case "queued":
      return "statusQueued";
    case "processing":
      return "statusProcessing";
    case "sent":
      return "statusSent";
    case "retry":
      return "statusRetry";
    case "delivered":
      return "statusDelivered";
    case "failed":
      return "statusFailed";
    case "dlq":
      return "statusDlq";
    case "bounced":
      return "statusBounced";
    case "complained":
      return "statusComplained";
    case "suppressed":
      return "statusSuppressed";
    default:
      return "statusUnknown";
  }
}

export function notificationStatusTone(
  status: string,
): "moss" | "amber" | "red" | "stone" | "indigo" {
  switch (status) {
    case "delivered":
      return "moss";
    case "sent":
      return "indigo";
    case "queued":
    case "processing":
    case "retry":
      return "amber";
    case "failed":
    case "dlq":
    case "bounced":
    case "complained":
      return "red";
    default:
      return "stone";
  }
}

export function notificationChannelKey(channel: string): "channelEmail" | "channelSms" {
  return channel === "sms" ? "channelSms" : "channelEmail";
}

export function notificationTemplateKey(
  template: string,
):
  | "templateReservationConfirmation"
  | "templateReservationPending"
  | "templateReservationReminder"
  | "templateReservationCancelled"
  | "templateWaitlistReady"
  | "templateMarketingOffer"
  | "templateUnknown" {
  switch (template) {
    case "reservation_confirmation":
      return "templateReservationConfirmation";
    case "reservation_pending":
      return "templateReservationPending";
    case "reservation_reminder":
      return "templateReservationReminder";
    case "reservation_cancelled":
      return "templateReservationCancelled";
    case "waitlist_ready":
      return "templateWaitlistReady";
    case "marketing_offer":
      return "templateMarketingOffer";
    default:
      return "templateUnknown";
  }
}

export function notificationProviderKey(provider: string): "providerTwilio" | "providerPostmark" {
  return provider === "twilio" ? "providerTwilio" : "providerPostmark";
}

export function notificationProviderSubtitleKey(
  provider: string,
): "providerTwilioSubtitle" | "providerPostmarkSubtitle" {
  return provider === "twilio" ? "providerTwilioSubtitle" : "providerPostmarkSubtitle";
}

export function suppressionReasonKey(
  reason: string,
): "suppressionStop" | "suppressionComplaint" | "suppressionHardBounce" | "suppressionManual" {
  switch (reason) {
    case "stop":
      return "suppressionStop";
    case "complaint":
      return "suppressionComplaint";
    case "hard_bounce":
      return "suppressionHardBounce";
    default:
      return "suppressionManual";
  }
}

export function notificationsErrorKey(
  code: string | null | undefined,
): "errorReauth" | "errorNotConnected" | "errorUnavailable" | "errorGeneric" {
  switch (code) {
    case "reauth_required":
      return "errorReauth";
    case "not_connected":
      return "errorNotConnected";
    case "provider_unavailable":
    case "invalid_credentials":
      return "errorUnavailable";
    default:
      return "errorGeneric";
  }
}
