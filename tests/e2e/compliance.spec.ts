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

test.describe("privacy and compliance (STEP-030)", () => {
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
    // Inactive guest eligible for the 24-month retention job (old creation/activity).
    await getPool().query(
      `insert into guest (id, tenant_id, name, phone, email, created_at, updated_at)
       values ('gst_e2e_tr_compliance', $1, 'E2E Ancien', '(514) 555-0199',
               'e2e.ancien@example.test', '2024-01-01T12:00:00Z', '2024-01-01T12:00:00Z')`,
      [fixtures.TENANT_A],
    );
  });

  test.afterAll(async () => {
    if (pool && fixtures) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("public privacy notice is French-first with EN toggle and 390 px reflow, and settings runs retention with confirmation", async ({
    page,
  }: {
    page: Page;
  }) => {
    // Public privacy notice: FR default, EN toggle without leaving the page, no overflow at 390 px.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/privacy");
    await expect(page.getByTestId("privacy-notice")).toBeVisible({ timeout: 120_000 });
    await expect(page.getByRole("heading", { name: "Politique de confidentialité" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "fr-CA");
    await expect(page.getByTestId("privacy-version")).toContainText("2026-12-31");
    await expect(page.getByTestId("privacy-notice")).toContainText("Élise Bouchard");
    await expect(page.getByTestId("privacy-notice")).toContainText(
      "Les renseignements sur les allergènes sont fournis à titre indicatif",
    );
    await page.getByRole("radio", { name: "EN" }).click();
    await expect(page.getByRole("heading", { name: "Privacy notice" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en-CA");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { name: "Politique de confidentialité" })).toBeVisible({
      timeout: 30_000,
    });
    const privacyOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(privacyOverflow).toBe(false);

    // Manager settings: CompliancePanel shows signed PIA/officer, cancels then confirms retention.
    await signInWebAtVenue(
      page,
      fixtures.EMAILS.ownerA,
      fixtures.PASSWORDS.ownerA,
      "Test Venue A1",
    );
    await page.goto("/settings");
    await expect(page.getByTestId("compliance-panel")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("compliance-pia")).toContainText("Élise Bouchard");
    await expect(page.getByTestId("compliance-pia")).toContainText(/2026/);
    await expect(page.getByTestId("compliance-counts")).toContainText(/1 admissible/);
    await expect(page.getByTestId("compliance-retention")).toContainText(/24 mois/);

    await page.getByTestId("compliance-retention-button").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByTestId("compliance-retention-cancel").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const beforeRun = await getPool().query(
      "select anonymized_at from guest where id = 'gst_e2e_tr_compliance'",
    );
    expect(beforeRun.rows[0]?.anonymized_at).toBeNull();

    await page.getByTestId("compliance-retention-button").click();
    await page.getByTestId("compliance-retention-confirm").click();
    await expect(page.getByTestId("compliance-notice")).toContainText("Rétention terminée", {
      timeout: 30_000,
    });
    const afterRun = await getPool().query(
      "select name, anonymized_at from guest where id = 'gst_e2e_tr_compliance'",
    );
    expect(afterRun.rows[0]).toMatchObject({ name: "Invité anonymisé" });
    expect(afterRun.rows[0]?.anonymized_at).not.toBeNull();
  });
});
