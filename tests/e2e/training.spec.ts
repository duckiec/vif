import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";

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
  kitchenA: string;
  kitchenManagerA: string;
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
const TABLET_URL = "http://localhost:8081";
const KDS_URL = "http://localhost:5174";
const TRAINING = "tst_ven_a1_training";
const FLOOR = "flr_e2e_tr_salle";
const SECTION = "sec_e2e_tr_a";
const TABLE = (label: string) => `tbl_e2e_tr_${label.toLowerCase()}`;

let pool: TestPool | undefined;
let fixtures: FixturesModule;

async function loadDist(relativePath: string): Promise<Record<string, unknown>> {
  return (await import(pathToFileURL(join(process.cwd(), relativePath)).href)) as Record<
    string,
    unknown
  >;
}

function getPool(): TestPool {
  if (!pool) {
    throw new Error("Test pool is not initialized.");
  }
  return pool;
}

async function rows<T = Record<string, unknown>>(
  sql: string,
  values: unknown[] = [],
): Promise<T[]> {
  return (await getPool().query(sql, values)).rows as T[];
}

async function apiLogin(email: string, password: string): Promise<string> {
  const response = await fetch(`${API_URL}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const raw = await response.text();
  expect(response.status, raw).toBe(200);
  return (JSON.parse(raw) as { token: string }).token;
}

async function apiCall(
  method: string,
  path: string,
  options: { token?: string; payload?: unknown } = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  if (options.payload !== undefined) {
    headers["content-type"] = "application/json";
  }
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    ...(options.payload !== undefined ? { body: JSON.stringify(options.payload) } : {}),
  });
  const raw = await response.text();
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    body = {};
  }
  return { status: response.status, body };
}

async function setupTrainingFixture(): Promise<void> {
  const db = getPool();
  const tenant = fixtures.TENANT_A;
  await db.query(
    `insert into venue (id, tenant_id, name, slug, address, timezone, tax_profile)
     values ($1, $2, 'Test Venue A1 - Formation', 'test-venue-a1-formation',
             '100 Rue Test, Montréal (Québec) H2X 1A1', 'America/Toronto',
             '{"gstRate":5,"qstRate":9.975}'::jsonb)`,
    [TRAINING, tenant],
  );
  await db.query(
    `insert into feature_flag (id, tenant_id, key, enabled, rules)
     values ('flag_t_e2e_training', $1, 'training_mode', false, $2::jsonb)`,
    [tenant, JSON.stringify({ venues: { [TRAINING]: true } })],
  );
  await db.query(
    `insert into membership (id, user_id, tenant_id, venue_id, role)
     values ('mem_t_host_a_training', 'usr_t_host_a', $1, $2, 'host'),
            ('mem_t_server_a_training', 'usr_t_server_a', $1, $2, 'server'),
            ('mem_t_kitchen_a_training', 'usr_t_kitchen_a', $1, $2, 'kitchen')`,
    [tenant, TRAINING],
  );
  await db.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ($1, $2, $3, 'Salle', 1200, 800, 1, 'published', now())`,
    [FLOOR, tenant, TRAINING],
  );
  await db.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ($1, $2, $3, $4, 'A', 'Façade', 'amber', 1)`,
    [SECTION, tenant, TRAINING, FLOOR],
  );
  for (const [label, seats, shape] of [
    ["D01", 2, "round"],
    ["D04", 4, "square"],
    ["D07", 2, "square"],
    ["D13", 6, "rect"],
    ["PAT02", 4, "square"],
    ["B01", 4, "high-top"],
  ] as const) {
    await db.query(
      `insert into "table"
         (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h,
          joinable, accessible, status)
       values ($1, $2, $3, $4, $5, $6, $7, $8, 60, 60, 96, 72, false, false, 'available')`,
      [TABLE(label), tenant, TRAINING, FLOOR, SECTION, label, seats, shape],
    );
  }
  await db.query(
    `insert into station (id, tenant_id, venue_id, name, sort_order)
     values ('stn_e2e_tr_chaud', $1, $2, 'chaud', 1),
            ('stn_e2e_tr_grill', $1, $2, 'grill', 2),
            ('stn_e2e_tr_bar', $1, $2, 'bar', 3),
            ('stn_e2e_tr_garde', $1, $2, 'garde-manger', 4)`,
    [tenant, TRAINING],
  );
  await db.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ('menu_e2e_tr_diner', $1, $2, 'Dîner', 'fr-CA', 1, 'published', now())`,
    [tenant, TRAINING],
  );
  await db.query(
    `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
     values ('cat_e2e_tr_plats', $1, $2, 'menu_e2e_tr_diner', 'Plats principaux', 'Mains', 1),
            ('cat_e2e_tr_boissons', $1, $2, 'menu_e2e_tr_diner', 'Boissons', 'Drinks', 2),
            ('cat_e2e_tr_desserts', $1, $2, 'menu_e2e_tr_diner', 'Desserts', 'Desserts', 3)`,
    [tenant, TRAINING],
  );
  await db.query(
    `insert into menu_item
       (id, tenant_id, venue_id, category_id, name_fr, name_en, price_cents, cost_cents,
        station_id, sort_order, metadata)
     values
       ('mit_e2e_tr_boeuf', $1, $2, 'cat_e2e_tr_plats', 'Bœuf braisé', 'Braised beef', 3200, 900,
        'stn_e2e_tr_chaud', 1, '{"kind":"food"}'::jsonb),
       ('mit_e2e_tr_saumon', $1, $2, 'cat_e2e_tr_plats', 'Saumon grillé', 'Grilled salmon', 3400,
        1100, 'stn_e2e_tr_grill', 2, '{"kind":"food"}'::jsonb),
       ('mit_e2e_tr_cocktail', $1, $2, 'cat_e2e_tr_boissons', 'Orme Spritz', 'Orme Spritz', 1600,
        400, 'stn_e2e_tr_bar', 1, '{"kind":"food"}'::jsonb),
       ('mit_e2e_tr_dessert', $1, $2, 'cat_e2e_tr_desserts', 'Tarte au sucre', 'Sugar pie', 1200,
        300, 'stn_e2e_tr_garde', 1, '{"kind":"food"}'::jsonb)`,
    [tenant, TRAINING],
  );
  // Live data marker that training/reset must never touch.
  await db.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ('flr_e2e_tr_live', $1, $2, 'Salle', 1200, 800, 1, 'published', now())`,
    [tenant, fixtures.VENUE_A1],
  );
  await db.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ('sec_e2e_tr_live', $1, $2, 'flr_e2e_tr_live', 'A', 'Façade', 'amber', 1)`,
    [tenant, fixtures.VENUE_A1],
  );
  await db.query(
    `insert into "table"
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h, status)
     values ('tbl_e2e_tr_live', $1, $2, 'flr_e2e_tr_live', 'sec_e2e_tr_live', 'D01', 2, 'round',
             60, 60, 80, 80, 'available')`,
    [tenant, fixtures.VENUE_A1],
  );
  await db.query(
    `insert into reservation
       (id, tenant_id, venue_id, party_size, start_at, duration_min, status, source, public_code)
     values ('res_e2e_tr_live', $1, $2, 2, now() + interval '2 hours', 80, 'confirmed',
             'phone', 'VIF-LIVE-TR-1')`,
    [tenant, fixtures.VENUE_A1],
  );
}

