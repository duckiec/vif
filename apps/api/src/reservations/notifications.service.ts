import { randomUUID } from "node:crypto";
import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { createTranslator, type Locale, type MessageKey } from "@vif/i18n";
import type { PoolClient } from "pg";
import { DatabaseService } from "../database/database.service.js";

export type NotificationChannel = "email" | "sms";

export type NotificationTemplate =
  | "reservation_confirmation"
  | "reservation_pending"
  | "reservation_reminder"
  | "reservation_cancelled"
  | "waitlist_ready";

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
  reservation: NotificationReservation;
  template: NotificationTemplate;
  channels?: ReadonlyArray<NotificationChannel>;
  /** Overrides the guest locale for this message (public booking uses the submitted locale). */
  locale?: Locale;
  now?: Date;
}

export interface SentNotification {
  id: string;
  channel: NotificationChannel;
  template: NotificationTemplate;
  status: string;
  locale: Locale;
  recipient: string;
  subject: string;
  body: string;
  providerRef: string;
  sentAt: string;
  consentBasis: string;
}

interface TemplateCopy {
  subjectKey: MessageKey;
  bodyKey: MessageKey;
}

const templateCopy: Record<NotificationTemplate, TemplateCopy> = {
  reservation_confirmation: {
    subjectKey: "notifications.confirmationSubject",
    bodyKey: "notifications.confirmationBody",
  },
  reservation_pending: {
    subjectKey: "notifications.pendingSubject",
    bodyKey: "notifications.pendingBody",
  },
  reservation_reminder: {
    subjectKey: "notifications.reminderSubject",
    bodyKey: "notifications.reminderBody",
  },
  reservation_cancelled: {
    subjectKey: "notifications.cancellationSubject",
    bodyKey: "notifications.cancellationBody",
  },
  waitlist_ready: {
    subjectKey: "notifications.waitlistReadySubject",
    bodyKey: "notifications.waitlistReadyBody",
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
  guestName: string | null;
  venueName: string;
  venueAddress: string | null;
  reservation: NotificationReservation;
  timezone: string;
}): { subject: string; body: string } {
  const translator = createTranslator(input.locale);
  const copy = templateCopy[input.template];
  const { date, time } = formatNotificationDate(
    new Date(input.reservation.startAt),
    input.locale,
    input.timezone,
  );
  const values = {
    guest: input.guestName ?? (input.locale === "fr-CA" ? "client" : "guest"),
    venue: input.venueName,
    address: input.venueAddress ?? "",
    party: input.reservation.partySize,
    date,
    time,
    code: input.reservation.publicCode ?? input.reservation.id,
    policy: translator.t("notifications.policy"),
  };
  return {
    subject: translator.t(copy.subjectKey, values),
    body: translator.t(copy.bodyKey, values),
  };
}

/**
 * Sandbox notification delivery (Postmark/Twilio adapters land in later
 * steps). Every transactional send is rendered in the guest locale and stored
 * in `notification` with delivery status + provider reference. Marketing
 * consent is never consulted here: reservation/waitlist messages are sent on
 * the legitimate-purpose basis, while explicit transactional consent denial
 * for a channel is respected. Marketing messages require express consent and
 * are never emitted by this service.
 */
@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private reminderTimer: ReturnType<typeof setInterval> | null = null;

  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  onModuleInit(): void {
    this.reminderTimer = setInterval(() => {
      void this.runDueReminders().catch(() => {
        // Reminder polling must never crash the API process.
      });
    }, 5 * 60_000);
    this.reminderTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.reminderTimer) {
      clearInterval(this.reminderTimer);
      this.reminderTimer = null;
    }
  }

  private async channelConsent(
    client: PoolClient,
    guestId: string,
    channel: NotificationChannel,
  ): Promise<{ allowed: boolean; basis: string }> {
    const consent = await client.query<{ granted: boolean }>(
      `select granted
       from guest_consent
       where guest_id = $1
         and channel = $2
         and purpose in ('transactional', 'reservation_updates')
       order by created_at desc
       limit 1`,
      [guestId, channel],
    );
    const latest = consent.rows[0];
    if (!latest) {
      return { allowed: true, basis: "legitimate_purpose" };
    }
    return latest.granted
      ? { allowed: true, basis: "consent" }
      : { allowed: false, basis: "consent_withdrawn" };
  }

  async send(client: PoolClient, input: SendNotificationInput): Promise<SentNotification[]> {
    const locale = input.locale ?? input.guest.locale ?? "fr-CA";
    const now = input.now ?? new Date();
    const copy = renderNotificationCopy({
      template: input.template,
      locale,
      guestName: input.guest.name,
      venueName: input.venue.name,
      venueAddress: input.venue.address,
      reservation: input.reservation,
      timezone: input.venue.timezone,
    });
    const requestedChannels: NotificationChannel[] = input.channels
      ? [...input.channels]
      : ["email", "sms"];
    const sent: SentNotification[] = [];
    for (const channel of requestedChannels) {
      const recipient =
        channel === "email" ? (input.guest.email ?? "").trim() : (input.guest.phone ?? "").trim();
      if (!recipient) {
        continue;
      }
      const consent = await this.channelConsent(client, input.guest.id, channel);
      if (!consent.allowed) {
        continue;
      }
      const id = newId("ntf");
      const providerRef = `local-sandbox:${channel}:${randomUUID().replaceAll("-", "").slice(0, 12)}`;
      const payload = {
        locale,
        recipient,
        subject: copy.subject,
        body: copy.body,
        guestId: input.guest.id,
        reservationId: input.reservation.id,
        reservationCode: input.reservation.publicCode,
        template: input.template,
        venueId: input.venue.id,
        consentBasis: consent.basis,
      };
      await client.query(
        `insert into notification
           (id, tenant_id, venue_id, guest_id, channel, template, status, provider_ref, payload, sent_at)
         values ($1, $2, $3, $4, $5, $6, 'delivered', $7, $8::jsonb, $9)`,
        [
          id,
          input.tenantId,
          input.venue.id,
          input.guest.id,
          channel,
          input.template,
          providerRef,
          JSON.stringify(payload),
          now,
        ],
      );
      sent.push({
        id,
        channel,
        template: input.template,
        status: "delivered",
        locale,
        recipient,
        subject: copy.subject,
        body: copy.body,
        providerRef,
        sentAt: now.toISOString(),
        consentBasis: consent.basis,
      });
    }
    return sent;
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
    const venueResult = await client.query<{
      id: string;
      name: string;
      address: string | null;
      timezone: string;
    }>("select id, name, address, timezone from venue where id = $1", [input.venueId]);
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
      const guestResult = await client.query<{
        id: string;
        name: string;
        email: string | null;
        phone: string | null;
        locale: Locale;
      }>("select id, name, email, phone, locale from guest where id = $1", [row.guest_id]);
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
}
