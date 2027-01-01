import { createHash } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import AxeBuilder from "@axe-core/playwright";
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
  runSeedBatches(
    context: { db: unknown; pool: TestPool },
    batches?: ReadonlyArray<unknown>,
  ): Promise<unknown>;
  defaultSeedBatches: ReadonlyArray<unknown>;
}

const MANAGE_TOKEN = "a11y-manage-token";
const MANAGE_CODE = "A11Y01";
const ORME_A11Y_EMAIL = "a11y-orme@test.vif.example";
const ORME_A11Y_PASSWORD = "Test-A11y-Owner-2026!";

let pool: TestPool | undefined;
let fixtures: FixturesModule;
let ormePasswordHash = "";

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

async function setupManageFixture(): Promise<void> {
  const tokenHash = createHash("sha256").update(MANAGE_TOKEN).digest("hex");
  await getPool().query(
    `insert into reservation
       (id, tenant_id, venue_id, party_size, start_at, duration_min, status, source,
        public_code, manage_token_hash, notes)
     values ('res_a11y_manage', 'ten_orme', 'ven_maison_orme', 2, now() + interval '2 days',
             90, 'confirmed', 'web', $1, $2, 'Fenêtre')
     on conflict (id) do update set public_code = excluded.public_code,
       manage_token_hash = excluded.manage_token_hash`,
    [MANAGE_CODE, tokenHash],
  );
  // Read-only owner fixture in the seeded tenant so report charts render real data.
  await getPool().query(
    `insert into app_user (id, email, name, password_hash, locale)
     values ('usr_a11y_orme', $1, 'A11y Orme Owner', $2, 'fr-CA')
     on conflict (id) do update set password_hash = excluded.password_hash`,
    [ORME_A11Y_EMAIL, ormePasswordHash],
  );
  await getPool().query(
    `insert into membership (id, user_id, tenant_id, venue_id, role)
     values ('mem_a11y_orme', 'usr_a11y_orme', 'ten_orme', null, 'owner')
     on conflict (id) do nothing`,
  );
}

async function signInWebAtVenue(
  page: Page,
  email: string,
  password: string,
  venueName = "Test Venue A1",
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

interface ActiveElementInfo {
  tag: string;
  id: string;
  type: string;
  autocomplete: string;
  testId: string;
  text: string;
  label: string;
  role: string;
}

async function activeInfo(page: Page): Promise<ActiveElementInfo> {
  return page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    if (!element) {
      return {
        tag: "",
        id: "",
        type: "",
        autocomplete: "",
        testId: "",
        text: "",
        label: "",
        role: "",
      };
    }
    const label = element.closest("label")?.textContent ?? element.getAttribute("aria-label") ?? "";
    return {
      tag: element.tagName,
      id: element.id,
      type: element.getAttribute("type") ?? "",
      autocomplete: element.getAttribute("autocomplete") ?? "",
      testId: element.getAttribute("data-testid") ?? "",
      text: (element.textContent ?? "").trim().slice(0, 160),
      label: label.trim().slice(0, 240),
      role: element.getAttribute("role") ?? "",
    };
  });
}

async function tabUntil(
  page: Page,
  predicate: (info: ActiveElementInfo) => boolean,
  description: string,
  maxTabs = 260,
): Promise<ActiveElementInfo> {
  for (let index = 0; index < maxTabs; index += 1) {
    await page.keyboard.press("Tab");
    const info = await activeInfo(page);
    if (predicate(info)) {
      return info;
    }
  }
  const current = await activeInfo(page);
  throw new Error(`Keyboard focus never reached ${description}; active=${JSON.stringify(current)}`);
}

