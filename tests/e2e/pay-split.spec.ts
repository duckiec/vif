import { createHmac } from "node:crypto";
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

const TABLET_URL = "http://localhost:8081";
const API_URL = "http://127.0.0.1:3001";
const FLOOR = "flr_e2e_pay_salle";
const SECTION = "sec_e2e_pay_a";
const TABLE = "tbl_e2e_pay_d02";
const SESSION = "tses_e2e_pay_open";
const ORDER = "ord_e2e_pay_1";
const CHECK = "chk_e2e_pay_1";
const STATION = "stn_e2e_pay_chaud";
const ITEM_SALAD = "mit_e2e_pay_salade";
const ITEM_SALMON = "mit_e2e_pay_saumon";
const ITEM_ORDER_SALAD = "oit_e2e_pay_salade";
const ITEM_ORDER_SALMON = "oit_e2e_pay_saumon";
const SUBTOTAL = 8400;
const TAX = 1258;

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

async function waitFor<T>(
  check: () => Promise<T | null | undefined | false>,
  timeoutMs = 10_000,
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
    body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    body = {};
  }
  return { status: response.status, body };
}

async function connectAndPairTerminal(input: {
  terminalId: string;
  label?: string;
  sandboxOutcome?: "approved" | "declined" | "timeout" | "offline";
}): Promise<void> {
  const token = await apiLogin(fixtures.EMAILS.managerA, fixtures.PASSWORDS.managerA);
  const base = `/v1/venues/${encodeURIComponent(fixtures.VENUE_A1)}/integrations/moneris`;
  const connect = await apiCall("POST", `${base}/connect`, {
    token,
    payload: { authorizationCode: `sandbox-pay-split-${input.terminalId}` },
  });
  expect(connect.status, JSON.stringify(connect.body)).toBe(200);
  const pair = await apiCall("POST", `${base}/terminals`, {
    token,
    payload: {
      terminalId: input.terminalId,
      label: input.label ?? "Comptoir",
      sandboxOutcome: input.sandboxOutcome ?? "approved",
    },
  });
  expect(pair.status, JSON.stringify(pair.body)).toBe(200);
}

