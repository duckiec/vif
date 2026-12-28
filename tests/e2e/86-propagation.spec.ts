import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";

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
const KDS_URL = "http://localhost:5174";
const FLOOR = "flr_e2e_86_salle";
const SECTION = "sec_e2e_86_a";
const TABLE = "tbl_e2e_86_d02";
const SESSION = "tses_e2e_86_1";
const GUEST = "gst_e2e_86_camille";
const STATION_CHAUD = "stn_e2e_86_chaud";
const STATION_BAR = "stn_e2e_86_bar";
const ITEM = {
  boeuf: "mit_e2e_86_boeuf",
  pates: "mit_e2e_86_pates",
  salade: "mit_e2e_86_salade",
  cocktail: "mit_e2e_86_cocktail",
};
const CONNECTION = "int_e2e_86_lightspeed";
const BARTENDER_EMAIL = "bartender-86-e2e@test.vif.example";
const BARTENDER_USER_ID = "usr_t_bartender_86_e2e";

let pool: TestPool | undefined;
let fixtures: FixturesModule;

async function loadDist(relativePath: string): Promise<Record<string, unknown>> {
  return (await import(pathToFileURL(join(process.cwd(), relativePath)).href)) as Record<
    string,
    unknown
  >;
}

async function rows<T = Record<string, unknown>>(
  sql: string,
  values: unknown[] = [],
): Promise<T[]> {
  if (!pool) {
    throw new Error("Test pool is not initialized");
  }
  return (await pool.query(sql, values)).rows as T[];
}

