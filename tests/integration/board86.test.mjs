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
  VENUE_B1,
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
let app;

const FLOOR = "flr_86_salle";
const SECTION = "sec_86_a";
const TABLE = "tbl_86_d02";
const SESSION = "tses_86_1";
const GUEST = "gst_86_camille";
const STATION_CHAUD = "stn_86_chaud";
const STATION_BAR = "stn_86_bar";
const ITEM = {
  boeuf: "mit_86_boeuf",
  pates: "mit_86_pates",
  salade: "mit_86_salade",
  cocktail: "mit_86_cocktail",
};
const INGREDIENT = {
  boeuf: "ing_86_boeuf_braise",
  fromage: "ing_86_fromage",
};
const CONNECTION = "int_86_lightspeed";
const BARTENDER_EMAIL = "bartender-86@test.vif.example";
const BARTENDER_USER_ID = "usr_t_bartender_86";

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

function boardUrl(suffix = "") {
  return `/v1/venues/${VENUE_A1}/86${suffix}`;
}

async function setupBoard86Fixture() {
  const tenant = TENANT_A;
  const venue = VENUE_A1;
  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ($1, $2, $3, 'Salle', 1200, 800, 1, 'published', now())`,
    [FLOOR, tenant, venue],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ($1, $2, $3, $4, 'A', 'Façade', 'amber', 1)`,
    [SECTION, tenant, venue, FLOOR],
  );
  await pool.query(
    `insert into "table"
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h, status)
     values ($1, $2, $3, $4, $5, 'D02', 4, 'square', 60, 60, 96, 72, 'seated')`,
    [TABLE, tenant, venue, FLOOR, SECTION],
  );
  await pool.query(
    `insert into station (id, tenant_id, venue_id, name, sort_order)
     values ($1, $2, $3, 'chaud', 1), ($4, $2, $3, 'bar', 2)`,
    [STATION_CHAUD, tenant, venue, STATION_BAR],
  );
  await pool.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ('menu_86_diner', $1, $2, 'Dîner', 'fr-CA', 1, 'published', now())`,
    [tenant, venue],
  );
  await pool.query(
    `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
     values
       ('cat_86_plats', $1, $2, 'menu_86_diner', 'Plats principaux', 'Mains', 1),
       ('cat_86_boissons', $1, $2, 'menu_86_diner', 'Cocktails', 'Cocktails', 2)`,
    [tenant, venue],
  );
  const items = [
    [
      ITEM.boeuf,
      "cat_86_plats",
      "Bouf braisé",
      "Braised beef",
      3600,
      "prepared_food",
      '{"kind":"food","food":true}',
      STATION_CHAUD,
    ],
    [
      ITEM.pates,
      "cat_86_plats",
      "Pâtes fraîches",
      "Fresh pasta",
      2700,
      "prepared_food",
      '{"kind":"food","food":true}',
      STATION_CHAUD,
    ],
    [
      ITEM.salade,
      "cat_86_plats",
      "Salade de saison",
      "Seasonal salad",
      1500,
      "prepared_food",
      '{"kind":"food","food":true}',
      STATION_CHAUD,
    ],
    [
      ITEM.cocktail,
      "cat_86_boissons",
      "Orme Spritz",
      "Orme Spritz",
      1600,
      "beverage",
      '{"kind":"cocktail"}',
      STATION_BAR,
    ],
  ];
  for (const [id, categoryId, nameFr, nameEn, priceCents, taxClass, metadata, stationId] of items) {
    await pool.query(
      `insert into menu_item
         (id, tenant_id, venue_id, category_id, name_fr, name_en, description_fr, description_en,
          price_cents, cost_cents, tax_class, allergens, dietary, available, station_id, metadata,
          sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 400, $10, '[]'::jsonb, '[]'::jsonb, true, $11,
               $12::jsonb, 1)`,
      [
        id,
        tenant,
        venue,
        categoryId,
        nameFr,
        nameEn,
        `${nameFr}.`,
        `${nameEn}.`,
        priceCents,
        taxClass,
        stationId,
        metadata,
      ],
    );
  }
  await pool.query(
    `insert into ingredient (id, tenant_id, venue_id, key, name_fr, name_en, sort_order)
     values ($1, $3, $4, 'boeuf_braise', 'Bœuf braisé', 'Braised beef', 1),
            ($2, $3, $4, 'fromage', 'Fromage', 'Cheese', 2)`,
    [INGREDIENT.boeuf, INGREDIENT.fromage, tenant, venue],
  );
  await pool.query(
    `insert into menu_item_ingredient
       (id, tenant_id, venue_id, menu_item_id, ingredient_id)
     values
       ('mii_86_boeuf', $1, $2, $3, $4),
       ('mii_86_pates', $1, $2, $5, $4),
       ('mii_86_salade', $1, $2, $6, $7)`,
    [tenant, venue, ITEM.boeuf, INGREDIENT.boeuf, ITEM.pates, ITEM.salade, INGREDIENT.fromage],
  );
  await pool.query(
    `insert into integration_connection
       (id, tenant_id, venue_id, provider, status, credentials_ref)
     values ($1, $2, $3, 'lightspeed', 'connected', 'vault://local-sandbox/lightspeed')`,
    [CONNECTION, tenant, venue],
  );
  await pool.query(
    `insert into guest (id, tenant_id, name, phone, email)
     values ($1, $2, 'Camille Tremblay', '+15145550886', 'camille.board86@example.test')`,
    [GUEST, tenant],
  );
  await pool.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, guest_id, covers, server_id, status, opened_at)
     values ($1, $2, $3, $4, $5, 4, $6, 'open', now() - interval '5 minutes')`,
    [SESSION, tenant, venue, TABLE, GUEST, USER_IDS.serverA],
  );
}