async function setupPaymentFixture(serviceChargeCents = 0): Promise<void> {
  const db = getPool();
  const tenant = fixtures.TENANT_A;
  const venue = fixtures.VENUE_A1;
  const total = SUBTOTAL + TAX + serviceChargeCents;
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
     values ($1, $2, $3, $4, $5, 'D02', 4, 'square', 60, 60, 96, 72, 'ordering')`,
    [TABLE, tenant, venue, FLOOR, SECTION],
  );
  await db.query(
    `insert into station (id, tenant_id, venue_id, name, sort_order)
     values ($1, $2, $3, 'chaud', 1)`,
    [STATION, tenant, venue],
  );
  await db.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ('menu_e2e_pay_1', $1, $2, 'Dîner', 'fr-CA', 1, 'published', now())`,
    [tenant, venue],
  );
  await db.query(
    `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
     values ('cat_e2e_pay_1', $1, $2, 'menu_e2e_pay_1', 'Plats', 'Mains', 1)`,
    [tenant, venue],
  );
  const items: Array<[string, string, string, number]> = [
    [ITEM_SALAD, "Salade de saison", "Seasonal salad", 3400],
    [ITEM_SALMON, "Saumon poêlé", "Pan-seared salmon", 5000],
  ];
  for (const [id, nameFr, nameEn, priceCents] of items) {
    await db.query(
      `insert into menu_item
         (id, tenant_id, venue_id, category_id, name_fr, name_en, description_fr, description_en,
          price_cents, cost_cents, tax_class, allergens, dietary, available, station_id, metadata,
          sort_order)
       values ($1, $2, $3, 'cat_e2e_pay_1', $4, $5, $6, $7, $8, 400, 'prepared_food', '[]'::jsonb,
               '[]'::jsonb, true, $9, '{"kind":"food","food":true}'::jsonb, 1)`,
      [id, tenant, venue, nameFr, nameEn, `${nameFr}.`, `${nameEn}.`, priceCents, STATION],
    );
  }
  await db.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, covers, server_id, status, opened_at)
     values ($1, $2, $3, $4, 2, $5, 'open', now() - interval '8 minutes')`,
    [SESSION, tenant, venue, TABLE, fixtures.USER_IDS.serverA],
  );
  await db.query(
    `insert into "order" (id, tenant_id, venue_id, table_session_id, server_id, status, channel)
     values ($1, $2, $3, $4, $5, 'open', 'dine_in')`,
    [ORDER, tenant, venue, SESSION, fixtures.USER_IDS.serverA],
  );
  await db.query(
    `insert into "check"
       (id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents, gst_cents,
        qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents)
     values ($1, $2, $3, $4, 'open', $5, 0, 420, 838, 1258, $6, 0, $7)`,
    [CHECK, tenant, venue, ORDER, SUBTOTAL, serviceChargeCents, total],
  );
  await db.query(
    `insert into order_item
       (id, tenant_id, venue_id, order_id, menu_item_id, seat, course, qty, status, price_cents)
     values
       ($1, $2, $3, $4, $5, 1, 'starter', 1, 'sent', 3400),
       ($6, $2, $3, $4, $7, 2, 'main', 1, 'sent', 5000)`,
    [ITEM_ORDER_SALAD, tenant, venue, ORDER, ITEM_SALAD, ITEM_ORDER_SALMON, ITEM_SALMON],
  );
}

async function openServer(
  browser: Browser,
  credentials: { email: string; password: string },
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width: 1194, height: 834 } });
  const page = await context.newPage();
  await page.goto(`${TABLET_URL}/server`);
  await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible({
    timeout: 120_000,
  });
  await page.getByLabel("Courriel").fill(credentials.email);
  await page.getByLabel("Mot de passe").fill(credentials.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: "Tables ouvertes" })).toBeVisible({
    timeout: 30_000,
  });
  return { context, page };
}

async function openPaymentSheet(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^Table D02,/ }).click();
  await expect(page.getByRole("heading", { name: /^Table D02/ })).toBeVisible();
  await page.getByRole("button", { name: "Addition", exact: true }).click();
  await expect(page.getByRole("heading", { name: /^Addition #/ })).toBeVisible();
  await page.getByRole("button", { name: "Encaisser", exact: true }).click();
  await expect(page.getByTestId("payment-sheet")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("payment-amount-due")).toBeVisible();
}

test.describe("payment presentment and split tender (STEP-024)", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(240_000);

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
    if (!pool) {
      throw new Error("Test pool is not initialized");
    }
    await fixtures.installFixtures(pool);
  });

  test.afterAll(async () => {
    if (pool) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("shows neutral pre-tax tip presets with live custom tip, approves under 5 s, records a non-fiscal receipt option, and closes only after confirmation", async ({
    browser,
  }) => {
    await setupPaymentFixture();
    await connectAndPairTerminal({ terminalId: "term-pay-ok", label: "Comptoir" });
    const { context, page } = await openServer(browser, {
      email: fixtures.EMAILS.serverA,
      password: fixtures.PASSWORDS.serverA,
    });
    try {
      await openPaymentSheet(page);
      await expect(page.getByTestId("payment-amount-due")).toContainText("96,58 $");

      // AT-PAY-01/02: presets are equal-weight and none is preselected.
      await expect(page.getByTestId("tip-preset-1500")).toBeVisible();
      await expect(page.getByTestId("tip-preset-1800")).toBeVisible();
      await expect(page.getByTestId("tip-preset-2000")).toBeVisible();
      await expect(page.getByTestId("tip-preset-custom")).toHaveText("Autre");
      await expect(page.getByTestId("payment-tip-basis")).toContainText("Calculé avant taxes");
      await expect(page.getByTestId("payment-tip-basis")).toContainText("0,00 $ sur 84,00 $");
      await expect(page.getByText("Aucun pourboire n'est présélectionné.")).toBeVisible();
      for (const id of [
        "tip-preset-1500",
        "tip-preset-1800",
        "tip-preset-2000",
        "tip-preset-custom",
      ]) {
        await expect(page.getByTestId(id)).toHaveAttribute("aria-selected", "false");
      }

      await page.getByTestId("tip-preset-1800").click();
      await expect(page.getByTestId("tip-preset-1800")).toHaveAttribute("aria-selected", "true");
      // 18% of 84.00 $ = 15.12 $, not 18% of the tax-included total.
      await expect(page.getByTestId("payment-tip-basis")).toContainText("15,12 $ sur 84,00 $");
      await expect(page.getByTestId("payment-submit")).toBeVisible();

      // AT-PAY-03: custom tip shows a live percentage and updates the total.
      await page.getByTestId("tip-preset-custom").click();
      await page.getByTestId("payment-custom-tip").fill("12,50");
      await expect(page.getByTestId("payment-tip-basis")).toContainText("12,50 $ sur 84,00 $");
      await expect(page.getByTestId("payment-custom-percent")).toContainText(/14,9\s*%/);
      await expect(page.getByTestId("payment-charge-summary")).toContainText("109,08 $");
      await expect(page.getByTestId("payment-charge-summary")).toContainText("12,50 $");

      // AT-PAY-04: terminal approval returns under 5 seconds.
      await page.getByTestId("tip-preset-1800").click();
      const started = Date.now();
      await page.getByTestId("payment-submit").click();
      await expect(page.getByTestId("payment-approved")).toBeVisible({ timeout: 5_000 });
      expect(Date.now() - started).toBeLessThan(5_000);
      await expect(page.getByTestId("payment-approved")).toContainText("Paiement approuvé");
      await expect(page.getByTestId("payment-approved")).toContainText("15,12 $");
      await expect(page.getByTestId("payment-approved")).toContainText("Carte •••• 4242");

      const [payment] = await waitFor(async () => {
        const result = await rows<{
          provider: string;
          amount_cents: number;
          tip_cents: number;
          status: string;
        }>(
          `select provider, amount_cents, tip_cents, status
           from payment where check_id = $1`,
          [CHECK],
        );
        return result.length === 1 ? result : null;
      });
      expect(payment).toEqual({
        provider: "moneris",
        amount_cents: 9658,
        tip_cents: 1512,
        status: "approved",
      });

      await page.getByTestId("payment-continue").click();
      await expect(page.getByTestId("payment-confirmed")).toBeVisible();
      // AT-PAY-14: explicit non-fiscal confirmation, no invoice-like layout.
      await expect(page.getByTestId("payment-confirmed")).toContainText(
        "Paiement enregistré. La facture officielle est émise par le système certifié.",
      );
      await expect(page.getByTestId("payment-confirmed")).toContainText(
        "Reçu de service non fiscal seulement",
      );

      // Receipt option (STEP-024 scope): only the channel is stored, no destination PII.
      await page.getByTestId("payment-receipt-email").click();
      await page.getByTestId("payment-receipt-destination").fill("guest@example.test");
      await page.getByTestId("payment-receipt-save").click();
      await expect(page.getByText("Choix de reçu enregistré.")).toBeVisible();
      const [intent] = await rows<{ metadata: Record<string, unknown> }>(
        "select metadata from payment_intent where check_id = $1",
        [CHECK],
      );
      if (!intent) {
        throw new Error("Payment intent was not found");
      }
      expect(intent.metadata).toMatchObject({ receipt: { channel: "email" } });
      expect(JSON.stringify(intent.metadata)).not.toContain("guest@example.test");

      // Close confirmation and audit.
      const closeButton = page.getByTestId("payment-close");
      await expect(closeButton).toBeEnabled();
      await closeButton.click();
      await expect(page.getByTestId("payment-close-confirm")).toBeVisible();
      await page.getByTestId("payment-close-confirm-yes").click();
      await expect(page.getByText("Addition fermée.", { exact: true })).toBeVisible({
        timeout: 20_000,
      });
      const check = await waitFor(async () => {
        const result = await rows<{ status: string }>(`select status from "check" where id = $1`, [
          CHECK,
        ]);
        return result[0]?.status === "closed" ? result[0] : null;
      });
      expect(check.status).toBe("closed");
      const audit = await rows(
        `select id from audit_event where action = 'check.closed' and entity_id = $1`,
        [CHECK],
      );
      expect(audit).toHaveLength(1);
    } finally {
      await context.close();
    }
  });

  test("splits tender across two cards and cash with exact totals and keeps close disabled until zero balance", async ({
    browser,
  }) => {
    await setupPaymentFixture();
    await connectAndPairTerminal({ terminalId: "term-pay-split", label: "Comptoir" });
    const { context, page } = await openServer(browser, {
      email: fixtures.EMAILS.serverA,
      password: fixtures.PASSWORDS.serverA,
    });
    try {
      await openPaymentSheet(page);
      await expect(page.getByTestId("payment-close")).toBeDisabled();
      await expect(page.getByTestId("payment-close-blocked")).toContainText("96,58 $");

      // Tender 1: card 50.00 $, no tip.
      await page.getByTestId("payment-amount-input").fill("50,00");
      await page.getByTestId("payment-submit").click();
      await expect(page.getByTestId("payment-approved")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId("payment-approved")).toContainText("50,00 $");
      await page.getByTestId("payment-continue").click();
      await expect(page.getByTestId("payment-submit")).toBeVisible();
      await expect(page.getByTestId("payment-amount-input")).toHaveValue("46,58");
      await expect(page.getByTestId("payment-paid")).toContainText("50,00 $");
      await expect(page.getByTestId("payment-remaining")).toContainText("46,58 $");

      // Tender 2: card 20.00 $, no tip.
      await page.getByTestId("payment-amount-input").fill("20,00");
      await page.getByTestId("payment-submit").click();
      await expect(page.getByTestId("payment-approved")).toBeVisible({ timeout: 10_000 });
      await page.getByTestId("payment-continue").click();
      await expect(page.getByTestId("payment-submit")).toBeVisible();
      await expect(page.getByTestId("payment-amount-input")).toHaveValue("26,58");
      await expect(page.getByTestId("payment-remaining")).toContainText("26,58 $");

      // Tender 3: cash remainder 26.58 $ + 18% pre-tax tip 15.12 $ = 41.70 $; 50.00 $ tendered.
      await page.getByTestId("payment-method-cash").click();
      await expect(page.getByTestId("payment-cash-tendered")).toHaveValue("26,58");
      await page.getByTestId("tip-preset-1800").click();
      await expect(page.getByTestId("payment-cash-tendered")).toHaveValue("41,70");
      await page.getByTestId("payment-cash-tendered").fill("50,00");
      await expect(page.getByTestId("payment-change")).toContainText("8,30 $");
      await page.getByTestId("payment-submit").click();
      await expect(page.getByTestId("payment-approved")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId("payment-approved")).toContainText("8,30 $");
      await page.getByTestId("payment-continue").click();
      await expect(page.getByTestId("payment-confirmed")).toBeVisible();
      await expect(page.getByTestId("payment-paid")).toContainText("96,58 $");
      await expect(page.getByTestId("payment-remaining")).toContainText("0,00 $");
      await expect(page.locator('[data-testid^="payment-entry-"]')).toHaveCount(3);

      // Totals match to the cent while the check is still open.
      const payments = await waitFor(async () => {
        const result = await rows<{
          provider: string;
          amount_cents: number;
          tip_cents: number;
        }>(
          `select provider, amount_cents, tip_cents
           from payment where check_id = $1 order by created_at asc, id asc`,
          [CHECK],
        );
        return result.length === 3 ? result : null;
      });
      expect(payments).toEqual([
        { provider: "moneris", amount_cents: 5000, tip_cents: 0 },
        { provider: "moneris", amount_cents: 2000, tip_cents: 0 },
        { provider: "cash", amount_cents: 2658, tip_cents: 1512 },
      ]);
      expect(payments.reduce((sum, entry) => sum + entry.amount_cents, 0)).toBe(9658);
      const [beforeClose] = await rows<{ status: string; tip_cents: number }>(
        `select status, tip_cents from "check" where id = $1`,
        [CHECK],
      );
      expect(beforeClose).toEqual({ status: "open", tip_cents: 1512 });

      // AT-PAY-09: close enabled only at zero balance; confirmation then audit.
      await expect(page.getByTestId("payment-close")).toBeEnabled();
      await page.getByTestId("payment-close").click();
      await expect(page.getByTestId("payment-close-confirm")).toBeVisible();
      await page.getByTestId("payment-close-confirm-yes").click();
      await expect(page.getByText("Addition fermée.", { exact: true })).toBeVisible({
        timeout: 20_000,
      });
      const closed = await waitFor(async () => {
        const result = await rows<{ status: string }>(`select status from "check" where id = $1`, [
          CHECK,
        ]);
        return result[0]?.status === "closed" ? result[0] : null;
      });
      expect(closed.status).toBe("closed");
      const audit = await waitFor(async () => {
        const result = await rows<{ actor_id: string }>(
          `select actor_id from audit_event where action = 'check.closed' and entity_id = $1`,
          [CHECK],
        );
        return result.length > 0 ? result : null;
      });
      expect(audit).toEqual([{ actor_id: fixtures.USER_IDS.serverA }]);
    } finally {
      await context.close();
    }
  });

  test("declined payments show a plain reason and safe retry/method switch without storing card data", async ({
    browser,
  }) => {
    await setupPaymentFixture();
    await connectAndPairTerminal({
      terminalId: "term-pay-declined",
      label: "Comptoir",
      sandboxOutcome: "declined",
    });
    const { context, page } = await openServer(browser, {
      email: fixtures.EMAILS.serverA,
      password: fixtures.PASSWORDS.serverA,
    });
    try {
      await openPaymentSheet(page);
      await page.getByTestId("payment-terminal-term-pay-declined").click();
      await page.getByTestId("payment-submit").click();
      await expect(page.getByTestId("payment-declined")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId("payment-declined")).toContainText("Paiement refusé");
      await expect(page.getByTestId("payment-declined")).toContainText(
        "Paiement refusé par l'émetteur. Essayez une autre carte ou méthode.",
      );
      await expect(page.getByTestId("payment-retry")).toBeVisible();
      await expect(page.getByTestId("payment-other-method")).toBeVisible();
      expect(await rows(`select id from payment where check_id = $1`, [CHECK])).toEqual([]);
      const firstIntents = await waitFor(async () => {
        const result = await rows<{ id: string; idempotency_key: string; status: string }>(
          `select id, idempotency_key, status from payment_intent where check_id = $1`,
          [CHECK],
        );
        return result.length === 1 ? result : null;
      });
      expect(firstIntents[0]?.status).toBe("declined");

      // Retry creates a fresh attempt key and still creates no payment when declined again.
      await page.getByTestId("payment-retry").click();
      const secondAttempt = await waitFor(async () => {
        const result = await rows<{ id: string; idempotency_key: string }>(
          `select id, idempotency_key from payment_intent where check_id = $1 order by created_at asc`,
          [CHECK],
        );
        return result.length === 2 ? result : null;
      });
      expect(new Set(secondAttempt.map((entry) => entry.idempotency_key)).size).toBe(2);
      await expect(page.getByTestId("payment-declined")).toBeVisible({ timeout: 10_000 });
      expect(await rows(`select id from payment where check_id = $1`, [CHECK])).toEqual([]);

      // "Autre méthode" switches to cash; exact cash tendered completes the check.
      await page.getByTestId("payment-other-method").click();
      await expect(page.getByTestId("payment-cash-tendered")).toBeVisible();
      await page.getByTestId("payment-submit").click();
      await expect(page.getByTestId("payment-approved")).toBeVisible({ timeout: 10_000 });
      const [cashPayment] = await waitFor(async () => {
        const result = await rows<{ provider: string; amount_cents: number }>(
          `select provider, amount_cents from payment where check_id = $1`,
          [CHECK],
        );
        return result.length === 1 ? result : null;
      });
      expect(cashPayment).toEqual({ provider: "cash", amount_cents: 9658 });
      await page.getByTestId("payment-continue").click();
      await expect(page.getByTestId("payment-confirmed")).toBeVisible();

      // No card-data inputs exist anywhere in the payment flow.
      const cardInputs = page.locator(
        'input[aria-label*="CVV" i], input[aria-label*="carte" i], input[aria-label*="expiration" i], input[placeholder*="CVV" i]',
      );
      await expect(cardInputs).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("explains an offline terminal, offers manual-reference fallback with no card data, and shows service charge separately as a non-taxed tip", async ({
    browser,
  }) => {
    await setupPaymentFixture(1500);
    await connectAndPairTerminal({
      terminalId: "term-pay-offline",
      label: "Terrasse",
      sandboxOutcome: "offline",
    });
    const { context, page } = await openServer(browser, {
      email: fixtures.EMAILS.serverA,
      password: fixtures.PASSWORDS.serverA,
    });
    try {
      await openPaymentSheet(page);
      await expect(page.getByTestId("payment-amount-due")).toContainText("111,58 $");
      // AT-PAY-16: service charge is a separate line and excluded from tip basis.
      await expect(page.getByText("Service (traité comme pourboire)")).toBeVisible();
      await expect(page.getByTestId("payment-tip-basis")).toContainText("sur 84,00 $");
      await expect(page.getByTestId("payment-tip-basis")).not.toContainText("111,58 $");

      // AT-PAY-10: offline explanation plus standalone manual reference fallback.
      await expect(
        page.getByText(/Le terminal est hors ligne\. Utilisez la saisie manuelle/),
      ).toBeVisible();
      await expect(page.getByTestId("payment-manual-reference")).toBeVisible();
      await expect(page.getByTestId("payment-use-standalone")).toBeDisabled();
      await page.getByTestId("payment-manual-reference").fill("MAN-4242");
      await page.getByTestId("payment-use-standalone").click();
      await expect(page.getByTestId("payment-approved")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId("payment-approved")).toContainText("Paiement approuvé");
      await expect(page.getByTestId("payment-approved")).toContainText("manual:MAN-4242");

      const [manualPayment] = await waitFor(async () => {
        const result = await rows<{
          provider: string;
          provider_ref: string;
          amount_cents: number;
          status: string;
        }>(
          `select provider, provider_ref, amount_cents, status
           from payment where check_id = $1`,
          [CHECK],
        );
        return result.length === 1 ? result : null;
      });
      expect(manualPayment).toEqual({
        provider: "moneris_manual",
        provider_ref: "manual:MAN-4242",
        amount_cents: 11158,
        status: "approved",
      });
      const [check] = await rows<{
        service_charge_cents: number;
        tax_cents: number;
        total_cents: number;
      }>(`select service_charge_cents, tax_cents, total_cents from "check" where id = $1`, [CHECK]);
      expect(check).toEqual({ service_charge_cents: 1500, tax_cents: 1258, total_cents: 11158 });

      await page.getByTestId("payment-continue").click();
      await expect(page.getByTestId("payment-confirmed")).toBeVisible();
      const cardInputs = page.locator(
        'input[aria-label*="CVV" i], input[aria-label*="carte" i], input[aria-label*="expiration" i], input[placeholder*="CVV" i]',
      );
      await expect(cardInputs).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("times out safely without auto-retry, resolves via server readback after webhook approval, and reopens with no duplicate", async ({
    browser,
  }) => {
    await setupPaymentFixture();
    await connectAndPairTerminal({
      terminalId: "term-pay-timeout",
      label: "Comptoir",
      sandboxOutcome: "timeout",
    });
    const { context, page } = await openServer(browser, {
      email: fixtures.EMAILS.serverA,
      password: fixtures.PASSWORDS.serverA,
    });
    try {
      await openPaymentSheet(page);
      // Partial tender keeps the check open after approval so the sheet can reopen for readback.
      await page.getByTestId("payment-amount-input").fill("50,00");
      await page.getByTestId("payment-submit").click();
      await expect(page.getByTestId("payment-timeout")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId("payment-timeout")).toContainText("Résultat en attente");
      await expect(page.getByText(/Vérifiez le terminal avant de réessayer/)).toBeVisible();
      // AT-PAY-06: no retry action in timeout, only verify status / other method.
      await expect(page.getByTestId("payment-retry")).toHaveCount(0);
      await expect(page.getByTestId("payment-verify-status")).toBeVisible();
      expect(await rows(`select id from payment where check_id = $1`, [CHECK])).toEqual([]);

      const intent = await waitFor(async () => {
        const result = await rows<{ id: string; provider_ref: string | null; status: string }>(
          `select id, provider_ref, status from payment_intent where check_id = $1`,
          [CHECK],
        );
        return result.length === 1 ? result[0] : null;
      });
      expect(intent?.status).toBe("timeout");

      // Before any webhook, verify only reports pending and creates nothing.
      await page.getByTestId("payment-verify-status").click();
      await expect(
        page
          .getByTestId("payment-timeout")
          .getByText("Le paiement est toujours en attente de confirmation."),
      ).toBeVisible();
      expect(await rows(`select id from payment where check_id = $1`, [CHECK])).toEqual([]);

      // AT-PAY-07: a signed approval webhook reconciles the timed-out intent once.
      const secret = process.env.MONERIS_WEBHOOK_SECRET ?? "vif-local-only-moneris-webhook-secret";
      const webhookBody = JSON.stringify({
        id: "evt_pay_e2e_timeout_1",
        type: "payment.approved",
        venueId: fixtures.VENUE_A1,
        data: {
          intentId: intent?.id,
          providerRef: intent?.provider_ref,
          authCode: "AUTH-E2E-TIMEOUT",
        },
      });
      const signature = createHmac("sha256", secret).update(webhookBody, "utf8").digest("hex");
      const webhook = await fetch(`${API_URL}/v1/webhooks/moneris`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-moneris-signature": signature,
        },
        body: webhookBody,
      });
      expect(webhook.status, await webhook.text()).toBe(200);

      await page.getByTestId("payment-verify-status").click();
      await expect(page.getByTestId("payment-approved")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText("Paiement confirmé par le serveur.")).toBeVisible();
      expect(
        await rows(`select provider, amount_cents from payment where check_id = $1`, [CHECK]),
      ).toEqual([{ provider: "moneris", amount_cents: 5000 }]);

      // AT-PAY-17: closing and reopening the sheet resolves from server readback; no duplicate.
      await page.getByRole("button", { name: "Fermer", exact: true }).click();
      await expect(page.getByTestId("payment-sheet")).toHaveCount(0);
      await page.getByRole("button", { name: "Encaisser", exact: true }).click();
      await expect(page.getByTestId("payment-approved")).toBeVisible({ timeout: 20_000 });
      expect(
        await rows(`select count(*)::int as count from payment where check_id = $1`, [CHECK]),
      ).toEqual([{ count: 1 }]);
      await page.getByTestId("payment-continue").click();
      await expect(page.getByTestId("payment-submit")).toBeVisible();
      await expect(page.getByTestId("payment-amount-input")).toHaveValue("46,58");
    } finally {
      await context.close();
    }
  });
});