async function waitFor<T>(
  check: () => Promise<T | null | undefined | false>,
  timeoutMs = 15_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last: T | null | undefined | false = null;
  while (Date.now() < deadline) {
    last = await check();
    if (last) {
      return last;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Condition was not met before timeout");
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

async function apiSendOrder(
  items: Array<{ menuItemId: string; seat?: number; course?: string; qty?: number }>,
  key: string,
): Promise<{ orderId: string }> {
  const token = await apiLogin(fixtures.EMAILS.serverA, fixtures.PASSWORDS.serverA);
  const response = await fetch(
    `${API_URL}/v1/venues/${encodeURIComponent(fixtures.VENUE_A1)}/ordering/send`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "idempotency-key": key,
      },
      body: JSON.stringify({
        tableSessionId: SESSION,
        items: items.map((item) => ({
          seat: 1,
          course: "main",
          qty: 1,
          modifierOptionIds: [],
          ...item,
        })),
      }),
    },
  );
  const raw = await response.text();
  expect(response.status, raw).toBe(200);
  return JSON.parse(raw) as { orderId: string };
}

async function setupBoard86Fixture(): Promise<void> {
  if (!pool) {
    throw new Error("Test pool is not initialized");
  }
  const tenant = fixtures.TENANT_A;
  const venue = fixtures.VENUE_A1;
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
     values ('menu_e2e_86_diner', $1, $2, 'Dîner', 'fr-CA', 1, 'published', now())`,
    [tenant, venue],
  );
  await pool.query(
    `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
     values
       ('cat_e2e_86_plats', $1, $2, 'menu_e2e_86_diner', 'Plats principaux', 'Mains', 1),
       ('cat_e2e_86_boissons', $1, $2, 'menu_e2e_86_diner', 'Cocktails', 'Cocktails', 2)`,
    [tenant, venue],
  );
  const items: Array<[string, string, string, string, number, string, string, string]> = [
    [
      ITEM.boeuf,
      "cat_e2e_86_plats",
      "Bouf braisé",
      "Braised beef",
      3600,
      "prepared_food",
      '{"kind":"food","food":true}',
      STATION_CHAUD,
    ],
    [
      ITEM.pates,
      "cat_e2e_86_plats",
      "Pâtes fraîches",
      "Fresh pasta",
      2700,
      "prepared_food",
      '{"kind":"food","food":true}',
      STATION_CHAUD,
    ],
    [
      ITEM.salade,
      "cat_e2e_86_plats",
      "Salade de saison",
      "Seasonal salad",
      1500,
      "prepared_food",
      '{"kind":"food","food":true}',
      STATION_CHAUD,
    ],
    [
      ITEM.cocktail,
      "cat_e2e_86_boissons",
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
     values
       ('ing_e2e_86_boeuf', $1, $2, 'boeuf_braise', 'Bœuf braisé', 'Braised beef', 1),
       ('ing_e2e_86_fromage', $1, $2, 'fromage', 'Fromage', 'Cheese', 2)`,
    [tenant, venue],
  );
  await pool.query(
    `insert into menu_item_ingredient
       (id, tenant_id, venue_id, menu_item_id, ingredient_id)
     values
       ('mii_e2e_86_boeuf', $1, $2, $3, 'ing_e2e_86_boeuf'),
       ('mii_e2e_86_pates', $1, $2, $4, 'ing_e2e_86_boeuf'),
       ('mii_e2e_86_salade', $1, $2, $5, 'ing_e2e_86_fromage')`,
    [tenant, venue, ITEM.boeuf, ITEM.pates, ITEM.salade],
  );
  await pool.query(
    `insert into integration_connection
       (id, tenant_id, venue_id, provider, status, credentials_ref)
     values ($1, $2, $3, 'lightspeed', 'connected', 'vault://local-sandbox/lightspeed')`,
    [CONNECTION, tenant, venue],
  );
  await pool.query(
    `insert into guest (id, tenant_id, name, phone, email)
     values ($1, $2, 'Camille Tremblay', '+15145550887', 'camille.86-e2e@example.test')`,
    [GUEST, tenant],
  );
  await pool.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, guest_id, covers, server_id, status, opened_at)
     values ($1, $2, $3, $4, $5, 4, $6, 'open', now() - interval '5 minutes')`,
    [SESSION, tenant, venue, TABLE, GUEST, fixtures.USER_IDS.serverA],
  );
}

async function signInWeb(page: Page, email: string, password: string): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible({
    timeout: 120_000,
  });
  await page.getByLabel("Courriel").fill(email);
  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (!page.url().includes("/login")) {
      break;
    }
    const continueButton = page.getByRole("button", { name: "Continuer" });
    if (await continueButton.isVisible().catch(() => false)) {
      await continueButton.click();
    }
    await page.waitForTimeout(150);
  }
  await expect(page).not.toHaveURL(/\/login/);
}

async function openBoard(page: Page, email: string, password: string): Promise<void> {
  await signInWeb(page, email, password);
  await page.goto("/86");
  await expect(page.getByTestId("board86")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId(`board-card-${ITEM.boeuf}`)).toBeVisible({
    timeout: 30_000,
  });
}

async function openKds(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1194, height: 834 });
  await page.goto(`${KDS_URL}/`);
  await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible({
    timeout: 120_000,
  });
  await page.getByLabel("Courriel").fill(fixtures.EMAILS.kitchenA);
  await page.getByLabel("Mot de passe").fill(fixtures.PASSWORDS.kitchenA);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("button", { name: "Couper le son" })).toBeVisible({
    timeout: 30_000,
  });
  return page;
}

test.describe("86 board and propagation (STEP-018)", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(240_000);

  test.beforeAll(async () => {
    const db = (await loadDist("packages/db/dist/index.js")) as unknown as DbModule;
    const fixturesModule = (await loadDist(
      "tests/integration/auth-fixtures.mjs",
    )) as unknown as FixturesModule;
    fixtures = fixturesModule;
    db.loadRootEnv();
    pool = db.createPool(db.resolveDatabaseConfig());
    await db.runMigrations(db.createDb(pool));
  });

  test.beforeEach(async () => {
    if (!pool) {
      throw new Error("Test pool is not initialized");
    }
    await fixtures.installFixtures(pool);
    await setupBoard86Fixture();
    await pool.query(
      `insert into app_user (id, email, name, password_hash, mfa_enabled, locale)
       select $1, $2, 'Bartender 86 E2E', password_hash, false, 'fr-CA'
       from app_user where id = $3`,
      [BARTENDER_USER_ID, BARTENDER_EMAIL, fixtures.USER_IDS.serverA],
    );
    await pool.query(
      `insert into membership (id, user_id, tenant_id, venue_id, role)
       values ('mem_t_bartender_86_e2e', $1, $2, $3, 'bartender')`,
      [BARTENDER_USER_ID, fixtures.TENANT_A, fixtures.VENUE_A1],
    );
  });

  test.afterAll(async () => {
    if (pool) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("marks an item in two taps, propagates to KDS/QR/POS, keeps existing orders bumpable, and restores with audit (AT-86-01/02/03/04/05/08)", async ({
    browser,
  }) => {
    const existing = await apiSendOrder([{ menuItemId: ITEM.boeuf }], "e2e-86-existing-0001");
    const kdsContext = await browser.newContext();
    const webContext = await browser.newContext();
    try {
      const kdsPage = await openKds(kdsContext);
      const ticketCard = kdsPage.locator("[data-kds-ticket]");
      await expect(ticketCard).toHaveCount(1, { timeout: 15_000 });
      await expect(ticketCard.first()).toContainText("Bouf braisé");

      const page = await webContext.newPage();
      await openBoard(page, fixtures.EMAILS.kitchenA, fixtures.PASSWORDS.kitchenA);
      await expect(page.getByTestId("board-active-panel")).toContainText("Aucun article épuisé.");
      // Search and state filter work on the grid.
      await page.getByTestId("board-search").fill("pates");
      await expect(page.getByTestId(`board-card-${ITEM.pates}`)).toBeVisible();
      await expect(page.getByTestId(`board-card-${ITEM.boeuf}`)).toHaveCount(0);
      await page.getByTestId("board-search").fill("");
      await expect(page.getByTestId(`board-card-${ITEM.boeuf}`)).toBeVisible();

      // Tap 1 opens the sheet with default reason Rupture; tap 2 confirms.
      await page.getByTestId(`board-mark-${ITEM.boeuf}`).click();
      await expect(page.getByTestId("board-86-sheet")).toBeVisible();
      await expect(page.getByRole("radio", { name: "Rupture" })).toBeChecked();
      await expect(page.getByRole("radio", { name: "Article" })).toBeChecked();
      const markStarted = Date.now();
      await page.getByTestId("board-confirm-86").click();
      await expect(page.getByTestId(`board-card-${ITEM.boeuf}`)).toHaveAttribute(
        "data-state",
        "sold_out",
        { timeout: 10_000 },
      );
      expect(Date.now() - markStarted).toBeLessThan(120_000);
      await expect(page.getByTestId(`board-card-${ITEM.boeuf}`)).toContainText("Épuisé");
      await expect(page.getByTestId(`board-restore-${ITEM.boeuf}`)).toBeVisible();

      const activePanel = page.getByTestId("board-active-panel");
      const propagation = activePanel.locator('[data-testid^="board-propagation-"]');
      await expect(propagation).toHaveCount(1);
      await expect(propagation).toContainText("Bouf braisé");
      await expect(propagation).toContainText("Rupture");
      for (const channel of ["kitchen", "ordering", "qr", "pos", "delivery"]) {
        await expect(propagation.getByTestId(`board-channel-${channel}`)).toHaveAttribute(
          "data-status",
          "done",
        );
      }
      expect(await page.getByTestId("board-channel-qr").textContent()).toContain("Menu QR");
      expect(await page.getByTestId("board-channel-pos").textContent()).toContain("POS");
      expect(await page.getByTestId("board-channel-delivery").textContent()).toContain(
        "Livraison (V1)",
      );

      // Audit and item state persisted.
      const marked = await waitFor(async () => {
        const result = await rows<{
          batch_id: string;
          reason: string;
          ended_at: Date | null;
          actor_id: string | null;
        }>(
          `select batch_id, reason, ended_at, actor_id from item_86
           where venue_id = $1 and menu_item_id = $2`,
          [fixtures.VENUE_A1, ITEM.boeuf],
        );
        return result[0]?.batch_id ? result[0] : null;
      });
      expect(marked).toMatchObject({
        reason: "stock_out",
        ended_at: null,
        actor_id: fixtures.USER_IDS.kitchenA,
      });
      expect(
        await rows(
          "select id from audit_event where venue_id = $1 and action = 'item.86ed' and entity_id = $2",
          [fixtures.VENUE_A1, marked.batch_id],
        ),
      ).toHaveLength(1);
      expect(
        await rows(
          "select id from item_86_propagation where venue_id = $1 and batch_id = $2 and channel = 'pos' and status = 'done'",
          [fixtures.VENUE_A1, marked.batch_id],
        ),
      ).toHaveLength(1);

      // New orders are blocked with the item 86 error (AT-86-02).
      const blocked = await fetch(
        `${API_URL}/v1/venues/${encodeURIComponent(fixtures.VENUE_A1)}/ordering/send`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${await apiLogin(fixtures.EMAILS.serverA, fixtures.PASSWORDS.serverA)}`,
            "content-type": "application/json",
            "idempotency-key": "e2e-86-blocked-0001",
          },
          body: JSON.stringify({
            tableSessionId: SESSION,
            items: [{ menuItemId: ITEM.boeuf, seat: 1, course: "main", qty: 1 }],
          }),
        },
      );
      expect(blocked.status).toBe(409);
      expect(await blocked.text()).toContain("item_86");

      // KDS receives the 86 strip and keeps existing tickets bumpable (AT-86-04/05).
      const strip = kdsPage.getByTestId("kds-86-strip");
      await expect(strip).toBeVisible({ timeout: 10_000 });
      await expect(strip).toContainText("Épuisé");
      await expect(strip).toContainText("Bouf braisé");
      await expect(ticketCard).toHaveCount(1);
      await kdsPage
        .getByRole("button", { name: "Bumper le billet D02 Plat principal Chaud" })
        .click();
      await ticketCard.waitFor({ state: "detached", timeout: 5_000 });
      const bumped = await waitFor(async () => {
        const result = await rows<{ status: string }>(
          "select status from kds_ticket where order_id = $1",
          [existing.orderId],
        );
        return result[0]?.status === "bumped" ? result[0] : null;
      });
      expect(bumped.status).toBe("bumped");

      // QR menu shows Épuisé (AT-86-03) and filters responses immediately from the API.
      const qrPage = await webContext.newPage();
      await qrPage.goto("/qr/test-venue-a1");
      const qrItem = qrPage.getByTestId(`qr-item-${ITEM.boeuf}`);
      await expect(qrItem).toBeVisible({ timeout: 30_000 });
      await expect(qrItem).toContainText("Épuisé");
      await expect(qrPage.getByTestId(`qr-item-${ITEM.salade}`)).not.toContainText("Épuisé");
      await qrPage.close();

      // Filter Épuisés shows only the sold-out item.
      await page.getByRole("radio", { name: "Épuisés" }).click();
      await expect(page.getByTestId(`board-card-${ITEM.boeuf}`)).toBeVisible();
      await expect(page.getByTestId(`board-card-${ITEM.pates}`)).toHaveCount(0);
      await page.getByRole("radio", { name: "Tous" }).click();

      // Restore via confirm + optional note (AT-86-08).
      await page.getByTestId(`board-restore-${ITEM.boeuf}`).click();
      await expect(page.getByTestId("board-restore-dialog")).toBeVisible();
      await expect(page.getByRole("dialog")).toContainText("Bouf braisé");
      await page.getByTestId("board-restore-note").fill("Retour en stock");
      await page.getByTestId("board-restore-confirm").click();
      await expect(page.getByTestId(`board-card-${ITEM.boeuf}`)).toHaveAttribute(
        "data-state",
        "available",
        { timeout: 10_000 },
      );
      await expect(page.getByTestId("board-active-panel")).toContainText("Aucun article épuisé.");
      const restored = await waitFor(async () => {
        const result = await rows<{
          ended_at: Date | null;
          restore_note: string | null;
          restored_by: string | null;
        }>(
          `select ended_at, restore_note, restored_by from item_86
           where venue_id = $1 and menu_item_id = $2`,
          [fixtures.VENUE_A1, ITEM.boeuf],
        );
        return result[0]?.ended_at ? result[0] : null;
      });
      expect(restored).toMatchObject({
        restore_note: "Retour en stock",
        restored_by: fixtures.USER_IDS.kitchenA,
      });
      const restoreAudits = await rows<{ actor_id: string | null; after: Record<string, unknown> }>(
        "select actor_id, after from audit_event where venue_id = $1 and action = 'item.restored'",
        [fixtures.VENUE_A1],
      );
      expect(restoreAudits).toHaveLength(1);
      expect(restoreAudits[0]?.actor_id).toBe(fixtures.USER_IDS.kitchenA);
      expect(restoreAudits[0]?.after).toMatchObject({
        active: false,
        restoreNote: "Retour en stock",
      });

      // KDS 86 strip clears after restore.
      await expect(strip).toHaveCount(0, { timeout: 10_000 });
    } finally {
      await kdsContext.close();
      await webContext.close();
    }
  });

  test("lists ingredient dependents before confirm, disables all dependents, and shows POS failure with retry queue (AT-86-06/07)", async ({
    browser,
  }) => {
    const webContext = await browser.newContext();
    try {
      const page = await webContext.newPage();
      await openBoard(page, fixtures.EMAILS.kitchenA, fixtures.PASSWORDS.kitchenA);

      // Scope Ingrédient lists all dependent items before confirm (AT-86-06).
      await page.getByTestId(`board-mark-${ITEM.pates}`).click();
      await expect(page.getByTestId("board-86-sheet")).toBeVisible();
      await page.getByRole("radio", { name: "Ingrédient", exact: true }).click();
      await page.getByTestId("board-ingredient-select").selectOption("boeuf_braise");
      const affected = page.getByTestId("board-affected-items");
      await expect(affected).toBeVisible();
      await expect(affected).toContainText("Bouf braisé");
      await expect(affected).toContainText("Pâtes fraîches");
      await expect(affected.locator("li")).toHaveCount(2);
      await page.getByRole("radio", { name: "Ingrédient manquant", exact: true }).click();
      await page.getByTestId("board-confirm-86").click();

      await expect(page.getByTestId(`board-card-${ITEM.boeuf}`)).toHaveAttribute(
        "data-state",
        "sold_out",
      );
      await expect(page.getByTestId(`board-card-${ITEM.pates}`)).toHaveAttribute(
        "data-state",
        "sold_out",
      );
      await expect(page.getByTestId(`board-card-${ITEM.salade}`)).toHaveAttribute(
        "data-state",
        "available",
      );
      const propagation = page
        .getByTestId("board-active-panel")
        .locator('[data-testid^="board-propagation-"]');
      await expect(propagation).toContainText("Ingrédient : Bœuf braisé");
      await expect(propagation).toContainText("2 article(s)");

      // Restore dialog mentions all dependents and re-enables them.
      await page.getByTestId(`board-restore-${ITEM.boeuf}`).click();
      await expect(page.getByRole("dialog")).toContainText("2 article(s) dépendant(s)");
      await page.getByTestId("board-restore-confirm").click();
      await expect(page.getByTestId(`board-card-${ITEM.boeuf}`)).toHaveAttribute(
        "data-state",
        "available",
      );
      await expect(page.getByTestId(`board-card-${ITEM.pates}`)).toHaveAttribute(
        "data-state",
        "available",
      );

      // POS failure: Vif channels stay disabled, POS is red with a retry queue (AT-86-07).
      await pool?.query("update integration_connection set status = 'disconnected' where id = $1", [
        CONNECTION,
      ]);
      await page.getByTestId(`board-mark-${ITEM.salade}`).click();
      await page.getByRole("radio", { name: "Qualité", exact: true }).click();
      await page.getByTestId("board-confirm-86").click();
      await expect(page.getByTestId(`board-card-${ITEM.salade}`)).toHaveAttribute(
        "data-state",
        "sold_out",
      );
      const failedPropagation = page
        .getByTestId("board-active-panel")
        .locator('[data-testid^="board-propagation-"]');
      await expect(failedPropagation.getByTestId("board-channel-kitchen")).toHaveAttribute(
        "data-status",
        "done",
      );
      await expect(failedPropagation.getByTestId("board-channel-qr")).toHaveAttribute(
        "data-status",
        "done",
      );
      await expect(failedPropagation.getByTestId("board-channel-ordering")).toHaveAttribute(
        "data-status",
        "done",
      );
      await expect(failedPropagation.getByTestId("board-channel-pos")).toHaveAttribute(
        "data-status",
        "failed",
      );
      await expect(failedPropagation).toContainText("POS non synchronisé");
      const retryButton = failedPropagation.getByRole("button", {
        name: "Réessayer la propagation POS",
      });
      await expect(retryButton).toBeVisible();
      expect(
        await rows(
          "select id from item_86 where venue_id = $1 and menu_item_id = $2 and ended_at is null",
          [fixtures.VENUE_A1, ITEM.salade],
        ),
      ).toHaveLength(1);
      expect(
        await rows(
          "select id from audit_event where venue_id = $1 and action = 'item.86ed' and after->>'menuItemIds' like $2",
          [fixtures.VENUE_A1, `%${ITEM.salade}%`],
        ),
      ).toHaveLength(1);

      await pool?.query(
        "update integration_connection set status = 'connected', credentials_ref = 'vault://local-sandbox/lightspeed' where id = $1",
        [CONNECTION],
      );
      await retryButton.click();
      await expect(failedPropagation.getByTestId("board-channel-pos")).toHaveAttribute(
        "data-status",
        "done",
        { timeout: 10_000 },
      );
      await expect(
        failedPropagation.getByRole("button", { name: "Réessayer la propagation POS" }),
      ).toHaveCount(0);
      await expect(page.getByTestId("board-notice")).toContainText("Propagation POS rétablie.");
      const failedRow = await waitFor(async () => {
        const result = await rows<{ status: string; attempts: number }>(
          `select status, attempts from item_86_propagation
           where venue_id = $1 and channel = 'pos' and action = 'mark' and batch_id = (
             select batch_id from item_86 where venue_id = $1 and menu_item_id = $2
             order by started_at desc limit 1
           )`,
          [fixtures.VENUE_A1, ITEM.salade],
        );
        return result[0]?.status === "done" ? result[0] : null;
      });
      expect(failedRow).toMatchObject({ status: "done", attempts: 2 });
    } finally {
      await webContext.close();
    }
  });

  test("instructs servers to ask the kitchen and restricts bartenders to bar items (AT-86-10/11)", async ({
    browser,
  }) => {
    const serverContext = await browser.newContext();
    const bartenderContext = await browser.newContext();
    try {
      const serverPage = await serverContext.newPage();
      await openBoard(serverPage, fixtures.EMAILS.serverA, fixtures.PASSWORDS.serverA);
      await expect(serverPage.getByTestId("board-ask-kitchen")).toBeVisible();
      await expect(serverPage.getByTestId("board-ask-kitchen")).toContainText(
        "Demandez à la cuisine de marquer un article épuisé.",
      );
      await expect(serverPage.getByTestId(`board-mark-${ITEM.boeuf}`)).toBeDisabled();
      await expect(serverPage.getByTestId(`board-mark-${ITEM.cocktail}`)).toBeDisabled();

      const bartenderPage = await bartenderContext.newPage();
      await openBoard(bartenderPage, BARTENDER_EMAIL, fixtures.PASSWORDS.serverA);
      await expect(bartenderPage.getByTestId("board-ask-kitchen")).toHaveCount(0);
      await expect(bartenderPage.getByTestId(`board-mark-${ITEM.boeuf}`)).toBeDisabled();
      await expect(bartenderPage.getByTestId(`board-mark-${ITEM.pates}`)).toBeDisabled();
      const barButton = bartenderPage.getByTestId(`board-mark-${ITEM.cocktail}`);
      await expect(barButton).toBeEnabled();
      await barButton.click();
      await expect(bartenderPage.getByTestId("board-86-sheet")).toBeVisible();
      await bartenderPage.getByTestId("board-confirm-86").click();
      await expect(bartenderPage.getByTestId(`board-card-${ITEM.cocktail}`)).toHaveAttribute(
        "data-state",
        "sold_out",
      );
      expect(
        await rows(
          "select id from item_86 where venue_id = $1 and menu_item_id = $2 and actor_id = $3 and ended_at is null",
          [fixtures.VENUE_A1, ITEM.cocktail, BARTENDER_USER_ID],
        ),
      ).toHaveLength(1);
      // The API also refuses food 86 attempts from the bartender.
      const bartenderToken = await apiLogin(BARTENDER_EMAIL, fixtures.PASSWORDS.serverA);
      const denied = await fetch(
        `${API_URL}/v1/venues/${encodeURIComponent(fixtures.VENUE_A1)}/86`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${bartenderToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ scope: "item", menuItemId: ITEM.boeuf, reason: "stock_out" }),
        },
      );
      expect(denied.status).toBe(403);
      // And the server role is refused on any item.
      const serverToken = await apiLogin(fixtures.EMAILS.serverA, fixtures.PASSWORDS.serverA);
      const serverDenied = await fetch(
        `${API_URL}/v1/venues/${encodeURIComponent(fixtures.VENUE_A1)}/86`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${serverToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ scope: "item", menuItemId: ITEM.boeuf, reason: "stock_out" }),
        },
      );
      expect(serverDenied.status).toBe(403);
    } finally {
      await serverContext.close();
      await bartenderContext.close();
    }
  });

  test("queues offline 86 locally, propagates it through the local hub channel, and syncs on reconnect (AT-86-09)", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await openBoard(page, fixtures.EMAILS.kitchenA, fixtures.PASSWORDS.kitchenA);
      const secondPage = await context.newPage();
      await secondPage.goto("/86");
      await expect(secondPage.getByTestId("board86")).toBeVisible({ timeout: 30_000 });
      await expect(secondPage.getByTestId(`board-card-${ITEM.pates}`)).toBeVisible();

      await context.setOffline(true);
      await expect(page.getByTestId("board-offline-banner")).toBeVisible({ timeout: 10_000 });

      // Mark while offline: local card disables immediately and the op is queued.
      await page.getByTestId(`board-mark-${ITEM.pates}`).click();
      await expect(page.getByTestId("board-86-sheet")).toBeVisible();
      await page.getByTestId("board-confirm-86").click();
      await expect(page.getByTestId(`board-card-${ITEM.pates}`)).toHaveAttribute(
        "data-state",
        "sold_out",
        { timeout: 10_000 },
      );
      await expect(page.getByTestId("board-pending-sync")).toContainText("1 en attente");
      await expect(page.getByTestId("board-active-panel")).toContainText("Pâtes fraîches");
      const stored = await page.evaluate(() =>
        window.localStorage.getItem("vif.board86.outbox.tst_ven_a1"),
      );
      expect(stored).toContain("off86_");

      // The second board receives the local hub channel update while WAN is down.
      await expect(secondPage.getByTestId(`board-card-${ITEM.pates}`)).toHaveAttribute(
        "data-state",
        "sold_out",
        { timeout: 10_000 },
      );
      expect(
        await rows(
          "select id from item_86 where venue_id = $1 and menu_item_id = $2 and ended_at is null",
          [fixtures.VENUE_A1, ITEM.pates],
        ),
      ).toHaveLength(0);

      // Reconnect: queued 86 syncs to the cloud once, with no duplicates.
      await context.setOffline(false);
      const synced = await waitFor(async () => {
        const result = await rows<{
          batch_id: string | null;
          source: string;
          actor_id: string | null;
        }>(
          `select batch_id, source, actor_id from item_86
           where venue_id = $1 and menu_item_id = $2 and ended_at is null`,
          [fixtures.VENUE_A1, ITEM.pates],
        );
        return result[0]?.batch_id ? result[0] : null;
      }, 25_000);
      expect(synced).toMatchObject({
        source: "offline",
        actor_id: fixtures.USER_IDS.kitchenA,
      });
      expect(synced.batch_id).toMatch(/^off86_/);
      await expect(page.getByTestId("board-pending-sync")).toHaveCount(0, { timeout: 15_000 });
      await expect(page.getByTestId("board-offline-banner")).toHaveCount(0, { timeout: 15_000 });
      await expect(page.getByTestId("board-active-panel")).toContainText("Pâtes fraîches");
      await expect(secondPage.getByTestId(`board-card-${ITEM.pates}`)).toHaveAttribute(
        "data-state",
        "sold_out",
        { timeout: 15_000 },
      );
      expect(
        await rows("select id from audit_event where venue_id = $1 and action = 'item.86ed'", [
          fixtures.VENUE_A1,
        ]),
      ).toHaveLength(1);
      const persisted = await page.evaluate(() =>
        window.localStorage.getItem("vif.board86.outbox.tst_ven_a1"),
      );
      expect(persisted === null || persisted === "[]").toBe(true);
    } finally {
      await context.close();
    }
  });
});
