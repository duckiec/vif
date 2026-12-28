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
const TABLET_URL = "http://localhost:8081";
const FLOOR = "flr_e2e_sync_salle";
const SECTION = "sec_e2e_sync_a";
const TABLE_CONFLICT = "tbl_e2e_sync_d22";
const TABLE_OFFLINE = "tbl_e2e_sync_d23";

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
    throw new Error("Test pool not initialized.");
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
  timeoutMs = 12_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last: T | null | undefined | false = false;
  while (Date.now() < deadline) {
    last = await check();
    if (last) {
      return last;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error("Condition was not met before timeout");
}

async function setupSyncFixture(): Promise<void> {
  const db = getPool();
  await db.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ($1, $2, $3, 'Salle', 1200, 800, 1, 'published', now())`,
    [FLOOR, fixtures.TENANT_A, fixtures.VENUE_A1],
  );
  await db.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ($1, $2, $3, $4, 'A', 'Façade', 'amber', 1)`,
    [SECTION, fixtures.TENANT_A, fixtures.VENUE_A1, FLOOR],
  );
  const tables: Array<[string, string, number, number]> = [
    [TABLE_CONFLICT, "D22", 4, 120],
    [TABLE_OFFLINE, "D23", 4, 340],
  ];
  for (const [id, label, seats, x] of tables) {
    await db.query(
      `insert into "table"
         (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h,
          joinable, accessible, status)
       values ($1, $2, $3, $4, $5, $6, $7, 'square', $8, 100, 128, 96, false, false, 'available')`,
      [id, fixtures.TENANT_A, fixtures.VENUE_A1, FLOOR, SECTION, label, seats, x],
    );
  }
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

async function pushSyncEntries(
  token: string,
  entries: Array<Record<string, unknown>>,
): Promise<{ results: Array<Record<string, unknown>> }> {
  const response = await fetch(
    `${API_URL}/v1/venues/${encodeURIComponent(fixtures.VENUE_A1)}/sync/push`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ deviceId: "e2e-seed", entries }),
    },
  );
  const text = await response.text();
  expect(response.status, text).toBe(200);
  return JSON.parse(text) as { results: Array<Record<string, unknown>> };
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

async function signInHostTablet(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1194, height: 834 });
  await page.goto(TABLET_URL);
  await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible({
    timeout: 120_000,
  });
  await page.getByLabel("Courriel").fill(fixtures.EMAILS.hostA);
  await page.getByLabel("Mot de passe").fill(fixtures.PASSWORDS.hostA);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("tab", { name: /^Salle, / })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: /^Table D23, Libre,/ })).toBeVisible({
    timeout: 30_000,
  });
}

