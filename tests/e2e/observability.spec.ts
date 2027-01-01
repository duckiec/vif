import { readFile } from "node:fs/promises";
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

test.describe("observability and support tooling (STEP-033)", () => {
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
    await getPool().query(
      `insert into ops_hub_heartbeat
         (id, tenant_id, venue_id, instance_id, instance_name, version, status, sync_lag_ms,
          checks, reported_at, last_seen_at, created_at, updated_at)
       values ('hubh_e2e_obs', $1, $2, 'hub_e2e', 'Hub E2E', '0.1.0', 'degraded', 500,
               '{"database":"up","printer":"offline"}'::jsonb,
               now() - interval '5 minutes', now() - interval '5 minutes', now(), now())`,
      [fixtures.TENANT_A, fixtures.VENUE_A1],
    );
  });

  test.afterAll(async () => {
    if (pool && fixtures) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("public status page is French-first, bilingual, reflows at 390 px, and links the support runbook", async ({
    page,
  }: {
    page: Page;
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/status");
    await expect(page.getByTestId("status-page")).toBeVisible({ timeout: 120_000 });
    await expect(page.getByRole("heading", { name: "État du service Vif" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "fr-CA");
    for (const component of ["api", "sync", "kds", "payments", "hub"]) {
      await expect(page.getByTestId(`status-component-${component}`)).toBeVisible();
    }
    await expect(page.getByTestId("status-overall")).toHaveAttribute("data-status", /.+/);
    await expect(page.getByTestId("status-support-link")).toHaveAttribute("href", "/support");

    await page.getByRole("radio", { name: "EN" }).click();
    await expect(page.getByRole("heading", { name: "Vif service status" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en-CA");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/status");
    await expect(page.getByRole("heading", { name: "État du service Vif" })).toBeVisible({
      timeout: 30_000,
    });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);
  });

  test("manager dashboard shows five health cards, evaluates an alert, exports a redacted bundle, and links support", async ({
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
    await page.goto("/observability");
    await expect(page.getByTestId("observability-dashboard")).toBeVisible({ timeout: 30_000 });
    for (const component of ["api", "sync", "kds", "payments", "hub"]) {
      await expect(page.getByTestId(`health-card-${component}`)).toBeVisible();
    }
    await expect(page.getByTestId("health-card-hub")).toHaveAttribute("data-health", "down");
    await expect(page.getByTestId("observability-alert-hub_offline")).toBeVisible();
    await expect(page.getByTestId("observability-support-link")).toHaveAttribute(
      "href",
      "/support",
    );
    await expect(page.getByTestId("observability-status-link")).toHaveAttribute("href", "/status");

    await page.getByTestId("observability-evaluate-alerts").click();
    await expect(page.getByTestId("observability-notice")).toContainText("1 alerte", {
      timeout: 30_000,
    });

    const downloadPromise = page.waitForEvent("download");
    await page.getByTestId("observability-export-bundle").click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^vif-log-bundle-.*\.json$/);
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const raw = await readFile(downloadPath ?? "", "utf8");
    const bundle = JSON.parse(raw) as {
      bundleVersion?: number;
      policy?: string;
      redaction?: { secrets?: boolean; pii?: boolean };
      logs?: unknown[];
    };
    expect(bundle.bundleVersion).toBe(1);
    expect(bundle.policy).toBe("vif-log-bundle-v1");
    expect(bundle.redaction).toMatchObject({ secrets: true, pii: true });
    expect(Array.isArray(bundle.logs)).toBe(true);
    expect(raw).not.toContain("owner-a@test.vif.example");
    expect(raw).not.toContain(fixtures.PASSWORDS.ownerA);

    await page.getByTestId("observability-support-link").click();
    await expect(page.getByTestId("support-runbook")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Guide de soutien Vif" })).toBeVisible();
    await expect(page.getByTestId("support-status-link")).toHaveAttribute("href", "/status");
  });
});
