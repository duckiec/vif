import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, type Page, test } from "@playwright/test";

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

interface MenuItemDto {
  id: string;
  nameFr: string;
  nameEn: string;
  priceCents: number;
  allergens: string[];
}

interface MenuTreeDto {
  id: string;
  name: string;
  status: string;
  version: number;
  categories: Array<{ id: string; items: MenuItemDto[] }>;
}

interface PublicMenuItemDto {
  id: string;
  nameFr: string;
  nameEn: string;
  priceCents: number;
  soldOut: boolean;
}

interface PublicMenuDto {
  venue: { id: string; name: string; slug: string | null };
  menus: Array<{
    name: string;
    categories: Array<{ id: string; name: string; items: PublicMenuItemDto[] }>;
  }>;
}

const API_URL = "http://127.0.0.1:3001";
const ST_EGRILL = "stn_e2e_grill";
const MENU_NAME = "Carte E2E";
const ORME_VENUE = "ven_maison_orme";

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

async function apiCall(
  method: string,
  path: string,
  options: { token?: string; payload?: unknown } = {},
): Promise<{ status: number; body: unknown }> {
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
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { status: response.status, body };
}

async function signInAsOwner(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/login");
  await page.getByLabel("Courriel").fill(fixtures.EMAILS.ownerA);
  await page.getByLabel("Mot de passe").fill(fixtures.PASSWORDS.ownerA);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: /Choisir l.établissement/ })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
}

async function createCategory(
  token: string,
  menuId: string,
  payload: Record<string, unknown>,
): Promise<{ id: string }> {
  const response = await apiCall("POST", `/v1/venues/${venueA1}/menus/${menuId}/categories`, {
    token,
    payload,
  });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return (response.body as { category: { id: string } }).category;
}

async function createItem(
  token: string,
  menuId: string,
  payload: Record<string, unknown>,
): Promise<MenuItemDto> {
  const response = await apiCall("POST", `/v1/venues/${venueA1}/menus/${menuId}/items`, {
    token,
    payload,
  });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return (response.body as { item: MenuItemDto }).item;
}

function findItem(tree: MenuTreeDto, itemId: string): MenuItemDto | undefined {
  return tree.categories.flatMap((category) => category.items).find((item) => item.id === itemId);
}

function findPublicItem(
  body: PublicMenuDto,
  menuName: string,
  nameFr: string,
): PublicMenuItemDto | undefined {
  const menu = body.menus.find((entry) => entry.name === menuName);
  return menu?.categories
    .flatMap((category) => category.items)
    .find((item) => item.nameFr === nameFr);
}

