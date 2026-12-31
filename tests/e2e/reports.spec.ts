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
  accountantA: string;
  ownerB: string;
}

interface FixturesModule {
  EMAILS: FixtureAccounts;
  PASSWORDS: FixtureAccounts;
  USER_IDS: FixtureAccounts;
  TENANT_A: string;
  VENUE_A1: string;
  installFixtures(pool: TestPool): Promise<void>;
  cleanupFixtures(pool: TestPool): Promise<void>;
}

interface DbModule {
  loadRootEnv(): void;
  resolveDatabaseConfig(): unknown;
  createPool(config: unknown): TestPool;
  createDb(pool: TestPool): unknown;
  runMigrations(db: unknown): Promise<void>;
}

const API_URL = "http://127.0.0.1:3001";
const FLOOR_SALLE = "flr_rpt_salle";
const SECTION_SALLE = "sec_rpt_salle";
const TABLE_D01 = "tbl_rpt_d01";
const MENU = "men_rpt_v1";
const CAT_MAINS = "cat_rpt_plats";
const CAT_DESSERTS = "cat_rpt_desserts";
const ITEMS = {
  saumon: {
    id: "itm_rpt_saumon",
    categoryId: CAT_MAINS,
    nameFr: "Saumon grillé",
    priceCents: 3400,
    costCents: 1100,
  },
  poulet: {
    id: "itm_rpt_poulet",
    categoryId: CAT_MAINS,
    nameFr: "Poulet rôti",
    priceCents: 3200,
    costCents: 900,
  },
  boeuf: {
    id: "itm_rpt_boeuf",
    categoryId: CAT_MAINS,
    nameFr: "Bœuf braisé",
    priceCents: 3600,
    costCents: 1300,
  },
  burger: {
    id: "itm_rpt_burger",
    categoryId: CAT_MAINS,
    nameFr: "Burger Maison Orme",
    priceCents: 2400,
    costCents: 650,
  },
  creme: {
    id: "itm_rpt_creme",
    categoryId: CAT_DESSERTS,
    nameFr: "Crème brûlée",
    priceCents: 1100,
    costCents: 320,
  },
  tarte: {
    id: "itm_rpt_tarte",
    categoryId: CAT_DESSERTS,
    nameFr: "Tarte au sucre",
    priceCents: 1200,
    costCents: 450,
  },
} as const;

const SESSION_DATES = [
  "2027-02-23",
  "2027-02-24",
  "2027-02-25",
  "2027-02-26",
  "2027-02-27",
  "2027-02-28",
  "2027-03-02",
  "2027-03-03",
  "2027-03-04",
  "2027-03-05",
  "2027-03-06",
  "2027-03-07",
  "2027-03-09",
  "2027-03-10",
  "2027-03-11",
  "2027-03-12",
  "2027-03-13",
  "2027-03-14",
  "2027-03-16",
  "2027-03-17",
];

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

function offsetFor(date: string): string {
  return date >= "2027-03-14" ? "-04:00" : "-05:00";
}

async function setupReportsFixture(): Promise<void> {
  const db = getPool();
  await db.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ($1, $2, $3, 'Salle', 1200, 800, 1, 'published', now())`,
    [FLOOR_SALLE, tenantA, venueA1],
  );
  await db.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ($1, $2, $3, $4, 'A', 'Façade', 'amber', 1)`,
    [SECTION_SALLE, tenantA, venueA1, FLOOR_SALLE],
  );
  await db.query(
    `insert into "table"
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h,
        joinable, accessible, status)
     values ($1, $2, $3, $4, $5, 'D01', 4, 'square', 60, 60, 96, 72, false, false, 'available')`,
    [TABLE_D01, tenantA, venueA1, FLOOR_SALLE, SECTION_SALLE],
  );
  await db.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ($1, $2, $3, 'Carte rapports', 'fr-CA', 1, 'published', now())`,
    [MENU, tenantA, venueA1],
  );
  const categories = [
    [CAT_MAINS, "Plats principaux", "Mains"],
    [CAT_DESSERTS, "Desserts", "Desserts"],
  ] as const;
  for (const [index, [id, name, nameEn]] of categories.entries()) {
    await db.query(
      `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [id, tenantA, venueA1, MENU, name, nameEn, index + 1],
    );
  }
  for (const [index, item] of Object.values(ITEMS).entries()) {
    await db.query(
      `insert into menu_item
         (id, tenant_id, venue_id, category_id, name_fr, name_en, price_cents, cost_cents,
          tax_class, sort_order)
       values ($1, $2, $3, $4, $5, $5, $6, $7, 'prepared_food', $8)`,
      [
        item.id,
        tenantA,
        venueA1,
        item.categoryId,
        item.nameFr,
        item.priceCents,
        item.costCents,
        index + 1,
      ],
    );
  }
}

