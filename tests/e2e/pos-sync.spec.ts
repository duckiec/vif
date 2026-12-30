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
}

interface DomainModule {
  serviceDateForInstant(instant: Date, timeZone: string): string;
}

const API_URL = "http://127.0.0.1:3001";
const FLOOR = "flr_e2e_ls_salle";
const SECTION = "sec_e2e_ls_a";
const TABLE_1 = "tbl_e2e_ls_d01";
const TABLE_2 = "tbl_e2e_ls_d02";
const SESSION = "tses_e2e_ls_open";
const STATION = "stn_e2e_ls_chaud";
const MENU = "menu_e2e_ls_diner";
const CATEGORY = "cat_e2e_ls_plats";
const ITEM = {
  boeuf: "mit_e2e_ls_boeuf",
  salade: "mit_e2e_ls_salade",
  inconnu: "mit_e2e_ls_inconnu",
};
const GROUP = "mg_e2e_ls_cuisson";
const OPTION_SAIGNANT = "mo_e2e_ls_saignant";
const OPTION_BIEN = "mo_e2e_ls_bien";

let pool: TestPool | undefined;
let fixtures: FixturesModule;
let domain: DomainModule;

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
    await new Promise((resolve) => setTimeout(resolve, 150));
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

async function apiCall(
  method: string,
  path: string,
  options: { token?: string; payload?: unknown; idempotencyKey?: string } = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  if (options.idempotencyKey) {
    headers["idempotency-key"] = options.idempotencyKey;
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
    body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    body = {};
  }
  return { status: response.status, body };
}

async function connectViaApi(token: string, code = "sandbox-e2e-connect"): Promise<void> {
  const connected = await apiCall(
    "POST",
    `/v1/venues/${encodeURIComponent(fixtures.VENUE_A1)}/integrations/lightspeed/connect`,
    { token, payload: { authorizationCode: code } },
  );
  expect(connected.status, JSON.stringify(connected.body)).toBe(200);
}

async function publishMenuViaApi(token: string): Promise<void> {
  const published = await apiCall(
    "POST",
    `/v1/venues/${encodeURIComponent(fixtures.VENUE_A1)}/menus/${MENU}/publish`,
    { token },
  );
  expect(published.status, JSON.stringify(published.body)).toBe(200);
}

