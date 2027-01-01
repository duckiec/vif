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
  accountantA: string;
  serverA: string;
  ownerB: string;
}

interface FixturesModule {
  EMAILS: FixtureAccounts;
  PASSWORDS: FixtureAccounts;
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
const DATE = "2027-03-21";
const FLOOR = "flr_eod_salle";
const SECTION = "sec_eod_salle";
const TABLE = "tbl_eod_d01";
const OPENING_PIN = "246810";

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

async function apiToken(email: string, password: string): Promise<string> {
  const response = await fetch(`${API_URL}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { token: string }).token;
}

async function closeViaApi(token: string): Promise<void> {
  const response = await fetch(`${API_URL}/v1/venues/${venueA1}/close`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ date: DATE, cashCountedCents: 12723 }),
  });
  expect(response.status, await response.text()).toBe(200);
}

async function setupEndOfDayFixture(): Promise<void> {
  const db = getPool();
  await db.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ($1, $2, $3, 'Salle', 1200, 800, 1, 'published', now())`,
    [FLOOR, tenantA, venueA1],
  );
  await db.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ($1, $2, $3, $4, 'A', 'Façade', 'amber', 1)`,
    [SECTION, tenantA, venueA1, FLOOR],
  );
  await db.query(
    `insert into "table"
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h,
        joinable, accessible, status)
     values ($1, $2, $3, $4, $5, 'D01', 4, 'square', 60, 60, 96, 72, false, false, 'available')`,
    [TABLE, tenantA, venueA1, FLOOR, SECTION],
  );
  const sessions = [
    ["eod_ses_1", 4, "2027-03-21T17:30:00-04:00", "2027-03-21T19:00:00-04:00"],
    ["eod_ses_2", 2, "2027-03-21T19:30:00-04:00", "2027-03-21T21:00:00-04:00"],
  ];
  for (const [id, covers, openedAt, closedAt] of sessions) {
    await db.query(
      `insert into table_session
         (id, tenant_id, venue_id, table_id, covers, status, opened_at, closed_at)
       values ($1, $2, $3, $4, $5, 'closed', $6, $7)`,
      [id, tenantA, venueA1, TABLE, covers, openedAt, closedAt],
    );
    const orderId = String(id).replace("eod_ses", "eod_ord");
    await db.query(
      `insert into "order"
         (id, tenant_id, venue_id, table_session_id, status, channel, opened_at, closed_at)
       values ($1, $2, $3, $4, 'closed', 'dine_in', $5, $6)`,
      [orderId, tenantA, venueA1, id, openedAt, closedAt],
    );
  }
  await db.query(
    `insert into "check"
       (id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents, gst_cents,
        qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents, created_at, closed_at)
     values ('eod_chk_1', $1, $2, 'eod_ord_1', 'closed', 10000, 500, 475, 948, 1423, 0, 1800, 10923,
             '2027-03-21T17:30:00-04:00', '2027-03-21T19:00:00-04:00')`,
    [tenantA, venueA1],
  );
  await db.query(
    `insert into "check"
       (id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents, gst_cents,
        qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents, created_at, closed_at)
     values ('eod_chk_2', $1, $2, 'eod_ord_2', 'closed', 6000, 0, 300, 599, 899, 0, 1000, 6899,
             '2027-03-21T19:30:00-04:00', '2027-03-21T21:00:00-04:00')`,
    [tenantA, venueA1],
  );
  await db.query(
    `insert into payment
       (id, tenant_id, venue_id, check_id, provider, provider_ref, amount_cents, tip_cents, status, created_at)
     values
       ('eod_pay_1', $1, $2, 'eod_chk_1', 'cash', null, 10923, 1800, 'approved', '2027-03-21T19:00:00-04:00'),
       ('eod_pay_2', $1, $2, 'eod_chk_2', 'moneris', 'mon_sbx_eod_2', 6899, 1000, 'partially_refunded', '2027-03-21T21:00:00-04:00')`,
    [tenantA, venueA1],
  );
  await db.query(
    `insert into payment_refund
       (id, tenant_id, venue_id, payment_id, check_id, provider, provider_ref, idempotency_key,
        request_hash, amount_cents, tip_cents, reason, status, requested_by, approved_by, created_at)
     values ('eod_ref_1', $1, $2, 'eod_pay_2', 'eod_chk_2', 'moneris', 'mon_sbx_eod_ref_1',
             'idem_eod_ref_1', 'hash_eod_ref_1', 1000, 100, 'Erreur facturation', 'approved',
             'usr_t_owner_a', 'usr_t_owner_a', '2027-03-21T21:30:00-04:00')`,
    [tenantA, venueA1],
  );
  await db.query(
    `insert into payment_settlement
       (id, tenant_id, venue_id, provider, business_date, batch_ref, status,
        remote_gross_cents, remote_refund_cents, remote_net_cents, remote_tips_cents,
        local_gross_cents, local_refund_cents, local_net_cents, local_tips_cents,
        variance_cents, tolerance_cents, discrepancies)
     values ('eod_set_1', $1, $2, 'moneris', $3, 'mon_sbx_batch_eod', 'matched',
             6899, 1000, 5899, 900, 6899, 1000, 5899, 900, 0, 1, '[]'::jsonb)`,
    [tenantA, venueA1, DATE],
  );
}

test.describe("end-of-day close and QuickBooks export (STEP-026)", () => {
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
    await setupEndOfDayFixture();
    await apiToken(fixtures.EMAILS.ownerA, fixtures.PASSWORDS.ownerA);
  });

  test.afterAll(async () => {
    if (pool) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("reconciles the day, blocks variances without a reason, closes immutably, exports to QuickBooks, and reopens with manager approval", async ({
    page,
  }: {
    page: Page;
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, fixtures.EMAILS.ownerA, fixtures.PASSWORDS.ownerA, { venuePicker: true });
    await page.goto(`/close?date=${DATE}`);
    await expect(page.getByTestId("close")).toHaveAttribute("data-hydrated", "true");
    await expect(page.getByTestId("close-summary")).toBeVisible({ timeout: 30_000 });

    // Daily summary: sales, GST/QST separated, tips, refunds, and settlements.
    await expect(page.getByTestId("close-state")).toHaveAttribute("data-state", "open");
    await expect(page.getByTestId("close-kpi-netSales")).toContainText("155,00");
    await expect(page.getByTestId("close-kpi-gst")).toContainText("7,75");
    await expect(page.getByTestId("close-kpi-qst")).toContainText("15,47");
    await expect(page.getByTestId("close-kpi-tips")).toContainText("28,00");
    await expect(page.getByTestId("close-kpi-discounts")).toContainText("5,00");
    await expect(page.getByTestId("close-payments")).toContainText("Comptant");
    await expect(page.getByTestId("close-payments")).toContainText("Carte");
    await expect(page.getByTestId("close-refunds")).toContainText("1 remboursement(s)");
    await expect(page.getByTestId("close-refunds")).toContainText("11,00");
    await expect(page.getByTestId("close-cash-expected")).toContainText("127,23");
    await expect(page.getByTestId("close-card-expected")).toContainText("67,99");
    await expect(page.getByTestId("close-form")).toContainText("mon_sbx_batch_eod");

    // Variance blocks close until explained (AT-REP/close rule).
    const closeSubmit = page.getByTestId("close-submit");
    await expect(closeSubmit).toBeEnabled();
    await page.getByTestId("close-cash-counted").fill("120.00");
    await expect(page.getByTestId("close-variance")).toContainText("-7,23");
    await expect(page.getByTestId("close-variance")).toContainText("exige une explication");
    await expect(closeSubmit).toBeDisabled();
    await page.getByTestId("close-variance-reason").fill("Écart de caisse");
    await expect(closeSubmit).toBeEnabled();
    await page.getByTestId("close-notes").fill("Enveloppe de dépôt #2");
    await closeSubmit.click();

    await expect(page.getByTestId("close-closed")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("close-state")).toHaveAttribute("data-state", "closed");
    await expect(page.getByTestId("close-form")).toHaveCount(0);
    await expect(page.getByTestId("close-notice")).toContainText("Journée clôturée");
    await expect(page.getByTestId("close-closed-variance")).toContainText("-7,23");
    await expect(page.getByTestId("close-closed-variance")).toContainText(
      "Explication de l’écart : Écart de caisse",
    );
    await expect(page.getByTestId("close-closed-variance")).toContainText(
      "Notes : Enveloppe de dépôt #2",
    );
    await expect(page.getByTestId("close-closed")).toContainText("Empreinte");

    // QuickBooks export matches the closed snapshot and is idempotent on re-export.
    await expect(page.getByTestId("quickbooks-state")).toHaveAttribute("data-state", "connected");
    await expect(page.getByTestId("quickbooks-export-status")).toHaveAttribute(
      "data-status",
      "succeeded",
    );
    const exportRef = page.getByTestId("quickbooks-export-ref");
    await expect(exportRef).toContainText("qbo_sbx_close_");
    await expect(exportRef).toContainText("qbo_sbx_jrn_");
    const totals = page.getByTestId("quickbooks-export-totals");
    await expect(totals).toContainText("155,00");
    await expect(totals).toContainText("7,75");
    await expect(totals).toContainText("15,47");
    await expect(totals).toContainText("28,00");
    await expect(totals).toContainText("206,22");
    await expect(page.getByTestId("quickbooks-export-lines")).toContainText("GST collected");
    await expect(page.getByTestId("quickbooks-export-lines")).toContainText("QST collected");
    await expect(page.getByTestId("quickbooks-export-lines")).toContainText("Tips payable");
    const beforeRef = await exportRef.textContent();
    const reexportResponse = page.waitForResponse(
      (response) =>
        response.url().includes(`/close/`) &&
        response.url().endsWith("/export") &&
        response.request().method() === "POST",
    );
    await page.getByTestId("quickbooks-export").click();
    const reexport = await reexportResponse;
    expect(reexport.status()).toBe(200);
    await expect(page.getByTestId("close-notice")).toContainText("Export QuickBooks terminé");
    await expect(exportRef).toHaveText(beforeRef ?? "");

    // Reopen requires manager approval (PIN) and preserves the immutable revision 1.
    await page.getByTestId("close-reopen").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByTestId("close-reopen-reason").fill("Erreur de comptage");
    await dialog.getByTestId("close-reopen-pin").fill("000000");
    await dialog.getByTestId("close-reopen-submit").click();
    await expect(dialog.getByTestId("close-reopen-error")).toContainText(
      "PIN de gestion non reconnu.",
    );
    await dialog.getByTestId("close-reopen-pin").fill(OPENING_PIN);
    await dialog.getByTestId("close-reopen-submit").click();
    await expect(dialog).toBeHidden({ timeout: 30_000 });
    await expect(page.getByTestId("close-reopened-banner")).toBeVisible();
    await expect(page.getByTestId("close-reopened-banner")).toContainText("Erreur de comptage");
    await expect(page.getByTestId("close-form")).toBeVisible();
    await expect(page.getByTestId("close-cash-counted")).toHaveValue("127.23");

    // Re-closing creates revision 2 with a clean count and a new QuickBooks export.
    await expect(page.getByTestId("close-submit")).toBeEnabled();
    await page.getByTestId("close-submit").click();
    await expect(page.getByTestId("close-closed")).toBeVisible({ timeout: 30_000 });
    const historyRows = page.locator("[data-testid^='close-history-row-']");
    await expect(historyRows).toHaveCount(2);
    await expect(historyRows.nth(0)).toContainText("2");
    await expect(historyRows.nth(0)).toContainText("Clôturée");
    await expect(historyRows.nth(1)).toContainText("1");
    await expect(historyRows.nth(1)).toContainText("Réouverte");
    await expect(page.getByTestId("quickbooks-export-status")).toHaveAttribute(
      "data-status",
      "succeeded",
    );
    await expect(page.getByTestId("quickbooks-export-ref")).toContainText("qbo_sbx_close_");
  });

  test("supports 390 px reflow, loading error retry, and offline read-only mode", async ({
    page,
  }: {
    page: Page;
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, fixtures.EMAILS.ownerA, fixtures.PASSWORDS.ownerA, { venuePicker: true });

    await page.goto(`/close?date=${DATE}`);
    await expect(page.getByTestId("close")).toHaveAttribute("data-hydrated", "true");
    await expect(page.getByTestId("close-summary")).toBeVisible({ timeout: 30_000 });

    // Error then retry.
    let failOnce = true;
    await page.route(/\/api\/venues\/[^/]+\/close(\?|$)/, async (route) => {
      if (route.request().method() !== "GET") {
        await route.continue();
        return;
      }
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
    await page.getByTestId("close-refresh").click();
    await expect(page.getByTestId("close-error")).toBeVisible();
    await page.getByTestId("close-retry").click();
    await expect(page.getByTestId("close-summary")).toBeVisible({ timeout: 30_000 });
    await page.unroute(/\/api\/venues\/[^/]+\/close(\?|$)/);

    // Offline read-only.
    await page.context().setOffline(true);
    await expect(page.getByTestId("close-offline")).toBeVisible();
    await expect(page.getByTestId("close-date")).toBeDisabled();
    await expect(page.getByTestId("close-submit")).toBeDisabled();
    await expect(page.getByTestId("close-summary")).toBeVisible();
    await page.context().setOffline(false);
    await expect(page.getByTestId("close-offline")).toBeHidden({ timeout: 10_000 });
    await expect(page.getByTestId("close-submit")).toBeEnabled();

    // 390 px and 1024 px reflow with no horizontal overflow and 44 px primary controls.
    for (const width of [1024, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/close?date=${DATE}`);
      await expect(page.getByTestId("close")).toHaveAttribute("data-hydrated", "true");
      await expect(page.getByTestId("close-summary")).toBeVisible({ timeout: 30_000 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
      const submitBox = await page.getByTestId("close-submit").boundingBox();
      expect(submitBox?.height ?? 0).toBeGreaterThanOrEqual(44);
      const refreshBox = await page.getByTestId("close-refresh").boundingBox();
      expect(refreshBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });

  test("lets the accountant read and export QuickBooks while denying hosts and server", async ({
    browser,
    page,
  }: {
    browser: Browser;
    page: Page;
  }) => {
    const ownerToken = await apiToken(fixtures.EMAILS.ownerA, fixtures.PASSWORDS.ownerA);
    await closeViaApi(ownerToken);

    // Accountant: read-only close, no reopen, QuickBooks export allowed.
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page, fixtures.EMAILS.accountantA, fixtures.PASSWORDS.accountantA, {
      venuePicker: true,
    });
    await page.goto(`/close?date=${DATE}`);
    await expect(page.getByTestId("close")).toHaveAttribute("data-hydrated", "true");
    await expect(page.getByTestId("close-closed")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("close-reopen")).toHaveCount(0);
    await expect(page.getByTestId("close-submit")).toHaveCount(0);
    await expect(page.getByTestId("quickbooks-export")).toBeVisible();
    const exportResponsePromise = page.waitForResponse(
      (response) =>
        response.url().includes(`/close/`) &&
        response.url().endsWith("/export") &&
        response.request().method() === "POST",
    );
    await page.getByTestId("quickbooks-export").click();
    const exportResponse = await exportResponsePromise;
    expect(exportResponse.status()).toBe(200);
    await expect(page.getByTestId("close-notice")).toContainText("Export QuickBooks terminé");
    await expect(page.getByTestId("quickbooks-disconnect")).toHaveCount(0);

    // Host: no access to the close.
    const hostContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const hostPage = await hostContext.newPage();
    try {
      await signIn(hostPage, fixtures.EMAILS.hostA, fixtures.PASSWORDS.hostA, {
        venuePicker: false,
      });
      await hostPage.goto("/close");
      await expect(hostPage.getByTestId("close-permission")).toBeVisible({ timeout: 30_000 });
      await expect(hostPage.getByTestId("close-summary")).toHaveCount(0);
    } finally {
      await hostContext.close();
    }

    const serverContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const serverPage = await serverContext.newPage();
    try {
      await signIn(serverPage, fixtures.EMAILS.serverA, fixtures.PASSWORDS.serverA, {
        venuePicker: false,
      });
      await serverPage.goto("/close");
      await expect(serverPage.getByTestId("close-permission")).toBeVisible({ timeout: 30_000 });
      await expect(serverPage.getByTestId("close-summary")).toHaveCount(0);
    } finally {
      await serverContext.close();
    }
  });
});
