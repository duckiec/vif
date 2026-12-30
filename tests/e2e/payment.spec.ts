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

const API_URL = "http://127.0.0.1:3001";
const FLOOR = "flr_e2e_mon_salle";
const SECTION = "sec_e2e_mon_a";
const TABLE = "tbl_e2e_mon_d01";
const SESSION = "tses_e2e_mon_open";
const ORDER = "ord_e2e_mon_1";
const CHECK = "chk_e2e_mon_1";
const CHECK_TOTAL = 22995;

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
     values ($1, $2, $3, $4, $5, 'D01', 4, 'square', 60, 60, 96, 72, 'seated')`,
    [TABLE, tenant, venue, FLOOR, SECTION],
  );
  await db.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, covers, server_id, status, opened_at)
     values ($1, $2, $3, $4, 2, $5, 'open', now() - interval '5 minutes')`,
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
     values ($1, $2, $3, $4, 'open', 20000, 0, 1000, 1995, 2995, 0, 0, $5)`,
    [CHECK, tenant, venue, ORDER, CHECK_TOTAL],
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

test.describe("Moneris payment and refund UI (STEP-023)", () => {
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
    await fixtures.installFixtures(getPool());
    await setupFixture();
  });

  test.afterAll(async () => {
    if (pool) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("AT-INT-07/AT-PAY-04/05/12/15 pairs a terminal, takes an approved payment, refunds with manager reason, and reconciles batches", async ({
    browser,
  }) => {
    const managerToken = await apiLogin(fixtures.EMAILS.managerA, fixtures.PASSWORDS.managerA);
    const serverToken = await apiLogin(fixtures.EMAILS.serverA, fixtures.PASSWORDS.serverA);
    const context: BrowserContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    try {
      await signInWeb(page, fixtures.EMAILS.managerA, fixtures.PASSWORDS.managerA);
      await page.goto("/settings");
      await expect(page.getByTestId("moneris-panel")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("moneris-status")).toHaveAttribute(
        "data-state",
        "disconnected",
        { timeout: 20_000 },
      );
      await page.getByTestId("moneris-connect").click();
      await expect(page.getByTestId("moneris-status")).toHaveAttribute("data-state", "connected", {
        timeout: 20_000,
      });
      await expect(page.getByTestId("moneris-notice")).toContainText("Moneris est connecté");

      const tokenRows = await rows<{ token_ciphertext: string; credentials_ref: string }>(
        `select t.token_ciphertext, c.credentials_ref
         from integration_oauth_token t
         join integration_connection c on c.id = t.connection_id
         where c.venue_id = $1 and c.provider = 'moneris'`,
        [fixtures.VENUE_A1],
      );
      expect(tokenRows).toHaveLength(1);
      expect(tokenRows[0]?.token_ciphertext).toMatch(/^v1\./);
      expect(tokenRows[0]?.token_ciphertext).not.toContain("mon_sbx_at_");
      expect(tokenRows[0]?.credentials_ref).toMatch(/^vault:\/\/encrypted\/tok_/);

      await page.getByTestId("moneris-terminal-id").fill("term-e2e-01");
      await page.getByTestId("moneris-terminal-label").fill("Comptoir");
      await page.getByTestId("moneris-pair").click();
      await expect(page.getByTestId("moneris-terminal-term-e2e-01")).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId("moneris-terminal-health-term-e2e-01")).toContainText("Sain");
      await expect(page.getByTestId("moneris-notice")).toContainText("Terminal jumelé");

      await page.getByTestId("moneris-terminal-health-button-term-e2e-01").click();
      await expect(page.getByTestId("moneris-notice")).toContainText("Santé du terminal vérifiée");
      const terminalRows = await rows<{ status: string; health: string }>(
        `select status, health from payment_terminal
         where venue_id = $1 and provider = 'moneris' and terminal_id = 'term-e2e-01'`,
        [fixtures.VENUE_A1],
      );
      expect(terminalRows).toEqual([{ status: "paired", health: "healthy" }]);

      // An offline terminal is visible as offline in the panel.
      const offlinePair = await apiCall(
        "POST",
        `/v1/venues/${encodeURIComponent(fixtures.VENUE_A1)}/integrations/moneris/terminals`,
        {
          token: managerToken,
          payload: {
            terminalId: "term-e2e-offline",
            label: "Terrasse",
            sandboxOutcome: "offline",
          },
        },
      );
      expect(offlinePair.status, JSON.stringify(offlinePair.body)).toBe(200);
      await page.getByTestId("moneris-refresh").click();
      await expect(page.getByTestId("moneris-terminal-term-e2e-offline")).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId("moneris-terminal-health-term-e2e-offline")).toContainText(
        "Hors ligne",
      );

      const intent = await apiCall(
        "POST",
        `/v1/venues/${encodeURIComponent(fixtures.VENUE_A1)}/payments/intent`,
        {
          token: serverToken,
          idempotencyKey: "e2e-mon-payment-0001",
          payload: {
            checkId: CHECK,
            amountCents: 10000,
            tipCents: 500,
            terminalId: "term-e2e-01",
          },
        },
      );
      expect(intent.status, JSON.stringify(intent.body)).toBe(200);
      expect(intent.body).toMatchObject({ status: "approved", amountCents: 10000, tipCents: 500 });
      const paymentId = String(intent.body.paymentId ?? "");
      const providerRef = String(intent.body.providerRef ?? "");
      expect(paymentId).toBeTruthy();
      expect(providerRef).toMatch(/^mon_sbx_/);

      await page.getByTestId("moneris-refresh").click();
      await expect(page.getByTestId(`moneris-payment-${paymentId}`)).toBeVisible({
        timeout: 20_000,
      });
      const paymentRow = page.getByTestId(`moneris-payment-${paymentId}`);
      await expect(paymentRow).toContainText("Approuvé");
      await expect(paymentRow).toContainText(providerRef);

      // Manager refund with reason from the panel.
      await page.getByTestId(`moneris-refund-${paymentId}`).click();
      await page.getByTestId(`moneris-refund-reason-${paymentId}`).fill("Client insatisfait");
      await page.getByTestId(`moneris-refund-confirm-${paymentId}`).click();
      await expect(page.getByTestId(`moneris-payment-${paymentId}`)).toHaveAttribute(
        "data-status",
        "refunded",
        { timeout: 20_000 },
      );
      await expect(page.getByTestId(`moneris-payment-${paymentId}`)).toContainText("Remboursé");
      await expect(page.getByTestId("moneris-notice")).toContainText("Remboursement effectué");
      const refundRows = await rows<{
        amount_cents: number;
        tip_cents: number;
        reason: string;
        status: string;
        approved_by: string;
      }>(
        `select amount_cents, tip_cents, reason, status, approved_by
         from payment_refund where payment_id = $1`,
        [paymentId],
      );
      expect(refundRows).toEqual([
        {
          amount_cents: 10500,
          tip_cents: 500,
          reason: "Client insatisfait",
          status: "approved",
          approved_by: fixtures.USER_IDS.managerA,
        },
      ]);
      const refundAudit = await rows(
        `select actor_id from audit_event
         where venue_id = $1 and action = 'payment.refunded' and entity_id = $2`,
        [fixtures.VENUE_A1, paymentId],
      );
      expect(refundAudit).toEqual([{ actor_id: fixtures.USER_IDS.managerA }]);

      await page.getByTestId("moneris-sync").click();
      await expect(page.getByTestId("moneris-settlement")).toHaveAttribute(
        "data-status",
        "matched",
        { timeout: 20_000 },
      );
      await expect(page.getByTestId("moneris-settlement-status")).toContainText(
        "Rapprochement dans la tolérance de 0,01 $",
      );

      // Local-only card payment creates a visible, persisted batch discrepancy.
      await getPool().query(
        `insert into payment
           (id, tenant_id, venue_id, check_id, provider, provider_ref, amount_cents, tip_cents, status)
         values ('pay_e2e_mon_local', $1, $2, $3, 'moneris', 'mon_local_only', 5000, 0, 'approved')`,
        [fixtures.TENANT_A, fixtures.VENUE_A1, CHECK],
      );
      await page.getByTestId("moneris-sync").click();
      await expect(page.getByTestId("moneris-settlement")).toHaveAttribute(
        "data-status",
        "discrepancy",
        { timeout: 20_000 },
      );
      await expect(page.getByTestId("moneris-settlement-status")).toContainText("Écart détecté");
      await expect(page.getByTestId("moneris-discrepancies")).toBeVisible();
      await expect(page.getByTestId("moneris-discrepancies")).toContainText("Moneris c. Vif");
      const settlements = await rows<{ status: string; variance_cents: number }>(
        `select status, variance_cents from payment_settlement
         where venue_id = $1 and provider = 'moneris'`,
        [fixtures.VENUE_A1],
      );
      expect(settlements).toEqual([{ status: "discrepancy", variance_cents: -5000 }]);
      const settlementAudit = await rows(
        `select actor_id from audit_event
         where venue_id = $1 and action = 'payment.settlement.reconciled'`,
        [fixtures.VENUE_A1],
      );
      expect(settlementAudit.length).toBeGreaterThanOrEqual(2);
      expect(settlementAudit.every((row) => row.actor_id === fixtures.USER_IDS.managerA)).toBe(
        true,
      );
    } finally {
      await context.close();
    }
  });
});
