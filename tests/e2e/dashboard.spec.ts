import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { type Browser, expect, type Page, test } from "@playwright/test";

interface TestPool {
  query(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: Array<Record<string, unknown>>; rowCount?: number | null }>;
  end(): Promise<void>;
}

interface FixtureAccounts {
  ownerA: string;
  managerA: string;
  hostA: string;
  serverA: string;
  multiA: string;
  accountantA: string;
  mfaA: string;
  ownerB: string;
  multiTenant: string;
}

interface FixturesModule {
  EMAILS: FixtureAccounts;
  PASSWORDS: FixtureAccounts;
  USER_IDS: FixtureAccounts;
  TENANT_A: string;
  VENUE_A1: string;
  VENUE_B1: string;
  installFixtures(pool: TestPool): Promise<void>;
  cleanupFixtures(pool: TestPool): Promise<void>;
}

interface DbModule {
  loadRootEnv(): void;
  resolveDatabaseConfig(): unknown;
  createPool(config: unknown): TestPool;
  createDb(pool: TestPool): unknown;
  runMigrations(db: unknown): Promise<void>;
  runSeedBatches(
    context: { db: unknown; pool: TestPool },
    batches?: ReadonlyArray<unknown>,
  ): Promise<unknown>;
  defaultSeedBatches: ReadonlyArray<unknown>;
}

const API_URL = "http://127.0.0.1:3001";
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
const MODIFIER_OPTION = "mop_dsh_apoint";

const CATEGORIES: ReadonlyArray<readonly [string, string, string]> = [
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
} as const;

type MenuItemKey = keyof typeof MENU_ITEMS;

let pool: TestPool | undefined;
let fixtures: FixturesModule;
let dbModule: DbModule;
let tenantA = "tst_ten_a";
let venueA1 = "tst_ven_a1";

function getPool(): TestPool {
  if (!pool) {
    throw new Error("Test pool not initialized.");
  }
  return pool;
}

async function loadDist(relativePath: string): Promise<Record<string, unknown>> {
  return (await import(pathToFileURL(join(process.cwd(), relativePath)).href)) as Record<
    string,
    unknown
  >;
}

async function signIn(
  page: Page,
  email: string,
  password: string,
  options: { venuePicker: boolean },
): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Courriel").fill(email);
  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  if (options.venuePicker) {
    await expect(page.getByRole("heading", { name: /Choisir l.établissement/ })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole("button", { name: "Continuer" }).click();
  }
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
}