async function signInWebAtVenue(
  page: Page,
  email: string,
  password: string,
  venueName: string,
): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible({
    timeout: 120_000,
  });
  await page.getByLabel("Courriel").fill(email);
  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: /Choisir l/ })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("combobox", { name: "Établissement", exact: true }).click();
  await page.getByRole("option", { name: venueName, exact: true }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
}

async function signInTablet(page: Page, email: string, password: string, path = ""): Promise<void> {
  await page.goto(`${TABLET_URL}${path}`);
  await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible({
    timeout: 120_000,
  });
  await page.getByLabel("Courriel").fill(email);
  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
}

async function switchTabletVenue(page: Page): Promise<void> {
  await expect(page.getByTestId("venue-switcher")).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("venue-switcher").click();
  await expect(page.getByTestId("venue-picker")).toBeVisible();
  await page.getByTestId(`venue-option-${TRAINING}`).click();
  await expect(page.getByTestId("training-banner")).toBeVisible({ timeout: 30_000 });
}

async function signInKds(page: Page, email: string, password: string): Promise<void> {
  await page.goto(`${KDS_URL}/`);
  await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible({
    timeout: 120_000,
  });
  await page.getByLabel("Courriel").fill(email);
  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("button", { name: "Couper le son" })).toBeVisible({
    timeout: 30_000,
  });
}

