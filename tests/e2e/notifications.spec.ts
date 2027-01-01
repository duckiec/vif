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
  kitchenA: string;
  kitchenManagerA: string;
  mfaA: string;
  ownerB: string;
  multiTenant: string;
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

test.describe("notifications settings UI (STEP-027)", () => {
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
  });

  test.afterAll(async () => {
    if (pool) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("connects/disconnects providers, lists masked recent sends and counts, and reflows at 390 px", async ({
    page,
  }: {
    page: Page;
  }) => {
    const managerToken = await apiLogin(fixtures.EMAILS.managerA, fixtures.PASSWORDS.managerA);
    const guest = await apiCall("POST", `/v1/venues/${fixtures.VENUE_A1}/guests`, {
      token: managerToken,
      payload: {
        name: "E2E Notify",
        phone: "(514) 555-0390",
        email: "e2e.notify@example.test",
        locale: "fr-CA",
        consents: [
          { channel: "email", purpose: "marketing", granted: true, source: "test" },
          { channel: "sms", purpose: "marketing", granted: true, source: "test" },
        ],
      },
    });
    expect(guest.status, JSON.stringify(guest.body)).toBe(201);
    const guestId = String((guest.body.guest as Record<string, unknown>).id);
    const marketing = await apiCall(
      "POST",
      `/v1/venues/${fixtures.VENUE_A1}/notifications/marketing`,
      {
        token: managerToken,
        payload: { guestId, channels: ["email", "sms"] },
      },
    );
    expect(marketing.status, JSON.stringify(marketing.body)).toBe(200);
    expect((marketing.body.sent as unknown[]).length).toBe(2);

    await signInWeb(page, fixtures.EMAILS.managerA, fixtures.PASSWORDS.managerA);
    await page.goto("/settings");
    await expect(page.getByTestId("notifications-panel")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("notifications-status")).toHaveAttribute(
      "data-state",
      "connected",
      { timeout: 20_000 },
    );
    await expect(page.getByTestId("notifications-provider-state-twilio")).toContainText("Connecté");
    await expect(page.getByTestId("notifications-provider-state-postmark")).toContainText(
      "Connecté",
    );
    await expect(page.getByTestId("notifications-recent")).toContainText("Offre marketing");
    await expect(page.getByTestId("notifications-recent")).toContainText("e***@example.test");
    await expect(page.getByTestId("notifications-recent")).toContainText("Livré");
    await expect(page.getByTestId("notifications-alerts-empty")).toContainText(
      "Aucune alerte de livraison.",
    );

    await page.getByTestId("notifications-disconnect-postmark").click();
    await expect(page.getByTestId("notifications-notice")).toContainText(
      "Fournisseur déconnecté.",
      { timeout: 20_000 },
    );
    await expect(page.getByTestId("notifications-provider-state-postmark")).toContainText(
      "Déconnecté",
    );
    await expect(page.getByTestId("notifications-status")).toHaveAttribute("data-state", "warning");
    const tokenAfterDisconnect = (
      await getPool().query(
        `select t.id from integration_oauth_token t
         join integration_connection c on c.id = t.connection_id
         where c.venue_id = $1 and c.provider = 'postmark'`,
        [fixtures.VENUE_A1],
      )
    ).rows;
    expect(tokenAfterDisconnect).toEqual([]);

    await page.getByTestId("notifications-connect-postmark").click();
    await expect(page.getByTestId("notifications-notice")).toContainText("Fournisseur connecté.", {
      timeout: 20_000,
    });
    await expect(page.getByTestId("notifications-status")).toHaveAttribute(
      "data-state",
      "connected",
    );
    const tokenAfterConnect = (
      await getPool().query(
        `select t.token_ciphertext, c.credentials_ref from integration_oauth_token t
         join integration_connection c on c.id = t.connection_id
         where c.venue_id = $1 and c.provider = 'postmark'`,
        [fixtures.VENUE_A1],
      )
    ).rows;
    expect(tokenAfterConnect).toHaveLength(1);
    expect(String(tokenAfterConnect[0]?.token_ciphertext)).toMatch(/^v1\./);
    expect(String(tokenAfterConnect[0]?.token_ciphertext)).not.toContain("pm_sbx_at_");
    expect(String(tokenAfterConnect[0]?.credentials_ref)).toMatch(/^vault:\/\/encrypted\/tok_/);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId("notifications-panel")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);
  });
});
