import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";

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

interface OrderingSendResponse {
  orderId: string;
  sendId: string;
  items: Array<{ orderItemId: string }>;
}

const KDS_URL = "http://localhost:5174";
const API_URL = "http://127.0.0.1:3001";
const FLOOR = "flr_kds_e2e_salle";
const SECTION = "sec_kds_e2e_a";
const TABLE = "tbl_kds_e2e_d02";
const TABLE_2 = "tbl_kds_e2e_d05";
const SESSION = "tses_kds_e2e_1";
const SESSION_2 = "tses_kds_e2e_2";
const GUEST = "gst_kds_e2e_camille";
const STATION = {
  cold: "stn_kds_e2e_garde",
  hot: "stn_kds_e2e_chaud",
  grill: "stn_kds_e2e_grill",
  pastry: "stn_kds_e2e_patisserie",
  bar: "stn_kds_e2e_bar",
  pass: "stn_kds_e2e_pass",
};
const ITEM = {
  salad: "mit_kds_e2e_salad",
  tartare: "mit_kds_e2e_tartare",
  soup: "mit_kds_e2e_soup",
  chicken: "mit_kds_e2e_chicken",
  salmon: "mit_kds_e2e_salmon",
  cake: "mit_kds_e2e_cake",
  cocktail: "mit_kds_e2e_cocktail",
  brochette: "mit_kds_e2e_brochette",
  pastryStarter: "mit_kds_e2e_pastry_starter",
};
const HUB = {
  ticket: "kds_kds_e2e_hub",
  ticketItem: "kdi_kds_e2e_hub",
  orderItem: "oit_kds_e2e_hub",
};

let pool: TestPool | undefined;
let fixtures: FixturesModule;

async function loadDist(relativePath: string): Promise<Record<string, unknown>> {
  return (await import(pathToFileURL(join(process.cwd(), relativePath)).href)) as Record<
    string,
    unknown
  >;
}

async function query(sql: string, values: unknown[] = []): Promise<unknown> {
  if (!pool) {
    throw new Error("Test pool is not initialized");
  }
  return pool.query(sql, values);
}

async function rows<T = Record<string, unknown>>(
  sql: string,
  values: unknown[] = [],
): Promise<T[]> {
  if (!pool) {
    throw new Error("Test pool is not initialized");
  }
  return (await pool.query(sql, values)).rows as T[];
}