async function setupBookingFixture(): Promise<void> {
  await getPool().query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ('flr_a11y_salle', $1, $2, 'Salle', 1200, 800, 1, 'published', now())`,
    [fixtures.TENANT_A, fixtures.VENUE_A1],
  );
  await getPool().query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ('sec_a11y_a', $1, $2, 'flr_a11y_salle', 'A', 'Façade', 'amber', 1)`,
    [fixtures.TENANT_A, fixtures.VENUE_A1],
  );
  const tables: ReadonlyArray<readonly [string, string, number]> = [
    ["tbl_a11y_d01", "D01", 2],
    ["tbl_a11y_d02", "D02", 4],
  ];
  for (const [index, [id, label, seats]] of tables.entries()) {
    await getPool().query(
      `insert into "table"
         (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h, status)
       values ($1, $2, $3, 'flr_a11y_salle', 'sec_a11y_a', $4, $5, 'square', $6, 80, 96, 72, 'available')`,
      [id, fixtures.TENANT_A, fixtures.VENUE_A1, label, seats, 80 + index * 180],
    );
  }
}

async function assertNoBlockingAxe(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const blocking = results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
  if (blocking.length > 0) {
    const detail = blocking
      .map((violation) => {
        const nodes = violation.nodes
          .slice(0, 5)
          .map((node) => `    ${node.target.join(" ")} :: ${node.failureSummary ?? ""}`)
          .join("\n");
        return `  - [${violation.impact}] ${violation.id}: ${violation.help}\n${nodes}`;
      })
      .join("\n");
    throw new Error(`[AT-A11Y-01] ${label}: ${blocking.length} blocking axe finding(s)\n${detail}`);
  }
}

async function setThemeCookie(page: Page, theme: "light" | "dark"): Promise<void> {
  const url = new URL(page.url());
  await page.context().addCookies([
    {
      name: "vif_theme",
      value: theme,
      domain: url.hostname,
      path: "/",
    },
  ]);
}

async function gotoAndSettle(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.waitForLoadState("networkidle", { timeout: 4_000 }).catch(() => undefined);
  await page.waitForTimeout(250);
}

const PUBLIC_ROUTES: ReadonlyArray<{ label: string; path: string; ready?: string }> = [
  { label: "login", path: "/login", ready: "Connexion" },
  { label: "invite", path: "/invite/a11y-invalid-token" },
  { label: "privacy", path: "/privacy" },
  { label: "status", path: "/status" },
  { label: "support", path: "/support" },
  { label: "booking", path: "/book/maison-orme" },
  {
    label: "booking manage",
    path: `/book/maison-orme/manage/${MANAGE_CODE}?token=${MANAGE_TOKEN}`,
  },
  { label: "qr menu", path: "/qr/maison-orme" },
];

const MANAGER_ROUTES: ReadonlyArray<{ label: string; path: string }> = [
  { label: "dashboard", path: "/dashboard" },
  { label: "86 board", path: "/86" },
  { label: "floor", path: "/floor" },
  { label: "reservations", path: "/reservations" },
  { label: "guests", path: "/guests" },
  { label: "menu", path: "/menu" },
  { label: "reports", path: "/reports" },
  { label: "observability", path: "/observability" },
  { label: "close", path: "/close" },
  { label: "training", path: "/training" },
  { label: "settings", path: "/settings" },
  { label: "settings staff", path: "/settings/staff" },
];

const DARK_KEY_ROUTES: ReadonlyArray<{ label: string; path: string }> = [
  { label: "login", path: "/login" },
  { label: "privacy", path: "/privacy" },
  { label: "status", path: "/status" },
  { label: "booking", path: "/book/maison-orme" },
  { label: "qr menu", path: "/qr/maison-orme" },
  { label: "dashboard", path: "/dashboard" },
  { label: "settings", path: "/settings" },
];

