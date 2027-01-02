import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, loadRootEnv } from "../../apps/api/dist/index.js";
import {
  createDb,
  createPool,
  resolveDatabaseConfig,
  runMigrations,
} from "../../packages/db/dist/index.js";
import { signNotificationWebhook } from "../../packages/integrations/dist/index.js";
import {
  cleanupFixtures,
  EMAILS,
  installFixtures,
  PASSWORDS,
  TENANT_A,
  VENUE_A1,
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
let app;

const FLOOR = "flr_ntf_salle";
const SECTION = "sec_ntf_a";
const TABLE = "tbl_ntf_d01";
const TABLE_FOUR = "tbl_ntf_d02";
const TWILIO_SECRET = process.env.TWILIO_WEBHOOK_SECRET ?? "vif-local-only-twilio-webhook-secret";
const POSTMARK_SECRET =
  process.env.POSTMARK_WEBHOOK_SECRET ?? "vif-local-only-postmark-webhook-secret";
const previousDrivers = {
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: integration suite restores optional driver env.
  sms: process.env.SMS_DRIVER,
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: integration suite restores optional driver env.
  mail: process.env.MAIL_DRIVER,
};

async function setupFixture() {
  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ($1, $2, $3, 'Salle', 1200, 800, 1, 'published', now())`,
    [FLOOR, TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ($1, $2, $3, $4, 'A', 'Façade', 'amber', 1)`,
    [SECTION, TENANT_A, VENUE_A1, FLOOR],
  );
  await pool.query(
    `insert into "table"
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h,
        joinable, accessible, status)
     values
       ($1, $3, $4, $5, $6, 'D01', 2, 'round', 60, 60, 80, 80, false, false, 'available'),
       ($2, $3, $4, $5, $6, 'D02', 4, 'square', 220, 60, 96, 72, false, false, 'available')`,
    [TABLE, TABLE_FOUR, TENANT_A, VENUE_A1, FLOOR, SECTION],
  );
}

async function call(method, url, options = {}) {
  const headers = { ...(options.headers ?? {}) };
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  return app.inject({
    method,
    url,
    ...(options.payload !== undefined ? { payload: options.payload } : {}),
    headers,
  });
}

async function loginToken(email, password) {
  const response = await call("POST", "/v1/auth/login", { payload: { email, password } });
  expect(response.statusCode, response.body).toBe(200);
  return response.json().token;
}

async function rows(sql, values = []) {
  return (await pool.query(sql, values)).rows;
}

async function webhook(provider, payload, secret, signatureOverride) {
  const rawBody = JSON.stringify(payload);
  const signature = signatureOverride ?? signNotificationWebhook(rawBody, secret);
  return app.inject({
    method: "POST",
    url: `/v1/webhooks/${provider}`,
    payload: rawBody,
    headers: {
      "content-type": "application/json",
      [provider === "twilio" ? "x-twilio-signature" : "x-postmark-signature"]: signature,
    },
  });
}

