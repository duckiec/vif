import { randomUUID } from "node:crypto";
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import {
  type ConsentRecord,
  classifyPostmarkEvent,
  evaluateNotificationConsent,
  fitSmsBody,
  isOptOutKeyword,
  mapTwilioStatus,
  NOTIFICATION_MAX_ATTEMPTS,
  NOTIFICATION_RETRY_BASE_MS,
  NOTIFICATION_RETRY_MAX_MS,
  type NotificationChannel,
  type NotificationPurpose,
  type NotificationSuppressionRecord,
  type NotificationTemplate,
  normalizeNotificationRecipient,
  notificationFailureOutcome,
  notificationProviderForChannel,
  notificationPurposeForTemplate,
  notificationRateLimitDelayMs,
} from "@vif/domain";
import { createTranslator, type Locale, type MessageKey } from "@vif/i18n";
import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
  exchangeNotificationSandboxCode,
  type LogDriverEvent,
  LogMailAdapter,
  LogSmsAdapter,
  NotificationAuthError,
  type NotificationProviderCredentials,
  NotificationProviderError,
  NotificationUnavailableError,
  PostmarkSandboxClient,
  SmtpError,
  SmtpMailAdapter,
  TwilioSandboxClient,
  verifyPostmarkWebhookSignature,
  verifyTwilioWebhookSignature,
} from "@vif/integrations";
import type { PoolClient } from "pg";
import { appendAudit } from "../audit/audit.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { API_CONFIG } from "../config/config.module.js";
import { DatabaseService } from "../database/database.service.js";
import type { ApiConfig, MailDriver, SmsDriver } from "../env.js";
import { ProblemException, parseInput } from "../problem.js";
import { isVenueTraining } from "../training/training-mode.js";
import {
  type NotificationConnectInput,
  type NotificationDisconnectInput,
  type NotificationDto,
  type NotificationMarketingInput,
  type NotificationProcessResult,
  type NotificationProvider,
  type NotificationProviderStatusDto,
  type NotificationRetryInput,
  type NotificationRetryResult,
  type NotificationSuppressionDto,
  type NotificationsStatusDto,
  type NotificationWebhookResult,
  notificationConnectSchema,
  notificationDisconnectSchema,
  notificationMarketingSchema,
  notificationRetrySchema,
  postmarkWebhookSchema,
  twilioWebhookSchema,
} from "./notifications.js";

export type { NotificationChannel, NotificationPurpose, NotificationTemplate };

export interface NotificationGuest {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  locale: Locale;
}

export interface NotificationVenue {
  id: string;
  name: string;
  address: string | null;
  timezone: string;
}

export interface NotificationReservation {
  id: string;
  publicCode: string | null;
  partySize: number;
  startAt: Date | string;
}

export interface SendNotificationInput {
  tenantId: string;
  venue: NotificationVenue;
  guest: NotificationGuest;
  reservation?: NotificationReservation | null;
  template: NotificationTemplate;
  purpose?: NotificationPurpose;
  channels?: ReadonlyArray<NotificationChannel>;
  /** Overrides the guest locale for this message (public booking uses the submitted locale). */
  locale?: Locale;
  now?: Date;
}

export interface SentNotification {
  id: string;
  channel: NotificationChannel;
  template: NotificationTemplate;
  purpose: NotificationPurpose;
  status: string;
  locale: Locale;
  recipient: string;
  subject: string;
  body: string;
  providerRef: string | null;
  sentAt: string | null;
  consentBasis: string;
  attempts: number;
  error: string | null;
}

interface TemplateCopy {
  subjectKey: MessageKey;
  bodyKey: MessageKey;
  smsBodyKey: MessageKey;
}

const templateCopy: Record<NotificationTemplate, TemplateCopy> = {
  reservation_confirmation: {
    subjectKey: "notifications.confirmationSubject",
    bodyKey: "notifications.confirmationBody",
    smsBodyKey: "notifications.smsConfirmationBody",
  },
  reservation_pending: {
    subjectKey: "notifications.pendingSubject",
    bodyKey: "notifications.pendingBody",
    smsBodyKey: "notifications.smsPendingBody",
  },
  reservation_reminder: {
    subjectKey: "notifications.reminderSubject",
    bodyKey: "notifications.reminderBody",
    smsBodyKey: "notifications.smsReminderBody",
  },
  reservation_cancelled: {
    subjectKey: "notifications.cancellationSubject",
    bodyKey: "notifications.cancellationBody",
    smsBodyKey: "notifications.smsCancellationBody",
  },
  waitlist_ready: {
    subjectKey: "notifications.waitlistReadySubject",
    bodyKey: "notifications.waitlistReadyBody",
    smsBodyKey: "notifications.smsWaitlistReadyBody",
  },
  marketing_offer: {
    subjectKey: "notifications.marketingSubject",
    bodyKey: "notifications.marketingBody",
    smsBodyKey: "notifications.marketingSmsBody",
  },
};

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

