import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, type Page, test } from "@playwright/test";

interface TestPool {
  query(text: string, values?: unknown[]): Promise<{ rows: unknown[]; rowCount?: number | null }>;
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
const WEB_URL = "http://localhost:3000";
const TENANT = "tst_ten_a";
const VENUE = "tst_ven_a1";

let pool: TestPool | undefined;
let fixtures: FixturesModule;
let dbModule: DbModule;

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

async function createGuest(
  token: string,
  payload: Record<string, unknown>,
): Promise<{ id: string; name: string }> {
  const response = await apiCall("POST", `/v1/venues/${VENUE}/guests`, { token, payload });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return (response.body as { guest: { id: string; name: string } }).guest;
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

async function openGuestsPage(page: Page): Promise<void> {
  await page.goto("/guests");
  await expect(page.getByRole("heading", { level: 1, name: "Clients" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByTestId("guest-crm")).toBeVisible({ timeout: 20_000 });
}

test.describe("guest CRM and merge (STEP-011)", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(240_000);

  test.beforeAll(async () => {
    dbModule = (await loadDist("packages/db/dist/index.js")) as unknown as DbModule;
    fixtures = (await loadDist("tests/integration/auth-fixtures.mjs")) as unknown as FixturesModule;
    dbModule.loadRootEnv();
    pool = (dbModule.createPool as (config: unknown) => TestPool)(
      (dbModule.resolveDatabaseConfig as () => unknown)(),
    );
    await dbModule.runMigrations((dbModule.createDb as (databasePool: TestPool) => unknown)(pool));
  });

  test.beforeEach(async () => {
    await fixtures.installFixtures(pool as TestPool);
  });

  test.afterAll(async () => {
    if (pool) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("manager sees VIP/allergy context, withdraws SMS consent immediately, exports JSON/CSV, and detects duplicate creation", async ({
    page,
  }: {
    page: Page;
  }) => {
    const managerToken = await apiLogin(fixtures.EMAILS.managerA, fixtures.PASSWORDS.managerA);
    const guest = await createGuest(managerToken, {
      name: "Camille Tremblay",
      phone: "(514) 555-0901",
      email: "camille.e2e@example.test",
      notes: "Préfère la fenêtre et les tables calmes.",
      vip: true,
      tags: ["VIP", "fenêtre"],
      allergies: [{ allergen: "crustaceans", severity: "severe", notes: "Sans contact" }],
      consents: [
        { channel: "sms", purpose: "marketing", granted: true, source: "web" },
        { channel: "email", purpose: "marketing", granted: false, source: "web" },
      ],
    });

    await signInAsOwner(page);
    await openGuestsPage(page);

    const search = page.getByTestId("guest-search-input");
    await search.fill("5145550901");
    const row = page.getByTestId(`guest-row-${guest.id}`);
    await expect(row).toBeVisible({ timeout: 15_000 });
    await row.click();

    const card = page.getByTestId("guest-card");
    await expect(card).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("guest-card-name")).toHaveText("Camille Tremblay");
    await expect(page.getByTestId("guest-vip-badge")).toContainText("VIP");
    await expect(page.getByTestId("guest-card")).toHaveAttribute("data-vip", "true");
    const allergyBanner = page.getByTestId("guest-allergy-crustaceans");
    await expect(allergyBanner).toBeVisible();
    await expect(allergyBanner).toContainText("Allergie : Crustacés — Sévère");
    await expect(allergyBanner).toHaveAttribute("data-severity", "severe");
    await expect(allergyBanner).toHaveClass(/bg-amber-soft/);
    await expect(allergyBanner).toHaveClass(/border-amber/);

    const hud = page.getByTestId("guest-hud");
    await expect(hud).toBeVisible();
    await expect(hud).toHaveAttribute("data-expanded", "true");
    await expect(page.getByTestId("guest-hud-name")).toHaveText("Camille Tremblay");
    await expect(page.getByTestId("guest-hud-vip")).toContainText("VIP");
    const hudAllergy = page.getByTestId("guest-hud-allergy-crustaceans");
    await expect(hudAllergy).toBeVisible();
    await expect(hudAllergy).toContainText("Crustacés");
    await expect(hudAllergy).toContainText("Sévère");
    await expect(hudAllergy).toHaveClass(/bg-amber-soft/);
    await expect(hudAllergy).toHaveClass(/border-amber/);
    await expect(page.getByTestId("guest-hud-consent")).toContainText("Marketing bloqué");
    await expect(page.getByTestId("guest-hud-edit")).toBeVisible();
    await expect(page.getByTestId("guest-hud-merge")).toBeVisible();
    await expect(page.getByTestId("guest-hud-export")).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const hudBox = await hud.boundingBox();
    expect(hudBox).not.toBeNull();
    expect((hudBox?.y ?? 9999) + (hudBox?.height ?? 0)).toBeLessThanOrEqual(900);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByTestId("guest-hud-toggle").click();
    await expect(hud).toHaveAttribute("data-expanded", "false");
    await expect(page.getByTestId("guest-hud-allergy-summary")).toContainText("Crustacés");
    await page.getByTestId("guest-hud-toggle").click();
    await expect(hud).toHaveAttribute("data-expanded", "true");

    const smsMarketing = page.getByRole("switch", { name: "SMS · Marketing" });
    await expect(smsMarketing).toHaveAttribute("aria-checked", "true");
    await smsMarketing.click();
    await expect(page.getByTestId("guest-notice")).toContainText("Consentement mis à jour.");
    await expect(smsMarketing).toHaveAttribute("aria-checked", "false");
    const smsConsentCard = page.getByTestId("consent-sms-marketing");
    await expect(smsConsentCard).toContainText("Marketing bloqué");
    await expect(page.getByTestId("consent-log-entry")).toHaveCount(3);
    await expect(page.getByTestId("consent-log-entry").first()).toContainText("Retiré");
    await expect(page.getByTestId("consent-log-entry").first()).toContainText("staff");

    const consentRows = (
      await (pool as TestPool).query(
        `select channel, purpose, granted, source
         from guest_consent where guest_id = $1 and channel = 'sms' and purpose = 'marketing'
         order by created_at asc, id asc`,
        [guest.id],
      )
    ).rows as Array<Record<string, unknown>>;
    expect(consentRows).toHaveLength(2);
    expect(consentRows[1]).toMatchObject({ granted: false, source: "staff" });

    await page.getByTestId("guest-export-button").click();
    const exportDialog = page.getByTestId("guest-export-dialog");
    await expect(exportDialog).toBeVisible({ timeout: 15_000 });
    await expect(exportDialog).toContainText("Export prêt.");
    const jsonLink = page.getByTestId("guest-export-json-link");
    const csvLink = page.getByTestId("guest-export-csv-link");
    const jsonHref = await jsonLink.getAttribute("href");
    const csvHref = await csvLink.getAttribute("href");
    expect(jsonHref).toMatch(/^\/api\/public\/guests\/exports\/[a-f0-9]+\?format=json$/);
    expect(csvHref).toMatch(/^\/api\/public\/guests\/exports\/[a-f0-9]+\?format=csv$/);
    if (!jsonHref || !csvHref) {
      throw new Error("Export links are missing");
    }

    const jsonResponse = await page.request.get(`${WEB_URL}${jsonHref}`);
    expect(jsonResponse.status()).toBe(200);
    const exportJson = (await jsonResponse.json()) as Record<string, unknown>;
    expect(exportJson).toMatchObject({
      schemaVersion: 1,
      guest: {
        id: guest.id,
        name: "Camille Tremblay",
        phone: "+15145550901",
        email: "camille.e2e@example.test",
        vip: true,
      },
      allergies: [expect.objectContaining({ allergen: "crustaceans", severity: "severe" })],
    });
    const csvResponse = await page.request.get(`${WEB_URL}${csvHref}`);
    expect(csvResponse.status()).toBe(200);
    expect(csvResponse.headers()["content-type"]).toContain("text/csv");
    const csvText = await csvResponse.text();
    expect(csvText.split("\n")[0]).toContain("record_type,record_id");
    expect(csvText).toContain(`guest,${guest.id},Camille Tremblay`);
    expect(csvText).toContain("consent,");
    await exportDialog.getByRole("button", { name: "Fermer" }).click();
    await expect(exportDialog).toBeHidden();

    // Duplicate detection on create offers "Ouvrir le profil" and "Fusionner".
    await page.getByTestId("guest-create-button").click();
    const createDialog = page.getByTestId("guest-create-dialog");
    await expect(createDialog).toBeVisible();
    await page.getByTestId("guest-create-name").fill("Camille Doublon");
    await page.getByTestId("guest-create-phone").fill("514 555 0901");
    await page.getByTestId("guest-create-email").fill("camille.e2e@example.test");
    await page.getByTestId("guest-create-submit").click();
    const duplicateState = page.getByTestId("guest-duplicate-state");
    await expect(duplicateState).toBeVisible({ timeout: 15_000 });
    await expect(duplicateState).toContainText("Un invité similaire existe.");
    await expect(duplicateState).toContainText("Camille Tremblay");
    await expect(duplicateState.getByRole("button", { name: "Ouvrir le profil" })).toBeVisible();
    await expect(duplicateState.getByRole("button", { name: "Fusionner" })).toBeVisible();
    await createDialog.getByRole("button", { name: "Annuler" }).click();
    await expect(createDialog).toBeHidden();

    const auditRows = (
      await (pool as TestPool).query(
        "select count(*)::int as count from audit_event where entity_id = $1 and action = 'guest.exported'",
        [guest.id],
      )
    ).rows as Array<{ count: number }>;
    expect(auditRows[0]?.count).toBeGreaterThanOrEqual(1);
  });

  test("merges duplicate guests side-by-side with primary choice, field override, consent preserved, and duplicate anonymized", async ({
    page,
  }: {
    page: Page;
  }) => {
    const managerToken = await apiLogin(fixtures.EMAILS.managerA, fixtures.PASSWORDS.managerA);
    const primary = await createGuest(managerToken, {
      name: "Camille Tremblay",
      phone: "(514) 555-0911",
      email: "camille.primary.e2e@example.test",
      notes: "Préfère la fenêtre",
      tags: ["fenêtre"],
      allergies: [{ allergen: "milk", severity: "mild" }],
      consents: [{ channel: "email", purpose: "marketing", granted: true, source: "web" }],
    });
    const duplicate = await createGuest(managerToken, {
      name: "Camille Tremblay Bouchard",
      phone: "5145550912",
      email: "camille.duplicate.e2e@example.test",
      locale: "fr-CA",
      vip: true,
      notes: "Anniversaire en avril",
      tags: ["vip", "anniversaire"],
      allergies: [
        { allergen: "milk", severity: "severe", notes: "Sans contact" },
        { allergen: "crustaceans", severity: "severe" },
      ],
      consents: [{ channel: "sms", purpose: "marketing", granted: true, source: "web" }],
    });

    await (pool as TestPool).query("update guest set visits = 4, no_show_count = 1 where id = $1", [
      primary.id,
    ]);
    await (pool as TestPool).query("update guest set visits = 7, no_show_count = 2 where id = $1", [
      duplicate.id,
    ]);
    await (pool as TestPool).query(
      `insert into reservation
         (id, tenant_id, venue_id, guest_id, party_size, start_at, duration_min, status, source, notes)
       values ('res_e2e_guest_merge', $1, $2, $3, 4, '2027-02-15T23:00:00Z', 105, 'completed', 'phone', 'Réservation doublon')`,
      [TENANT, VENUE, primary.id],
    );

    await signInAsOwner(page);
    await openGuestsPage(page);

    const search = page.getByTestId("guest-search-input");
    await search.fill("5145550911");
    const primaryRow = page.getByTestId(`guest-row-${primary.id}`);
    await expect(primaryRow).toBeVisible({ timeout: 15_000 });
    await primaryRow.click();
    await expect(page.getByTestId("guest-card-name")).toHaveText("Camille Tremblay");

    await page.getByTestId("guest-merge-button").click();
    const dialog = page.getByTestId("guest-merge-dialog");
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    const candidate = page.getByTestId(`guest-merge-candidate-${duplicate.id}`);
    await expect(candidate).toBeVisible({ timeout: 15_000 });
    await candidate.click();

    const primaryColumn = page.getByTestId("guest-merge-column-primary");
    const duplicateColumn = page.getByTestId("guest-merge-column-duplicate");
    await expect(primaryColumn).toContainText("Camille Tremblay");
    await expect(duplicateColumn).toContainText("Camille Tremblay Bouchard");
    await expect(dialog).toContainText("11");

    // Choose the duplicate as the surviving primary profile.
    await duplicateColumn.getByRole("button", { name: "Choisir comme principal" }).click();
    await expect(primaryColumn).toContainText("Camille Tremblay Bouchard");
    await expect(duplicateColumn).toContainText("Camille Tremblay");

    // Choose the duplicate's phone and notes on a per-field basis.
    await page.getByTestId("guest-merge-field-phone-duplicate").click();
    await page.getByTestId("guest-merge-field-notes-duplicate").click();
    await page.getByTestId("guest-merge-confirm").click();
    await expect(page.getByTestId("guest-notice")).toContainText(
      "Profils fusionnés. Le doublon a été anonymisé.",
      { timeout: 15_000 },
    );
    await expect(dialog).toBeHidden();

    await expect(page.getByTestId("guest-card-name")).toHaveText("Camille Tremblay Bouchard");
    await expect(page.getByTestId("guest-card")).toContainText("11 visites");
    await expect(page.getByTestId("guest-card")).toContainText("+15145550911");
    await expect(page.getByTestId("guest-card")).toContainText("Préfère la fenêtre");
    const crustaceans = page.getByTestId("guest-allergy-crustaceans");
    await expect(crustaceans).toContainText("Crustacés — Sévère");
    await expect(crustaceans).toHaveClass(/border-amber/);
    const milk = page.getByTestId("guest-allergy-milk");
    await expect(milk).toContainText("Sans contact");
    await expect(page.getByTestId("guest-card")).toContainText("VIP");
    await expect(page.getByTestId("consent-log-entry")).toHaveCount(2);

    await search.fill("camille");
    await expect(page.getByTestId(`guest-row-${duplicate.id}`)).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId(`guest-row-${primary.id}`)).toHaveCount(0);
    const listRows = page.locator('[data-testid^="guest-row-"]');
    await expect(listRows).toHaveCount(1);

    const guestRows = (
      await (pool as TestPool).query(
        `select id, name, phone, email, notes, vip, visits, no_show_count, merged_into_id,
                anonymized_at, deleted_at
         from guest where id = any($1::text[]) order by id`,
        [[primary.id, duplicate.id]],
      )
    ).rows as Array<Record<string, unknown>>;
    const surviving = guestRows.find((entry) => entry.id === duplicate.id) ?? {};
    const anonymized = guestRows.find((entry) => entry.id === primary.id) ?? {};
    expect(surviving).toMatchObject({
      name: "Camille Tremblay Bouchard",
      phone: "+15145550911",
      email: "camille.duplicate.e2e@example.test",
      notes: "Préfère la fenêtre",
      vip: true,
      visits: 11,
      no_show_count: 3,
      merged_into_id: null,
    });
    expect(anonymized).toMatchObject({
      name: "Invité anonymisé",
      phone: null,
      email: null,
      merged_into_id: duplicate.id,
    });
    expect(anonymized.anonymized_at).toBeTruthy();
    expect(anonymized.deleted_at).toBeTruthy();

    const reservationRows = (
      await (pool as TestPool).query(
        "select guest_id from reservation where id = 'res_e2e_guest_merge'",
      )
    ).rows as Array<{ guest_id: string }>;
    expect(reservationRows[0]?.guest_id).toBe(duplicate.id);
    const consentRows = (
      await (pool as TestPool).query(
        "select channel, purpose, granted from guest_consent where guest_id = $1 order by channel",
        [duplicate.id],
      )
    ).rows as Array<Record<string, unknown>>;
    expect(consentRows).toEqual([
      { channel: "email", purpose: "marketing", granted: true },
      { channel: "sms", purpose: "marketing", granted: true },
    ]);
    const auditRows = (
      await (pool as TestPool).query(
        "select before, after from audit_event where entity_id = $1 and action = 'guest.merged'",
        [duplicate.id],
      )
    ).rows as Array<{ before: Record<string, unknown>; after: Record<string, unknown> }>;
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]).toMatchObject({
      before: {
        primaryId: duplicate.id,
        duplicateId: primary.id,
        primaryVisits: 7,
        duplicateVisits: 4,
      },
      after: expect.objectContaining({
        primaryId: duplicate.id,
        duplicateId: primary.id,
        duplicateAnonymized: true,
        reservationsTransferred: 1,
      }),
    });
  });
});
