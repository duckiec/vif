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
  VENUE_A1,
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
let app;

const TRAINING = "tst_ven_a1_training";
const FLOOR = "flr_tr_salle";
const SECTION = "sec_tr_a";
const TABLE = (label) => `tbl_tr_${label.toLowerCase()}`;

async function setupTrainingFixture() {
  await pool.query(
    `insert into venue (id, tenant_id, name, slug, address, timezone, tax_profile)
     values ($1, $2, 'Test Venue A1 - Formation', 'test-venue-a1-formation',
             '100 Rue Test, Montréal (Québec) H2X 1A1', 'America/Toronto',
             '{"gstRate":5,"qstRate":9.975}'::jsonb)`,
    [TRAINING, TENANT_A],
  );
  await pool.query(
    `insert into feature_flag (id, tenant_id, key, enabled, rules)
     values ('flag_t_a_training', $1, 'training_mode', false, $2::jsonb)`,
    [TENANT_A, JSON.stringify({ venues: { [TRAINING]: true } })],
  );
  await pool.query(
    `insert into membership (id, user_id, tenant_id, venue_id, role)
     values ('mem_t_host_a_training', 'usr_t_host_a', $1, $2, 'host'),
            ('mem_t_server_a_training', 'usr_t_server_a', $1, $2, 'server'),
            ('mem_t_kitchen_a_training', 'usr_t_kitchen_a', $1, $2, 'kitchen')`,
    [TENANT_A, TRAINING],
  );
  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ($1, $2, $3, 'Salle', 1200, 800, 1, 'published', now())`,
    [FLOOR, TENANT_A, TRAINING],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ($1, $2, $3, $4, 'A', 'Façade', 'amber', 1)`,
    [SECTION, TENANT_A, TRAINING, FLOOR],
  );
  const tables = [
    ["D01", 2, "round"],
    ["D04", 4, "square"],
    ["D07", 2, "square"],
    ["D13", 6, "rect"],
    ["PAT02", 4, "square"],
    ["B01", 4, "high-top"],
  ];
  for (const [label, seats, shape] of tables) {
    await pool.query(
      `insert into "table"
         (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h,
          joinable, accessible, status)
       values ($1, $2, $3, $4, $5, $6, $7, $8, 60, 60, 96, 72, false, false, 'available')`,
      [TABLE(label), TENANT_A, TRAINING, FLOOR, SECTION, label, seats, shape],
    );
  }
  await pool.query(
    `insert into station (id, tenant_id, venue_id, name, sort_order)
     values ('stn_tst_tr_chaud', $1, $2, 'chaud', 1),
            ('stn_tst_tr_grill', $1, $2, 'grill', 2),
            ('stn_tst_tr_bar', $1, $2, 'bar', 3),
            ('stn_tst_tr_garde', $1, $2, 'garde-manger', 4)`,
    [TENANT_A, TRAINING],
  );
  await pool.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ('menu_tr_diner', $1, $2, 'Dîner', 'fr-CA', 1, 'published', now())`,
    [TENANT_A, TRAINING],
  );
  await pool.query(
    `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
     values ('cat_tr_plats', $1, $2, 'menu_tr_diner', 'Plats principaux', 'Mains', 1),
            ('cat_tr_boissons', $1, $2, 'menu_tr_diner', 'Boissons', 'Drinks', 2),
            ('cat_tr_desserts', $1, $2, 'menu_tr_diner', 'Desserts', 'Desserts', 3)`,
    [TENANT_A, TRAINING],
  );
  await pool.query(
    `insert into menu_item
       (id, tenant_id, venue_id, category_id, name_fr, name_en, price_cents, cost_cents,
        station_id, sort_order, metadata)
     values
       ('mit_tr_boeuf', $1, $2, 'cat_tr_plats', 'Bœuf braisé', 'Braised beef', 3200, 900,
        'stn_tst_tr_chaud', 1, '{"kind":"food"}'::jsonb),
       ('mit_tr_saumon', $1, $2, 'cat_tr_plats', 'Saumon grillé', 'Grilled salmon', 3400, 1100,
        'stn_tst_tr_grill', 2, '{"kind":"food"}'::jsonb),
       ('mit_tr_cocktail', $1, $2, 'cat_tr_boissons', 'Orme Spritz', 'Orme Spritz', 1600, 400,
        'stn_tst_tr_bar', 1, '{"kind":"food"}'::jsonb),
       ('mit_tr_dessert', $1, $2, 'cat_tr_desserts', 'Tarte au sucre', 'Sugar pie', 1200, 300,
        'stn_tst_tr_garde', 1, '{"kind":"food"}'::jsonb)`,
    [TENANT_A, TRAINING],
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

async function liveCounts() {
  const result = await rows(
    `select
       (select count(*)::int from reservation where venue_id = $1) as reservations,
       (select count(*)::int from waitlist_entry where venue_id = $1) as waitlist,
       (select count(*)::int from table_session where venue_id = $1) as sessions,
       (select count(*)::int from "check" where venue_id = $1) as checks,
       (select count(*)::int from notification where venue_id = $1) as notifications,
       (select count(*)::int from kds_ticket where venue_id = $1) as tickets,
       (select count(*)::int from payment where venue_id = $1) as payments`,
    [VENUE_A1],
  );
  return result[0];
}

async function trainingCounts() {
  const result = await rows(
    `select
       (select count(*)::int from reservation where venue_id = $1) as reservations,
       (select count(*)::int from waitlist_entry where venue_id = $1) as waitlist,
       (select count(*)::int from table_session where venue_id = $1) as sessions,
       (select count(*)::int from "order" where venue_id = $1) as orders,
       (select count(*)::int from "check" where venue_id = $1) as checks,
       (select count(*)::int from order_item where venue_id = $1) as items,
       (select count(*)::int from kds_ticket where venue_id = $1) as tickets,
       (select count(*)::int from notification where venue_id = $1) as notifications`,
    [TRAINING],
  );
  return result[0];
}

beforeAll(async () => {
  await runMigrations(appDb);
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

beforeEach(async () => {
  await installFixtures(pool);
  await setupTrainingFixture();
  // A live operational row that training reset must never touch.
  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ('flr_live_training_test', $1, $2, 'Salle', 1200, 800, 1, 'published', now())`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ('sec_live_training_test', $1, $2, 'flr_live_training_test', 'A', 'Façade', 'amber', 1)`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into "table"
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h, status)
     values ('tbl_live_training_test', $1, $2, 'flr_live_training_test', 'sec_live_training_test',
             'D01', 2, 'round', 60, 60, 80, 80, 'available')`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into reservation
       (id, tenant_id, venue_id, party_size, start_at, duration_min, status, source, public_code)
     values ('res_live_training_test', $1, $2, 2, now() + interval '2 hours', 80, 'confirmed',
             'phone', 'VIF-LIVE-1')`,
    [TENANT_A, VENUE_A1],
  );
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("training mode and demo reset (STEP-028, requires `pnpm dev:infra`)", () => {
  it("exposes the training flag per venue, role-based onboarding paths, and resets only the training venue into deterministic demo state", async () => {
    const owner = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const host = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const server = await loginToken(EMAILS.serverA, PASSWORDS.serverA);
    const ownerB = await loginToken(EMAILS.ownerB, PASSWORDS.ownerB);

    const ownerMe = await call("GET", "/v1/me", { token: owner });
    expect(ownerMe.statusCode, ownerMe.body).toBe(200);
    const ownerVenues = ownerMe.json().venues;
    expect(ownerVenues.find((venue) => venue.id === VENUE_A1)).toMatchObject({ training: false });
    expect(ownerVenues.find((venue) => venue.id === TRAINING)).toMatchObject({
      name: "Test Venue A1 - Formation",
      training: true,
    });
    const hostMe = await call("GET", "/v1/me", { token: host });
    expect(
      hostMe
        .json()
        .venues.map((venue) => venue.id)
        .sort(),
    ).toEqual([TRAINING, VENUE_A1].sort());
    expect(hostMe.json().venues.find((venue) => venue.id === TRAINING)).toMatchObject({
      training: true,
    });

    const ownerStatus = await call("GET", `/v1/venues/${TRAINING}/training`, { token: owner });
    expect(ownerStatus.statusCode, ownerStatus.body).toBe(200);
    expect(ownerStatus.json()).toMatchObject({
      venueId: TRAINING,
      isTraining: true,
      canReset: true,
      totalMinutes: 22,
      budgetMinutes: 30,
      demo: { reservations: 0, waitlistWaiting: 0, openSessions: 0, openChecks: 0 },
    });
    expect(ownerStatus.json().steps.map((step) => step.id)).toEqual([
      "host",
      "seat",
      "order",
      "kds",
      "pay",
    ]);

    const hostStatus = await call("GET", `/v1/venues/${TRAINING}/training`, { token: host });
    expect(hostStatus.statusCode, hostStatus.body).toBe(200);
    expect(hostStatus.json().steps.map((step) => step.id)).toEqual(["host", "seat"]);
    expect(hostStatus.json().totalMinutes).toBe(7);
    expect(hostStatus.json().canReset).toBe(true);

    const serverStatus = await call("GET", `/v1/venues/${TRAINING}/training`, { token: server });
    expect(serverStatus.statusCode, serverStatus.body).toBe(200);
    expect(serverStatus.json().steps.map((step) => step.id)).toEqual(["seat", "order", "pay"]);
    expect(serverStatus.json().totalMinutes).toBe(14);

    const liveStatus = await call("GET", `/v1/venues/${VENUE_A1}/training`, { token: owner });
    expect(liveStatus.statusCode, liveStatus.body).toBe(200);
    expect(liveStatus.json()).toMatchObject({ isTraining: false, canReset: false, demo: null });

    // Live venue reset is rejected and never deletes production rows.
    const liveBefore = await liveCounts();
    const liveReset = await call("POST", `/v1/venues/${VENUE_A1}/training/reset`, {
      token: owner,
      payload: {},
    });
    expect(liveReset.statusCode).toBe(409);
    expect(liveReset.json().errors[0].code).toBe("not_training_venue");
    expect(await liveCounts()).toEqual(liveBefore);

    // Server cannot reset; host (allowed by the RBAC matrix) and owner can.
    const serverReset = await call("POST", `/v1/venues/${TRAINING}/training/reset`, {
      token: server,
      payload: {},
    });
    expect(serverReset.statusCode).toBe(403);

    const reset = await call("POST", `/v1/venues/${TRAINING}/training/reset`, {
      token: owner,
      payload: {},
    });
    expect(reset.statusCode, reset.body).toBe(200);
    expect(reset.json()).toMatchObject({
      isTraining: true,
      summary: {
        reservations: 4,
        waitlist: 3,
        openSessions: 5,
        openChecks: 5,
        kdsTickets: expect.any(Number),
      },
    });
    const resetBody = reset.json();
    expect(resetBody.summary.openTables.slice().sort()).toEqual([
      "B01",
      "D04",
      "D07",
      "D13",
      "PAT02",
    ]);
    expect(resetBody.summary.orderItems).toBeGreaterThanOrEqual(10);
    expect(resetBody.summary.kdsTickets).toBeGreaterThanOrEqual(5);
    expect(resetBody.demo).toMatchObject({
      reservations: 4,
      waitlistWaiting: 2,
      waitlistTotal: 3,
      openSessions: 5,
      openChecks: 5,
      openTables: expect.arrayContaining(["D04", "D07", "D13", "PAT02", "B01"]),
    });

    const counts = await trainingCounts();
    expect(counts).toMatchObject({
      reservations: 4,
      waitlist: 3,
      sessions: 5,
      orders: 5,
      checks: 5,
      tickets: resetBody.summary.kdsTickets,
      notifications: 0,
    });
    const statuses = await rows(
      `select label, status from "table" where venue_id = $1 order by label asc`,
      [TRAINING],
    );
    expect(statuses).toContainEqual({ label: "PAT02", status: "bill" });
    expect(statuses).toContainEqual({ label: "D04", status: "seated" });
    expect(statuses).toContainEqual({ label: "D01", status: "available" });
    const openCheckRows = await rows(
      `select status, subtotal_cents, tax_cents, total_cents from "check" where venue_id = $1`,
      [TRAINING],
    );
    expect(openCheckRows).toHaveLength(5);
    for (const check of openCheckRows) {
      expect(check.status).toBe("open");
      expect(check.subtotal_cents).toBeGreaterThan(0);
      expect(check.total_cents).toBe(check.subtotal_cents + check.tax_cents);
    }
    const demoTerminal = await rows(
      `select terminal_id, status, health from payment_terminal where venue_id = $1`,
      [TRAINING],
    );
    expect(demoTerminal).toEqual([
      { terminal_id: "training-1", status: "paired", health: "healthy" },
    ]);
    const demoConnection = await rows(
      `select provider, status, credentials_ref from integration_connection where venue_id = $1`,
      [TRAINING],
    );
    expect(demoConnection).toEqual([
      {
        provider: "moneris",
        status: "connected",
        credentials_ref: "vault://local-sandbox/moneris",
      },
    ]);

    // Host board and KDS receive the reset demo state.
    const board = await call("GET", `/v1/venues/${TRAINING}/host-board`, { token: host });
    expect(board.statusCode, board.body).toBe(200);
    expect(board.json().reservations.length).toBe(3);
    expect(board.json().waitlist.length).toBe(2);
    expect(
      board
        .json()
        .floors.flatMap((floor) => floor.tables)
        .filter((table) => table.session).length,
    ).toBe(5);
    const kds = await call("GET", `/v1/venues/${TRAINING}/kds/tickets`, { token: owner });
    expect(kds.statusCode, kds.body).toBe(200);
    expect(kds.json().tickets.length).toBeGreaterThanOrEqual(5);
    expect(kds.json().tickets.every((ticket) => ticket.status === "fired")).toBe(true);

    // Mutating training data then resetting restores the exact demo state;
    // the live venue remains untouched.
    const liveBeforeSecondReset = await liveCounts();
    await pool.query(
      `insert into reservation
         (id, tenant_id, venue_id, party_size, start_at, duration_min, status, source, public_code)
       values ('res_tr_extra', $1, $2, 2, now(), 80, 'confirmed', 'phone', 'VIF-TR-EXTRA')`,
      [TENANT_A, TRAINING],
    );
    await pool.query(`update "table" set status = 'blocked' where id = $1`, [TABLE("D04")]);
    await pool.query(`delete from kds_ticket where venue_id = $1`, [TRAINING]);
    const hostReset = await call("POST", `/v1/venues/${TRAINING}/training/reset`, {
      token: host,
      payload: {},
    });
    expect(hostReset.statusCode, hostReset.body).toBe(200);
    expect(await trainingCounts()).toEqual(counts);
    expect(await liveCounts()).toEqual(liveBeforeSecondReset);
    expect(
      (
        await rows(
          "select action from audit_event where venue_id = $1 and action = 'training.reset'",
          [TRAINING],
        )
      ).length,
    ).toBeGreaterThanOrEqual(2);

    // Cross-tenant access is denied.
    expect(
      (await call("GET", `/v1/venues/${TRAINING}/training`, { token: ownerB })).statusCode,
    ).toBe(403);
    expect(
      (
        await call("POST", `/v1/venues/${TRAINING}/training/reset`, {
          token: ownerB,
          payload: {},
        })
      ).statusCode,
    ).toBe(403);
  });

  it("simulates SMS/email in training without provider connections and allows sandbox payment practice on the demo checks", async () => {
    const owner = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const host = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const server = await loginToken(EMAILS.serverA, PASSWORDS.serverA);

    const reset = await call("POST", `/v1/venues/${TRAINING}/training/reset`, {
      token: owner,
      payload: {},
    });
    expect(reset.statusCode, reset.body).toBe(200);

    const created = await call("POST", `/v1/venues/${TRAINING}/reservations`, {
      token: host,
      payload: {
        guestName: "Client Formation",
        phone: "(514) 555-0461",
        email: "formation.client@example.test",
        locale: "fr-CA",
        partySize: 2,
        date: "2027-04-02",
        time: "19:00",
        tableId: TABLE("D01"),
      },
    });
    expect(created.statusCode, created.body).toBe(201);
    const guestId = created.json().guest.id;
    const simulated = await rows(
      `select channel, status, provider_ref, payload
       from notification where guest_id = $1 and template = 'reservation_confirmation'
       order by channel`,
      [guestId],
    );
    expect(simulated.map((row) => row.channel)).toEqual(["email", "sms"]);
    for (const row of simulated) {
      expect(row.status).toBe("delivered");
      expect(row.provider_ref).toMatch(/^training_sim_/);
      expect(row.payload.simulated).toBe(true);
      expect(row.payload.locale).toBe("fr-CA");
    }
    const providerConnections = await rows(
      `select provider from integration_connection
       where venue_id = $1 and provider in ('twilio', 'postmark')`,
      [TRAINING],
    );
    expect(providerConnections).toEqual([]);
    const simulatedEvents = await rows(
      `select event_type, status from notification_delivery_event
       where venue_id = $1 and event_type = 'training_simulated'`,
      [TRAINING],
    );
    expect(simulatedEvents.length).toBe(2);

    // Payment practice uses the Moneris sandbox contract fake on the B01 bill tab.
    const checks = await rows(
      `select id, total_cents from "check" where venue_id = $1 order by id asc`,
      [TRAINING],
    );
    const targetCheck = checks[0];
    expect(targetCheck.total_cents).toBeGreaterThan(0);
    const intent = await call("POST", `/v1/venues/${TRAINING}/payments/intent`, {
      token: server,
      headers: { "idempotency-key": "training-pay-demo-0001" },
      payload: {
        checkId: targetCheck.id,
        amountCents: targetCheck.total_cents,
        tipCents: 0,
        terminalId: "training-1",
      },
    });
    expect(intent.statusCode, intent.body).toBe(200);
    expect(intent.json()).toMatchObject({
      status: "approved",
      amountCents: targetCheck.total_cents,
    });
    expect(intent.json().providerRef).toMatch(/^mon_sbx_/);
    const paymentRows = await rows(
      "select provider, provider_ref, status from payment where venue_id = $1",
      [TRAINING],
    );
    expect(paymentRows).toHaveLength(1);
    expect(paymentRows[0]).toMatchObject({
      provider: "moneris",
      provider_ref: intent.json().providerRef,
      status: "approved",
    });
    // No real payment/token rows were created on the live venue by training practice.
    const liveIntegrations = await rows(
      `select count(*)::int as count from integration_connection where venue_id = $1`,
      [VENUE_A1],
    );
    expect(liveIntegrations[0].count).toBe(0);
  });
});
