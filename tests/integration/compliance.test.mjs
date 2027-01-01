import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ComplianceService } from "../../apps/api/dist/compliance/compliance.service.js";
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
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
const FLOOR = "flr_comp_salle";
const SECTION = "sec_comp_a";
const TABLE = "tbl_comp_d04";
let app;

async function call(method, url, options = {}) {
  const headers = { ...(options.headers ?? {}) };
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  return app.inject({
    method,
    url,
    ...(options.payload !== undefined ? { payload: options.payload } : {}),
    ...(options.remoteAddress ? { remoteAddress: options.remoteAddress } : {}),
    headers,
  });
}

async function login(email, password) {
  return call("POST", "/v1/auth/login", {
    payload: { email, password },
    remoteAddress: `198.51.100.${Math.floor(Math.random() * 200) + 1}`,
  });
}

async function tokenFor(email, password) {
  const response = await login(email, password);
  expect(response.statusCode, response.body).toBe(200);
  return response.json().token;
}

async function rows(sql, values = []) {
  return (await pool.query(sql, values)).rows;
}

async function setupFloorFixture() {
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
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h, status)
     values ($1, $2, $3, $4, $5, 'D04', 4, 'square', 60, 60, 96, 72, 'available')`,
    [TABLE, TENANT_A, VENUE_A1, FLOOR, SECTION],
  );
}

async function createGuestViaApi(token, payload) {
  const response = await call("POST", `/v1/venues/${VENUE_A1}/guests`, {
    token,
    payload,
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json().guest;
}

async function insertExpiredExport(id, guestId, tokenHash) {
  await pool.query(
    `insert into guest_export
       (id, tenant_id, venue_id, guest_id, token_hash, json_payload, csv_payload, expires_at)
     values ($1, $2, $3, $4, $5, '{"guest":"PII export"}'::jsonb, 'PII export', now() - interval '1 hour')`,
    [id, TENANT_A, VENUE_A1, guestId, tokenHash],
  );
}

beforeAll(async () => {
  await runMigrations(appDb);
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

beforeEach(async () => {
  await installFixtures(pool);
  await setupFloorFixture();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("privacy and compliance (STEP-030, requires `pnpm dev:infra`)", () => {
  it("exposes signed PIA, privacy officer, retention schedule and subprocessors with tenant/RBAC guards", async () => {
    const owner = await tokenFor(EMAILS.ownerA, PASSWORDS.ownerA);
    const status = await call("GET", `/v1/tenants/${TENANT_A}/compliance`, { token: owner });
    expect(status.statusCode, status.body).toBe(200);
    const body = status.json();
    expect(body).toMatchObject({
      tenant: { id: TENANT_A },
      privacyNoticeVersion: "2026-12-31",
      privacyOfficer: {
        name: "Élise Bouchard",
        email: "confidentialite@maison-orme.example",
      },
      pia: {
        version: "1.0",
        status: "signed",
        signedAt: "2026-12-31",
        signedBy: "Élise Bouchard",
      },
      canRunRetention: true,
    });
    expect(body.pia.checklist).toHaveLength(10);
    expect(body.retentionSchedule).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "fiscal_records", value: 6, unit: "years" }),
        expect.objectContaining({ id: "guest_data", value: 24, unit: "months" }),
        expect.objectContaining({ id: "audit_logs", value: 24, unit: "months" }),
        expect.objectContaining({ id: "payment_references", value: 7, unit: "years" }),
        expect.objectContaining({ id: "backups_pitr", value: 35, unit: "days" }),
        expect.objectContaining({ id: "backup_archives", value: 12, unit: "months" }),
        expect.objectContaining({ id: "guest_exports", value: 15, unit: "minutes" }),
      ]),
    );
    expect(body.subprocessors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "fly_io", mode: "active", region: "Canada" }),
        expect.objectContaining({ id: "twilio", mode: "sandbox" }),
        expect.objectContaining({ id: "postmark", mode: "sandbox" }),
      ]),
    );
    expect(body.tipPolicy).toMatchObject({
      presetsBps: [1500, 1800, 2000],
      neutralPreselection: false,
      basis: "pre_tax_subtotal",
    });
    expect(body.counts).toMatchObject({
      totalGuests: 0,
      anonymizedGuests: 0,
      legalHoldGuests: 0,
      deletionRequestedGuests: 0,
      expiredExports: 0,
    });
    expect(body.lastRun).toBeNull();

    // Accountant can read (view_audit_log read-only) but cannot run retention.
    const accountant = await tokenFor(EMAILS.accountantA, PASSWORDS.accountantA);
    const accountantStatus = await call("GET", `/v1/tenants/${TENANT_A}/compliance`, {
      token: accountant,
    });
    expect(accountantStatus.statusCode, accountantStatus.body).toBe(200);
    expect(accountantStatus.json().canRunRetention).toBe(false);
    const accountantRun = await call("POST", `/v1/tenants/${TENANT_A}/compliance/retention/run`, {
      token: accountant,
      payload: {},
    });
    expect(accountantRun.statusCode, accountantRun.body).toBe(403);

    // Host/server roles cannot view compliance or run retention.
    const host = await tokenFor(EMAILS.hostA, PASSWORDS.hostA);
    const hostStatus = await call("GET", `/v1/tenants/${TENANT_A}/compliance`, { token: host });
    expect(hostStatus.statusCode).toBe(403);
    const hostRun = await call("POST", `/v1/tenants/${TENANT_A}/compliance/retention/run`, {
      token: host,
      payload: {},
    });
    expect(hostRun.statusCode).toBe(403);

    // Cross-tenant access is forbidden.
    const ownerB = await tokenFor(EMAILS.ownerB, PASSWORDS.ownerB);
    expect(
      (await call("GET", `/v1/tenants/${TENANT_A}/compliance`, { token: ownerB })).statusCode,
    ).toBe(403);
    expect(
      (
        await call("POST", `/v1/tenants/${TENANT_A}/compliance/retention/run`, {
          token: ownerB,
          payload: {},
        })
      ).statusCode,
    ).toBe(403);
    const denials = await rows(
      `select actor_id, after from audit_event
       where action = 'rbac.denied' and actor_id = $1`,
      [USER_IDS.hostA],
    );
    expect(denials.length).toBeGreaterThanOrEqual(2);
  });

  it("captures express marketing consent on public booking and manager consent log withdrawal is audited", async () => {
    const reserved = await call("POST", "/v1/public/venues/test-venue-a1/reservations", {
      payload: {
        date: "2027-04-02",
        time: "19:00",
        partySize: 4,
        firstName: "Camille",
        lastName: "Consentement",
        phone: "(514) 555-0301",
        email: "camille.consentement@example.test",
        locale: "fr-CA",
        reminderConsent: true,
        marketingConsent: true,
        policyAccepted: true,
      },
      remoteAddress: "203.0.113.70",
    });
    expect(reserved.statusCode, reserved.body).toBe(201);
    const guestId = reserved.json().guest.id;
    const consents = await rows(
      `select channel, purpose, granted, source
       from guest_consent where guest_id = $1
       order by purpose, channel`,
      [guestId],
    );
    expect(consents).toEqual([
      { channel: "email", purpose: "marketing", granted: true, source: "public_booking" },
      { channel: "sms", purpose: "marketing", granted: true, source: "public_booking" },
      { channel: "email", purpose: "transactional", granted: true, source: "public_booking" },
      { channel: "sms", purpose: "transactional", granted: true, source: "public_booking" },
    ]);

    // Without marketingConsent, no marketing consent rows are created.
    const noMarketing = await call("POST", "/v1/public/venues/test-venue-a1/reservations", {
      payload: {
        date: "2027-04-03",
        time: "19:00",
        partySize: 4,
        firstName: "No",
        lastName: "Marketing",
        phone: "(514) 555-0302",
        email: "no.marketing@example.test",
        locale: "fr-CA",
        reminderConsent: true,
        marketingConsent: false,
        policyAccepted: true,
      },
      remoteAddress: "203.0.113.70",
    });
    expect(noMarketing.statusCode, noMarketing.body).toBe(201);
    const noMarketingRows = await rows(`select purpose from guest_consent where guest_id = $1`, [
      noMarketing.json().guest.id,
    ]);
    expect(noMarketingRows.map((row) => row.purpose)).toEqual(["transactional", "transactional"]);

    const manager = await tokenFor(EMAILS.managerA, PASSWORDS.managerA);
    const detail = await call("GET", `/v1/venues/${VENUE_A1}/guests/${guestId}`, {
      token: manager,
    });
    expect(detail.statusCode, detail.body).toBe(200);
    expect(detail.json().guest).toMatchObject({
      legalHold: false,
      marketingEligibility: { email: true, sms: true },
      transactionalEligibility: { email: true, sms: true },
    });
    expect(detail.json().guest.consents).toHaveLength(4);

    const withdrawn = await call("POST", `/v1/venues/${VENUE_A1}/guests/${guestId}/consent`, {
      token: manager,
      payload: { channel: "sms", purpose: "marketing", granted: false, source: "staff" },
    });
    expect(withdrawn.statusCode, withdrawn.body).toBe(200);
    expect(withdrawn.json().marketingEligibility).toEqual({ email: true, sms: false });
    expect(withdrawn.json().consents).toHaveLength(5);
    const audit = await rows(
      `select actor_id, after from audit_event
       where action = 'guest.consent_updated' and entity_id = $1
       order by created_at desc limit 1`,
      [guestId],
    );
    expect(audit[0]).toMatchObject({
      actor_id: USER_IDS.managerA,
      after: expect.objectContaining({
        channel: "sms",
        purpose: "marketing",
        granted: false,
      }),
    });
  });

  it("runs retention: anonymizes inactive and deletion-requested guests, honors legal hold, preserves fiscal/payment records, and purges expired exports", async () => {
    const owner = await tokenFor(EMAILS.ownerA, PASSWORDS.ownerA);
    const manager = await tokenFor(EMAILS.managerA, PASSWORDS.managerA);
    const asOf = "2027-04-01T12:00:00.000Z";

    // 1) Inactive guest with full history: closed check/payment/fiscal ref must survive.
    await pool.query(
      `insert into guest
         (id, tenant_id, name, phone, email, locale, vip, notes, created_at, updated_at)
       values ('gst_comp_inactive', $1, 'Inactif Vieux', '(514) 555-0171',
               'inactif.vieux@example.test', 'fr-CA', true, 'Note PII', '2024-01-01T12:00:00Z',
               '2024-01-01T12:00:00Z')`,
      [TENANT_A],
    );
    await pool.query(
      `insert into guest_consent (id, tenant_id, guest_id, channel, purpose, granted, source)
       values ('gcs_comp_inactive', $1, 'gst_comp_inactive', 'email', 'marketing', true, 'web')`,
      [TENANT_A],
    );
    await pool.query(
      `insert into guest_allergy (id, tenant_id, guest_id, allergen, severity)
       values ('gal_comp_inactive', $1, 'gst_comp_inactive', 'milk', 'moderate')`,
      [TENANT_A],
    );
    await pool.query(
      `insert into guest_tag (id, tenant_id, guest_id, tag)
       values ('gtg_comp_inactive', $1, 'gst_comp_inactive', 'ancien')`,
      [TENANT_A],
    );
    await pool.query(
      `insert into reservation
         (id, tenant_id, venue_id, guest_id, party_size, start_at, duration_min, status, source, notes)
       values ('res_comp_inactive', $1, $2, 'gst_comp_inactive', 2, '2025-03-01T23:00:00Z', 105,
               'completed', 'phone', 'Note réservation PII')`,
      [TENANT_A, VENUE_A1],
    );
    await pool.query(
      `insert into table_session
         (id, tenant_id, venue_id, table_id, guest_id, covers, status, opened_at, closed_at)
       values ('tss_comp_inactive', $1, $2, $3, 'gst_comp_inactive', 2, 'closed',
               '2025-03-01T23:05:00Z', '2025-03-02T00:45:00Z')`,
      [TENANT_A, VENUE_A1, TABLE],
    );
    await pool.query(
      `insert into "order"
         (id, tenant_id, venue_id, table_session_id, status, channel, opened_at, closed_at)
       values ('ord_comp_inactive', $1, $2, 'tss_comp_inactive', 'closed', 'dine_in',
               '2025-03-01T23:05:00Z', '2025-03-02T00:45:00Z')`,
      [TENANT_A, VENUE_A1],
    );
    await pool.query(
      `insert into "check"
         (id, tenant_id, venue_id, order_id, status, subtotal_cents, gst_cents, qst_cents,
          tax_cents, total_cents, closed_at)
       values ('chk_comp_inactive', $1, $2, 'ord_comp_inactive', 'closed', 5000, 250, 499, 749,
               5749, '2025-03-02T00:45:00Z')`,
      [TENANT_A, VENUE_A1],
    );
    await pool.query(
      `insert into payment
         (id, tenant_id, venue_id, check_id, provider, provider_ref, amount_cents, status)
       values ('pay_comp_inactive', $1, $2, 'chk_comp_inactive', 'cash', 'cash_comp_1', 5749,
               'approved')`,
      [TENANT_A, VENUE_A1],
    );
    await pool.query(
      `insert into fiscal_document
         (id, tenant_id, venue_id, provider, external_id, payload_hash, amount_cents)
       values ('fis_comp_inactive', $1, $2, 'lightspeed', 'ls_ext_comp_1', $3, 5749)`,
      [TENANT_A, VENUE_A1, "f".repeat(64)],
    );
    await pool.query(
      `insert into notification
         (id, tenant_id, venue_id, guest_id, channel, template, status, recipient, payload)
       values ('ntf_comp_inactive', $1, $2, 'gst_comp_inactive', 'email', 'reservation_confirmation',
               'delivered', 'inactif.vieux@example.test',
               '{"guest":"Inactif Vieux","email":"inactif.vieux@example.test"}'::jsonb)`,
      [TENANT_A, VENUE_A1],
    );
    await insertExpiredExport("gex_comp_inactive", "gst_comp_inactive", "a".repeat(64));

    // 2) Legal-hold inactive guest via API endpoint.
    const holdGuest = await createGuestViaApi(manager, {
      name: "Conservation Vieille",
      phone: "(514) 555-0172",
      email: "conservation.vieille@example.test",
    });
    await pool.query(
      "update guest set created_at = '2024-01-01T12:00:00Z', updated_at = '2024-01-01T12:00:00Z' where id = $1",
      [holdGuest.id],
    );
    const held = await call("POST", `/v1/venues/${VENUE_A1}/guests/${holdGuest.id}/legal-hold`, {
      token: manager,
      payload: { held: true, reason: "Litige fiscal" },
    });
    expect(held.statusCode, held.body).toBe(200);
    expect(held.json().guest).toMatchObject({
      legalHold: true,
      legalHoldReason: "Litige fiscal",
    });
    const blockedAnonymize = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/guests/${holdGuest.id}/anonymize`,
      { token: manager, payload: { confirm: true } },
    );
    expect(blockedAnonymize.statusCode).toBe(409);
    expect(blockedAnonymize.json().errors[0].code).toBe("legal_hold");
    const holdAudit = await rows(
      `select actor_id, after from audit_event
       where action = 'guest.legal_hold_changed' and entity_id = $1`,
      [holdGuest.id],
    );
    expect(holdAudit).toHaveLength(1);
    expect(holdAudit[0]).toMatchObject({
      actor_id: USER_IDS.managerA,
      after: expect.objectContaining({ legalHold: true, legalHoldReason: "Litige fiscal" }),
    });

    // 3) Deletion-requested guest with an open reservation: flagged, then deferred.
    const deletionGuest = await createGuestViaApi(manager, {
      name: "Suppression Ouverte",
      phone: "(514) 555-0173",
      email: "suppression.ouverte@example.test",
    });
    await pool.query(
      `insert into reservation
         (id, tenant_id, venue_id, guest_id, party_size, start_at, duration_min, status, source)
       values ('res_comp_deletion', $1, $2, $3, 2, '2027-03-25T23:00:00Z', 105, 'confirmed', 'phone')`,
      [TENANT_A, VENUE_A1, deletionGuest.id],
    );
    const flagged = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/guests/${deletionGuest.id}/anonymize`,
      { token: manager, payload: { confirm: true, reason: "Demande Loi 25" } },
    );
    expect(flagged.statusCode, flagged.body).toBe(200);
    expect(flagged.json().status).toBe("flagged");
    expect(flagged.json().deletionRequestedAt).toEqual(expect.any(String));

    // 4) Recent guest + expired export to prove active profile retention and export purge.
    const recent = await createGuestViaApi(manager, {
      name: "Récent Actif",
      phone: "(514) 555-0174",
      email: "recent.actif@example.test",
    });
    await pool.query(
      `insert into reservation
         (id, tenant_id, venue_id, guest_id, party_size, start_at, duration_min, status, source)
       values ('res_comp_recent', $1, $2, $3, 2, '2027-02-01T23:00:00Z', 105, 'completed', 'phone')`,
      [TENANT_A, VENUE_A1, recent.id],
    );
    await insertExpiredExport("gex_comp_recent", recent.id, "b".repeat(64));

    // Dry run reports work without mutating.
    const dryRun = await call("POST", `/v1/tenants/${TENANT_A}/compliance/retention/run`, {
      token: owner,
      payload: { dryRun: true, asOf },
    });
    expect(dryRun.statusCode, dryRun.body).toBe(200);
    expect(dryRun.json()).toMatchObject({
      runId: null,
      dryRun: true,
      summary: expect.objectContaining({
        anonymized: 1,
        inactive24Months: 1,
        skippedLegalHold: 1,
        skippedOpenActivity: 1,
        skippedActive: 1,
        expiredExportsDeleted: 0,
      }),
    });
    expect(
      (await rows("select anonymized_at from guest where id = 'gst_comp_inactive'"))[0]
        .anonymized_at,
    ).toBeNull();
    expect(await rows("select id from guest_export where id = 'gex_comp_recent'")).toHaveLength(1);
    expect(
      await rows(
        "select id from audit_event where action = 'compliance.retention_run' and tenant_id = $1",
        [TENANT_A],
      ),
    ).toHaveLength(0);

    // Actual run.
    const run = await call("POST", `/v1/tenants/${TENANT_A}/compliance/retention/run`, {
      token: owner,
      payload: { asOf },
    });
    expect(run.statusCode, run.body).toBe(200);
    const runBody = run.json();
    expect(runBody).toMatchObject({
      runId: expect.stringMatching(/^ret_/),
      tenantId: TENANT_A,
      dryRun: false,
      summary: {
        anonymized: 1,
        deletionRequested: 0,
        inactive24Months: 1,
        skippedLegalHold: 1,
        skippedOpenActivity: 1,
        skippedActive: 1,
        expiredExportsDeleted: 1,
      },
    });

    const inactiveRow = (
      await rows(
        `select name, phone, email, notes, vip, anonymized_at, legal_hold
         from guest where id = 'gst_comp_inactive'`,
      )
    )[0];
    expect(inactiveRow).toMatchObject({
      name: "Invité anonymisé",
      phone: null,
      email: null,
      notes: null,
      vip: false,
      legal_hold: false,
    });
    expect(inactiveRow.anonymized_at).not.toBeNull();
    expect(
      (
        await rows(
          "select count(*)::int as n from guest_consent where guest_id = 'gst_comp_inactive'",
        )
      )[0].n,
    ).toBe(0);
    expect(
      (
        await rows(
          "select count(*)::int as n from guest_allergy where guest_id = 'gst_comp_inactive'",
        )
      )[0].n,
    ).toBe(0);
    expect(
      (
        await rows("select count(*)::int as n from guest_tag where guest_id = 'gst_comp_inactive'")
      )[0].n,
    ).toBe(0);
    expect(
      await rows("select id from guest_export where guest_id = 'gst_comp_inactive'"),
    ).toHaveLength(0);
    expect(await rows("select id from guest_export where id = 'gex_comp_recent'")).toHaveLength(0);
    const notification = (
      await rows("select payload from notification where id = 'ntf_comp_inactive'")
    )[0];
    expect(notification.payload).toEqual({ redacted: true });
    const reservation = (
      await rows("select guest_id, notes from reservation where id = 'res_comp_inactive'")
    )[0];
    expect(reservation).toEqual({ guest_id: "gst_comp_inactive", notes: null });
    const check = (
      await rows("select status, total_cents from \"check\" where id = 'chk_comp_inactive'")
    )[0];
    expect(check).toEqual({ status: "closed", total_cents: 5749 });
    expect(
      (await rows("select amount_cents, status from payment where id = 'pay_comp_inactive'"))[0],
    ).toEqual({ amount_cents: 5749, status: "approved" });
    expect(
      (await rows("select amount_cents from fiscal_document where id = 'fis_comp_inactive'"))[0],
    ).toEqual({ amount_cents: 5749 });
    expect(
      (await rows("select id from table_session where id = 'tss_comp_inactive'"))[0],
    ).toBeTruthy();

    // Legal hold and active/recent guests were untouched.
    expect(
      (await rows("select anonymized_at, legal_hold from guest where id = $1", [holdGuest.id]))[0],
    ).toMatchObject({ anonymized_at: null, legal_hold: true });
    expect(
      (await rows("select anonymized_at, email from guest where id = $1", [recent.id]))[0],
    ).toMatchObject({ anonymized_at: null, email: "recent.actif@example.test" });
    expect(
      (await rows("select guest_id from reservation where id = 'res_comp_deletion'"))[0].guest_id,
    ).toBe(deletionGuest.id);

    // Audits are PII-free and record source/run/reason and preserved records.
    const retentionAudits = await rows(
      `select actor_id, after from audit_event
       where action = 'compliance.retention_run' and tenant_id = $1`,
      [TENANT_A],
    );
    expect(retentionAudits).toHaveLength(1);
    expect(retentionAudits[0]).toMatchObject({
      actor_id: USER_IDS.ownerA,
      after: expect.objectContaining({
        runId: runBody.runId,
        anonymized: 1,
        skippedLegalHold: 1,
        skippedOpenActivity: 1,
        skippedActive: 1,
        expiredExportsDeleted: 1,
      }),
    });
    expect(JSON.stringify(retentionAudits[0])).not.toContain("inactif.vieux@example.test");
    expect(JSON.stringify(retentionAudits[0])).not.toContain("Inactif Vieux");
    const anonAudits = await rows(
      `select actor_id, after from audit_event
       where action = 'guest.anonymized' and entity_id = 'gst_comp_inactive'`,
    );
    expect(anonAudits).toHaveLength(1);
    expect(anonAudits[0]).toMatchObject({
      actor_id: USER_IDS.ownerA,
      after: expect.objectContaining({
        anonymized: true,
        reason: "inactive_24_months",
        source: "retention_job",
        retentionRunId: runBody.runId,
        previousDeletionRequest: false,
        preservedReservations: 1,
        preservedSessions: 1,
        preservedClosedChecks: 1,
      }),
    });
    expect(JSON.stringify(anonAudits[0])).not.toContain("inactif.vieux@example.test");

    // Once the deletion-requested guest's open reservation is cancelled, the next run anonymizes them.
    await pool.query("update reservation set status = 'cancelled' where id = 'res_comp_deletion'");
    const secondRun = await call("POST", `/v1/tenants/${TENANT_A}/compliance/retention/run`, {
      token: owner,
      payload: { asOf },
    });
    expect(secondRun.statusCode, secondRun.body).toBe(200);
    expect(secondRun.json().summary).toMatchObject({
      anonymized: 1,
      deletionRequested: 1,
      inactive24Months: 0,
      skippedLegalHold: 1,
      skippedActive: 1,
      expiredExportsDeleted: 0,
    });
    const deletionRow = (
      await rows(
        "select name, email, anonymized_at, deletion_requested_at from guest where id = $1",
        [deletionGuest.id],
      )
    )[0];
    expect(deletionRow).toMatchObject({
      name: "Invité anonymisé",
      email: null,
      deletion_requested_at: null,
    });
    expect(deletionRow.anonymized_at).not.toBeNull();
    const deletionAudit = (
      await rows(
        `select after from audit_event
         where action = 'guest.anonymized' and entity_id = $1 order by created_at desc limit 1`,
        [deletionGuest.id],
      )
    )[0];
    expect(deletionAudit.after).toMatchObject({
      reason: "deletion_requested",
      source: "retention_job",
      previousDeletionRequest: true,
    });

    // Idempotent third run does nothing further.
    const thirdRun = await call("POST", `/v1/tenants/${TENANT_A}/compliance/retention/run`, {
      token: owner,
      payload: { asOf },
    });
    expect(thirdRun.json().summary).toMatchObject({
      anonymized: 0,
      skippedLegalHold: 1,
      skippedActive: 1,
      skippedOpenActivity: 0,
    });
  });

  it("lets the retention scheduler process tenants without an actor and audits it as scheduled", async () => {
    await pool.query(
      `insert into guest
         (id, tenant_id, name, phone, email, created_at, updated_at)
       values ('gst_comp_scheduler', $1, 'Planifié Ancien', '(514) 555-0181',
               'planifie.ancien@example.test', '2024-01-01T12:00:00Z', '2024-01-01T12:00:00Z')`,
      [TENANT_A],
    );
    const compliance = app.get(ComplianceService);
    await compliance.runScheduledRetention([TENANT_A]);
    const row = (
      await rows("select name, email, anonymized_at from guest where id = 'gst_comp_scheduler'")
    )[0];
    expect(row).toMatchObject({ name: "Invité anonymisé", email: null });
    expect(row.anonymized_at).not.toBeNull();
    const audit = (
      await rows(
        `select actor_id, after from audit_event
         where action = 'guest.anonymized' and entity_id = 'gst_comp_scheduler'`,
      )
    )[0];
    expect(audit.actor_id).toBeNull();
    expect(audit.after).toMatchObject({
      source: "retention_scheduler",
      reason: "inactive_24_months",
    });
    const runAudit = (
      await rows(
        `select actor_id, after from audit_event
         where action = 'compliance.retention_run' and tenant_id = $1
         order by created_at desc limit 1`,
        [TENANT_A],
      )
    )[0];
    expect(runAudit.actor_id).toBeNull();
    expect(runAudit.after).toMatchObject({ scheduled: true, anonymized: 1 });
  });
});