test.describe("menu builder and allergens (STEP-012)", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(300_000);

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
    await dbModule.runSeedBatches({ db, pool }, dbModule.defaultSeedBatches);
  });

  test.beforeEach(async () => {
    await fixtures.installFixtures(getPool());
    await getPool().query(
      `insert into station (id, tenant_id, venue_id, name, sort_order)
       values ($1, $2, $3, 'grill', 1)
       on conflict (id) do nothing`,
      [ST_EGRILL, tenantA, venueA1],
    );
  });

  test.afterAll(async () => {
    if (pool) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("autosaves drafts, links publish errors to fields, toggles/export/prints allergens, publishes immutable versions, and updates public QR prices", async ({
    page,
  }: {
    page: Page;
  }) => {
    const token = await apiLogin(fixtures.EMAILS.ownerA, fixtures.PASSWORDS.ownerA);
    const createMenuResponse = await apiCall("POST", `/v1/venues/${venueA1}/menus`, {
      token,
      payload: { name: MENU_NAME },
    });
    expect(createMenuResponse.status, JSON.stringify(createMenuResponse.body)).toBe(201);
    const menu = createMenuResponse.body as MenuTreeDto;
    const category = await createCategory(token, menu.id, {
      name: "Entrées",
      nameEn: "Starters",
      sortOrder: 1,
    });
    const invalidItem = await createItem(token, menu.id, {
      categoryId: category.id,
      nameFr: "Saumon E2E",
      nameEn: "",
      priceCents: 3400,
      costCents: 1100,
      taxClass: "prepared_food",
      stationId: ST_EGRILL,
      allergens: ["fish"],
      dietary: ["gluten_free"],
      dayparts: ["dinner"],
      channels: ["dine_in", "qr"],
      kind: "food",
    });
    const missingAllergenItem = await createItem(token, menu.id, {
      categoryId: category.id,
      nameFr: "Article sans allergènes",
      nameEn: "No allergen item",
      priceCents: 900,
      costCents: 200,
      taxClass: "prepared_food",
      stationId: ST_EGRILL,
      allergens: [],
      dayparts: ["dinner"],
      channels: ["dine_in", "qr"],
      kind: "food",
    });

    await signInAsOwner(page);
    await page.goto("/menu");
    await expect(page.getByRole("heading", { level: 1, name: "Carte et allergènes" })).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByTestId("menu-builder")).toBeVisible();
    await expect(page.getByTestId(`menu-item-row-${invalidItem.id}`)).toBeVisible();
    await expect(page.getByTestId("menu-status-badge")).toContainText("Brouillon");

    // AT-MENU-01: publish blocked with a field-linked error; "Aller au champ" focuses the field.
    await page.getByTestId("menu-publish-button").click();
    const blocked = page.getByTestId("publish-blocked-dialog");
    await expect(blocked).toBeVisible();
    await expect(blocked).toContainText("Le nom en anglais est requis.");
    await blocked.getByRole("button", { name: "Aller au champ" }).first().click();
    const nameEnInput = page.getByLabel("Nom (EN)");
    await expect(nameEnInput).toBeFocused({ timeout: 5_000 });

    // AT-MENU-12: edit autosaves after 10 s without pressing Save, then restores on reload.
    await nameEnInput.fill("E2E Salmon");
    await expect(page.getByTestId("menu-save-state")).toHaveText("Modifications non enregistrées");
    await expect(page.getByTestId("menu-save-state")).toHaveText("Enregistré", { timeout: 15_000 });
    await page.reload();
    await expect(page.getByTestId("menu-builder")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel("Nom (EN)")).toHaveValue("E2E Salmon");
    await expect(page.getByTestId("menu-status-badge")).toContainText("Brouillon");

    // AT-MENU-06/08: allergen matrix has 14 columns + varies/custom, warns on missing data.
    await page.getByTestId("menu-tab-allergens").click();
    await expect(page.getByTestId("allergen-matrix")).toBeVisible();
    await expect(page.getByTestId("allergen-missing-warning")).toContainText(/sans données d/);
    const headerCells = page.locator('[data-testid="allergen-matrix"] table thead th');
    await expect(headerCells).toHaveCount(17);
    await expect(headerCells.filter({ hasText: "Arachides" })).toHaveCount(1);
    await expect(headerCells.filter({ hasText: "Lupin" })).toHaveCount(1);
    const peanutCell = page.getByRole("button", { name: "Saumon E2E — Arachides" });
    await expect(peanutCell).toHaveAttribute("aria-pressed", "false");
    await peanutCell.click();
    await expect(peanutCell).toHaveAttribute("aria-pressed", "true");
    const exportLink = page.getByTestId("allergen-export-csv");
    await expect(exportLink).toHaveAttribute(
      "href",
      `/api/venues/${venueA1}/menus/allergen-sheet?format=csv&menuId=${menu.id}`,
    );
    await page.evaluate(() => {
      const target = window as unknown as { __vifPrint?: number; print: () => void };
      target.__vifPrint = 0;
      target.print = () => {
        target.__vifPrint = (target.__vifPrint ?? 0) + 1;
      };
    });
    await page.getByTestId("allergen-print").click();
    expect(
      await page.evaluate(() => (window as unknown as { __vifPrint?: number }).__vifPrint ?? 0),
    ).toBe(1);

    // AT-MENU-02/03: publish v1 after validation is clean; event/audit/outbox recorded.
    await page.getByTestId("menu-tab-editor").click();
    await page.getByTestId("menu-publish-button").click();
    const confirm = page.getByTestId("publish-confirm-dialog");
    await expect(confirm).toBeVisible();
    await expect(page.getByRole("dialog")).toContainText("La version 1 deviendra immuable");
    await expect(confirm).toContainText("Saumon E2E");
    await expect(confirm).toContainText("Article sans allergènes");
    await page.getByTestId("publish-confirm-button").click();
    await expect(page.getByTestId("menu-status-badge")).toContainText("Publié", {
      timeout: 15_000,
    });
    await expect(page.getByTestId("menu-notice")).toContainText("Menu publié.");
    await expect(page.getByTestId("menu-publish-button")).toHaveCount(0);
    await expect(page.getByTestId("menu-create-draft")).toBeVisible();
    await expect(page.getByText("Cette version est publiée et immuable")).toBeVisible();

    const publishedTree = await apiCall("GET", `/v1/venues/${venueA1}/menus/${menu.id}`, { token });
    expect(publishedTree.status).toBe(200);
    expect(publishedTree.body).toMatchObject({ status: "published", version: 1 });
    const publishedItem = findItem(publishedTree.body as MenuTreeDto, invalidItem.id);
    expect(publishedItem?.allergens).toEqual(expect.arrayContaining(["fish", "peanut"]));

    const publicV1 = await apiCall(
      "GET",
      "/v1/public/venues/test-venue-a1/menu?locale=fr-CA&channel=qr&daypart=dinner",
    );
    expect(publicV1.status).toBe(200);
    expect(findPublicItem(publicV1.body as PublicMenuDto, MENU_NAME, "Saumon E2E")).toMatchObject({
      priceCents: 3400,
      allergens: expect.arrayContaining(["peanut"]),
    });

    const immutable = await apiCall("PUT", `/v1/venues/${venueA1}/menus/${menu.id}`, {
      token,
      payload: { categories: [] },
    });
    expect(immutable.status).toBe(409);
    const audits = await getPool().query(
      "select action from audit_event where entity_id = $1 and action = 'menu.published'",
      [menu.id],
    );
    expect(audits.rows).toHaveLength(1);
    const outbox = await getPool().query(
      "select event_type from sync_outbox where venue_id = $1 and aggregate_id = $2 and event_type = 'menu.published'",
      [venueA1, menu.id],
    );
    expect(outbox.rows).toHaveLength(1);

    // AT-MENU-03: create draft v2, change price, publish; old version untouched and QR updates.
    await page.getByTestId("menu-create-draft").click();
    await expect(page.getByTestId("menu-status-badge")).toContainText("Brouillon", {
      timeout: 15_000,
    });
    await expect(page.getByTestId("menu-notice")).toContainText("Brouillon créé.");
    await expect(page.getByTestId("menu-version")).toHaveText("Version 2");
    const priceInput = page.getByLabel("Prix (CAD)");
    await expect(priceInput).toHaveValue("34.00");
    await priceInput.fill("36.00");
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByTestId("menu-save-state")).toHaveText("Enregistré");
    await page.getByTestId("menu-publish-button").click();
    await expect(page.getByRole("dialog")).toContainText("La version 2 deviendra immuable");
    await page.getByTestId("publish-confirm-button").click();
    await expect(page.getByTestId("menu-status-badge")).toContainText("Publié", {
      timeout: 15_000,
    });

    const publicV2 = await apiCall(
      "GET",
      "/v1/public/venues/test-venue-a1/menu?locale=fr-CA&channel=qr&daypart=dinner",
    );
    expect(publicV2.status).toBe(200);
    const v2Salmon = findPublicItem(publicV2.body as PublicMenuDto, MENU_NAME, "Saumon E2E");
    expect(v2Salmon).toMatchObject({ priceCents: 3600 });
    const oldItemRow = await getPool().query("select price_cents from menu_item where id = $1", [
      invalidItem.id,
    ]);
    expect(oldItemRow.rows[0]?.price_cents).toBe(3400);
    const missingRow = await getPool().query(
      "select id from menu_item where id = $1 and deleted_at is null",
      [missingAllergenItem.id],
    );
    expect(missingRow.rows).toHaveLength(1);
  });

  test("serves the Maison Orme QR menu at 390 px: FR/EN prices, allergen filter/sheet/disclaimer, 80 wines with 5 glass defaults and sulphites, and 86 Épuisé polling", async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    let item86Id: string | null = null;
    try {
      const publicResponse = await apiCall(
        "GET",
        `/v1/public/venues/maison-orme/menu?locale=fr-CA&channel=qr&daypart=dinner`,
      );
      expect(publicResponse.status).toBe(200);
      const publicBody = publicResponse.body as PublicMenuDto;
      const salmon = findPublicItem(publicBody, "Dîner", "Saumon grillé");
      expect(salmon).toBeDefined();
      if (!salmon) {
        return;
      }

      await page.goto("/qr/maison-orme", { timeout: 60_000 });
      await expect(page.getByRole("heading", { level: 1, name: "Maison Orme" })).toBeVisible({
        timeout: 30_000,
      });
      await expect(page).toHaveURL(/\/qr\/maison-orme$/);
      await expect(page.getByTestId("qr-lang-fr")).toHaveAttribute("aria-pressed", "true");
      const disclaimer = page.getByTestId("qr-disclaimer");
      await expect(disclaimer).toContainText(/allergènes sont fournies à titre indicatif/);
      const filter = page.getByTestId("qr-allergen-filter");
      await expect(filter).toBeVisible();
      const filterBox = await filter.boundingBox();
      expect(filterBox?.height ?? 0).toBeGreaterThanOrEqual(44);

      const salmonRow = page.locator('[data-testid^="qr-item-"]', { hasText: "Saumon grillé" });
      await expect(salmonRow).toBeVisible();
      await expect(salmonRow).toContainText("34,00 $");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);

      // AT-MENU-06: allergen filter hides matching foods and varies items; varies warning renders.
      await filter.selectOption("fish");
      await expect(salmonRow).toHaveCount(0);
      const soupRow = page.locator('[data-testid^="qr-item-"]', { hasText: "Soupe du jour" });
      await expect(soupRow).toHaveCount(0);
      await expect(page.locator('[data-testid^="qr-item-"]', { hasText: "Tartare" })).toBeVisible();
      await filter.selectOption("");
      await expect(soupRow).toBeVisible();
      await expect(soupRow).toContainText("Demander à votre serveur");
      await soupRow.click();
      const itemSheet = page.getByTestId("qr-item-sheet");
      await expect(itemSheet).toBeVisible();
      await expect(itemSheet).toContainText(/Varie selon le marché/i);
      await expect(itemSheet).toContainText(/allergènes sont fournies à titre indicatif/);
      await page.getByRole("button", { name: "Fermer" }).click();
      await expect(itemSheet).toHaveCount(0);

      // AT-MENU-08: printable allergen sheet with 14 columns, varies, disclaimer, and print action.
      await page.getByTestId("qr-open-allergen-sheet").click();
      const sheet = page.getByTestId("qr-allergen-sheet");
      await expect(sheet).toBeVisible();
      await expect(sheet.locator("table thead th")).toHaveCount(16);
      await expect(sheet).toContainText("Arachides");
      await expect(sheet).toContainText("Lupin");
      await expect(sheet).toContainText("Soupe du jour");
      await expect(sheet).toContainText(/fournies à titre indicatif/);
      await page.evaluate(() => {
        const target = window as unknown as { __vifPrint?: number; print: () => void };
        target.__vifPrint = 0;
        target.print = () => {
          target.__vifPrint = (target.__vifPrint ?? 0) + 1;
        };
      });
      await page.getByRole("button", { name: "Imprimer" }).click();
      expect(
        await page.evaluate(() => (window as unknown as { __vifPrint?: number }).__vifPrint ?? 0),
      ).toBe(1);
      await page.getByRole("button", { name: "Fermer" }).click();
      await expect(sheet).toHaveCount(0);

      // AT-MENU-09: Boissons > Vin has 80 labels, 5 default by-glass, and sulphites note.
      await page.getByTestId("qr-menu-tab-Boissons").click();
      const wineHeading = page.getByRole("heading", { name: "Vin" });
      await expect(wineHeading).toBeVisible();
      const wineSection = page.locator("section", { has: wineHeading });
      await expect(wineSection).toContainText("5 choix par défaut au verre");
      await expect(wineSection).toContainText("Les vins contiennent des sulfites.");
      const wineRows = wineSection.locator('[data-testid^="qr-item-"]');
      await expect(wineRows).toHaveCount(80);
      await expect(wineSection.getByText("Au verre par défaut")).toHaveCount(5);
      await wineRows.first().click();
      await expect(itemSheet).toBeVisible();
      await expect(itemSheet).toContainText("Sulfites");
      await expect(itemSheet).toContainText("Verre");
      await expect(itemSheet).toContainText("Bouteille");
      await page.getByRole("button", { name: "Fermer" }).click();
      await expect(itemSheet).toHaveCount(0);

      // AT-MENU-10: EN toggle formats prices as $34.00 and translates disclaimer.
      await page.getByTestId("qr-lang-en").click();
      await expect(page.getByTestId("qr-lang-en")).toHaveAttribute("aria-pressed", "true");
      await page.getByTestId("qr-menu-tab-Dîner").click();
      const salmonRowEn = page.locator('[data-testid^="qr-item-"]', { hasText: "Grilled salmon" });
      await expect(salmonRowEn).toBeVisible();
      await expect(salmonRowEn).toContainText("$34.00");
      await expect(disclaimer).toContainText("Allergen information is a guide only.");

      // AT-MENU-09: active 86 row turns the item into Épuisé via the 10 s QR refresh.
      const venueRow = await getPool().query("select tenant_id from venue where id = $1", [
        ORME_VENUE,
      ]);
      const ormeTenant = venueRow.rows[0]?.tenant_id;
      expect(ormeTenant).toBeDefined();
      const actorRow =
        (
          await getPool().query(
            "select id from app_user where email = 'elise@maison-orme.example' limit 1",
          )
        ).rows[0] ?? (await getPool().query("select id from app_user limit 1")).rows[0];
      expect(actorRow?.id).toBeDefined();
      item86Id = `i86_e2e_${Date.now()}`;
      await getPool().query(
        `insert into item_86 (id, tenant_id, venue_id, menu_item_id, reason, actor_id)
         values ($1, $2, $3, $4, 'E2E rupture', $5)`,
        [item86Id, ormeTenant, ORME_VENUE, salmon.id, actorRow?.id],
      );
      await page.getByTestId("qr-lang-fr").click();
      const soldOutRow = page.locator('[data-testid^="qr-item-"]', {
        hasText: "Saumon grillé",
      });
      await expect(soldOutRow).toContainText("Épuisé", { timeout: 20_000 });
      await expect(soldOutRow).toContainText("34,00 $");
      await soldOutRow.click();
      await expect(itemSheet).toContainText("Épuisé");
      await page.getByRole("button", { name: "Fermer" }).click();
    } finally {
      if (item86Id) {
        await getPool().query("delete from item_86 where id = $1", [item86Id]);
      }
      await context.close();
    }
  });
});