async function setupReportsDataset(): Promise<void> {
  const db = getPool();
  const ownerId = fixtures.USER_IDS.ownerA;
  for (const [index, date] of SESSION_DATES.entries()) {
    const offset = offsetFor(date);
    const openedAt = `${date}T18:00:00${offset}`;
    const closedAt = `${date}T19:45:00${offset}`;
    const seq = String(index + 1).padStart(2, "0");
    const sessionId = `rpt_ses_${seq}`;
    const orderId = `rpt_ord_${seq}`;
    const checkId = `rpt_chk_${seq}`;
    await db.query(
      `insert into table_session
         (id, tenant_id, venue_id, table_id, covers, server_id, status, opened_at, closed_at)
       values ($1, $2, $3, $4, 4, $5, 'closed', $6, $7)`,
      [sessionId, tenantA, venueA1, TABLE_D01, fixtures.USER_IDS.serverA, openedAt, closedAt],
    );
    await db.query(
      `insert into "order"
         (id, tenant_id, venue_id, table_session_id, status, channel, opened_at, closed_at)
       values ($1, $2, $3, $4, 'closed', 'dine_in', $5, $6)`,
      [orderId, tenantA, venueA1, sessionId, openedAt, closedAt],
    );
    const items: Array<[string, number]> = [
      [ITEMS.saumon.id, 3],
      [ITEMS.poulet.id, 2],
      [ITEMS.boeuf.id, 2],
      [ITEMS.burger.id, 3],
      [ITEMS.creme.id, 3],
      [ITEMS.tarte.id, 1],
    ];
    let subtotal = 0;
    for (const [itemIndex, [menuItemId, qty]] of items.entries()) {
      const item = Object.values(ITEMS).find((entry) => entry.id === menuItemId);
      if (!item) continue;
      subtotal += item.priceCents * qty;
      await db.query(
        `insert into order_item
           (id, tenant_id, venue_id, order_id, menu_item_id, seat, course, qty, status, price_cents, created_at)
         values ($1, $2, $3, $4, $5, 1, 'main', $6, 'bumped', $7, $8)`,
        [
          `rpt_oi_${seq}_${itemIndex}`,
          tenantA,
          venueA1,
          orderId,
          menuItemId,
          qty,
          item.priceCents,
          openedAt,
        ],
      );
    }
    const discount = index === 0 ? 1200 : 0;
    const taxable = subtotal - discount;
    const gst = Math.round(taxable * 0.05);
    const qst = Math.round(taxable * 0.09975);
    const tax = gst + qst;
    const total = taxable + tax;
    await db.query(
      `insert into "check"
         (id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents, gst_cents,
          qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents, created_at, closed_at)
       values ($1, $2, $3, $4, 'closed', $5, $6, $7, $8, $9, 0, 5000, $10, $11, $12)`,
      [
        checkId,
        tenantA,
        venueA1,
        orderId,
        subtotal,
        discount,
        gst,
        qst,
        tax,
        total,
        openedAt,
        closedAt,
      ],
    );
    await db.query(
      `insert into payment
         (id, tenant_id, venue_id, check_id, provider, provider_ref, amount_cents, tip_cents, status, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, 5000, 'approved', $8)`,
      [
        `rpt_pay_${seq}`,
        tenantA,
        venueA1,
        checkId,
        index % 2 === 0 ? "moneris" : "cash",
        `rpt_ref_${seq}`,
        total,
        closedAt,
      ],
    );
    if (index === 0) {
      await db.query(
        `insert into discount (id, tenant_id, venue_id, check_id, type, amount_cents, reason, approved_by, created_at)
         values ('rpt_disc_1', $1, $2, $3, 'comp', 1200, 'Geste commercial', $4, $5)`,
        [tenantA, venueA1, checkId, ownerId, closedAt],
      );
    }
    if (index === SESSION_DATES.length - 1) {
      await db.query(
        `insert into order_item
           (id, tenant_id, venue_id, order_id, menu_item_id, seat, course, qty, status, price_cents, created_at)
         values ('rpt_void_item', $1, $2, $3, $4, 1, 'main', 1, 'voided', 3400, $5)`,
        [tenantA, venueA1, orderId, ITEMS.saumon.id, openedAt],
      );
      await db.query(
        `insert into void_log (id, tenant_id, venue_id, order_item_id, reason, actor_id, approved_by, created_at)
         values ('rpt_void_1', $1, $2, 'rpt_void_item', 'Erreur de saisie', $3, $4, $5)`,
        [tenantA, venueA1, ownerId, ownerId, openedAt],
      );
      await db.query(
        `insert into item_86 (id, tenant_id, venue_id, menu_item_id, reason, started_at, ended_at, actor_id, scope)
         values ('rpt_86_1', $1, $2, $3, 'Vente terminée', $4, $5, $6, 'item')`,
        [
          tenantA,
          venueA1,
          ITEMS.tarte.id,
          "2027-03-10T19:00:00-05:00",
          "2027-03-10T20:00:00-05:00",
          ownerId,
        ],
      );
    }
  }

  const reservations = [
    ["rpt_res_1", "completed", 2],
    ["rpt_res_2", "completed", 4],
    ["rpt_res_3", "completed", 2],
    ["rpt_res_4", "no_show", 4],
    ["rpt_res_5", "cancelled", 2],
    ["rpt_res_6", "confirmed", 2],
  ] as const;
  for (const [id, status, partySize] of reservations) {
    await db.query(
      `insert into reservation
         (id, tenant_id, venue_id, party_size, start_at, duration_min, status, source, table_id)
       values ($1, $2, $3, $4, '2027-03-21T19:00:00-04:00', 105, $5, 'web', $6)`,
      [id, tenantA, venueA1, partySize, status, TABLE_D01],
    );
  }
  const waitlist = [
    ["rpt_wl_1", "seated", 25],
    ["rpt_wl_2", "left", null],
    ["rpt_wl_3", "left", null],
    ["rpt_wl_4", "left", null],
    ["rpt_wl_5", "removed", null],
  ] as const;
  for (const [index, [id, status, wait]] of waitlist.entries()) {
    await db.query(
      `insert into waitlist_entry
         (id, tenant_id, venue_id, party_size, quoted_min, quoted_max, status, actual_wait_min,
          created_at, seated_at)
       values ($1, $2, $3, 2, 20, 30, $4, $5, '2027-03-21T19:0${index}:00-04:00',
               case when $4 = 'seated' then '2027-03-21T19:25:00-04:00'::timestamptz else null end)`,
      [id, tenantA, venueA1, status, wait],
    );
  }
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

const RANGE_28 = "from=2027-02-22&to=2027-03-21&service=all";
const RANGE_7 = "from=2027-03-15&to=2027-03-21&service=all";

test.describe("reports v2 workspace (STEP-025)", () => {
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
    await setupReportsFixture();
    await setupReportsDataset();
    await apiLogin(fixtures.EMAILS.ownerA, fixtures.PASSWORDS.ownerA);
  });

  test.afterAll(async () => {
    if (pool) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("renders the reports workspace with 240 px nav, definitions, KPIs, accessible charts, menu matrix, and signed export", async ({
    page,
  }: {
    page: Page;
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, fixtures.EMAILS.ownerA, fixtures.PASSWORDS.ownerA, { venuePicker: true });
    await page.goto(`/reports?report=menu-engineering&${RANGE_28}`);
    await expect(page.getByTestId("report-sheet")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("reports")).toHaveAttribute("data-hydrated", "true");
    await expect(page.getByTestId("report-sheet")).toHaveAttribute(
      "data-report",
      "menu-engineering",
    );
    await expect(page.getByTestId("report-title")).toHaveText("Ingénierie de menu");
    await expect(page.getByTestId("report-definition")).toContainText("70 %");
    await expect(page.getByTestId("report-venue")).toHaveText("Test Venue A1");
    await expect(page.getByTestId("report-range")).toContainText("22 févr. 2027");
    await expect(page.getByTestId("report-range")).toContainText("21 mars 2027");
    await expect(page.getByTestId("report-generated-at")).not.toBeEmpty();

    // Report nav: 12 reports, 240 px aside, aria-current on the active report.
    await expect(page.locator("[data-testid^='report-nav-']")).toHaveCount(12);
    const asideBox = await page.getByTestId("reports-nav-aside").boundingBox();
    expect(Math.round(asideBox?.width ?? 0)).toBe(240);
    await expect(page.getByTestId("report-nav-menu-engineering")).toHaveAttribute(
      "aria-current",
      "page",
    );

    // KPI tooltips expose the definition and formula (AT-REP-11).
    await expect(
      page.locator("[data-testid^='report-kpi-']").filter({ hasText: "Articles analysés" }),
    ).toBeVisible();
    const itemCountInfo = page.getByTestId("report-kpi-info-itemCount");
    await itemCountInfo.focus();
    await expect(page.getByRole("tooltip")).toBeVisible();
    await expect(page.getByRole("tooltip")).toContainText(
      "Articles vendus au moins une fois pendant la période",
    );
    await expect(page.getByRole("tooltip")).toContainText("Compte des articles vendus");
    await page.keyboard.press("Escape");

    // Menu matrix chart: quadrant shapes, category selector, legend, aria summary, table toggle.
    const quadrantFigure = page.getByTestId("report-figure-menu-engineering-quadrant");
    await expect(quadrantFigure).toBeVisible();
    await expect(quadrantFigure).toHaveAccessibleName("Matrice d’ingénierie de menu");
    await expect(page.getByTestId("menu-matrix-summary")).toContainText(
      "Plats principaux : 3 étoiles, 1 chevaux de labour",
    );
    await expect(page.getByTestId("menu-matrix-summary")).toContainText("Seuil de popularité");
    await expect(
      quadrantFigure.locator("[data-testid^='matrix-point-'] circle").first(),
    ).toBeVisible();
    await expect(
      quadrantFigure.locator("[data-testid^='matrix-point-'] rect").first(),
    ).toBeVisible();
    await page.getByTestId("menu-matrix-category").selectOption({ label: "Desserts" });
    await expect(page.getByTestId("menu-matrix-summary")).toContainText(
      "Desserts : 1 étoiles, 0 chevaux de labour, 0 énigmes et 1 chiens",
    );
    await expect(
      quadrantFigure.locator("[data-testid^='matrix-point-'] polygon").first(),
    ).toBeVisible();
    const toggle = page.getByTestId("report-chart-menu-engineering-quadrant-table-toggle");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("report-table-menu-engineering-matrix")).toContainText(
      "Saumon grillé",
    );
    await expect(page.getByTestId("report-table-menu-engineering-matrix")).toContainText(
      "Burger Maison Orme",
    );
    await expect(page.getByTestId("report-table-menu-engineering-matrix")).toContainText(
      "Tarte au sucre",
    );
    await toggle.click();
    await expect(page.getByTestId("menu-matrix-category")).toBeVisible();

    // Recommendations from the deterministic class rules.
    await expect(page.getByTestId("report-recommendations")).toBeVisible();
    await expect(page.getByTestId("report-recommendations")).toContainText(
      "Protéger et mettre en valeur",
    );
    await expect(page.getByTestId("report-recommendations")).toContainText(
      "Réviser le prix ou le coût",
    );
    await expect(page.getByTestId("report-recommendations")).toContainText("Retirer ou repenser");

    // AT-REP-08 signed CSV export: POST creates a 15 min signed URL, download matches the screen.
    const exportResponsePromise = page.waitForResponse(
      (response) =>
        response.url().includes("/reports/menu-engineering/export") &&
        response.request().method() === "POST",
    );
    const downloadPromise = page.waitForEvent("download");
    await page.getByTestId("reports-export").click();
    const exportResponse = await exportResponsePromise;
    expect(exportResponse.status()).toBe(200);
    const exportPayload = (await exportResponse.json()) as {
      export: { token: string; expiresAt: string; expiresInSeconds: number; filename: string };
    };
    expect(exportPayload.export.expiresInSeconds).toBe(900);
    const delta = Date.parse(exportPayload.export.expiresAt) - Date.now();
    expect(delta).toBeGreaterThan(880_000);
    expect(delta).toBeLessThanOrEqual(900_000);
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(
      `vif-report-${venueA1}-menu-engineering-2027-02-22-2027-03-21-all.csv`,
    );
    const csvPath = await download.path();
    const csv = readFileSync(csvPath ?? "", "utf8");
    const lines = csv.split("\n");
    expect(lines[0]).toBe(
      "category_fr,category_en,item_id,item_fr,item_en,class,cm,cm_percent,popularity,popularity_threshold,qty,revenue,margin",
    );
    expect(csv).toContain(",Saumon grillé,");
    expect(csv).toContain(",star,");
    expect(csv).toContain(",plowhorse,");
    expect(csv).toContain(",dog,");
    const totalLine = lines.at(-1) ?? "";
    expect(totalLine.startsWith("TOTAL,TOTAL,")).toBe(true);
    const totalQty = Number(totalLine.split(",")[10]);
    expect(totalQty).toBe(20 * (3 + 2 + 2 + 3 + 3 + 1));
    await expect(page.getByTestId("reports-export-status")).toContainText("15 min");

    // Small-sample warning: under 4 weeks no recommendations (AT-REP-05).
    await page.goto(`/reports?report=menu-engineering&${RANGE_7}`);
    await expect(page.getByTestId("report-small-sample")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("report-small-sample")).toContainText("Moins de 4 semaines");
    await expect(page.getByTestId("report-recommendations")).toHaveCount(0);

    // Empty state keeps the definition visible.
    await page.goto("/reports?report=sales&from=2026-01-01&to=2026-01-07&service=all");
    await expect(page.getByTestId("report-empty")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("report-definition")).toContainText("04:00");

    // Sales summarises checks; tooltip definitions match PLAN 6.9.
    await page.goto(`/reports?report=sales&${RANGE_28}`);
    await expect(page.getByTestId("report-sheet")).toHaveAttribute("data-report", "sales", {
      timeout: 30_000,
    });
    await expect(page.getByTestId("report-kpi-netSales")).toContainText("Ventes nettes");
    await page.getByTestId("report-kpi-info-netSales").focus();
    await expect(page.getByRole("tooltip")).toContainText("Sous-total moins rabais et comps");
    await expect(page.getByRole("tooltip")).toContainText("Sous-total − rabais et comps");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("report-chart-sales-daily-table-toggle")).toBeVisible();
    await expect(page.getByTestId("report-figure-sales-daily")).toHaveAccessibleName(
      "Ventes nettes par jour",
    );

    // Client-side report navigation keeps the filters and updates the URL.
    await page.getByTestId("report-nav-waitlist").click();
    await expect(page.getByTestId("report-sheet")).toHaveAttribute("data-report", "waitlist", {
      timeout: 30_000,
    });
    await expect(page).toHaveURL(/report=waitlist/);
    await expect(page.getByTestId("report-kpi-noShowRate")).toContainText(
      "Taux de non-présentation",
    );
    await expect(page.getByTestId("report-figure-waitlist-funnel-chart")).toBeVisible();

    // Every report in the nav renders (data or empty) without an error panel.
    for (const report of [
      "revpash",
      "turns",
      "sales-mix",
      "voids",
      "discounts",
      "server-performance",
      "86-impact",
      "tax",
      "tips",
    ]) {
      await page.getByTestId(`report-nav-${report}`).click();
      await expect(page.getByTestId("report-sheet")).toHaveAttribute("data-report", report, {
        timeout: 30_000,
      });
      await expect(page.getByTestId("reports-error")).toHaveCount(0);
      await expect(page.getByTestId("report-definition")).not.toBeEmpty();
    }
  });

  test("supports 390 px and 1024 px reflow, range validation, offline mode, and error retry", async ({
    page,
  }: {
    page: Page;
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, fixtures.EMAILS.ownerA, fixtures.PASSWORDS.ownerA, { venuePicker: true });
    await page.goto(`/reports?report=waitlist&${RANGE_28}`);
    await expect(page.getByTestId("report-sheet")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("reports")).toHaveAttribute("data-hydrated", "true");

    // Invalid range blocks the fetch and announces the error.
    await page.getByTestId("reports-to").fill("2027-02-20");
    await expect(page.getByTestId("reports-range-invalid")).toBeVisible();
    await expect(page.getByTestId("reports-range-invalid")).toContainText(
      "La date de début doit précéder",
    );
    await page.getByTestId("reports-to").fill("2027-03-21");
    await expect(page.getByTestId("reports-range-invalid")).toHaveCount(0);

    // Error then retry succeeds.
    let failOnce = true;
    await page.route(/\/api\/venues\/[^/]+\/reports\/sales(\?|$)/, async (route) => {
      if (failOnce) {
        failOnce = false;
        await route.fulfill({
          status: 503,
          contentType: "application/problem+json",
          body: JSON.stringify({ code: "internal", title: "Down", status: 503 }),
        });
        return;
      }
      await route.continue();
    });
    await page.getByTestId("report-nav-sales").click();
    await expect(page.getByTestId("reports-error")).toBeVisible({ timeout: 30_000 });
    await page.getByTestId("reports-retry").click();
    await expect(page.getByTestId("report-sheet")).toHaveAttribute("data-report", "sales", {
      timeout: 15_000,
    });

    // Offline read-only: banner, filters and export disabled, data stays visible.
    await page.context().setOffline(true);
    await expect(page.getByTestId("reports-offline")).toBeVisible();
    await expect(page.getByTestId("reports-export")).toBeDisabled();
    await expect(page.getByTestId("reports-from")).toBeDisabled();
    await expect(page.getByTestId("report-sheet")).toBeVisible();
    await page.context().setOffline(false);
    await expect(page.getByTestId("reports-offline")).toBeHidden({ timeout: 10_000 });
    await expect(page.getByTestId("reports-export")).toBeEnabled();

    // 1024 px and 390 px: no horizontal page overflow, 44 px controls, chart table toggle.
    for (const width of [1024, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/reports?report=menu-engineering&${RANGE_28}`);
      await expect(page.getByTestId("report-sheet")).toBeVisible({ timeout: 30_000 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
      const exportBox = await page.getByTestId("reports-export").boundingBox();
      expect(exportBox?.height ?? 0).toBeGreaterThanOrEqual(44);
      const toggleBox = await page
        .getByTestId("report-chart-menu-engineering-quadrant-table-toggle")
        .boundingBox();
      expect(toggleBox?.height ?? 0).toBeGreaterThanOrEqual(44);
      const navBox = await page.getByTestId("report-nav-sales").boundingBox();
      expect(navBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });

  test("enforces host read-only lock and server permission denial", async ({
    browser,
    page,
  }: {
    browser: Browser;
    page: Page;
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page, fixtures.EMAILS.hostA, fixtures.PASSWORDS.hostA, { venuePicker: false });
    await page.goto(`/reports?report=menu-engineering&${RANGE_28}`);
    await expect(page.getByTestId("report-sheet")).toBeVisible({ timeout: 30_000 });
    const locked = page.getByTestId("reports-export-locked");
    await expect(locked).toContainText("Export réservé");
    await expect(page.getByTestId("reports-export")).toHaveCount(0);
    await locked.focus();
    await expect(page.getByRole("tooltip")).toContainText(
      "Votre rôle peut consulter les rapports, mais pas exporter.",
    );
    await page.keyboard.press("Escape");

    const serverContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const serverPage = await serverContext.newPage();
    try {
      await signIn(serverPage, fixtures.EMAILS.serverA, fixtures.PASSWORDS.serverA, {
        venuePicker: false,
      });
      await serverPage.goto("/reports");
      await expect(serverPage.getByTestId("reports-permission")).toBeVisible({
        timeout: 30_000,
      });
      await expect(serverPage.getByTestId("report-sheet")).toHaveCount(0);
    } finally {
      await serverContext.close();
    }
  });
});
