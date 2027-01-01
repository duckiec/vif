/**
 * Pure notification rules shared by the API, integrations, and tests
 * (`pnpm test:notifications`): template purpose, consent/opt-out decisions,
 * delivery status mapping, retry/DLQ policy, SMS length limits, and rate-limit
 * constants. No live Twilio or Postmark calls happen in tests.
 */

import { type ConsentRecord, normalizeEmail, normalizePhone } from "./guests.js";

export const NOTIFICATION_CHANNELS = ["email", "sms"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_PURPOSES = ["transactional", "marketing"] as const;
export type NotificationPurpose = (typeof NOTIFICATION_PURPOSES)[number];

export const NOTIFICATION_TEMPLATES = [
  "reservation_confirmation",
  "reservation_pending",
  "reservation_reminder",
  "reservation_cancelled",
  "waitlist_ready",
  "marketing_offer",
] as const;
export type NotificationTemplate = (typeof NOTIFICATION_TEMPLATES)[number];

export const NOTIFICATION_STATUSES = [
  "queued",
  "processing",
  "sent",
  "retry",
  "delivered",
  "failed",
  "dlq",
  "bounced",
  "complained",
  "suppressed",
] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const NOTIFICATION_MAX_ATTEMPTS = 6;
export const NOTIFICATION_RETRY_BASE_MS = 60_000;
export const NOTIFICATION_RETRY_MAX_MS = 60 * 60_000;
export const NOTIFICATION_SMS_MAX_LENGTH = 160;

/** Per-recipient hourly and per-venue/minute outbound caps (BR-R-12). */
export const NOTIFICATION_RATE_LIMITS = {
  recipientPerHour: 8,
  venuePerMinute: 120,
} as const;

export const notificationTemplatePurpose: Record<NotificationTemplate, NotificationPurpose> = {
  reservation_confirmation: "transactional",
  reservation_pending: "transactional",
  reservation_reminder: "transactional",
  reservation_cancelled: "transactional",
  waitlist_ready: "transactional",
  marketing_offer: "marketing",
};

export const notificationTemplateChannels: Record<
  NotificationTemplate,
  ReadonlyArray<NotificationChannel>
> = {
  reservation_confirmation: ["email", "sms"],
  reservation_pending: ["email", "sms"],
  reservation_reminder: ["email", "sms"],
  reservation_cancelled: ["email", "sms"],
  waitlist_ready: ["sms"],
  marketing_offer: ["email", "sms"],
};

export function notificationPurposeForTemplate(
  template: NotificationTemplate,
): NotificationPurpose {
  return notificationTemplatePurpose[template];
}

export function notificationChannelForProvider(provider: string): NotificationChannel | null {
  if (provider === "twilio") {
    return "sms";
  }
  if (provider === "postmark") {
    return "email";
  }
  return null;
}

export function notificationProviderForChannel(
  channel: NotificationChannel,
): "twilio" | "postmark" {
  return channel === "sms" ? "twilio" : "postmark";
}

export function normalizeNotificationRecipient(
  channel: NotificationChannel,
  recipient: string | null | undefined,
): string | null {
  if (!recipient) {
    return null;
  }
  const normalized = channel === "email" ? normalizeEmail(recipient) : normalizePhone(recipient);
  return normalized ?? recipient.trim().toLowerCase();
}

export type NotificationSuppressionScope = "all" | "marketing";
export type NotificationSuppressionReason = "stop" | "complaint" | "hard_bounce" | "manual";

export interface NotificationSuppressionRecord {
  channel: string;
  scope: string;
  reason: string;
}

export interface NotificationConsentDecision {
  allowed: boolean;
  basis: "consent" | "legitimate_purpose" | "denied";
  reason:
    | "marketing_consent_required"
    | "consent_withdrawn"
    | "opt_out"
    | "complaint"
    | "hard_bounce"
    | null;
}

function parseConsentTime(value: string | Date): number {
  if (value instanceof Date) {
    return value.getTime();
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function latestConsentFor(
  consents: ReadonlyArray<ConsentRecord>,
  channel: NotificationChannel,
  purpose: "transactional" | "marketing",
): ConsentRecord | null {
  const matching = consents
    .filter(
      (entry) =>
        entry.channel === channel &&
        (purpose === "transactional"
          ? entry.purpose === "transactional" || entry.purpose === "reservation_updates"
          : entry.purpose === "marketing"),
    )
    .sort((a, b) => {
      const diff = parseConsentTime(a.createdAt) - parseConsentTime(b.createdAt);
      if (diff !== 0) {
        return diff;
      }
      return String(a.id ?? "").localeCompare(String(b.id ?? ""));
    });
  return matching.at(-1) ?? null;
}

function suppressionDecision(
  suppressions: ReadonlyArray<NotificationSuppressionRecord>,
  channel: NotificationChannel,
  purpose: NotificationPurpose,
): NotificationConsentDecision | null {
  const relevant = suppressions.filter(
    (entry) =>
      entry.channel === channel &&
      (purpose === "marketing" ? entry.scope !== "" : entry.scope === "all"),
  );
  if (relevant.length === 0) {
    return null;
  }
  const strongest = relevant.find((entry) => entry.scope === "all") ?? relevant[0];
  const reason = strongest?.reason;
  return {
    allowed: false,
    basis: "denied",
    reason:
      reason === "complaint" ? "complaint" : reason === "hard_bounce" ? "hard_bounce" : "opt_out",
  };
}

/**
 * Consent is per channel and purpose:
 * - transactional messages are allowed on the legitimate-purpose basis unless
 *   the newest transactional consent row explicitly denies them;
 * - marketing requires an express, currently granted marketing consent;
 * - STOP/hard bounce suppress all messages on the channel, while a Postmark
 *   complaint suppresses marketing only.
 */
export function evaluateNotificationConsent(input: {
  purpose: NotificationPurpose;
  channel: NotificationChannel;
  consents: ReadonlyArray<ConsentRecord>;
  suppressions?: ReadonlyArray<NotificationSuppressionRecord>;
}): NotificationConsentDecision {
  const suppressed = suppressionDecision(input.suppressions ?? [], input.channel, input.purpose);
  if (suppressed) {
    return suppressed;
  }
  const latest = latestConsentFor(input.consents, input.channel, input.purpose);
  if (input.purpose === "marketing") {
    if (!latest?.granted) {
      return {
        allowed: false,
        basis: "denied",
        reason: "marketing_consent_required",
      };
    }
    return { allowed: true, basis: "consent", reason: null };
  }
  if (latest && !latest.granted) {
    return {
      allowed: false,
      basis: "denied",
      reason: "consent_withdrawn",
    };
  }
  return {
    allowed: true,
    basis: latest ? "consent" : "legitimate_purpose",
    reason: null,
  };
}

const OPT_OUT_KEYWORDS = new Set([
  "stop",
  "stopall",
  "unsubscribe",
  "cancel",
  "end",
  "quit",
  "arreter",
  "arret",
]);

const START_KEYWORDS = new Set(["start", "unstop", "yes", "oui"]);

function normalizeKeyword(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z]/g, "");
}

/** Detects STOP/ARRET/UNSUBSCRIBE-style SMS opt-out keywords (accent/case-insensitive). */
export function isOptOutKeyword(text: string | null | undefined): boolean {
  if (!text) {
    return false;
  }
  return OPT_OUT_KEYWORDS.has(normalizeKeyword(text));
}

export function isStartKeyword(text: string | null | undefined): boolean {
  if (!text) {
    return false;
  }
  return START_KEYWORDS.has(normalizeKeyword(text));
}

export type MappedTwilioStatus = "queued" | "sent" | "delivered" | "failed";

export function mapTwilioStatus(status: string | null | undefined): MappedTwilioStatus {
  const normalized = (status ?? "").trim().toLowerCase();
  if (normalized === "delivered" || normalized === "read") {
    return "delivered";
  }
  if (normalized === "failed" || normalized === "undelivered" || normalized === "canceled") {
    return "failed";
  }
  if (normalized === "sent") {
    return "sent";
  }
  return "queued";
}

export interface PostmarkEventClassification {
  eventType: string;
  status: NotificationStatus | null;
  suppression: {
    scope: NotificationSuppressionScope;
    reason: NotificationSuppressionReason;
  } | null;
}

/**
 * Maps a Postmark webhook event (sandbox contract or Postmark-style names) to
 * a stored delivery event, notification status, and suppression rule.
 */
export function classifyPostmarkEvent(input: {
  event: string;
  bounceType?: string | null;
}): PostmarkEventClassification {
  const event = input.event
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
  const bounceType = (input.bounceType ?? "").trim().toLowerCase();
  if (event === "delivery" || event === "delivered") {
    return { eventType: "delivery", status: "delivered", suppression: null };
  }
  if (event === "spamcomplaint" || event === "complaint") {
    return {
      eventType: "complaint",
      status: "complained",
      suppression: { scope: "marketing", reason: "complaint" },
    };
  }
  if (event === "bounce" || event === "hardbounce" || event === "softbounce") {
    const hard = event === "hardbounce" || bounceType === "hardbounce" || bounceType === "hard";
    if (hard) {
      return {
        eventType: "hard_bounce",
        status: "bounced",
        suppression: { scope: "all", reason: "hard_bounce" },
      };
    }
    return { eventType: "soft_bounce", status: "bounced", suppression: null };
  }
  if (event === "deferred") {
    return { eventType: "deferred", status: null, suppression: null };
  }
  return { eventType: event || "unknown", status: null, suppression: null };
}

export function fitSmsBody(body: string, maxLength: number = NOTIFICATION_SMS_MAX_LENGTH): string {
  const trimmed = body.trim().replace(/\s+/g, " ");
  if (trimmed.length <= maxLength) {
    return trimmed;
  }
  return `${trimmed.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

export function smsSegmentCount(body: string): number {
  if (body.length === 0) {
    return 0;
  }
  return Math.max(1, Math.ceil(body.length / NOTIFICATION_SMS_MAX_LENGTH));
}

export interface NotificationRetryOutcome {
  status: "retry" | "dlq";
  deadLettered: boolean;
  delayMs: number;
  nextAttemptAt: string | null;
}

export function notificationRetryDelayMs(
  attempts: number,
  baseMs: number = NOTIFICATION_RETRY_BASE_MS,
  maxMs: number = NOTIFICATION_RETRY_MAX_MS,
): number {
  if (attempts <= 0) {
    return 0;
  }
  return Math.min(maxMs, baseMs * 2 ** (attempts - 1));
}

/** Exponential backoff (1 min, 2 min, ... capped at 1 h) and DLQ after max attempts. */
export function notificationFailureOutcome(input: {
  attempts: number;
  maxAttempts?: number;
  now?: Date | string;
  baseMs?: number;
  maxMs?: number;
}): NotificationRetryOutcome {
  const maxAttempts = input.maxAttempts ?? NOTIFICATION_MAX_ATTEMPTS;
  const baseMs = input.baseMs ?? NOTIFICATION_RETRY_BASE_MS;
  const maxMs = input.maxMs ?? NOTIFICATION_RETRY_MAX_MS;
  const now = input.now instanceof Date ? input.now : new Date(input.now ?? Date.now());
  if (input.attempts >= maxAttempts) {
    return { status: "dlq", deadLettered: true, delayMs: 0, nextAttemptAt: null };
  }
  const delayMs = notificationRetryDelayMs(input.attempts, baseMs, maxMs);
  return {
    status: "retry",
    deadLettered: false,
    delayMs,
    nextAttemptAt: new Date(now.getTime() + delayMs).toISOString(),
  };
}

/** Computes how long a rate-limited notification should wait before retrying. */
export function notificationRateLimitDelayMs(input: {
  windowStart: Date | string;
  windowMs: number;
  now: Date;
}): number {
  const start = input.windowStart instanceof Date ? input.windowStart : new Date(input.windowStart);
  const elapsed = Math.max(0, input.now.getTime() - start.getTime());
  return Math.max(1000, input.windowMs - elapsed);
}