async function sendOrder(items, key) {
  const token = await login(EMAILS.serverA, PASSWORDS.serverA);
  return call("POST", `/v1/venues/${VENUE_A1}/ordering/send`, {
    token,
    idempotencyKey: key,
    payload: {
      tableSessionId: SESSION,
      items: items.map((item) => ({
        seat: 1,
        course: "main",
        qty: 1,
        modifierOptionIds: [],
        ...item,
      })),
    },
  });
}

async function publicMenuItem(itemId) {
  const response = await call("GET", "/v1/public/venues/test-venue-a1/menu?channel=qr");
  expect(response.statusCode, response.body).toBe(200);
  const items = response
    .json()
    .menus.flatMap((menu) => menu.categories.flatMap((category) => category.items));
  return items.find((item) => item.id === itemId);
}

beforeAll(async () => {
  await runMigrations(appDb);
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

beforeEach(async () => {
  await installFixtures(pool);
  await setupBoard86Fixture();
  await pool.query(
    `insert into app_user (id, email, name, password_hash, mfa_enabled, locale)
     select $1, $2, 'Bartender 86', password_hash, false, 'fr-CA'
     from app_user where id = $3`,
    [BARTENDER_USER_ID, BARTENDER_EMAIL, USER_IDS.serverA],
  );
  await pool.query(
    `insert into membership (id, user_id, tenant_id, venue_id, role)
     values ('mem_t_bartender_86', $1, $2, $3, 'bartender')`,
    [BARTENDER_USER_ID, TENANT_A, VENUE_A1],
  );
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("86 board and propagation API (STEP-018, requires `pnpm dev:infra`)", () => {
  it("marks item 86 in two taps with reason/audit, blocks new orders, propagates to KDS/QR/POS, leaves existing orders bumpable, and restores (AT-86-01/02/03/04/05/08)", async () => {
    const kitchenToken = await login(EMAILS.kitchenA, PASSWORDS.kitchenA);
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);

    const initial = await call("GET", boardUrl(), { token: kitchenToken });
    expect(initial.statusCode, initial.body).toBe(200);
    expect(initial.json().items.map((item) => item.id)).toEqual([
      ITEM.boeuf,
      ITEM.pates,
      ITEM.salade,
      ITEM.cocktail,
    ]);
    expect(initial.json().ingredients).toHaveLength(2);
    expect(initial.json().active).toEqual([]);
    expect(initial.json().channels).toEqual(["kitchen", "ordering", "qr", "pos", "delivery"]);

    // Existing sent order: send before the 86 and keep the ticket bumpable later.
    const existingOrder = await sendOrder([{ menuItemId: ITEM.boeuf }], "board86-existing-0001");
    expect(existingOrder.statusCode, existingOrder.body).toBe(200);
    const kdsBefore = await call("GET", `/v1/venues/${VENUE_A1}/kds/tickets`, {
      token: kitchenToken,
    });
    const existingTicket = kdsBefore.json().tickets[0];
    expect(existingTicket.items.map((item) => item.menuItemId)).toContain(ITEM.boeuf);

    const started = performance.now();
    const mark = await call("POST", boardUrl(), {
      token: kitchenToken,
      payload: {
        scope: "item",
        menuItemId: ITEM.boeuf,
        reason: "stock_out",
        note: "Dernière portion partie",
        clientRequestId: "off86_itemboeuf_0001",
      },
    });
    const elapsedMs = performance.now() - started;
    expect(mark.statusCode, mark.body).toBe(201);
    expect(elapsedMs).toBeLessThan(120_000);
    const afterMark = mark.json();
    const active = afterMark.active.find((entry) => entry.batchId === "off86_itemboeuf_0001");
    expect(active).toMatchObject({
      scope: "item",
      ingredientKey: null,
      menuItemIds: [ITEM.boeuf],
      reason: "stock_out",
      note: "Dernière portion partie",
      source: "cloud",
    });
    expect(active.actor).toMatchObject({ id: USER_IDS.kitchenA });
    const channels = Object.fromEntries(
      active.channels.map((channel) => [channel.channel, channel]),
    );
    expect(channels.kitchen).toMatchObject({ status: "done" });
    expect(channels.ordering).toMatchObject({ status: "done" });
    expect(channels.qr).toMatchObject({ status: "done" });
    expect(channels.delivery).toMatchObject({ status: "done", v1: true });
    expect(channels.pos).toMatchObject({ status: "done", attempts: 1 });
    expect(channels.pos.externalRef).toMatch(/^ls_sbx_/);
    expect(channels.pos.acknowledgedAt).not.toBeNull();
    expect(afterMark.items.find((item) => item.id === ITEM.boeuf)).toMatchObject({
      state: "sold_out",
      active86: { batchId: "off86_itemboeuf_0001", scope: "item", reason: "stock_out" },
    });
    expect(afterMark.summary).toMatchObject({
      totalItems: 4,
      soldOutItems: 1,
      activeBatches: 1,
      failedChannels: 0,
    });

    // DB, audit, realtime, and outbox evidence.
    const itemRows = await rows(
      "select id, batch_id, scope, ingredient_key, menu_item_id, reason, note, ended_at, actor_id from item_86 where venue_id = $1 and menu_item_id = $2",
      [VENUE_A1, ITEM.boeuf],
    );
    expect(itemRows).toHaveLength(1);
    expect(itemRows[0]).toMatchObject({
      batch_id: "off86_itemboeuf_0001",
      scope: "item",
      ingredient_key: null,
      reason: "stock_out",
      note: "Dernière portion partie",
      ended_at: null,
      actor_id: USER_IDS.kitchenA,
    });
    const audits = await rows(
      "select actor_id, entity, entity_id, after from audit_event where venue_id = $1 and action = 'item.86ed' order by created_at desc",
      [VENUE_A1],
    );
    expect(audits).toHaveLength(1);
    expect(audits[0].actor_id).toBe(USER_IDS.kitchenA);
    expect(audits[0].entity).toBe("item_86");
    expect(audits[0].entity_id).toBe("off86_itemboeuf_0001");
    expect(audits[0].after).toMatchObject({
      batchId: "off86_itemboeuf_0001",
      scope: "item",
      reason: "stock_out",
      menuItemIds: [ITEM.boeuf],
      source: "cloud",
    });
    const events = await rows(
      "select payload from realtime_event where venue_id = $1 and event_type = 'item.86ed' and payload->>'batchId' = $2",
      [VENUE_A1, "off86_itemboeuf_0001"],
    );
    expect(events).toHaveLength(1);
    expect(events[0].payload).toMatchObject({
      scope: "item",
      menuItemIds: [ITEM.boeuf],
      reason: "stock_out",
    });
    const outbox = await rows(
      "select status, attempts, last_error from sync_outbox where venue_id = $1 and idempotency_key = $2",
      [VENUE_A1, "item.86ed:off86_itemboeuf_0001"],
    );
    expect(outbox[0]).toMatchObject({ status: "sent", attempts: 1, last_error: null });
    const propagationRows = await rows(
      "select channel, action, status from item_86_propagation where venue_id = $1 and batch_id = $2 order by channel",
      [VENUE_A1, "off86_itemboeuf_0001"],
    );
    expect(propagationRows).toHaveLength(5);
    expect(propagationRows.every((row) => row.action === "mark" && row.status === "done")).toBe(
      true,
    );

    // Idempotent replay with the same offline request id creates nothing new.
    const replay = await call("POST", boardUrl(), {
      token: kitchenToken,
      payload: {
        scope: "item",
        menuItemId: ITEM.boeuf,
        reason: "stock_out",
        clientRequestId: "off86_itemboeuf_0001",
        source: "offline",
      },
    });
    expect(replay.statusCode, replay.body).toBe(201);
    expect(
      replay.json().active.filter((entry) => entry.batchId === "off86_itemboeuf_0001"),
    ).toHaveLength(1);
    expect(
      await rows("select id from item_86 where venue_id = $1 and menu_item_id = $2", [
        VENUE_A1,
        ITEM.boeuf,
      ]),
    ).toHaveLength(1);
    expect(
      await rows("select id from audit_event where venue_id = $1 and action = 'item.86ed'", [
        VENUE_A1,
      ]),
    ).toHaveLength(1);

    // Ordering snapshot + send block (AT-86-02).
    const ordering = await call("GET", `/v1/venues/${VENUE_A1}/ordering`, {
      token: serverToken,
    });
    expect(ordering.statusCode, ordering.body).toBe(200);
    expect(ordering.json().items86).toContain(ITEM.boeuf);
    const boeufOrdering = ordering
      .json()
      .menu.categories.flatMap((category) => category.items)
      .find((item) => item.id === ITEM.boeuf);
    expect(boeufOrdering).toMatchObject({ is86: true });
    const blocked = await sendOrder([{ menuItemId: ITEM.boeuf }], "board86-blocked-0001");
    expect(blocked.statusCode, blocked.body).toBe(409);
    expect(blocked.json().errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "item_86" })]),
    );

    // QR menu overlay (AT-86-03) and KDS snapshot (AT-86-04).
    expect(await publicMenuItem(ITEM.boeuf)).toMatchObject({
      available: false,
      soldOut: true,
    });

    const kdsAfter = await call("GET", `/v1/venues/${VENUE_A1}/kds/tickets`, {
      token: kitchenToken,
    });
    expect(kdsAfter.json().items86).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          menuItemId: ITEM.boeuf,
          nameFr: "Bouf braisé",
          scope: "item",
          reason: "stock_out",
        }),
      ]),
    );
    // Existing sent order still present and bumpable (AT-86-05).
    const existingAfter = kdsAfter.json().tickets.find((ticket) => ticket.id === existingTicket.id);
    expect(existingAfter).toBeTruthy();
    const bumped = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/kds/tickets/${existingTicket.id}/bump`,
      { token: kitchenToken },
    );
    expect(bumped.statusCode, bumped.body).toBe(200);
    expect(bumped.json().bumped.some((ticket) => ticket.id === existingTicket.id)).toBe(true);

    // Restore: confirm + optional note + audit + channels re-enabled (AT-86-08).
    const restore = await call("DELETE", boardUrl("/off86_itemboeuf_0001"), {
      token: kitchenToken,
      payload: { note: "Retour en stock" },
    });
    expect(restore.statusCode, restore.body).toBe(200);
    const afterRestore = restore.json();
    expect(afterRestore.active).toEqual([]);
    expect(afterRestore.items.find((item) => item.id === ITEM.boeuf)).toMatchObject({
      state: "available",
      active86: null,
    });
    expect(afterRestore.summary.soldOutItems).toBe(0);
    const restoredRows = await rows(
      "select ended_at, restore_note, restored_by from item_86 where venue_id = $1 and menu_item_id = $2",
      [VENUE_A1, ITEM.boeuf],
    );
    expect(restoredRows[0].ended_at).not.toBeNull();
    expect(restoredRows[0]).toMatchObject({
      restore_note: "Retour en stock",
      restored_by: USER_IDS.kitchenA,
    });
    const restoreAudit = await rows(
      "select actor_id, before, after from audit_event where venue_id = $1 and action = 'item.restored'",
      [VENUE_A1],
    );
    expect(restoreAudit).toHaveLength(1);
    expect(restoreAudit[0].actor_id).toBe(USER_IDS.kitchenA);
    expect(restoreAudit[0].before).toMatchObject({
      active: true,
      batchId: "off86_itemboeuf_0001",
      menuItemIds: [ITEM.boeuf],
    });
    expect(restoreAudit[0].after).toMatchObject({
      active: false,
      restoreNote: "Retour en stock",
      menuItemIds: [ITEM.boeuf],
    });
    expect(
      await rows(
        "select payload from realtime_event where venue_id = $1 and event_type = 'item.restored' and payload->>'batchId' = $2",
        [VENUE_A1, "off86_itemboeuf_0001"],
      ),
    ).toHaveLength(1);
    const restoreOutbox = await rows(
      "select status, attempts from sync_outbox where venue_id = $1 and idempotency_key = $2",
      [VENUE_A1, "item.restored:off86_itemboeuf_0001"],
    );
    expect(restoreOutbox[0]).toMatchObject({ status: "sent", attempts: 1 });
    const restorePropagation = await rows(
      "select channel, status from item_86_propagation where venue_id = $1 and batch_id = $2 and action = 'restore'",
      [VENUE_A1, "off86_itemboeuf_0001"],
    );
    expect(restorePropagation).toHaveLength(5);
    expect(restorePropagation.every((row) => row.status === "done")).toBe(true);
    expect(await publicMenuItem(ITEM.boeuf)).toMatchObject({ available: true, soldOut: false });
    const orderingAfter = await call("GET", `/v1/venues/${VENUE_A1}/ordering`, {
      token: serverToken,
    });
    expect(orderingAfter.json().items86).not.toContain(ITEM.boeuf);
    const kdsRestored = await call("GET", `/v1/venues/${VENUE_A1}/kds/tickets`, {
      token: kitchenToken,
    });
    expect(kdsRestored.json().items86.some((item) => item.menuItemId === ITEM.boeuf)).toBe(false);
    const resent = await sendOrder([{ menuItemId: ITEM.boeuf }], "board86-resent-0001");
    expect(resent.statusCode, resent.body).toBe(200);

    // Idempotent restore replay produces no duplicate audit; unknown ids 404.
    const replayRestore = await call("DELETE", boardUrl("/off86_itemboeuf_0001"), {
      token: kitchenToken,
      payload: { note: "Encore" },
    });
    expect(replayRestore.statusCode, replayRestore.body).toBe(200);
    expect(
      await rows("select id from audit_event where venue_id = $1 and action = 'item.restored'", [
        VENUE_A1,
      ]),
    ).toHaveLength(1);
    const missing = await call("DELETE", boardUrl("/b86_missing_entry"), {
      token: kitchenToken,
      payload: {},
    });
    expect(missing.statusCode, missing.body).toBe(404);
  });

  it("expands ingredient-level 86 to every dependent item and lists dependents before confirm (AT-86-06)", async () => {
    const kitchenToken = await login(EMAILS.kitchenA, PASSWORDS.kitchenA);
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);

    const board = (await call("GET", boardUrl(), { token: kitchenToken })).json();
    const ingredient = board.ingredients.find((entry) => entry.key === "boeuf_braise");
    expect(ingredient).toMatchObject({
      nameFr: "Bœuf braisé",
      nameEn: "Braised beef",
      barOnly: false,
    });
    expect(ingredient.itemIds.sort()).toEqual([ITEM.boeuf, ITEM.pates].sort());
    expect(ingredient.dependentItems.map((item) => item.id).sort()).toEqual(
      [ITEM.boeuf, ITEM.pates].sort(),
    );

    const mark = await call("POST", boardUrl(), {
      token: kitchenToken,
      payload: {
        scope: "ingredient",
        ingredientKey: "boeuf_braise",
        reason: "ingredient_missing",
        note: "Livraison manquante",
        clientRequestId: "off86_ing_boeuf_0001",
      },
    });
    expect(mark.statusCode, mark.body).toBe(201);
    const afterMark = mark.json();
    const entry = afterMark.active[0];
    expect(entry).toMatchObject({
      batchId: "off86_ing_boeuf_0001",
      scope: "ingredient",
      ingredientKey: "boeuf_braise",
      ingredientNameFr: "Bœuf braisé",
      reason: "ingredient_missing",
    });
    expect([...entry.menuItemIds].sort()).toEqual([ITEM.boeuf, ITEM.pates].sort());
    expect(afterMark.items.find((item) => item.id === ITEM.boeuf).state).toBe("sold_out");
    expect(afterMark.items.find((item) => item.id === ITEM.pates).state).toBe("sold_out");
    expect(afterMark.items.find((item) => item.id === ITEM.salade).state).toBe("available");
    expect(afterMark.items.find((item) => item.id === ITEM.cocktail).state).toBe("available");
    expect(afterMark.summary).toMatchObject({ soldOutItems: 2, activeBatches: 1 });

    const itemRows = await rows(
      "select menu_item_id, scope, ingredient_key, batch_id from item_86 where venue_id = $1 and ended_at is null order by menu_item_id",
      [VENUE_A1],
    );
    expect(itemRows).toHaveLength(2);
    expect(itemRows.every((row) => row.batch_id === "off86_ing_boeuf_0001")).toBe(true);
    expect(
      itemRows.every((row) => row.scope === "ingredient" && row.ingredient_key === "boeuf_braise"),
    ).toBe(true);
    const audit = await rows(
      "select after from audit_event where venue_id = $1 and action = 'item.86ed'",
      [VENUE_A1],
    );
    expect(audit).toHaveLength(1);
    expect(audit[0].after).toMatchObject({
      scope: "ingredient",
      ingredientKey: "boeuf_braise",
      ingredientNameFr: "Bœuf braisé",
      reason: "ingredient_missing",
    });
    expect([...audit[0].after.menuItemIds].sort()).toEqual([ITEM.boeuf, ITEM.pates].sort());

    const ordering = (
      await call("GET", `/v1/venues/${VENUE_A1}/ordering`, { token: serverToken })
    ).json();
    expect(ordering.items86).toEqual(expect.arrayContaining([ITEM.boeuf, ITEM.pates]));
    expect(ordering.items86).not.toContain(ITEM.salade);
    expect(await publicMenuItem(ITEM.boeuf)).toMatchObject({ soldOut: true });
    expect(await publicMenuItem(ITEM.pates)).toMatchObject({ soldOut: true });
    expect(await publicMenuItem(ITEM.salade)).toMatchObject({ soldOut: false });

    const blocked = await sendOrder([{ menuItemId: ITEM.pates }], "board86-ing-blocked-0001");
    expect(blocked.statusCode, blocked.body).toBe(409);
    expect(blocked.json().errors[0]).toMatchObject({ code: "item_86" });

    const kds = await call("GET", `/v1/venues/${VENUE_A1}/kds/tickets`, { token: kitchenToken });
    const soldOutIds = kds.json().items86.map((item) => item.menuItemId);
    expect(soldOutIds).toEqual(expect.arrayContaining([ITEM.boeuf, ITEM.pates]));

    // Duplicate ingredient or overlapped item marks are rejected.
    const duplicateIngredient = await call("POST", boardUrl(), {
      token: kitchenToken,
      payload: {
        scope: "ingredient",
        ingredientKey: "boeuf_braise",
        reason: "stock_out",
      },
    });
    expect(duplicateIngredient.statusCode, duplicateIngredient.body).toBe(409);
    expect(duplicateIngredient.json().errors[0]).toMatchObject({ code: "already_86ed" });
    const duplicateItem = await call("POST", boardUrl(), {
      token: kitchenToken,
      payload: { scope: "item", menuItemId: ITEM.boeuf, reason: "stock_out" },
    });
    expect(duplicateItem.statusCode, duplicateItem.body).toBe(409);

    const restored = await call("DELETE", boardUrl("/off86_ing_boeuf_0001"), {
      token: kitchenToken,
      payload: { note: "Réapprovisionné" },
    });
    expect(restored.statusCode, restored.body).toBe(200);
    expect(restored.json().active).toEqual([]);
    expect(restored.json().summary.soldOutItems).toBe(0);
    expect(await publicMenuItem(ITEM.boeuf)).toMatchObject({ soldOut: false });
    expect(await publicMenuItem(ITEM.pates)).toMatchObject({ soldOut: false });
    const ended = await rows(
      "select ended_at, restore_note from item_86 where venue_id = $1 and batch_id = $2",
      [VENUE_A1, "off86_ing_boeuf_0001"],
    );
    expect(ended).toHaveLength(2);
    expect(
      ended.every((row) => row.ended_at !== null && row.restore_note === "Réapprovisionné"),
    ).toBe(true);
    expect(
      await rows("select id from audit_event where venue_id = $1 and action = 'item.restored'", [
        VENUE_A1,
      ]),
    ).toHaveLength(1);
  });

  it("keeps Vif channels disabled when POS propagation fails, exposes the failed channel, and retries from the queue (AT-86-07)", async () => {
    const kitchenToken = await login(EMAILS.kitchenA, PASSWORDS.kitchenA);
    const managerToken = await login(EMAILS.managerA, PASSWORDS.managerA);
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
    await pool.query("update integration_connection set status = 'disconnected' where id = $1", [
      CONNECTION,
    ]);

    const mark = await call("POST", boardUrl(), {
      token: kitchenToken,
      payload: {
        scope: "item",
        menuItemId: ITEM.cocktail,
        reason: "quality",
        clientRequestId: "off86_pos_fail_0001",
      },
    });
    expect(mark.statusCode, mark.body).toBe(201);
    const snapshot = mark.json();
    const entry = snapshot.active[0];
    const channels = Object.fromEntries(
      entry.channels.map((channel) => [channel.channel, channel]),
    );
    expect(channels.kitchen.status).toBe("done");
    expect(channels.ordering.status).toBe("done");
    expect(channels.qr.status).toBe("done");
    expect(channels.delivery.status).toBe("done");
    expect(channels.pos).toMatchObject({
      status: "failed",
      attempts: 1,
      lastError: "pos_disconnected",
      externalRef: null,
      acknowledgedAt: null,
    });
    expect(snapshot.summary.failedChannels).toBe(1);
    expect(snapshot.items.find((item) => item.id === ITEM.cocktail).state).toBe("sold_out");
    const failedOutbox = await rows(
      "select status, attempts, last_error from sync_outbox where venue_id = $1 and idempotency_key = $2",
      [VENUE_A1, "item.86ed:off86_pos_fail_0001"],
    );
    expect(failedOutbox[0]).toMatchObject({
      status: "failed",
      attempts: 1,
      last_error: "pos_disconnected",
    });

    // Vif channels are disabled even though POS failed.
    const ordering = await call("GET", `/v1/venues/${VENUE_A1}/ordering`, {
      token: serverToken,
    });
    expect(ordering.statusCode, ordering.body).toBe(200);
    expect(ordering.json().items86).toContain(ITEM.cocktail);
    expect(await publicMenuItem(ITEM.cocktail)).toMatchObject({ soldOut: true });
    const kds = await call("GET", `/v1/venues/${VENUE_A1}/kds/tickets`, {
      token: kitchenToken,
    });
    expect(kds.json().items86.some((item) => item.menuItemId === ITEM.cocktail)).toBe(true);
    const blocked = await sendOrder([{ menuItemId: ITEM.cocktail }], "board86-pos-blocked-0001");
    expect(blocked.statusCode, blocked.body).toBe(409);

    // Reconnect the sandbox POS and retry from the queue.
    await pool.query(
      "update integration_connection set status = 'connected', credentials_ref = 'vault://local-sandbox/lightspeed' where id = $1",
      [CONNECTION],
    );
    const retry = await call("POST", boardUrl("/off86_pos_fail_0001/retry"), {
      token: managerToken,
    });
    expect(retry.statusCode, retry.body).toBe(200);
    const retried = retry.json().active[0];
    const retriedPos = retried.channels.find((channel) => channel.channel === "pos");
    expect(retriedPos).toMatchObject({
      status: "done",
      attempts: 2,
      lastError: null,
    });
    expect(retriedPos.externalRef).toMatch(/^ls_sbx_/);
    expect(retriedPos.acknowledgedAt).not.toBeNull();
    expect(retry.json().summary.failedChannels).toBe(0);
    expect(
      await rows(
        "select status, attempts, last_error from sync_outbox where venue_id = $1 and idempotency_key = $2",
        [VENUE_A1, "item.86ed:off86_pos_fail_0001"],
      ),
    ).toEqual([{ status: "sent", attempts: 2, last_error: null }]);
    expect(
      await rows("select id from audit_event where venue_id = $1 and action = 'item.86ed'", [
        VENUE_A1,
      ]),
    ).toHaveLength(1);

    // A retry with nothing failed is an idempotent no-op.
    const noop = await call("POST", boardUrl("/off86_pos_fail_0001/retry"), {
      token: managerToken,
    });
    expect(noop.statusCode, noop.body).toBe(200);
    expect(noop.json().active[0].channels.find((c) => c.channel === "pos").attempts).toBe(2);

    // Restore clears the Vif channels and acknowledges POS restore.
    const restored = await call("DELETE", boardUrl("/off86_pos_fail_0001"), {
      token: managerToken,
      payload: {},
    });
    expect(restored.statusCode, restored.body).toBe(200);
    expect(restored.json().active).toEqual([]);
    expect(await publicMenuItem(ITEM.cocktail)).toMatchObject({ soldOut: false });
    const restorePos = await rows(
      "select status, external_ref from item_86_propagation where venue_id = $1 and batch_id = $2 and action = 'restore' and channel = 'pos'",
      [VENUE_A1, "off86_pos_fail_0001"],
    );
    expect(restorePos[0].status).toBe("done");
    expect(restorePos[0].external_ref).toMatch(/^ls_sbx_/);
  });

  it("enforces kitchen/manager RBAC, bartender bar-only scope, validation, and tenant isolation (AT-86-10/11)", async () => {
    const tokens = {
      owner: await login(EMAILS.ownerA, PASSWORDS.ownerA),
      manager: await login(EMAILS.managerA, PASSWORDS.managerA),
      host: await login(EMAILS.hostA, PASSWORDS.hostA),
      server: await login(EMAILS.serverA, PASSWORDS.serverA),
      accountant: await login(EMAILS.accountantA, PASSWORDS.accountantA),
      kitchen: await login(EMAILS.kitchenA, PASSWORDS.kitchenA),
      kitchenManager: await login(EMAILS.kitchenManagerA, PASSWORDS.kitchenManagerA),
      bartender: await login(BARTENDER_EMAIL, PASSWORDS.serverA),
      ownerB: await login(EMAILS.ownerB, PASSWORDS.ownerB),
    };

    const anonymous = await call("GET", boardUrl());
    expect(anonymous.statusCode).toBe(401);

    // Server, host, accountant cannot view/modify 86 as kitchen roles do.
    const serverMark = await call("POST", boardUrl(), {
      token: tokens.server,
      payload: { scope: "item", menuItemId: ITEM.boeuf, reason: "stock_out" },
    });
    expect(serverMark.statusCode, serverMark.body).toBe(403);
    const hostMark = await call("POST", boardUrl(), {
      token: tokens.host,
      payload: { scope: "item", menuItemId: ITEM.boeuf, reason: "stock_out" },
    });
    expect(hostMark.statusCode, hostMark.body).toBe(403);
    const accountantMark = await call("POST", boardUrl(), {
      token: tokens.accountant,
      payload: { scope: "item", menuItemId: ITEM.boeuf, reason: "stock_out" },
    });
    expect(accountantMark.statusCode, accountantMark.body).toBe(403);
    const serverBoard = await call("GET", boardUrl(), { token: tokens.server });
    expect(serverBoard.statusCode, serverBoard.body).toBe(200);
    const accountantBoard = await call("GET", boardUrl(), { token: tokens.accountant });
    expect(accountantBoard.statusCode, accountantBoard.body).toBe(200);
    expect(accountantBoard.json().items.length).toBeGreaterThan(0);

    // Bartender may not 86 food items (403) but may 86 bar items.
    const bartenderFood = await call("POST", boardUrl(), {
      token: tokens.bartender,
      payload: { scope: "item", menuItemId: ITEM.boeuf, reason: "stock_out" },
    });
    expect(bartenderFood.statusCode, bartenderFood.body).toBe(403);
    const bartenderIngredient = await call("POST", boardUrl(), {
      token: tokens.bartender,
      payload: { scope: "ingredient", ingredientKey: "boeuf_braise", reason: "stock_out" },
    });
    expect(bartenderIngredient.statusCode, bartenderIngredient.body).toBe(403);
    const bartenderBar = await call("POST", boardUrl(), {
      token: tokens.bartender,
      payload: { scope: "item", menuItemId: ITEM.cocktail, reason: "stock_out" },
    });
    expect(bartenderBar.statusCode, bartenderBar.body).toBe(201);
    const barBatch = bartenderBar.json().active[0].batchId;
    const bartenderRestore = await call("DELETE", boardUrl(`/${barBatch}`), {
      token: tokens.bartender,
      payload: {},
    });
    expect(bartenderRestore.statusCode, bartenderRestore.body).toBe(200);

    // Owner/manager/kitchen_manager/kitchen can mark food items; restaurant-wide restore needs those roles too.
    const managerMark = await call("POST", boardUrl(), {
      token: tokens.manager,
      payload: { scope: "item", menuItemId: ITEM.boeuf, reason: "quality" },
    });
    expect(managerMark.statusCode, managerMark.body).toBe(201);
    const managerBatch = managerMark.json().active[0].batchId;
    const serverRestore = await call("DELETE", boardUrl(`/${managerBatch}`), {
      token: tokens.server,
      payload: {},
    });
    expect(serverRestore.statusCode, serverRestore.body).toBe(403);
    const bartenderRestoreFood = await call("DELETE", boardUrl(`/${managerBatch}`), {
      token: tokens.bartender,
      payload: {},
    });
    expect(bartenderRestoreFood.statusCode, bartenderRestoreFood.body).toBe(403);
    for (const kitchenRole of [tokens.kitchenManager, tokens.kitchen, tokens.owner]) {
      const allowed = await call("GET", boardUrl(), { token: kitchenRole });
      expect(allowed.statusCode, allowed.body).toBe(200);
    }
    const ownerRestore = await call("DELETE", boardUrl(`/${managerBatch}`), {
      token: tokens.owner,
      payload: { note: "Corrigé" },
    });
    expect(ownerRestore.statusCode, ownerRestore.body).toBe(200);

    // Denials are audited as rbac.denied.
    const deniedAudits = await rows(
      `select actor_id, after from audit_event
       where tenant_id = $1 and action = 'rbac.denied'
         and after->>'action' = 'mark_restore_86'`,
      [TENANT_A],
    );
    expect(deniedAudits.some((row) => row.actor_id === USER_IDS.serverA)).toBe(true);
    expect(deniedAudits.some((row) => row.actor_id === BARTENDER_USER_ID)).toBe(true);
    expect(deniedAudits.some((row) => row.actor_id === USER_IDS.hostA)).toBe(true);

    // Cross-tenant access is forbidden.
    const crossBoard = await call("GET", `/v1/venues/${VENUE_B1}/86`, { token: tokens.owner });
    expect(crossBoard.statusCode, crossBoard.body).toBe(403);
    const otherTenant = await call("GET", boardUrl(), { token: tokens.ownerB });
    expect(otherTenant.statusCode, otherTenant.body).toBe(403);

    // Validation errors.
    const badReason = await call("POST", boardUrl(), {
      token: tokens.kitchen,
      payload: { scope: "item", menuItemId: ITEM.salade, reason: "parce_que" },
    });
    expect(badReason.statusCode, badReason.body).toBe(422);
    const missingItem = await call("POST", boardUrl(), {
      token: tokens.kitchen,
      payload: { scope: "item", menuItemId: "mit_missing", reason: "stock_out" },
    });
    expect(missingItem.statusCode, missingItem.body).toBe(422);
    expect(missingItem.json().errors[0]).toMatchObject({ code: "item_not_found" });
    const missingIngredient = await call("POST", boardUrl(), {
      token: tokens.kitchen,
      payload: { scope: "ingredient", ingredientKey: "unknown", reason: "stock_out" },
    });
    expect(missingIngredient.statusCode, missingIngredient.body).toBe(422);
    expect(missingIngredient.json().errors[0]).toMatchObject({ code: "ingredient_not_found" });
    const badClientId = await call("POST", boardUrl(), {
      token: tokens.kitchen,
      payload: {
        scope: "item",
        menuItemId: ITEM.salade,
        reason: "stock_out",
        clientRequestId: "bad id!",
      },
    });
    expect(badClientId.statusCode, badClientId.body).toBe(422);
    const unknownRetry = await call("POST", boardUrl("/b86_missing/retry"), {
      token: tokens.kitchen,
    });
    expect(unknownRetry.statusCode, unknownRetry.body).toBe(404);
  });

  it("syncs offline-source 86 and restore idempotently on reconnect, with simulated POS rejection and retry", async () => {
    const kitchenToken = await login(EMAILS.kitchenA, PASSWORDS.kitchenA);
    await pool.query(
      "update integration_connection set credentials_ref = 'vault://local-sandbox/fail' where id = $1",
      [CONNECTION],
    );
    const payload = {
      scope: "item",
      menuItemId: ITEM.salade,
      reason: "other",
      note: "Coupure WAN",
      clientRequestId: "off86_offline_sync_0001",
      source: "offline",
    };
    const first = await call("POST", boardUrl(), { token: kitchenToken, payload });
    expect(first.statusCode, first.body).toBe(201);
    const marked = first.json();
    expect(marked.active[0]).toMatchObject({
      batchId: "off86_offline_sync_0001",
      source: "offline",
      reason: "other",
      note: "Coupure WAN",
    });
    expect(marked.active[0].channels.find((c) => c.channel === "pos")).toMatchObject({
      status: "failed",
      lastError: "pos_rejected",
    });
    // Offline replay from the hub after reconnect is idempotent.
    const replay = await call("POST", boardUrl(), { token: kitchenToken, payload });
    expect(replay.statusCode, replay.body).toBe(201);
    expect(
      await rows("select id from item_86 where venue_id = $1 and batch_id = $2", [
        VENUE_A1,
        "off86_offline_sync_0001",
      ]),
    ).toHaveLength(1);
    expect(
      await rows("select id from audit_event where venue_id = $1 and action = 'item.86ed'", [
        VENUE_A1,
      ]),
    ).toHaveLength(1);

    await pool.query(
      "update integration_connection set credentials_ref = 'vault://local-sandbox/lightspeed' where id = $1",
      [CONNECTION],
    );
    const retry = await call("POST", boardUrl("/off86_offline_sync_0001/retry"), {
      token: kitchenToken,
    });
    expect(retry.statusCode, retry.body).toBe(200);
    expect(
      retry.json().active[0].channels.find((channel) => channel.channel === "pos"),
    ).toMatchObject({ status: "done", attempts: 2 });

    // Restore with the same offline batch id; replays stay single-audit.
    const restore = await call("DELETE", boardUrl("/off86_offline_sync_0001"), {
      token: kitchenToken,
      payload: { note: "Retour réseau" },
    });
    expect(restore.statusCode, restore.body).toBe(200);
    const restoreReplay = await call("DELETE", boardUrl("/off86_offline_sync_0001"), {
      token: kitchenToken,
      payload: { note: "Retour réseau" },
    });
    expect(restoreReplay.statusCode, restoreReplay.body).toBe(200);
    expect(
      await rows("select id from audit_event where venue_id = $1 and action = 'item.restored'", [
        VENUE_A1,
      ]),
    ).toHaveLength(1);
    expect(restore.json().active).toEqual([]);
  });
});
