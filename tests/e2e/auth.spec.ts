import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, type Page, test } from "@playwright/test";

interface TestPool {
  query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }>;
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
  MFA_SECRET: string;
  currentTotp(secret?: string): string;
  installFixtures(pool: TestPool): Promise<void>;
  cleanupFixtures(pool: TestPool): Promise<void>;
}

let pool: TestPool | undefined;
let fixtures: FixturesModule;

async function loadDist(relativePath: string): Promise<Record<string, unknown>> {
  return (await import(pathToFileURL(join(process.cwd(), relativePath)).href)) as Record<
    string,
    unknown
  >;
}

test.describe("auth, tenancy, and RBAC (STEP-005)", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(120_000);

  test.beforeAll(async () => {
    const db = await loadDist("packages/db/dist/index.js");
    const fixturesModule = (await loadDist(
      "tests/integration/auth-fixtures.mjs",
    )) as unknown as FixturesModule;
    fixtures = fixturesModule;

    const loadRootEnv = db.loadRootEnv as () => void;
    const resolveDatabaseConfig = db.resolveDatabaseConfig as () => unknown;
    const createPool = db.createPool as (config: unknown) => TestPool;
    const createDb = db.createDb as (databasePool: TestPool) => unknown;
    const runMigrations = db.runMigrations as (database: unknown) => Promise<void>;

    loadRootEnv();
    pool = createPool(resolveDatabaseConfig());
    await runMigrations(createDb(pool));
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

  async function signIn(page: Page, email: string, password: string) {
    await page.goto("/login");
    await page.getByLabel("Courriel").fill(email);
    await page.getByLabel("Mot de passe").fill(password);
    await page.getByRole("button", { name: "Se connecter" }).click();
  }

  test("login is French-first, announces errors, switches to English without reload, and fits 390 px", async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "fr-CA");
    await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible();

    const emailInput = page.getByLabel("Courriel");
    const passwordInput = page.getByLabel("Mot de passe");
    const submit = page.getByRole("button", { name: "Se connecter" });
    await expect(emailInput).toHaveAttribute("autocomplete", "username");
    await expect(passwordInput).toHaveAttribute("autocomplete", "current-password");
    await expect(passwordInput).toHaveAttribute("type", "password");

    for (const control of [emailInput, passwordInput, submit]) {
      const box = await control.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);

    // Wrong password and unknown email produce the same generic, announced error.
    await signIn(page, fixtures.EMAILS.hostA, "not-the-right-password");
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "Le nom d’utilisateur, le courriel ou le mot de passe est incorrect." }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);

    await signIn(page, "ghost@test.vif.example", "not-the-right-password");
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "Le nom d’utilisateur, le courriel ou le mot de passe est incorrect." }),
    ).toBeVisible();

    // FR -> EN without a reload: the window marker survives.
    await page.evaluate(() => {
      (window as unknown as { __vifMarker?: string }).__vifMarker = "kept";
    });
    await page.getByRole("radio", { name: "EN" }).click();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en-CA");
    const marker = await page.evaluate(
      () => (window as unknown as { __vifMarker?: string }).__vifMarker,
    );
    expect(marker).toBe("kept");

    await page.reload();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    const localeCookie = (await context.cookies()).find((cookie) => cookie.name === "vif_locale");
    expect(localeCookie?.value).toBe("en-CA");

    await context.close();
  });

  test("a server signs in without MFA, sees the shell, and signing out revokes access", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page, fixtures.EMAILS.serverA, fixtures.PASSWORDS.serverA);
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { name: "Tableau de bord" })).toBeVisible();
    await expect(page.getByText("Server A").first()).toBeVisible();
    await expect(page.getByText("Test Venue A1").first()).toBeVisible();

    const sessionCookie = (await page.context().cookies()).find(
      (cookie) => cookie.name === "vif_session",
    );
    expect(sessionCookie?.httpOnly).toBe(true);
    expect(sessionCookie?.sameSite).toBe("Lax");

    // Servers cannot manage staff: the UI explains the lock instead of failing silently.
    await page.goto("/settings/staff");
    await expect(page.getByRole("heading", { name: "Accès réservé" })).toBeVisible();

    await page.getByRole("button", { name: "Se déconnecter" }).click();
    await expect(page).toHaveURL(/\/login$/);
    const afterLogout = (await page.context().cookies()).find(
      (cookie) => cookie.name === "vif_session",
    );
    expect(afterLogout).toBeUndefined();

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("an MFA-enabled user must verify a TOTP code before any session exists", async ({
    page,
  }) => {
    await signIn(page, fixtures.EMAILS.mfaA, fixtures.PASSWORDS.mfaA);
    await expect(page.getByRole("heading", { name: "Vérification en deux étapes" })).toBeVisible();

    const cookiesDuringChallenge = await page.context().cookies();
    expect(cookiesDuringChallenge.find((cookie) => cookie.name === "vif_session")).toBeUndefined();

    const codeInput = page.locator("#mfa-code");
    const wrongCode = fixtures.currentTotp() === "000000" ? "111111" : "000000";
    await codeInput.fill(wrongCode);
    await page.getByRole("button", { name: "Vérifier" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Le code est incorrect." }),
    ).toBeVisible();

    // Paste/fill of a complete 6-digit code works in the cell input.
    await codeInput.fill(fixtures.currentTotp());
    await page.getByRole("button", { name: "Vérifier" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { name: "Tableau de bord" })).toBeVisible();
    await expect(page.getByText("MFA Host A").first()).toBeVisible();
    await expect(page.getByText("Hôte").first()).toBeVisible();
  });

  test("owner picks a venue, invites staff, the invite is single-use, and roles can be reassigned", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page, fixtures.EMAILS.ownerA, fixtures.PASSWORDS.ownerA);

    await expect(page.getByRole("heading", { name: "Choisir l’établissement" })).toBeVisible();
    await page.getByRole("button", { name: "Continuer" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText("Owner A").first()).toBeVisible();
    await expect(page.getByText("Propriétaire").first()).toBeVisible();

    await page.goto("/settings/staff");
    await expect(page.getByRole("heading", { name: "Personnel et rôles" })).toBeVisible();

    // Owners can assign every role, including owner.
    await page.getByRole("combobox", { name: "Rôle", exact: true }).click();
    await expect(page.getByRole("option", { name: "Propriétaire" })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByLabel("Nom", { exact: true }).fill("Invité E2E");
    await page.getByLabel("Courriel", { exact: true }).fill("invite-e2e@test.vif.example");
    await page.getByRole("combobox", { name: "Rôle", exact: true }).click();
    await page.getByRole("option", { name: "Hôte", exact: true }).click();
    await page.getByRole("combobox", { name: "Établissement", exact: true }).click();
    await page.getByRole("option", { name: "Test Venue A1", exact: true }).click();
    await page.getByRole("button", { name: "Créer l’invitation" }).click();

    await expect(page.getByRole("status")).toContainText("Invitation créée.");
    const inviteUrl = await page.getByLabel("Lien d’invitation").inputValue();
    expect(inviteUrl).toContain("/invite/");
    const invitePath = new URL(inviteUrl).pathname;

    // Open the invite link: accept it and get signed in as the new host.
    await page.goto(invitePath);
    await expect(page.getByRole("heading", { name: "Accepter l’invitation" })).toBeVisible();
    await expect(page.getByText("invite-e2e@test.vif.example").first()).toBeVisible();
    await expect(page.getByText("Test Venue A1").first()).toBeVisible();
    await page.getByLabel("Nom complet").fill("Invité E2E");
    await page.getByLabel("Mot de passe").fill("Invite-E2E-Pass-2026!");
    await page.getByRole("button", { name: "Créer mon compte" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText("Invité E2E").first()).toBeVisible();
    await expect(page.getByText("Hôte").first()).toBeVisible();

    // Sign out, then reopening the single-use link shows the used state.
    await page.getByRole("button", { name: "Se déconnecter" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto(invitePath);
    await expect(page.getByRole("heading", { name: "Invitation déjà utilisée" })).toBeVisible();

    // Owner signs back in and reassigns the new member's role.
    await signIn(page, fixtures.EMAILS.ownerA, fixtures.PASSWORDS.ownerA);
    await page.getByRole("button", { name: "Continuer" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/settings/staff");

    await page.getByRole("combobox", { name: "Rôle de Invité E2E" }).click();
    await page.getByRole("option", { name: "Serveur", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Rôle mis à jour.");
    await page.reload();
    await expect(page.getByRole("combobox", { name: "Rôle de Invité E2E" })).toContainText(
      "Serveur",
    );
  });

  test("a manager cannot grant the owner role from the staff console", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page, fixtures.EMAILS.managerA, fixtures.PASSWORDS.managerA);
    await page.getByRole("button", { name: "Continuer" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto("/settings/staff");
    await expect(page.getByRole("heading", { name: "Personnel et rôles" })).toBeVisible();

    await page.getByRole("combobox", { name: "Rôle", exact: true }).click();
    await expect(page.getByRole("option", { name: "Propriétaire" })).toHaveCount(0);
    await expect(page.getByRole("option", { name: "Gérant" })).toBeVisible();
    await page.keyboard.press("Escape");

    // The owner row is locked with an explanation instead of an editable select.
    await expect(page.getByRole("combobox", { name: "Rôle de Owner A" })).toHaveCount(0);
    await expect(
      page.getByText("Seul un propriétaire peut gérer les propriétaires."),
    ).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Rôle de Host A" })).toBeVisible();
  });
});
