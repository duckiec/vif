import { performance } from "node:perf_hooks";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { HostBoardEventsService } from "../../apps/api/dist/host-board/host-board-events.service.js";
import { createApp, loadRootEnv } from "../../apps/api/dist/index.js";
import {
  createDb,
  createPool,
  resolveDatabaseConfig,
  runMigrations,
} from "../../packages/db/dist/index.js";
import {
  cleanupFixtures,
  EMAILS,
  installFixtures,
  PASSWORDS,
  TENANT_A,
  USER_IDS,
  VENUE_A1,
  VENUE_A2,
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
let app;

const FLOOR_SALLE = "flr_res_salle";
const FLOOR_TERRASSE = "flr_res_terrasse";
const SECTION_A = "sec_res_a";
const SECTION_B = "sec_res_b";
const SECTION_C = "sec_res_c";
const TABLES = {
  d01: "tbl_res_d01",
  d02: "tbl_res_d02",
  d03: "tbl_res_d03",
  d04: "tbl_res_d04",
  d05: "tbl_res_d05",
  d06: "tbl_res_d06",
  b01: "tbl_res_b01",
  pat01: "tbl_res_pat01",
};

function torontoDateIso(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const read = (type) => parts.find((part) => part.type === type)?.value ?? "";
  return `${read("year")}-${read("month")}-${read("day")}`;
}

async function setupReservationFixture() {
  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values
       ($1, $3, $4, 'Salle', 1200, 800, 1, 'published', now()),
       ($2, $3, $4, 'Terrasse', 1200, 800, 1, 'published', now())`,
    [FLOOR_SALLE, FLOOR_TERRASSE, TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values
       ($1, $4, $5, $6, 'A', 'Façade', 'amber', 1),
       ($2, $4, $5, $6, 'B', 'Arrière', 'indigo', 2),
       ($3, $4, $5, $7, 'C', 'Terrasse', 'moss', 1)`,
    [SECTION_A, SECTION_B, SECTION_C, TENANT_A, VENUE_A1, FLOOR_SALLE, FLOOR_TERRASSE],
  );
  const tableDefs = [
    [TABLES.d01, "D01", 2, "round", FLOOR_SALLE, SECTION_A, 60, 60],
    [TABLES.d02, "D02", 2, "square", FLOOR_SALLE, SECTION_A, 220, 60],
    [TABLES.d03, "D03", 4, "square", FLOOR_SALLE, SECTION_A, 380, 60],
    [TABLES.d04, "D04", 4, "square", FLOOR_SALLE, SECTION_B, 540, 60],
    [TABLES.d05, "D05", 6, "square", FLOOR_SALLE, SECTION_B, 700, 60],
    [TABLES.d06, "D06", 8, "square", FLOOR_SALLE, SECTION_B, 860, 60],
    [TABLES.b01, "B01", 4, "high-top", FLOOR_SALLE, SECTION_A, 60, 260],
    [TABLES.pat01, "PAT01", 4, "square", FLOOR_TERRASSE, SECTION_C, 60, 60],
  ];
  for (const [id, label, seats, shape, floorId, sectionId, x, y] of tableDefs) {
    await pool.query(
      `insert into "table"
         (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h,
          joinable, accessible, status)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 112, 80, false, false, 'available')`,
      [id, TENANT_A, VENUE_A1, floorId, sectionId, label, seats, shape, x, y],
    );
  }
  await pool.query(
    `insert into table_join (id, tenant_id, venue_id, table_a_id, table_b_id, direction)
     values ('tjn_res_d02_d03', $1, $2, $3, $4, 'horizontal')`,
    [TENANT_A, VENUE_A1, TABLES.d02, TABLES.d03],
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

const validGuest = {
  guestName: "Test Invité",
  phone: "(514) 555-0199",
  email: "test.invite@example.test",
};

beforeAll(async () => {
  await runMigrations(appDb);
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

beforeEach(async () => {
  await installFixtures(pool);
  await setupReservationFixture();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("reservation engine API (STEP-010, requires `pnpm dev:infra`)", () => {
  it("AT-RES-01/08/12 creates with normalized guest upsert, detects duplicates, seeds source phone, and seats atomically", async () => {
    const host = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const createUrl = `/v1/venues/${VENUE_A1}/reservations`;
    const created = await call("POST", createUrl, {
      token: host,
      payload: {
        ...validGuest,
        partySize: 2,
        date: "2027-03-26",
        time: "19:00",
        tableId: TABLES.d01,
      },
    });
    expect(created.statusCode, created.body).toBe(201);
    const body = created.json();
    expect(body.reservation).toMatchObject({
      status: "confirmed",
      source: "phone",
      partySize: 2,
      tableId: TABLES.d01,
      durationMin: 80,
      tableLabels: ["D01"],
      approvalRequired: false,
      depositRequired: false,
      serviceChargeBps: 0,
    });
    expect(body.reservation.startAt).toBe("2027-03-26T23:00:00.000Z");
    expect(body.guest).toMatchObject({
      name: "Test Invité",
      phone: "+15145550199",
      email: "test.invite@example.test",
      locale: "fr-CA",
    });
    expect(body.duplicateGuest).toBeNull();
    expect(body.notifications.length).toBeGreaterThanOrEqual(1);
    expect(body.notifications.every((entry) => entry.template === "reservation_confirmation")).toBe(
      true,
    );

    const auditRows = await rows(
      "select action, actor_id, after from audit_event where entity_id = $1 and action = 'reservation.created'",
      [body.reservation.id],
    );
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]).toMatchObject({ actor_id: USER_IDS.hostA });
    expect(auditRows[0].after).toMatchObject({ source: "phone", partySize: 2 });

    // Duplicate detection uses normalized email/phone even with a different phone format.
    const duplicate = await call("POST", createUrl, {
      token: host,
      payload: {
        guestName: "Test Invité",
        phone: "5145550199",
        email: "TEST.INVITE@example.test",
        partySize: 4,
        date: "2027-03-26",
        time: "20:30",
        tableId: TABLES.d04,
      },
    });
    expect(duplicate.statusCode, duplicate.body).toBe(201);
    const duplicateBody = duplicate.json();
    expect(duplicateBody.guest.id).toBe(body.guest.id);
    expect(duplicateBody.duplicateGuest).toMatchObject({
      guestId: body.guest.id,
      matchedBy: "email",
      mergeSuggested: true,
    });
    const guestRows = await rows("select id from guest where lower(email) = $1", [
      "test.invite@example.test",
    ]);
    expect(guestRows).toHaveLength(1);

    // Seating opens a session + order + check atomically, preserves source, and audits.
    const seated = await call("POST", `${createUrl}/${body.reservation.id}/seat`, {
      token: host,
      payload: { tableId: TABLES.d01 },
    });
    expect(seated.statusCode, seated.body).toBe(200);
    const seatedBody = seated.json();
    expect(seatedBody.reservation).toMatchObject({
      status: "seated",
      source: "phone",
      tableId: TABLES.d01,
    });
    expect(seatedBody.reservation.seatedAt).toBeTruthy();
    expect(seatedBody.seating).toMatchObject({
      tableId: TABLES.d01,
      reservationId: body.reservation.id,
      source: "phone",
    });
    const sessionRows = await rows("select id, status, covers from table_session where id = $1", [
      seatedBody.seating.sessionId,
    ]);
    expect(sessionRows[0]).toMatchObject({ status: "open", covers: 2 });
    const auditActions = (
      await rows(
        "select action from audit_event where (entity_id = $1 or entity_id = $2) order by created_at asc",
        [body.reservation.id, seatedBody.seating.sessionId],
      )
    ).map((row) => row.action);
    expect(auditActions).toContain("reservation.seated");
    expect(auditActions).toContain("table.session.opened");

    // Seating the same reservation again is rejected (status is seated).
    const again = await call("POST", `${createUrl}/${body.reservation.id}/seat`, {
      token: host,
      payload: { tableId: TABLES.d01 },
    });
    expect(again.statusCode).toBe(409);
  });

  it("AT-RES-02/03/04/23/25 honors party size, turn time, pacing, sections, closed patio, omitted slots, and answers 50 concurrent queries under 500 ms", async () => {
    const host = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const availabilityUrl = `/v1/venues/${VENUE_A1}/availability?date=2027-03-26&partySize=2&service=dinner`;
    const partyTwo = await call("GET", availabilityUrl, { token: host });
    expect(partyTwo.statusCode, partyTwo.body).toBe(200);
    const partyTwoBody = partyTwo.json();
    expect(partyTwoBody).toMatchObject({ closed: false, turnMin: 80 });
    const slot = partyTwoBody.slots.find((entry) => entry.time === "19:00");
    expect(slot).toBeTruthy();
    const labels = slot.options.flatMap((option) => option.labels).sort();
    expect(labels).toEqual(["B01", "D01", "D02"]);
    expect(labels).not.toContain("D03");
    expect(labels).not.toContain("PAT01");

    // Summer patio is offered for party of four; winter patio is not.
    const summer = await call(
      "GET",
      `/v1/venues/${VENUE_A1}/availability?date=2027-07-15&partySize=4&service=dinner`,
      { token: host },
    );
    expect(summer.statusCode, summer.body).toBe(200);
    const summerSlot = summer.json().slots.find((entry) => entry.time === "19:00");
    expect(summerSlot.options.flatMap((option) => option.labels)).toContain("PAT01");
    const partyFour = await call(
      "GET",
      `/v1/venues/${VENUE_A1}/availability?date=2027-03-26&partySize=4&service=dinner`,
      { token: host },
    );
    expect(
      partyFour
        .json()
        .slots.find((entry) => entry.time === "19:00")
        .options.flatMap((option) => option.labels),
    ).not.toContain("PAT01");

    // Pacing rule caps 19:00 at 4 covers: an existing 2-top blocks a party of 4 at 19:00.
    await pool.query(
      `insert into reservation_pacing_rule
         (id, tenant_id, venue_id, day_of_week, service, start_minute, end_minute, slot_minutes, max_covers)
       values ('rpr_res_peak', $1, $2, null, 'dinner', 1140, 1200, 15, 4)`,
      [TENANT_A, VENUE_A1],
    );
    const existing = await call("POST", `/v1/venues/${VENUE_A1}/reservations`, {
      token: host,
      payload: {
        ...validGuest,
        partySize: 2,
        date: "2027-03-26",
        time: "19:00",
        tableId: TABLES.d01,
      },
    });
    expect(existing.statusCode, existing.body).toBe(201);
    const paced = await call(
      "GET",
      `/v1/venues/${VENUE_A1}/availability?date=2027-03-26&partySize=4&service=dinner`,
      { token: host },
    );
    expect(paced.statusCode, paced.body).toBe(200);
    expect(paced.json().slots.some((entry) => entry.time === "19:00")).toBe(false);
    expect(paced.json().unavailableTimes).toContain("19:00");

    // Section load: busy section A puts section B options first at 19:15.
    const sectionSlot = paced.json().slots.find((entry) => entry.time === "19:15");
    expect(sectionSlot).toBeTruthy();
    const firstCode = sectionSlot.options[0].sectionCodes[0];
    expect(["B", "C"]).toContain(firstCode);

    // No available table => slots omitted, unavailableTimes populated, waitlist offered.
    await pool.query("update \"table\" set status = 'blocked' where venue_id = $1", [VENUE_A1]);
    const blocked = await call(
      "GET",
      "/v1/public/venues/test-venue-a1/availability?date=2027-03-26&partySize=4&service=dinner",
    );
    expect(blocked.statusCode, blocked.body).toBe(200);
    const blockedBody = blocked.json();
    expect(blockedBody.slots).toEqual([]);
    expect(blockedBody.unavailableTimes).toContain("19:00");
    expect(blockedBody.waitlistAvailable).toBe(true);

    // 50 concurrent public availability queries with p95 < 500 ms.
    const perfUrl =
      "/v1/public/venues/test-venue-a1/availability?date=2027-03-26&partySize=2&service=dinner";
    const durations = [];
    const responses = await Promise.all(
      Array.from({ length: 50 }, async () => {
        const started = performance.now();
        const response = await call("GET", perfUrl);
        durations.push(performance.now() - started);
        return response;
      }),
    );
    expect(responses.every((response) => response.statusCode === 200)).toBe(true);
    durations.sort((a, b) => a - b);
    const p95 = durations[Math.floor(durations.length * 0.95) - 1];
    expect(p95).toBeLessThan(500);
  });

  it("AT-RES-05 prevents double booking under concurrent requests for the last table", async () => {
    const host = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    await pool.query(`update "table" set status = 'blocked' where venue_id = $1 and id <> $2`, [
      VENUE_A1,
      TABLES.d01,
    ]);
    const payload = {
      guestName: "Concurrent Guest",
      phone: "514-555-0222",
      email: "concurrent@example.test",
      partySize: 2,
      date: "2027-03-26",
      time: "19:00",
    };
    const [first, second] = await Promise.all([
      call("POST", `/v1/venues/${VENUE_A1}/reservations`, { token: host, payload }),
      call("POST", `/v1/venues/${VENUE_A1}/reservations`, {
        token: host,
        payload: { ...payload, guestName: "Other Guest", email: "other@example.test" },
      }),
    ]);
    const statuses = [first.statusCode, second.statusCode].sort();
    expect(statuses).toEqual([201, 409]);
    const conflict = first.statusCode === 409 ? first : second;
    expect(conflict.json()).toMatchObject({ code: "conflict" });
    expect(conflict.json().errors[0].code).toBe("slot_unavailable");
    const count = await rows(
      "select count(*)::int as count from reservation where venue_id = $1 and status in ('pending','confirmed')",
      [VENUE_A1],
    );
    expect(count[0].count).toBe(1);
  });

  it("AT-RES-06/07/15/16/17/21 books publicly in FR/EN, sends localized confirmations, validates DST/policy/bot, and supports manage links", async () => {
    const profile = await call("GET", "/v1/public/venues/test-venue-a1");
    expect(profile.statusCode, profile.body).toBe(200);
    expect(profile.json().venue).toMatchObject({
      name: "Test Venue A1",
      slug: "test-venue-a1",
      address: "100 Rue Test, Montréal (Québec) H2X 1A1",
      timezone: "America/Toronto",
    });

    // FR public booking default locale.
    const frPayload = {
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
    };
    const fr = await call("POST", "/v1/public/venues/test-venue-a1/reservations", {
      payload: frPayload,
    });
    expect(fr.statusCode, fr.body).toBe(201);
    expect(fr.json().reservation).toMatchObject({
      status: "confirmed",
      source: "web",
      publicCode: expect.stringMatching(/^VIF-/),
    });
    const frGuestId = fr.json().guest.id;
    const frNotifications = await rows(
      "select channel, template, status, payload from notification where guest_id = $1 order by channel",
      [frGuestId],
    );
    expect(frNotifications.map((row) => row.channel).sort()).toEqual(["email", "sms"]);
    for (const row of frNotifications) {
      expect(row.template).toBe("reservation_confirmation");
      expect(row.status).toBe("delivered");
      expect(row.payload.locale).toBe("fr-CA");
      expect(row.payload.subject).toContain("confirmée");
    }

    // EN locale mid-flow equivalent (server uses submitted locale for guest + confirmation).
    const enPayload = {
      ...frPayload,
      time: "20:00",
      firstName: "Emma",
      lastName: "Stone",
      phone: "(514) 555-0302",
      email: "emma.stone@example.test",
      locale: "en-CA",
      reminderConsent: false,
    };
    const en = await call("POST", "/v1/public/venues/test-venue-a1/reservations", {
      payload: enPayload,
    });
    expect(en.statusCode, en.body).toBe(201);
    const enBody = en.json();
    expect(enBody.guest).toMatchObject({ locale: "en-CA" });
    const enNotifications = await rows(
      "select channel, template, status, payload from notification where guest_id = $1 order by channel",
      [enBody.guest.id],
    );
    expect(enNotifications.length).toBeGreaterThanOrEqual(2);
    for (const row of enNotifications) {
      expect(row.template).toBe("reservation_confirmation");
      expect(row.status).toBe("delivered");
      expect(row.payload.locale).toBe("en-CA");
      expect(row.payload.subject).toContain("confirmed");
    }
    // Manage token is stored hashed, never in plaintext.
    const managedRow = await rows("select manage_token_hash from reservation where id = $1", [
      enBody.reservation.id,
    ]);
    expect(managedRow[0].manage_token_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(enBody.manageUrl).toMatch(/^\/book\/test-venue-a1\/manage\/VIF-[A-Z0-9]+\?token=/);
    const manageUrl = new URL(enBody.manageUrl, "http://localhost");
    const code = manageUrl.pathname.split("/").pop();
    const token = manageUrl.searchParams.get("token");
    expect(token).toBeTruthy();
    expect(managedRow[0].manage_token_hash).not.toBe(token);

    // Public manage read + cancel.
    const fetched = await call(
      "GET",
      `/v1/public/venues/test-venue-a1/reservations/${code}?token=${token}`,
    );
    expect(fetched.statusCode, fetched.body).toBe(200);
    expect(fetched.json().reservation.id).toBe(enBody.reservation.id);
    expect(
      (
        await call(
          "GET",
          `/v1/public/venues/test-venue-a1/reservations/${code}?token=wrong-token-value-123456`,
        )
      ).statusCode,
    ).toBe(404);
    const cancelled = await call(
      "POST",
      `/v1/public/venues/test-venue-a1/reservations/${code}/cancel`,
      { payload: { token } },
    );
    expect(cancelled.statusCode, cancelled.body).toBe(200);
    expect(cancelled.json().reservation.status).toBe("cancelled");

    // Policy acknowledgement is required before confirmation.
    const noPolicy = await call("POST", "/v1/public/venues/test-venue-a1/reservations", {
      payload: { ...frPayload, policyAccepted: false, email: "nopolicy@example.test" },
    });
    expect(noPolicy.statusCode).toBe(422);
    expect(noPolicy.json().errors[0].field).toBe("policyAccepted");

    // Bot honeypot is rejected.
    const bot = await call("POST", "/v1/public/venues/test-venue-a1/reservations", {
      payload: { ...frPayload, email: "bot@example.test", website: "https://spam.example" },
    });
    expect(bot.statusCode).toBe(422);
    expect(bot.json().errors[0].code).toBe("bot_detected");

    // DST spring-forward nonexistent local time is rejected; valid times render correctly.
    const dstCreate = await call("POST", "/v1/public/venues/test-venue-a1/reservations", {
      payload: {
        ...frPayload,
        date: "2027-03-14",
        time: "02:30",
        email: "dst@example.test",
      },
    });
    expect(dstCreate.statusCode).toBe(422);
    expect(dstCreate.json().errors[0].code).toBe("dst_nonexistent_time");
    const host = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const hostDst = await call("POST", `/v1/venues/${VENUE_A1}/reservations`, {
      token: host,
      payload: {
        ...validGuest,
        partySize: 2,
        date: "2027-03-14",
        time: "02:30",
        tableId: TABLES.d01,
      },
    });
    expect(hostDst.statusCode).toBe(422);
    const dstAvailability = await call(
      "GET",
      "/v1/public/venues/test-venue-a1/availability?date=2027-03-14&partySize=2&service=dinner",
    );
    expect(dstAvailability.statusCode, dstAvailability.body).toBe(200);
    const dstSlot = dstAvailability.json().slots.find((entry) => entry.time === "19:00");
    expect(dstSlot.startAt).toBe("2027-03-14T23:00:00.000Z");
  });

  it("AT-RES-15/16 sends 24-hour reminders in guest locale, stores delivery status, ignores withdrawn marketing consent, and never sends marketing", async () => {
    const host = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const manager = await loginToken(EMAILS.managerA, PASSWORDS.managerA);
    const createUrl = `/v1/venues/${VENUE_A1}/reservations`;
    const dueStart = new Date(Date.now() + 23 * 3_600_000).toISOString();
    const notDueStart = new Date(Date.now() + 26 * 3_600_000).toISOString();
    const due = await call("POST", createUrl, {
      token: host,
      payload: {
        guestName: "Rappel Client",
        phone: "(514) 555-0401",
        email: "rappel@example.test",
        locale: "en-CA",
        partySize: 2,
        startAt: dueStart,
        tableId: TABLES.d01,
      },
    });
    expect(due.statusCode, due.body).toBe(201);
    const notDue = await call("POST", createUrl, {
      token: host,
      payload: {
        guestName: "Pas Encore",
        phone: "(514) 555-0402",
        email: "pas.encore@example.test",
        locale: "fr-CA",
        partySize: 2,
        startAt: notDueStart,
        tableId: TABLES.d02,
      },
    });
    expect(notDue.statusCode, notDue.body).toBe(201);
    const dueGuestId = due.json().guest.id;
    // Withdraw marketing consent (different purpose); transactional reminder still sends.
    await pool.query(
      `insert into guest_consent (id, tenant_id, guest_id, channel, purpose, granted, source)
       values
         ('gcs_res_marketing_email', $1, $2, 'email', 'marketing', false, 'test'),
         ('gcs_res_marketing_sms', $1, $2, 'sms', 'marketing', false, 'test')`,
      [TENANT_A, dueGuestId],
    );
    // Hosts cannot trigger the scheduler; managers can.
    const forbidden = await call("POST", `${createUrl}/reminders/run`, { token: host });
    expect(forbidden.statusCode).toBe(403);
    const run = await call("POST", `${createUrl}/reminders/run`, { token: manager });
    expect(run.statusCode, run.body).toBe(200);
    expect(run.json()).toMatchObject({ reminders: 1 });
    expect(run.json().reservations).toEqual([due.json().reservation.id]);

    const reminders = await rows(
      "select notification.channel, notification.template, notification.status, notification.payload from notification where guest_id = $1 and template = 'reservation_reminder' order by channel",
      [dueGuestId],
    );
    expect(reminders.map((row) => row.channel).sort()).toEqual(["email", "sms"]);
    for (const reminder of reminders) {
      expect(reminder.status).toBe("delivered");
      expect(reminder.payload.locale).toBe("en-CA");
      expect(reminder.payload.subject).toContain("Reminder");
      expect(reminder.payload.consentBasis).toBe("legitimate_purpose");
    }
    const notDueReminders = await rows(
      "select id from notification where guest_id = $1 and template = 'reservation_reminder'",
      [notDue.json().guest.id],
    );
    expect(notDueReminders).toEqual([]);
    const marketing = await rows(
      "select id from notification where template ilike '%marketing%' or payload::text ilike '%infolettre%'",
    );
    expect(marketing).toEqual([]);
    const reminderSent = await rows(
      "select reminder_sent_at, confirmation_sent_at from reservation where id = $1",
      [due.json().reservation.id],
    );
    expect(reminderSent[0].reminder_sent_at).toBeTruthy();
    expect(reminderSent[0].confirmation_sent_at).toBeTruthy();

    const reRun = await call("POST", `${createUrl}/reminders/run`, { token: manager });
    expect(reRun.statusCode, reRun.body).toBe(200);
    expect(reRun.json().reminders).toBe(0);
  });

  it("AT-RES-09/10/11/13/14 notifies host devices on move, enforces approval/override/no-show rules, undo window, and metrics", async () => {
    const host = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const manager = await loginToken(EMAILS.managerA, PASSWORDS.managerA);
    const bookUrl = `/v1/venues/${VENUE_A1}/reservations`;
    const events = app.get(HostBoardEventsService);
    const received = [];
    const unsubscribe = events.subscribe(VENUE_A1, (event) => received.push(event));

    // Party of 8: host creates pending; manager approves.
    const large = await call("POST", bookUrl, {
      token: host,
      payload: {
        guestName: "Famille Bouchard",
        phone: "514-555-0501",
        email: "bouchard@example.test",
        partySize: 8,
        date: "2027-03-26",
        time: "18:00",
        tableId: TABLES.d06,
      },
    });
    expect(large.statusCode, large.body).toBe(201);
    const largeBody = large.json();
    expect(largeBody.reservation).toMatchObject({
      status: "pending",
      approvalRequired: true,
      depositRequired: true,
      serviceChargeBps: 1800,
      approvedBy: null,
    });
    const hostApprove = await call("PATCH", `${bookUrl}/${largeBody.reservation.id}`, {
      token: host,
      payload: { status: "confirmed" },
    });
    expect(hostApprove.statusCode).toBe(403);
    expect(hostApprove.json().errors[0].code).toBe("approval_required");
    const managerApprove = await call("PATCH", `${bookUrl}/${largeBody.reservation.id}`, {
      token: manager,
      payload: { status: "confirmed", approvalReason: "Grande table confirmée" },
    });
    expect(managerApprove.statusCode, managerApprove.body).toBe(200);
    expect(managerApprove.json().reservation).toMatchObject({
      status: "confirmed",
      approvedBy: USER_IDS.managerA,
      approvalReason: "Grande table confirmée",
      serviceChargeBps: 1800,
      depositRequired: true,
    });
    expect(managerApprove.json().notifications[0]).toMatchObject({
      template: "reservation_confirmation",
    });

    // Overbooking blocked by default; manager override needs a reason and host sees warning.
    const base = await call("POST", bookUrl, {
      token: host,
      payload: {
        guestName: "Base Guest",
        phone: "514-555-0502",
        email: "base@example.test",
        partySize: 4,
        date: "2027-04-03",
        time: "19:00",
        tableId: TABLES.d03,
      },
    });
    expect(base.statusCode, base.body).toBe(201);
    const conflictPayload = {
      guestName: "Overbook Guest",
      phone: "514-555-0503",
      email: "overbook@example.test",
      partySize: 4,
      date: "2027-04-03",
      time: "19:00",
      tableId: TABLES.d03,
    };
    const plainConflict = await call("POST", bookUrl, { token: host, payload: conflictPayload });
    expect(plainConflict.statusCode).toBe(409);
    expect(plainConflict.json().errors[0].code).toBe("table_conflict");
    const hostOverride = await call("POST", bookUrl, {
      token: host,
      payload: { ...conflictPayload, override: true, overrideReason: "Demande spéciale" },
    });
    expect(hostOverride.statusCode).toBe(403);
    expect(hostOverride.json().errors[0].code).toBe("override_forbidden");
    const noReason = await call("POST", bookUrl, {
      token: manager,
      payload: { ...conflictPayload, override: true },
    });
    expect(noReason.statusCode).toBe(422);
    const managerOverride = await call("POST", bookUrl, {
      token: manager,
      payload: {
        ...conflictPayload,
        override: true,
        overrideReason: "Client VIP du chef",
      },
    });
    expect(managerOverride.statusCode, managerOverride.body).toBe(201);
    const overrideBody = managerOverride.json();
    expect(overrideBody.reservation).toMatchObject({
      overbooked: true,
      overrideReason: "Client VIP du chef",
      status: "confirmed",
    });
    const board = await call("GET", `/v1/venues/${VENUE_A1}/host-board?date=2027-04-03`, {
      token: host,
    });
    expect(board.statusCode, board.body).toBe(200);
    const boardRes = board
      .json()
      .reservations.find((entry) => entry.id === overrideBody.reservation.id);
    expect(boardRes).toMatchObject({ overbooked: true, overrideReason: "Client VIP du chef" });
    const overrideAudit = await rows(
      "select after from audit_event where entity_id = $1 and action = 'reservation.created'",
      [overrideBody.reservation.id],
    );
    expect(overrideAudit[0].after).toMatchObject({
      override: true,
      overrideReason: "Client VIP du chef",
    });

    // Move reservation 19:00 -> 19:30 with event notification; conflict and manager override.
    const moveBase = await call("POST", bookUrl, {
      token: host,
      payload: {
        guestName: "Move Guest",
        phone: "514-555-0504",
        email: "move@example.test",
        partySize: 4,
        date: "2027-04-04",
        time: "19:00",
        tableId: TABLES.d04,
      },
    });
    expect(moveBase.statusCode, moveBase.body).toBe(201);
    const moveId = moveBase.json().reservation.id;
    const moved = await call("PATCH", `${bookUrl}/${moveId}`, {
      token: host,
      payload: { date: "2027-04-04", time: "19:30" },
    });
    expect(moved.statusCode, moved.body).toBe(200);
    expect(moved.json().reservation.startAt).toBe(
      new Date("2027-04-04T23:30:00.000Z").toISOString(),
    );
    expect(received.some((event) => event.action === "reservation.moved")).toBe(true);
    const moveAudit = await rows(
      "select before, after from audit_event where entity_id = $1 and action = 'reservation.moved' order by created_at desc limit 1",
      [moveId],
    );
    expect(moveAudit[0].before.startAt).toBe("2027-04-04T23:00:00.000Z");
    expect(moveAudit[0].after.startAt).toBe("2027-04-04T23:30:00.000Z");
    // Another table occupies D05 at 20:00 -> moving onto D05 at 20:00 conflicts.
    const blocker = await call("POST", bookUrl, {
      token: host,
      payload: {
        guestName: "Blocker Guest",
        phone: "514-555-0505",
        email: "blocker@example.test",
        partySize: 4,
        date: "2027-04-04",
        time: "20:00",
        tableId: TABLES.d05,
      },
    });
    expect(blocker.statusCode, blocker.body).toBe(201);
    const moveConflict = await call("PATCH", `${bookUrl}/${moveId}`, {
      token: host,
      payload: { date: "2027-04-04", time: "20:00", tableId: TABLES.d05 },
    });
    expect(moveConflict.statusCode).toBe(409);
    expect(moveConflict.json().errors[0].code).toBe("table_conflict");
    // Moving the same reservation to 20:00 on its own free table D04 works.
    const movedTable = await call("PATCH", `${bookUrl}/${moveId}`, {
      token: host,
      payload: { date: "2027-04-04", time: "20:00" },
    });
    expect(movedTable.statusCode, movedTable.body).toBe(200);
    expect(movedTable.json().reservation.startAt).toBe("2027-04-05T00:00:00.000Z");
    expect(movedTable.json().reservation.tableId).toBe(TABLES.d04);

    // Cancel reservation.
    const cancelBase = await call("POST", bookUrl, {
      token: host,
      payload: {
        guestName: "Cancel Guest",
        phone: "514-555-0506",
        email: "cancel@example.test",
        partySize: 4,
        date: "2027-04-04",
        time: "21:00",
        tableId: TABLES.d03,
      },
    });
    expect(cancelBase.statusCode, cancelBase.body).toBe(201);
    const cancelled = await call("PATCH", `${bookUrl}/${cancelBase.json().reservation.id}`, {
      token: host,
      payload: { status: "cancelled", cancelReason: "Plan changé" },
    });
    expect(cancelled.statusCode, cancelled.body).toBe(200);
    expect(cancelled.json().reservation).toMatchObject({
      status: "cancelled",
      cancelReason: "Plan changé",
    });
    expect(cancelled.json().notifications[0]).toMatchObject({ template: "reservation_cancelled" });

    // No-show grace, confirmation, manager override, undo within 5 minutes, metrics update.
    const noShowStart = new Date(Date.now() - 20 * 60_000).toISOString();
    const noShowRes = await call("POST", bookUrl, {
      token: host,
      payload: {
        guestName: "No Show Guest",
        phone: "(514) 555-0507",
        email: "noshow@example.test",
        partySize: 2,
        startAt: noShowStart,
        tableId: TABLES.d01,
      },
    });
    expect(noShowRes.statusCode, noShowRes.body).toBe(201);
    const noShowId = noShowRes.json().reservation.id;
    const noShowGuestId = noShowRes.json().guest.id;
    const unconfirmed = await call("POST", `${bookUrl}/${noShowId}/no-show`, {
      token: host,
      payload: { confirm: false },
    });
    expect(unconfirmed.statusCode).toBe(422);
    const marked = await call("POST", `${bookUrl}/${noShowId}/no-show`, {
      token: host,
      payload: { confirm: true },
    });
    expect(marked.statusCode, marked.body).toBe(200);
    expect(marked.json().reservation.status).toBe("no_show");
    expect(marked.json().reservation.noShowAt).toBeTruthy();
    const guestAfter = await rows("select no_show_count from guest where id = $1", [noShowGuestId]);
    expect(guestAfter[0].no_show_count).toBe(1);
    const today = torontoDateIso();
    const metricsAfter = await call("GET", `${bookUrl}/metrics?date=${today}`, { token: host });
    expect(metricsAfter.statusCode, metricsAfter.body).toBe(200);
    expect(metricsAfter.json().noShowCount).toBeGreaterThanOrEqual(1);
    expect(metricsAfter.json().noShowCoversLost).toBeGreaterThanOrEqual(2);
    // Undo within 5 minutes restores confirmed and decrements metrics.
    const undone = await call("PATCH", `${bookUrl}/${noShowId}`, {
      token: host,
      payload: { status: "confirmed" },
    });
    expect(undone.statusCode, undone.body).toBe(200);
    expect(undone.json().reservation).toMatchObject({ status: "confirmed", noShowAt: null });
    const guestRestored = await rows("select no_show_count from guest where id = $1", [
      noShowGuestId,
    ]);
    expect(guestRestored[0].no_show_count).toBe(0);
    const metricsUndone = await call("GET", `${bookUrl}/metrics?date=${today}`, { token: host });
    expect(metricsUndone.json().noShowCount).toBe(0);

    // Within grace blocked for host; manager override succeeds with reason.
    const recent = await call("POST", bookUrl, {
      token: host,
      payload: {
        guestName: "Recent Guest",
        phone: "514-555-0508",
        email: "recent@example.test",
        partySize: 2,
        startAt: new Date(Date.now() - 2 * 60_000).toISOString(),
        tableId: TABLES.d02,
      },
    });
    expect(recent.statusCode, recent.body).toBe(201);
    const recentId = recent.json().reservation.id;
    const graceBlocked = await call("POST", `${bookUrl}/${recentId}/no-show`, {
      token: host,
      payload: { confirm: true },
    });
    expect(graceBlocked.statusCode).toBe(409);
    expect(graceBlocked.json().errors[0].code).toBe("grace_period");
    const hostOverrideNoShow = await call("POST", `${bookUrl}/${recentId}/no-show`, {
      token: host,
      payload: { confirm: true, override: true, reason: "Client parti" },
    });
    expect(hostOverrideNoShow.statusCode).toBe(403);
    const managerOverrideNoShow = await call("POST", `${bookUrl}/${recentId}/no-show`, {
      token: manager,
      payload: { confirm: true, override: true, reason: "Client parti avant l'heure" },
    });
    expect(managerOverrideNoShow.statusCode, managerOverrideNoShow.body).toBe(200);
    expect(managerOverrideNoShow.json().reservation.status).toBe("no_show");
    const overrideNoShowAudit = await rows(
      "select after from audit_event where entity_id = $1 and action = 'reservation.no_show'",
      [recentId],
    );
    expect(overrideNoShowAudit[0].after).toMatchObject({
      override: true,
      reason: "Client parti avant l'heure",
    });
    // Expired undo window returns 409.
    await pool.query(
      "update reservation set no_show_at = now() - interval '6 minutes' where id = $1",
      [recentId],
    );
    const expiredUndo = await call("PATCH", `${bookUrl}/${recentId}`, {
      token: host,
      payload: { status: "confirmed" },
    });
    expect(expiredUndo.statusCode).toBe(409);
    expect(expiredUndo.json().errors[0].code).toBe("undo_window_expired");
    unsubscribe();
  });

  it("AT-RES-18/19/20/22 manages waitlist quotes/overdue/seat/SMS with smart suggestions and honest empty state", async () => {
    const host = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const manager = await loginToken(EMAILS.managerA, PASSWORDS.managerA);
    const waitlistUrl = `/v1/venues/${VENUE_A1}/waitlist`;

    const created = await call("POST", waitlistUrl, {
      token: host,
      payload: {
        guestName: "Alex Roy",
        phone: "(514) 555-0601",
        email: "alex.roy@example.test",
        locale: "fr-CA",
        partySize: 3,
      },
    });
    expect(created.statusCode, created.body).toBe(201);
    const entry = created.json().entry;
    expect(entry.quotedMin).toBeGreaterThan(0);
    expect(entry.quotedMax).toBeGreaterThan(entry.quotedMin);
    expect(entry).toMatchObject({ status: "waiting", partySize: 3, overdue: false });

    const list = await call("GET", waitlistUrl, { token: host });
    expect(list.statusCode, list.body).toBe(200);
    expect(list.json().entries.map((item) => item.id)).toContain(entry.id);
    expect(list.json().suggestions.length).toBeGreaterThanOrEqual(1);
    const suggestion = list.json().suggestions.find((item) => item.entryId === entry.id);
    expect(suggestion).toMatchObject({ entryId: entry.id, partySize: 3 });
    expect(suggestion.tableSeats).toBeGreaterThanOrEqual(3);

    // Honest empty suggestion when no tables exist at the venue.
    const noTables = await call("POST", `/v1/venues/${VENUE_A2}/waitlist`, {
      token: manager,
      payload: { guestName: "Sans Table", partySize: 2 },
    });
    expect(noTables.statusCode, noTables.body).toBe(201);
    const noTablesList = await call("GET", `/v1/venues/${VENUE_A2}/waitlist`, {
      token: manager,
    });
    expect(noTablesList.statusCode, noTablesList.body).toBe(200);
    expect(noTablesList.json().suggestions).toEqual([]);
    expect(noTablesList.json().entries).toHaveLength(1);

    // Overdue waitlist entry stays amber-tagged and is not auto-removed.
    const overdueEntry = await call("POST", waitlistUrl, {
      token: host,
      payload: {
        guestName: "Overdue Guest",
        phone: "(514) 555-0602",
        partySize: 2,
        quotedMin: 10,
        quotedMax: 15,
      },
    });
    expect(overdueEntry.statusCode, overdueEntry.body).toBe(201);
    await pool.query(
      "update waitlist_entry set created_at = now() - interval '50 minutes' where id = $1",
      [overdueEntry.json().entry.id],
    );
    const overdueList = await call("GET", waitlistUrl, { token: host });
    const overdue = overdueList
      .json()
      .entries.find((item) => item.id === overdueEntry.json().entry.id);
    expect(overdue).toMatchObject({ overdue: true, status: "waiting" });
    expect(overdue.elapsedMin).toBeGreaterThanOrEqual(49);

    // Seat atomically; records actual wait; updates conversion metrics.
    await pool.query(
      "update waitlist_entry set created_at = now() - interval '12 minutes' where id = $1",
      [entry.id],
    );
    const seated = await call("POST", `${waitlistUrl}/${entry.id}/seat`, {
      token: host,
      payload: { tableId: TABLES.d03 },
    });
    expect(seated.statusCode, seated.body).toBe(200);
    expect(seated.json().entry).toMatchObject({ status: "seated" });
    expect(seated.json().entry.actualWaitMin).toBeGreaterThanOrEqual(11);
    expect(seated.json().seating).toMatchObject({
      waitlistEntryId: entry.id,
      tableId: TABLES.d03,
    });
    expect(seated.json().seating.actualWaitMin).toBeGreaterThanOrEqual(11);
    const sessionRows = await rows("select id, status from table_session where id = $1", [
      seated.json().seating.sessionId,
    ]);
    expect(sessionRows[0]).toMatchObject({ status: "open" });
    const seatAudit = await rows(
      "select action from audit_event where entity_id = $1 order by created_at asc",
      [entry.id],
    );
    expect(seatAudit.map((row) => row.action)).toContain("waitlist.seated");
    const metrics = await call(
      "GET",
      `/v1/venues/${VENUE_A1}/reservations/metrics?date=${torontoDateIso()}`,
      {
        token: host,
      },
    );
    expect(metrics.statusCode, metrics.body).toBe(200);
    expect(metrics.json().waitlistSeated).toBeGreaterThanOrEqual(1);
    expect(metrics.json().waitlistConversionRate).toBeGreaterThan(0);

    // SMS call uses guest locale/consent and stores status.
    const callParty = await call("POST", waitlistUrl, {
      token: host,
      payload: {
        guestName: "Call Party",
        phone: "(514) 555-0603",
        email: "call@example.test",
        locale: "en-CA",
        partySize: 2,
      },
    });
    expect(callParty.statusCode, callParty.body).toBe(201);
    const callId = callParty.json().entry.id;
    const sms = await call("POST", `${waitlistUrl}/${callId}/call`, { token: host });
    expect(sms.statusCode, sms.body).toBe(200);
    expect(sms.json().notification).toMatchObject({
      channel: "sms",
      template: "waitlist_ready",
      status: "delivered",
      locale: "en-CA",
    });
    expect(sms.json().entry.calledAt).toBeTruthy();
    const smsRow = await rows("select status, payload from notification where id = $1", [
      sms.json().notification.id,
    ]);
    expect(smsRow[0].status).toBe("delivered");
    expect(smsRow[0].payload).toMatchObject({
      locale: "en-CA",
      consentBasis: "legitimate_purpose",
    });
    expect(smsRow[0].payload.subject).toContain("table is ready");

    // Explicit transactional SMS consent withdrawal blocks the waitlist SMS call.
    const deniedParty = await call("POST", waitlistUrl, {
      token: host,
      payload: {
        guestName: "Denied SMS",
        phone: "(514) 555-0604",
        email: "denied@example.test",
        locale: "fr-CA",
        partySize: 2,
      },
    });
    expect(deniedParty.statusCode, deniedParty.body).toBe(201);
    await pool.query(
      `insert into guest_consent (id, tenant_id, guest_id, channel, purpose, granted, source)
       values ('gcs_res_denied_sms', $1, $2, 'sms', 'transactional', false, 'test')`,
      [TENANT_A, deniedParty.json().entry.guestId],
    );
    const deniedCall = await call("POST", `${waitlistUrl}/${deniedParty.json().entry.id}/call`, {
      token: host,
    });
    expect(deniedCall.statusCode).toBe(409);
    expect(deniedCall.json().errors[0].code).toBe("consent_required");
  });
});