async function setupFixture(): Promise<void> {
  const db = getPool();
  const tenant = fixtures.TENANT_A;
  const venue = fixtures.VENUE_A1;
  await db.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ($1, $2, $3, 'Salle', 1200, 800, 1, 'published', now())`,
    [FLOOR, tenant, venue],
  );
  await db.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ($1, $2, $3, $4, 'A', 'Façade', 'amber', 1)`,
    [SECTION, tenant, venue, FLOOR],
  );
  await db.query(
    `insert into "table"
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h, status)
     values
       ($1, $3, $4, $5, $6, 'D01', 4, 'square', 60, 60, 96, 72, 'seated'),
       ($2, $3, $4, $5, $6, 'D02', 2, 'round', 220, 60, 64, 64, 'available')`,
    [TABLE_1, TABLE_2, tenant, venue, FLOOR, SECTION],
  );
  await db.query(
    `insert into station (id, tenant_id, venue_id, name, sort_order)
     values ($1, $2, $3, 'chaud', 1)`,
    [STATION, tenant, venue],
  );
  await db.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status)
     values ($1, $2, $3, 'Dîner', 'fr-CA', 1, 'draft')`,
    [MENU, tenant, venue],
  );
  await db.query(
    `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
     values ($1, $2, $3, $4, 'Plats principaux', 'Mains', 1)`,
    [CATEGORY, tenant, venue, MENU],
  );
  const items: Array<[string, string, string, number, number]> = [
    [ITEM.boeuf, "Bouf braisé", "Braised beef", 3600, 1],
    [ITEM.salade, "Salade de saison", "Seasonal salad", 1500, 2],
    [ITEM.inconnu, "Plat secret", "Secret dish", 2200, 3],
  ];
  for (const [id, nameFr, nameEn, priceCents, sortOrder] of items) {
    await db.query(
      `insert into menu_item
         (id, tenant_id, venue_id, category_id, name_fr, name_en, description_fr,
          description_en, price_cents, cost_cents, tax_class, allergens, dietary, available,
          station_id, metadata, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 500, 'prepared_food', '[]'::jsonb,
               '[]'::jsonb, true, $10, '{"kind":"food","food":true}'::jsonb, $11)`,
      [
        id,
        tenant,
        venue,
        CATEGORY,
        nameFr,
        nameEn,
        `${nameFr}.`,
        `${nameEn}.`,
        priceCents,
        STATION,
        sortOrder,
      ],
    );
  }
  await db.query(
    `insert into modifier_group
       (id, tenant_id, venue_id, menu_item_id, name_fr, name_en, "min", "max", required, sort_order)
     values ($1, $2, $3, $4, 'Cuisson', 'Temperature', 1, 1, true, 1)`,
    [GROUP, tenant, venue, ITEM.boeuf],
  );
  await db.query(
    `insert into modifier_option
       (id, tenant_id, venue_id, group_id, name_fr, name_en, price_delta_cents, allergens, sort_order)
     values
       ($1, $3, $4, $5, 'Saignant', 'Rare', 0, '[]'::jsonb, 1),
       ($2, $3, $4, $5, 'Bien cuit', 'Well done', 0, '[]'::jsonb, 2)`,
    [OPTION_SAIGNANT, OPTION_BIEN, tenant, venue, GROUP],
  );
  await db.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, covers, server_id, status, opened_at)
     values ($1, $2, $3, $4, 2, $5, 'open', now() - interval '5 minutes')`,
    [SESSION, tenant, venue, TABLE_1, fixtures.USER_IDS.serverA],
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
  await expect(page.getByRole("heading", { name: /Choisir l/ })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
}

async function sendOrder(
  token: string,
  items: Array<{ menuItemId: string; modifierOptionIds?: string[] }>,
  key: string,
): Promise<Record<string, unknown>> {
  const response = await apiCall(
    "POST",
    `/v1/venues/${encodeURIComponent(fixtures.VENUE_A1)}/ordering/send`,
    {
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
    },
  );
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body;
}