async function waitFor<T>(
  check: () => Promise<T | null | undefined | false>,
  timeoutMs = 10_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last: T | null | undefined | false = null;
  while (Date.now() < deadline) {
    last = await check();
    if (last) {
      return last;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Condition was not met before timeout");
}

async function apiLogin(email: string, password: string): Promise<string> {
  const response = await fetch(`${API_URL}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const raw = await response.text();
  expect(response.status, raw).toBe(200);
  const body = JSON.parse(raw) as { token: string };
  return body.token;
}

async function sendOrder(
  tableSessionId: string,
  key: string,
  items: Array<{
    menuItemId: string;
    seat: number;
    course: string;
    qty: number;
  }>,
): Promise<OrderingSendResponse> {
  const token = await apiLogin(fixtures.EMAILS.serverA, fixtures.PASSWORDS.serverA);
  const response = await fetch(`${API_URL}/v1/venues/${fixtures.VENUE_A1}/ordering/send`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "idempotency-key": key,
    },
    body: JSON.stringify({ tableSessionId, items }),
  });
  const raw = await response.text();
  expect(response.status, raw).toBe(200);
  return JSON.parse(raw) as OrderingSendResponse;
}

async function setupKdsFixture(): Promise<void> {
  if (!pool) {
    throw new Error("Test pool is not initialized");
  }
  const tenant = fixtures.TENANT_A;
  const venue = fixtures.VENUE_A1;
  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ($1, $2, $3, 'Salle', 1200, 800, 1, 'published', now())`,
    [FLOOR, tenant, venue],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ($1, $2, $3, $4, 'A', 'Façade', 'amber', 1)`,
    [SECTION, tenant, venue, FLOOR],
  );
  await pool.query(
    `insert into "table"
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h, status)
     values ($1, $2, $3, $4, $5, 'D02', 4, 'square', 60, 60, 96, 72, 'seated'),
            ($6, $2, $3, $4, $5, 'D05', 4, 'square', 200, 60, 96, 72, 'seated')`,
    [TABLE, tenant, venue, FLOOR, SECTION, TABLE_2],
  );
  const stations = [
    [STATION.cold, "garde-manger", 1],
    [STATION.hot, "chaud", 2],
    [STATION.grill, "grill", 3],
    [STATION.pastry, "pâtisserie", 4],
    [STATION.bar, "bar", 5],
    [STATION.pass, "pass", 6],
  ] as const;
  for (const [id, name, sortOrder] of stations) {
    await pool.query(
      `insert into station (id, tenant_id, venue_id, name, sort_order)
       values ($1, $2, $3, $4, $5)`,
      [id, tenant, venue, name, sortOrder],
    );
  }
  await pool.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ('menu_kds_e2e', $1, $2, 'Dîner', 'fr-CA', 1, 'published', now())`,
    [tenant, venue],
  );
  await pool.query(
    `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
     values ('cat_kds_e2e_plats', $1, $2, 'menu_kds_e2e', 'Plats', 'Mains', 1),
            ('cat_kds_e2e_boissons', $1, $2, 'menu_kds_e2e', 'Boissons', 'Drinks', 2)`,
    [tenant, venue],
  );
  const items: Array<[string, string, string, string, number, string, string, string | null]> = [
    [
      ITEM.salad,
      "cat_kds_e2e_plats",
      "Salade de saison",
      "Seasonal salad",
      1200,
      '["milk"]',
      '{"kind":"food"}',
      STATION.cold,
    ],
    [
      ITEM.tartare,
      "cat_kds_e2e_plats",
      "Tartare de bœuf",
      "Beef tartare",
      2100,
      '["eggs"]',
      '{"kind":"food"}',
      STATION.cold,
    ],
    [
      ITEM.soup,
      "cat_kds_e2e_plats",
      "Soupe à l'oignon",
      "Onion soup",
      1100,
      '["milk","wheat"]',
      '{"kind":"food"}',
      STATION.hot,
    ],
    [
      ITEM.chicken,
      "cat_kds_e2e_plats",
      "Poulet rôti",
      "Roast chicken",
      2800,
      '["mustard"]',
      '{"kind":"food"}',
      STATION.hot,
    ],
    [
      ITEM.salmon,
      "cat_kds_e2e_plats",
      "Saumon grillé",
      "Grilled salmon",
      3400,
      '["fish"]',
      '{"kind":"food"}',
      STATION.grill,
    ],
    [
      ITEM.cake,
      "cat_kds_e2e_plats",
      "Gâteau au chocolat",
      "Chocolate cake",
      1100,
      '["eggs","milk"]',
      '{"kind":"food"}',
      STATION.pastry,
    ],
    [
      ITEM.cocktail,
      "cat_kds_e2e_boissons",
      "Cocktail du jour",
      "Daily cocktail",
      1400,
      "[]",
      '{"kind":"cocktail"}',
      STATION.bar,
    ],
    [
      ITEM.brochette,
      "cat_kds_e2e_plats",
      "Brochettes de légumes",
      "Vegetable skewers",
      1300,
      "[]",
      '{"kind":"food"}',
      STATION.grill,
    ],
    [
      ITEM.pastryStarter,
      "cat_kds_e2e_plats",
      "Feuilleté aux pommes",
      "Apple turnover",
      1000,
      "[]",
      '{"kind":"food"}',
      STATION.pastry,
    ],
  ];
  for (const [
    id,
    categoryId,
    nameFr,
    nameEn,
    priceCents,
    allergens,
    metadata,
    stationId,
  ] of items) {
    await pool.query(
      `insert into menu_item
         (id, tenant_id, venue_id, category_id, name_fr, name_en, description_fr, description_en,
          price_cents, cost_cents, tax_class, allergens, dietary, available, station_id, metadata,
          sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 400, $10, $11, '[]'::jsonb, true, $12,
               $13::jsonb, 1)`,
      [
        id,
        tenant,
        venue,
        categoryId,
        nameFr,
        nameEn,
        `${nameFr}.`,
        `${nameEn}.`,
        priceCents,
        categoryId === "cat_kds_e2e_boissons" ? "beverage" : "prepared_food",
        allergens,
        stationId,
        metadata,
      ],
    );
  }
  await pool.query(
    `insert into guest (id, tenant_id, name, phone, email)
     values ($1, $2, 'Camille Tremblay', '+15145550917', 'camille.kds-e2e@example.test')`,
    [GUEST, tenant],
  );
  await pool.query(
    `insert into guest_allergy (id, tenant_id, guest_id, allergen, severity)
     values ('gal_kds_e2e_crustaceans', $1, $2, 'crustaceans', 'severe'),
            ('gal_kds_e2e_sesame', $1, $2, 'sesame', 'mild')`,
    [tenant, GUEST],
  );
  await pool.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, guest_id, covers, server_id, status, opened_at)
     values ($1, $2, $3, $4, $5, 4, $6, 'open', now() - interval '12 minutes'),
            ($7, $2, $3, $8, $5, 2, $6, 'open', now() - interval '8 minutes')`,
    [SESSION, tenant, venue, TABLE, GUEST, fixtures.USER_IDS.serverA, SESSION_2, TABLE_2],
  );
}

async function sendSevenTicketOrder(): Promise<OrderingSendResponse> {
  return sendOrder(SESSION, "kds-e2e-seven-0001", [
    { menuItemId: ITEM.salad, seat: 1, course: "starter", qty: 1 },
    { menuItemId: ITEM.tartare, seat: 1, course: "main", qty: 1 },
    { menuItemId: ITEM.soup, seat: 2, course: "starter", qty: 1 },
    { menuItemId: ITEM.chicken, seat: 2, course: "main", qty: 1 },
    { menuItemId: ITEM.salmon, seat: 1, course: "main", qty: 1 },
    { menuItemId: ITEM.cake, seat: 1, course: "dessert", qty: 1 },
    { menuItemId: ITEM.cocktail, seat: 2, course: "drink", qty: 1 },
  ]);
}

function instrumentAudioScript(): void {
  const states = window as unknown as { __kdsChimes?: number };
  states.__kdsChimes = 0;
  class FakeFrequency {
    value = 0;
    setValueAtTime(value: number): void {
      this.value = value;
    }
  }
  class FakeGainParam {
    value = 0;
    setValueAtTime(): void {}
    exponentialRampToValueAtTime(): void {}
  }
  class FakeOscillator {
    type = "sine";
    frequency = new FakeFrequency();
    connect(): void {}
    start(): void {
      states.__kdsChimes = (states.__kdsChimes ?? 0) + 1;
    }
    stop(): void {}
  }
  class FakeGain {
    gain = new FakeGainParam();
    connect(): void {}
  }
  class FakeAudioContext {
    currentTime = 0;
    destination = {};
    state = "running";
    createOscillator(): FakeOscillator {
      return new FakeOscillator();
    }
    createGain(): FakeGain {
      return new FakeGain();
    }
    resume(): Promise<void> {
      return Promise.resolve();
    }
  }
  Object.defineProperty(window, "AudioContext", {
    value: FakeAudioContext,
    configurable: true,
  });
}

async function openKds(
  browser: Browser,
  options: { instrumentAudio?: boolean } = {},
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width: 1194, height: 834 } });
  if (options.instrumentAudio) {
    await context.addInitScript(instrumentAudioScript);
  }
  const page = await context.newPage();
  return { context, page };
}

async function signInKds(page: Page): Promise<void> {
  await page.goto(`${KDS_URL}/`);
  await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible({
    timeout: 120_000,
  });
  await page.getByLabel("Courriel").fill(fixtures.EMAILS.kitchenA);
  await page.getByLabel("Mot de passe").fill(fixtures.PASSWORDS.kitchenA);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("button", { name: "Couper le son" })).toBeVisible({
    timeout: 30_000,
  });
}

async function chimeCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __kdsChimes?: number }).__kdsChimes ?? 0);
}

test.describe("kitchen display system (STEP-017)", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(240_000);

  test.beforeAll(async () => {
    const db = (await loadDist("packages/db/dist/index.js")) as unknown as DbModule;
    const fixturesModule = (await loadDist(
      "tests/integration/auth-fixtures.mjs",
    )) as unknown as FixturesModule;
    fixtures = fixturesModule;
    db.loadRootEnv();
    pool = db.createPool(db.resolveDatabaseConfig());
    await db.runMigrations(db.createDb(pool));
  });

  test.beforeEach(async () => {
    if (!pool) {
      throw new Error("Test pool is not initialized");
    }
    await fixtures.installFixtures(pool);
    await setupKdsFixture();
  });

  test.afterAll(async () => {
    if (pool) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("renders station tickets with allergens, aging, chime/mute, filters, bump/recall, and 1194x834 readability (AT-KDS-01/02/03/04/05/06/07/08/12)", async ({
    browser,
  }) => {
    const order = await sendSevenTicketOrder();
    await query(
      `update kds_ticket set fired_at = now() - interval '9 minutes'
       where order_id = $1 and station = 'garde-manger' and course = 'main'`,
      [order.orderId],
    );
    await query(
      `update kds_ticket set fired_at = now() - interval '16 minutes'
       where order_id = $1 and station = 'bar' and course = 'drink'`,
      [order.orderId],
    );
    const { context, page } = await openKds(browser, { instrumentAudio: true });
    try {
      await signInKds(page);
      const cards = page.locator("[data-kds-ticket]");
      await expect(cards).toHaveCount(7);

      const pairs = await cards.evaluateAll((elements) =>
        elements
          .map(
            (element) =>
              `${element.getAttribute("data-station")}/${element.getAttribute("data-course")}`,
          )
          .sort(),
      );
      expect(pairs).toEqual([
        "bar/drink",
        "chaud/main",
        "chaud/starter",
        "garde-manger/main",
        "garde-manger/starter",
        "grill/main",
        "patisserie/dessert",
      ]);

      await expect(page.getByTestId("kds-all-day-count")).toContainText("7");
      await expect(page.getByTestId("kds-late-count")).toContainText("2");
      await expect(page.getByTestId("kds-all-day-items")).toContainText("1×");

      // Guest allergen banner is visible on every ticket and never dismissable.
      await expect(
        page.getByText("Allergie : Crustacés (sévère), Sésame (légère)").first(),
      ).toBeVisible();
      await expect(page.locator('[data-testid^="kds-allergen-banner-"]')).toHaveCount(7);
      await expect(page.locator('[data-testid^="kds-allergen-banner-"] button')).toHaveCount(0);

      // Aging: warning at 8 min and critical at 15 min with distinct full borders + labels.
      const warning = page.locator('[data-kds-ticket][data-tone="warning"]');
      const critical = page.locator('[data-kds-ticket][data-tone="critical"]');
      await expect(warning).toHaveCount(1);
      await expect(critical).toHaveCount(1);
      await expect(critical).toContainText("Critique");
      const borderColors = await page.evaluate(() => {
        const read = (selector: string) => {
          const element = document.querySelector(selector);
          return element ? getComputedStyle(element).borderTopColor : "";
        };
        return {
          fresh: read('[data-kds-ticket][data-tone="fresh"]'),
          warning: read('[data-kds-ticket][data-tone="warning"]'),
          critical: read('[data-kds-ticket][data-tone="critical"]'),
        };
      });
      expect(borderColors.warning).not.toBe(borderColors.fresh);
      expect(borderColors.critical).not.toBe(borderColors.fresh);
      expect(borderColors.critical).not.toBe(borderColors.warning);

      // Readable at 2 m: 22 px item text, 32 px table numbers, newest 6 visible without scroll.
      const itemFont = await page
        .locator('[data-testid^="kds-item-name-"]')
        .first()
        .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
      const tableFont = await page
        .locator('[data-testid^="kds-ticket-table-"]')
        .first()
        .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
      expect(itemFont).toBeGreaterThanOrEqual(22);
      expect(tableFont).toBeGreaterThanOrEqual(32);
      const grid = page.getByTestId("kds-ticket-grid");
      const gridBox = await grid.boundingBox();
      expect(gridBox).not.toBeNull();
      if (gridBox) {
        const boxes = await cards.evaluateAll((elements) =>
          elements.slice(0, 6).map((element) => {
            const rect = element.getBoundingClientRect();
            return { top: rect.top, bottom: rect.bottom };
          }),
        );
        expect(boxes).toHaveLength(6);
        for (const box of boxes) {
          expect(box.top).toBeGreaterThanOrEqual(gridBox.y - 1);
          expect(box.bottom).toBeLessThanOrEqual(gridBox.y + gridBox.height + 1);
        }
      }
      expect(await grid.evaluate((element) => element.scrollTop)).toBe(0);

      // New ticket via live Socket.IO update: < 1 s, animates, and rings a two-note chime.
      expect(await chimeCount(page)).toBe(0);
      const beforeSend = Date.now();
      await sendOrder(SESSION, "kds-e2e-live-0002", [
        { menuItemId: ITEM.brochette, seat: 2, course: "starter", qty: 1 },
      ]);
      await expect(cards).toHaveCount(8, { timeout: 5_000 });
      const liveTicket = page.locator(
        '[data-kds-ticket][data-station="grill"][data-course="starter"]',
      );
      await expect(liveTicket).toBeVisible();
      const elapsed = Date.now() - beforeSend;
      expect(elapsed).toBeLessThan(1_000);
      await expect(liveTicket).toHaveClass(/kds-ticket-enter/);
      expect(await chimeCount(page)).toBe(2);

      // Bump is optimistic (< 300 ms), audited, and undoable for 5 s.
      const chaudCard = page.locator('[data-kds-ticket][data-station="chaud"][data-course="main"]');
      const chaudId = (await chaudCard.getAttribute("data-testid"))?.replace("kds-ticket-", "");
      expect(chaudId).toBeTruthy();
      const bumpStarted = Date.now();
      await page.getByRole("button", { name: "Bumper le billet D02 Plat principal Chaud" }).click();
      await chaudCard.waitFor({ state: "detached", timeout: 1_000 });
      expect(Date.now() - bumpStarted).toBeLessThan(300);
      await expect(page.getByText("Billet levé - D02 Chaud", { exact: true })).toBeVisible();
      const bumped = await waitFor(async () => {
        const result = await rows<{ status: string }>(
          "select status from kds_ticket where id = $1",
          [chaudId],
        );
        return result[0]?.status === "bumped" ? result[0] : null;
      });
      expect(bumped.status).toBe("bumped");
      const bumpAudit = await rows<{ actor_id: string }>(
        `select actor_id from audit_event
         where action = 'order.item.bumped' and after->>'ticketId' = $1`,
        [chaudId],
      );
      expect(bumpAudit).toHaveLength(1);
      expect(bumpAudit[0]?.actor_id).toBe(fixtures.USER_IDS.kitchenA);

      await page.getByRole("button", { name: "Annuler", exact: true }).click();
      await expect(page.getByText("Billet rappelé - D02 Chaud", { exact: true })).toBeVisible({
        timeout: 10_000,
      });
      await expect(chaudCard).toBeVisible();
      const recalled = await waitFor(async () => {
        const result = await rows<{ status: string }>(
          "select status from kds_ticket where id = $1",
          [chaudId],
        );
        return result[0]?.status === "fired" ? result[0] : null;
      });
      expect(recalled.status).toBe("fired");
      expect(
        await rows(
          "select 1 from audit_event where action = 'order.item.recalled' and after->>'ticketId' = $1",
          [chaudId],
        ),
      ).toHaveLength(1);

      // Recall sheet reopens a bumped ticket after the undo toast has moved on.
      const grillCard = page.locator('[data-kds-ticket][data-station="grill"][data-course="main"]');
      const grillId = (await grillCard.getAttribute("data-testid"))?.replace("kds-ticket-", "");
      expect(grillId).toBeTruthy();
      await page.getByRole("button", { name: "Bumper le billet D02 Plat principal Grill" }).click();
      await grillCard.waitFor({ state: "detached", timeout: 1_000 });
      await page.getByRole("button", { name: "Rappel", exact: true }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.getByRole("button", { name: "Rappeler le billet D02 Grill" }).click();
      await expect(page.getByRole("button", { name: "Rappeler le billet D02 Grill" })).toHaveCount(
        0,
      );
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Fermer", exact: true })
        .last()
        .click();
      await expect(grillCard).toBeVisible();

      // Sound mute persists per device; muted new tickets still animate without chimes.
      await page.getByRole("button", { name: "Couper le son" }).click();
      await expect(page.getByRole("button", { name: "Activer le son" })).toBeVisible();
      expect(await page.evaluate(() => window.localStorage.getItem("vif.kds.sound"))).toBe("off");
      await page.reload();
      await expect(page.getByRole("button", { name: "Activer le son" })).toBeVisible({
        timeout: 30_000,
      });
      await expect(cards).toHaveCount(8);
      expect(await chimeCount(page)).toBe(0);
      await sendOrder(SESSION, "kds-e2e-muted-0003", [
        { menuItemId: ITEM.pastryStarter, seat: 1, course: "starter", qty: 1 },
      ]);
      const mutedTicket = page.locator(
        '[data-kds-ticket][data-station="patisserie"][data-course="starter"]',
      );
      await expect(mutedTicket).toBeVisible({ timeout: 5_000 });
      await expect(mutedTicket).toHaveClass(/kds-ticket-enter/);
      expect(await chimeCount(page)).toBe(0);

      // Station filter persists per device across reloads (AT-KDS-07).
      await page.getByRole("combobox", { name: "Poste" }).click();
      await page.getByRole("option", { name: "Chaud", exact: true }).click();
      await expect(page.getByRole("combobox", { name: "Poste" })).toContainText("Chaud");
      const filteredStations = await cards.evaluateAll((elements) =>
        elements.map((element) => element.getAttribute("data-station")),
      );
      expect(filteredStations.length).toBeGreaterThan(0);
      expect(filteredStations.every((station) => station === "chaud")).toBe(true);
      expect(await page.evaluate(() => window.localStorage.getItem("vif.kds.station"))).toBe(
        "chaud",
      );
      await page.reload();
      await expect(page.getByRole("combobox", { name: "Poste" })).toContainText("Chaud", {
        timeout: 30_000,
      });
      await expect(cards.first()).toBeVisible({ timeout: 10_000 });
      const persistedStations = await cards.evaluateAll((elements) =>
        elements.map((element) => element.getAttribute("data-station")),
      );
      expect(persistedStations.length).toBeGreaterThan(0);
      expect(persistedStations.every((station) => station === "chaud")).toBe(true);
    } finally {
      await context.close();
    }
  });

  test("expo view groups tables by course, marks ready stations, pins late tables first, and fires a course (AT-KDS-10)", async ({
    browser,
  }) => {
    const orderD02 = await sendOrder(SESSION, "kds-e2e-expo-d02", [
      { menuItemId: ITEM.soup, seat: 1, course: "starter", qty: 1 },
      { menuItemId: ITEM.chicken, seat: 1, course: "main", qty: 1 },
      { menuItemId: ITEM.salmon, seat: 2, course: "main", qty: 1 },
    ]);
    const orderD05 = await sendOrder(SESSION_2, "kds-e2e-expo-d05", [
      { menuItemId: ITEM.chicken, seat: 1, course: "main", qty: 1 },
      { menuItemId: ITEM.salmon, seat: 2, course: "main", qty: 1 },
    ]);
    await query(
      `update kds_ticket set fired_at = now() - interval '10 minutes'
       where order_id = $1 and course = 'main'`,
      [orderD05.orderId],
    );
    const { context, page } = await openKds(browser);
    try {
      await signInKds(page);
      const cards = page.locator("[data-kds-ticket]");
      await expect(cards).toHaveCount(5);

      // Bump the D02 grill main ticket so expo shows one station ready and one cooking.
      const d02Grill = page.locator(
        '[data-kds-ticket][data-table="D02"][data-station="grill"][data-course="main"]',
      );
      const grillTicketId = (await d02Grill.getAttribute("data-testid"))?.replace(
        "kds-ticket-",
        "",
      );
      await page.getByRole("button", { name: "Bumper le billet D02 Plat principal Grill" }).click();
      await d02Grill.waitFor({ state: "detached", timeout: 1_000 });

      await page.getByRole("radio", { name: "Expo" }).click();
      await expect(page.getByTestId("kds-expo-view")).toBeVisible();
      const mainColumn = page.getByTestId("kds-expo-column-main");
      const mainCards = mainColumn.locator('[data-testid^="kds-expo-card-"]');
      await expect(mainCards).toHaveCount(2);
      expect(
        await mainCards.evaluateAll((elements) => elements.map((el) => el.textContent)),
      ).toEqual([expect.stringContaining("D05"), expect.stringContaining("D02")]);
      const cardD05 = page.getByTestId(`kds-expo-card-${orderD05.orderId}-main`);
      const cardD02 = page.getByTestId(`kds-expo-card-${orderD02.orderId}-main`);
      await expect(cardD05).toHaveAttribute("data-tone", "warning");
      await expect(cardD05).toContainText("En retard");
      await expect(cardD02).toBeVisible();
      const d02Stations = cardD02.locator('[data-testid^="kds-expo-station-"]');
      await expect(d02Stations).toHaveCount(2);
      await expect(cardD02.getByTestId("kds-expo-station-chaud")).toContainText("En cours");
      await expect(cardD02.getByTestId("kds-expo-station-grill")).toContainText("Prêt");
      await expect(page.getByTestId("kds-expo-column-starter")).toContainText("D02");

      await page.getByRole("button", { name: "Tout prêt pour D02, Plat principal" }).click();
      await expect(page.getByText("D02 - Plat principal prêt", { exact: true })).toBeVisible();
      await expect(cardD02).toHaveCount(0);
      await expect(cardD05).toBeVisible();
      await expect(page.getByTestId("kds-expo-column-starter")).toContainText("D02");

      const d02Main = await rows<{ status: string }>(
        `select status from kds_ticket where order_id = $1 and course = 'main' order by id`,
        [orderD02.orderId],
      );
      expect(d02Main.map((row) => row.status)).toEqual(["bumped", "bumped"]);
      const d05Main = await rows<{ status: string }>(
        `select status from kds_ticket where order_id = $1 and course = 'main' order by id`,
        [orderD05.orderId],
      );
      expect(d05Main.map((row) => row.status)).toEqual(["fired", "fired"]);
      const d02Starter = await rows<{ status: string }>(
        "select status from kds_ticket where order_id = $1 and course = 'starter'",
        [orderD02.orderId],
      );
      expect(d02Starter[0]?.status).toBe("fired");
      const bumpAudits = await rows<{ after: Record<string, unknown> }>(
        `select after from audit_event
         where action = 'order.item.bumped' and after->>'orderId' = $1 and after->>'course' = 'main'`,
        [orderD02.orderId],
      );
      expect(bumpAudits).toHaveLength(2);
      expect(grillTicketId).toBeTruthy();
    } finally {
      await context.close();
    }
  });

  test("continues offline via the local hub, receives hub tickets, queues bumps, and syncs on reconnect (AT-KDS-09)", async ({
    browser,
  }) => {
    const order = await sendOrder(SESSION, "kds-e2e-offline-0001", [
      { menuItemId: ITEM.chicken, seat: 1, course: "main", qty: 1 },
      { menuItemId: ITEM.cocktail, seat: 2, course: "drink", qty: 1 },
    ]);
    const { context, page } = await openKds(browser, { instrumentAudio: true });
    try {
      await signInKds(page);
      const cards = page.locator("[data-kds-ticket]");
      await expect(cards).toHaveCount(2);

      await context.setOffline(true);
      const hubBadge = page.getByTestId("kds-hub-badge");
      await expect(hubBadge).toBeVisible({ timeout: 10_000 });
      await expect(hubBadge).toContainText("Hub");
      await expect(page.getByText("Hors ligne", { exact: true }).first()).toBeVisible();
      await expect(cards).toHaveCount(2);

      // The hub receives a local order while the WAN is down and hands the ticket to the pass.
      const firedAt = new Date().toISOString();
      await query(
        `insert into order_item
           (id, tenant_id, venue_id, order_id, menu_item_id, seat, course, qty, status, price_cents)
         values ($1, $2, $3, $4, $5, 1, 'main', 1, 'sent', 3400)`,
        [HUB.orderItem, fixtures.TENANT_A, fixtures.VENUE_A1, order.orderId, ITEM.salmon],
      );
      await query(
        `insert into kds_ticket
           (id, tenant_id, venue_id, order_id, station, course, status, fired_at)
         values ($1, $2, $3, $4, 'grill', 'main', 'fired', $5)`,
        [HUB.ticket, fixtures.TENANT_A, fixtures.VENUE_A1, order.orderId, firedAt],
      );
      await query(
        `insert into kds_ticket_item
           (id, tenant_id, venue_id, ticket_id, order_item_id, status)
         values ($1, $2, $3, $4, $5, 'fired')`,
        [HUB.ticketItem, fixtures.TENANT_A, fixtures.VENUE_A1, HUB.ticket, HUB.orderItem],
      );
      await page.evaluate(
        (payload) => {
          window.dispatchEvent(new CustomEvent("vif-kds-hub-ticket", { detail: payload }));
        },
        {
          venueId: fixtures.VENUE_A1,
          ticket: {
            id: HUB.ticket,
            orderId: order.orderId,
            tableSessionId: SESSION,
            tableId: TABLE,
            tableLabel: "D02",
            sectionName: "Façade",
            covers: 4,
            guestName: "Camille Tremblay",
            serverName: "Server A",
            station: "grill",
            stationId: STATION.grill,
            course: "main",
            status: "fired",
            firedAt,
            bumpedAt: null,
            guestAllergens: [
              { allergen: "crustaceans", severity: "severe" },
              { allergen: "sesame", severity: "mild" },
            ],
            items: [
              {
                id: HUB.ticketItem,
                orderItemId: HUB.orderItem,
                menuItemId: ITEM.salmon,
                nameFr: "Saumon grillé",
                nameEn: "Grilled salmon",
                qty: 1,
                seat: 1,
                course: "main",
                status: "fired",
                notes: null,
                allergens: ["fish"],
                modifiers: [],
              },
            ],
          },
        },
      );
      const hubCard = page.getByTestId(`kds-ticket-${HUB.ticket}`);
      await expect(hubCard).toBeVisible({ timeout: 5_000 });
      await expect(hubCard).toContainText("Saumon grillé");
      await expect(hubCard).toContainText("Allergie : Crustacés (sévère), Sésame (légère)");
      await expect(hubBadge).toBeVisible();

      // Bump the hub ticket while offline: optimistic UI + durable pending op.
      await hubCard.click();
      await hubCard.waitFor({ state: "detached", timeout: 1_000 });
      await expect(page.getByTestId("kds-pending-sync")).toContainText("1 en attente");
      await expect(hubBadge).toBeVisible();
      const stillFired = await rows<{ status: string }>(
        "select status from kds_ticket where id = $1",
        [HUB.ticket],
      );
      expect(stillFired[0]?.status).toBe("fired");

      // Reconnect: queued bump syncs, hub overlay dedupes, hub badge clears.
      await context.setOffline(false);
      const synced = await waitFor(async () => {
        const result = await rows<{ status: string }>(
          "select status from kds_ticket where id = $1",
          [HUB.ticket],
        );
        return result[0]?.status === "bumped" ? result[0] : null;
      }, 20_000);
      expect(synced.status).toBe("bumped");
      await expect(page.getByTestId("kds-pending-sync")).toHaveCount(0, { timeout: 10_000 });
      await expect(hubBadge).toHaveCount(0, { timeout: 10_000 });
      await expect(cards).toHaveCount(2, { timeout: 10_000 });
      await expect(hubCard).toHaveCount(0);
      const audits = await rows<{ actor_id: string }>(
        `select actor_id from audit_event
         where action = 'order.item.bumped' and after->>'ticketId' = $1`,
        [HUB.ticket],
      );
      expect(audits).toHaveLength(1);
      expect(audits[0]?.actor_id).toBe(fixtures.USER_IDS.kitchenA);
    } finally {
      await context.close();
    }
  });

  test("shows hub printer status/alerts and falls back to on-screen KDS tickets (STEP-021)", async ({
    browser,
  }) => {
    await sendOrder(SESSION, "kds-e2e-printer-0001", [
      { menuItemId: ITEM.chicken, seat: 1, course: "main", qty: 1 },
    ]);
    const { context, page } = await openKds(browser, { instrumentAudio: true });
    let healthy = false;
    const printStatus = () => ({
      venueId: fixtures.VENUE_A1,
      serverTime: new Date().toISOString(),
      printer: {
        printerId: "printer-hot",
        name: "Chaud",
        vendor: "epson",
        mode: "emulator",
        online: true,
        status: healthy ? "ok" : "degraded",
      },
      printers: [
        {
          id: "printer-hot",
          name: "Chaud",
          vendor: "epson",
          mode: "emulator",
          station: "chaud",
          online: true,
          status: healthy ? "ok" : "degraded",
          health: {
            status: healthy ? "ok" : "degraded",
            mode: "emulator",
            vendor: "epson",
            online: true,
            queueDepth: healthy ? 0 : 1,
            printed: 1,
            failed: healthy ? 0 : 1,
            dlq: 0,
            lastError: healthy ? null : "paper_jam",
          },
        },
        ...(healthy
          ? []
          : [
              {
                id: "printer-bar",
                name: "Bar",
                vendor: "star",
                mode: "tcp",
                station: "bar",
                online: false,
                status: "offline",
                health: {
                  status: "offline",
                  mode: "tcp",
                  vendor: "star",
                  online: false,
                  queueDepth: 1,
                  printed: 0,
                  failed: 0,
                  dlq: 0,
                  lastError: "printer_offline",
                },
              },
            ]),
      ],
      alerts: healthy
        ? []
        : [
            {
              id: "alert_job_1",
              severity: "warning",
              code: "print_job_failed",
              printerId: "printer-hot",
              printerName: "Chaud",
              station: "chaud",
              jobId: "prj_1",
              attempts: 1,
              nextAttemptAt: null,
              error: "paper_jam",
              createdAt: new Date().toISOString(),
            },
            {
              id: "alert_printer_bar",
              severity: "warning",
              code: "printer_offline",
              printerId: "printer-bar",
              printerName: "Bar",
              station: "bar",
              jobId: null,
              attempts: null,
              nextAttemptAt: null,
              error: "printer_offline",
              createdAt: new Date().toISOString(),
            },
          ],
      routes: [],
    });
    await context.route("http://hub.local:4000/**", async (route) => {
      await route.fulfill({
        status: 200,
        headers: {
          "access-control-allow-origin": "*",
          "content-type": "application/json",
        },
        body: JSON.stringify(printStatus()),
      });
    });
    try {
      await signInKds(page);
      const cards = page.locator("[data-kds-ticket]");
      await expect(cards).toHaveCount(1);
      const status = page.getByTestId("kds-printer-status");
      await expect(status).toHaveAttribute("data-printer-state", "degraded", {
        timeout: 10_000,
      });
      await expect(page.getByTestId("kds-printer-alert-count")).toContainText("2");
      const strip = page.getByTestId("kds-printer-strip");
      await expect(strip).toBeVisible();
      await expect(strip).toContainText("Impression en retard");
      await expect(strip).toContainText("Impression indisponible — billets à l'écran");
      await expect(page.getByTestId("kds-printer-alert-alert_job_1")).toContainText(
        "Chaud · Chaud",
      );
      await expect(page.getByTestId("kds-printer-alert-alert_printer_bar")).toContainText(
        "Bar · Bar",
      );
      await expect(cards).toHaveCount(1);

      healthy = true;
      await page.getByRole("button", { name: "Actualiser les billets" }).click();
      await expect(status).toHaveAttribute("data-printer-state", "ok", { timeout: 10_000 });
      await expect(strip).toHaveCount(0);
      await expect(cards).toHaveCount(1);
    } finally {
      await context.close();
    }
  });
});
