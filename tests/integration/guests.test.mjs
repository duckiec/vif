import { performance } from "node:perf_hooks";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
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
  TENANT_B,
  USER_IDS,
  VENUE_A1,
  VENUE_B1,
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
let app;

const FLOOR_ID = "flr_gcrm_salle";
const SECTION_ID = "sec_gcrm_a";
const TABLE_ID = "tbl_gcrm_d01";
const CAMILLE_PHONE = "(514) 555-0101";
const CAMILLE_EMAIL = "camille.tremblay@example.test";

async function setupGuestFixture() {
  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ($1, $2, $3, 'Salle', 1200, 800, 1, 'published', now())`,
    [FLOOR_ID, TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ($1, $2, $3, $4, 'A', 'Façade', 'amber', 1)`,
    [SECTION_ID, TENANT_A, VENUE_A1, FLOOR_ID],
  );
  await pool.query(
    `insert into "table"
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h,
        joinable, accessible, status)
     values ($1, $2, $3, $4, $5, 'D01', 4, 'square', 60, 60, 112, 80, false, false, 'available')`,
    [TABLE_ID, TENANT_A, VENUE_A1, FLOOR_ID, SECTION_ID],
  );
}

async function attachClosedCheck(guestId, suffix = "a") {
  const sessionId = `tss_gcrm_${suffix}`;
  const orderId = `ord_gcrm_${suffix}`;
  const checkId = `chk_gcrm_${suffix}`;
  await pool.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, guest_id, covers, status, opened_at, closed_at)
     values ($1, $2, $3, $4, $5, 4, 'closed', '2027-02-15T23:05:00Z', '2027-02-16T00:45:00Z')`,
    [sessionId, TENANT_A, VENUE_A1, TABLE_ID, guestId],
  );
  await pool.query(
    `insert into "order"
       (id, tenant_id, venue_id, table_session_id, status, channel, opened_at, closed_at)
     values ($1, $2, $3, $4, 'closed', 'dine_in', '2027-02-15T23:05:00Z', '2027-02-16T00:45:00Z')`,
    [orderId, TENANT_A, VENUE_A1, sessionId],
  );
  await pool.query(
    `insert into "check"
       (id, tenant_id, venue_id, order_id, status, subtotal_cents, gst_cents, qst_cents,
        tax_cents, total_cents, closed_at)
     values ($1, $2, $3, $4, 'closed', 5000, 250, 499, 749, 5749, '2027-02-16T00:45:00Z')`,
    [checkId, TENANT_A, VENUE_A1, orderId],
  );
  return { sessionId, orderId, checkId };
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

const guestsUrl = `/v1/venues/${VENUE_A1}/guests`;

async function createGuest(token, payload) {
  return call("POST", guestsUrl, { token, payload });
}

beforeAll(async () => {
  await runMigrations(appDb);
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

beforeEach(async () => {
  await installFixtures(pool);
  await setupGuestFixture();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("guest CRM API (STEP-011, requires `pnpm dev:infra`)", () => {
  it("AT-GUEST-01 searches 10k guests by name/phone/email under 300 ms with ranking and accent/case folding", async () => {
    await pool.query(
      `insert into guest (id, tenant_id, name, phone, email, visits, vip)
       select
         'gst_perf_' || lpad(i::text, 5, '0'),
         $1,
         case i
           when 1 then 'Camille Tremblay'
           when 2 then 'Camille Tremblay-Bouchard'
           when 3 then 'Jean Camille Tremblay'
           when 4 then 'Élise Bouchard'
           else 'Client ' || i || ' Test'
         end,
         '+1514555' || lpad(i::text, 4, '0'),
         case i
           when 1 then 'camille.tremblay@example.test'
           when 4 then 'elise.bouchard@example.test'
           else 'bulk' || i || '@example.test'
         end,
         1 + (i % 5),
         (i % 20 = 0)
       from generate_series(0, 9999) as s(i)`,
      [TENANT_A],
    );
    const host = await loginToken(EMAILS.hostA, PASSWORDS.hostA);

    // Warm the route and query plan before measuring the acceptance path.
    const warm = await call("GET", `${guestsUrl}?q=zzzznomatch`, { token: host });
    expect(warm.statusCode, warm.body).toBe(200);

    const nameStarted = performance.now();
    const nameResponse = await call(
      "GET",
      `${guestsUrl}?q=${encodeURIComponent("CAMILLE TREMBLAY")}`,
      { token: host },
    );
    const nameElapsed = performance.now() - nameStarted;
    expect(nameResponse.statusCode, nameResponse.body).toBe(200);
    expect(nameElapsed, `name search took ${nameElapsed}ms`).toBeLessThan(300);
    const ranked = nameResponse.json().guests;
    expect(ranked.slice(0, 3).map((guest) => guest.id)).toEqual([
      "gst_perf_00001",
      "gst_perf_00002",
      "gst_perf_00003",
    ]);

    const accentStarted = performance.now();
    const accentResponse = await call(
      "GET",
      `${guestsUrl}?q=${encodeURIComponent("ÉLISE bouchard")}`,
      { token: host },
    );
    const accentElapsed = performance.now() - accentStarted;
    expect(accentResponse.statusCode, accentResponse.body).toBe(200);
    expect(accentElapsed, `accent search took ${accentElapsed}ms`).toBeLessThan(300);
    expect(accentResponse.json().guests[0]).toMatchObject({
      id: "gst_perf_00004",
      name: "Élise Bouchard",
    });

    const phoneStarted = performance.now();
    const phoneResponse = await call(
      "GET",
      `${guestsUrl}?q=${encodeURIComponent("(514) 555-0001")}`,
      { token: host },
    );
    const phoneElapsed = performance.now() - phoneStarted;
    expect(phoneResponse.statusCode, phoneResponse.body).toBe(200);
    expect(phoneElapsed, `phone search took ${phoneElapsed}ms`).toBeLessThan(300);
    expect(phoneResponse.json().guests[0]).toMatchObject({ id: "gst_perf_00001" });

    const emailStarted = performance.now();
    const emailResponse = await call(
      "GET",
      `${guestsUrl}?q=${encodeURIComponent("CAMILLE.TREMBLAY@EXAMPLE.TEST")}`,
      { token: host },
    );
    const emailElapsed = performance.now() - emailStarted;
    expect(emailResponse.statusCode, emailResponse.body).toBe(200);
    expect(emailElapsed, `email search took ${emailElapsed}ms`).toBeLessThan(300);
    expect(emailResponse.json().guests[0]).toMatchObject({
      id: "gst_perf_00001",
      email: "camille.tremblay@example.test",
    });

    const firstPage = await call("GET", guestsUrl, { token: host });
    expect(firstPage.statusCode, firstPage.body).toBe(200);
    const pageBody = firstPage.json();
    expect(pageBody.guests).toHaveLength(50);
    expect(pageBody.pageInfo.hasMore).toBe(true);
    const nextPage = await call(
      "GET",
      `${guestsUrl}?cursor=${encodeURIComponent(pageBody.pageInfo.nextCursor)}`,
      { token: host },
    );
    expect(nextPage.statusCode, nextPage.body).toBe(200);
    expect(nextPage.json().guests).toHaveLength(50);
    expect(nextPage.json().guests[0].id).not.toBe(pageBody.guests[0].id);
  });

  it("AT-GUEST-07 normalizes phone formats to +15145550101, rejects duplicates, and folds search", async () => {
    const host = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const created = await createGuest(host, {
      name: "Camille Tremblay",
      phone: CAMILLE_PHONE,
      email: " Camille.Tremblay@Example.Test ",
      tags: ["VIP"],
    });
    expect(created.statusCode, created.body).toBe(201);
    const guest = created.json().guest;
    expect(guest).toMatchObject({
      phone: "+15145550101",
      email: "camille.tremblay@example.test",
    });

    const [normalizedRow] = await rows(
      `select name_normalized, phone_normalized, email_normalized
       from guest where id = $1`,
      [guest.id],
    );
    expect(normalizedRow).toMatchObject({
      name_normalized: "camille tremblay",
      phone_normalized: "+15145550101",
      email_normalized: "camille.tremblay@example.test",
    });

    const duplicate = await createGuest(host, {
      name: "Autre Camille",
      phone: "5145550101",
      email: "other.camille@example.test",
    });
    expect(duplicate.statusCode, duplicate.body).toBe(409);
    expect(duplicate.json()).toMatchObject({
      code: "conflict",
      errors: [expect.objectContaining({ field: "phone", code: "duplicate_guest" })],
    });

    const emailDuplicate = await createGuest(host, {
      name: "Autre Camille",
      phone: "(514) 555-0198",
      email: "CAMILLE.TREMBLAY@example.test",
    });
    expect(emailDuplicate.statusCode, emailDuplicate.body).toBe(409);
    expect(emailDuplicate.json()).toMatchObject({
      code: "conflict",
      errors: [expect.objectContaining({ field: "email", code: "duplicate_guest" })],
    });

    const invalidPhone = await createGuest(host, {
      name: "Téléphone invalide",
      phone: "123",
    });
    expect(invalidPhone.statusCode, invalidPhone.body).toBe(422);
    expect(invalidPhone.json().errors[0]).toMatchObject({ code: "invalid_phone" });

    const searchByPhone = await call(
      "GET",
      `${guestsUrl}?q=${encodeURIComponent("1 514 555 0101")}`,
      { token: host },
    );
    expect(searchByPhone.statusCode, searchByPhone.body).toBe(200);
    expect(searchByPhone.json().guests[0].id).toBe(guest.id);

    const searchByEmail = await call(
      "GET",
      `${guestsUrl}?q=${encodeURIComponent("CAMILLE.TREMBLAY@EXAMPLE.TEST")}`,
      { token: host },
    );
    expect(searchByEmail.statusCode, searchByEmail.body).toBe(200);
    expect(searchByEmail.json().guests[0].id).toBe(guest.id);

    const sameNumberPatch = await call("PATCH", `${guestsUrl}/${guest.id}`, {
      token: host,
      payload: { phone: "1 514 555 0101" },
    });
    expect(sameNumberPatch.statusCode, sameNumberPatch.body).toBe(200);
    expect(sameNumberPatch.json().guest.phone).toBe("+15145550101");
    const [countRow] = await rows(
      "select count(*)::int as count from guest where tenant_id = $1 and phone_normalized = '+15145550101'",
      [TENANT_A],
    );
    expect(countRow.count).toBe(1);
  });

  it("AT-GUEST-02/08 keeps allergy/VIP on guest + reservation context, allows notes/tags for servers, and denies allergy/VIP edits with 403", async () => {
    const host = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const created = await createGuest(host, {
      name: "Camille Tremblay",
      phone: CAMILLE_PHONE,
      email: CAMILLE_EMAIL,
      notes: "Préfère D05",
      vip: true,
      tags: ["VIP", "fenêtre"],
      allergies: [{ allergen: "crustaceans", severity: "severe", notes: "Sans contact" }],
    });
    expect(created.statusCode, created.body).toBe(201);
    const guest = created.json().guest;
    expect(guest).toMatchObject({
      vip: true,
      allergies: [expect.objectContaining({ allergen: "crustaceans", severity: "severe" })],
    });

    const reservationResponse = await call("POST", `/v1/venues/${VENUE_A1}/reservations`, {
      token: host,
      payload: {
        guestName: "Camille Tremblay",
        phone: "5145550101",
        email: CAMILLE_EMAIL,
        partySize: 4,
        date: "2027-03-26",
        time: "19:00",
        tableId: TABLE_ID,
      },
    });
    expect(reservationResponse.statusCode, reservationResponse.body).toBe(201);
    const reservation = reservationResponse.json();
    expect(reservation.reservation).toMatchObject({
      guestId: guest.id,
      guest: { id: guest.id, vip: true },
      allergies: [{ allergen: "crustaceans", severity: "severe" }],
    });
    expect(reservation.guest.id).toBe(guest.id);

    const server = await loginToken(EMAILS.serverA, PASSWORDS.serverA);
    const serverRead = await call("GET", `${guestsUrl}/${guest.id}`, { token: server });
    expect(serverRead.statusCode, serverRead.body).toBe(200);
    expect(serverRead.json().guest.allergies).toHaveLength(1);

    const serverNotes = await call("PATCH", `${guestsUrl}/${guest.id}`, {
      token: server,
      payload: { notes: "Note serveur", tags: ["VIP", "fenêtre", "service"] },
    });
    expect(serverNotes.statusCode, serverNotes.body).toBe(200);
    expect(serverNotes.json().guest).toMatchObject({
      notes: "Note serveur",
      tags: expect.arrayContaining(["VIP", "fenêtre", "service"]),
    });

    for (const payload of [
      { vip: false },
      { allergies: [{ allergen: "milk", severity: "mild" }] },
    ]) {
      const denied = await call("PATCH", `${guestsUrl}/${guest.id}`, {
        token: server,
        payload,
      });
      expect(denied.statusCode, denied.body).toBe(403);
      expect(denied.json().code).toBe("forbidden");
    }
    for (const request of [
      ["POST", guestsUrl, { name: "Accès refusé", allergies: [{ allergen: "milk" }] }],
      ["POST", `${guestsUrl}/${guest.id}/merge`, { duplicateId: guest.id }],
      ["POST", `${guestsUrl}/${guest.id}/export`, undefined],
      ["POST", `${guestsUrl}/${guest.id}/anonymize`, { confirm: true }],
    ]) {
      const denied = await call(request[0], request[1], {
        token: server,
        ...(request[2] !== undefined ? { payload: request[2] } : {}),
      });
      expect(denied.statusCode, denied.body).toBe(403);
      expect(denied.json().code).toBe("forbidden");
    }

    const serverConsent = await call("POST", `${guestsUrl}/${guest.id}/consent`, {
      token: server,
      payload: { channel: "sms", purpose: "marketing", granted: true, source: "staff" },
    });
    expect(serverConsent.statusCode, serverConsent.body).toBe(200);

    const hostEdit = await call("PATCH", `${guestsUrl}/${guest.id}`, {
      token: host,
      payload: {
        allergies: [
          { allergen: "crustaceans", severity: "severe", notes: "Sans contact" },
          { allergen: "milk", severity: "moderate" },
        ],
        vip: true,
      },
    });
    expect(hostEdit.statusCode, hostEdit.body).toBe(200);
    expect(hostEdit.json().guest.allergies).toHaveLength(2);

    const hostExport = await call("POST", `${guestsUrl}/${guest.id}/export`, {
      token: host,
    });
    expect(hostExport.statusCode, hostExport.body).toBe(403);
    const hostAnonymize = await call("POST", `${guestsUrl}/${guest.id}/anonymize`, {
      token: host,
      payload: { confirm: true },
    });
    expect(hostAnonymize.statusCode, hostAnonymize.body).toBe(403);

    const [unchanged] = await rows("select vip, notes from guest where id = $1", [guest.id]);
    expect(unchanged.vip).toBe(true);
    expect(unchanged.notes).toBe("Note serveur");
  });

  it("AT-GUEST-03 merges primary/duplicate preserving visits, reservations, sessions, tags, allergies, notes, consent, and audits", async () => {
    const manager = await loginToken(EMAILS.managerA, PASSWORDS.managerA);
    const primaryResponse = await createGuest(manager, {
      name: "Camille Tremblay",
      phone: "(514) 555-0111",
      email: "camille.primary@example.test",
      locale: "fr-CA",
      vip: false,
      notes: "Préfère la fenêtre",
      tags: ["fenêtre", "VIP"],
      allergies: [{ allergen: "milk", severity: "mild" }],
      consents: [{ channel: "email", purpose: "marketing", granted: true, source: "web" }],
    });
    expect(primaryResponse.statusCode, primaryResponse.body).toBe(201);
    const primary = primaryResponse.json().guest;

    const duplicateResponse = await createGuest(manager, {
      name: "Camille Tremblay Bouchard",
      phone: "5145550112",
      email: "camille.duplicate@example.test",
      locale: "en-CA",
      vip: true,
      notes: "Anniversaire en avril",
      tags: ["vip", "anniversaire"],
      allergies: [
        { allergen: "milk", severity: "severe", notes: "Sans contact" },
        { allergen: "crustaceans", severity: "moderate" },
      ],
      consents: [{ channel: "sms", purpose: "marketing", granted: true, source: "web" }],
    });
    expect(duplicateResponse.statusCode, duplicateResponse.body).toBe(201);
    const duplicate = duplicateResponse.json().guest;

    await pool.query(`update guest set visits = 4, no_show_count = 1 where id = $1`, [primary.id]);
    await pool.query(`update guest set visits = 7, no_show_count = 2 where id = $1`, [
      duplicate.id,
    ]);
    await pool.query(
      `insert into reservation
         (id, tenant_id, venue_id, guest_id, party_size, start_at, duration_min, status, source, notes)
       values
         ('res_gcrm_primary', $1, $2, $3, 2, '2027-02-01T23:00:00Z', 105, 'completed', 'web', 'Réservation principale'),
         ('res_gcrm_duplicate', $1, $2, $4, 4, '2027-02-15T23:00:00Z', 105, 'completed', 'phone', 'Réservation doublon')`,
      [TENANT_A, VENUE_A1, primary.id, duplicate.id],
    );
    await pool.query(
      `insert into waitlist_entry
         (id, tenant_id, venue_id, guest_id, party_size, quoted_min, quoted_max, status, notes)
       values ('wtl_gcrm_duplicate', $1, $2, $3, 3, 15, 25, 'seated', 'Ancienne attente')`,
      [TENANT_A, VENUE_A1, duplicate.id],
    );
    await attachClosedCheck(duplicate.id, "merge");

    const withdraw = await call("POST", `${guestsUrl}/${duplicate.id}/consent`, {
      token: manager,
      payload: {
        channel: "email",
        purpose: "marketing",
        granted: false,
        source: "host",
      },
    });
    expect(withdraw.statusCode, withdraw.body).toBe(200);

    const mergedResponse = await call("POST", `${guestsUrl}/${primary.id}/merge`, {
      token: manager,
      payload: { duplicateId: duplicate.id },
    });
    expect(mergedResponse.statusCode, mergedResponse.body).toBe(200);
    const mergedBody = mergedResponse.json();
    expect(mergedBody.merged).toMatchObject({
      primaryId: primary.id,
      duplicateId: duplicate.id,
      visits: 11,
      noShowCount: 3,
      reservationsTransferred: 1,
      waitlistTransferred: 1,
      sessionsTransferred: 1,
      consentsTransferred: 2,
    });
    expect(mergedBody.guest).toMatchObject({
      id: primary.id,
      name: "Camille Tremblay",
      phone: "+15145550111",
      email: "camille.primary@example.test",
      locale: "fr-CA",
      vip: true,
      visits: 11,
      noShowCount: 3,
      notes: "Préfère la fenêtre\nAnniversaire en avril",
      marketingEligibility: { email: false, sms: true },
      transactionalEligibility: { email: true, sms: true },
    });
    expect(mergedBody.guest.tags).toEqual(
      expect.arrayContaining(["VIP", "anniversaire", "fenêtre"]),
    );
    expect(mergedBody.guest.tags).toHaveLength(3);
    expect(mergedBody.guest.allergies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ allergen: "milk", severity: "severe", notes: "Sans contact" }),
        expect.objectContaining({ allergen: "crustaceans", severity: "moderate" }),
      ]),
    );
    expect(mergedBody.guest.allergies).toHaveLength(2);
    expect(mergedBody.guest.consents).toHaveLength(3);
    expect(mergedBody.guest.reservations.map((entry) => entry.id)).toEqual(
      expect.arrayContaining(["res_gcrm_primary", "res_gcrm_duplicate"]),
    );
    expect(mergedBody.guest.waitlistEntries).toHaveLength(1);
    expect(mergedBody.guest.sessions).toHaveLength(1);
    expect(mergedBody.guest.spendSummary).toMatchObject({
      totalSpendCents: 5749,
      closedCheckCount: 1,
      averageCheckCents: 5749,
    });

    const [duplicateRow] = await rows(
      `select name, phone, email, notes, vip, visits, no_show_count, merged_into_id,
              anonymized_at, deleted_at, phone_normalized, email_normalized
       from guest where id = $1`,
      [duplicate.id],
    );
    expect(duplicateRow).toMatchObject({
      name: "Invité anonymisé",
      phone: null,
      email: null,
      notes: null,
      vip: false,
      visits: 0,
      no_show_count: 0,
      merged_into_id: primary.id,
      phone_normalized: null,
      email_normalized: null,
    });
    expect(duplicateRow.anonymized_at).not.toBeNull();
    expect(duplicateRow.deleted_at).not.toBeNull();

    const transferredReservations = await rows(
      "select id, guest_id from reservation where id = any($1::text[]) order by id",
      [["res_gcrm_primary", "res_gcrm_duplicate"]],
    );
    expect(transferredReservations).toEqual([
      { id: "res_gcrm_duplicate", guest_id: primary.id },
      { id: "res_gcrm_primary", guest_id: primary.id },
    ]);
    const transferredConsents = await rows(
      "select guest_id from guest_consent where guest_id = $1",
      [primary.id],
    );
    expect(transferredConsents).toHaveLength(3);
    const transferredWaitlist = await rows(
      "select guest_id from waitlist_entry where id = 'wtl_gcrm_duplicate'",
    );
    expect(transferredWaitlist[0].guest_id).toBe(primary.id);
    const transferredSession = await rows(
      "select guest_id from table_session where id = 'tss_gcrm_merge'",
    );
    expect(transferredSession[0].guest_id).toBe(primary.id);

    const audits = await rows(
      "select actor_id, before, after from audit_event where action = 'guest.merged' and entity_id = $1",
      [primary.id],
    );
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actor_id: USER_IDS.managerA,
      before: expect.objectContaining({ primaryVisits: 4, duplicateVisits: 7 }),
      after: expect.objectContaining({
        duplicateId: duplicate.id,
        duplicateAnonymized: true,
        reservationsTransferred: 1,
        sessionsTransferred: 1,
        consentsTransferred: 2,
      }),
    });

    const list = await call("GET", `${guestsUrl}?q=${encodeURIComponent("camille")}`, {
      token: manager,
    });
    expect(list.statusCode, list.body).toBe(200);
    expect(list.json().guests.map((entry) => entry.id)).toEqual([primary.id]);
    const duplicateLookup = await call(
      "GET",
      `${guestsUrl}?q=${encodeURIComponent("5145550112")}`,
      { token: manager },
    );
    expect(duplicateLookup.statusCode, duplicateLookup.body).toBe(200);
    expect(duplicateLookup.json().guests).toEqual([]);
  });

  it("supports choosing duplicate field overrides when merging", async () => {
    const manager = await loginToken(EMAILS.managerA, PASSWORDS.managerA);
    const primary = (
      await createGuest(manager, {
        name: "Nom Principal",
        phone: "(514) 555-0121",
        email: "override.primary@example.test",
        notes: "Note principale",
      })
    ).json().guest;
    const duplicate = (
      await createGuest(manager, {
        name: "Nom Doublon",
        phone: "5145550122",
        email: "override.duplicate@example.test",
        locale: "en-CA",
        notes: "Note doublon",
      })
    ).json().guest;

    const merged = await call("POST", `${guestsUrl}/${primary.id}/merge`, {
      token: manager,
      payload: {
        duplicateId: duplicate.id,
        overrides: {
          name: "Nom Doublon",
          phone: "(514) 555-0122",
          email: "override.duplicate@example.test",
          locale: "en-CA",
          notes: "Note fusionnée",
        },
      },
    });
    expect(merged.statusCode, merged.body).toBe(200);
    expect(merged.json().guest).toMatchObject({
      id: primary.id,
      name: "Nom Doublon",
      phone: "+15145550122",
      email: "override.duplicate@example.test",
      locale: "en-CA",
      notes: "Note fusionnée",
    });
  });

  it("AT-GUEST-04 withdraws SMS marketing consent immediately and appends the consent log with channel/purpose/source", async () => {
    const host = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const created = await createGuest(host, {
      name: "Camille Consentement",
      phone: "(514) 555-0131",
      email: "camille.consent@example.test",
      consents: [
        {
          channel: "sms",
          purpose: "marketing",
          granted: true,
          source: "web",
        },
      ],
    });
    expect(created.statusCode, created.body).toBe(201);
    const guest = created.json().guest;
    expect(guest.marketingEligibility).toEqual({ email: false, sms: true });
    const initialSmsState = guest.consentState.find(
      (entry) => entry.channel === "sms" && entry.purpose === "marketing",
    );
    expect(initialSmsState).toMatchObject({
      granted: true,
      source: "web",
      basis: "express",
    });
    expect(initialSmsState.recordedAt).toEqual(expect.any(String));

    const withdraw = await call("POST", `${guestsUrl}/${guest.id}/consent`, {
      token: host,
      payload: {
        channel: "sms",
        purpose: "marketing",
        granted: false,
        source: "host",
      },
    });
    expect(withdraw.statusCode, withdraw.body).toBe(200);
    const withdrawBody = withdraw.json();
    expect(withdrawBody.consent).toMatchObject({
      channel: "sms",
      purpose: "marketing",
      granted: false,
      source: "host",
    });
    expect(withdrawBody.marketingEligibility).toEqual({ email: false, sms: false });
    expect(withdrawBody.consentState).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          channel: "sms",
          purpose: "marketing",
          granted: false,
          source: "host",
          basis: "none",
        }),
      ]),
    );
    expect(withdrawBody.consents).toHaveLength(2);
    expect(withdrawBody.consents.map((entry) => entry.granted)).toEqual([true, false]);

    const detail = await call("GET", `${guestsUrl}/${guest.id}`, { token: host });
    expect(detail.statusCode, detail.body).toBe(200);
    expect(detail.json().guest.marketingEligibility).toEqual({ email: false, sms: false });
    expect(detail.json().guest.consents).toHaveLength(2);

    const grantEmail = await call("POST", `${guestsUrl}/${guest.id}/consent`, {
      token: host,
      payload: {
        channel: "email",
        purpose: "marketing",
        granted: true,
        source: "staff",
      },
    });
    expect(grantEmail.statusCode, grantEmail.body).toBe(200);
    expect(grantEmail.json().marketingEligibility).toEqual({ email: true, sms: false });
    const denyTransactional = await call("POST", `${guestsUrl}/${guest.id}/consent`, {
      token: host,
      payload: {
        channel: "email",
        purpose: "transactional",
        granted: false,
        source: "staff",
      },
    });
    expect(denyTransactional.statusCode, denyTransactional.body).toBe(200);
    expect(denyTransactional.json().transactionalEligibility).toEqual({
      email: false,
      sms: true,
    });

    const auditRows = await rows(
      "select action, actor_id, after from audit_event where entity_id = $1 and action = 'guest.consent_updated' order by created_at asc",
      [guest.id],
    );
    expect(auditRows).toHaveLength(3);
    expect(auditRows[0]).toMatchObject({
      actor_id: USER_IDS.hostA,
      after: expect.objectContaining({
        channel: "sms",
        purpose: "marketing",
        granted: false,
        source: "host",
      }),
    });
  });

  it("AT-GUEST-05 exports structured JSON and CSV behind a 15-minute signed URL", async () => {
    const manager = await loginToken(EMAILS.managerA, PASSWORDS.managerA);
    const created = await createGuest(manager, {
      name: "Camille Export",
      phone: "(514) 555-0141",
      email: "camille.export@example.test",
      notes: "Export Law 25",
      vip: true,
      tags: ["VIP", "export"],
      allergies: [{ allergen: "crustaceans", severity: "severe", notes: "Sans contact" }],
      consents: [{ channel: "email", purpose: "marketing", granted: true, source: "web" }],
    });
    expect(created.statusCode, created.body).toBe(201);
    const guest = created.json().guest;
    await pool.query(
      `insert into reservation
         (id, tenant_id, venue_id, guest_id, party_size, start_at, duration_min, status, source, notes)
       values ('res_gcrm_export', $1, $2, $3, 2, '2027-02-01T23:00:00Z', 105, 'completed', 'web', 'Note export')`,
      [TENANT_A, VENUE_A1, guest.id],
    );
    await attachClosedCheck(guest.id, "export");

    const exportResponse = await call("POST", `${guestsUrl}/${guest.id}/export`, {
      token: manager,
    });
    expect(exportResponse.statusCode, exportResponse.body).toBe(200);
    const exportInfo = exportResponse.json().export;
    expect(exportInfo).toMatchObject({
      exportId: expect.any(String),
      expiresAt: expect.any(String),
      urls: {
        json: expect.stringMatching(/^\/v1\/public\/guests\/exports\/[a-f0-9]+\?format=json$/),
        csv: expect.stringMatching(/^\/v1\/public\/guests\/exports\/[a-f0-9]+\?format=csv$/),
      },
      counts: {
        allergies: 1,
        tags: 2,
        consents: 1,
        reservations: 1,
        sessions: 1,
      },
    });
    const ttlMs = new Date(exportInfo.expiresAt).getTime() - Date.now();
    expect(ttlMs).toBeGreaterThan(14 * 60_000);
    expect(ttlMs).toBeLessThanOrEqual(15 * 60_000 + 5_000);

    const jsonResponse = await call("GET", exportInfo.urls.json);
    expect(jsonResponse.statusCode, jsonResponse.body).toBe(200);
    expect(jsonResponse.headers["content-type"]).toContain("application/json");
    expect(jsonResponse.headers["cache-control"]).toContain("no-store");
    const jsonBody = jsonResponse.json();
    expect(jsonBody).toMatchObject({
      schemaVersion: 1,
      venue: { id: VENUE_A1, name: "Test Venue A1", timezone: "America/Toronto" },
      guest: {
        id: guest.id,
        name: "Camille Export",
        phone: "+15145550141",
        email: "camille.export@example.test",
        vip: true,
        notes: "Export Law 25",
      },
      tags: expect.arrayContaining(["VIP", "export"]),
      allergies: [expect.objectContaining({ allergen: "crustaceans", severity: "severe" })],
      consents: [
        expect.objectContaining({
          channel: "email",
          purpose: "marketing",
          granted: true,
          source: "web",
        }),
      ],
      reservations: [expect.objectContaining({ id: "res_gcrm_export" })],
      sessions: [expect.objectContaining({ id: "tss_gcrm_export", checkTotalCents: 5749 })],
      spendSummary: expect.objectContaining({
        totalSpendCents: 5749,
        closedCheckCount: 1,
      }),
    });
    expect(jsonBody.exportedAt).toEqual(expect.any(String));
    expect(JSON.stringify(jsonBody)).not.toContain("token");

    const csvResponse = await call("GET", exportInfo.urls.csv);
    expect(csvResponse.statusCode, csvResponse.body).toBe(200);
    expect(csvResponse.headers["content-type"]).toContain("text/csv");
    const csvLines = csvResponse.body.split("\n");
    expect(csvLines[0]).toBe(
      "record_type,record_id,name,phone,email,locale,vip,visits,no_show_count,notes,tag,allergen,severity,channel,purpose,granted,source,reservation_status,start_at,party_size,table_label,covers,closed_at,amount_cents,created_at",
    );
    expect(csvLines.some((line) => line.startsWith(`guest,${guest.id},Camille Export`))).toBe(true);
    expect(
      csvLines.some((line) => line.startsWith("allergy,") && line.includes("crustaceans,severe")),
    ).toBe(true);
    expect(
      csvLines.some(
        (line) => line.startsWith("consent,") && line.includes("email,marketing,true,web"),
      ),
    ).toBe(true);
    expect(csvLines.some((line) => line.startsWith("reservation,res_gcrm_export,"))).toBe(true);
    expect(
      csvLines.some((line) => line.startsWith("session,tss_gcrm_export,") && line.includes("5749")),
    ).toBe(true);

    const exportAudit = await rows(
      "select actor_id, after from audit_event where action = 'guest.exported' and entity_id = $1",
      [guest.id],
    );
    expect(exportAudit).toHaveLength(1);
    expect(exportAudit[0]).toMatchObject({
      actor_id: USER_IDS.managerA,
      after: expect.objectContaining({
        guestId: guest.id,
        exportId: exportInfo.exportId,
        formats: ["json", "csv"],
      }),
    });

    await pool.query(
      "update guest_export set expires_at = now() - interval '1 minute' where id = $1",
      [exportInfo.exportId],
    );
    const expired = await call("GET", exportInfo.urls.json);
    expect(expired.statusCode, expired.body).toBe(404);
    expect(expired.json().code).toBe("not_found");
    const unknown = await call(
      "GET",
      "/v1/public/guests/exports/000000000000000000000000000000000000000000000000?format=json",
    );
    expect(unknown.statusCode, unknown.body).toBe(404);
  });

  it("AT-GUEST-06 anonymizes a profile with closed checks while preserving financial aggregates and audit", async () => {
    const manager = await loginToken(EMAILS.managerA, PASSWORDS.managerA);
    const created = await createGuest(manager, {
      name: "Camille Anonyme",
      phone: "(514) 555-0151",
      email: "camille.anonymize@example.test",
      notes: "Note personnelle",
      vip: true,
      tags: ["VIP"],
      allergies: [{ allergen: "milk", severity: "moderate" }],
      consents: [{ channel: "email", purpose: "marketing", granted: true, source: "web" }],
    });
    expect(created.statusCode, created.body).toBe(201);
    const guest = created.json().guest;
    await pool.query(
      `insert into reservation
         (id, tenant_id, venue_id, guest_id, party_size, start_at, duration_min, status, source, notes)
       values ('res_gcrm_anonymize', $1, $2, $3, 4, '2027-02-15T23:00:00Z', 105, 'completed', 'phone', 'Note réservation sensible')`,
      [TENANT_A, VENUE_A1, guest.id],
    );
    await attachClosedCheck(guest.id, "anonymize");

    const missingConfirm = await call("POST", `${guestsUrl}/${guest.id}/anonymize`, {
      token: manager,
      payload: { confirm: false },
    });
    expect(missingConfirm.statusCode, missingConfirm.body).toBe(422);

    const anonymized = await call("POST", `${guestsUrl}/${guest.id}/anonymize`, {
      token: manager,
      payload: { confirm: true, reason: "Demande Loi 25" },
    });
    expect(anonymized.statusCode, anonymized.body).toBe(200);
    const body = anonymized.json();
    expect(body).toMatchObject({
      status: "anonymized",
      alreadyAnonymized: false,
      deletionRequestedAt: null,
      openReservationIds: [],
      openSessionIds: [],
    });
    expect(body.guest).toMatchObject({
      id: guest.id,
      name: "Invité anonymisé",
      phone: null,
      email: null,
      notes: null,
      vip: false,
      anonymized: true,
      tags: [],
      allergies: [],
      consents: [],
      spendSummary: {
        totalSpendCents: 5749,
        closedCheckCount: 1,
        averageCheckCents: 5749,
      },
    });
    expect(body.guest.reservations).toHaveLength(1);
    expect(body.guest.reservations[0].notes).toBeNull();
    expect(body.guest.sessions).toHaveLength(1);
    expect(body.guest.sessions[0]).toMatchObject({
      id: "tss_gcrm_anonymize",
      checkTotalCents: 5749,
    });

    const [guestRow] = await rows(
      `select name, phone, email, notes, vip, anonymized_at, phone_normalized, email_normalized
       from guest where id = $1`,
      [guest.id],
    );
    expect(guestRow).toMatchObject({
      name: "Invité anonymisé",
      phone: null,
      email: null,
      notes: null,
      vip: false,
      phone_normalized: null,
      email_normalized: null,
    });
    expect(guestRow.anonymized_at).not.toBeNull();
    const [checkRow] = await rows(
      "select id, status, total_cents from \"check\" where id = 'chk_gcrm_anonymize'",
    );
    expect(checkRow).toEqual({ id: "chk_gcrm_anonymize", status: "closed", total_cents: 5749 });
    const [sessionRow] = await rows(
      "select guest_id, status from table_session where id = 'tss_gcrm_anonymize'",
    );
    expect(sessionRow).toEqual({ guest_id: guest.id, status: "closed" });
    const [reservationRow] = await rows(
      "select guest_id, notes from reservation where id = 'res_gcrm_anonymize'",
    );
    expect(reservationRow).toEqual({ guest_id: guest.id, notes: null });
    const [consentCount] = await rows(
      "select count(*)::int as count from guest_consent where guest_id = $1",
      [guest.id],
    );
    expect(consentCount.count).toBe(0);

    const auditRows = await rows(
      "select actor_id, before, after from audit_event where action = 'guest.anonymized' and entity_id = $1",
      [guest.id],
    );
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]).toMatchObject({
      actor_id: USER_IDS.managerA,
      before: { anonymized: false },
      after: expect.objectContaining({
        guestId: guest.id,
        anonymized: true,
        preservedReservations: 1,
        preservedSessions: 1,
        preservedClosedChecks: 1,
      }),
    });
    const auditText = JSON.stringify(auditRows[0]);
    expect(auditText).not.toContain("camille.anonymize@example.test");
    expect(auditText).not.toContain("Camille Anonyme");
    expect(auditText).not.toContain("+15145550151");

    const searchAfter = await call(
      "GET",
      `${guestsUrl}?q=${encodeURIComponent("camille.anonymize@example.test")}`,
      { token: manager },
    );
    expect(searchAfter.statusCode, searchAfter.body).toBe(200);
    expect(searchAfter.json().guests).toEqual([]);

    const repeat = await call("POST", `${guestsUrl}/${guest.id}/anonymize`, {
      token: manager,
      payload: { confirm: true },
    });
    expect(repeat.statusCode, repeat.body).toBe(200);
    expect(repeat.json()).toMatchObject({
      status: "anonymized",
      alreadyAnonymized: true,
    });
  });

  it("AT-GUEST-10 flags deletion while a reservation is open, then anonymizes after service completion with audit", async () => {
    const manager = await loginToken(EMAILS.managerA, PASSWORDS.managerA);
    const created = await createGuest(manager, {
      name: "Camille Suppression",
      phone: "(514) 555-0161",
      email: "camille.deletion@example.test",
      notes: "À conserver pendant le service",
      allergies: [{ allergen: "crustaceans", severity: "severe" }],
    });
    expect(created.statusCode, created.body).toBe(201);
    const guest = created.json().guest;
    await pool.query(
      `insert into reservation
         (id, tenant_id, venue_id, guest_id, party_size, start_at, duration_min, status, source, notes)
       values ('res_gcrm_open', $1, $2, $3, 2, now() + interval '1 day', 105, 'confirmed', 'phone', 'Réservation à venir')`,
      [TENANT_A, VENUE_A1, guest.id],
    );

    const flagged = await call("POST", `${guestsUrl}/${guest.id}/anonymize`, {
      token: manager,
      payload: { confirm: true, reason: "Demande client" },
    });
    expect(flagged.statusCode, flagged.body).toBe(200);
    expect(flagged.json()).toMatchObject({
      status: "flagged",
      alreadyAnonymized: false,
      openReservationIds: ["res_gcrm_open"],
      openSessionIds: [],
      deletionRequestedAt: expect.any(String),
      guest: {
        id: guest.id,
        name: "Camille Suppression",
        phone: "+15145550161",
        email: "camille.deletion@example.test",
        deletionRequestedAt: expect.any(String),
        anonymized: false,
      },
    });
    const [flaggedRow] = await rows(
      "select name, phone, email, deletion_requested_at, anonymized_at from guest where id = $1",
      [guest.id],
    );
    expect(flaggedRow).toMatchObject({
      name: "Camille Suppression",
      phone: "+15145550161",
      email: "camille.deletion@example.test",
    });
    expect(flaggedRow.deletion_requested_at).not.toBeNull();
    expect(flaggedRow.anonymized_at).toBeNull();

    const stillFlagged = await call("POST", `${guestsUrl}/${guest.id}/anonymize`, {
      token: manager,
      payload: { confirm: true },
    });
    expect(stillFlagged.statusCode, stillFlagged.body).toBe(200);
    expect(stillFlagged.json().status).toBe("flagged");
    const requestAudits = await rows(
      "select action, after from audit_event where entity_id = $1 and action = 'guest.deletion_requested'",
      [guest.id],
    );
    expect(requestAudits).toHaveLength(1);
    expect(requestAudits[0].after).toMatchObject({
      guestId: guest.id,
      openReservationIds: ["res_gcrm_open"],
      reason: "Demande client",
    });

    // Service completes; the next request carries out the anonymization.
    await pool.query(
      "update reservation set status = 'completed', updated_at = now() where id = 'res_gcrm_open'",
    );
    const finalized = await call("POST", `${guestsUrl}/${guest.id}/anonymize`, {
      token: manager,
      payload: { confirm: true },
    });
    expect(finalized.statusCode, finalized.body).toBe(200);
    expect(finalized.json()).toMatchObject({
      status: "anonymized",
      alreadyAnonymized: false,
      deletionRequestedAt: null,
      guest: {
        id: guest.id,
        name: "Invité anonymisé",
        phone: null,
        email: null,
        anonymized: true,
        deletionRequestedAt: null,
      },
    });
    const [reservationRow] = await rows(
      "select status, guest_id from reservation where id = 'res_gcrm_open'",
    );
    expect(reservationRow).toEqual({ status: "completed", guest_id: guest.id });
    const auditActions = (
      await rows(
        "select action from audit_event where entity_id = $1 and action in ('guest.deletion_requested', 'guest.anonymized') order by created_at asc",
        [guest.id],
      )
    ).map((row) => row.action);
    expect(auditActions).toEqual(["guest.deletion_requested", "guest.anonymized"]);
  });

  it("isolates guest CRM data across tenants and denies guest access without a venue membership", async () => {
    const ownerA = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const created = await createGuest(ownerA, {
      name: "Camille Tenant A",
      phone: "(514) 555-0171",
      email: "camille.tenanta@example.test",
    });
    expect(created.statusCode, created.body).toBe(201);
    const guest = created.json().guest;

    const ownerB = await loginToken(EMAILS.ownerB, PASSWORDS.ownerB);
    const search = await call(
      "GET",
      `/v1/venues/${VENUE_B1}/guests?q=${encodeURIComponent("Camille")}`,
      { token: ownerB },
    );
    expect(search.statusCode, search.body).toBe(200);
    expect(search.json().guests).toEqual([]);
    const crossTenantRead = await call("GET", `/v1/venues/${VENUE_B1}/guests/${guest.id}`, {
      token: ownerB,
    });
    expect(crossTenantRead.statusCode, crossTenantRead.body).toBe(404);
    const crossTenantPatch = await call("PATCH", `/v1/venues/${VENUE_B1}/guests/${guest.id}`, {
      token: ownerB,
      payload: { notes: "Tentative" },
    });
    expect(crossTenantPatch.statusCode, crossTenantPatch.body).toBe(404);

    const sameContactTenantB = await call("POST", `/v1/venues/${VENUE_B1}/guests`, {
      token: ownerB,
      payload: {
        name: "Camille Tenant B",
        phone: "(514) 555-0171",
        email: "camille.tenanta@example.test",
      },
    });
    expect(sameContactTenantB.statusCode, sameContactTenantB.body).toBe(201);
    expect(sameContactTenantB.json().guest.id).not.toBe(guest.id);
    const tenantBRows = await rows("select tenant_id from guest where id = $1", [
      sameContactTenantB.json().guest.id,
    ]);
    expect(tenantBRows[0].tenant_id).toBe(TENANT_B);
  });
});