test.describe("training mode and demo data (STEP-028)", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(300_000);

  test.beforeAll(async () => {
    const db = (await loadDist("packages/db/dist/index.js")) as unknown as DbModule;
    const fixturesModule = (await loadDist(
      "tests/integration/auth-fixtures.mjs",
    )) as unknown as FixturesModule;
    db.loadRootEnv();
    pool = db.createPool(db.resolveDatabaseConfig());
    fixtures = fixturesModule;
    await db.runMigrations(db.createDb(pool));
  });

  test.beforeEach(async () => {
    await fixtures.installFixtures(getPool());
    await setupTrainingFixture();
  });

  test.afterAll(async () => {
    if (pool) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("web training banner, role tour with resume/skip, 22-minute onboarding, and settings reset restore only the training venue", async ({
    page,
  }: {
    page: Page;
  }) => {
    await signInWebAtVenue(
      page,
      fixtures.EMAILS.ownerA,
      fixtures.PASSWORDS.ownerA,
      "Test Venue A1 - Formation",
    );
    const banner = page.getByTestId("training-banner");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("Mode formation - aucune donnée réelle");
    const bannerBox = await banner.boundingBox();
    expect(bannerBox?.height ?? 0).toBeGreaterThanOrEqual(40);

    await page.goto("/training");
    await expect(page.getByTestId("training-page")).toBeVisible();
    await expect(page.getByTestId("training-workspace")).toHaveAttribute("data-hydrated", "true", {
      timeout: 20_000,
    });
    await expect(page.getByTestId("training-estimate")).toContainText("22 min");
    await expect(page.getByTestId("training-estimate")).toContainText("moins de 30 min");
    for (const stepId of ["host", "seat", "order", "kds", "pay"]) {
      await expect(page.getByTestId(`training-step-${stepId}`)).toBeVisible();
    }
    await expect(page.getByTestId("training-tour-current")).toHaveAttribute("data-step-id", "host");
    await expect(page.getByTestId("training-progress-label")).toContainText("0 sur 5");

    // Complete host -> seat, reload to prove resumable progress.
    await page.getByTestId("training-next").click();
    await expect(page.getByTestId("training-tour-current")).toHaveAttribute("data-step-id", "seat");
    await expect(page.getByTestId("training-progress-label")).toContainText("1 sur 5");
    await page.reload();
    await expect(page.getByTestId("training-workspace")).toHaveAttribute("data-hydrated", "true", {
      timeout: 20_000,
    });
    await expect(page.getByTestId("training-tour-current")).toHaveAttribute("data-step-id", "seat");
    await expect(page.getByTestId("training-progress-label")).toContainText("1 sur 5");

    // Skip is non-blocking and resumable.
    await page.getByTestId("training-skip").click();
    await expect(page.getByTestId("training-skipped")).toBeVisible();
    await page.getByTestId("training-resume").click();
    await expect(page.getByTestId("training-tour-current")).toHaveAttribute("data-step-id", "seat");

    // Finish the remaining steps through order, KDS, and pay.
    for (const expected of ["order", "kds", "pay"]) {
      await page.getByTestId("training-next").click();
      await expect(page.getByTestId("training-tour-current")).toHaveAttribute(
        "data-step-id",
        expected,
      );
    }
    await page.getByTestId("training-next").click();
    await expect(page.getByTestId("training-completed")).toBeVisible();
    await expect(page.getByTestId("training-progress-label")).toContainText("5 sur 5");

    // Reset demo via settings (confirmation dialog), restoring the mid-service demo.
    await page.goto("/settings");
    await expect(page.getByTestId("training-banner")).toBeVisible();
    await expect(page.getByTestId("training-settings-panel")).toBeVisible();
    await expect(page.getByTestId("training-reset")).toBeVisible();
    await page.getByTestId("training-reset").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByTestId("training-reset-cancel").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByTestId("training-reset").click();
    await page.getByTestId("training-reset-confirm").click();
    await expect(page.getByTestId("training-reset-notice")).toContainText(
      "Démo réinitialisée : 4 réservations, 3 en attente, 5 tables ouvertes.",
      { timeout: 30_000 },
    );

    const trainingCounts = await rows<{
      reservations: number;
      waitlist: number;
      sessions: number;
      check_count: number;
      kds_tickets: number;
    }>(
      `select
         (select count(*)::int from reservation where venue_id = $1) as reservations,
         (select count(*)::int from waitlist_entry where venue_id = $1) as waitlist,
         (select count(*)::int from table_session where venue_id = $1 and status = 'open') as sessions,
         (select count(*)::int from "check" where venue_id = $1 and status = 'open') as check_count,
         (select count(*)::int from kds_ticket where venue_id = $1 and status = 'fired') as kds_tickets`,
      [TRAINING],
    );
    expect(trainingCounts[0]).toMatchObject({
      reservations: 4,
      waitlist: 3,
      sessions: 5,
      check_count: 5,
    });
    expect(trainingCounts[0]?.kds_tickets ?? 0).toBeGreaterThanOrEqual(5);
    const liveReservation = await rows(
      "select id from reservation where venue_id = $1 and id = 'res_e2e_tr_live'",
      [fixtures.VENUE_A1],
    );
    expect(liveReservation).toHaveLength(1);

    // The training workspace now reflects the restored demo state.
    await page.goto("/training");
    await expect(page.getByTestId("training-workspace")).toHaveAttribute("data-hydrated", "true", {
      timeout: 20_000,
    });
    await expect(page.getByTestId("training-demo")).toContainText("4 réservations");
    await expect(page.getByTestId("training-demo")).toContainText("5 tables ouvertes");
    await expect(page.getByTestId("training-demo")).toContainText("5 additions ouvertes");

    // 390 px reflow has no horizontal overflow and keeps the banner visible.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.getByTestId("training-banner")).toBeVisible();
    await expect(page.getByTestId("training-workspace")).toHaveAttribute("data-hydrated", "true", {
      timeout: 20_000,
    });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);
  });

  test("tablet host/server and KDS show the persistent training banner, venue selector, KDS demo tickets, and role-specific resumable tours", async ({
    browser,
  }: {
    browser: Browser;
  }) => {
    const ownerToken = await apiLogin(fixtures.EMAILS.ownerA, fixtures.PASSWORDS.ownerA);
    const reset = await apiCall("POST", `/v1/venues/${TRAINING}/training/reset`, {
      token: ownerToken,
      payload: {},
    });
    expect(reset.status, JSON.stringify(reset.body)).toBe(200);

    // Host iPad: switch venue, host -> seat tour, reload persistence, skip/resume.
    const hostContext: BrowserContext = await browser.newContext({
      viewport: { width: 1194, height: 834 },
    });
    const hostPage = await hostContext.newPage();
    try {
      await signInTablet(hostPage, fixtures.EMAILS.hostA, fixtures.PASSWORDS.hostA);
      await switchTabletVenue(hostPage);
      await expect(hostPage.getByTestId("training-banner")).toContainText(
        "Mode formation - aucune donnée réelle",
      );
      await expect(hostPage.getByTestId("training-tour-step")).toContainText(
        "Accueillir et lire le plan",
      );
      await hostPage.getByTestId("training-next").click();
      await expect(hostPage.getByTestId("training-tour-step")).toContainText("Installer un party");
      await hostPage.reload();
      await expect(hostPage.getByTestId("training-banner")).toBeVisible({
        timeout: 30_000,
      });
      await expect(hostPage.getByTestId("training-tour-step")).toContainText("Installer un party");
      await hostPage.getByTestId("training-skip").click();
      await expect(hostPage.getByTestId("training-skipped")).toBeVisible();
      await hostPage.getByTestId("training-resume").click();
      await expect(hostPage.getByTestId("training-tour-step")).toContainText("Installer un party");
      // The reset demo table D04 is open on the host board.
      await expect(hostPage.getByRole("button", { name: /^Table D04, / })).toBeVisible({
        timeout: 30_000,
      });
    } finally {
      await hostContext.close();
    }

    // Server iPad: order -> pay tour on the training venue.
    const serverContext: BrowserContext = await browser.newContext({
      viewport: { width: 1194, height: 834 },
    });
    const serverPage = await serverContext.newPage();
    try {
      await signInTablet(
        serverPage,
        fixtures.EMAILS.serverA,
        fixtures.PASSWORDS.serverA,
        "/server",
      );
      await switchTabletVenue(serverPage);
      await expect(serverPage.getByTestId("training-tour-step")).toContainText(
        "Prendre une commande",
      );
      await serverPage.getByTestId("training-next").click();
      await expect(serverPage.getByTestId("training-tour-step")).toContainText(
        "Encaisser et clôturer",
      );
    } finally {
      await serverContext.close();
    }

    // KDS: kitchen tour step, demo tickets, skip/resume, completion persistence.
    const kdsContext: BrowserContext = await browser.newContext({
      viewport: { width: 1194, height: 834 },
    });
    const kdsPage = await kdsContext.newPage();
    try {
      await signInKds(kdsPage, fixtures.EMAILS.kitchenA, fixtures.PASSWORDS.kitchenA);
      await expect(kdsPage.getByTestId("venue-switcher")).toBeVisible({ timeout: 30_000 });
      await kdsPage.getByTestId("venue-switcher").click();
      await kdsPage.getByTestId(`venue-option-${TRAINING}`).click();
      await expect(kdsPage.getByTestId("training-banner")).toContainText(
        "Mode formation - aucune donnée réelle",
      );
      await expect(kdsPage.getByTestId("training-tour-step")).toContainText("Suivre le pass");
      await expect(kdsPage.locator("[data-kds-ticket]").first()).toBeVisible({
        timeout: 30_000,
      });
      await kdsPage.getByTestId("training-skip").click();
      await expect(kdsPage.getByTestId("training-skipped")).toBeVisible();
      await kdsPage.getByTestId("training-resume").click();
      await kdsPage.getByTestId("training-next").click();
      await expect(kdsPage.getByTestId("training-completed")).toBeVisible();
      await kdsPage.reload();
      await expect(kdsPage.getByTestId("training-banner")).toBeVisible({
        timeout: 30_000,
      });
      await expect(kdsPage.getByTestId("training-completed")).toBeVisible();
    } finally {
      await kdsContext.close();
    }
  });
});