async function bookPublic(payload) {
  const response = await call("POST", "/v1/public/venues/test-venue-a1/reservations", {
    payload,
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json();
}

async function createGuest(token, payload) {
  const response = await call("POST", `/v1/venues/${VENUE_A1}/guests`, {
    token,
    payload,
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json().guest;
}

async function createHostReservation(token, payload) {
  const response = await call("POST", `/v1/venues/${VENUE_A1}/reservations`, {
    token,
    payload,
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json();
}

beforeAll(async () => {
  // This suite exercises the optional Twilio/Postmark sandbox contract drivers.
  process.env.SMS_DRIVER = "twilio";
  process.env.MAIL_DRIVER = "postmark";
  await runMigrations(appDb);
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

beforeEach(async () => {
  await installFixtures(pool);
  await setupFixture();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
  for (const [key, value] of [
    ["SMS_DRIVER", previousDrivers.sms],
    ["MAIL_DRIVER", previousDrivers.mail],
  ]) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe("notifications (STEP-027, requires `pnpm dev:infra`)", () => {
  it("AT-INT-09/AT-RES-15/AT-RES-21 sends localized FR/EN confirmations, reminders, and waitlist SMS through Twilio/Postmark sandbox, records status callbacks, and encrypts credentials", async () => {
    const manager = await loginToken(EMAILS.managerA, PASSWORDS.managerA);
    const host = await loginToken(EMAILS.hostA, PASSWORDS.hostA);

    // FR public booking -> confirmation email + SMS in French.
    const fr = await bookPublic({
      date: "2027-04-02",
      time: "19:00",
      partySize: 4,
      firstName: "Camille",
      lastName: "Roy",
      phone: "(514) 555-0301",
      email: "camille.roy@example.test",
      locale: "fr-CA",
      reminderConsent: true,
      policyAccepted: true,
    });
    const frGuestId = fr.guest.id;
    const notifications = await rows(
      `select id, channel, template, status, provider_ref, payload, recipient, purpose, locale,
              attempts, delivered_at
       from notification where guest_id = $1 order by channel`,
      [frGuestId],
    );
    expect(notifications.map((row) => row.channel)).toEqual(["email", "sms"]);
    for (const row of notifications) {
      expect(row.template).toBe("reservation_confirmation");
      expect(row.status).toBe("delivered");
      expect(row.purpose).toBe("transactional");
      expect(row.locale).toBe("fr-CA");
      expect(row.attempts).toBe(1);
      expect(row.delivered_at).toBeTruthy();
      expect(row.payload.locale).toBe("fr-CA");
      expect(String(row.payload.subject)).toContain("confirmée");
      expect(row.provider_ref).toMatch(row.channel === "email" ? /^postmark_sbx_/ : /^twilio_sbx_/);
      if (row.channel === "sms") {
        expect(String(row.payload.body)).toContain("réservation confirmée");
        expect(String(row.payload.body).length).toBeLessThanOrEqual(160);
      } else {
        expect(row.recipient).toBe("camille.roy@example.test");
      }
    }
    const smsNotification = notifications.find((row) => row.channel === "sms");
    const emailNotification = notifications.find((row) => row.channel === "email");
    expect(smsNotification.recipient).toBe("+15145550301");

    // Provider credentials are encrypted at rest and never returned by the API.
    const connections = await rows(
      `select c.provider, c.status, c.credentials_ref,
              t.token_ciphertext, t.scopes, t.key_version
       from integration_connection c
       join integration_oauth_token t on t.connection_id = c.id
       where c.venue_id = $1 and c.provider in ('twilio', 'postmark')
       order by c.provider`,
      [VENUE_A1],
    );
    expect(connections.map((row) => row.provider)).toEqual(["postmark", "twilio"]);
    for (const connection of connections) {
      expect(connection.status).toBe("connected");
      expect(connection.key_version).toBe("v1");
      expect(connection.token_ciphertext).toMatch(/^v1\./);
      expect(connection.token_ciphertext).not.toContain("sbx_at_");
      expect(connection.credentials_ref).toMatch(/^vault:\/\/local-sandbox\//);
    }

    // Status endpoint is manager-only and reports both providers + counts.
    const status = await call("GET", `/v1/venues/${VENUE_A1}/integrations/notifications/status`, {
      token: manager,
    });
    expect(status.statusCode, status.body).toBe(200);
    expect(status.json()).toMatchObject({
      mode: "sandbox",
      state: "connected",
      connected: true,
      reauthRequired: false,
      rateLimits: { recipientPerHour: 8, venuePerMinute: 120 },
      retryPolicy: { maxAttempts: 6, baseMs: 60_000, maxMs: 3_600_000 },
    });
    expect(status.json().providers.twilio).toMatchObject({ provider: "twilio", connected: true });
    expect(status.json().providers.postmark).toMatchObject({
      provider: "postmark",
      connected: true,
    });
    expect(status.json().counts.delivered).toBeGreaterThanOrEqual(2);
    expect(status.json().recent.length).toBeGreaterThanOrEqual(2);
    expect(status.json().recent[0].recipientMasked).not.toContain("camille");
    const hostStatus = await call(
      "GET",
      `/v1/venues/${VENUE_A1}/integrations/notifications/status`,
      { token: host },
    );
    expect(hostStatus.statusCode).toBe(403);

    // Twilio status callback stored once; duplicate ignored; bad signature rejected.
    const callbackPayload = {
      MessageSid: smsNotification.provider_ref,
      MessageStatus: "delivered",
    };
    const callback = await webhook("twilio", callbackPayload, TWILIO_SECRET);
    expect(callback.statusCode, callback.body).toBe(200);
    expect(callback.json()).toMatchObject({
      received: true,
      duplicate: false,
      matched: true,
      type: "delivered",
      notificationId: smsNotification.id,
      status: "delivered",
    });
    const duplicateCallback = await webhook("twilio", callbackPayload, TWILIO_SECRET);
    expect(duplicateCallback.statusCode, duplicateCallback.body).toBe(200);
    expect(duplicateCallback.json().duplicate).toBe(true);
    const events = await rows(
      `select provider, event_type, status, provider_event_id
       from notification_delivery_event
       where notification_id = $1 order by created_at asc`,
      [smsNotification.id],
    );
    expect(events.filter((event) => event.event_type === "delivered")).toHaveLength(2);
    expect(
      events.filter(
        (event) => event.provider_event_id === `${smsNotification.provider_ref}:delivered`,
      ),
    ).toHaveLength(1);
    const badSignature = await webhook("twilio", callbackPayload, TWILIO_SECRET, "deadbeef");
    expect(badSignature.statusCode).toBe(401);

    // EN host reservation, then manager runs the 24 h reminder scheduler.
    const dueStart = new Date(Date.now() + 23 * 3_600_000).toISOString();
    const due = await createHostReservation(host, {
      guestName: "Reminder Client",
      phone: "(514) 555-0302",
      email: "reminder.client@example.test",
      locale: "en-CA",
      partySize: 2,
      startAt: dueStart,
      tableId: TABLE,
    });
    const run = await call("POST", `/v1/venues/${VENUE_A1}/reservations/reminders/run`, {
      token: manager,
    });
    expect(run.statusCode, run.body).toBe(200);
    expect(run.json().reminders).toBe(1);
    const reminders = await rows(
      `select channel, template, status, provider_ref, payload, recipient
       from notification where guest_id = $1 and template = 'reservation_reminder'
       order by channel`,
      [due.guest.id],
    );
    expect(reminders.map((row) => row.channel)).toEqual(["email", "sms"]);
    for (const reminder of reminders) {
      expect(reminder.status).toBe("delivered");
      expect(reminder.payload.locale).toBe("en-CA");
      expect(String(reminder.payload.subject)).toContain("Reminder");
      if (reminder.channel === "email") {
        expect(String(reminder.payload.body)).toContain("reminder");
      } else {
        expect(String(reminder.payload.body)).toContain("reminder");
        expect(String(reminder.payload.body).length).toBeLessThanOrEqual(160);
      }
      expect(reminder.provider_ref).toMatch(
        reminder.channel === "email" ? /^postmark_sbx_/ : /^twilio_sbx_/,
      );
    }

    // Waitlist SMS uses the guest locale and stores delivery status + audit.
    const waitlistGuest = await createGuest(manager, {
      name: "Waitlist Client",
      phone: "(514) 555-0311",
      email: "waitlist.client@example.test",
      locale: "en-CA",
    });
    const waitlist = await call("POST", `/v1/venues/${VENUE_A1}/waitlist`, {
      token: host,
      payload: { guestId: waitlistGuest.id, partySize: 2 },
    });
    expect(waitlist.statusCode, waitlist.body).toBe(201);
    const entryId = waitlist.json().entry.id;
    const called = await call("POST", `/v1/venues/${VENUE_A1}/waitlist/${entryId}/call`, {
      token: host,
    });
    expect(called.statusCode, called.body).toBe(200);
    expect(called.json().notification).toMatchObject({
      channel: "sms",
      template: "waitlist_ready",
      status: "delivered",
      locale: "en-CA",
    });
    const waitlistNotification = await rows(
      "select provider_ref, payload, recipient from notification where id = $1",
      [called.json().notification.id],
    );
    expect(waitlistNotification[0].provider_ref).toMatch(/^twilio_sbx_/);
    expect(waitlistNotification[0].recipient).toBe("+15145550311");
    expect(waitlistNotification[0].payload.locale).toBe("en-CA");
    expect(String(waitlistNotification[0].payload.body)).toContain("ready");
    expect(String(waitlistNotification[0].payload.body).length).toBeLessThanOrEqual(160);
    const calledAudit = await rows(
      "select action, after from audit_event where entity_id = $1 and action = 'waitlist.called'",
      [entryId],
    );
    expect(calledAudit).toHaveLength(1);
    expect(calledAudit[0].after.notificationId).toBe(called.json().notification.id);
    expect(emailNotification.status).toBe("delivered");
  });

  it("AT-RES-16/AT-RES-21/AT-INT-09 honors STOP opt-out immediately for SMS, writes the consent log, blocks waitlist SMS, and leaves email working", async () => {
    const host = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const manager = await loginToken(EMAILS.managerA, PASSWORDS.managerA);
    const booking = await bookPublic({
      date: "2027-04-02",
      time: "19:00",
      partySize: 2,
      firstName: "Stop",
      lastName: "Client",
      phone: "(514) 555-0320",
      email: "stop.client@example.test",
      locale: "fr-CA",
      reminderConsent: true,
      policyAccepted: true,
    });
    const guestId = booking.guest.id;
    const before = await rows(
      "select count(*)::int as count from notification where guest_id = $1",
      [guestId],
    );
    expect(before[0].count).toBe(2);

    const stopPayload = {
      MessageSid: "SM_inbound_stop_1",
      From: "+15145550320",
      To: "+15145550100",
      Body: "STOP",
    };
    const stop = await webhook("twilio", stopPayload, TWILIO_SECRET);
    expect(stop.statusCode, stop.body).toBe(200);
    expect(stop.json()).toMatchObject({
      received: true,
      duplicate: false,
      matched: true,
      type: "opt_out",
      suppressed: "all",
    });
    const suppressions = await rows(
      `select channel, recipient_normalized, scope, reason, source, guest_id, venue_id
       from notification_suppression where guest_id = $1`,
      [guestId],
    );
    expect(suppressions).toEqual([
      {
        channel: "sms",
        recipient_normalized: "+15145550320",
        scope: "all",
        reason: "stop",
        source: "twilio_inbound",
        guest_id: guestId,
        venue_id: VENUE_A1,
      },
    ]);
    const consentRows = await rows(
      `select channel, purpose, granted, source
       from guest_consent where guest_id = $1 and source = 'twilio_stop'
       order by purpose`,
      [guestId],
    );
    expect(consentRows).toEqual([
      { channel: "sms", purpose: "marketing", granted: false, source: "twilio_stop" },
      { channel: "sms", purpose: "transactional", granted: false, source: "twilio_stop" },
    ]);
    const optOutAudit = await rows(
      `select action, after from audit_event
       where venue_id = $1 and action = 'notification.opt_out'`,
      [VENUE_A1],
    );
    expect(optOutAudit).toHaveLength(1);
    expect(optOutAudit[0].after).toMatchObject({
      channel: "sms",
      scope: "all",
      reason: "stop",
      source: "twilio_inbound",
      guestId,
    });

    // Duplicate STOP is idempotent and does not append more consent rows.
    const duplicate = await webhook("twilio", stopPayload, TWILIO_SECRET);
    expect(duplicate.statusCode, duplicate.body).toBe(200);
    expect(duplicate.json().duplicate).toBe(true);
    const afterDuplicateConsent = await rows(
      "select count(*)::int as count from guest_consent where guest_id = $1 and source = 'twilio_stop'",
      [guestId],
    );
    expect(afterDuplicateConsent[0].count).toBe(2);

    // Re-booking (even with reminderConsent re-granting transactional SMS) still
    // sends only email; suppression wins over a newer consent grant.
    const second = await bookPublic({
      date: "2027-04-03",
      time: "19:00",
      partySize: 2,
      firstName: "Stop",
      lastName: "Client",
      phone: "(514) 555-0320",
      email: "stop.client@example.test",
      locale: "fr-CA",
      reminderConsent: true,
      policyAccepted: true,
    });
    expect(second.guest.id).toBe(guestId);
    expect(second.notifications.map((item) => item.channel)).toEqual(["email"]);
    const smsCount = await rows(
      "select count(*)::int as count from notification where guest_id = $1 and channel = 'sms'",
      [guestId],
    );
    expect(smsCount[0].count).toBe(1);
    const emailCount = await rows(
      "select count(*)::int as count from notification where guest_id = $1 and channel = 'email'",
      [guestId],
    );
    expect(emailCount[0].count).toBe(2);

    // Waitlist call rejects because the only channel is SMS and it is suppressed.
    const waitlist = await call("POST", `/v1/venues/${VENUE_A1}/waitlist`, {
      token: host,
      payload: { guestId, partySize: 2 },
    });
    expect(waitlist.statusCode, waitlist.body).toBe(201);
    const blockedCall = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/waitlist/${waitlist.json().entry.id}/call`,
      { token: host },
    );
    expect(blockedCall.statusCode).toBe(409);
    expect(blockedCall.json().errors[0].code).toBe("consent_required");

    const status = await call("GET", `/v1/venues/${VENUE_A1}/integrations/notifications/status`, {
      token: manager,
    });
    expect(status.json().suppressions).toHaveLength(1);
    expect(status.json().suppressions[0]).toMatchObject({
      channel: "sms",
      scope: "all",
      reason: "stop",
      source: "twilio_inbound",
    });
    expect(status.json().suppressions[0].recipientMasked).toBe("•••0320");
  });

  it("AT-INT-10/AT-COMP-08/AT-COMP-09 sends marketing only with express consent and honors Postmark complaints (no marketing) and hard bounces (all email suppressed)", async () => {
    const manager = await loginToken(EMAILS.managerA, PASSWORDS.managerA);
    const guest = await createGuest(manager, {
      name: "Marketing Client",
      phone: "(514) 555-0330",
      email: "marketing.client@example.test",
      locale: "fr-CA",
      consents: [
        { channel: "email", purpose: "marketing", granted: true, source: "test" },
        { channel: "sms", purpose: "marketing", granted: true, source: "test" },
      ],
    });
    const first = await call("POST", `/v1/venues/${VENUE_A1}/notifications/marketing`, {
      token: manager,
      payload: { guestId: guest.id, channels: ["email", "sms"] },
    });
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json().suppressed).toEqual([]);
    expect(first.json().sent).toHaveLength(2);
    const marketingRows = await rows(
      `select id, channel, status, provider_ref, payload
       from notification where guest_id = $1 and template = 'marketing_offer' order by channel`,
      [guest.id],
    );
    expect(marketingRows.map((row) => row.channel)).toEqual(["email", "sms"]);
    const emailRow = marketingRows.find((row) => row.channel === "email");
    const smsRow = marketingRows.find((row) => row.channel === "sms");
    expect(emailRow.status).toBe("delivered");
    expect(String(emailRow.payload.body)).toContain("STOP");
    expect(String(emailRow.payload.body)).toContain("désinscrivez");
    expect(String(smsRow.payload.body)).toContain("STOP");
    expect(String(smsRow.payload.body).length).toBeLessThanOrEqual(160);

    // Postmark SpamComplaint: recorded, marketing suppressed, consent log updated.
    const complaintPayload = {
      id: "pm_evt_complaint_1",
      messageId: emailRow.provider_ref,
      event: "spam_complaint",
      recipient: "marketing.client@example.test",
      description: "Marked as spam",
    };
    const complaint = await webhook("postmark", complaintPayload, POSTMARK_SECRET);
    expect(complaint.statusCode, complaint.body).toBe(200);
    expect(complaint.json()).toMatchObject({
      received: true,
      duplicate: false,
      matched: true,
      type: "complaint",
      notificationId: emailRow.id,
      status: "complained",
      suppressed: "marketing",
    });
    const complained = await rows(
      "select status, failed_at, last_error from notification where id = $1",
      [emailRow.id],
    );
    expect(complained[0].status).toBe("complained");
    expect(complained[0].failed_at).toBeTruthy();
    expect(complained[0].last_error).toContain("complaint");
    const complaintSuppression = await rows(
      `select channel, scope, reason, source from notification_suppression
       where guest_id = $1 and reason = 'complaint'`,
      [guest.id],
    );
    expect(complaintSuppression).toEqual([
      { channel: "email", scope: "marketing", reason: "complaint", source: "postmark_webhook" },
    ]);
    const complaintConsent = await rows(
      `select channel, purpose, granted, source from guest_consent
       where guest_id = $1 and source = 'postmark_complaint'`,
      [guest.id],
    );
    expect(complaintConsent).toEqual([
      { channel: "email", purpose: "marketing", granted: false, source: "postmark_complaint" },
    ]);
    const complaintAudit = await rows(
      `select action, after from audit_event
       where action in ('notification.complained', 'notification.delivery_alert')
         and entity_id = $1 order by action`,
      [emailRow.id],
    );
    expect(complaintAudit.map((row) => row.action)).toEqual([
      "notification.complained",
      "notification.delivery_alert",
    ]);
    const duplicateComplaint = await webhook("postmark", complaintPayload, POSTMARK_SECRET);
    expect(duplicateComplaint.statusCode, duplicateComplaint.body).toBe(200);
    expect(duplicateComplaint.json().duplicate).toBe(true);

    // Re-grant marketing consent explicitly; complaint suppression still blocks email.
    const regrant = await call("POST", `/v1/venues/${VENUE_A1}/guests/${guest.id}/consent`, {
      token: manager,
      payload: { channel: "email", purpose: "marketing", granted: true, source: "test" },
    });
    expect(regrant.statusCode, regrant.body).toBe(200);
    const retryMarketing = await call("POST", `/v1/venues/${VENUE_A1}/notifications/marketing`, {
      token: manager,
      payload: { guestId: guest.id, channels: ["email", "sms"] },
    });
    expect(retryMarketing.statusCode, retryMarketing.body).toBe(200);
    expect(retryMarketing.json().sent.map((item) => item.channel)).toEqual(["sms"]);
    expect(retryMarketing.json().suppressed).toEqual([{ channel: "email", reason: "complaint" }]);
    const emailMarketingCount = await rows(
      `select count(*)::int as count from notification
       where guest_id = $1 and template = 'marketing_offer' and channel = 'email'`,
      [guest.id],
    );
    expect(emailMarketingCount[0].count).toBe(1);

    // Hard bounce suppresses all email (including transactional).
    const bounce = await bookPublic({
      date: "2027-04-04",
      time: "19:00",
      partySize: 2,
      firstName: "Bounce",
      lastName: "Client",
      phone: "(514) 555-0331",
      email: "bounce.client@example.test",
      locale: "fr-CA",
      policyAccepted: true,
    });
    const bounceEmail = await rows(
      `select id, provider_ref from notification
       where guest_id = $1 and channel = 'email' and template = 'reservation_confirmation'`,
      [bounce.guest.id],
    );
    expect(bounceEmail).toHaveLength(1);
    const bouncePayload = {
      id: "pm_evt_bounce_1",
      messageId: bounceEmail[0].provider_ref,
      event: "bounce",
      bounceType: "HardBounce",
      recipient: "bounce.client@example.test",
      description: "Mailbox does not exist",
    };
    const bounced = await webhook("postmark", bouncePayload, POSTMARK_SECRET);
    expect(bounced.statusCode, bounced.body).toBe(200);
    expect(bounced.json()).toMatchObject({
      matched: true,
      type: "hard_bounce",
      status: "bounced",
      suppressed: "all",
    });
    expect(
      (await rows("select status from notification where id = $1", [bounceEmail[0].id]))[0].status,
    ).toBe("bounced");
    const bounceSuppression = await rows(
      `select channel, scope, reason, source from notification_suppression
       where guest_id = $1 and reason = 'hard_bounce'`,
      [bounce.guest.id],
    );
    expect(bounceSuppression).toEqual([
      { channel: "email", scope: "all", reason: "hard_bounce", source: "postmark_webhook" },
    ]);
    const bounceConsent = await rows(
      `select purpose, granted, source from guest_consent
       where guest_id = $1 and source = 'postmark_bounce' order by purpose`,
      [bounce.guest.id],
    );
    expect(bounceConsent).toEqual([
      { purpose: "marketing", granted: false, source: "postmark_bounce" },
      { purpose: "transactional", granted: false, source: "postmark_bounce" },
    ]);
    const bounceAudit = await rows(
      `select action from audit_event
       where entity_id = $1 and action in ('notification.bounced', 'notification.delivery_alert')
       order by action`,
      [bounceEmail[0].id],
    );
    expect(bounceAudit.map((row) => row.action)).toEqual([
      "notification.bounced",
      "notification.delivery_alert",
    ]);
  });

  it("retries failures with exponential backoff, alerts at DLQ, and delivers after reconnect + manual retry; permissions enforced", async () => {
    const manager = await loginToken(EMAILS.managerA, PASSWORDS.managerA);
    const host = await loginToken(EMAILS.hostA, PASSWORDS.hostA);

    const connected = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/integrations/notifications/connect`,
      {
        token: manager,
        payload: { provider: "postmark", authorizationCode: "outage-code" },
      },
    );
    expect(connected.statusCode, connected.body).toBe(200);
    expect(connected.json().providers.postmark).toMatchObject({
      provider: "postmark",
      connected: true,
      state: "connected",
    });
    const tokenRow = (
      await rows(
        `select c.credentials_ref, t.token_ciphertext
         from integration_connection c join integration_oauth_token t on t.connection_id = c.id
         where c.venue_id = $1 and c.provider = 'postmark'`,
        [VENUE_A1],
      )
    )[0];
    expect(tokenRow.credentials_ref).toMatch(/^vault:\/\/encrypted\/tok_/);
    expect(tokenRow.token_ciphertext).toMatch(/^v1\./);
    expect(tokenRow.token_ciphertext).not.toContain("pm_sbx_at_");
    expect(tokenRow.token_ciphertext).not.toContain("outage");

    const created = await createHostReservation(host, {
      guestName: "Failure Client",
      phone: "(514) 555-0340",
      email: "failure.client@example.test",
      locale: "fr-CA",
      partySize: 2,
      date: "2027-04-05",
      time: "19:00",
      tableId: TABLE,
    });
    const failureEmail = (
      await rows(
        `select id, status, attempts, last_error, next_attempt_at, provider_ref
         from notification
         where guest_id = $1 and channel = 'email' and template = 'reservation_confirmation'`,
        [created.guest.id],
      )
    )[0];
    expect(failureEmail.status).toBe("retry");
    expect(failureEmail.attempts).toBe(1);
    expect(failureEmail.provider_ref).toBeNull();
    expect(failureEmail.last_error).toContain("provider_unavailable");
    expect(new Date(failureEmail.next_attempt_at).getTime()).toBeGreaterThan(Date.now());
    const failedAudit = await rows(
      `select action, after from audit_event
       where entity_id = $1 and action = 'notification.delivery_failed'`,
      [failureEmail.id],
    );
    expect(failedAudit).toHaveLength(1);
    expect(failedAudit[0].after).toMatchObject({
      attempts: 1,
      deadLettered: false,
      errorCode: "provider_unavailable",
    });
    const earlyAlert = await rows(
      `select id from audit_event where entity_id = $1 and action = 'notification.delivery_alert'`,
      [failureEmail.id],
    );
    expect(earlyAlert).toEqual([]);
    const failedEvents = await rows(
      `select event_type, status from notification_delivery_event
       where notification_id = $1 and event_type = 'failed'`,
      [failureEmail.id],
    );
    expect(failedEvents).toHaveLength(1);
    expect(failedEvents[0].status).toBe("retry");

    // Simulate repeated failures leading to DLQ on the next due attempt.
    await pool.query(
      `update notification
       set attempts = 5, next_attempt_at = now() - interval '1 second'
       where id = $1`,
      [failureEmail.id],
    );
    const processed = await call("POST", `/v1/venues/${VENUE_A1}/notifications/process`, {
      token: manager,
      payload: {},
    });
    expect(processed.statusCode, processed.body).toBe(200);
    expect(processed.json()).toMatchObject({ processed: 1, deadLettered: 1, alerts: 1 });
    const dead = (
      await rows("select status, attempts, failed_at from notification where id = $1", [
        failureEmail.id,
      ])
    )[0];
    expect(dead.status).toBe("dlq");
    expect(dead.attempts).toBe(6);
    expect(dead.failed_at).toBeTruthy();
    const alerts = await rows(
      `select action, after from audit_event
       where entity_id = $1 and action = 'notification.delivery_alert'`,
      [failureEmail.id],
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0].after).toMatchObject({
      attempts: 6,
      status: "dlq",
      deadLettered: true,
      alert: true,
    });
    const statusAfterDlq = await call(
      "GET",
      `/v1/venues/${VENUE_A1}/integrations/notifications/status`,
      { token: manager },
    );
    expect(statusAfterDlq.json().alerts.some((item) => item.id === failureEmail.id)).toBe(true);
    expect(statusAfterDlq.json().counts.dlq).toBeGreaterThanOrEqual(1);
    expect(statusAfterDlq.json().state).toBe("warning");

    // Non-managers cannot process/retry/connect/disconnect.
    const forbiddenProcess = await call("POST", `/v1/venues/${VENUE_A1}/notifications/process`, {
      token: host,
      payload: {},
    });
    expect(forbiddenProcess.statusCode).toBe(403);
    const forbiddenRetry = await call("POST", `/v1/venues/${VENUE_A1}/notifications/retry`, {
      token: host,
      payload: {},
    });
    expect(forbiddenRetry.statusCode).toBe(403);
    const forbiddenConnect = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/integrations/notifications/connect`,
      { token: host, payload: { provider: "postmark" } },
    );
    expect(forbiddenConnect.statusCode).toBe(403);

    // Reconnect with healthy sandbox credentials and retry the DLQ row.
    const reconnected = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/integrations/notifications/connect`,
      { token: manager, payload: { provider: "postmark" } },
    );
    expect(reconnected.statusCode, reconnected.body).toBe(200);
    const retried = await call("POST", `/v1/venues/${VENUE_A1}/notifications/retry`, {
      token: manager,
      payload: { notificationId: failureEmail.id },
    });
    expect(retried.statusCode, retried.body).toBe(200);
    expect(retried.json()).toMatchObject({ reset: 1, processed: 1, delivered: 1, deadLettered: 0 });
    const delivered = (
      await rows(
        `select status, attempts, provider_ref, delivered_at, last_error
         from notification where id = $1`,
        [failureEmail.id],
      )
    )[0];
    expect(delivered.status).toBe("delivered");
    expect(delivered.attempts).toBe(1);
    expect(delivered.provider_ref).toMatch(/^postmark_sbx_/);
    expect(delivered.delivered_at).toBeTruthy();
    expect(delivered.last_error).toBeNull();
    expect(
      (
        await rows(
          `select id from audit_event where entity_id = $1 and action = 'notification.retried'`,
          [failureEmail.id],
        )
      ).length,
    ).toBe(1);

    // Disconnect deletes credentials and a subsequent send waits as retryable not_connected.
    const disconnected = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/integrations/notifications/disconnect`,
      { token: manager, payload: { provider: "postmark" } },
    );
    expect(disconnected.statusCode, disconnected.body).toBe(200);
    expect(disconnected.json().providers.postmark).toMatchObject({
      connected: false,
      state: "disconnected",
      token: null,
    });
    const tokenCount = await rows(
      `select count(*)::int as count from integration_oauth_token t
       join integration_connection c on c.id = t.connection_id
       where c.venue_id = $1 and c.provider = 'postmark'`,
      [VENUE_A1],
    );
    expect(tokenCount[0].count).toBe(0);
    const newReservation = await createHostReservation(host, {
      guestName: "Disconnected Client",
      phone: "(514) 555-0341",
      email: "disconnected.client@example.test",
      locale: "fr-CA",
      partySize: 2,
      date: "2027-04-06",
      time: "19:00",
      tableId: TABLE,
    });
    const disconnectedNotification = (
      await rows(
        `select status, attempts, last_error from notification
         where guest_id = $1 and channel = 'email' order by created_at desc limit 1`,
        [newReservation.guest.id],
      )
    )[0];
    expect(disconnectedNotification.status).toBe("retry");
    expect(disconnectedNotification.attempts).toBe(1);
    expect(disconnectedNotification.last_error).toContain("not_connected");
    const integrationAudits = await rows(
      `select action from audit_event where venue_id = $1
         and action like 'integration.notifications.%' order by created_at asc`,
      [VENUE_A1],
    );
    expect(integrationAudits.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        "integration.notifications.connected",
        "integration.notifications.disconnected",
      ]),
    );
  });

  it("enforces marketing consent and per-recipient rate limits, and isolates venues by tenant", async () => {
    const manager = await loginToken(EMAILS.managerA, PASSWORDS.managerA);
    const ownerB = await loginToken(EMAILS.ownerB, PASSWORDS.ownerB);
    const guest = await createGuest(manager, {
      name: "Consent Client",
      phone: "(514) 555-0350",
      email: "consent.client@example.test",
      locale: "fr-CA",
    });
    const blocked = await call("POST", `/v1/venues/${VENUE_A1}/notifications/marketing`, {
      token: manager,
      payload: { guestId: guest.id, channels: ["email", "sms"] },
    });
    expect(blocked.statusCode, blocked.body).toBe(200);
    expect(blocked.json().sent).toEqual([]);
    expect(blocked.json().suppressed).toEqual([
      { channel: "email", reason: "marketing_consent_required" },
      { channel: "sms", reason: "marketing_consent_required" },
    ]);
    const noMarketing = await rows(
      "select id from notification where guest_id = $1 and template = 'marketing_offer'",
      [guest.id],
    );
    expect(noMarketing).toEqual([]);
    const attemptAudit = await rows(
      `select after from audit_event
       where entity_id = $1 and action = 'notification.marketing_attempted'`,
      [guest.id],
    );
    expect(attemptAudit[0].after.suppressed).toEqual([
      { channel: "email", reason: "marketing_consent_required" },
      { channel: "sms", reason: "marketing_consent_required" },
    ]);

    // Grant email marketing consent only; SMS remains suppressed.
    const consent = await call("POST", `/v1/venues/${VENUE_A1}/guests/${guest.id}/consent`, {
      token: manager,
      payload: { channel: "email", purpose: "marketing", granted: true, source: "test" },
    });
    expect(consent.statusCode, consent.body).toBe(200);
    const emailOnly = await call("POST", `/v1/venues/${VENUE_A1}/notifications/marketing`, {
      token: manager,
      payload: { guestId: guest.id, channels: ["email", "sms"] },
    });
    expect(emailOnly.statusCode, emailOnly.body).toBe(200);
    expect(emailOnly.json().sent.map((item) => item.channel)).toEqual(["email"]);
    expect(emailOnly.json().suppressed).toEqual([
      { channel: "sms", reason: "marketing_consent_required" },
    ]);

    // Seed 8 recent sends to the same recipient/channel, then the 9th is queued
    // with a rate_limited retry marker.
    for (let index = 0; index < 8; index += 1) {
      await pool.query(
        `insert into notification
           (id, tenant_id, venue_id, guest_id, channel, template, status, recipient, purpose,
            locale, attempts, max_attempts, next_attempt_at, payload, created_at, updated_at)
         values ($1, $2, $3, $4, 'email', 'reservation_reminder', 'delivered', $5,
                 'transactional', 'fr-CA', 1, 6, now() - interval '5 minutes', '{}'::jsonb,
                 now() - interval '5 minutes', now() - interval '5 minutes')`,
        [`ntf_rate_${index}`, TENANT_A, VENUE_A1, guest.id, "consent.client@example.test"],
      );
    }
    const rateLimited = await call("POST", `/v1/venues/${VENUE_A1}/notifications/marketing`, {
      token: manager,
      payload: { guestId: guest.id, channels: ["email"] },
    });
    expect(rateLimited.statusCode, rateLimited.body).toBe(200);
    expect(rateLimited.json().sent).toHaveLength(1);
    expect(rateLimited.json().sent[0]).toMatchObject({ status: "retry", providerRef: null });
    const rateRow = (
      await rows(
        `select id, status, attempts, last_error, next_attempt_at, provider_ref
         from notification
         where guest_id = $1 and template = 'marketing_offer' and channel = 'email'
         order by created_at desc limit 1`,
        [guest.id],
      )
    )[0];
    expect(rateRow.status).toBe("retry");
    expect(rateRow.attempts).toBe(0);
    expect(rateRow.last_error).toBe("rate_limited");
    expect(rateRow.provider_ref).toBeNull();
    expect(new Date(rateRow.next_attempt_at).getTime()).toBeGreaterThan(Date.now());
    const rateEvent = await rows(
      `select event_type, status from notification_delivery_event where notification_id = $1`,
      [rateRow.id],
    );
    expect(rateEvent).toEqual([{ event_type: "rate_limited", status: "retry" }]);
    await pool.query(
      "update notification set next_attempt_at = now() - interval '1 second' where id = $1",
      [rateRow.id],
    );
    const processed = await call("POST", `/v1/venues/${VENUE_A1}/notifications/process`, {
      token: manager,
      payload: {},
    });
    expect(processed.statusCode, processed.body).toBe(200);
    expect(processed.json().delivered).toBeGreaterThanOrEqual(1);
    const deliveredRate = await rows(
      "select status, provider_ref, attempts from notification where id = $1",
      [rateRow.id],
    );
    expect(deliveredRate[0]).toMatchObject({
      status: "delivered",
      attempts: 1,
    });
    expect(deliveredRate[0].provider_ref).toMatch(/^postmark_sbx_/);

    // Cross-tenant owner cannot read or operate another tenant's venue.
    expect(
      (
        await call("GET", `/v1/venues/${VENUE_A1}/integrations/notifications/status`, {
          token: ownerB,
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await call("POST", `/v1/venues/${VENUE_A1}/notifications/marketing`, {
          token: ownerB,
          payload: { guestId: guest.id, channels: ["email"] },
        })
      ).statusCode,
    ).toBe(403);
  });
});