test.describe("Lightspeed POS sync UI (STEP-022)", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(240_000);

  test.beforeAll(async () => {
    const db = (await loadDist("packages/db/dist/index.js")) as unknown as DbModule;
    domain = (await loadDist("packages/domain/dist/index.js")) as unknown as DomainModule;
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
    await setupFixture();
  });

  test.afterAll(async () => {
    if (pool) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("AT-INT-01/02 connects, disconnects, syncs a published menu with unmatched items, and maps tables", async ({
    browser,
  }) => {
    const managerToken = await apiLogin(fixtures.EMAILS.managerA, fixtures.PASSWORDS.managerA);
    const context: BrowserContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    try {
      await signInWeb(page, fixtures.EMAILS.managerA, fixtures.PASSWORDS.managerA);
      await page.goto("/settings");
      await expect(page.getByTestId("lightspeed-panel")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("lightspeed-status")).toHaveAttribute(
        "data-state",
        "disconnected",
        { timeout: 20_000 },
      );
      await page.getByTestId("lightspeed-connect").click();
      await expect(page.getByTestId("lightspeed-status")).toHaveAttribute(
        "data-state",
        "connected",
        { timeout: 20_000 },
      );
      await expect(page.getByTestId("lightspeed-notice")).toContainText("Lightspeed est connecté");

      const tokenRows = await rows<{ token_ciphertext: string; credentials_ref: string }>(
        `select t.token_ciphertext, c.credentials_ref
         from integration_oauth_token t
         join integration_connection c on c.id = t.connection_id
         where c.venue_id = $1 and c.provider = 'lightspeed'`,
        [fixtures.VENUE_A1],
      );
      expect(tokenRows).toHaveLength(1);
      expect(tokenRows[0]?.token_ciphertext).toMatch(/^v1\./);
      expect(tokenRows[0]?.token_ciphertext).not.toContain("ls_sbx_at_");
      expect(tokenRows[0]?.credentials_ref).toMatch(/^vault:\/\/encrypted\/tok_/);

      await publishMenuViaApi(managerToken);
      await page.getByTestId("lightspeed-sync").click();
      await expect(page.getByTestId("lightspeed-menu-summary")).toContainText("2 sur 3", {
        timeout: 20_000,
      });
      await expect(page.getByTestId("lightspeed-unmatched")).toContainText("Plat secret");
      await expect(page.getByTestId("lightspeed-unmatched")).toContainText(
        "Aucune correspondance dans Lightspeed",
      );
      await expect(page.getByTestId("lightspeed-tables")).toContainText("2 sur 2 tables");
      await expect(page.getByTestId("lightspeed-reconciliation-status")).toContainText(
        "Concordance",
      );
      const resyncAudit = await rows(
        `select id from audit_event
         where venue_id = $1 and action = 'integration.lightspeed.resynced'`,
        [fixtures.VENUE_A1],
      );
      expect(resyncAudit.length).toBeGreaterThanOrEqual(1);

      await page.getByTestId("lightspeed-disconnect").click();
      await expect(page.getByTestId("lightspeed-status")).toHaveAttribute(
        "data-state",
        "disconnected",
        { timeout: 20_000 },
      );
      await expect(page.getByTestId("lightspeed-connect")).toBeVisible();
      const tokenRowsAfterDisconnect = await rows(
        `select id from integration_oauth_token where venue_id = $1`,
        [fixtures.VENUE_A1],
      );
      expect(tokenRowsAfterDisconnect).toEqual([]);

      await page.getByTestId("lightspeed-connect").click();
      await expect(page.getByTestId("lightspeed-status")).toHaveAttribute(
        "data-state",
        "connected",
        { timeout: 20_000 },
      );
    } finally {
      await context.close();
    }
  });

  test("AT-INT-03/05/06/AT-SYNC-09 surfaces an outage error, retries without data loss, and shows reconciliation discrepancies", async ({
    browser,
  }) => {
    const managerToken = await apiLogin(fixtures.EMAILS.managerA, fixtures.PASSWORDS.managerA);
    const serverToken = await apiLogin(fixtures.EMAILS.serverA, fixtures.PASSWORDS.serverA);
    await connectViaApi(managerToken, "sandbox-e2e-orders");
    await publishMenuViaApi(managerToken);
    const [connection] = await rows<{ id: string; credentials_ref: string }>(
      `select id, credentials_ref from integration_connection
       where venue_id = $1 and provider = 'lightspeed'`,
      [fixtures.VENUE_A1],
    );
    expect(connection?.credentials_ref).toBeTruthy();
    const goodRef = connection?.credentials_ref ?? "";

    await getPool().query(
      `update integration_connection set credentials_ref = 'vault://local-sandbox/fail' where id = $1`,
      [connection?.id],
    );
    const sent = await sendOrder(serverToken, [{ menuItemId: ITEM.salade }], "e2e-ls-outage-1");
    const sentOrderId = String(sent.orderId);
    const sentCheckId = String(sent.checkId);
    const sentTotal = Number((sent.totals as { totalCents: number }).totalCents);
    expect(sentOrderId).toBeTruthy();
    expect(sentCheckId).toBeTruthy();

    const context: BrowserContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    try {
      await signInWeb(page, fixtures.EMAILS.managerA, fixtures.PASSWORDS.managerA);
      await page.goto("/settings");
      await expect(page.getByTestId("lightspeed-status")).toHaveAttribute("data-state", "warning", {
        timeout: 20_000,
      });
      const errorRow = page.locator('[data-testid^="lightspeed-error-"]').first();
      await expect(errorRow).toBeVisible({ timeout: 20_000 });
      await expect(errorRow).toContainText("Lightspeed est indisponible");
      await expect(errorRow).toContainText("lightspeed_unavailable");
      await expect(page.getByTestId("lightspeed-retry")).toBeVisible();

      const orderStillThere = await rows<{ status: string }>(
        `select status from "check" where id = $1 and venue_id = $2`,
        [sentCheckId, fixtures.VENUE_A1],
      );
      expect(orderStillThere).toEqual([{ status: "open" }]);
      const mappingsBeforeRetry = await rows(
        `select id from integration_entity_map
         where venue_id = $1 and entity_type = 'check' and local_id = $2`,
        [fixtures.VENUE_A1, sentCheckId],
      );
      expect(mappingsBeforeRetry).toEqual([]);

      await getPool().query(
        `update integration_connection set credentials_ref = $2 where id = $1`,
        [connection?.id, goodRef],
      );
      await page.getByTestId("lightspeed-retry").click();
      await expect(page.getByTestId("lightspeed-status")).toHaveAttribute(
        "data-state",
        "connected",
        { timeout: 20_000 },
      );
      await expect(page.getByTestId("lightspeed-errors")).toContainText(
        "Aucune erreur de synchronisation",
      );
      await waitFor(async () => {
        const mapped = await rows(
          `select external_id from integration_entity_map
           where venue_id = $1 and entity_type = 'check' and local_id = $2`,
          [fixtures.VENUE_A1, sentCheckId],
        );
        return mapped.length === 1 ? mapped[0] : false;
      });
      const injected = await rows(
        `select id from external_order
         where venue_id = $1 and provider = 'lightspeed' and status = 'injected'`,
        [fixtures.VENUE_A1],
      );
      expect(injected.length).toBeGreaterThanOrEqual(1);

      // Close the check with a tip and reconcile sales through the UI sync button.
      await getPool().query(
        `insert into payment
           (id, tenant_id, venue_id, check_id, provider, provider_ref, amount_cents, tip_cents, status)
         values ('pay_e2e_ls_1', $1, $2, $3, 'moneris', 'e2e-ref-1', $4, 300, 'approved')`,
        [fixtures.TENANT_A, fixtures.VENUE_A1, sentCheckId, sentTotal],
      );
      const closed = await apiCall(
        "POST",
        `/v1/venues/${encodeURIComponent(fixtures.VENUE_A1)}/checks/${sentCheckId}/close`,
        { token: serverToken },
      );
      expect(closed.status, JSON.stringify(closed.body)).toBe(200);

      await page.getByTestId("lightspeed-sync").click();
      await expect(page.getByTestId("lightspeed-reconciliation")).toHaveAttribute(
        "data-status",
        "matched",
        { timeout: 20_000 },
      );
      await expect(page.getByTestId("lightspeed-reconciliation-status")).toContainText(
        "Concordance dans la tolérance de 1 %",
      );

      // Local-only adjustment creates a visible discrepancy on the next manual sync.
      await getPool().query(
        `update "check"
         set subtotal_cents = subtotal_cents + 5000, total_cents = total_cents + 5000, updated_at = now()
         where id = $1`,
        [sentCheckId],
      );
      await page.getByTestId("lightspeed-sync").click();
      await expect(page.getByTestId("lightspeed-reconciliation")).toHaveAttribute(
        "data-status",
        "discrepancy",
        { timeout: 20_000 },
      );
      await expect(page.getByTestId("lightspeed-reconciliation-status")).toContainText(
        "Écart détecté",
      );
      await expect(page.getByTestId("lightspeed-discrepancies")).toBeVisible();
      await expect(page.getByTestId("lightspeed-discrepancies")).toContainText("Ventes nettes");
      await expect(page.getByTestId("lightspeed-discrepancies")).toContainText("Total");

      const businessDate = domain.serviceDateForInstant(new Date(), "America/Toronto");
      const reconciliations = await rows<{ status: string; business_date: string }>(
        `select status, business_date from integration_sales_reconciliation
         where venue_id = $1 and provider = 'lightspeed'`,
        [fixtures.VENUE_A1],
      );
      expect(reconciliations).toEqual([{ status: "discrepancy", business_date: businessDate }]);
    } finally {
      await context.close();
    }
  });
});
