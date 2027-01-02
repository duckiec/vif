// Pilot service smoke covering the bundled pilot readiness package:
// STEP-035 shadow/Gate A, STEP-036 go-live, STEP-037 live week 1,
// STEP-038 live week 2 evaluation, STEP-039 scale memo, STEP-040 backlog.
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
  accountantA: string;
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
const TABLET_URL = "http://localhost:8081";
const KDS_URL = "http://localhost:5174";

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

test.describe("pilot smoke: service readiness (STEP-035..STEP-040)", () => {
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
  });

  test.afterAll(async () => {
    if (pool && fixtures) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("pilot smoke: API health and public status/support surfaces respond", async ({
    page,
  }: {
    page: Page;
  }) => {
    const health = await fetch(`${API_URL}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ status: "ok" });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/status");
    await expect(page.getByTestId("status-page")).toBeVisible({ timeout: 120_000 });
    await expect(page.getByTestId("status-overall")).toHaveAttribute("data-status", /.+/, {
      timeout: 30_000,
    });
    await expect(page.getByTestId("status-support-link")).toHaveAttribute("href", "/support");

    await page.goto("/support");
    await expect(page.getByTestId("support-runbook")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("support-status-link")).toHaveAttribute("href", "/status");
  });

  test("pilot smoke: owner signs in, sees dashboard, and opens observability", async ({
    page,
  }: {
    page: Page;
  }) => {
    await signInWebAtVenue(
      page,
      fixtures.EMAILS.ownerA,
      fixtures.PASSWORDS.ownerA,
      "Test Venue A1",
    );
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/observability");
    await expect(page.getByTestId("observability-dashboard")).toBeVisible({ timeout: 30_000 });
    for (const component of ["api", "sync", "kds", "payments", "hub"]) {
      await expect(page.getByTestId(`health-card-${component}`)).toBeVisible();
    }
    await expect(page.getByTestId("observability-support-link")).toHaveAttribute(
      "href",
      "/support",
    );
    await expect(page.getByTestId("observability-status-link")).toHaveAttribute("href", "/status");
  });

  test("pilot smoke: tablet host board and KDS surfaces are reachable", async () => {
    const tablet = await fetch(TABLET_URL);
    expect(tablet.status).toBe(200);
    expect((await tablet.text()).toLowerCase()).toContain("<!doctype html");

    const kds = await fetch(KDS_URL);
    expect(kds.status).toBe(200);
    expect((await kds.text()).toLowerCase()).toContain("<!doctype html");
  });
});