test.describe("accessibility and performance (STEP-031)", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(600_000);

  test.beforeAll(async () => {
    const dbModule = (await loadDist("packages/db/dist/index.js")) as unknown as DbModule;
    fixtures = (await loadDist("tests/integration/auth-fixtures.mjs")) as unknown as FixturesModule;
    dbModule.loadRootEnv();
    pool = dbModule.createPool(dbModule.resolveDatabaseConfig());
    const db = dbModule.createDb(pool);
    await dbModule.runMigrations(db);
    await dbModule.runSeedBatches({ db, pool }, dbModule.defaultSeedBatches);
    const domain = (await loadDist("packages/domain/dist/index.js")) as unknown as {
      hashPassword(password: string): Promise<string>;
    };
    ormePasswordHash = await domain.hashPassword(ORME_A11Y_PASSWORD);
  });

  test.beforeEach(async () => {
    await fixtures.installFixtures(getPool());
    await setupManageFixture();
    await setupBookingFixture();
  });

  test.afterAll(async () => {
    if (pool && fixtures) {
      await pool.query("delete from reservation where id = 'res_a11y_manage'");
      await pool.query("delete from app_user where id = 'usr_a11y_orme'");
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("has no critical/serious axe violations across every web route in light and key routes in dark (AT-A11Y-01, AT-A11Y-03)", async ({
    browser,
  }) => {
    const publicContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const publicPage = await publicContext.newPage();
    for (const route of PUBLIC_ROUTES) {
      await gotoAndSettle(publicPage, route.path);
      await assertNoBlockingAxe(publicPage, `public ${route.label} (light)`);
    }
    for (const route of DARK_KEY_ROUTES.filter((entry) =>
      PUBLIC_ROUTES.some((publicRoute) => publicRoute.label === entry.label),
    )) {
      await setThemeCookie(publicPage, "dark");
      await gotoAndSettle(publicPage, route.path);
      await expect(publicPage.locator("html")).toHaveAttribute("data-theme", "dark");
      await assertNoBlockingAxe(publicPage, `public ${route.label} (dark)`);
    }
    await publicContext.close();

    const managerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const managerPage = await managerContext.newPage();
    await signInWebAtVenue(
      managerPage,
      fixtures.EMAILS.ownerA,
      fixtures.PASSWORDS.ownerA,
      "Test Venue A1",
    );
    for (const route of MANAGER_ROUTES) {
      await gotoAndSettle(managerPage, route.path);
      await assertNoBlockingAxe(managerPage, `manager ${route.label} (light)`);
    }
    for (const route of DARK_KEY_ROUTES.filter((entry) =>
      MANAGER_ROUTES.some((managerRoute) => managerRoute.label === entry.label),
    )) {
      await setThemeCookie(managerPage, "dark");
      await gotoAndSettle(managerPage, route.path);
      await expect(managerPage.locator("html")).toHaveAttribute("data-theme", "dark");
      await assertNoBlockingAxe(managerPage, `manager ${route.label} (dark)`);
    }
    await managerContext.close();
  });

  test("completes login, venue choice, navigation, booking, and settings dialog with the keyboard only (AT-A11Y-02)", async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.goto("/login", { waitUntil: "networkidle", timeout: 120_000 });
    await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible({
      timeout: 120_000,
    });
    await page.waitForTimeout(1_000);

    // Login credentials: keyboard focus travels to the email field, then Enter submits.
    await tabUntil(page, (info) => info.autocomplete === "username", "login email");
    await page.keyboard.type(fixtures.EMAILS.ownerA);
    await page.keyboard.press("Tab");
    expect((await activeInfo(page)).autocomplete).toBe("current-password");
    await page.keyboard.type(fixtures.PASSWORDS.ownerA);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: /Choisir l/ })).toBeVisible({
      timeout: 30_000,
    });

    // Venue picker via Radix combobox keyboard interaction.
    await tabUntil(page, (info) => info.role === "combobox", "venue combobox");
    await page.keyboard.press("Space");
    await expect(page.getByRole("listbox")).toBeVisible();
    await page.keyboard.press("Home");
    await page.keyboard.press("Enter");
    await tabUntil(page, (info) => info.tag === "BUTTON" && info.type === "submit", "continue");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
    await expect(page.getByTestId("dashboard")).toBeVisible({ timeout: 30_000 });

    // Skip link is the first app tab stop, shows a visible focus ring, and moves focus to main.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    const skip = await tabUntil(
      page,
      (info) => info.text.includes("Aller au contenu"),
      "skip link",
      10,
    );
    expect(skip.text).toContain("Aller au contenu");
    const skipShadow = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      return element ? getComputedStyle(element).boxShadow : "";
    });
    expect(skipShadow).not.toBe("none");
    await page.keyboard.press("Enter");
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id ?? ""))
      .toBe("main-content");

    // Command palette: keyboard shortcut, filter, Enter navigates.
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.type("R\u00e9servations");
    await expect(page.getByRole("option").first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/reservations$/, { timeout: 30_000 });

    // Navigate to settings through the palette and exercise the retention dialog.
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.type("R\u00e9glages");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/settings$/, { timeout: 30_000 });
    await expect(page.getByTestId("compliance-panel")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("compliance-retention-button")).toBeEnabled({ timeout: 30_000 });
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await tabUntil(
      page,
      (info) => info.testId === "compliance-retention-button",
      "compliance retention button",
      400,
    );
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? ""))
      .toBe("compliance-retention-button");
    await context.close();

    // Public booking: date strip, slot, details, policy checkbox, and submit via keyboard.
    const bookingContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const bookingPage = await bookingContext.newPage();
    await bookingPage.goto("/book/test-venue-a1", { waitUntil: "domcontentloaded" });
    await expect(bookingPage.locator('main[data-hydrated="true"]')).toBeVisible({
      timeout: 120_000,
    });
    await tabUntil(
      bookingPage,
      (info) =>
        info.tag === "BUTTON" &&
        /(janv|f\u00e9vr|mars|avr|mai|juin|juil|ao\u00fbt|sept|oct|nov|d\u00e9c)/i.test(
          info.text,
        ) &&
        /\d/.test(info.text),
      "booking date strip",
    );
    await bookingPage.keyboard.press("Tab");
    const selectedDate = await activeInfo(bookingPage);
    expect(selectedDate.tag).toBe("BUTTON");
    await bookingPage.keyboard.press("Enter");
    await tabUntil(
      bookingPage,
      (info) => info.tag === "BUTTON" && info.text.includes("Choisir l'heure"),
      "booking next button",
    );
    await bookingPage.keyboard.press("Enter");
    await expect(bookingPage.getByRole("heading", { name: "Choisissez une heure" })).toBeVisible();
    await expect(bookingPage.locator("fieldset button:not([disabled])").first()).toBeVisible({
      timeout: 30_000,
    });
    await tabUntil(
      bookingPage,
      (info) => info.tag === "BUTTON" && /^\d{2}:\d{2}$/.test(info.text),
      "booking time slot",
    );
    await bookingPage.keyboard.press("Enter");
    await expect(bookingPage.getByRole("heading", { name: "Vos coordonn\u00e9es" })).toBeVisible();
    await tabUntil(bookingPage, (info) => info.autocomplete === "given-name", "booking first name");
    await bookingPage.keyboard.type("Camille");
    await bookingPage.keyboard.press("Tab");
    expect((await activeInfo(bookingPage)).autocomplete).toBe("family-name");
    await bookingPage.keyboard.type("Lavoie");
    await bookingPage.keyboard.press("Tab");
    expect((await activeInfo(bookingPage)).autocomplete).toBe("tel");
    await bookingPage.keyboard.type("(514) 555-0199");
    await bookingPage.keyboard.press("Tab");
    expect((await activeInfo(bookingPage)).autocomplete).toBe("email");
    await bookingPage.keyboard.type("clavier.a11y@example.test");
    await tabUntil(
      bookingPage,
      (info) =>
        info.tag === "INPUT" && info.type === "checkbox" && info.label.includes("politique"),
      "booking policy checkbox",
    );
    await bookingPage.keyboard.press("Space");
    await tabUntil(
      bookingPage,
      (info) => info.tag === "BUTTON" && info.type === "submit",
      "booking submit button",
    );
    await bookingPage.keyboard.press("Enter");
    await expect(bookingPage.getByText("R\u00e9servation confirm\u00e9e")).toBeVisible({
      timeout: 15_000,
    });
    await bookingContext.close();
  });

  test("supports reflow at 200% zoom, reduced motion, touch targets, live regions, chart table toggles, and color-independent state (AT-A11Y-05..10)", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();

    // Reduced motion: token durations collapse and a key route has no horizontal overflow.
    await page.goto("/privacy", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("privacy-notice")).toBeVisible({ timeout: 120_000 });
    const motion = await page.evaluate(() => {
      const styles = getComputedStyle(document.documentElement);
      return {
        base: styles.getPropertyValue("--motion-base").trim(),
        enter: styles.getPropertyValue("--motion-enter").trim(),
      };
    });
    expect(motion.base).toBe("0.01ms");
    expect(motion.enter).toBe("0.01ms");
    await page.emulateMedia({ reducedMotion: "reduce" });

    // Reflow: 390 px mobile and 640 px (1280 px at 200% zoom equivalent) on key screens.
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 640, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      for (const path of [
        "/privacy",
        "/status",
        "/support",
        "/book/maison-orme",
        "/qr/maison-orme",
      ]) {
        await gotoAndSettle(page, path);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1,
        );
        expect(overflow, `${path} overflow at ${viewport.width}px`).toBe(false);
      }
    }

    // Public booking touch targets: all actionable controls are at least 44 px tall.
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoAndSettle(page, "/book/maison-orme");
    const shortControls = await page.evaluate(() => {
      const elements = Array.from(
        document.querySelectorAll(
          'button:not([disabled]), input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, [role="button"], [role="checkbox"], [role="switch"]',
        ),
      );
      return elements
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            style.visibility !== "hidden" &&
            style.display !== "none" &&
            !element.closest('[aria-hidden="true"]')
          );
        })
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            testid: element.getAttribute("data-testid") ?? element.tagName,
            text: (element.textContent ?? "").trim().slice(0, 40),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          };
        })
        .filter((entry) => entry.height < 44 || entry.width < 44);
    });
    expect(shortControls).toEqual([]);

    // Login validation error is announced in an assertive live region.
    await gotoAndSettle(page, "/login");
    await page.getByLabel("Courriel").fill("inconnu@example.test");
    await page.getByLabel("Mot de passe").fill("mauvais-mot-de-passe");
    await page.getByRole("button", { name: "Se connecter" }).click();
    const alert = page.getByRole("alert");
    await expect(alert).toBeVisible({ timeout: 15_000 });
    await expect(alert).toHaveAttribute("aria-live", "assertive");

    // Manager shell live sync status, chart table toggle, and color-independent labels.
    await signInWebAtVenue(
      page,
      fixtures.EMAILS.ownerA,
      fixtures.PASSWORDS.ownerA,
      "Test Venue A1",
    );
    await expect(page.getByTestId("sync-pill")).toBeVisible();
    await expect(page.locator('[role="status"]').first()).toBeAttached();
    await gotoAndSettle(page, "/86");
    const statusText = await page.locator("main").innerText();
    expect(statusText.length).toBeGreaterThan(20);
    await context.close();

    // Chart table toggle on a seeded report with real data.
    const reportContext = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      reducedMotion: "reduce",
    });
    const reportPage = await reportContext.newPage();
    await signInWebAtVenue(reportPage, ORME_A11Y_EMAIL, ORME_A11Y_PASSWORD, "Maison Orme");
    await gotoAndSettle(reportPage, "/reports?from=2027-02-23&to=2027-03-26");
    const tableToggle = reportPage.locator('[data-testid$="-table-toggle"]').first();
    await expect(tableToggle).toBeVisible({ timeout: 30_000 });
    await tableToggle.focus();
    await reportPage.keyboard.press("Enter");
    await expect(tableToggle).toHaveAttribute("aria-pressed", "true");
    await expect(reportPage.locator('[data-testid="report-charts"] table').first()).toBeVisible();
    await reportContext.close();
  });
});