export function formatNotificationDate(
  startAt: Date,
  locale: Locale,
  timezone: string,
): { date: string; time: string } {
  const date = new Intl.DateTimeFormat(locale, {
    timeZone: timezone,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(startAt);
  const time = new Intl.DateTimeFormat(locale, {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(startAt);
  return { date, time };
}

export function renderNotificationCopy(input: {
  template: NotificationTemplate;
  locale: Locale;
  channel?: NotificationChannel;
  guestName: string | null;
  venueName: string;
  venueAddress: string | null;
  reservation?: NotificationReservation | null;
  timezone: string;
}): { subject: string; body: string } {
  const translator = createTranslator(input.locale);
  const copy = templateCopy[input.template];
  const reservation = input.reservation ?? null;
  const formatted = reservation
    ? formatNotificationDate(new Date(reservation.startAt), input.locale, input.timezone)
    : { date: "", time: "" };
  const values = {
    guest: input.guestName ?? (input.locale === "fr-CA" ? "client" : "guest"),
    venue: input.venueName,
    address: input.venueAddress ?? "",
    party: reservation?.partySize ?? "",
    date: formatted.date,
    time: formatted.time,
    code: reservation?.publicCode ?? reservation?.id ?? "",
    policy: translator.t("notifications.policy"),
    unsubscribe: translator.t("notifications.marketingUnsubscribe"),
  };
  const subject = translator.t(copy.subjectKey, values);
  const rawBody =
    input.channel === "sms"
      ? translator.t(copy.smsBodyKey, values)
      : translator.t(copy.bodyKey, values);
  return {
    subject,
    body: input.channel === "sms" ? fitSmsBody(rawBody) : rawBody,
  };
}

interface NotificationRow {
  id: string;
  tenant_id: string;
  venue_id: string | null;
  guest_id: string | null;
  channel: string;
  template: string;
  status: string;
  provider_ref: string | null;
  payload: Record<string, unknown>;
  sent_at: Date | null;
  recipient: string | null;
  purpose: string;
  locale: string;
  attempts: number;
  max_attempts: number;
  next_attempt_at: Date;
  last_error: string | null;
  delivered_at: Date | null;
  failed_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface ConnectionRow {
  id: string;
  tenant_id: string;
  venue_id: string;
  provider: string;
  status: string;
  credentials_ref: string | null;
  last_sync_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface TokenRow {
  id: string;
  tenant_id: string;
  venue_id: string;
  provider: string;
  connection_id: string;
  token_ciphertext: string;
  key_version: string;
  scopes: string;
  access_expires_at: Date | null;
  refresh_expires_at: Date | null;
  refreshed_at: Date | null;
  revoked_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface VenueRow {
  id: string;
  tenant_id: string;
  name: string;
  address: string | null;
  timezone: string;
}

interface GuestRow {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  locale: Locale;
}

interface ConsentRow {
  id: string;
  channel: string;
  purpose: string;
  granted: boolean;
  source: string;
  created_at: Date;
}

interface AttemptOutcome {
  status: string;
  providerRef: string | null;
  lastError: string | null;
  delivered: boolean;
  retried: boolean;
  deadLettered: boolean;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function payloadString(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  return typeof value === "string" ? value : "";
}

export function maskNotificationRecipient(
  channel: string,
  recipient: string | null | undefined,
): string {
  if (!recipient) {
    return "—";
  }
  if (channel === "email") {
    const [local, domain] = recipient.split("@");
    if (!domain) {
      return "***";
    }
    return `${(local ?? "").slice(0, 1) || "*"}***@${domain}`;
  }
  const digits = recipient.replace(/\D/g, "");
  return digits.length > 4 ? `•••${digits.slice(-4)}` : "•••";
}

function mapNotificationRow(row: NotificationRow): NotificationDto {
  return {
    id: row.id,
    channel: row.channel,
    template: row.template,
    purpose: row.purpose,
    status: row.status,
    locale: row.locale,
    recipientMasked: maskNotificationRecipient(row.channel, row.recipient),
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    providerRef: row.provider_ref,
    lastError: row.last_error,
    nextAttemptAt: toIso(row.next_attempt_at),
    sentAt: toIso(row.sent_at),
    deliveredAt: toIso(row.delivered_at),
    failedAt: toIso(row.failed_at),
    createdAt: toIso(row.created_at) as string,
    updatedAt: toIso(row.updated_at) as string,
  };
}

/**
 * Transactional and marketing notification delivery through the Twilio and
 * Postmark sandbox contract fakes. Every send is rendered in the guest locale,
 * consent/opt-out is checked, delivery status + callbacks are stored, failures
 * retry with exponential backoff and alert at DLQ, and outbound sends are
 * rate-limited per guest/channel/hour and venue/channel/minute.
 */
@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("NotificationsService");
  private readonly twilio = new TwilioSandboxClient();
  private readonly postmark = new PostmarkSandboxClient();
  private readonly logMail: LogMailAdapter;
  private readonly logSms: LogSmsAdapter;
  private readonly smtp: SmtpMailAdapter | null;
  private readonly mailDriver: MailDriver;
  private readonly smsDriver: SmsDriver;
  private readonly encryptionKey: string;
  private readonly twilioFromNumber: string;
  private readonly postmarkFromEmail: string;
  private readonly postmarkFromName: string;
  private readonly mailFrom: string;
  private readonly recipientHourlyLimit: number;
  private readonly venueMinuteLimit: number;
  private readonly twilioWebhookSecret: string;
  private readonly postmarkWebhookSecret: string;
  private reminderTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
    @Inject(API_CONFIG) config: ApiConfig,
  ) {
    this.mailDriver = config.notifications.mailDriver;
    this.smsDriver = config.notifications.smsDriver;
    this.encryptionKey = config.integrations.encryptionKey;
    this.twilioFromNumber = config.notifications.twilioFromNumber;
    this.postmarkFromEmail = config.notifications.postmarkFromEmail;
    this.postmarkFromName = config.notifications.postmarkFromName;
    this.mailFrom = config.notifications.mailFrom;
    this.recipientHourlyLimit = config.notifications.recipientHourlyLimit;
    this.venueMinuteLimit = config.notifications.venueMinuteLimit;
    this.twilioWebhookSecret = config.notifications.twilioWebhookSecret;
    this.postmarkWebhookSecret = config.notifications.postmarkWebhookSecret;
    const logSink = (event: LogDriverEvent): void => {
      this.logger.log(
        `[notifications] ${event.channel} delivered via log driver (${event.template}/${event.purpose}) notification=${event.idempotencyKey}`,
      );
    };
    this.logMail = new LogMailAdapter(logSink);
    this.logSms = new LogSmsAdapter(logSink);
    this.smtp =
      this.mailDriver === "smtp"
        ? new SmtpMailAdapter({
            host: config.notifications.smtpHost as string,
            port: config.notifications.smtpPort,
            secure: config.notifications.smtpSecure,
            user: config.notifications.smtpUser,
            pass: config.notifications.smtpPass,
            from: config.notifications.mailFrom,
          })
        : null;
  }

  private get emailFromAddress(): string {
    return this.mailDriver === "smtp" ? this.mailFrom : this.postmarkFromEmail;
  }

  onModuleInit(): void {
    this.reminderTimer = setInterval(() => {
      void this.runDueReminders().catch(() => {
        // Reminder polling must never crash the API process.
      });
    }, 5 * 60_000);
    this.reminderTimer.unref?.();
    this.retryTimer = setInterval(() => {
      void this.runDueNotificationRetries().catch(() => {
        // Retry polling must never crash the API process.
      });
    }, 60_000);
    this.retryTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.reminderTimer) {
      clearInterval(this.reminderTimer);
      this.reminderTimer = null;
    }
    if (this.retryTimer) {
      clearInterval(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private async loadConsentRecords(client: PoolClient, guestId: string): Promise<ConsentRecord[]> {
    const rows = await client.query<ConsentRow>(
      `select id, channel, purpose, granted, source, created_at
       from guest_consent
       where guest_id = $1
       order by created_at asc, id asc`,
      [guestId],
    );
    return rows.rows.map((row) => ({
      id: row.id,
      channel: row.channel,
      purpose: row.purpose,
      granted: row.granted,
      source: row.source,
      createdAt: row.created_at,
    }));
  }

  private async loadSuppressions(
    client: PoolClient,
    tenantId: string,
    channel: NotificationChannel,
    recipientNormalized: string,
  ): Promise<NotificationSuppressionRecord[]> {
    const rows = await client.query<{ channel: string; scope: string; reason: string }>(
      `select channel, scope, reason
       from notification_suppression
       where tenant_id = $1 and channel = $2 and recipient_normalized = $3`,
      [tenantId, channel, recipientNormalized],
    );
    return rows.rows;
  }

  private async rateLimitDelay(
    client: PoolClient,
    input: {
      tenantId: string;
      venueId: string;
      channel: NotificationChannel;
      recipient: string;
      now: Date;
    },
  ): Promise<number | null> {
    let delay = 0;
    const venueWindowStart = new Date(input.now.getTime() - 60_000);
    const venue = await client.query<{ count: number; oldest: Date | null }>(
      `select count(*)::int as count, min(created_at) as oldest
       from notification
       where venue_id = $1 and channel = $2 and created_at >= $3`,
      [input.venueId, input.channel, venueWindowStart],
    );
    if ((venue.rows[0]?.count ?? 0) >= this.venueMinuteLimit) {
      delay = Math.max(
        delay,
        notificationRateLimitDelayMs({
          windowStart: venue.rows[0]?.oldest ?? input.now,
          windowMs: 60_000,
          now: input.now,
        }),
      );
    }
    const recipientWindowStart = new Date(input.now.getTime() - 3_600_000);
    const recipient = await client.query<{ count: number; oldest: Date | null }>(
      `select count(*)::int as count, min(created_at) as oldest
       from notification
       where tenant_id = $1 and channel = $2 and recipient = $3 and created_at >= $4`,
      [input.tenantId, input.channel, input.recipient, recipientWindowStart],
    );
    if ((recipient.rows[0]?.count ?? 0) >= this.recipientHourlyLimit) {
      delay = Math.max(
        delay,
        notificationRateLimitDelayMs({
          windowStart: recipient.rows[0]?.oldest ?? input.now,
          windowMs: 3_600_000,
          now: input.now,
        }),
      );
    }
    return delay > 0 ? delay : null;
  }

  private async recordDeliveryEvent(
    client: PoolClient,
    input: {
      tenantId: string;
      venueId: string;
      notificationId: string | null;
      provider: NotificationProvider;
      providerEventId: string | null;
      eventType: string;
      status: string;
      payload: Record<string, unknown>;
      occurredAt: Date;
    },
  ): Promise<boolean> {
    const result = await client.query<{ id: string }>(
      `insert into notification_delivery_event
         (id, tenant_id, venue_id, notification_id, provider, provider_event_id, event_type, status,
          payload, occurred_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
       on conflict (provider, provider_event_id) do nothing
       returning id`,
      [
        newId("nde"),
        input.tenantId,
        input.venueId,
        input.notificationId,
        input.provider,
        input.providerEventId,
        input.eventType,
        input.status,
        JSON.stringify(input.payload),
        input.occurredAt,
      ],
    );
    return result.rowCount === 1;
  }

  private async createSandboxToken(
    client: PoolClient,
    input: {
      tenantId: string;
      venueId: string;
      provider: NotificationProvider;
      connectionId: string;
      now: Date;
    },
  ): Promise<TokenRow> {
    const credentials = exchangeNotificationSandboxCode({
      provider: input.provider,
      code: "sandbox-connect",
      venueId: input.venueId,
    });
    credentials.fromAddress =
      input.provider === "twilio" ? this.twilioFromNumber : this.emailFromAddress;
    const ciphertext = encryptIntegrationSecret(JSON.stringify(credentials), this.encryptionKey);
    const tokenId = newId("tok");
    const result = await client.query<TokenRow>(
      `insert into integration_oauth_token
         (id, tenant_id, venue_id, provider, connection_id, token_ciphertext, key_version, scopes,
          access_expires_at, refreshed_at)
       values ($1, $2, $3, $4, $5, $6, 'v1', $7, $8, $9)
       returning *`,
      [
        tokenId,
        input.tenantId,
        input.venueId,
        input.provider,
        input.connectionId,
        ciphertext,
        credentials.scopes.join(" "),
        new Date(input.now.getTime() + credentials.expiresInSeconds * 1000),
        input.now,
      ],
    );
    await client.query(
      `update integration_connection
       set status = 'connected', credentials_ref = $2, last_sync_at = $3, updated_at = $3
       where id = $1`,
      [input.connectionId, `vault://local-sandbox/${input.provider}`, input.now],
    );
    return result.rows[0] as TokenRow;
  }

  private async providerAccessToken(
    client: PoolClient,
    input: {
      tenantId: string;
      venueId: string;
      provider: NotificationProvider;
      now: Date;
    },
  ): Promise<{ accessToken: string; connectionId: string }> {
    let connection = (
      await client.query<ConnectionRow>(
        `select * from integration_connection
         where venue_id = $1 and provider = $2
         for update`,
        [input.venueId, input.provider],
      )
    ).rows[0];
    if (!connection) {
      const connectionId = newId("int");
      await client.query(
        `insert into integration_connection
           (id, tenant_id, venue_id, provider, status, credentials_ref, last_sync_at, created_at, updated_at)
         values ($1, $2, $3, $4, 'connected', $5, $6, $6, $6)`,
        [
          connectionId,
          input.tenantId,
          input.venueId,
          input.provider,
          `vault://local-sandbox/${input.provider}`,
          input.now,
        ],
      );
      await this.createSandboxToken(client, {
        ...input,
        connectionId,
      });
      const created = await client.query<TokenRow>(
        `select * from integration_oauth_token where connection_id = $1`,
        [connectionId],
      );
      const token = created.rows[0] as TokenRow;
      const decrypted = this.decryptAccessToken(token, input.provider);
      return { accessToken: decrypted, connectionId };
    }
    if (connection.status === "disconnected") {
      throw new NotificationProviderError(
        input.provider,
        "not_connected",
        "Notification provider is disconnected.",
        { retryable: true },
      );
    }
    if (connection.status === "reauth_required") {
      throw new NotificationAuthError(
        input.provider,
        "reauth_required",
        "Notification provider requires reconnection.",
      );
    }
    let token = (
      await client.query<TokenRow>(
        `select * from integration_oauth_token where connection_id = $1 for update`,
        [connection.id],
      )
    ).rows[0];
    if (!token) {
      if (
        connection.credentials_ref &&
        !connection.credentials_ref.startsWith("vault://local-sandbox/") &&
        !connection.credentials_ref.startsWith("vault://encrypted/")
      ) {
        throw new NotificationAuthError(
          input.provider,
          "missing_credentials",
          "Notification provider credentials are missing.",
        );
      }
      token = await this.createSandboxToken(client, {
        ...input,
        connectionId: connection.id,
      });
    }
    const accessToken = this.decryptAccessToken(token, input.provider);
    const refreshedConnection = await client.query<ConnectionRow>(
      `update integration_connection
       set status = 'connected', updated_at = $2
       where id = $1
       returning *`,
      [connection.id, input.now],
    );
    connection = refreshedConnection.rows[0] ?? connection;
    return { accessToken, connectionId: connection.id };
  }

  private decryptAccessToken(token: TokenRow, provider: NotificationProvider): string {
    try {
      const parsed = JSON.parse(
        decryptIntegrationSecret(token.token_ciphertext, this.encryptionKey),
      ) as { accessToken?: unknown };
      if (typeof parsed.accessToken !== "string" || parsed.accessToken.length === 0) {
        throw new NotificationAuthError(
          provider,
          "invalid_credentials",
          "Notification provider credentials are invalid.",
        );
      }
      return parsed.accessToken;
    } catch (error) {
      if (error instanceof NotificationProviderError) {
        throw error;
      }
      throw new NotificationAuthError(
        provider,
        "invalid_credentials",
        "Notification provider credentials could not be read.",
      );
    }
  }

  private async markReauthRequired(
    client: PoolClient,
    input: {
      tenantId: string;
      venueId: string | null;
      connectionId: string;
      provider: NotificationProvider;
      now: Date;
    },
  ): Promise<void> {
    await client.query(
      `update integration_connection
       set status = 'reauth_required', updated_at = $2
       where id = $1`,
      [input.connectionId, input.now],
    );
    await appendAudit(client, {
      tenantId: input.tenantId,
      venueId: input.venueId,
      actorId: null,
      action: "integration.notifications.reauth_required",
      entity: "integration_connection",
      entityId: input.connectionId,
      after: { provider: input.provider },
    });
  }

  private async attemptDelivery(
    client: PoolClient,
    row: NotificationRow,
    now: Date,
  ): Promise<AttemptOutcome> {
    const channel = row.channel as NotificationChannel;
    const provider = notificationProviderForChannel(channel);
    const attempts = row.attempts + 1;
    const recipient = row.recipient ?? payloadString(row.payload, "recipient");
    const subject = payloadString(row.payload, "subject");
    const body = payloadString(row.payload, "body");
    const template = row.template as NotificationTemplate;
    const purpose = row.purpose as NotificationPurpose;
    let connectionId: string | null = null;
    try {
      const access = await this.providerAccessToken(client, {
        tenantId: row.tenant_id,
        venueId: row.venue_id as string,
        provider,
        now,
      });
      connectionId = access.connectionId;
      let providerRef: string;
      if (channel === "sms") {
        const smsRequest = {
          venueId: row.venue_id as string,
          to: recipient,
          from: this.twilioFromNumber,
          body,
          idempotencyKey: row.id,
          template,
          purpose,
        };
        if (this.smsDriver === "log") {
          const result = await this.logSms.sendSms(access.accessToken, smsRequest);
          providerRef = result.sid;
        } else {
          const result = await this.twilio.sendSms(access.accessToken, smsRequest);
          providerRef = result.sid;
        }
      } else {
        const emailRequest = {
          venueId: row.venue_id as string,
          to: recipient,
          fromEmail: this.emailFromAddress,
          fromName: this.mailDriver === "smtp" ? "" : this.postmarkFromName,
          subject,
          textBody: body,
          tag: template,
          metadata: { notificationId: row.id },
          idempotencyKey: row.id,
          purpose,
        };
        if (this.mailDriver === "smtp") {
          if (!this.smtp) {
            throw new NotificationUnavailableError("postmark", "SMTP mail driver is unavailable.");
          }
          try {
            const result = await this.smtp.sendEmail(access.accessToken, emailRequest);
            providerRef = result.messageId;
          } catch (error) {
            if (error instanceof SmtpError) {
              throw new NotificationProviderError("postmark", error.code, error.message, {
                retryable: error.retryable,
              });
            }
            throw error;
          }
        } else if (this.mailDriver === "log") {
          const result = await this.logMail.sendEmail(access.accessToken, emailRequest);
          providerRef = result.messageId;
        } else {
          const result = await this.postmark.sendEmail(access.accessToken, emailRequest);
          providerRef = result.messageId;
        }
      }
      await client.query(
        `update notification
         set status = 'delivered', provider_ref = $2, attempts = $3, sent_at = coalesce(sent_at, $4),
             delivered_at = coalesce(delivered_at, $4), last_error = null, next_attempt_at = $4,
             failed_at = null, updated_at = $4
         where id = $1`,
        [row.id, providerRef, attempts, now],
      );
      if (connectionId) {
        await client.query(
          `update integration_connection
           set status = case when status = 'reauth_required' then status else 'connected' end,
               last_sync_at = $2, updated_at = $2
           where id = $1`,
          [connectionId, now],
        );
      }
      if (row.venue_id) {
        await this.recordDeliveryEvent(client, {
          tenantId: row.tenant_id,
          venueId: row.venue_id,
          notificationId: row.id,
          provider,
          providerEventId: null,
          eventType: "delivered",
          status: "delivered",
          payload: {
            attempts,
            driver: channel === "sms" ? this.smsDriver : this.mailDriver,
            sandbox:
              (channel === "sms" && this.smsDriver === "twilio") ||
              (channel === "email" && this.mailDriver === "postmark"),
          },
          occurredAt: now,
        });
      }
      return {
        status: "delivered",
        providerRef,
        lastError: null,
        delivered: true,
        retried: false,
        deadLettered: false,
      };
    } catch (error) {
      const providerError =
        error instanceof NotificationProviderError
          ? error
          : new NotificationUnavailableError(provider, "Notification provider failed.");
      const authFailure = providerError instanceof NotificationAuthError;
      if (authFailure && connectionId) {
        await this.markReauthRequired(client, {
          tenantId: row.tenant_id,
          venueId: row.venue_id,
          connectionId,
          provider,
          now,
        });
      }
      const terminal = authFailure || !providerError.retryable;
      const outcome = terminal
        ? null
        : notificationFailureOutcome({
            attempts,
            maxAttempts: row.max_attempts,
            now,
          });
      const status = terminal ? "failed" : (outcome?.status ?? "dlq");
      const deadLettered = terminal || outcome?.deadLettered === true;
      const nextAttemptAt =
        !terminal && outcome?.nextAttemptAt ? new Date(outcome.nextAttemptAt) : now;
      const retried = status === "retry";
      const lastError = `${providerError.code}: ${providerError.message}`;
      await client.query(
        `update notification
         set status = $2, attempts = $3, last_error = $4, next_attempt_at = $5,
             failed_at = case when $6 then $7 else failed_at end, updated_at = $7
         where id = $1`,
        [row.id, status, attempts, lastError, nextAttemptAt, deadLettered, now],
      );
      if (row.venue_id) {
        await this.recordDeliveryEvent(client, {
          tenantId: row.tenant_id,
          venueId: row.venue_id,
          notificationId: row.id,
          provider,
          providerEventId: null,
          eventType: "failed",
          status,
          payload: {
            attempts,
            errorCode: providerError.code,
            retryable: providerError.retryable,
            deadLettered,
          },
          occurredAt: now,
        });
      }
      const auditAfter = {
        notificationId: row.id,
        channel: row.channel,
        template: row.template,
        attempts,
        status,
        errorCode: providerError.code,
        retryable: providerError.retryable,
        deadLettered,
        nextAttemptAt: retried ? nextAttemptAt.toISOString() : null,
      };
      await appendAudit(client, {
        tenantId: row.tenant_id,
        venueId: row.venue_id,
        actorId: null,
        action: "notification.delivery_failed",
        entity: "notification",
        entityId: row.id,
        after: auditAfter,
      });
      if (deadLettered) {
        await appendAudit(client, {
          tenantId: row.tenant_id,
          venueId: row.venue_id,
          actorId: null,
          action: "notification.delivery_alert",
          entity: "notification",
          entityId: row.id,
          after: { ...auditAfter, alert: true },
        });
        this.logger.error(
          `[notifications] delivery alert ${row.id} ${row.channel} ${providerError.code}`,
        );
      } else {
        this.logger.warn(
          `[notifications] retry scheduled ${row.id} ${row.channel} attempt ${attempts}`,
        );
      }
      return {
        status,
        providerRef: null,
        lastError,
        delivered: false,
        retried,
        deadLettered,
      };
    }
  }

  async sendDetailed(
    client: PoolClient,
    input: SendNotificationInput,
  ): Promise<{
    sent: SentNotification[];
    suppressed: Array<{ channel: NotificationChannel; reason: string }>;
  }> {
    const locale = input.locale ?? input.guest.locale ?? "fr-CA";
    const now = input.now ?? new Date();
    const purpose = input.purpose ?? notificationPurposeForTemplate(input.template);
    const requestedChannels: NotificationChannel[] = input.channels
      ? [...input.channels]
      : [
          ...(input.template === "waitlist_ready"
            ? (["sms"] as const)
            : (["email", "sms"] as const)),
        ];
    const consents = await this.loadConsentRecords(client, input.guest.id);
    const trainingVenue = await isVenueTraining(client, input.venue.id);
    const sent: SentNotification[] = [];
    const suppressed: Array<{ channel: NotificationChannel; reason: string }> = [];

    for (const channel of requestedChannels) {
      const rawRecipient =
        channel === "email" ? (input.guest.email ?? "").trim() : (input.guest.phone ?? "").trim();
      if (!rawRecipient) {
        continue;
      }
      const recipient =
        normalizeNotificationRecipient(channel, rawRecipient) ?? rawRecipient.trim();
      const suppressions = await this.loadSuppressions(client, input.tenantId, channel, recipient);
      const consent = evaluateNotificationConsent({
        purpose,
        channel,
        consents,
        suppressions,
      });
      if (!consent.allowed) {
        suppressed.push({ channel, reason: consent.reason ?? "denied" });
        continue;
      }
      const copy = renderNotificationCopy({
        template: input.template,
        locale,
        channel,
        guestName: input.guest.name,
        venueName: input.venue.name,
        venueAddress: input.venue.address,
        reservation: input.reservation ?? null,
        timezone: input.venue.timezone,
      });
      const id = newId("ntf");
      const eventPayload = {
        locale,
        recipient,
        subject: copy.subject,
        body: copy.body,
        guestId: input.guest.id,
        reservationId: input.reservation?.id ?? null,
        reservationCode: input.reservation?.publicCode ?? null,
        template: input.template,
        venueId: input.venue.id,
        purpose,
        consentBasis: consent.basis,
        ...(trainingVenue ? { simulated: true } : {}),
      };
      if (trainingVenue) {
        const id = newId("ntf");
        const providerRef = `training_sim_${channel}_${id.slice(-8)}`;
        await client.query(
          `insert into notification
             (id, tenant_id, venue_id, guest_id, channel, template, status, provider_ref, payload,
              sent_at, recipient, purpose, locale, attempts, max_attempts, next_attempt_at,
              last_error, delivered_at, failed_at, created_at, updated_at)
           values ($1, $2, $3, $4, $5, $6, 'delivered', $7, $8::jsonb, $9, $10, $11, $12, 1, 6,
                   $9, null, $9, null, $9, $9)`,
          [
            id,
            input.tenantId,
            input.venue.id,
            input.guest.id,
            channel,
            input.template,
            providerRef,
            JSON.stringify(eventPayload),
            now,
            recipient,
            purpose,
            locale,
          ],
        );
        await this.recordDeliveryEvent(client, {
          tenantId: input.tenantId,
          venueId: input.venue.id,
          notificationId: id,
          provider: notificationProviderForChannel(channel),
          providerEventId: null,
          eventType: "training_simulated",
          status: "delivered",
          payload: { training: true, channel },
          occurredAt: now,
        });
        sent.push({
          id,
          channel,
          template: input.template,
          purpose,
          status: "delivered",
          locale,
          recipient,
          subject: copy.subject,
          body: copy.body,
          providerRef,
          sentAt: now.toISOString(),
          consentBasis: consent.basis,
          attempts: 1,
          error: null,
        });
        continue;
      }
      const rateDelay = await this.rateLimitDelay(client, {
        tenantId: input.tenantId,
        venueId: input.venue.id,
        channel,
        recipient,
        now,
      });
      if (rateDelay !== null) {
        const nextAttemptAt = new Date(now.getTime() + rateDelay);
        await client.query(
          `insert into notification
             (id, tenant_id, venue_id, guest_id, channel, template, status, provider_ref, payload,
              sent_at, recipient, purpose, locale, attempts, max_attempts, next_attempt_at,
              last_error, delivered_at, failed_at, created_at, updated_at)
           values ($1, $2, $3, $4, $5, $6, 'retry', null, $7::jsonb, null, $8, $9, $10, 0, $11,
                   $12, 'rate_limited', null, null, $13, $13)`,
          [
            id,
            input.tenantId,
            input.venue.id,
            input.guest.id,
            channel,
            input.template,
            JSON.stringify(eventPayload),
            recipient,
            purpose,
            locale,
            Math.min(NOTIFICATION_MAX_ATTEMPTS, 6),
            nextAttemptAt,
            now,
          ],
        );
        await this.recordDeliveryEvent(client, {
          tenantId: input.tenantId,
          venueId: input.venue.id,
          notificationId: id,
          provider: notificationProviderForChannel(channel),
          providerEventId: null,
          eventType: "rate_limited",
          status: "retry",
          payload: { retryAfterMs: rateDelay },
          occurredAt: now,
        });
        sent.push({
          id,
          channel,
          template: input.template,
          purpose,
          status: "retry",
          locale,
          recipient,
          subject: copy.subject,
          body: copy.body,
          providerRef: null,
          sentAt: null,
          consentBasis: consent.basis,
          attempts: 0,
          error: "rate_limited",
        });
        continue;
      }
      const inserted = await client.query<NotificationRow>(
        `insert into notification
           (id, tenant_id, venue_id, guest_id, channel, template, status, provider_ref, payload,
            sent_at, recipient, purpose, locale, attempts, max_attempts, next_attempt_at,
            last_error, delivered_at, failed_at, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, 'queued', null, $7::jsonb, null, $8, $9, $10, 0,
                 $11, $12, null, null, null, $12, $12)
         returning *`,
        [
          id,
          input.tenantId,
          input.venue.id,
          input.guest.id,
          channel,
          input.template,
          JSON.stringify(eventPayload),
          recipient,
          purpose,
          locale,
          Math.min(NOTIFICATION_MAX_ATTEMPTS, 6),
          now,
        ],
      );
      const row = inserted.rows[0] as NotificationRow;
      const outcome = await this.attemptDelivery(client, row, now);
      sent.push({
        id,
        channel,
        template: input.template,
        purpose,
        status: outcome.status,
        locale,
        recipient,
        subject: copy.subject,
        body: copy.body,
        providerRef: outcome.providerRef,
        sentAt: outcome.delivered ? now.toISOString() : null,
        consentBasis: consent.basis,
        attempts: 1,
        error: outcome.lastError,
      });
    }
    return { sent, suppressed };
  }

  async send(client: PoolClient, input: SendNotificationInput): Promise<SentNotification[]> {
    const result = await this.sendDetailed(client, input);
    return result.sent;
  }

  /**
   * Sends 24-hour reminders for one venue inside the caller's tenant-scoped
   * transaction. Locks each due reservation so concurrent scheduler runs
   * cannot send duplicates.
   */
  async sendDueRemindersForVenue(
    client: PoolClient,
    input: { tenantId: string; venueId: string; now?: Date },
  ): Promise<{ reminders: number; reservations: string[] }> {
    const now = input.now ?? new Date();
    const venueResult = await client.query<VenueRow>(
      "select id, tenant_id, name, address, timezone from venue where id = $1",
      [input.venueId],
    );
    const venue = venueResult.rows[0];
    if (!venue) {
      return { reminders: 0, reservations: [] };
    }
    const due = await client.query<{
      id: string;
      guest_id: string | null;
      public_code: string | null;
      party_size: number;
      start_at: Date;
    }>(
      `select r.id, r.guest_id, r.public_code, r.party_size, r.start_at
       from reservation r
       where r.venue_id = $1
         and r.status = 'confirmed'
         and r.confirmation_sent_at is not null
         and r.reminder_sent_at is null
         and r.start_at > $2
         and r.start_at <= $2 + interval '24 hours'
         and r.guest_id is not null
       order by r.start_at asc, r.id asc
       for update of r skip locked`,
      [input.venueId, now],
    );
    let reminders = 0;
    const reservationIds: string[] = [];
    for (const row of due.rows) {
      if (!row.guest_id) {
        continue;
      }
      const guestResult = await client.query<GuestRow>(
        "select id, name, email, phone, locale from guest where id = $1",
        [row.guest_id],
      );
      const guest = guestResult.rows[0];
      if (!guest) {
        continue;
      }
      const sent = await this.send(client, {
        tenantId: input.tenantId,
        venue: {
          id: venue.id,
          name: venue.name,
          address: venue.address,
          timezone: venue.timezone,
        },
        guest: {
          id: guest.id,
          name: guest.name,
          email: guest.email,
          phone: guest.phone,
          locale: guest.locale,
        },
        reservation: {
          id: row.id,
          publicCode: row.public_code,
          partySize: row.party_size,
          startAt: row.start_at,
        },
        template: "reservation_reminder",
        now,
      });
      if (sent.length > 0) {
        await client.query(
          "update reservation set reminder_sent_at = $2, updated_at = now() where id = $1",
          [row.id, now],
        );
        reminders += 1;
        reservationIds.push(row.id);
      }
    }
    return { reminders, reservations: reservationIds };
  }

  /** Cron-style sweep across every venue (called on an interval and by tests/tools). */
  async runDueReminders(now = new Date()): Promise<{ reminders: number }> {
    const venues = await this.database.query<{ id: string; tenant_id: string }>(
      "select id, tenant_id from venue order by id asc",
    );
    let reminders = 0;
    for (const venue of venues) {
      const result = await this.database.withAppContext({ tenantId: venue.tenant_id }, (client) =>
        this.sendDueRemindersForVenue(client, {
          tenantId: venue.tenant_id,
          venueId: venue.id,
          now,
        }),
      );
      reminders += result.reminders;
    }
    return { reminders };
  }

  private async processDueForVenue(
    client: PoolClient,
    input: { tenantId: string; venueId: string; now: Date },
  ): Promise<NotificationProcessResult> {
    const due = await client.query<NotificationRow>(
      `select * from notification
       where venue_id = $1
         and status in ('retry', 'queued')
         and next_attempt_at <= $2
       order by next_attempt_at asc, id asc
       limit 100
       for update skip locked`,
      [input.venueId, input.now],
    );
    const result: NotificationProcessResult = {
      processed: 0,
      delivered: 0,
      retried: 0,
      deadLettered: 0,
      alerts: 0,
    };
    for (const row of due.rows) {
      const outcome = await this.attemptDelivery(client, row, input.now);
      result.processed += 1;
      if (outcome.delivered) {
        result.delivered += 1;
      } else if (outcome.retried) {
        result.retried += 1;
      }
      if (outcome.deadLettered) {
        result.deadLettered += 1;
        result.alerts += 1;
      }
    }
    return result;
  }

  async runDueNotificationRetries(now = new Date()): Promise<NotificationProcessResult> {
    const venues = await this.database.query<{ id: string; tenant_id: string }>(
      "select id, tenant_id from venue order by id asc",
    );
    const total: NotificationProcessResult = {
      processed: 0,
      delivered: 0,
      retried: 0,
      deadLettered: 0,
      alerts: 0,
    };
    for (const venue of venues) {
      const result = await this.database.withAppContext({ tenantId: venue.tenant_id }, (client) =>
        this.processDueForVenue(client, {
          tenantId: venue.tenant_id,
          venueId: venue.id,
          now,
        }),
      );
      total.processed += result.processed;
      total.delivered += result.delivered;
      total.retried += result.retried;
      total.deadLettered += result.deadLettered;
      total.alerts += result.alerts;
    }
    return total;
  }

  private async assertManage(actor: Actor, venueId: string, meta: RequestMeta): Promise<void> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "manage_integrations", {}, meta, { venueId });
  }

  private async loadVenue(client: PoolClient, venueId: string): Promise<VenueRow> {
    const result = await client.query<VenueRow>(
      "select id, tenant_id, name, address, timezone from venue where id = $1",
      [venueId],
    );
    const venue = result.rows[0];
    if (!venue) {
      throw new ProblemException("not_found", { detail: "Venue not found." });
    }
    return venue;
  }

  private async buildProviderStatus(
    client: PoolClient,
    venueId: string,
    provider: NotificationProvider,
  ): Promise<NotificationProviderStatusDto> {
    const connection = (
      await client.query<ConnectionRow>(
        `select * from integration_connection where venue_id = $1 and provider = $2`,
        [venueId, provider],
      )
    ).rows[0];
    const token = connection
      ? (
          await client.query<TokenRow>(
            "select * from integration_oauth_token where connection_id = $1",
            [connection.id],
          )
        ).rows[0]
      : undefined;
    const connected = connection?.status === "connected" && Boolean(token) && !token?.revoked_at;
    const state: NotificationProviderStatusDto["state"] =
      connection?.status === "reauth_required"
        ? "reauth_required"
        : connected
          ? "connected"
          : "disconnected";
    return {
      provider,
      connected,
      state,
      connection: connection
        ? {
            id: connection.id,
            status: connection.status,
            lastSyncAt: toIso(connection.last_sync_at),
            updatedAt: toIso(connection.updated_at),
            credentialsConfigured: Boolean(connection.credentials_ref),
          }
        : null,
      token: token
        ? {
            expiresAt: toIso(token.access_expires_at),
            refreshedAt: toIso(token.refreshed_at),
            revokedAt: toIso(token.revoked_at),
            hasRefreshToken: token.scopes.length > 0,
          }
        : null,
      lastSyncAt: toIso(connection?.last_sync_at ?? null),
      fromAddress: provider === "twilio" ? this.twilioFromNumber : this.emailFromAddress,
    };
  }

  private async buildStatus(
    client: PoolClient,
    actor: Actor,
    venueId: string,
    now: Date,
  ): Promise<NotificationsStatusDto> {
    const twilio = await this.buildProviderStatus(client, venueId, "twilio");
    const postmark = await this.buildProviderStatus(client, venueId, "postmark");
    const countsResult = await client.query<{ status: string; count: number }>(
      `select status, count(*)::int as count
       from notification
       where venue_id = $1
       group by status`,
      [venueId],
    );
    const counts: NotificationsStatusDto["counts"] = {
      queued: 0,
      processing: 0,
      sent: 0,
      retry: 0,
      delivered: 0,
      failed: 0,
      dlq: 0,
      bounced: 0,
      complained: 0,
      suppressed: 0,
    };
    for (const row of countsResult.rows) {
      if (row.status in counts) {
        counts[row.status as keyof NotificationsStatusDto["counts"]] = row.count;
      }
    }
    const recent = await client.query<NotificationRow>(
      `select * from notification
       where venue_id = $1
       order by created_at desc, id desc
       limit 25`,
      [venueId],
    );
    const alerts = await client.query<NotificationRow>(
      `select * from notification
       where venue_id = $1 and status in ('failed', 'dlq', 'bounced', 'complained')
       order by updated_at desc, id desc
       limit 20`,
      [venueId],
    );
    const suppressions = await client.query<{
      id: string;
      channel: string;
      recipient_normalized: string;
      scope: string;
      reason: string;
      source: string;
      created_at: Date;
    }>(
      `select id, channel, recipient_normalized, scope, reason, source, created_at
       from notification_suppression
       where tenant_id = $1 and (venue_id = $2 or venue_id is null)
       order by created_at desc, id desc
       limit 50`,
      [actor.tenantId, venueId],
    );
    const mappedAlerts = alerts.rows.map(mapNotificationRow);
    const reauthRequired =
      twilio.state === "reauth_required" || postmark.state === "reauth_required";
    const bothConnected = twilio.connected && postmark.connected;
    const anyConnected = twilio.connected || postmark.connected;
    const state: NotificationsStatusDto["state"] = reauthRequired
      ? "reauth_required"
      : mappedAlerts.length > 0
        ? "warning"
        : bothConnected
          ? "connected"
          : anyConnected
            ? "warning"
            : "disconnected";
    return {
      venueId,
      mode: "sandbox",
      drivers: { sms: this.smsDriver, email: this.mailDriver },
      state,
      connected: anyConnected,
      reauthRequired,
      serverTime: now.toISOString(),
      providers: { twilio, postmark },
      counts,
      alerts: mappedAlerts,
      recent: recent.rows.map(mapNotificationRow),
      suppressions: suppressions.rows.map(
        (row): NotificationSuppressionDto => ({
          id: row.id,
          channel: row.channel,
          recipientMasked: maskNotificationRecipient(row.channel, row.recipient_normalized),
          scope: row.scope,
          reason: row.reason,
          source: row.source,
          createdAt: toIso(row.created_at) as string,
        }),
      ),
      rateLimits: {
        recipientPerHour: this.recipientHourlyLimit,
        venuePerMinute: this.venueMinuteLimit,
      },
      retryPolicy: {
        maxAttempts: NOTIFICATION_MAX_ATTEMPTS,
        baseMs: NOTIFICATION_RETRY_BASE_MS,
        maxMs: NOTIFICATION_RETRY_MAX_MS,
      },
    };
  }

  async getStatus(
    actor: Actor,
    venueId: string,
    meta: RequestMeta,
  ): Promise<NotificationsStatusDto> {
    await this.assertManage(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        return this.buildStatus(client, actor, venueId, new Date());
      },
    );
  }

  async connectProvider(
    actor: Actor,
    venueId: string,
    rawInput: unknown,
    meta: RequestMeta,
  ): Promise<NotificationsStatusDto> {
    await this.assertManage(actor, venueId, meta);
    const input: NotificationConnectInput = parseInput(notificationConnectSchema, rawInput);
    const now = new Date();
    let credentials: NotificationProviderCredentials;
    try {
      credentials = exchangeNotificationSandboxCode({
        provider: input.provider,
        code: input.authorizationCode?.trim() || `sandbox-connect-${venueId}`,
        venueId,
      });
    } catch (error) {
      if (error instanceof NotificationProviderError) {
        throw new ProblemException("validation", {
          detail: error.message,
          errors: [
            {
              field: "authorizationCode",
              code: error.code,
              message: error.message,
            },
          ],
        });
      }
      throw error;
    }
    credentials.fromAddress =
      input.provider === "twilio" ? this.twilioFromNumber : this.emailFromAddress;
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const existing = (
          await client.query<ConnectionRow>(
            `select * from integration_connection
             where venue_id = $1 and provider = $2
             for update`,
            [venueId, input.provider],
          )
        ).rows[0];
        const connectionId = existing?.id ?? newId("int");
        const tokenId = newId("tok");
        if (existing) {
          await client.query(
            `update integration_connection
             set status = 'connected', credentials_ref = $2, last_sync_at = $3, updated_at = $3
             where id = $1`,
            [connectionId, `vault://encrypted/${tokenId}`, now],
          );
        } else {
          await client.query(
            `insert into integration_connection
               (id, tenant_id, venue_id, provider, status, credentials_ref, last_sync_at, created_at, updated_at)
             values ($1, $2, $3, $4, 'connected', $5, $6, $6, $6)`,
            [
              connectionId,
              actor.tenantId,
              venueId,
              input.provider,
              `vault://encrypted/${tokenId}`,
              now,
            ],
          );
        }
        const ciphertext = encryptIntegrationSecret(
          JSON.stringify(credentials),
          this.encryptionKey,
        );
        await client.query(
          `insert into integration_oauth_token
             (id, tenant_id, venue_id, provider, connection_id, token_ciphertext, key_version, scopes,
              access_expires_at, refreshed_at, revoked_at, updated_at)
           values ($1, $2, $3, $4, $5, $6, 'v1', $7, $8, $9, null, $9)
           on conflict (connection_id) do update
             set token_ciphertext = excluded.token_ciphertext,
                 scopes = excluded.scopes,
                 access_expires_at = excluded.access_expires_at,
                 refreshed_at = excluded.refreshed_at,
                 revoked_at = null,
                 updated_at = excluded.updated_at`,
          [
            tokenId,
            actor.tenantId,
            venueId,
            input.provider,
            connectionId,
            ciphertext,
            credentials.scopes.join(" "),
            new Date(now.getTime() + credentials.expiresInSeconds * 1000),
            now,
          ],
        );
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "integration.notifications.connected",
          entity: "integration_connection",
          entityId: connectionId,
          after: {
            provider: input.provider,
            status: "connected",
            scopes: credentials.scopes,
            credentialsEncrypted: true,
          },
          meta,
        });
        return this.buildStatus(client, actor, venueId, now);
      },
    );
  }

  async disconnectProvider(
    actor: Actor,
    venueId: string,
    rawInput: unknown,
    meta: RequestMeta,
  ): Promise<NotificationsStatusDto> {
    await this.assertManage(actor, venueId, meta);
    const input: NotificationDisconnectInput = parseInput(notificationDisconnectSchema, rawInput);
    const now = new Date();
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const connection = (
          await client.query<ConnectionRow>(
            `select * from integration_connection
             where venue_id = $1 and provider = $2
             for update`,
            [venueId, input.provider],
          )
        ).rows[0];
        if (connection) {
          const tokens = await client.query<{ id: string }>(
            "select id from integration_oauth_token where connection_id = $1",
            [connection.id],
          );
          await client.query("delete from integration_oauth_token where connection_id = $1", [
            connection.id,
          ]);
          await client.query(
            `update integration_connection
             set status = 'disconnected', credentials_ref = null, updated_at = $2
             where id = $1`,
            [connection.id, now],
          );
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "integration.notifications.disconnected",
            entity: "integration_connection",
            entityId: connection.id,
            before: { provider: input.provider, status: connection.status },
            after: {
              provider: input.provider,
              status: "disconnected",
              tokensDeleted: tokens.rowCount ?? 0,
            },
            meta,
          });
        }
        return this.buildStatus(client, actor, venueId, now);
      },
    );
  }

  async processNotifications(
    actor: Actor,
    venueId: string,
    meta: RequestMeta,
  ): Promise<NotificationProcessResult> {
    await this.assertManage(actor, venueId, meta);
    const now = new Date();
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const result = await this.processDueForVenue(client, {
          tenantId: actor.tenantId,
          venueId,
          now,
        });
        if (result.processed > 0) {
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "notification.processed",
            entity: "notification",
            entityId: null,
            after: { ...result },
            meta,
          });
        }
        return result;
      },
    );
  }

  async retryNotifications(
    actor: Actor,
    venueId: string,
    rawInput: unknown,
    meta: RequestMeta,
  ): Promise<NotificationRetryResult> {
    await this.assertManage(actor, venueId, meta);
    const input: NotificationRetryInput = parseInput(notificationRetrySchema, rawInput ?? {});
    const now = new Date();
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        let reset = 0;
        if (input.notificationId) {
          const target = (
            await client.query<{ id: string; status: string }>(
              `select id, status from notification
               where id = $1 and venue_id = $2
               for update`,
              [input.notificationId, venueId],
            )
          ).rows[0];
          if (!target) {
            throw new ProblemException("not_found", { detail: "Notification not found." });
          }
          if (["failed", "dlq", "retry", "queued"].includes(target.status)) {
            await client.query(
              `update notification
               set status = 'queued', attempts = 0, next_attempt_at = $2, last_error = null,
                   failed_at = null, updated_at = $2
               where id = $1`,
              [target.id, now],
            );
            reset = 1;
          }
        } else {
          const updated = await client.query(
            `update notification
             set status = 'queued', attempts = 0, next_attempt_at = $2, last_error = null,
                 failed_at = null, updated_at = $2
             where venue_id = $1 and status in ('failed', 'dlq', 'retry', 'queued')`,
            [venueId, now],
          );
          reset = updated.rowCount ?? 0;
        }
        const processed = await this.processDueForVenue(client, {
          tenantId: actor.tenantId,
          venueId,
          now,
        });
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "notification.retried",
          entity: "notification",
          entityId: input.notificationId ?? null,
          after: { reset, ...processed },
          meta,
        });
        return { reset, ...processed };
      },
    );
  }

  async sendMarketing(
    actor: Actor,
    venueId: string,
    rawInput: unknown,
    meta: RequestMeta,
  ): Promise<{
    sent: SentNotification[];
    suppressed: Array<{ channel: NotificationChannel; reason: string }>;
  }> {
    await this.assertManage(actor, venueId, meta);
    const input: NotificationMarketingInput = parseInput(notificationMarketingSchema, rawInput);
    const now = new Date();
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const venue = await this.loadVenue(client, venueId);
        const guest = (
          await client.query<GuestRow>(
            `select id, name, email, phone, locale
             from guest
             where id = $1 and tenant_id = $2`,
            [input.guestId, actor.tenantId],
          )
        ).rows[0];
        if (!guest) {
          throw new ProblemException("not_found", { detail: "Guest not found." });
        }
        const result = await this.sendDetailed(client, {
          tenantId: actor.tenantId,
          venue: {
            id: venue.id,
            name: venue.name,
            address: venue.address,
            timezone: venue.timezone,
          },
          guest: {
            id: guest.id,
            name: guest.name,
            email: guest.email,
            phone: guest.phone,
            locale: guest.locale,
          },
          template: "marketing_offer",
          purpose: "marketing",
          ...(input.channels ? { channels: input.channels } : {}),
          locale: guest.locale,
          now,
        });
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "notification.marketing_attempted",
          entity: "guest",
          entityId: guest.id,
          after: {
            sent: result.sent.map((item) => ({
              id: item.id,
              channel: item.channel,
              status: item.status,
            })),
            suppressed: result.suppressed,
          },
          meta,
        });
        return result;
      },
    );
  }

  private async verifySignature(
    provider: NotificationProvider,
    body: unknown,
    signature: string | undefined,
  ): Promise<void> {
    const rawBody = JSON.stringify(body ?? {});
    const secret = provider === "twilio" ? this.twilioWebhookSecret : this.postmarkWebhookSecret;
    const valid =
      provider === "twilio"
        ? verifyTwilioWebhookSignature(rawBody, signature, secret)
        : verifyPostmarkWebhookSignature(rawBody, signature, secret);
    if (!valid) {
      throw new ProblemException("unauthorized", {
        detail: `Invalid ${provider === "twilio" ? "Twilio" : "Postmark"} webhook signature.`,
      });
    }
  }

  async handleTwilioWebhook(
    body: unknown,
    signature: string | undefined,
    meta: RequestMeta,
  ): Promise<NotificationWebhookResult> {
    await this.verifySignature("twilio", body, signature);
    const input = parseInput(twilioWebhookSchema, body);
    if (input.status !== null) {
      return this.handleTwilioStatus(input, meta);
    }
    if (input.body !== null && isOptOutKeyword(input.body)) {
      return this.handleTwilioOptOut(input, meta);
    }
    return { received: true, duplicate: false, matched: false, type: "ignored" };
  }

  private async handleTwilioStatus(
    input: ReturnType<typeof twilioWebhookSchema.parse>,
    meta: RequestMeta,
  ): Promise<NotificationWebhookResult> {
    const mapped = mapTwilioStatus(input.status);
    const rawStatus = (input.status ?? "").trim().toLowerCase();
    const rows = await this.database.query<{
      id: string;
      tenant_id: string;
      venue_id: string | null;
    }>(
      `select id, tenant_id, venue_id
       from notification
       where provider_ref = $1
       order by created_at desc
       limit 1`,
      [input.messageSid],
    );
    const target = rows[0];
    if (!target) {
      return { received: true, duplicate: false, matched: false, type: mapped };
    }
    const now = new Date();
    return this.database.withAppContext({ tenantId: target.tenant_id }, async (client) => {
      const notification = (
        await client.query<NotificationRow>("select * from notification where id = $1 for update", [
          target.id,
        ])
      ).rows[0];
      if (!notification?.venue_id) {
        return { received: true, duplicate: false, matched: false, type: mapped };
      }
      const eventId = `${input.messageSid}:${rawStatus}`;
      const inserted = await this.recordDeliveryEvent(client, {
        tenantId: notification.tenant_id,
        venueId: notification.venue_id,
        notificationId: notification.id,
        provider: "twilio",
        providerEventId: eventId,
        eventType: rawStatus || mapped,
        status: mapped,
        payload: {
          providerStatus: input.status,
          errorCode: input.errorCode,
          errorMessage: input.errorMessage ? input.errorMessage.slice(0, 240) : null,
        },
        occurredAt: now,
      });
      if (!inserted) {
        return {
          received: true,
          duplicate: true,
          matched: true,
          type: mapped,
          notificationId: notification.id,
          status: notification.status,
        };
      }
      const updated = await client.query<{ status: string }>(
        `update notification
         set status = case
               when $2 = 'delivered' then 'delivered'
               when $2 = 'failed' and status in ('delivered', 'bounced', 'complained') then status
               when $2 = 'failed' then 'failed'
               when $2 = 'sent' and status in ('queued', 'processing', 'retry') then 'sent'
               else status
             end,
             delivered_at = case when $2 = 'delivered' then coalesce(delivered_at, $3) else delivered_at end,
             failed_at = case when $2 = 'failed' then coalesce(failed_at, $3) else failed_at end,
             last_error = case when $2 = 'failed' then coalesce($4, last_error) else last_error end,
             updated_at = $3
         where id = $1
         returning status`,
        [notification.id, mapped, now, input.errorMessage ?? input.errorCode ?? null],
      );
      const status = updated.rows[0]?.status ?? notification.status;
      await appendAudit(client, {
        tenantId: notification.tenant_id,
        venueId: notification.venue_id,
        actorId: null,
        action: "notification.delivery_updated",
        entity: "notification",
        entityId: notification.id,
        after: {
          provider: "twilio",
          providerStatus: input.status,
          status,
          eventId,
        },
        meta,
      });
      if (mapped === "failed") {
        await appendAudit(client, {
          tenantId: notification.tenant_id,
          venueId: notification.venue_id,
          actorId: null,
          action: "notification.delivery_alert",
          entity: "notification",
          entityId: notification.id,
          after: {
            provider: "twilio",
            providerStatus: input.status,
            status,
            errorCode: input.errorCode,
            alert: true,
          },
          meta,
        });
      }
      return {
        received: true,
        duplicate: false,
        matched: true,
        type: mapped,
        notificationId: notification.id,
        status,
      };
    });
  }

  private async handleTwilioOptOut(
    input: ReturnType<typeof twilioWebhookSchema.parse>,
    meta: RequestMeta,
  ): Promise<NotificationWebhookResult> {
    const phone =
      normalizeNotificationRecipient("sms", input.from ?? "") ?? (input.from ?? "").trim();
    if (!phone) {
      return { received: true, duplicate: false, matched: false, type: "opt_out" };
    }
    const recent = await this.database.query<{
      id: string;
      tenant_id: string;
      venue_id: string | null;
      guest_id: string | null;
    }>(
      `select id, tenant_id, venue_id, guest_id
       from notification
       where channel = 'sms' and recipient = $1
       order by created_at desc
       limit 1`,
      [phone],
    );
    let target = recent[0] ?? null;
    if (!target) {
      const guestMatches = await this.database.query<{
        id: string;
        tenant_id: string;
      }>(
        `select id, tenant_id from guest
         where phone_normalized = $1
         order by created_at desc
         limit 1`,
        [phone],
      );
      const guest = guestMatches[0];
      if (!guest) {
        return { received: true, duplicate: false, matched: false, type: "opt_out" };
      }
      const venue = await this.database.query<{ id: string }>(
        "select id from venue where tenant_id = $1 order by id asc limit 1",
        [guest.tenant_id],
      );
      if (!venue[0]) {
        return { received: true, duplicate: false, matched: false, type: "opt_out" };
      }
      target = {
        id: "",
        tenant_id: guest.tenant_id,
        venue_id: venue[0].id,
        guest_id: guest.id,
      };
    }
    if (!target.venue_id) {
      return { received: true, duplicate: false, matched: false, type: "opt_out" };
    }
    const tenantId = target.tenant_id;
    const venueId = target.venue_id;
    const notificationId = target.id || null;
    const now = new Date();
    return this.database.withAppContext({ tenantId }, async (client) => {
      const eventId = `inbound:${input.messageSid}`;
      const inserted = await this.recordDeliveryEvent(client, {
        tenantId,
        venueId,
        notificationId,
        provider: "twilio",
        providerEventId: eventId,
        eventType: "opt_out",
        status: "opt_out",
        payload: { keyword: "STOP", source: "twilio_inbound" },
        occurredAt: now,
      });
      if (!inserted) {
        return { received: true, duplicate: true, matched: true, type: "opt_out" };
      }
      const guest = (
        await client.query<{ id: string }>(
          "select id from guest where phone_normalized = $1 limit 1",
          [phone],
        )
      ).rows[0];
      const guestId = guest?.id ?? target.guest_id;
      const suppression = await client.query<{ id: string }>(
        `insert into notification_suppression
           (id, tenant_id, venue_id, guest_id, channel, recipient_normalized, scope, reason, source,
            created_at, updated_at)
         values ($1, $2, $3, $4, 'sms', $5, 'all', 'stop', 'twilio_inbound', $6, $6)
         on conflict (tenant_id, channel, recipient_normalized, scope) do update
           set reason = 'stop', source = 'twilio_inbound', venue_id = excluded.venue_id,
               guest_id = coalesce(notification_suppression.guest_id, excluded.guest_id),
               updated_at = excluded.updated_at
         returning id`,
        [newId("nsu"), tenantId, venueId, guestId ?? null, phone, now],
      );
      if (guestId) {
        for (const purpose of ["transactional", "marketing"]) {
          await client.query(
            `insert into guest_consent
               (id, tenant_id, guest_id, channel, purpose, granted, source, created_at)
             values ($1, $2, $3, 'sms', $4, false, 'twilio_stop', clock_timestamp())`,
            [newId("gcs"), tenantId, guestId, purpose],
          );
        }
      }
      await appendAudit(client, {
        tenantId,
        venueId,
        actorId: null,
        action: "notification.opt_out",
        entity: "notification_suppression",
        entityId: suppression.rows[0]?.id ?? null,
        after: {
          channel: "sms",
          recipientMasked: maskNotificationRecipient("sms", phone),
          scope: "all",
          reason: "stop",
          source: "twilio_inbound",
          guestId: guestId ?? null,
          notificationId,
        },
        meta,
      });
      return {
        received: true,
        duplicate: false,
        matched: true,
        type: "opt_out",
        ...(notificationId ? { notificationId } : {}),
        suppressed: "all",
      };
    });
  }

  async handlePostmarkWebhook(
    body: unknown,
    signature: string | undefined,
    meta: RequestMeta,
  ): Promise<NotificationWebhookResult> {
    await this.verifySignature("postmark", body, signature);
    const input = parseInput(postmarkWebhookSchema, body);
    const classification = classifyPostmarkEvent({
      event: input.event,
      bounceType: input.bounceType,
    });
    const rows = await this.database.query<{
      id: string;
      tenant_id: string;
      venue_id: string | null;
    }>(
      `select id, tenant_id, venue_id
       from notification
       where provider_ref = $1
       order by created_at desc
       limit 1`,
      [input.messageId],
    );
    const target = rows[0];
    if (!target) {
      return {
        received: true,
        duplicate: false,
        matched: false,
        type: classification.eventType,
      };
    }
    const now = new Date();
    const eventId =
      input.eventId.trim() ||
      `${input.messageId}:${classification.eventType}:${input.bounceType ?? ""}`;
    return this.database.withAppContext({ tenantId: target.tenant_id }, async (client) => {
      const notification = (
        await client.query<NotificationRow>("select * from notification where id = $1 for update", [
          target.id,
        ])
      ).rows[0];
      if (!notification?.venue_id) {
        return {
          received: true,
          duplicate: false,
          matched: false,
          type: classification.eventType,
        };
      }
      const inserted = await this.recordDeliveryEvent(client, {
        tenantId: notification.tenant_id,
        venueId: notification.venue_id,
        notificationId: notification.id,
        provider: "postmark",
        providerEventId: eventId,
        eventType: classification.eventType,
        status: classification.status ?? notification.status,
        payload: {
          bounceType: input.bounceType,
          description: input.description ? input.description.slice(0, 240) : null,
          occurredAt: input.occurredAt,
        },
        occurredAt: now,
      });
      if (!inserted) {
        return {
          received: true,
          duplicate: true,
          matched: true,
          type: classification.eventType,
          notificationId: notification.id,
          status: notification.status,
          suppressed: classification.suppression?.scope ?? null,
        };
      }
      let status = notification.status;
      if (classification.status) {
        const updated = await client.query<{ status: string }>(
          `update notification
           set status = $2,
               delivered_at = case when $2 = 'delivered' then coalesce(delivered_at, $3) else delivered_at end,
               failed_at = case when $2 in ('bounced', 'complained', 'failed', 'dlq') then coalesce(failed_at, $3) else failed_at end,
               last_error = case when $2 in ('bounced', 'complained') then $4 else last_error end,
               updated_at = $3
           where id = $1
           returning status`,
          [
            notification.id,
            classification.status,
            now,
            input.description
              ? `${classification.eventType}: ${input.description.slice(0, 200)}`
              : classification.eventType,
          ],
        );
        status = updated.rows[0]?.status ?? classification.status;
      }
      const recipientNormalized =
        notification.recipient ??
        normalizeNotificationRecipient("email", input.recipient) ??
        input.recipient.trim().toLowerCase();
      let suppressionId: string | null = null;
      if (classification.suppression) {
        const suppression = await client.query<{ id: string }>(
          `insert into notification_suppression
             (id, tenant_id, venue_id, guest_id, channel, recipient_normalized, scope, reason,
              source, created_at, updated_at)
           values ($1, $2, $3, $4, 'email', $5, $6, $7, 'postmark_webhook', $8, $8)
           on conflict (tenant_id, channel, recipient_normalized, scope) do update
             set reason = excluded.reason, source = 'postmark_webhook',
                 venue_id = excluded.venue_id,
                 guest_id = coalesce(notification_suppression.guest_id, excluded.guest_id),
                 updated_at = excluded.updated_at
           returning id`,
          [
            newId("nsu"),
            notification.tenant_id,
            notification.venue_id,
            notification.guest_id,
            recipientNormalized,
            classification.suppression.scope,
            classification.suppression.reason,
            now,
          ],
        );
        suppressionId = suppression.rows[0]?.id ?? null;
        if (notification.guest_id) {
          if (classification.suppression.reason === "complaint") {
            await client.query(
              `insert into guest_consent
                 (id, tenant_id, guest_id, channel, purpose, granted, source, created_at)
               values ($1, $2, $3, 'email', 'marketing', false, 'postmark_complaint',
                       clock_timestamp())`,
              [newId("gcs"), notification.tenant_id, notification.guest_id],
            );
          } else if (classification.suppression.reason === "hard_bounce") {
            for (const purpose of ["transactional", "marketing"]) {
              await client.query(
                `insert into guest_consent
                   (id, tenant_id, guest_id, channel, purpose, granted, source, created_at)
                 values ($1, $2, $3, 'email', $4, false, 'postmark_bounce',
                         clock_timestamp())`,
                [newId("gcs"), notification.tenant_id, notification.guest_id, purpose],
              );
            }
          }
        }
      }
      if (classification.eventType === "complaint") {
        await appendAudit(client, {
          tenantId: notification.tenant_id,
          venueId: notification.venue_id,
          actorId: null,
          action: "notification.complained",
          entity: "notification",
          entityId: notification.id,
          after: {
            provider: "postmark",
            eventType: classification.eventType,
            status,
            suppressionScope: "marketing",
            reason: "complaint",
            suppressionId,
            guestId: notification.guest_id,
          },
          meta,
        });
      } else if (classification.eventType === "hard_bounce") {
        await appendAudit(client, {
          tenantId: notification.tenant_id,
          venueId: notification.venue_id,
          actorId: null,
          action: "notification.bounced",
          entity: "notification",
          entityId: notification.id,
          after: {
            provider: "postmark",
            eventType: classification.eventType,
            status,
            suppressionScope: "all",
            reason: "hard_bounce",
            suppressionId,
            guestId: notification.guest_id,
          },
          meta,
        });
      } else {
        await appendAudit(client, {
          tenantId: notification.tenant_id,
          venueId: notification.venue_id,
          actorId: null,
          action: "notification.delivery_updated",
          entity: "notification",
          entityId: notification.id,
          after: {
            provider: "postmark",
            eventType: classification.eventType,
            status,
            eventId,
          },
          meta,
        });
      }
      if (classification.eventType === "complaint" || classification.eventType === "hard_bounce") {
        await appendAudit(client, {
          tenantId: notification.tenant_id,
          venueId: notification.venue_id,
          actorId: null,
          action: "notification.delivery_alert",
          entity: "notification",
          entityId: notification.id,
          after: {
            provider: "postmark",
            eventType: classification.eventType,
            status,
            alert: true,
          },
          meta,
        });
      }
      return {
        received: true,
        duplicate: false,
        matched: true,
        type: classification.eventType,
        notificationId: notification.id,
        status,
        suppressed: classification.suppression?.scope ?? null,
      };
    });
  }
}
