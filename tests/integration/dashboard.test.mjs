import { performance } from "node:perf_hooks";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, loadRootEnv } from "../../apps/api/dist/index.js";
import {
  createDb,
  createPool,
  defaultSeedBatches,
  resolveDatabaseConfig,
  runMigrations,
  runSeedBatches,
} from "../../packages/db/dist/index.js";
import {
  cleanupFixtures,
  EMAILS,
  installFixtures,
  PASSWORDS,
  TENANT_A,
  VENUE_A1,
  VENUE_B1,
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
let app;

const summaryUrl = `/v1/venues/${VENUE_A1}/reports/summary`;
const EDT = "-04:00";
const EST = "-05:00";

const FLOOR_SALLE = "flr_dsh_salle";
const FLOOR_BAR = "flr_dsh_bar";
const FLOOR_TERRASSE = "flr_dsh_terrasse";
const FLOOR_SALLE_DRAFT = "flr_dsh_salle_v2";
const SECTION_SALLE = "sec_dsh_salle";
const SECTION_BAR = "sec_dsh_bar";
const SECTION_TERRASSE = "sec_dsh_terrasse";
const TABLE_D01 = "tbl_dsh_d01";
const TABLE_D02 = "tbl_dsh_d02";
const TABLE_B01 = "tbl_dsh_b01";
const TABLE_PAT01 = "tbl_dsh_pat01";
const TABLE_PAT02 = "tbl_dsh_pat02";
const TABLE_DRAFT = "tbl_dsh_draft";
const STATION = "stn_dsh_grill";
const MENU = "men_dsh_v1";

const CATEGORIES = [
  ["cat_dsh_entrees", "Entrées", "Starters"],
  ["cat_dsh_plats", "Plats principaux", "Mains"],
  ["cat_dsh_desserts", "Desserts", "Desserts"],
  ["cat_dsh_vin", "Vin", "Wine"],
  ["cat_dsh_cocktails", "Cocktails", "Cocktails"],
  ["cat_dsh_biere", "Bière", "Beer"],
  ["cat_dsh_snacks", "Bar snacks", "Bar snacks"],
];

const MENU_ITEMS = {
  soupe: {
    id: "itm_dsh_soupe",
    categoryId: "cat_dsh_entrees",
    nameFr: "Soupe du jour",
    priceCents: 1000,
  },
  saumon: {
    id: "itm_dsh_saumon",
    categoryId: "cat_dsh_plats",
    nameFr: "Saumon grillé",
    priceCents: 3000,
  },
  poulet: {
    id: "itm_dsh_poulet",
    categoryId: "cat_dsh_plats",
    nameFr: "Poulet rôti",
    priceCents: 2800,
  },
  tarte: {
    id: "itm_dsh_tarte",
    categoryId: "cat_dsh_desserts",
    nameFr: "Tarte au sucre",
    priceCents: 900,
  },
  vin: { id: "itm_dsh_vin", categoryId: "cat_dsh_vin", nameFr: "Verre de vin", priceCents: 1400 },
  spritz: {
    id: "itm_dsh_spritz",
    categoryId: "cat_dsh_cocktails",
    nameFr: "Orme Spritz",
    priceCents: 1500,
  },
  biere: {
    id: "itm_dsh_biere",
    categoryId: "cat_dsh_biere",
    nameFr: "Boréale rousse",
    priceCents: 900,
  },
  olives: {
    id: "itm_dsh_olives",
    categoryId: "cat_dsh_snacks",
    nameFr: "Olives marinées",
    priceCents: 600,
  },
};
const MODIFIER_OPTION = "mop_dsh_apoint";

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

async function setupDashboardFixture() {
  await pool.query(
    `insert into station (id, tenant_id, venue_id, name, sort_order)
     values ($1, $2, $3, 'grill', 1)`,
    [STATION, TENANT_A, VENUE_A1],
  );
  const floors = [
    [FLOOR_SALLE, "Salle", 1, "published"],
    [FLOOR_BAR, "Bar", 1, "published"],
    [FLOOR_TERRASSE, "Terrasse", 1, "published"],
    [FLOOR_SALLE_DRAFT, "Salle", 2, "draft"],
  ];
  for (const [id, name, version, status] of floors) {
    await pool.query(
      `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
       values ($1, $2, $3, $4, 1200, 800, $5, $6, case when $6 = 'published' then now() else null end)`,
      [id, TENANT_A, VENUE_A1, name, version, status],
    );
  }
  const sections = [
    [SECTION_SALLE, FLOOR_SALLE, "A", "Façade", "amber", 1],
    [SECTION_BAR, FLOOR_BAR, "C", "Bar", "indigo", 2],
    [SECTION_TERRASSE, FLOOR_TERRASSE, "T", "Terrasse", "moss", 3],
  ];
  for (const [id, floorId, code, name, color, sortOrder] of sections) {
    await pool.query(
      `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, TENANT_A, VENUE_A1, floorId, code, name, color, sortOrder],
    );
  }
  const tables = [
    [TABLE_D01, FLOOR_SALLE, SECTION_SALLE, "D01", 4],
    [TABLE_D02, FLOOR_SALLE, SECTION_SALLE, "D02", 2],
    [TABLE_B01, FLOOR_BAR, SECTION_BAR, "B01", 4],
    [TABLE_PAT01, FLOOR_TERRASSE, SECTION_TERRASSE, "PAT01", 4],
    [TABLE_PAT02, FLOOR_TERRASSE, SECTION_TERRASSE, "PAT02", 4],
    [TABLE_DRAFT, FLOOR_SALLE_DRAFT, SECTION_SALLE, "D99", 10],
  ];
  for (const [index, [id, floorId, sectionId, label, seats]] of tables.entries()) {
    await pool.query(
      `insert into "table"
         (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h,
          joinable, accessible, status)
       values ($1, $2, $3, $4, $5, $6, $7, 'square', $8, 60, 96, 72, false, false, 'available')`,
      [id, TENANT_A, VENUE_A1, floorId, sectionId, label, seats, 60 + index * 140],
    );
  }
  await pool.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ($1, $2, $3, 'Carte dashboard', 'fr-CA', 1, 'published', now())`,
    [MENU, TENANT_A, VENUE_A1],
  );
  for (const [index, [id, name, nameEn]] of CATEGORIES.entries()) {
    await pool.query(
      `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [id, TENANT_A, VENUE_A1, MENU, name, nameEn, index + 1],
    );
  }
  for (const [index, item] of Object.values(MENU_ITEMS).entries()) {
    await pool.query(
      `insert into menu_item
         (id, tenant_id, venue_id, category_id, name_fr, name_en, price_cents, tax_class, station_id, sort_order)
       values ($1, $2, $3, $4, $5, $5, $6, 'prepared_food', $7, $8)`,
      [
        item.id,
        TENANT_A,
        VENUE_A1,
        item.categoryId,
        item.nameFr,
        item.priceCents,
        STATION,
        index + 1,
      ],
    );
  }
  await pool.query(
    `insert into modifier_group (id, tenant_id, venue_id, menu_item_id, name_fr, name_en, min, max, required, sort_order)
     values ('mgr_dsh_cuisson', $1, $2, $3, 'Cuisson', 'Doneness', 0, 1, false, 1)`,
    [TENANT_A, VENUE_A1, MENU_ITEMS.saumon.id],
  );
  await pool.query(
    `insert into modifier_option (id, tenant_id, venue_id, group_id, name_fr, name_en, price_delta_cents, sort_order)
     values ($1, $2, $3, 'mgr_dsh_cuisson', 'À point', 'Medium', 200, 1)`,
    [MODIFIER_OPTION, TENANT_A, VENUE_A1],
  );
}

async function insertSession({
  id,
  tableId,
  covers,
  openedAt,
  closedAt,
  status = "closed",
  items = [],
  discountCents = 0,
}) {
  await pool.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, covers, status, opened_at, closed_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, TENANT_A, VENUE_A1, tableId, covers, status, openedAt, closedAt],
  );
  const orderId = `ord_${id}`;
  const orderStatus = status === "closed" ? "closed" : "open";
  await pool.query(
    `insert into "order"
       (id, tenant_id, venue_id, table_session_id, status, channel, opened_at, closed_at)
     values ($1, $2, $3, $4, $5, 'dine_in', $6, $7)`,
    [orderId, TENANT_A, VENUE_A1, id, orderStatus, openedAt, closedAt],
  );
  let subtotalCents = 0;
  for (const [index, item] of items.entries()) {
    const menuItem = MENU_ITEMS[item.key];
    const orderItemId = `${orderId}_i${index + 1}`;
    const delta = item.modifierDeltaCents ?? 0;
    const qty = item.qty ?? 1;
    await pool.query(
      `insert into order_item
         (id, tenant_id, venue_id, order_id, menu_item_id, seat, course, qty, status, price_cents, created_at)
       values ($1, $2, $3, $4, $5, $6, 'main', $7, $8, $9, $10)`,
      [
        orderItemId,
        TENANT_A,
        VENUE_A1,
        orderId,
        menuItem.id,
        index + 1,
        qty,
        item.status ?? "bumped",
        menuItem.priceCents,
        openedAt,
      ],
    );
    if (delta > 0) {
      await pool.query(
        `insert into order_item_modifier
           (id, tenant_id, venue_id, order_item_id, modifier_option_id, price_delta_cents)
         values ($1, $2, $3, $4, $5, $6)`,
        [`oim_${orderItemId}`, TENANT_A, VENUE_A1, orderItemId, MODIFIER_OPTION, delta],
      );
    }
    if (item.status !== "voided") {
      subtotalCents += qty * (menuItem.priceCents + delta);
    }
  }
  const discounted = subtotalCents - discountCents;
  const gstCents = Math.round(discounted * 0.05);
  const qstCents = Math.round(discounted * 0.09975);
  const taxCents = gstCents + qstCents;
  const totalCents = discounted + taxCents;
  await pool.query(
    `insert into "check"
       (id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents, gst_cents,
        qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents, created_at, closed_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 0, 0, $11, $12, $13)`,
    [
      `chk_${id}`,
      TENANT_A,
      VENUE_A1,
      orderId,
      orderStatus,
      subtotalCents,
      discountCents,
      gstCents,
      qstCents,
      taxCents,
      totalCents,
      openedAt,
      orderStatus === "closed" ? closedAt : null,
    ],
  );
}

async function insertReservation({
  id,
  partySize,
  startAt,
  status,
  source = "phone",
  tableId = TABLE_D01,
}) {
  await pool.query(
    `insert into reservation
       (id, tenant_id, venue_id, party_size, start_at, duration_min, status, source, table_id)
     values ($1, $2, $3, $4, $5, 105, $6, $7, $8)`,
    [id, TENANT_A, VENUE_A1, partySize, startAt, status, source, tableId],
  );
}

async function insertWaitlist({
  id,
  partySize = 2,
  status,
  createdAt,
  seatedAt = null,
  calledAt = null,
  actualWaitMin = null,
}) {
  await pool.query(
    `insert into waitlist_entry
       (id, tenant_id, venue_id, party_size, quoted_min, quoted_max, status, actual_wait_min,
        called_at, created_at, seated_at)
     values ($1, $2, $3, $4, 20, 30, $5, $6, $7, $8, $9)`,
    [id, TENANT_A, VENUE_A1, partySize, status, actualWaitMin, calledAt, createdAt, seatedAt],
  );
}

async function setupDataset() {
  // --- Previous Sunday 2027-03-14 (EDT): brunch 2 covers, dinner 6 covers ---
  await insertSession({
    id: "dsh_p_br1",
    tableId: TABLE_D02,
    covers: 2,
    openedAt: `2027-03-14T10:30:00${EDT}`,
    closedAt: `2027-03-14T12:00:00${EDT}`,
    items: [
      { key: "tarte", qty: 1 },
      { key: "vin", qty: 1 },
    ],
  });
  await insertSession({
    id: "dsh_p_d1",
    tableId: TABLE_D01,
    covers: 2,
    openedAt: `2027-03-14T17:30:00${EDT}`,
    closedAt: `2027-03-14T19:00:00${EDT}`,
    items: [
      { key: "saumon", qty: 1 },
      { key: "vin", qty: 1 },
    ],
  });
  await insertSession({
    id: "dsh_p_d2",
    tableId: TABLE_B01,
    covers: 4,
    openedAt: `2027-03-14T19:00:00${EDT}`,
    closedAt: `2027-03-14T21:00:00${EDT}`,
    items: [
      { key: "poulet", qty: 2 },
      { key: "biere", qty: 2 },
      { key: "tarte", qty: 1 },
    ],
  });

  // --- Sunday 2027-03-21 (EDT): brunch (5 covers) + dinner (8 covers) ---
  await insertSession({
    id: "dsh_br1",
    tableId: TABLE_D02,
    covers: 2,
    openedAt: `2027-03-21T10:15:00${EDT}`,
    closedAt: `2027-03-21T11:45:00${EDT}`,
    items: [
      { key: "tarte", qty: 1 },
      { key: "spritz", qty: 2 },
    ],
  });
  await insertSession({
    id: "dsh_br2",
    tableId: TABLE_B01,
    covers: 3,
    openedAt: `2027-03-21T11:30:00${EDT}`,
    closedAt: `2027-03-21T13:15:00${EDT}`,
    items: [
      { key: "poulet", qty: 1 },
      { key: "vin", qty: 1 },
      { key: "olives", qty: 1 },
    ],
  });
  await insertSession({
    id: "dsh_d1",
    tableId: TABLE_D01,
    covers: 2,
    openedAt: `2027-03-21T17:30:00${EDT}`,
    closedAt: `2027-03-21T19:00:00${EDT}`,
    items: [
      { key: "saumon", qty: 1, modifierDeltaCents: 200 },
      { key: "saumon", qty: 1 },
      { key: "vin", qty: 2 },
      { key: "soupe", qty: 1, status: "voided" },
    ],
  });
  await insertSession({
    id: "dsh_d2",
    tableId: TABLE_D01,
    covers: 4,
    openedAt: `2027-03-21T19:00:00${EDT}`,
    closedAt: `2027-03-21T20:45:00${EDT}`,
    discountCents: 800,
    items: [
      { key: "poulet", qty: 2 },
      { key: "saumon", qty: 1 },
      { key: "vin", qty: 1 },
      { key: "tarte", qty: 1 },
      { key: "biere", qty: 1 },
    ],
  });
  await insertSession({
    id: "dsh_d3",
    tableId: TABLE_B01,
    covers: 2,
    openedAt: `2027-03-21T20:00:00${EDT}`,
    closedAt: `2027-03-21T22:00:00${EDT}`,
    items: [
      { key: "spritz", qty: 1 },
      { key: "olives", qty: 1 },
      { key: "soupe", qty: 1 },
      { key: "poulet", qty: 1 },
    ],
  });
  // Late-night session at 01:30 local on 2027-03-21 belongs to service day 2027-03-20.
  await insertSession({
    id: "dsh_late",
    tableId: TABLE_D01,
    covers: 2,
    openedAt: `2027-03-21T01:30:00${EDT}`,
    closedAt: `2027-03-21T02:45:00${EDT}`,
    items: [
      { key: "tarte", qty: 1 },
      { key: "vin", qty: 1 },
    ],
  });

  // --- Tuesday 2027-03-23 (EDT): one closed table and one still-open table ---
  await insertSession({
    id: "dsh_i1",
    tableId: TABLE_D01,
    covers: 2,
    openedAt: `2027-03-23T17:30:00${EDT}`,
    closedAt: `2027-03-23T18:45:00${EDT}`,
    items: [
      { key: "saumon", qty: 1 },
      { key: "vin", qty: 1 },
    ],
  });
  await insertSession({
    id: "dsh_i2",
    tableId: TABLE_D02,
    covers: 2,
    openedAt: `2027-03-23T19:00:00${EDT}`,
    closedAt: null,
    status: "open",
  });

  // --- Tuesday 2027-05-04 (EDT, patio open): 4 covers on the terrace ---
  await insertSession({
    id: "dsh_may",
    tableId: TABLE_PAT01,
    covers: 4,
    openedAt: `2027-05-04T17:30:00${EDT}`,
    closedAt: `2027-05-04T19:15:00${EDT}`,
    items: [
      { key: "saumon", qty: 2 },
      { key: "spritz", qty: 1 },
    ],
  });

  // --- Sunday 2027-03-21 reservations (dinner 6 rows, brunch 2 rows) ---
  const dinnerReservations = [
    ["dsh_res_d1", 2, "17:30", "completed", TABLE_D01],
    ["dsh_res_d2", 4, "19:00", "completed", TABLE_D01],
    ["dsh_res_d3", 2, "20:00", "completed", TABLE_B01],
    ["dsh_res_d4", 4, "19:15", "no_show", TABLE_D01],
    ["dsh_res_d5", 2, "18:00", "cancelled", TABLE_D02],
    ["dsh_res_d6", 2, "20:30", "confirmed", TABLE_B01],
  ];
  for (const [id, partySize, time, status, tableId] of dinnerReservations) {
    await insertReservation({
      id,
      partySize,
      startAt: `2027-03-21T${time}:00${EDT}`,
      status,
      tableId,
    });
  }
  await insertReservation({
    id: "dsh_res_b1",
    partySize: 2,
    startAt: `2027-03-21T10:30:00${EDT}`,
    status: "completed",
    tableId: TABLE_D02,
  });
  await insertReservation({
    id: "dsh_res_b2",
    partySize: 2,
    startAt: `2027-03-21T11:00:00${EDT}`,
    status: "no_show",
    tableId: TABLE_D02,
  });

  // --- Sunday 2027-03-21 waitlist (dinner 5 entries, brunch 2 entries) ---
  await insertWaitlist({
    id: "dsh_wl_d1",
    status: "seated",
    createdAt: `2027-03-21T18:00:00${EDT}`,
    calledAt: `2027-03-21T18:20:00${EDT}`,
    seatedAt: `2027-03-21T18:25:00${EDT}`,
    actualWaitMin: 25,
  });
  await insertWaitlist({
    id: "dsh_wl_d2",
    status: "left",
    createdAt: `2027-03-21T19:00:00${EDT}`,
    calledAt: `2027-03-21T19:10:00${EDT}`,
  });
  await insertWaitlist({ id: "dsh_wl_d3", status: "left", createdAt: `2027-03-21T19:30:00${EDT}` });
  await insertWaitlist({ id: "dsh_wl_d4", status: "left", createdAt: `2027-03-21T20:00:00${EDT}` });
  await insertWaitlist({
    id: "dsh_wl_d5",
    status: "removed",
    createdAt: `2027-03-21T20:15:00${EDT}`,
  });
  await insertWaitlist({
    id: "dsh_wl_b1",
    status: "seated",
    createdAt: `2027-03-21T11:00:00${EDT}`,
    calledAt: `2027-03-21T11:10:00${EDT}`,
    seatedAt: `2027-03-21T11:15:00${EDT}`,
    actualWaitMin: 15,
  });
  await insertWaitlist({ id: "dsh_wl_b2", status: "left", createdAt: `2027-03-21T12:00:00${EDT}` });

  // --- Future pre-service book: Tuesday 2099-01-06 (EST) ---
  await insertReservation({
    id: "dsh_res_f1",
    partySize: 2,
    startAt: `2099-01-06T18:00:00${EST}`,
    status: "confirmed",
    tableId: TABLE_D02,
  });
  await insertReservation({
    id: "dsh_res_f2",
    partySize: 4,
    startAt: `2099-01-06T19:30:00${EST}`,
    status: "pending",
    tableId: TABLE_D01,
  });
  await insertWaitlist({
    id: "dsh_wl_f1",
    status: "waiting",
    createdAt: `2099-01-06T17:30:00${EST}`,
  });
}

async function getSummary(query, token) {
  const response = await call("GET", `${summaryUrl}?${query}`, { token });
  expect(response.statusCode, response.body).toBe(200);
  return response.json();
}

beforeAll(async () => {
  await runMigrations(appDb);
  await runSeedBatches({ db: appDb, pool }, defaultSeedBatches);
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

beforeEach(async () => {
  await installFixtures(pool);
  await setupDashboardFixture();
  await setupDataset();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("manager dashboard API (STEP-013, requires `pnpm dev:infra`)", () => {
  it("enforces auth, venue access, view_reports/export_reports RBAC, and query validation", async () => {
    const anonymous = await call("GET", `${summaryUrl}?date=2027-03-21`);
    expect(anonymous.statusCode).toBe(401);

    const ownerA = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const managerA = await loginToken(EMAILS.managerA, PASSWORDS.managerA);
    const hostA = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const serverA = await loginToken(EMAILS.serverA, PASSWORDS.serverA);
    const accountantA = await loginToken(EMAILS.accountantA, PASSWORDS.accountantA);
    const ownerB = await loginToken(EMAILS.ownerB, PASSWORDS.ownerB);

    const ownerJson = await call("GET", `${summaryUrl}?date=2027-03-21`, { token: ownerA });
    expect(ownerJson.statusCode, ownerJson.body).toBe(200);
    expect(ownerJson.json()).toMatchObject({ date: "2027-03-21", dataState: "final" });

    // Host and accountant have read-only view_reports; server is denied entirely.
    const hostJson = await call("GET", `${summaryUrl}?date=2027-03-21`, { token: hostA });
    expect(hostJson.statusCode, hostJson.body).toBe(200);
    const accountantJson = await call("GET", `${summaryUrl}?date=2027-03-21`, {
      token: accountantA,
    });
    expect(accountantJson.statusCode, accountantJson.body).toBe(200);
    const serverJson = await call("GET", `${summaryUrl}?date=2027-03-21`, { token: serverA });
    expect(serverJson.statusCode, serverJson.body).toBe(403);
    expect(serverJson.json()).toMatchObject({ code: "forbidden" });

    // CSV export requires export_reports: host is denied, manager and accountant are allowed.
    const hostCsv = await call("GET", `${summaryUrl}?date=2027-03-21&format=csv`, { token: hostA });
    expect(hostCsv.statusCode, hostCsv.body).toBe(403);
    const serverCsv = await call("GET", `${summaryUrl}?date=2027-03-21&format=csv`, {
      token: serverA,
    });
    expect(serverCsv.statusCode, serverCsv.body).toBe(403);
    const managerCsv = await call("GET", `${summaryUrl}?date=2027-03-21&format=csv`, {
      token: managerA,
    });
    expect(managerCsv.statusCode, managerCsv.body).toBe(200);
    const accountantCsv = await call("GET", `${summaryUrl}?date=2027-03-21&format=csv`, {
      token: accountantA,
    });
    expect(accountantCsv.statusCode, accountantCsv.body).toBe(200);

    // Cross-tenant venue access is denied; own venue works.
    const foreign = await call("GET", `${summaryUrl}?date=2027-03-21`, { token: ownerB });
    expect(foreign.statusCode, foreign.body).toBe(403);
    const ownVenue = await call("GET", `/v1/venues/${VENUE_B1}/reports/summary`, {
      token: ownerB,
    });
    expect(ownVenue.statusCode, ownVenue.body).toBe(200);

    for (const query of [
      "date=2027-02-30",
      "date=2027-03-21&service=supper",
      "date=2027-03-21&compare=sometimes",
      "date=2027-03-21&format=xml",
      "date=2027-03-21&section=reservations",
      "date=2027-03-21&metric=net_sales",
      "date=2027-03-21&unknown=1",
    ]) {
      const invalid = await call("GET", `${summaryUrl}?${query}`, { token: ownerA });
      expect(invalid.statusCode, query).toBe(422);
      expect(invalid.json().code).toBe("validation");
    }
  });

  it("computes KPIs, charts, funnel, reservations, and insights from the documented formulas", async () => {
    const token = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const summary = await getSummary("date=2027-03-21&service=all", token);

    expect(summary).toMatchObject({
      venue: { id: VENUE_A1, name: "Test Venue A1", timezone: "America/Toronto", currency: "CAD" },
      date: "2027-03-21",
      dateDefaulted: false,
      boundaryHour: 4,
      service: "all",
      compare: "previous",
      dataState: "final",
      isClosedDay: false,
      hoursOpen: 9,
      comparison: { date: "2027-03-14", hasData: true },
    });

    // 5 closed sessions, 13 covers, 34,600¢ net sales, 510 min of turns.
    expect(summary.kpis).toMatchObject({
      covers: { value: 13, previous: 8, deltaPct: 62.5, deltaValue: 5 },
      checkAverage: { value: 2662, previous: 1875, deltaPct: 42, deltaValue: 787 },
      turnTime: { value: 102, previous: 100, deltaPct: 2, deltaValue: 2 },
      revPash: { value: 384, previous: 167, deltaPct: 129.9, deltaValue: 217 },
      netSalesCents: 34600,
      netSalesPreviousCents: 15000,
      netSalesDeltaPct: 130.7,
      hoursOpen: 9,
      availableSeats: 10,
      seatHours: 90,
      sessionsCount: 5,
      openSessionsCount: 0,
      checksCount: 5,
    });
    expect(summary.kpis.covers.deltaPct).toBeCloseTo(62.5, 5);

    // Covers by hour fills the service windows 10–13 and 17–21 with zeros.
    expect(summary.charts.coversByHour.map((row) => row.hour)).toEqual([
      10, 11, 12, 13, 17, 18, 19, 20, 21,
    ]);
    expect(summary.charts.coversByHour.map((row) => row.covers)).toEqual([
      2, 3, 0, 0, 2, 0, 4, 2, 0,
    ]);
    expect(summary.charts.coversByHour.map((row) => row.sessions)).toEqual([
      1, 1, 0, 0, 1, 0, 1, 1, 0,
    ]);
    expect(summary.charts.coversByHour[6]).toMatchObject({ hour: 19, covers: 4, share: 0.3077 });

    // Turn histogram: 90, 105, 90, 105, 120 minutes over four 30-minute buckets.
    expect(summary.charts.turnDistribution).toEqual([
      { bucket: "lt90", minMinutes: 0, maxMinutes: 90, sessions: 0, share: 0 },
      { bucket: "90_119", minMinutes: 90, maxMinutes: 120, sessions: 4, share: 0.8 },
      { bucket: "120_149", minMinutes: 120, maxMinutes: 150, sessions: 1, share: 0.2 },
      { bucket: "150_plus", minMinutes: 150, maxMinutes: null, sessions: 0, share: 0 },
    ]);

    // Sales mix: voided soupe excluded, modifier delta and quantities included, top 5 + Autres.
    expect(summary.charts.salesMix.totalGrossCents).toBe(35400);
    expect(summary.charts.salesMix.totalItemsSold).toBe(20);
    expect(summary.charts.salesMix.series).toEqual([
      {
        categoryId: "cat_dsh_plats",
        isOther: false,
        nameFr: "Plats principaux",
        nameEn: "Mains",
        itemsSold: 7,
        grossRevenueCents: 20400,
        share: 0.5763,
        categoryCount: 1,
      },
      {
        categoryId: "cat_dsh_vin",
        isOther: false,
        nameFr: "Vin",
        nameEn: "Wine",
        itemsSold: 4,
        grossRevenueCents: 5600,
        share: 0.1582,
        categoryCount: 1,
      },
      {
        categoryId: "cat_dsh_cocktails",
        isOther: false,
        nameFr: "Cocktails",
        nameEn: "Cocktails",
        itemsSold: 3,
        grossRevenueCents: 4500,
        share: 0.1271,
        categoryCount: 1,
      },
      {
        categoryId: "cat_dsh_desserts",
        isOther: false,
        nameFr: "Desserts",
        nameEn: "Desserts",
        itemsSold: 2,
        grossRevenueCents: 1800,
        share: 0.0508,
        categoryCount: 1,
      },
      {
        categoryId: "cat_dsh_snacks",
        isOther: false,
        nameFr: "Bar snacks",
        nameEn: "Bar snacks",
        itemsSold: 2,
        grossRevenueCents: 1200,
        share: 0.0339,
        categoryCount: 1,
      },
      {
        categoryId: null,
        isOther: true,
        nameFr: "Autres",
        nameEn: "Other",
        itemsSold: 2,
        grossRevenueCents: 1900,
        share: 0.0537,
        categoryCount: 2,
      },
    ]);

    expect(summary.charts.waitlistFunnel).toEqual([
      { stage: "added", count: 7, share: 1 },
      { stage: "called", count: 3, share: 0.4286 },
      { stage: "seated", count: 2, share: 0.2857 },
    ]);

    expect(summary.reservations).toEqual({
      total: 8,
      reservedCovers: 2,
      completed: 4,
      confirmed: 1,
      pending: 0,
      seated: 0,
      cancelled: 1,
      noShow: 2,
      noShowCoversLost: 6,
      expected: 7,
      noShowRate: 0.2857,
    });
    expect(summary.waitlist).toEqual({
      total: 7,
      waiting: 0,
      called: 3,
      seated: 2,
      conversionRate: 0.2857,
      avgActualWaitMin: 20,
    });

    expect(summary.insights).toEqual([
      {
        code: "no_show_rate_high",
        severity: "warning",
        evidence: "no-show",
        params: { rate: 28.6, noShow: 2, expected: 7, target: 7 },
      },
      {
        code: "turn_slower",
        severity: "warning",
        evidence: "turn",
        params: { minutes: 2, comparisonDate: "2027-03-14" },
      },
      {
        code: "waitlist_above_target",
        severity: "positive",
        evidence: "waitlist",
        params: { rate: 28.6, seated: 2, total: 7, target: 24 },
      },
    ]);
  });

  it("filters by service, handles brunch and dinner windows, and honors the compare control", async () => {
    const token = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);

    const dinner = await getSummary("date=2027-03-21&service=dinner", token);
    expect(dinner).toMatchObject({
      service: "dinner",
      hoursOpen: 5,
      dataState: "final",
      comparison: { date: "2027-03-14", hasData: true },
    });
    expect(dinner.kpis).toMatchObject({
      covers: { value: 8, previous: 6, deltaPct: 33.3, deltaValue: 2 },
      checkAverage: { value: 3238, previous: 2117, deltaPct: 53, deltaValue: 1121 },
      turnTime: { value: 105, previous: 105, deltaPct: 0, deltaValue: 0 },
      revPash: { value: 518, previous: 254, deltaPct: 103.9, deltaValue: 264 },
      netSalesCents: 25900,
      netSalesPreviousCents: 12700,
      seatHours: 50,
      sessionsCount: 3,
    });
    expect(dinner.charts.coversByHour.map((row) => row.hour)).toEqual([17, 18, 19, 20, 21]);
    expect(dinner.charts.coversByHour.map((row) => row.covers)).toEqual([2, 0, 4, 2, 0]);
    expect(dinner.charts.turnDistribution.map((row) => row.sessions)).toEqual([0, 2, 1, 0]);
    expect(dinner.charts.salesMix.totalGrossCents).toBe(26700);
    expect(dinner.charts.salesMix.series[0]).toMatchObject({
      nameFr: "Plats principaux",
      grossRevenueCents: 17600,
      itemsSold: 6,
      share: 0.6592,
    });
    expect(dinner.charts.salesMix.series.at(-1)).toMatchObject({
      isOther: true,
      nameFr: "Autres",
      grossRevenueCents: 1500,
      itemsSold: 2,
      categoryCount: 2,
    });
    expect(dinner.charts.waitlistFunnel.map((stage) => stage.count)).toEqual([5, 2, 1]);
    expect(dinner.reservations).toMatchObject({
      total: 6,
      expected: 5,
      noShow: 1,
      noShowRate: 0.2,
      reservedCovers: 2,
    });
    expect(dinner.waitlist).toMatchObject({
      total: 5,
      called: 2,
      seated: 1,
      conversionRate: 0.2,
      avgActualWaitMin: 25,
    });
    expect(dinner.insights.map((insight) => insight.code)).toEqual([
      "no_show_rate_high",
      "waitlist_below_target",
      "sales_mix_top",
    ]);
    expect(dinner.insights[0].params).toEqual({ rate: 20, noShow: 1, expected: 5, target: 7 });
    expect(dinner.insights[1].params).toEqual({ rate: 20, seated: 1, total: 5, target: 24 });
    expect(dinner.insights[2].params).toEqual({
      categoryFr: "Plats principaux",
      categoryEn: "Mains",
      share: 65.9,
      revenueCents: 17600,
    });

    const brunch = await getSummary("date=2027-03-21&service=brunch", token);
    expect(brunch).toMatchObject({
      service: "brunch",
      hoursOpen: 4,
      dataState: "final",
    });
    expect(brunch.kpis).toMatchObject({
      covers: { value: 5, previous: 2, deltaPct: 150, deltaValue: 3 },
      checkAverage: { value: 1740, previous: 1150, deltaPct: 51.3, deltaValue: 590 },
      turnTime: { value: 97.5, previous: 90, deltaPct: 8.3, deltaValue: 7.5 },
      revPash: { value: 218, previous: 58, deltaPct: 275.9, deltaValue: 160 },
      netSalesCents: 8700,
      sessionsCount: 2,
    });
    expect(brunch.charts.coversByHour.map((row) => row.hour)).toEqual([10, 11, 12, 13]);
    expect(brunch.charts.coversByHour.map((row) => row.covers)).toEqual([2, 3, 0, 0]);
    expect(brunch.charts.waitlistFunnel.map((stage) => stage.count)).toEqual([2, 1, 1]);
    expect(brunch.reservations).toMatchObject({ expected: 2, noShow: 1, noShowRate: 0.5 });
    // Brunch has only 2 expected reservations (< 4 sample floor), so the no-show rule stays quiet.
    expect(brunch.insights.map((insight) => insight.code)).toEqual([
      "turn_slower",
      "sales_mix_top",
      "covers_peak",
    ]);
    expect(brunch.insights[1].params).toMatchObject({
      categoryFr: "Cocktails",
      share: 34.5,
      revenueCents: 3000,
    });

    const noCompare = await getSummary("date=2027-03-21&service=all&compare=none", token);
    expect(noCompare.compare).toBe("none");
    expect(noCompare.comparison).toEqual({ date: null, hasData: false });
    expect(noCompare.kpis.covers).toEqual({
      value: 13,
      previous: null,
      deltaPct: null,
      deltaValue: null,
    });
    expect(noCompare.kpis.turnTime).toEqual({
      value: 102,
      previous: null,
      deltaPct: null,
      deltaValue: null,
    });
    expect(noCompare.kpis.netSalesPreviousCents).toBeNull();
    expect(noCompare.kpis.netSalesDeltaPct).toBeNull();
    expect(noCompare.insights.map((insight) => insight.code)).toEqual([
      "no_show_rate_high",
      "waitlist_above_target",
      "sales_mix_top",
    ]);

    // No previous comparable service on a Tuesday: deltas are null and no turn insight fires.
    const noPrevious = await getSummary("date=2027-03-23&service=dinner", token);
    expect(noPrevious.comparison).toEqual({ date: "2027-03-16", hasData: false });
    expect(noPrevious.kpis.covers.previous).toBeNull();
    expect(noPrevious.kpis.covers.deltaPct).toBeNull();
    expect(noPrevious.insights.some((insight) => insight.evidence === "turn")).toBe(false);
  });

  it("resolves the default date, applies the 04:00 service-day boundary, and designs every empty state", async () => {
    const token = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);

    // Without a date, the API picks the latest service day with closed sessions (2027-05-04).
    const defaulted = await getSummary("", token);
    expect(defaulted).toMatchObject({
      date: "2027-05-04",
      dateDefaulted: true,
      dataState: "final",
      isClosedDay: false,
      hoursOpen: 5,
      latestServiceDate: "2027-05-04",
    });
    expect(defaulted.kpis).toMatchObject({
      covers: { value: 4, previous: null, deltaPct: null, deltaValue: null },
      checkAverage: { value: 1875, previous: null, deltaPct: null, deltaValue: null },
      turnTime: { value: 105, previous: null, deltaPct: null, deltaValue: null },
      revPash: { value: 83, previous: null, deltaPct: null, deltaValue: null },
      netSalesCents: 7500,
      availableSeats: 18,
      seatHours: 90,
      sessionsCount: 1,
      openSessionsCount: 0,
    });

    // In-progress service: closed tables are counted, the open table is flagged separately.
    const inProgress = await getSummary("date=2027-03-23&service=dinner", token);
    expect(inProgress).toMatchObject({
      date: "2027-03-23",
      dateDefaulted: false,
      dataState: "in_progress",
      isClosedDay: false,
      hoursOpen: 5,
    });
    expect(inProgress.kpis).toMatchObject({
      covers: { value: 2, previous: null, deltaPct: null, deltaValue: null },
      checkAverage: { value: 2200, previous: null, deltaPct: null, deltaValue: null },
      turnTime: { value: 75, previous: null, deltaPct: null, deltaValue: null },
      revPash: { value: 88, previous: null, deltaPct: null, deltaValue: null },
      netSalesCents: 4400,
      seatHours: 50,
      sessionsCount: 1,
      openSessionsCount: 1,
    });
    expect(inProgress.insights.map((insight) => insight.code)).toEqual([
      "sales_mix_top",
      "covers_peak",
    ]);
    expect(inProgress.insights[1].params).toEqual({ hour: 17, covers: 2, share: 100 });

    // 04:00 boundary: the 01:30 session on 2027-03-21 belongs to service day 2027-03-20.
    const saturday = await getSummary("date=2027-03-20&service=all", token);
    expect(saturday).toMatchObject({
      date: "2027-03-20",
      dataState: "final",
      hoursOpen: 9,
      comparison: { date: "2027-03-13", hasData: false },
    });
    expect(saturday.kpis).toMatchObject({
      covers: { value: 2, previous: null },
      sessionsCount: 1,
      checkAverage: { value: 1150 },
      turnTime: { value: 75 },
      revPash: { value: 26 },
      netSalesCents: 2300,
    });
    expect(saturday.charts.coversByHour[0]).toMatchObject({ hour: 1, covers: 2, share: 1 });
    const sunday = await getSummary("date=2027-03-21&service=all", token);
    expect(sunday.kpis.covers.value).toBe(13);

    // Monday: closed day for every service.
    for (const service of ["all", "dinner", "brunch"]) {
      const monday = await getSummary(`date=2027-03-22&service=${service}`, token);
      expect(monday, service).toMatchObject({
        dataState: "closed_day",
        isClosedDay: true,
        hoursOpen: 0,
        comparison: { date: null, hasData: false },
        charts: {
          coversByHour: [],
          turnDistribution: [],
          salesMix: { series: [], totalGrossCents: 0, totalItemsSold: 0 },
          waitlistFunnel: [],
        },
        insights: [],
        reservations: { total: 0 },
        waitlist: { total: 0 },
      });
      expect(monday.kpis.covers).toEqual({
        value: null,
        previous: null,
        deltaPct: null,
        deltaValue: null,
      });
      expect(monday.latestServiceDate).toBe("2027-05-04");
    }

    // Brunch on a Tuesday is a closed day too.
    const tuesdayBrunch = await getSummary("date=2027-03-23&service=brunch", token);
    expect(tuesdayBrunch.dataState).toBe("closed_day");
    expect(tuesdayBrunch.isClosedDay).toBe(true);

    // Future Tuesday without sessions: pre-service, with the day's book and waitlist as context.
    const preService = await getSummary("date=2099-01-06&service=dinner", token);
    expect(preService).toMatchObject({
      dataState: "pre_service",
      isClosedDay: false,
      hoursOpen: 5,
      latestServiceDate: "2027-05-04",
      charts: {
        coversByHour: [],
        turnDistribution: [],
        salesMix: { series: [], totalGrossCents: 0, totalItemsSold: 0 },
        waitlistFunnel: [],
      },
      insights: [],
      reservations: { total: 2, reservedCovers: 6, confirmed: 1, pending: 1 },
      waitlist: { total: 1, waiting: 1 },
    });

    // Past Tuesday without sessions: honest no-data state.
    const noData = await getSummary("date=2026-12-01&service=dinner", token);
    expect(noData).toMatchObject({
      dataState: "no_data",
      isClosedDay: false,
      latestServiceDate: "2027-05-04",
      insights: [],
    });

    // Patio season (May 1 – Oct 15) adds the two Terrasse tables to available seats.
    const may = await getSummary("date=2027-05-04&service=dinner", token);
    expect(may).toMatchObject({
      dataState: "final",
      hoursOpen: 5,
      comparison: { date: "2027-04-27", hasData: false },
    });
    expect(may.kpis).toMatchObject({
      covers: { value: 4 },
      checkAverage: { value: 1875 },
      turnTime: { value: 105 },
      revPash: { value: 83 },
      availableSeats: 18,
      seatHours: 90,
      netSalesCents: 7500,
    });
  });

  it("exports the summary and every card as CSV with headers and matching values", async () => {
    const token = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const csv = async (query) => {
      const response = await call("GET", `${summaryUrl}?date=2027-03-21&${query}`, { token });
      expect(response.statusCode, response.body).toBe(200);
      expect(response.headers["content-type"]).toBe("text/csv; charset=utf-8");
      expect(response.headers["cache-control"]).toBe("no-store");
      return response;
    };

    const kpis = await csv("service=all&format=csv");
    expect(kpis.headers["content-disposition"]).toBe(
      `attachment; filename="vif-dashboard-${VENUE_A1}-2027-03-21-all-kpis.csv"`,
    );
    const kpiLines = kpis.body.split("\n");
    expect(kpiLines[0]).toBe(
      "metric,label_fr,label_en,value,unit,previous_value,delta_value,delta_pct,comparison_date",
    );
    expect(kpiLines).toHaveLength(10);
    expect(kpiLines[1]).toBe("covers,Couverts,Covers,13,count,8,5,62.5,2027-03-14");
    expect(kpiLines[2]).toBe(
      "check_average,Addition moyenne,Check average,26.62,CAD,18.75,7.87,42.0,2027-03-14",
    );
    expect(kpiLines[3]).toBe(
      "turn_time,Temps de table,Turn time,102.0,min,100.0,2.0,2.0,2027-03-14",
    );
    expect(kpiLines[4]).toBe(
      "revpash,RevPASH,RevPASH,3.84,CAD/seat-hour,1.67,2.17,129.9,2027-03-14",
    );
    expect(kpiLines[5]).toBe(
      "net_sales,Ventes nettes,Net sales,346.00,CAD,150.00,196.00,130.7,2027-03-14",
    );
    expect(kpiLines[6]).toBe("available_seats,Places disponibles,Available seats,10,seats,,,,");
    expect(kpiLines[7]).toBe("hours_open,Heures d'ouverture,Hours open,9.0,hours,,,,");
    expect(kpiLines[8]).toBe("no_show_rate,Taux de non-présentation,No-show rate,28.6,percent,,,,");
    expect(kpiLines[9]).toBe(
      "waitlist_conversion,Conversion de la file d'attente,Waitlist conversion,28.6,percent,,,,",
    );

    const singleKpi = await csv("service=all&format=csv&metric=covers");
    expect(singleKpi.body.split("\n")).toHaveLength(2);
    expect(singleKpi.body.split("\n")[1]).toContain("covers,Couverts,Covers,13");
    expect(singleKpi.headers["content-disposition"]).toContain("-kpis.csv");

    const noCompare = await csv("service=all&compare=none&format=csv&metric=turn_time");
    expect(noCompare.body.split("\n")[1]).toBe("turn_time,Temps de table,Turn time,102.0,min,,,,");

    const covers = await csv("service=all&format=csv&section=covers");
    expect(covers.headers["content-disposition"]).toContain("-covers.csv");
    const coverLines = covers.body.split("\n");
    expect(coverLines[0]).toBe("hour,covers,sessions,share_percent");
    expect(coverLines).toHaveLength(10);
    expect(coverLines[1]).toBe("10:00,2,1,15.4");
    expect(coverLines[7]).toBe("19:00,4,1,30.8");
    expect(coverLines[9]).toBe("21:00,0,0,0.0");

    const turns = await csv("service=all&format=csv&section=turns");
    expect(turns.headers["content-disposition"]).toContain("-turns.csv");
    const turnLines = turns.body.split("\n");
    expect(turnLines[0]).toBe(
      "bucket,label_fr,label_en,min_minutes,max_minutes,sessions,share_percent",
    );
    expect(turnLines).toEqual([
      "bucket,label_fr,label_en,min_minutes,max_minutes,sessions,share_percent",
      "lt90,Moins de 90 min,Under 90 min,0,90,0,0.0",
      "90_119,90–119 min,90–119 min,90,120,4,80.0",
      "120_149,120–149 min,120–149 min,120,150,1,20.0",
      "150_plus,150 min et plus,150 min and over,150,,0,0.0",
    ]);

    const salesMix = await csv("service=all&format=csv&section=sales-mix");
    expect(salesMix.headers["content-disposition"]).toContain("-sales-mix.csv");
    const mixLines = salesMix.body.split("\n");
    expect(mixLines[0]).toBe(
      "category_id,category_fr,category_en,items_sold,gross_revenue,share_percent",
    );
    expect(mixLines).toHaveLength(7);
    expect(mixLines[1]).toBe("cat_dsh_plats,Plats principaux,Mains,7,204.00,57.6");
    expect(mixLines[6]).toBe(",Autres,Other,2,19.00,5.4");

    const waitlist = await csv("service=all&format=csv&section=waitlist");
    expect(waitlist.headers["content-disposition"]).toContain("-waitlist.csv");
    const waitlistLines = waitlist.body.split("\n");
    expect(waitlistLines[0]).toBe("stage,label_fr,label_en,count,share_percent");
    expect(waitlistLines).toEqual([
      "stage,label_fr,label_en,count,share_percent",
      "added,Ajoutées,Added,7,100.0",
      "called,Appelées ou installées,Called or seated,3,42.9",
      "seated,Installées,Seated,2,28.6",
    ]);
  });

  it("answers in under two seconds over six weeks of generated services", async () => {
    // 42 days × 60 dinner sessions = 2,520 sessions, orders, checks, and 5,040 items.
    await pool.query(
      `insert into table_session
         (id, tenant_id, venue_id, table_id, covers, status, opened_at, closed_at)
       select 'perf_ts_' || day || '_' || slot, $1, $2, $3, 2, 'closed',
              timestamptz '2027-01-05 17:00:00-05' + (day || ' days')::interval + (slot * interval '3 minutes'),
              timestamptz '2027-01-05 17:00:00-05' + (day || ' days')::interval + (slot * interval '3 minutes') + interval '90 minutes'
       from generate_series(0, 41) as day
       cross join generate_series(0, 59) as slot`,
      [TENANT_A, VENUE_A1, TABLE_D01],
    );
    await pool.query(
      `insert into "order"
         (id, tenant_id, venue_id, table_session_id, status, channel, opened_at, closed_at)
       select 'perf_ord_' || substr(id, 9), $1, $2, id, 'closed', 'dine_in', opened_at, closed_at
       from table_session where venue_id = $2 and id like 'perf_ts_%'`,
      [TENANT_A, VENUE_A1],
    );
    await pool.query(
      `insert into "check"
         (id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents, gst_cents,
          qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents, created_at, closed_at)
       select 'perf_chk_' || substr(o.id, 10), $1, $2, o.id, 'closed', 6000, 0, 300, 599, 899,
              0, 0, 6899, o.opened_at, o.closed_at
       from "order" o where o.venue_id = $2 and o.id like 'perf_ord_%'`,
      [TENANT_A, VENUE_A1],
    );
    await pool.query(
      `insert into order_item
         (id, tenant_id, venue_id, order_id, menu_item_id, seat, course, qty, status, price_cents, created_at)
       select 'perf_itm_' || substr(o.id, 10) || '_' || item.seat, $1, $2, o.id, item.menu_item_id,
              item.seat, 'main', 1, 'bumped', item.price_cents, o.opened_at
       from "order" o
       cross join (values (1, $3, 3000), (2, $4, 1400)) as item(seat, menu_item_id, price_cents)
       where o.venue_id = $2 and o.id like 'perf_ord_%'`,
      [TENANT_A, VENUE_A1, MENU_ITEMS.saumon.id, MENU_ITEMS.vin.id],
    );

    const token = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const seededDay = "2027-02-14"; // Sunday, 42 generated days end 2027-02-15
    const timings = [];
    let last;
    for (let index = 0; index < 8; index += 1) {
      const startedAt = performance.now();
      const response = await call("GET", `${summaryUrl}?date=${seededDay}&service=all`, { token });
      timings.push(performance.now() - startedAt);
      expect(response.statusCode, response.body).toBe(200);
      last = response.json();
    }
    expect(last).toMatchObject({
      date: seededDay,
      dataState: "final",
      hoursOpen: 9,
    });
    expect(last.kpis).toMatchObject({
      covers: { value: 120, previous: 120, deltaPct: 0, deltaValue: 0 },
      sessionsCount: 60,
      checksCount: 60,
      netSalesCents: 360000,
      availableSeats: 10,
      seatHours: 90,
      revPash: { value: 4000, previous: 4000, deltaPct: 0, deltaValue: 0 },
    });
    const sorted = [...timings].sort((a, b) => a - b);
    const median = sorted[4];
    const p95 = sorted[7];
    expect(Math.max(...timings)).toBeLessThan(2000);
    expect(p95).toBeLessThan(1000);
    expect(median).toBeLessThan(500);
  });
});