async function setupDashboardFixture(): Promise<void> {
  const db = getPool();
  await db.query(
    `insert into station (id, tenant_id, venue_id, name, sort_order)
     values ($1, $2, $3, 'grill', 1)`,
    [STATION, tenantA, venueA1],
  );
  const floors: ReadonlyArray<readonly [string, string, number, string]> = [
    [FLOOR_SALLE, "Salle", 1, "published"],
    [FLOOR_BAR, "Bar", 1, "published"],
    [FLOOR_TERRASSE, "Terrasse", 1, "published"],
    [FLOOR_SALLE_DRAFT, "Salle", 2, "draft"],
  ];
  for (const [id, name, version, status] of floors) {
    await db.query(
      `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
       values ($1, $2, $3, $4, 1200, 800, $5, $6, case when $6 = 'published' then now() else null end)`,
      [id, tenantA, venueA1, name, version, status],
    );
  }
  const sections: ReadonlyArray<readonly [string, string, string, string, string, number]> = [
    [SECTION_SALLE, FLOOR_SALLE, "A", "Façade", "amber", 1],
    [SECTION_BAR, FLOOR_BAR, "C", "Bar", "indigo", 2],
    [SECTION_TERRASSE, FLOOR_TERRASSE, "T", "Terrasse", "moss", 3],
  ];
  for (const [id, floorId, code, name, color, sortOrder] of sections) {
    await db.query(
      `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, tenantA, venueA1, floorId, code, name, color, sortOrder],
    );
  }
  const tables: ReadonlyArray<readonly [string, string, string, string, number]> = [
    [TABLE_D01, FLOOR_SALLE, SECTION_SALLE, "D01", 4],
    [TABLE_D02, FLOOR_SALLE, SECTION_SALLE, "D02", 2],
    [TABLE_B01, FLOOR_BAR, SECTION_BAR, "B01", 4],
    [TABLE_PAT01, FLOOR_TERRASSE, SECTION_TERRASSE, "PAT01", 4],
    [TABLE_PAT02, FLOOR_TERRASSE, SECTION_TERRASSE, "PAT02", 4],
    [TABLE_DRAFT, FLOOR_SALLE_DRAFT, SECTION_SALLE, "D99", 10],
  ];
  for (const [index, [id, floorId, sectionId, label, seats]] of tables.entries()) {
    await db.query(
      `insert into "table"
         (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h,
          joinable, accessible, status)
       values ($1, $2, $3, $4, $5, $6, $7, 'square', $8, 60, 96, 72, false, false, 'available')`,
      [id, tenantA, venueA1, floorId, sectionId, label, seats, 60 + index * 140],
    );
  }
  await db.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ($1, $2, $3, 'Carte dashboard', 'fr-CA', 1, 'published', now())`,
    [MENU, tenantA, venueA1],
  );
  for (const [index, [id, name, nameEn]] of CATEGORIES.entries()) {
    await db.query(
      `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [id, tenantA, venueA1, MENU, name, nameEn, index + 1],
    );
  }
  for (const [index, item] of Object.values(MENU_ITEMS).entries()) {
    await db.query(
      `insert into menu_item
         (id, tenant_id, venue_id, category_id, name_fr, name_en, price_cents, tax_class, station_id, sort_order)
       values ($1, $2, $3, $4, $5, $5, $6, 'prepared_food', $7, $8)`,
      [
        item.id,
        tenantA,
        venueA1,
        item.categoryId,
        item.nameFr,
        item.priceCents,
        STATION,
        index + 1,
      ],
    );
  }
  await db.query(
    `insert into modifier_group (id, tenant_id, venue_id, menu_item_id, name_fr, name_en, min, max, required, sort_order)
     values ('mgr_dsh_cuisson', $1, $2, $3, 'Cuisson', 'Doneness', 0, 1, false, 1)`,
    [tenantA, venueA1, MENU_ITEMS.saumon.id],
  );
  await db.query(
    `insert into modifier_option (id, tenant_id, venue_id, group_id, name_fr, name_en, price_delta_cents, sort_order)
     values ($1, $2, $3, 'mgr_dsh_cuisson', 'À point', 'Medium', 200, 1)`,
    [MODIFIER_OPTION, tenantA, venueA1],
  );
}

interface SessionItemInput {
  key: MenuItemKey;
  qty?: number;
  status?: string;
  modifierDeltaCents?: number;
}

async function insertSession(input: {
  id: string;
  tableId: string;
  covers: number;
  openedAt: string;
  closedAt: string | null;
  status?: string;
  items?: ReadonlyArray<SessionItemInput>;
  discountCents?: number;
}): Promise<void> {
  const db = getPool();
  const status = input.status ?? "closed";
  await db.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, covers, status, opened_at, closed_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      input.id,
      tenantA,
      venueA1,
      input.tableId,
      input.covers,
      status,
      input.openedAt,
      input.closedAt,
    ],
  );
  const orderId = `ord_${input.id}`;
  const orderStatus = status === "closed" ? "closed" : "open";
  await db.query(
    `insert into "order"
       (id, tenant_id, venue_id, table_session_id, status, channel, opened_at, closed_at)
     values ($1, $2, $3, $4, $5, 'dine_in', $6, $7)`,
    [orderId, tenantA, venueA1, input.id, orderStatus, input.openedAt, input.closedAt],
  );
  let subtotalCents = 0;
  for (const [index, item] of (input.items ?? []).entries()) {
    const menuItem = MENU_ITEMS[item.key];
    const orderItemId = `${orderId}_i${index + 1}`;
    const delta = item.modifierDeltaCents ?? 0;
    const qty = item.qty ?? 1;
    const itemStatus = item.status ?? "bumped";
    await db.query(
      `insert into order_item
         (id, tenant_id, venue_id, order_id, menu_item_id, seat, course, qty, status, price_cents, created_at)
       values ($1, $2, $3, $4, $5, $6, 'main', $7, $8, $9, $10)`,
      [
        orderItemId,
        tenantA,
        venueA1,
        orderId,
        menuItem.id,
        index + 1,
        qty,
        itemStatus,
        menuItem.priceCents,
        input.openedAt,
      ],
    );
    if (delta > 0) {
      await db.query(
        `insert into order_item_modifier
           (id, tenant_id, venue_id, order_item_id, modifier_option_id, price_delta_cents)
         values ($1, $2, $3, $4, $5, $6)`,
        [`oim_${orderItemId}`, tenantA, venueA1, orderItemId, MODIFIER_OPTION, delta],
      );
    }
    if (itemStatus !== "voided") {
      subtotalCents += qty * (menuItem.priceCents + delta);
    }
  }
  const discount = input.discountCents ?? 0;
  const discounted = subtotalCents - discount;
  const gstCents = Math.round(discounted * 0.05);
  const qstCents = Math.round(discounted * 0.09975);
  const taxCents = gstCents + qstCents;
  await db.query(
    `insert into "check"
       (id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents, gst_cents,
        qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents, created_at, closed_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 0, 0, $11, $12, $13)`,
    [
      `chk_${input.id}`,
      tenantA,
      venueA1,
      orderId,
      orderStatus,
      subtotalCents,
      discount,
      gstCents,
      qstCents,
      taxCents,
      discounted + taxCents,
      input.openedAt,
      orderStatus === "closed" ? input.closedAt : null,
    ],
  );
}

async function insertReservation(input: {
  id: string;
  partySize: number;
  startAt: string;
  status: string;
  tableId?: string;
}): Promise<void> {
  await getPool().query(
    `insert into reservation
       (id, tenant_id, venue_id, party_size, start_at, duration_min, status, source, table_id)
     values ($1, $2, $3, $4, $5, 105, $6, 'phone', $7)`,
    [
      input.id,
      tenantA,
      venueA1,
      input.partySize,
      input.startAt,
      input.status,
      input.tableId ?? TABLE_D01,
    ],
  );
}

async function insertWaitlist(input: {
  id: string;
  status: string;
  createdAt: string;
  seatedAt?: string | null;
  calledAt?: string | null;
  actualWaitMin?: number | null;
}): Promise<void> {
  await getPool().query(
    `insert into waitlist_entry
       (id, tenant_id, venue_id, party_size, quoted_min, quoted_max, status, actual_wait_min,
        called_at, created_at, seated_at)
     values ($1, $2, $3, 2, 20, 30, $4, $5, $6, $7, $8)`,
    [
      input.id,
      tenantA,
      venueA1,
      input.status,
      input.actualWaitMin ?? null,
      input.calledAt ?? null,
      input.createdAt,
      input.seatedAt ?? null,
    ],
  );
}

/** Six weeks of generated dinner services (2027-01-05 → 2027-02-15) for the < 2 s acceptance check. */
async function insertSixWeeksOfServices(): Promise<void> {
  const db = getPool();
  await db.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, covers, status, opened_at, closed_at)
     select 'perf_ts_' || day || '_' || slot, $1, $2, $3, 2, 'closed',
            timestamptz '2027-01-05 17:00:00-05' + (day || ' days')::interval + (slot * interval '3 minutes'),
            timestamptz '2027-01-05 17:00:00-05' + (day || ' days')::interval + (slot * interval '3 minutes') + interval '90 minutes'
     from generate_series(0, 41) as day
     cross join generate_series(0, 59) as slot`,
    [tenantA, venueA1, TABLE_D01],
  );
  await db.query(
    `insert into "order"
       (id, tenant_id, venue_id, table_session_id, status, channel, opened_at, closed_at)
     select 'perf_ord_' || substr(id, 9), $1, $2, id, 'closed', 'dine_in', opened_at, closed_at
     from table_session where venue_id = $2 and id like 'perf_ts_%'`,
    [tenantA, venueA1],
  );
  await db.query(
    `insert into "check"
       (id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents, gst_cents,
        qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents, created_at, closed_at)
     select 'perf_chk_' || substr(o.id, 10), $1, $2, o.id, 'closed', 6000, 0, 300, 599, 899,
            0, 0, 6899, o.opened_at, o.closed_at
     from "order" o where o.venue_id = $2 and o.id like 'perf_ord_%'`,
    [tenantA, venueA1],
  );
  await db.query(
    `insert into order_item
       (id, tenant_id, venue_id, order_id, menu_item_id, seat, course, qty, status, price_cents, created_at)
     select 'perf_itm_' || substr(o.id, 10) || '_' || item.seat, $1, $2, o.id, item.menu_item_id,
            item.seat, 'main', 1, 'bumped', item.price_cents, o.opened_at
     from "order" o
     cross join (values (1, $3, 3000), (2, $4, 1400)) as item(seat, menu_item_id, price_cents)
     where o.venue_id = $2 and o.id like 'perf_ord_%'`,
    [tenantA, venueA1, MENU_ITEMS.saumon.id, MENU_ITEMS.vin.id],
  );
}

async function setupDataset(): Promise<void> {
  // Previous Sunday 2027-03-14: brunch 2 covers, dinner 6 covers.
  await insertSession({
    id: "dsh_p_br1",
    tableId: TABLE_D02,
    covers: 2,
    openedAt: `2027-03-14T10:30:00${EDT}`,
    closedAt: `2027-03-14T12:00:00${EDT}`,
    items: [{ key: "tarte" }, { key: "vin" }],
  });
  await insertSession({
    id: "dsh_p_d1",
    tableId: TABLE_D01,
    covers: 2,
    openedAt: `2027-03-14T17:30:00${EDT}`,
    closedAt: `2027-03-14T19:00:00${EDT}`,
    items: [{ key: "saumon" }, { key: "vin" }],
  });
  await insertSession({
    id: "dsh_p_d2",
    tableId: TABLE_B01,
    covers: 4,
    openedAt: `2027-03-14T19:00:00${EDT}`,
    closedAt: `2027-03-14T21:00:00${EDT}`,
    items: [{ key: "poulet", qty: 2 }, { key: "biere", qty: 2 }, { key: "tarte" }],
  });

  // Sunday 2027-03-21: brunch (5 covers) + dinner (8 covers).
  await insertSession({
    id: "dsh_br1",
    tableId: TABLE_D02,
    covers: 2,
    openedAt: `2027-03-21T10:15:00${EDT}`,
    closedAt: `2027-03-21T11:45:00${EDT}`,
    items: [{ key: "tarte" }, { key: "spritz", qty: 2 }],
  });
  await insertSession({
    id: "dsh_br2",
    tableId: TABLE_B01,
    covers: 3,
    openedAt: `2027-03-21T11:30:00${EDT}`,
    closedAt: `2027-03-21T13:15:00${EDT}`,
    items: [{ key: "poulet" }, { key: "vin" }, { key: "olives" }],
  });
  await insertSession({
    id: "dsh_d1",
    tableId: TABLE_D01,
    covers: 2,
    openedAt: `2027-03-21T17:30:00${EDT}`,
    closedAt: `2027-03-21T19:00:00${EDT}`,
    items: [
      { key: "saumon", modifierDeltaCents: 200 },
      { key: "saumon" },
      { key: "vin", qty: 2 },
      { key: "soupe", status: "voided" },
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
      { key: "saumon" },
      { key: "vin" },
      { key: "tarte" },
      { key: "biere" },
    ],
  });
  await insertSession({
    id: "dsh_d3",
    tableId: TABLE_B01,
    covers: 2,
    openedAt: `2027-03-21T20:00:00${EDT}`,
    closedAt: `2027-03-21T22:00:00${EDT}`,
    items: [{ key: "spritz" }, { key: "olives" }, { key: "soupe" }, { key: "poulet" }],
  });
  // 01:30 local on 2027-03-21 belongs to service day 2027-03-20 (04:00 boundary).
  await insertSession({
    id: "dsh_late",
    tableId: TABLE_D01,
    covers: 2,
    openedAt: `2027-03-21T01:30:00${EDT}`,
    closedAt: `2027-03-21T02:45:00${EDT}`,
    items: [{ key: "tarte" }, { key: "vin" }],
  });

  // Tuesday 2027-03-23: one closed table plus one open table (partial data).
  await insertSession({
    id: "dsh_i1",
    tableId: TABLE_D01,
    covers: 2,
    openedAt: `2027-03-23T17:30:00${EDT}`,
    closedAt: `2027-03-23T18:45:00${EDT}`,
    items: [{ key: "saumon" }, { key: "vin" }],
  });
  await insertSession({
    id: "dsh_i2",
    tableId: TABLE_D02,
    covers: 2,
    openedAt: `2027-03-23T19:00:00${EDT}`,
    closedAt: null,
    status: "open",
  });

  // Tuesday 2027-05-04 (patio open): 4 covers on the terrace.
  await insertSession({
    id: "dsh_may",
    tableId: TABLE_PAT01,
    covers: 4,
    openedAt: `2027-05-04T17:30:00${EDT}`,
    closedAt: `2027-05-04T19:15:00${EDT}`,
    items: [{ key: "saumon", qty: 2 }, { key: "spritz" }],
  });

  // Reservations on 2027-03-21.
  const dinnerReservations: ReadonlyArray<readonly [string, number, string, string, string]> = [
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

  // Waitlist on 2027-03-21.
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

  // Future pre-service book for Tuesday 2099-01-06 (EST).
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

  await insertSixWeeksOfServices();
}

async function apiLogin(email: string, password: string): Promise<string> {
  const response = await fetch(`${API_URL}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  expect(response.status).toBe(200);
  const body = (await response.json()) as { token: string };
  return body.token;
}

test.describe("manager dashboard v1 (STEP-013)", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(240_000);

  test.beforeAll(async () => {
    dbModule = (await loadDist("packages/db/dist/index.js")) as unknown as DbModule;
    fixtures = (await loadDist("tests/integration/auth-fixtures.mjs")) as unknown as FixturesModule;
    tenantA = fixtures.TENANT_A;
    venueA1 = fixtures.VENUE_A1;
    dbModule.loadRootEnv();
    pool = (dbModule.createPool as (config: unknown) => TestPool)(
      (dbModule.resolveDatabaseConfig as () => unknown)(),
    );
    const db = (dbModule.createDb as (databasePool: TestPool) => unknown)(pool);
    await dbModule.runMigrations(db);
  });

  test.beforeEach(async () => {
    await fixtures.installFixtures(getPool());
    await setupDashboardFixture();
    await setupDataset();
    // Keep the API auth helper warm so the browser tests only touch the UI.
    await apiLogin(fixtures.EMAILS.ownerA, fixtures.PASSWORDS.ownerA);
  });

  test.afterAll(async () => {
    if (pool) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("renders the service account with definitions, drill-downs, charts, insights, CSV exports, filters, and empty states", async ({
    page,
  }: {
    page: Page;
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, fixtures.EMAILS.ownerA, fixtures.PASSWORDS.ownerA, { venuePicker: true });
    await expect(page.getByTestId("dashboard-sheet")).toBeVisible({ timeout: 30_000 });

    // Acceptance: the dashboard loads in under two seconds over six weeks of data.
    const reloadStartedAt = Date.now();
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByTestId("dashboard-sheet").waitFor({ timeout: 15_000 });
    expect(Date.now() - reloadStartedAt).toBeLessThan(2_000);

    // Default date resolves to the latest service day with closed sessions (May 4, patio open).
    await expect(page.getByTestId("dashboard-dateline")).toContainText("mardi 4 mai 2027");
    await expect(page.getByTestId("kpi-covers")).toContainText("4");
    await expect(page.getByTestId("kpi-revPash")).toContainText("0,83 $");

    await page.goto("/dashboard?date=2027-03-21");
    await expect(page.getByTestId("dashboard-sheet")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1, name: "Tableau de bord" })).toBeVisible();
    await expect(page.getByTestId("dashboard-dateline")).toHaveText(
      "Tous les services · dimanche 21 mars 2027",
    );
    await expect(page.getByTestId("dashboard-status")).toContainText("Service terminé");
    const verdict = page.getByTestId("dashboard-verdict");
    await expect(verdict).toContainText("13 couverts servis");
    await expect(verdict).toContainText("346,00 $ de ventes nettes");
    await expect(verdict).toContainText("tables 2 min plus longues que le service comparable");

    // KPI band: values, direction-aware deltas, and explicit comparison labels.
    await expect(page.getByTestId("kpi-covers")).toContainText("13");
    await expect(page.getByTestId("kpi-delta-covers")).toContainText("+62,5 %");
    await expect(page.getByTestId("kpi-delta-covers")).toHaveClass(/text-moss/);
    await expect(page.getByTestId("kpi-checkAverage")).toContainText("26,62 $");
    await expect(page.getByTestId("kpi-delta-checkAverage")).toContainText("+42,0 %");
    await expect(page.getByTestId("kpi-turnTime")).toContainText("102 min");
    await expect(page.getByTestId("kpi-delta-turnTime")).toContainText("+2 min");
    // Turn time is down-good: a longer table is red.
    await expect(page.getByTestId("kpi-delta-turnTime")).toHaveClass(/text-red/);
    await expect(page.getByTestId("kpi-revPash")).toContainText("3,84 $");
    await expect(page.getByTestId("kpi-delta-revPash")).toContainText("+129,9 %");
    for (const metric of ["covers", "checkAverage", "turnTime", "revPash"]) {
      await expect(page.getByTestId(`kpi-comparison-${metric}`)).toHaveText("vs dimanche 14 mars");
    }

    // Every number has a definition tooltip, keyboard reachable.
    await page.getByTestId("kpi-info-revPash").focus();
    await expect(page.getByRole("tooltip")).toContainText(
      "Ventes nettes ÷ (places disponibles × heures d’ouverture).",
    );
    await page.keyboard.press("Escape");

    // Whole KPI cell opens a drill-down dialog with formula, basis, comparison, and CSV export.
    await page.getByTestId("kpi-open-turnTime").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "Temps de table" })).toBeVisible();
    await expect(dialog).toContainText(
      "Moyenne du temps entre l’ouverture et la fermeture d’une table (fermeture − ouverture).",
    );
    await expect(dialog).toContainText("Moyenne de fermeture − ouverture");
    await expect(dialog).toContainText("Tables fermées : 5");
    await expect(dialog).toContainText("100 min (+2 min)");
    const dialogExport = dialog.getByTestId("kpi-detail-export");
    await expect(dialogExport).toHaveAttribute(
      "href",
      `/api/venues/${venueA1}/reports/summary?date=2027-03-21&format=csv&metric=turn_time`,
    );
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId("kpi-open-turnTime")).toBeFocused();

    // Figures: accessible names, aria summaries, chart table toggle, hover/focus tooltip.
    const coversFigure = page.getByRole("figure", { name: "Couverts par heure" });
    await expect(coversFigure).toBeVisible();
    await expect(page.locator("#chart-covers-summary")).toHaveText(
      "Diagramme à barres des couverts par heure : 13 couverts, pic à 19 h avec 4 couverts.",
    );
    const bar19 = page.getByRole("button", { name: /^19 h : 4 couverts/ });
    await bar19.focus();
    const tooltip = page.getByTestId("dashboard-chart-tooltip");
    await expect(tooltip).toContainText("19 h : 4 couverts");
    await expect(tooltip).toContainText("Tables : 1 · 30,8 % du total");
    await page.keyboard.press("Tab");

    const coversToggle = page.getByTestId("chart-covers-table-toggle");
    await expect(coversToggle).toHaveAttribute("aria-pressed", "false");
    await coversToggle.click();
    await expect(coversToggle).toHaveAttribute("aria-pressed", "true");
    await expect(coversToggle).toContainText("Vue graphique");
    const coversTable = coversFigure.locator("table");
    await expect(coversTable).toBeVisible();
    await expect(coversTable.locator("thead th")).toHaveText([
      "Heure",
      "Couverts",
      "Tables",
      "Part",
    ]);
    const row19 = coversTable.locator("tbody tr", { hasText: "19 h" });
    await expect(row19.locator("td")).toHaveText(["19 h", "4", "1", "30,8 %"]);
    await coversToggle.click();
    await expect(coversFigure.locator("table")).toHaveCount(0);
    await expect(coversFigure.getByTestId("chart-covers-visual")).toBeVisible();

    // Remaining figures render their series with direct labels.
    await expect(page.getByRole("figure", { name: "Temps de table" })).toContainText(
      "Moyenne : 102 min",
    );
    const salesMixFigure = page.getByRole("figure", { name: "Mix des ventes" });
    await expect(salesMixFigure).toContainText("Plats principaux");
    await expect(salesMixFigure).toContainText("57,6 %");
    await expect(salesMixFigure).toContainText("Autres (2 catégories)");
    await expect(salesMixFigure).toContainText("Ventes brutes d’articles : 354,00 $");
    await page.getByTestId("chart-sales-mix-table-toggle").click();
    await expect(salesMixFigure.locator("table")).toContainText("Articles vendus");
    await expect(salesMixFigure.locator("table tbody tr", { hasText: "Total" })).toContainText(
      "100 %",
    );
    const waitlistFigure = page.getByRole("figure", { name: "File d’attente" });
    await expect(waitlistFigure).toContainText("Appelées ou installées");
    await expect(waitlistFigure).toContainText("28,6 %");
    await expect(waitlistFigure).toContainText("Conversion : 28,6 % · attente moyenne : 20 min");

    // Insights: max 3, deterministic, each with a severity label and evidence link.
    const noShowInsight = page.getByTestId("dashboard-insight-no_show_rate_high");
    await expect(noShowInsight).toContainText("À surveiller");
    await expect(noShowInsight).toContainText(
      "Taux de non-présentation : 28,6 % (2 sur 7 réservations attendues), au-dessus de la cible de 7 %.",
    );
    await expect(
      noShowInsight.getByRole("link", { name: "Voir les réservations" }),
    ).toHaveAttribute("href", "/reservations");
    const turnInsight = page.getByTestId("dashboard-insight-turn_slower");
    await expect(turnInsight).toContainText(
      "Temps de table en hausse de 2 min par rapport à dimanche 14 mars.",
    );
    await expect(turnInsight.getByRole("link", { name: "Voir la répartition" })).toHaveAttribute(
      "href",
      "#chart-turns",
    );
    const waitlistInsight = page.getByTestId("dashboard-insight-waitlist_above_target");
    await expect(waitlistInsight).toContainText("Point fort");
    await expect(waitlistInsight).toContainText(
      "File d’attente : 28,6 % installée (2 sur 7), à la cible ou au-dessus (24 %).",
    );
    await expect(page.locator('[data-testid^="dashboard-insight-"]')).toHaveCount(3);
    await turnInsight.getByRole("link", { name: "Voir la répartition" }).click();
    await expect(page).toHaveURL(/#chart-turns$/);

    // CSV export: header summary download and per-card downloads carry real content.
    const headerExport = page.getByTestId("dashboard-export");
    await expect(headerExport).toHaveAttribute(
      "href",
      `/api/venues/${venueA1}/reports/summary?date=2027-03-21&format=csv`,
    );
    const [summaryDownload] = await Promise.all([
      page.waitForEvent("download"),
      headerExport.click(),
    ]);
    expect(summaryDownload.suggestedFilename()).toBe(
      `vif-dashboard-${venueA1}-2027-03-21-all-kpis.csv`,
    );
    const summaryPath = await summaryDownload.path();
    const summaryCsv = readFileSync(summaryPath ?? "", "utf8");
    expect(summaryCsv.split("\n")[0]).toBe(
      "metric,label_fr,label_en,value,unit,previous_value,delta_value,delta_pct,comparison_date",
    );
    expect(summaryCsv).toContain("covers,Couverts,Covers,13,count,8,5,62.5,2027-03-14");
    expect(summaryCsv).toContain(
      "turn_time,Temps de table,Turn time,102.0,min,100.0,2.0,2.0,2027-03-14",
    );

    const waitlistCsvLink = page.getByTestId("chart-waitlist-csv");
    await expect(waitlistCsvLink).toHaveAttribute(
      "href",
      `/api/venues/${venueA1}/reports/summary?date=2027-03-21&format=csv&section=waitlist`,
    );
    const [waitlistDownload] = await Promise.all([
      page.waitForEvent("download"),
      waitlistCsvLink.click(),
    ]);
    expect(waitlistDownload.suggestedFilename()).toBe(
      `vif-dashboard-${venueA1}-2027-03-21-all-waitlist.csv`,
    );
    const waitlistCsv = readFileSync((await waitlistDownload.path()) ?? "", "utf8");
    expect(waitlistCsv).toContain("added,Ajoutées,Added,7,100.0");
    expect(waitlistCsv).toContain("seated,Installées,Seated,2,28.6");

    // Filters: service, comparison, and date live in the URL and refresh in place.
    await page.getByRole("radio", { name: "Dîner" }).click();
    await expect(page).toHaveURL(/service=dinner/);
    await expect(page.getByTestId("dashboard-dateline")).toHaveText(
      "Dîner · dimanche 21 mars 2027",
    );
    await expect(page.getByTestId("kpi-covers")).toContainText("8");
    await expect(page.getByTestId("kpi-revPash")).toContainText("5,18 $");
    await expect(page.getByTestId("dashboard-verdict")).toContainText(
      "8 couverts servis, 259,00 $ de ventes nettes, avec un temps de table stable à 105 min.",
    );
    await expect(page.getByTestId("dashboard-insight-waitlist_below_target")).toContainText(
      "File d’attente : 20,0 % installée (1 sur 5), sous la cible de 24 %.",
    );

    await page.getByRole("combobox", { name: "Comparer" }).click();
    await page.getByRole("option", { name: "Aucune comparaison" }).click();
    await expect(page).toHaveURL(/compare=none/);
    await expect(page.getByTestId("kpi-comparison-covers")).toHaveText("Comparaison désactivée");
    await expect(page.getByTestId("kpi-delta-covers")).toHaveCount(0);
    await expect(page.getByTestId("kpi-delta-turnTime")).toHaveCount(0);
    await expect(page.getByTestId("dashboard-insight-waitlist_below_target")).toBeVisible();

    await page.getByRole("combobox", { name: "Comparer" }).click();
    await page.getByRole("option", { name: "Même service, semaine précédente" }).click();
    await expect(page).not.toHaveURL(/compare=none/);
    await expect(page.getByTestId("kpi-comparison-covers")).toHaveText("vs dimanche 14 mars");
    await expect(page.getByTestId("kpi-delta-turnTime")).toBeVisible();

    await page.getByLabel("Date du service").fill("2027-03-23");
    await expect(page).toHaveURL(/date=2027-03-23/);
    await expect(page.getByTestId("dashboard-status")).toContainText("Service en cours");
    await expect(page.getByTestId("dashboard-in-progress")).toContainText(
      "Service en cours : des tables sont encore ouvertes.",
    );
    await expect(page.getByTestId("dashboard-dateline")).toHaveText("Dîner · mardi 23 mars 2027");
    await expect(page.getByTestId("kpi-covers")).toContainText("2");
    for (const metric of ["covers", "checkAverage", "turnTime", "revPash"]) {
      await expect(page.getByTestId(`kpi-comparison-${metric}`)).toHaveText(
        "Aucun service comparable",
      );
    }
    await expect(page.getByTestId("dashboard-insight-sales_mix_top")).toContainText(
      "La catégorie Plats principaux pèse 68,2 % des ventes d’articles (30,00 $).",
    );
    await expect(page.getByTestId("dashboard-insight-covers_peak")).toContainText(
      "Pic de couverts à 17 h : 2 couverts (100,0 % du service).",
    );

    // Closed day (Monday) leads to the empty state and the next action opens the latest service.
    await page.getByRole("radio", { name: "Tous" }).click();
    await page.getByLabel("Date du service").fill("2027-03-22");
    const empty = page.getByTestId("dashboard-empty");
    await expect(empty).toHaveAttribute("data-state", "closed_day");
    await expect(empty).toContainText("Aucun service prévu ce jour-là.");
    await expect(empty).toContainText("Le restaurant est fermé le lundi.");
    await expect(page.getByTestId("dashboard-export")).toBeDisabled();
    await page.getByTestId("dashboard-open-latest").click();
    await expect(page.getByTestId("dashboard-sheet")).toBeVisible();
    await expect(page.getByTestId("dashboard-dateline")).toContainText("mardi 4 mai 2027");
    await expect(page.getByTestId("kpi-revPash")).toContainText("0,83 $");

    // Pre-service state for a future service day, including the day's book and waitlist.
    await page.goto("/dashboard?date=2099-01-06&service=dinner");
    const preService = page.getByTestId("dashboard-empty");
    await expect(preService).toHaveAttribute("data-state", "pre_service");
    await expect(preService).toContainText("Le service n’a pas encore commencé.");
    await expect(preService).toContainText(
      "Couverts, temps de table et RevPASH s’affichent dès la première table fermée.",
    );
    const book = page.getByTestId("dashboard-pre-service-book");
    await expect(book).toContainText("Réservations : 2 (6 couverts)");
    await expect(book).toContainText("File d’attente : 1");
    await expect(page.getByTestId("dashboard-export")).toBeDisabled();

    // Past day without any service data.
    await page.goto("/dashboard?date=2026-12-01&service=dinner");
    await expect(page.getByTestId("dashboard-empty")).toHaveAttribute("data-state", "no_data");
    await expect(page.getByTestId("dashboard-empty")).toContainText(
      "Aucune donnée pour ce service.",
    );

    // Reload-free FR → EN switch keeps the loaded summary and translates every label.
    await page.goto("/dashboard?date=2027-03-21");
    await expect(page.getByTestId("dashboard-sheet")).toBeVisible();
    await page.getByRole("radio", { name: "EN" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
    await expect(page.getByTestId("dashboard-dateline")).toHaveText(
      "All services · Sunday, March 21, 2027",
    );
    await expect(page.getByTestId("kpi-covers")).toContainText("Covers");
    await expect(page.getByTestId("kpi-comparison-covers")).toHaveText("vs Sunday, March 14");
    await expect(page.getByTestId("dashboard-verdict")).toContainText(
      "13 covers served, $346.00 in net sales",
    );
    await expect(page.getByTestId("dashboard-insight-no_show_rate_high")).toContainText(
      "No-show rate: 28.6% (2 of 7 expected reservations), above the 7% target.",
    );
  });

  test("enforces read-only roles, permission denial, skeleton loading, error retry, and offline read-only mode", async ({
    browser,
    page,
  }: {
    browser: Browser;
    page: Page;
  }) => {
    // Host: read-only view_reports, locked export with an explanation, drill-down without export.
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, fixtures.EMAILS.hostA, fixtures.PASSWORDS.hostA, { venuePicker: false });
    await page.goto("/dashboard?date=2027-03-21");
    await expect(page.getByTestId("dashboard-sheet")).toBeVisible({ timeout: 30_000 });
    const locked = page.getByTestId("dashboard-export-locked");
    await expect(locked).toContainText("Export réservé");
    await expect(page.locator('[data-testid$="-csv"]')).toHaveCount(0);
    await locked.focus();
    await expect(page.getByRole("tooltip")).toContainText(
      "Votre rôle peut consulter le tableau de bord, mais pas exporter. Demandez à un gérant.",
    );
    await page.keyboard.press("Escape");
    await page.getByTestId("kpi-open-covers").click();
    const hostDialog = page.getByRole("dialog");
    await expect(hostDialog).toBeVisible();
    await expect(hostDialog.getByTestId("kpi-detail-export")).toHaveCount(0);
    await hostDialog.getByRole("button", { name: "Fermer" }).last().click();
    await expect(hostDialog).toBeHidden();
    await expect(page.getByTestId("kpi-open-covers")).toBeFocused();

    // Accountant: view + export allowed.
    const accountantContext = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    const accountantPage = await accountantContext.newPage();
    try {
      await signIn(accountantPage, fixtures.EMAILS.accountantA, fixtures.PASSWORDS.accountantA, {
        venuePicker: true,
      });
      await accountantPage.goto("/dashboard?date=2027-03-21");
      await expect(accountantPage.getByTestId("dashboard-sheet")).toBeVisible({
        timeout: 30_000,
      });
      await expect(accountantPage.getByTestId("dashboard-export")).toHaveAttribute(
        "href",
        `/api/venues/${venueA1}/reports/summary?date=2027-03-21&format=csv`,
      );
      await expect(accountantPage.locator('[data-testid$="-csv"]')).toHaveCount(4);
    } finally {
      await accountantContext.close();
    }

    // Server: no view_reports at all → permission state with a next action and no dashboard data.
    const serverContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const serverPage = await serverContext.newPage();
    try {
      await signIn(serverPage, fixtures.EMAILS.serverA, fixtures.PASSWORDS.serverA, {
        venuePicker: false,
      });
      const permission = serverPage.getByTestId("dashboard-permission");
      await expect(permission).toBeVisible({ timeout: 30_000 });
      await expect(permission).toContainText("Accès réservé");
      await expect(
        permission.getByRole("link", { name: "Ouvrir les réservations" }),
      ).toHaveAttribute("href", "/reservations");
      await expect(serverPage.getByTestId("dashboard-sheet")).toHaveCount(0);
    } finally {
      await serverContext.close();
    }

    // Owner: error → retry, delayed skeleton, and offline read-only states.
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, fixtures.EMAILS.ownerA, fixtures.PASSWORDS.ownerA, { venuePicker: true });
    await page.goto("/dashboard?date=2027-03-21");
    await expect(page.getByTestId("dashboard-sheet")).toBeVisible({ timeout: 30_000 });

    const summaryPattern = /\/api\/venues\/[^/]+\/reports\/summary/;
    let mode: "error" | "delay" | "pass" = "error";
    await page.route(summaryPattern, async (route) => {
      const url = route.request().url();
      if (url.includes("format=csv") || mode === "pass") {
        await route.continue();
        return;
      }
      if (mode === "error") {
        await route.fulfill({
          status: 503,
          contentType: "application/problem+json",
          body: JSON.stringify({ code: "internal", detail: "API unreachable" }),
        });
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 800));
      await route.continue();
    });

    await page.getByRole("radio", { name: "Dîner" }).click();
    const errorPanel = page.getByTestId("dashboard-error");
    await expect(errorPanel).toBeVisible();
    await expect(errorPanel).toContainText("Le tableau de bord n’a pas pu être chargé.");
    await expect(errorPanel).toContainText("L’API n’a pas répondu.");
    await expect(errorPanel.getByRole("link", { name: "Ouvrir les réservations" })).toBeVisible();
    await expect(page.getByTestId("dashboard-sheet")).toHaveCount(0);

    mode = "pass";
    await page.getByTestId("dashboard-retry").click();
    await expect(page.getByTestId("dashboard-sheet")).toBeVisible();
    await expect(page).toHaveURL(/service=dinner/);
    await expect(page.getByTestId("kpi-covers")).toContainText("8");

    mode = "delay";
    await page.getByRole("radio", { name: "Brunch" }).click();
    await expect(page.getByTestId("dashboard-skeleton")).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId("dashboard-sheet")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("dashboard-dateline")).toHaveText(
      "Brunch · dimanche 21 mars 2027",
    );
    await page.unroute(summaryPattern);

    // Offline: calm banner, filters disabled, export disabled, data remains visible.
    await page.getByRole("radio", { name: "Tous" }).click();
    await expect(page.getByTestId("kpi-covers")).toContainText("13");
    await page.context().setOffline(true);
    const offlineBanner = page.getByTestId("dashboard-offline");
    await expect(offlineBanner).toBeVisible();
    await expect(offlineBanner).toContainText("Hors ligne — lecture seule.");
    await expect(page.getByLabel("Date du service")).toBeDisabled();
    await expect(page.getByRole("radio", { name: "Dîner" })).toBeDisabled();
    await expect(page.getByTestId("dashboard-export")).toBeDisabled();
    await expect(page.getByTestId("dashboard-sheet")).toBeVisible();
    await page.context().setOffline(false);
    await expect(offlineBanner).toBeHidden({ timeout: 10_000 });
    await expect(page.getByLabel("Date du service")).toBeEnabled();
    await expect(page.getByTestId("dashboard-export")).toHaveAttribute("href", /format=csv/);
  });

  test("reflows at 390 px and 1024 px with 44 px targets and no horizontal overflow", async ({
    browser,
  }: {
    browser: Browser;
  }) => {
    const token = await apiLogin(fixtures.EMAILS.ownerA, fixtures.PASSWORDS.ownerA);

    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: "fr-CA",
    });
    await mobileContext.addCookies([
      { name: "vif_session", value: token, url: "http://localhost:3000" },
      { name: "vif_venue", value: venueA1, url: "http://localhost:3000" },
    ]);
    const mobile = await mobileContext.newPage();
    try {
      await mobile.goto("/dashboard?date=2027-03-21&service=dinner");
      await expect(mobile.getByTestId("dashboard-sheet")).toBeVisible({ timeout: 30_000 });
      const overflow = await mobile.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
      const coversBox = await mobile.getByTestId("kpi-covers").boundingBox();
      const checkBox = await mobile.getByTestId("kpi-checkAverage").boundingBox();
      expect(coversBox?.y ?? 0).toBeGreaterThan(0);
      expect(checkBox?.y ?? 0).toBeGreaterThan((coversBox?.y ?? 0) + (coversBox?.height ?? 0) - 1);
      expect(Math.round(checkBox?.x ?? -1)).toBe(Math.round(coversBox?.x ?? -2));
      const exportBox = await mobile.getByTestId("dashboard-export").boundingBox();
      expect(exportBox?.height ?? 0).toBeGreaterThanOrEqual(44);
      const dinnerRadioBox = await mobile.getByRole("radio", { name: "Dîner" }).boundingBox();
      expect(dinnerRadioBox?.height ?? 0).toBeGreaterThanOrEqual(44);
      const toggleBox = await mobile.getByTestId("chart-covers-table-toggle").boundingBox();
      expect(toggleBox?.height ?? 0).toBeGreaterThanOrEqual(44);
      await expect(mobile.getByRole("figure", { name: "Couverts par heure" })).toBeVisible();
    } finally {
      await mobileContext.close();
    }

    const tabletContext = await browser.newContext({
      viewport: { width: 1024, height: 768 },
      locale: "fr-CA",
    });
    await tabletContext.addCookies([
      { name: "vif_session", value: token, url: "http://localhost:3000" },
      { name: "vif_venue", value: venueA1, url: "http://localhost:3000" },
    ]);
    const tablet = await tabletContext.newPage();
    try {
      await tablet.goto("/dashboard?date=2027-03-21");
      await expect(tablet.getByTestId("dashboard-sheet")).toBeVisible({ timeout: 30_000 });
      const overflow = await tablet.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
      const first = await tablet.getByTestId("kpi-covers").boundingBox();
      const last = await tablet.getByTestId("kpi-revPash").boundingBox();
      expect(Math.round(first?.y ?? -1)).toBe(Math.round(last?.y ?? -2));
      expect(last?.x ?? 0).toBeGreaterThan(first?.x ?? 0);
      await expect(tablet.getByTestId("kpi-covers")).toContainText("13");
    } finally {
      await tabletContext.close();
    }
  });
});
