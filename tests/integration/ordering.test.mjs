import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, loadRootEnv } from "../../apps/api/dist/index.js";
import {
  createDb,
  createPool,
  resolveDatabaseConfig,
  runMigrations,
} from "../../packages/db/dist/index.js";
import {
  APPROVAL_PINS,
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
let app;

const FLOOR = "flr_ord_salle";
const SECTION = "sec_ord_a";
const TABLE = "tbl_ord_d02";
const SESSION = "tses_ord_1";
const ORDER = "ord_ord_1";
const CHECK = "chk_ord_1";
const GUEST = "gst_ord_camille";
const STATION_CHAUD = "stn_ord_chaud";
const STATION_BAR = "stn_ord_bar";
const ITEM = {
  poulet: "mit_ord_poulet",
  saumon: "mit_ord_saumon",
  burger: "mit_ord_burger",
  frites: "mit_ord_frites",
  cocktail: "mit_ord_cocktail",
  unavailable: "mit_ord_unavailable",
  archived: "mit_ord_archived",
  draft: "mit_ord_draft",
  soldOut: "mit_ord_86",
};
const MODIFIER = {
  cuissonGroup: "mgr_ord_cuisson",
  ajoutsGroup: "mgr_ord_ajouts",
  saignant: "mop_ord_saignant",
  bienCuit: "mop_ord_bien_cuit",
  bacon: "mop_ord_bacon",
  cheddar: "mop_ord_cheddar",
};

async function rows(sql, values = []) {
  return (await pool.query(sql, values)).rows;
}

async function login(email, password) {
  const response = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    payload: { email, password },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json().token;
}

async function call(method, url, options = {}) {
  const headers = {};
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  if (options.idempotencyKey) {
    headers["idempotency-key"] = options.idempotencyKey;
  }
  if (options.headers) {
    Object.assign(headers, options.headers);
  }
  return app.inject({
    method,
    url,
    headers,
    ...(options.payload !== undefined ? { payload: options.payload } : {}),
  });
}

function sendUrl() {
  return `/v1/venues/${VENUE_A1}/ordering/send`;
}

function line(overrides = {}) {
  return {
    menuItemId: ITEM.poulet,
    seat: 2,
    course: "main",
    qty: 1,
    modifierOptionIds: [],
    ...overrides,
  };
}

async function setupOrderingFixture() {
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
     values ($1, $2, $3, $4, $5, 'D02', 4, 'square', 60, 60, 96, 72, 'seated')`,
    [TABLE, TENANT_A, VENUE_A1, FLOOR, SECTION],
  );
  await pool.query(
    `insert into station (id, tenant_id, venue_id, name, sort_order)
     values ($1, $3, $4, 'chaud', 1), ($2, $3, $4, 'bar', 2)`,
    [STATION_CHAUD, STATION_BAR, TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ('menu_ord_diner_v1', $1, $2, 'Dîner', 'fr-CA', 1, 'published', now()),
            ('menu_ord_diner_v2', $1, $2, 'Dîner', 'fr-CA', 2, 'draft', null)`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
     values ('cat_ord_plats', $1, $2, 'menu_ord_diner_v1', 'Plats principaux', 'Mains', 1),
            ('cat_ord_boissons', $1, $2, 'menu_ord_diner_v1', 'Boissons', 'Drinks', 2),
            ('cat_ord_draft', $1, $2, 'menu_ord_diner_v2', 'Brouillon', 'Draft', 1)`,
    [TENANT_A, VENUE_A1],
  );
  const items = [
    [
      ITEM.poulet,
      "cat_ord_plats",
      "Poulet rôti",
      "Roast chicken",
      2800,
      "[]",
      "true",
      STATION_CHAUD,
      '{"kind":"food","food":true}',
      null,
    ],
    [
      ITEM.saumon,
      "cat_ord_plats",
      "Saumon poêlé",
      "Pan-seared salmon",
      3400,
      '["fish"]',
      "true",
      STATION_CHAUD,
      '{"kind":"food","food":true}',
      null,
    ],
    [
      ITEM.burger,
      "cat_ord_plats",
      "Burger Orme",
      "Orme burger",
      2200,
      '["wheat","eggs","milk","sesame"]',
      "true",
      STATION_CHAUD,
      '{"kind":"food","food":true}',
      null,
    ],
    [
      ITEM.frites,
      "cat_ord_plats",
      "Frites maison",
      "House fries",
      900,
      "[]",
      "true",
      STATION_CHAUD,
      '{"kind":"food","food":true}',
      null,
    ],
    [
      ITEM.cocktail,
      "cat_ord_boissons",
      "Cocktail du jour",
      "Daily cocktail",
      1400,
      "[]",
      "true",
      STATION_BAR,
      '{"kind":"cocktail"}',
      null,
    ],
    [
      ITEM.unavailable,
      "cat_ord_plats",
      "Plat retiré",
      "Unavailable dish",
      1900,
      "[]",
      "false",
      STATION_CHAUD,
      '{"kind":"food"}',
      null,
    ],
    [
      ITEM.archived,
      "cat_ord_plats",
      "Plat archivé",
      "Archived dish",
      1800,
      "[]",
      "true",
      STATION_CHAUD,
      '{"kind":"food"}',
      "now()",
    ],
    [
      ITEM.draft,
      "cat_ord_draft",
      "Plat brouillon",
      "Draft dish",
      2100,
      "[]",
      "true",
      STATION_CHAUD,
      '{"kind":"food"}',
      null,
    ],
    [
      ITEM.soldOut,
      "cat_ord_plats",
      "Tartare épuisé",
      "Sold out tartare",
      2100,
      "[]",
      "true",
      STATION_CHAUD,
      '{"kind":"food"}',
      null,
    ],
  ];
  for (const [
    id,
    categoryId,
    nameFr,
    nameEn,
    priceCents,
    allergens,
    available,
    stationId,
    metadata,
    deletedAt,
  ] of items) {
    await pool.query(
      `insert into menu_item
         (id, tenant_id, venue_id, category_id, name_fr, name_en, description_fr, description_en,
          price_cents, cost_cents, tax_class, allergens, dietary, available, station_id, metadata,
          sort_order, deleted_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 500, $12, $10::jsonb, '[]'::jsonb, $11, $13, $14::jsonb, 1, ${deletedAt ?? "null"})`,
      [
        id,
        TENANT_A,
        VENUE_A1,
        categoryId,
        nameFr,
        nameEn,
        `${nameFr}.`,
        `${nameEn}.`,
        priceCents,
        allergens,
        available === "true",
        categoryId === "cat_ord_boissons" ? "beverage" : "prepared_food",
        stationId,
        metadata,
      ],
    );
  }
  await pool.query(
    `insert into modifier_group
       (id, tenant_id, venue_id, menu_item_id, name_fr, name_en, "min", "max", required, sort_order)
     values
       ($1, $3, $4, $5, 'Cuisson', 'Doneness', 1, 1, true, 1),
       ($2, $3, $4, $5, 'Ajouts', 'Add-ons', 0, 1, false, 2)`,
    [MODIFIER.cuissonGroup, MODIFIER.ajoutsGroup, TENANT_A, VENUE_A1, ITEM.burger],
  );
  await pool.query(
    `insert into modifier_option
       (id, tenant_id, venue_id, group_id, name_fr, name_en, price_delta_cents, allergens, sort_order)
     values
       ($1, $5, $6, $2, 'Saignant', 'Rare', 0, '[]'::jsonb, 1),
       ($3, $5, $6, $2, 'Bien cuit', 'Well done', 0, '[]'::jsonb, 2),
       ($4, $5, $6, $7, 'Bacon', 'Bacon', 300, '["sulphites"]'::jsonb, 1),
       ($8, $5, $6, $7, 'Cheddar', 'Cheddar', 200, '["milk"]'::jsonb, 2)`,
    [
      MODIFIER.saignant,
      MODIFIER.cuissonGroup,
      MODIFIER.bienCuit,
      MODIFIER.bacon,
      TENANT_A,
      VENUE_A1,
      MODIFIER.ajoutsGroup,
      MODIFIER.cheddar,
    ],
  );
  await pool.query(
    `insert into item_86 (id, tenant_id, venue_id, menu_item_id, reason, actor_id)
     values ('i86_ord_tartare', $1, $2, $3, 'Rupture', $4)`,
    [TENANT_A, VENUE_A1, ITEM.soldOut, USER_IDS.managerA],
  );
  await pool.query(
    `insert into guest (id, tenant_id, name, phone, email)
     values ($1, $2, 'Camille Tremblay', '+15145550901', 'camille.ordering@example.test')`,
    [GUEST, TENANT_A],
  );
  await pool.query(
    `insert into guest_allergy (id, tenant_id, guest_id, allergen, severity)
     values ('gal_ord_fish', $1, $2, 'fish', 'severe'),
            ('gal_ord_milk', $1, $2, 'milk', 'mild')`,
    [TENANT_A, GUEST],
  );
  await pool.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, guest_id, covers, server_id, status)
     values ($1, $2, $3, $4, $5, 3, $6, 'open')`,
    [SESSION, TENANT_A, VENUE_A1, TABLE, GUEST, USER_IDS.serverA],
  );
  await pool.query(
    `insert into "order" (id, tenant_id, venue_id, table_session_id, server_id, status, channel)
     values ($1, $2, $3, $4, $5, 'open', 'dine_in')`,
    [ORDER, TENANT_A, VENUE_A1, SESSION, USER_IDS.serverA],
  );
  await pool.query(
    `insert into "check" (id, tenant_id, venue_id, order_id, status)
     values ($1, $2, $3, $4, 'open')`,
    [CHECK, TENANT_A, VENUE_A1, ORDER],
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
  await setupOrderingFixture();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("server ordering API (STEP-015, requires `pnpm dev:infra`)", () => {
  it("serves the ordering snapshot with open tables, published menu, modifiers, allergens, and 86 flags while enforcing auth/RBAC", async () => {
    const anonymous = await call("GET", `/v1/venues/${VENUE_A1}/ordering`);
    expect(anonymous.statusCode).toBe(401);

    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
    const hostToken = await login(EMAILS.hostA, PASSWORDS.hostA);
    const hostDenied = await call("GET", `/v1/venues/${VENUE_A1}/ordering`, { token: hostToken });
    expect(hostDenied.statusCode).toBe(403);

    const response = await call("GET", `/v1/venues/${VENUE_A1}/ordering`, { token: serverToken });
    expect(response.statusCode, response.body).toBe(200);
    const snapshot = response.json();
    expect(snapshot.venue).toMatchObject({ id: VENUE_A1, timezone: "America/Toronto" });
    expect(Number.isNaN(Date.parse(snapshot.serverTime))).toBe(false);
    expect(snapshot.tables).toHaveLength(1);
    expect(snapshot.tables[0]).toMatchObject({
      sessionId: SESSION,
      tableId: TABLE,
      tableLabel: "D02",
      covers: 3,
      guestName: "Camille Tremblay",
      orderId: ORDER,
      checkId: CHECK,
    });
    expect(snapshot.tables[0].allergies).toEqual(
      expect.arrayContaining([
        { allergen: "fish", severity: "severe" },
        { allergen: "milk", severity: "mild" },
      ]),
    );
    expect(snapshot.menu.menus.map((menu) => menu.id)).toEqual(["menu_ord_diner_v1"]);
    const allItems = snapshot.menu.categories.flatMap((category) => category.items);
    const itemIds = allItems.map((item) => item.id);
    expect(itemIds).not.toContain(ITEM.draft);
    expect(itemIds).not.toContain(ITEM.archived);
    expect(itemIds).toContain(ITEM.poulet);
    expect(itemIds).toContain(ITEM.cocktail);
    expect(snapshot.items86).toContain(ITEM.soldOut);

    const poulet = allItems.find((item) => item.id === ITEM.poulet);
    expect(poulet).toMatchObject({
      nameFr: "Poulet rôti",
      nameEn: "Roast chicken",
      priceCents: 2800,
      defaultCourse: "main",
      is86: false,
      available: true,
    });
    const cocktail = allItems.find((item) => item.id === ITEM.cocktail);
    expect(cocktail.defaultCourse).toBe("drink");
    const soldOut = allItems.find((item) => item.id === ITEM.soldOut);
    expect(soldOut.is86).toBe(true);
    const burger = allItems.find((item) => item.id === ITEM.burger);
    expect(burger.modifierGroups).toHaveLength(2);
    expect(burger.modifierGroups[0]).toMatchObject({
      id: MODIFIER.cuissonGroup,
      required: true,
      min: 1,
      max: 1,
    });
    expect(burger.modifierGroups[0].options.map((option) => option.id)).toEqual([
      MODIFIER.saignant,
      MODIFIER.bienCuit,
    ]);
    expect(
      burger.modifierGroups[1].options.find((option) => option.id === MODIFIER.bacon),
    ).toMatchObject({ priceDeltaCents: 300, allergens: ["sulphites"] });
  });

  it("persists seat, course, price snapshot, check totals, KDS tickets, audit, and order.sent when sending", async () => {
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
    const response = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-send-default-0001",
      payload: { tableSessionId: SESSION, items: [line()] },
    });
    expect(response.statusCode, response.body).toBe(200);
    const result = response.json();
    expect(result).toMatchObject({
      orderId: ORDER,
      tableSessionId: SESSION,
      checkId: CHECK,
      tableId: TABLE,
      tableLabel: "D02",
      duplicate: false,
    });
    expect(result.sendId).toMatch(/^snd_/);
    expect(result.eventId).toMatch(/^evt_\d+$/);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      menuItemId: ITEM.poulet,
      seat: 2,
      course: "main",
      qty: 1,
      status: "sent",
      priceCents: 2800,
      unitPriceCents: 2800,
    });
    expect(result.totals).toMatchObject({
      subtotalCents: 2800,
      gstCents: 140,
      qstCents: 279,
      taxCents: 419,
      totalCents: 3219,
    });

    const itemRows = await rows(
      `select id, order_id, order_send_id, menu_item_id, seat, course, qty, status, price_cents
       from order_item where order_id = $1`,
      [ORDER],
    );
    expect(itemRows).toHaveLength(1);
    expect(itemRows[0]).toMatchObject({
      order_id: ORDER,
      order_send_id: result.sendId,
      menu_item_id: ITEM.poulet,
      seat: 2,
      course: "main",
      qty: 1,
      status: "sent",
      price_cents: 2800,
    });
    const checkRows = await rows(
      `select subtotal_cents, gst_cents, qst_cents, tax_cents, total_cents from "check" where id = $1`,
      [CHECK],
    );
    expect(checkRows[0]).toMatchObject({
      subtotal_cents: 2800,
      gst_cents: 140,
      qst_cents: 279,
      tax_cents: 419,
      total_cents: 3219,
    });
    const tickets = await rows(
      `select kt.id, kt.station, kt.course, kt.status, kti.order_item_id, kti.status as item_status
       from kds_ticket kt join kds_ticket_item kti on kti.ticket_id = kt.id
       where kt.order_id = $1`,
      [ORDER],
    );
    expect(tickets).toEqual([
      expect.objectContaining({
        station: "chaud",
        course: "main",
        status: "fired",
        order_item_id: itemRows[0].id,
        item_status: "fired",
      }),
    ]);
    const audit = await rows(
      "select actor_id, after from audit_event where action = 'order.sent' and entity_id = $1",
      [ORDER],
    );
    expect(audit).toHaveLength(1);
    expect(audit[0].actor_id).toBe(USER_IDS.serverA);
    expect(audit[0].after).toMatchObject({
      sendId: result.sendId,
      orderId: ORDER,
      tableLabel: "D02",
      itemCount: 1,
      totalCents: 3219,
    });
    const events = await rows(
      "select event_type, aggregate_id, actor_id, payload from realtime_event where venue_id = $1 and event_type = 'order.sent'",
      [VENUE_A1],
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      event_type: "order.sent",
      aggregate_id: ORDER,
      actor_id: USER_IDS.serverA,
    });
    expect(events[0].payload.items[0]).toMatchObject({
      menuItemId: ITEM.poulet,
      seat: 2,
      course: "main",
      stationName: "chaud",
    });
    const tableRow = await rows(`select status from "table" where id = $1`, [TABLE]);
    expect(tableRow[0].status).toBe("ordering");
    const stateEvents = await rows(
      "select from_state, to_state from table_state_event where table_id = $1",
      [TABLE],
    );
    expect(stateEvents).toEqual([{ from_state: "seated", to_state: "ordering" }]);
  });

  it("makes sends idempotent: duplicate key returns the same order, a different body conflicts, and missing key fails validation", async () => {
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
    const payload = { tableSessionId: SESSION, items: [line()] };
    const first = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-send-idem-0001",
      payload,
    });
    expect(first.statusCode, first.body).toBe(200);
    const firstBody = first.json();

    const duplicate = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-send-idem-0001",
      payload,
    });
    expect(duplicate.statusCode, duplicate.body).toBe(200);
    const duplicateBody = duplicate.json();
    expect(duplicateBody).toMatchObject({
      sendId: firstBody.sendId,
      orderId: firstBody.orderId,
      duplicate: true,
      eventId: null,
    });
    expect(duplicateBody.items).toEqual(firstBody.items);

    const conflict = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-send-idem-0001",
      payload: { tableSessionId: SESSION, items: [line({ seat: 1 })] },
    });
    expect(conflict.statusCode, conflict.body).toBe(409);
    const conflictBody = conflict.json();
    expect(conflictBody.code).toBe("conflict");
    expect(conflictBody.errors[0].code).toBe("idempotency_conflict");

    const missingKey = await call("POST", sendUrl(), {
      token: serverToken,
      payload: { tableSessionId: SESSION, items: [line({ seat: 1 })] },
    });
    expect(missingKey.statusCode).toBe(422);
    expect(missingKey.json().errors[0].code).toBe("idempotency_key_required");

    const itemCount = await rows(
      "select count(*)::int as count from order_item where order_id = $1",
      [ORDER],
    );
    expect(itemCount[0].count).toBe(1);
    const sendRows = await rows(
      "select count(*)::int as count from order_send where venue_id = $1",
      [VENUE_A1],
    );
    expect(sendRows[0].count).toBe(1);
    const events = await rows(
      "select count(*)::int as count from realtime_event where venue_id = $1 and event_type = 'order.sent'",
      [VENUE_A1],
    );
    expect(events[0].count).toBe(1);
  });

  it("enforces modifier required/min/max, snapshots modifier prices for qty, and routes stations/courses to KDS tickets", async () => {
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
    const missingRequired = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-mod-missing-0001",
      payload: {
        tableSessionId: SESSION,
        items: [line({ menuItemId: ITEM.burger, modifierOptionIds: [] })],
      },
    });
    expect(missingRequired.statusCode, missingRequired.body).toBe(422);
    expect(missingRequired.json().errors[0]).toMatchObject({
      field: "items[0].modifierOptionIds",
      code: "modifier_required",
    });

    const tooMany = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-mod-toomany-0001",
      payload: {
        tableSessionId: SESSION,
        items: [
          line({
            menuItemId: ITEM.burger,
            modifierOptionIds: [MODIFIER.saignant, MODIFIER.bienCuit],
          }),
        ],
      },
    });
    expect(tooMany.statusCode, tooMany.body).toBe(422);
    expect(tooMany.json().errors[0].code).toBe("modifier_max");

    const valid = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-mod-valid-0001",
      payload: {
        tableSessionId: SESSION,
        items: [
          line({
            menuItemId: ITEM.burger,
            qty: 2,
            allergenAcknowledged: true,
            modifierOptionIds: [MODIFIER.saignant, MODIFIER.bacon],
          }),
          line({ menuItemId: ITEM.frites, seat: 1, qty: 1 }),
          line({ menuItemId: ITEM.cocktail, seat: 3, course: "drink", qty: 1 }),
        ],
      },
    });
    expect(valid.statusCode, valid.body).toBe(200);
    const body = valid.json();
    // Burger: (2200 + 300) * 2 = 5000; fries 900; cocktail 1400 => 7300.
    expect(body.totals).toMatchObject({
      subtotalCents: 7300,
      gstCents: 365,
      qstCents: 728,
      taxCents: 1093,
      totalCents: 8393,
    });
    const burger = body.items.find((item) => item.menuItemId === ITEM.burger);
    expect(burger).toMatchObject({ qty: 2, priceCents: 2200, unitPriceCents: 2500 });
    expect(burger.modifiers).toEqual(
      expect.arrayContaining([
        { optionId: MODIFIER.saignant, priceDeltaCents: 0 },
        { optionId: MODIFIER.bacon, priceDeltaCents: 300 },
      ]),
    );
    const modifierRows = await rows(
      `select oim.modifier_option_id, oim.price_delta_cents
       from order_item_modifier oim where oim.order_item_id = $1
       order by oim.modifier_option_id`,
      [burger.id],
    );
    expect(modifierRows).toHaveLength(2);

    const tickets = await rows(
      `select kt.station, kt.course, count(kti.id)::int as item_count
       from kds_ticket kt join kds_ticket_item kti on kti.ticket_id = kt.id
       where kt.order_id = $1
       group by kt.id, kt.station, kt.course
       order by kt.station, kt.course`,
      [ORDER],
    );
    expect(tickets).toEqual([
      { station: "bar", course: "drink", item_count: 1 },
      { station: "chaud", course: "main", item_count: 2 },
    ]);
  });

  it("blocks sending 86 or unavailable items with substitutes handled by the client", async () => {
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
    const soldOut = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-86-block-0001",
      payload: {
        tableSessionId: SESSION,
        items: [line({ menuItemId: ITEM.soldOut })],
      },
    });
    expect(soldOut.statusCode, soldOut.body).toBe(409);
    expect(soldOut.json().errors[0]).toMatchObject({
      field: "items[0].menuItemId",
      code: "item_86",
    });

    const unavailable = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-unavailable-0001",
      payload: {
        tableSessionId: SESSION,
        items: [line({ menuItemId: ITEM.unavailable })],
      },
    });
    expect(unavailable.statusCode, unavailable.body).toBe(409);
    expect(unavailable.json().errors[0].code).toBe("item_unavailable");

    const itemRows = await rows(
      "select count(*)::int as count from order_item where order_id = $1",
      [ORDER],
    );
    expect(itemRows[0].count).toBe(0);
    const sendRows = await rows(
      "select count(*)::int as count from order_send where venue_id = $1",
      [VENUE_A1],
    );
    expect(sendRows[0].count).toBe(0);
  });

  it("requires guest allergen confirmation and consumes manager PIN approval for severe allergies", async () => {
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
    const payload = {
      tableSessionId: SESSION,
      items: [line({ menuItemId: ITEM.saumon, seat: 2 })],
    };
    const unconfirmed = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-allergen-unconfirmed-0001",
      payload,
    });
    expect(unconfirmed.statusCode, unconfirmed.body).toBe(422);
    expect(unconfirmed.json().errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "items[0].allergenAcknowledged",
          code: "allergen_confirmation_required",
        }),
        expect.objectContaining({
          field: "items[0].approvalId",
          code: "manager_approval_required",
        }),
      ]),
    );

    const acknowledged = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-allergen-ack-0001",
      payload: {
        tableSessionId: SESSION,
        items: [line({ menuItemId: ITEM.saumon, seat: 2, allergenAcknowledged: true })],
      },
    });
    expect(acknowledged.statusCode, acknowledged.body).toBe(422);
    expect(
      acknowledged.json().errors.some((error) => error.code === "manager_approval_required"),
    ).toBe(true);

    const badPin = await call("POST", `/v1/venues/${VENUE_A1}/approvals`, {
      token: serverToken,
      payload: { purpose: "allergen_override", pin: "000000" },
    });
    expect(badPin.statusCode, badPin.body).toBe(403);
    expect(badPin.json().errors[0].code).toBe("invalid_pin");

    const approvalResponse = await call("POST", `/v1/venues/${VENUE_A1}/approvals`, {
      token: serverToken,
      payload: {
        purpose: "allergen_override",
        pin: APPROVAL_PINS.managerA,
        reason: "Invité informé du risqué",
        metadata: {
          menuItemId: ITEM.saumon,
          guestId: GUEST,
          allergens: ["fish"],
        },
      },
    });
    expect(approvalResponse.statusCode, approvalResponse.body).toBe(201);
    const approval = approvalResponse.json();
    expect(approval).toMatchObject({
      purpose: "allergen_override",
      approverId: USER_IDS.managerA,
      approverName: "Manager A",
    });
    const approvalId = approval.approvalId;

    const sent = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-allergen-approved-0001",
      payload: {
        tableSessionId: SESSION,
        items: [
          line({
            menuItemId: ITEM.saumon,
            seat: 2,
            allergenAcknowledged: true,
            approvalId,
          }),
        ],
      },
    });
    expect(sent.statusCode, sent.body).toBe(200);
    expect(sent.json().items[0]).toMatchObject({
      menuItemId: ITEM.saumon,
      allergens: ["fish"],
    });
    const approvalRows = await rows("select consumed_at from approval where id = $1", [approvalId]);
    expect(approvalRows[0].consumed_at).not.toBeNull();
    const approvalAudit = await rows(
      "select actor_id, action, after from audit_event where entity_id = $1",
      [approvalId],
    );
    expect(approvalAudit).toEqual([
      expect.objectContaining({
        actor_id: USER_IDS.managerA,
        action: "approval.granted",
        after: expect.objectContaining({
          purpose: "allergen_override",
          requestedBy: USER_IDS.serverA,
        }),
      }),
    ]);

    const reused = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-allergen-reuse-0001",
      payload: {
        tableSessionId: SESSION,
        items: [
          line({
            menuItemId: ITEM.saumon,
            seat: 1,
            allergenAcknowledged: true,
            approvalId,
          }),
        ],
      },
    });
    expect(reused.statusCode, reused.body).toBe(422);
    expect(reused.json().errors.some((error) => error.code === "manager_approval_required")).toBe(
      true,
    );

    // Mild allergy (milk) needs the guest confirmation checkbox but no manager PIN.
    const mildUnconfirmed = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-mild-unconfirmed-0001",
      payload: {
        tableSessionId: SESSION,
        items: [
          line({
            menuItemId: ITEM.burger,
            seat: 1,
            modifierOptionIds: [MODIFIER.saignant],
          }),
        ],
      },
    });
    expect(mildUnconfirmed.statusCode, mildUnconfirmed.body).toBe(422);
    expect(mildUnconfirmed.json().errors[0].code).toBe("allergen_confirmation_required");

    const mildConfirmed = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-mild-confirmed-0001",
      payload: {
        tableSessionId: SESSION,
        items: [
          line({
            menuItemId: ITEM.burger,
            seat: 1,
            allergenAcknowledged: true,
            modifierOptionIds: [MODIFIER.saignant],
          }),
        ],
      },
    });
    expect(mildConfirmed.statusCode, mildConfirmed.body).toBe(200);
  });

  it("requires allergen confirmation again when a guest allergy is added mid-order", async () => {
    await pool.query("delete from guest_allergy where guest_id = $1", [GUEST]);
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
    const first = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-guest-allergy-first-0001",
      payload: {
        tableSessionId: SESSION,
        items: [
          line({
            menuItemId: ITEM.burger,
            seat: 1,
            modifierOptionIds: [MODIFIER.saignant],
          }),
        ],
      },
    });
    expect(first.statusCode, first.body).toBe(200);

    await pool.query(
      `insert into guest_allergy (id, tenant_id, guest_id, allergen, severity)
       values ('gal_ord_mid_milk', $1, $2, 'milk', 'moderate')`,
      [TENANT_A, GUEST],
    );
    const snapshot = await call("GET", `/v1/venues/${VENUE_A1}/ordering`, {
      token: serverToken,
    });
    expect(snapshot.statusCode).toBe(200);
    expect(snapshot.json().tables[0].allergies).toEqual([
      { allergen: "milk", severity: "moderate" },
    ]);

    const blocked = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-guest-allergy-second-0001",
      payload: {
        tableSessionId: SESSION,
        items: [
          line({
            menuItemId: ITEM.burger,
            seat: 2,
            modifierOptionIds: [MODIFIER.saignant],
          }),
        ],
      },
    });
    expect(blocked.statusCode, blocked.body).toBe(422);
    expect(blocked.json().errors[0].code).toBe("allergen_confirmation_required");
  });

  it("undoes a just-sent batch within the grace window, voids items/tickets, recalculates totals, and audits", async () => {
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
    const sent = await call("POST", sendUrl(), {
      token: serverToken,
      idempotencyKey: "ord-undo-send-0001",
      payload: { tableSessionId: SESSION, items: [line()] },
    });
    expect(sent.statusCode, sent.body).toBe(200);
    const sentBody = sent.json();
    const undoUrl = `/v1/venues/${VENUE_A1}/ordering/sends/${sentBody.sendId}/undo`;

    const hostToken = await login(EMAILS.hostA, PASSWORDS.hostA);
    const hostDenied = await call("POST", undoUrl, {
      token: hostToken,
      payload: { reason: "Test hôte" },
    });
    expect(hostDenied.statusCode).toBe(403);

    const undone = await call("POST", undoUrl, {
      token: serverToken,
      payload: { reason: "Erreur de siège" },
    });
    expect(undone.statusCode, undone.body).toBe(200);
    const undoneBody = undone.json();
    expect(undoneBody.voidedItemIds).toEqual([sentBody.items[0].id]);
    expect(undoneBody.totals).toMatchObject({ subtotalCents: 0, taxCents: 0, totalCents: 0 });
    expect(undoneBody.eventIds.length).toBeGreaterThan(0);

    const itemRow = await rows("select status from order_item where id = $1", [
      sentBody.items[0].id,
    ]);
    expect(itemRow[0].status).toBe("voided");
    const voidLog = await rows("select reason, actor_id from void_log where order_item_id = $1", [
      sentBody.items[0].id,
    ]);
    expect(voidLog).toEqual([{ reason: "Erreur de siège", actor_id: USER_IDS.serverA }]);
    const ticketRows = await rows(
      `select kt.status, kti.status as item_status
       from kds_ticket kt join kds_ticket_item kti on kti.ticket_id = kt.id
       where kt.order_id = $1`,
      [ORDER],
    );
    expect(ticketRows).toEqual([{ status: "voided", item_status: "voided" }]);
    const checkRows = await rows('select subtotal_cents, total_cents from "check" where id = $1', [
      CHECK,
    ]);
    expect(checkRows[0]).toMatchObject({ subtotal_cents: 0, total_cents: 0 });
    const audit = await rows(
      "select after from audit_event where action = 'order.send.undone' and entity_id = $1",
      [ORDER],
    );
    expect(audit).toHaveLength(1);
    expect(audit[0].after).toMatchObject({
      sendId: sentBody.sendId,
      reason: "Erreur de siège",
      voidedItemIds: [sentBody.items[0].id],
    });
    const voidEvent = await rows(
      "select event_type, payload from realtime_event where event_type = 'order.item.voided' and venue_id = $1",
      [VENUE_A1],
    );
    expect(voidEvent).toHaveLength(1);
    expect(voidEvent[0].payload).toMatchObject({
      sendId: sentBody.sendId,
      orderItemId: sentBody.items[0].id,
      reason: "undo_send",
    });

    const secondUndo = await call("POST", undoUrl, { token: serverToken, payload: {} });
    expect(secondUndo.statusCode, secondUndo.body).toBe(409);
    expect(secondUndo.json().errors[0].code).toBe("undo_unavailable");
  });
});