test.describe("offline-first sync UI (STEP-019)", () => {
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
    await fixtures.installFixtures(pool);
    await setupSyncFixture();
  });

  test.afterAll(async () => {
    if (pool) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("shows online/syncing/offline states, last sync, pending count, retry, and offline banner", async ({
    browser,
  }) => {
    const context: BrowserContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    try {
      await signInWeb(page, fixtures.EMAILS.managerA, fixtures.PASSWORDS.managerA);
      await page.goto("/dashboard");
      const pill = page.getByTestId("sync-pill");
      await expect(pill).toBeVisible({ timeout: 30_000 });
      await expect(pill).toHaveAttribute("data-sync-state", "online", { timeout: 20_000 });
      await expect(page.getByTestId("sync-pill-label")).toHaveText("En ligne");

      await pill.click();
      const popover = page.getByTestId("sync-popover");
      await expect(popover).toBeVisible();
      await expect(page.getByTestId("sync-last-time")).toBeVisible();
      await expect(page.getByTestId("sync-retry")).toBeVisible();
      await expect(popover).toContainText(/actions? en attente|Aucune action/);
      await page.keyboard.press("Escape");
      await expect(popover).toBeHidden();

      await context.setOffline(true);
      await expect(pill).toHaveAttribute("data-sync-state", "offline", { timeout: 10_000 });
      await expect(page.getByTestId("sync-pill-label")).toHaveText("Hors ligne");
      const banner = page.getByTestId("sync-offline-banner");
      await expect(banner).toBeVisible();
      await expect(banner).toContainText("Hors ligne");
      await banner.getByRole("button").click();
      await expect(banner).toBeHidden();

      await pill.click();
      await expect(popover).toBeVisible();
      await expect(page.getByTestId("sync-offline-block-note")).toContainText(
        /paiements, fiscalité et réservations/i,
      );
      await expect(page.getByTestId("sync-retry")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(popover).toBeHidden();

      await context.setOffline(false);
      await expect(pill).toHaveAttribute("data-sync-state", "online", { timeout: 20_000 });
      await expect(banner).toBeHidden();
    } finally {
      await context.close();
    }
  });

  test("AT-SYNC-04 manager sees the conflict count and resolves a contested seating from the non-modal sheet", async ({
    browser,
  }) => {
    const hostToken = await apiLogin(fixtures.EMAILS.hostA, fixtures.PASSWORDS.hostA);
    const pushed = await pushSyncEntries(hostToken, [
      {
        idempotencyKey: "e2e_sync_seat_device_a",
        aggregateType: "table",
        aggregateId: TABLE_CONFLICT,
        eventType: "table.seat",
        payload: { tableId: TABLE_CONFLICT, covers: 4 },
      },
      {
        idempotencyKey: "e2e_sync_seat_device_b",
        aggregateType: "table",
        aggregateId: TABLE_CONFLICT,
        eventType: "table.seat",
        payload: { tableId: TABLE_CONFLICT, covers: 2 },
      },
    ]);
    expect(pushed.results[0]?.status).toBe("applied");
    expect(pushed.results[1]?.status).toBe("conflict");
    const conflictId = String(pushed.results[1]?.conflictId ?? "");
    expect(conflictId).toBeTruthy();

    const context: BrowserContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    try {
      await signInWeb(page, fixtures.EMAILS.managerA, fixtures.PASSWORDS.managerA);
      await page.goto("/dashboard");
      const pill = page.getByTestId("sync-pill");
      await expect(pill).toHaveAttribute("data-sync-state", "conflict", { timeout: 20_000 });
      await expect(page.getByTestId("sync-conflict-count")).toHaveText("1");

      await pill.click();
      const panel = page.getByTestId("sync-conflict-panel");
      await expect(panel).toBeVisible();
      await expect(page.locator(".vif-overlay")).toHaveCount(0);
      await expect(panel).toContainText("Place contestée");
      await expect(panel).toContainText("covers: 2");
      await expect(panel).toContainText("covers: 4");
      const resolveButton = page.getByTestId("sync-resolve-keep_remote");
      await expect(resolveButton).toBeVisible();
      await resolveButton.click();

      await expect(page.getByTestId(`sync-conflict-${conflictId}`)).toBeHidden({ timeout: 15_000 });
      await expect(panel).toContainText("Aucun conflit ouvert");
      await expect(pill).toHaveAttribute("data-sync-state", "online", { timeout: 20_000 });

      const conflictRows = await rows<{
        resolution: string | null;
        resolved_by: string | null;
        resolution_note: string | null;
      }>("select resolution, resolved_by, resolution_note from sync_conflict where id = $1", [
        conflictId,
      ]);
      expect(conflictRows[0]).toMatchObject({
        resolution: "keep_remote",
        resolved_by: fixtures.USER_IDS.managerA,
      });
      const audit = await rows(
        "select id from audit_event where action = 'sync.conflict.resolved' and entity_id = $1",
        [conflictId],
      );
      expect(audit).toHaveLength(1);
    } finally {
      await context.close();
    }
  });

  test("AT-FLOOR-16 tablet queues an offline seating, survives the outage, and syncs once without duplicates", async ({
    browser,
  }) => {
    const context: BrowserContext = await browser.newContext({
      viewport: { width: 1194, height: 834 },
    });
    const page = await context.newPage();
    try {
      await signInHostTablet(page);
      await context.setOffline(true);
      await expect(page.getByTestId("sync-pill")).toHaveAttribute("aria-label", /Hors ligne/, {
        timeout: 10_000,
      });

      await page.getByRole("button", { name: /^Table D23, Libre,/ }).click();
      await page.getByRole("button", { name: "Installer", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Installer le party" })).toBeVisible();
      await page.getByRole("button", { name: "Installer", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Installer le party" })).toBeHidden({
        timeout: 10_000,
      });
      await expect(page.getByRole("button", { name: /^Table D23, Installée/ })).toBeVisible({
        timeout: 5_000,
      });
      await expect(page.getByTestId("host-offline-banner")).toContainText(/en attente/i);

      await context.setOffline(false);
      const seated = await waitFor(async () => {
        const result = await rows<{ id: string; covers: number; status: string }>(
          `select id, covers, status from table_session
           where table_id = $1 and status = 'open'`,
          [TABLE_OFFLINE],
        );
        return result[0] ?? null;
      });
      expect(seated.covers).toBe(2);
      await expect(page.getByRole("button", { name: /^Table D23, Installée/ })).toBeVisible({
        timeout: 15_000,
      });
      const sessions = await rows(
        "select id from table_session where table_id = $1 and status = 'open'",
        [TABLE_OFFLINE],
      );
      expect(sessions).toHaveLength(1);
      const outbox = await rows<{ status: string }>(
        `select status from sync_outbox where venue_id = $1 and idempotency_key like 'seat_%'`,
        [fixtures.VENUE_A1],
      );
      expect(outbox.some((row) => row.status === "synced")).toBe(true);
    } finally {
      await context.close();
    }
  });
});
