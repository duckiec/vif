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
  USER_IDS,
  VENUE_A1,
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
let app;

const FLOOR = "flr_kds_salle";
const SECTION = "sec_kds_a";
const TABLE = "tbl_kds_d02";
const SESSION = "tses_kds_1";
const GUEST = "gst_kds_camille";
const STATION = {
  cold: "stn_kds_garde",
  hot: "stn_kds_chaud",
  grill: "stn_kds_grill",
  pastry: "stn_kds_patisserie",
  bar: "stn_kds_bar",
  pass: "stn_kds_pass",
};
const ITEM = {
  salad: "mit_kds_salad",
  chicken: "mit_kds_chicken",
  salmon: "mit_kds_salmon",
  cake: "mit_kds_cake",
  cocktail: "mit_kds_cocktail",
  unrouted: "mit_kds_unrouted",
  unroutedDessert: "mit_kds_unrouted_dessert",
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
  return app.inject({
    method,
    url,
    headers,
    ...(options.payload !== undefined ? { payload: options.payload } : {}),
  });
}

function kdsUrl(suffix = "") {
  return `/v1/venues/${VENUE_A1}/kds${suffix}`;
}

function sendUrl() {
  return `/v1/venues/${VENUE_A1}/ordering/send`;
}

async function send(items, key) {
  const response = await call("POST", sendUrl(), {
    token: await login(EMAILS.serverA, PASSWORDS.serverA),
    idempotencyKey: key,
    payload: { tableSessionId: SESSION, items },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json();
}

async function setupKdsFixture() {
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
  const stations = [
    [STATION.cold, "garde-manger", 1],
    [STATION.hot, "chaud", 2],
    [STATION.grill, "grill", 3],
    [STATION.pastry, "pâtisserie", 4],
    [STATION.bar, "bar", 5],
    [STATION.pass, "pass", 6],
  ];
  for (const [id, name, sortOrder] of stations) {
    await pool.query(
      `insert into station (id, tenant_id, venue_id, name, sort_order)
       values ($1, $2, $3, $4, $5)`,
      [id, TENANT_A, VENUE_A1, name, sortOrder],
    );
  }
  await pool.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ('menu_kds_diner', $1, $2, 'Dîner', 'fr-CA', 1, 'published', now())`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
     values ('cat_kds_plats', $1, $2, 'menu_kds_diner', 'Plats', 'Mains', 1),
            ('cat_kds_boissons', $1, $2, 'menu_kds_diner', 'Boissons', 'Drinks', 2)`,
    [TENANT_A, VENUE_A1],
  );
  const items = [
    [
      ITEM.salad,
      "cat_kds_plats",
      "Salade de saison",
      "Seasonal salad",
      1200,
      '["milk"]',
      '{"kind":"food"}',
      STATION.cold,
    ],
    [
      ITEM.chicken,
      "cat_kds_plats",
      "Poulet rôti",
      "Roast chicken",
      2800,
      '["mustard"]',
      '{"kind":"food"}',
      STATION.hot,
    ],
    [
      ITEM.salmon,
      "cat_kds_plats",
      "Saumon grillé",
      "Grilled salmon",
      3400,
      '["fish"]',
      '{"kind":"food"}',
      STATION.grill,
    ],
    [
      ITEM.cake,
      "cat_kds_plats",
      "Gâteau au chocolat",
      "Chocolate cake",
      1100,
      '["eggs","milk"]',
      '{"kind":"food"}',
      STATION.pastry,
    ],
    [
      ITEM.cocktail,
      "cat_kds_boissons",
      "Cocktail du jour",
      "Daily cocktail",
      1400,
      "[]",
      '{"kind":"cocktail"}',
      STATION.bar,
    ],
    [
      ITEM.unrouted,
      "cat_kds_plats",
      "Légumes du marché",
      "Market vegetables",
      900,
      "[]",
      '{"kind":"food"}',
      null,
    ],
    [
      ITEM.unroutedDessert,
      "cat_kds_plats",
      "Sorbet maison",
      "House sorbet",
      700,
      "[]",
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
    metadata,
    stationId,
  ] of items) {
    await pool.query(
      `insert into menu_item
         (id, tenant_id, venue_id, category_id, name_fr, name_en, description_fr, description_en,
          price_cents, cost_cents, tax_class, allergens, dietary, available, station_id, metadata,
          sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 400, $10, $11, '[]'::jsonb, true, $12,
               $13::jsonb, 1)`,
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
        categoryId === "cat_kds_boissons" ? "beverage" : "prepared_food",
        allergens,
        stationId,
        metadata,
      ],
    );
  }
  await pool.query(
    `insert into guest (id, tenant_id, name, phone, email)
     values ($1, $2, 'Camille Tremblay', '+15145550917', 'camille.kds@example.test')`,
    [GUEST, TENANT_A],
  );
  await pool.query(
    `insert into guest_allergy (id, tenant_id, guest_id, allergen, severity)
     values ('gal_kds_crustaceans', $1, $2, 'crustaceans', 'severe'),
            ('gal_kds_sesame', $1, $2, 'sesame', 'mild')`,
    [TENANT_A, GUEST],
  );
  await pool.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, guest_id, covers, server_id, status, opened_at)
     values ($1, $2, $3, $4, $5, 4, $6, 'open', now() - interval '12 minutes')`,
    [SESSION, TENANT_A, VENUE_A1, TABLE, GUEST, USER_IDS.serverA],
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
  await setupKdsFixture();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("KDS API (STEP-017, requires `pnpm dev:infra`)", () => {
  it("routes one ticket per station and course with guest allergens, station fallback, all-day counts, and RBAC (AT-KDS-01/05/06)", async () => {
    const order = await send(
      [
        { menuItemId: ITEM.salad, seat: 1, course: "starter", qty: 1 },
        { menuItemId: ITEM.chicken, seat: 1, course: "main", qty: 1 },
        { menuItemId: ITEM.salmon, seat: 2, course: "main", qty: 2 },
        { menuItemId: ITEM.cake, seat: 1, course: "dessert", qty: 1 },
        { menuItemId: ITEM.cocktail, seat: 2, course: "drink", qty: 1 },
        { menuItemId: ITEM.unrouted, seat: 2, course: "main", qty: 1 },
      ],
      "kds-send-0001",
    );

    const anonymous = await call("GET", kdsUrl("/tickets"));
    expect(anonymous.statusCode).toBe(401);

    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
    const hostToken = await login(EMAILS.hostA, PASSWORDS.hostA);
    const accountantToken = await login(EMAILS.accountantA, PASSWORDS.accountantA);
    const kitchenToken = await login(EMAILS.kitchenA, PASSWORDS.kitchenA);
    const managerKitchenToken = await login(EMAILS.kitchenManagerA, PASSWORDS.kitchenManagerA);
    const ownerToken = await login(EMAILS.ownerA, PASSWORDS.ownerA);

    for (const deniedToken of [serverToken, hostToken, accountantToken]) {
      const denied = await call("GET", kdsUrl("/tickets"), { token: deniedToken });
      expect(denied.statusCode, denied.body).toBe(403);
    }
    for (const allowedToken of [kitchenToken, managerKitchenToken, ownerToken]) {
      const allowed = await call("GET", kdsUrl("/tickets"), { token: allowedToken });
      expect(allowed.statusCode, allowed.body).toBe(200);
    }

    const snapshot = (await call("GET", kdsUrl("/tickets"), { token: kitchenToken })).json();
    expect(snapshot.warningMinutes).toBe(8);
    expect(snapshot.criticalMinutes).toBe(15);
    expect(snapshot.stations.map((station) => station.name)).toEqual([
      "garde-manger",
      "chaud",
      "grill",
      "pâtisserie",
      "bar",
      "pass",
    ]);
    expect(snapshot.tickets.map((ticket) => `${ticket.station}/${ticket.course}`).sort()).toEqual([
      "bar/drink",
      "chaud/main",
      "garde-manger/starter",
      "grill/main",
      "patisserie/dessert",
    ]);
    expect(snapshot.bumped).toEqual([]);
    expect(snapshot.allDay).toMatchObject({
      totalQty: 7,
      activeTickets: 5,
      lateTickets: 0,
      criticalTickets: 0,
    });
    expect(snapshot.allDay.items).toEqual([
      { menuItemId: ITEM.salmon, nameFr: "Saumon grillé", nameEn: "Grilled salmon", qty: 2 },
      { menuItemId: ITEM.cocktail, nameFr: "Cocktail du jour", nameEn: "Daily cocktail", qty: 1 },
      { menuItemId: ITEM.cake, nameFr: "Gâteau au chocolat", nameEn: "Chocolate cake", qty: 1 },
      {
        menuItemId: ITEM.unrouted,
        nameFr: "Légumes du marché",
        nameEn: "Market vegetables",
        qty: 1,
      },
      { menuItemId: ITEM.chicken, nameFr: "Poulet rôti", nameEn: "Roast chicken", qty: 1 },
      { menuItemId: ITEM.salad, nameFr: "Salade de saison", nameEn: "Seasonal salad", qty: 1 },
    ]);

    for (const ticket of snapshot.tickets) {
      expect(ticket).toMatchObject({
        tableId: TABLE,
        tableLabel: "D02",
        covers: 4,
        guestName: "Camille Tremblay",
        serverName: "Server A",
        status: "fired",
        bumpedAt: null,
      });
      expect(ticket.guestAllergens).toEqual([
        { allergen: "crustaceans", severity: "severe" },
        { allergen: "sesame", severity: "mild" },
      ]);
    }

    const chaudMain = snapshot.tickets.find(
      (ticket) => ticket.station === "chaud" && ticket.course === "main",
    );
    expect(chaudMain.items.map((item) => item.menuItemId).sort()).toEqual(
      [ITEM.chicken, ITEM.unrouted].sort(),
    );
    expect(chaudMain.stationId).toBe(STATION.hot);
    expect(chaudMain.items.find((item) => item.menuItemId === ITEM.chicken)?.allergens).toEqual([
      "mustard",
    ]);
    const salmon = snapshot.tickets.find((ticket) => ticket.station === "grill");
    expect(salmon.items[0]).toMatchObject({
      menuItemId: ITEM.salmon,
      qty: 2,
      seat: 2,
      allergens: ["fish"],
    });

    // A dessert without a station falls back to pâtisserie; an unassigned main
    // already landed on chaud above.
    await send(
      [{ menuItemId: ITEM.unroutedDessert, seat: 1, course: "dessert", qty: 1 }],
      "kds-send-0002",
    );
    const fallback = (await call("GET", kdsUrl("/tickets"), { token: kitchenToken })).json();
    const fallbackDessert = fallback.tickets.find(
      (ticket) => ticket.station === "patisserie" && ticket.course === "dessert",
    );
    expect(fallbackDessert.items.map((item) => item.menuItemId).sort()).toEqual(
      [ITEM.cake, ITEM.unroutedDessert].sort(),
    );
    expect(fallback.allDay.totalQty).toBe(8);

    // Backdate tickets to exercise the 8 min warning and 15 min critical thresholds.
    await pool.query(
      `update kds_ticket set fired_at = now() - interval '9 minutes'
       where order_id = $1 and station = 'chaud' and course = 'main'`,
      [order.orderId],
    );
    await pool.query(
      `update kds_ticket set fired_at = now() - interval '16 minutes'
       where order_id = $1 and station = 'grill' and course = 'main'`,
      [order.orderId],
    );
    const aged = (await call("GET", kdsUrl("/tickets"), { token: kitchenToken })).json();
    expect(aged.allDay).toMatchObject({
      activeTickets: 5,
      lateTickets: 2,
      criticalTickets: 1,
    });

    // Guest allergy added mid-order appears on the next KDS snapshot (AT-GUEST-09).
    await pool.query(
      `insert into guest_allergy (id, tenant_id, guest_id, allergen, severity)
       values ('gal_kds_eggs', $1, $2, 'eggs', 'moderate')`,
      [TENANT_A, GUEST],
    );
    const updated = (await call("GET", kdsUrl("/tickets"), { token: kitchenToken })).json();
    expect(updated.tickets[0].guestAllergens).toEqual([
      { allergen: "crustaceans", severity: "severe" },
      { allergen: "eggs", severity: "moderate" },
      { allergen: "sesame", severity: "mild" },
    ]);
  });

  it("bumps and recalls tickets, fires expo courses, and audits/replays realtime events (AT-KDS-03/04/10/11)", async () => {
    const order = await send(
      [
        { menuItemId: ITEM.salad, seat: 1, course: "starter", qty: 1 },
        { menuItemId: ITEM.chicken, seat: 1, course: "main", qty: 1 },
        { menuItemId: ITEM.salmon, seat: 2, course: "main", qty: 2 },
        { menuItemId: ITEM.cake, seat: 1, course: "dessert", qty: 1 },
        { menuItemId: ITEM.cocktail, seat: 2, course: "drink", qty: 1 },
        { menuItemId: ITEM.unrouted, seat: 2, course: "main", qty: 1 },
      ],
      "kds-bump-0001",
    );
    const kitchenToken = await login(EMAILS.kitchenA, PASSWORDS.kitchenA);
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
    const managerToken = await login(EMAILS.managerA, PASSWORDS.managerA);
    const before = (await call("GET", kdsUrl("/tickets"), { token: kitchenToken })).json();
    const chaudMain = before.tickets.find(
      (ticket) => ticket.station === "chaud" && ticket.course === "main",
    );
    expect(chaudMain).toBeTruthy();
    const firedAt = chaudMain.firedAt;

    const denied = await call("POST", kdsUrl(`/tickets/${chaudMain.id}/bump`), {
      token: serverToken,
    });
    expect(denied.statusCode, denied.body).toBe(403);

    const startedAt = performance.now();
    const bumpResponse = await call("POST", kdsUrl(`/tickets/${chaudMain.id}/bump`), {
      token: kitchenToken,
    });
    const bumpElapsed = performance.now() - startedAt;
    expect(bumpResponse.statusCode, bumpResponse.body).toBe(200);
    expect(bumpElapsed).toBeLessThan(300);
    const bumped = bumpResponse.json();
    expect(bumped.tickets.some((ticket) => ticket.id === chaudMain.id)).toBe(false);
    const bumpedTicket = bumped.bumped.find((ticket) => ticket.id === chaudMain.id);
    expect(bumpedTicket).toMatchObject({ status: "bumped", firedAt });
    expect(bumpedTicket.bumpedAt).not.toBeNull();
    expect(bumpedTicket.items.every((item) => item.status === "bumped")).toBe(true);
    expect(bumped.allDay.totalQty).toBe(5);

    const ticketRow = (
      await rows("select status, bumped_at from kds_ticket where id = $1", [chaudMain.id])
    )[0];
    expect(ticketRow.status).toBe("bumped");
    expect(ticketRow.bumped_at).not.toBeNull();
    const itemRows = await rows(
      "select status from kds_ticket_item where ticket_id = $1 order by id",
      [chaudMain.id],
    );
    expect(itemRows.map((row) => row.status)).toEqual(["bumped", "bumped"]);
    const bumpAudits = await rows(
      `select actor_id, entity, entity_id, before, after from audit_event
       where action = 'order.item.bumped' and after->>'ticketId' = $1 order by entity_id`,
      [chaudMain.id],
    );
    expect(bumpAudits).toHaveLength(2);
    expect(bumpAudits.every((row) => row.actor_id === USER_IDS.kitchenA)).toBe(true);
    expect(bumpAudits.every((row) => row.entity === "order_item")).toBe(true);
    expect(bumpAudits[0].before).toMatchObject({ ticketId: chaudMain.id, status: "fired" });
    expect(bumpAudits[0].after).toMatchObject({
      ticketId: chaudMain.id,
      orderId: order.orderId,
      station: "chaud",
      stationId: STATION.hot,
      course: "main",
      status: "bumped",
    });
    const bumpEvents = await rows(
      `select payload from realtime_event
       where venue_id = $1 and event_type = 'order.item.bumped' and payload->>'ticketId' = $2`,
      [VENUE_A1, chaudMain.id],
    );
    expect(bumpEvents).toHaveLength(2);
    expect(bumpEvents[0].payload).toMatchObject({
      ticketId: chaudMain.id,
      orderId: order.orderId,
      station: "chaud",
      stationId: STATION.hot,
      course: "main",
    });

    // Retried bump is idempotent: same snapshot, no duplicate audit or event.
    const retryBump = await call("POST", kdsUrl(`/tickets/${chaudMain.id}/bump`), {
      token: kitchenToken,
    });
    expect(retryBump.statusCode, retryBump.body).toBe(200);
    expect(
      await rows(
        "select id from audit_event where action = 'order.item.bumped' and after->>'ticketId' = $1",
        [chaudMain.id],
      ),
    ).toHaveLength(2);
    expect(
      await rows(
        "select seq from realtime_event where event_type = 'order.item.bumped' and payload->>'ticketId' = $1",
        [chaudMain.id],
      ),
    ).toHaveLength(2);

    // Recall reopens the ticket and keeps the original fired_at timer running.
    const recallResponse = await call("POST", kdsUrl(`/tickets/${chaudMain.id}/recall`), {
      token: managerToken,
    });
    expect(recallResponse.statusCode, recallResponse.body).toBe(200);
    const recalled = recallResponse.json();
    const reopened = recalled.tickets.find((ticket) => ticket.id === chaudMain.id);
    expect(reopened).toMatchObject({ status: "fired", firedAt, bumpedAt: null });
    expect(reopened.items.every((item) => item.status === "fired")).toBe(true);
    expect(recalled.bumped.some((ticket) => ticket.id === chaudMain.id)).toBe(false);
    const recallAudits = await rows(
      `select actor_id, after from audit_event
       where action = 'order.item.recalled' and after->>'ticketId' = $1`,
      [chaudMain.id],
    );
    expect(recallAudits).toHaveLength(2);
    expect(recallAudits.every((row) => row.actor_id === USER_IDS.managerA)).toBe(true);
    expect(recallAudits[0].after).toMatchObject({
      ticketId: chaudMain.id,
      status: "fired",
      timerContinuesFrom: firedAt,
    });
    const recallEvents = await rows(
      `select payload from realtime_event
       where venue_id = $1 and event_type = 'order.item.fired' and payload->>'ticketId' = $2`,
      [VENUE_A1, chaudMain.id],
    );
    expect(recallEvents).toHaveLength(2);
    expect(recallEvents[0].payload).toMatchObject({ recalled: true, ticketId: chaudMain.id });
    const retryRecall = await call("POST", kdsUrl(`/tickets/${chaudMain.id}/recall`), {
      token: kitchenToken,
    });
    expect(retryRecall.statusCode, retryRecall.body).toBe(200);
    expect(
      await rows(
        "select id from audit_event where action = 'order.item.recalled' and after->>'ticketId' = $1",
        [chaudMain.id],
      ),
    ).toHaveLength(2);

    // Expo: fire every remaining main ticket for the table in one action.
    const beforeCourse = (await call("GET", kdsUrl("/tickets"), { token: kitchenToken })).json();
    const mainIds = new Set(
      beforeCourse.tickets.filter((ticket) => ticket.course === "main").map((ticket) => ticket.id),
    );
    expect(mainIds.size).toBe(2);
    const courseReady = await call("POST", kdsUrl("/courses/ready"), {
      token: kitchenToken,
      payload: { orderId: order.orderId, course: "main" },
    });
    expect(courseReady.statusCode, courseReady.body).toBe(200);
    const afterCourse = courseReady.json();
    expect(afterCourse.tickets.some((ticket) => ticket.course === "main")).toBe(false);
    for (const id of mainIds) {
      expect(afterCourse.bumped.some((ticket) => ticket.id === id)).toBe(true);
    }
    expect(afterCourse.tickets.map((ticket) => ticket.course).sort()).toEqual([
      "dessert",
      "drink",
      "starter",
    ]);
    const mainAuditCount = await rows(
      `select count(*)::int as count from audit_event
       where action = 'order.item.bumped' and after->>'orderId' = $1`,
      [order.orderId],
    );
    const auditCountAfterCourse = mainAuditCount[0].count;
    expect(auditCountAfterCourse).toBe(5);

    const repeatCourse = await call("POST", kdsUrl("/courses/ready"), {
      token: kitchenToken,
      payload: { orderId: order.orderId, course: "main" },
    });
    expect(repeatCourse.statusCode, repeatCourse.body).toBe(200);
    expect(
      (
        await rows(
          `select count(*)::int as count from audit_event
           where action = 'order.item.bumped' and after->>'orderId' = $1`,
          [order.orderId],
        )
      )[0].count,
    ).toBe(auditCountAfterCourse);

    const unknownOrder = await call("POST", kdsUrl("/courses/ready"), {
      token: kitchenToken,
      payload: { orderId: "ord_missing", course: "main" },
    });
    expect(unknownOrder.statusCode, unknownOrder.body).toBe(404);
    const badCourse = await call("POST", kdsUrl("/courses/ready"), {
      token: kitchenToken,
      payload: { orderId: order.orderId, course: "brunch" },
    });
    expect(badCourse.statusCode, badCourse.body).toBe(422);
    const missingTicket = await call("POST", kdsUrl("/tickets/kds_missing/bump"), {
      token: kitchenToken,
    });
    expect(missingTicket.statusCode, missingTicket.body).toBe(404);
  });
});
