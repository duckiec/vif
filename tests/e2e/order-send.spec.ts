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
  mfaA: string;
  ownerB: string;
  multiTenant: string;
}

interface FixturesModule {
  EMAILS: FixtureAccounts;
  PASSWORDS: FixtureAccounts;
  USER_IDS: FixtureAccounts;
  APPROVAL_PINS: { ownerA: string; managerA: string };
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

const TABLET_URL = "http://localhost:8081";
const FLOOR = "flr_e2e_ord_salle";
const SECTION = "sec_e2e_ord_a";
const TABLE = "tbl_e2e_ord_d02";
const SESSION = "tses_e2e_ord_1";
const ORDER = "ord_e2e_ord_1";
const CHECK = "chk_e2e_ord_1";
const GUEST = "gst_e2e_ord_camille";
const STATION_CHAUD = "stn_e2e_ord_chaud";
const ITEM = {
  poulet: "mit_e2e_ord_poulet",
  burger: "mit_e2e_ord_burger",
  saumon: "mit_e2e_ord_saumon",
  frites: "mit_e2e_ord_frites",
  soldOut: "mit_e2e_ord_86",
  unavailable: "mit_e2e_ord_unavailable",
  cocktail: "mit_e2e_ord_cocktail",
};
const MODIFIER = {
  cuissonGroup: "mgr_e2e_ord_cuisson",
  ajoutsGroup: "mgr_e2e_ord_ajouts",
  saignant: "mop_e2e_ord_saignant",
  bienCuit: "mop_e2e_ord_bien_cuit",
  bacon: "mop_e2e_ord_bacon",
  cheddar: "mop_e2e_ord_cheddar",
  oeuf: "mop_e2e_ord_oeuf",
};

let pool: TestPool | undefined;
let fixtures: FixturesModule;

async function loadDist(relativePath: string): Promise<Record<string, unknown>> {
  return (await import(pathToFileURL(join(process.cwd(), relativePath)).href)) as Record<
    string,
    unknown
  >;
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

async function setupOrderingFixture(): Promise<void> {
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
     values ($1, $2, $3, $4, $5, 'D02', 4, 'square', 60, 60, 96, 72, 'seated')`,
    [TABLE, tenant, venue, FLOOR, SECTION],
  );
  await pool.query(
    `insert into station (id, tenant_id, venue_id, name, sort_order)
     values ($1, $2, $3, 'chaud', 1)`,
    [STATION_CHAUD, tenant, venue],
  );
  await pool.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ('menu_e2e_ord_v1', $1, $2, 'Dîner', 'fr-CA', 1, 'published', now())`,
    [tenant, venue],
  );
  await pool.query(
    `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
     values
       ('cat_e2e_ord_plats', $1, $2, 'menu_e2e_ord_v1', 'Plats principaux', 'Mains', 1),
       ('cat_e2e_ord_boissons', $1, $2, 'menu_e2e_ord_v1', 'Boissons', 'Drinks', 2)`,
    [tenant, venue],
  );
  const items: Array<
    [string, string, string, string, number, string, boolean, string, string | null]
  > = [
    [
      ITEM.poulet,
      "cat_e2e_ord_plats",
      "Poulet rôti",
      "Roast chicken",
      2800,
      "[]",
      true,
      "prepared_food",
      null,
    ],
    [
      ITEM.burger,
      "cat_e2e_ord_plats",
      "Burger Orme",
      "Orme burger",
      2200,
      '["wheat","milk"]',
      true,
      "prepared_food",
      null,
    ],
    [
      ITEM.saumon,
      "cat_e2e_ord_plats",
      "Saumon poêlé",
      "Pan-seared salmon",
      3400,
      '["fish"]',
      true,
      "prepared_food",
      null,
    ],
    [
      ITEM.frites,
      "cat_e2e_ord_plats",
      "Frites maison",
      "House fries",
      900,
      "[]",
      true,
      "prepared_food",
      null,
    ],
    [
      ITEM.soldOut,
      "cat_e2e_ord_plats",
      "Tartare épuisé",
      "Sold out tartare",
      2100,
      "[]",
      true,
      "prepared_food",
      null,
    ],
    [
      ITEM.unavailable,
      "cat_e2e_ord_plats",
      "Plat retiré",
      "Removed dish",
      1900,
      "[]",
      false,
      "prepared_food",
      null,
    ],
    [
      ITEM.cocktail,
      "cat_e2e_ord_boissons",
      "Cocktail du jour",
      "Daily cocktail",
      1400,
      "[]",
      true,
      "beverage",
      '{"kind":"cocktail"}',
    ],
  ];
  for (const [
    id,
    categoryId,
    nameFr,
    nameEn,
    priceCents,
    allergens,
    available,
    taxClass,
    metadata,
  ] of items) {
    await pool.query(
      `insert into menu_item
         (id, tenant_id, venue_id, category_id, name_fr, name_en, description_fr, description_en,
          price_cents, cost_cents, tax_class, allergens, dietary, available, station_id, metadata,
          sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 500, $10, $11::jsonb, '[]'::jsonb, $12, $13,
               coalesce($14::jsonb, '{"kind":"food","food":true}'::jsonb), 1)`,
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
        taxClass,
        allergens,
        available,
        STATION_CHAUD,
        metadata,
      ],
    );
  }
  await pool.query(
    `insert into modifier_group
       (id, tenant_id, venue_id, menu_item_id, name_fr, name_en, "min", "max", required, sort_order)
     values
       ($1, $3, $4, $5, 'Cuisson', 'Doneness', 1, 1, true, 1),
       ($2, $3, $4, $5, 'Ajouts', 'Add-ons', 0, 2, false, 2)`,
    [MODIFIER.cuissonGroup, MODIFIER.ajoutsGroup, tenant, venue, ITEM.burger],
  );
  await pool.query(
    `insert into modifier_option
       (id, tenant_id, venue_id, group_id, name_fr, name_en, price_delta_cents, allergens, sort_order)
     values
       ($1, $8, $9, $2, 'Saignant', 'Rare', 0, '[]'::jsonb, 1),
       ($3, $8, $9, $2, 'Bien cuit', 'Well done', 0, '[]'::jsonb, 2),
       ($4, $8, $9, $5, 'Bacon', 'Bacon', 300, '["sulphites"]'::jsonb, 1),
       ($6, $8, $9, $5, 'Cheddar vieilli', 'Aged cheddar', 200, '["milk"]'::jsonb, 2),
       ($7, $8, $9, $5, 'Œuf', 'Egg', 200, '["eggs"]'::jsonb, 3)`,
    [
      MODIFIER.saignant,
      MODIFIER.cuissonGroup,
      MODIFIER.bienCuit,
      MODIFIER.bacon,
      MODIFIER.ajoutsGroup,
      MODIFIER.cheddar,
      MODIFIER.oeuf,
      tenant,
      venue,
    ],
  );
  await pool.query(
    `insert into item_86 (id, tenant_id, venue_id, menu_item_id, reason, actor_id)
     values ('i86_e2e_ord_tartare', $1, $2, $3, 'Rupture', $4)`,
    [tenant, venue, ITEM.soldOut, fixtures.USER_IDS.managerA],
  );
  await pool.query(
    `insert into guest (id, tenant_id, name, phone, email)
     values ($1, $2, 'Camille Tremblay', '+15145550911', 'camille.order-e2e@example.test')`,
    [GUEST, tenant],
  );
  await pool.query(
    `insert into guest_allergy (id, tenant_id, guest_id, allergen, severity)
     values ('gal_e2e_ord_fish', $1, $2, 'fish', 'severe'),
            ('gal_e2e_ord_milk', $1, $2, 'milk', 'mild')`,
    [tenant, GUEST],
  );
  await pool.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, guest_id, covers, server_id, status, opened_at)
     values ($1, $2, $3, $4, $5, 3, $6, 'open', now() - interval '6 minutes')`,
    [SESSION, tenant, venue, TABLE, GUEST, fixtures.USER_IDS.serverA],
  );
  await pool.query(
    `insert into "order" (id, tenant_id, venue_id, table_session_id, server_id, status, channel)
     values ($1, $2, $3, $4, $5, 'open', 'dine_in')`,
    [ORDER, tenant, venue, SESSION, fixtures.USER_IDS.serverA],
  );
  await pool.query(
    `insert into "check" (id, tenant_id, venue_id, order_id, status)
     values ($1, $2, $3, $4, 'open')`,
    [CHECK, tenant, venue, ORDER],
  );
}

async function openServer(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width: 1194, height: 834 } });
  const page = await context.newPage();
  await page.goto(`${TABLET_URL}/server`);
  await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible({
    timeout: 120_000,
  });
  await page.getByLabel("Courriel").fill(fixtures.EMAILS.serverA);
  await page.getByLabel("Mot de passe").fill(fixtures.PASSWORDS.serverA);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: "Tables ouvertes" })).toBeVisible({
    timeout: 30_000,
  });
  return { context, page };
}

async function openTable(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^Table D02,/ }).click();
  await expect(page.getByRole("heading", { name: "Table D02 · 3 couverts" })).toBeVisible();
}

async function quickAdd(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: `Ajouter ${name} à la commande` }).click();
}

test.describe("server ordering (STEP-015)", () => {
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
    await setupOrderingFixture();
  });

  test.afterAll(async () => {
    if (pool) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("sends a common item in three taps with seat, course, price snapshot, totals, KDS ticket, and order.sent", async ({
    browser,
  }) => {
    const { context, page } = await openServer(browser);
    try {
      await expect(page.getByRole("button", { name: /^Table D02, 3 couverts,/ })).toContainText(
        "Allergie : poisson (sévère) +1",
      );
      const startedAt = Date.now();
      await openTable(page);
      await quickAdd(page, "Poulet rôti");
      await expect(page.getByText("1 article(s) · 28,00 $")).toBeVisible();
      await page.getByRole("button", { name: "Envoyer en cuisine", exact: true }).click();
      await expect(page.getByRole("button", { name: "Envoyé", exact: true })).toBeVisible({
        timeout: 5_000,
      });
      await expect(page.getByRole("alert").filter({ hasText: "Envoyé en cuisine." })).toBeVisible();
      const elapsed = Date.now() - startedAt;
      expect(elapsed).toBeLessThan(3_000);

      const item = await waitFor(async () => {
        const result = await rows<{
          seat: number | null;
          course: string;
          status: string;
          price_cents: number;
          menu_item_id: string;
        }>(
          "select seat, course, status, price_cents, menu_item_id from order_item where order_id = $1",
          [ORDER],
        );
        return result[0];
      });
      expect(item).toMatchObject({
        seat: 1,
        course: "main",
        status: "sent",
        price_cents: 2800,
        menu_item_id: ITEM.poulet,
      });
      const check = await rows<{
        subtotal_cents: number;
        gst_cents: number;
        qst_cents: number;
        tax_cents: number;
        total_cents: number;
      }>(
        'select subtotal_cents, gst_cents, qst_cents, tax_cents, total_cents from "check" where id = $1',
        [CHECK],
      );
      expect(check[0]).toMatchObject({
        subtotal_cents: 2800,
        gst_cents: 140,
        qst_cents: 279,
        tax_cents: 419,
        total_cents: 3219,
      });
      const events = await rows<{ payload: Record<string, unknown> }>(
        "select payload from realtime_event where venue_id = $1 and event_type = 'order.sent'",
        [fixtures.VENUE_A1],
      );
      expect(events).toHaveLength(1);
      const firstEvent = events[0];
      const eventItems = firstEvent
        ? (firstEvent.payload.items as Array<Record<string, unknown>>)
        : [];
      expect(eventItems[0]).toMatchObject({
        menuItemId: ITEM.poulet,
        seat: 1,
        course: "main",
      });
      const ticket = await rows<{ station: string; course: string; status: string }>(
        `select kt.station, kt.course, kt.status from kds_ticket kt
         join kds_ticket_item kti on kti.ticket_id = kt.id
         where kt.order_id = $1`,
        [ORDER],
      );
      expect(ticket).toEqual([{ station: "chaud", course: "main", status: "fired" }]);
    } finally {
      await context.close();
    }
  });

  test("enforces modifier rules, preserves seats, warns on allergens with manager PIN for severe, and keeps held lines", async ({
    browser,
  }) => {
    const { context, page } = await openServer(browser);
    try {
      await openTable(page);

      // Required modifier blocks add until satisfied; optional max disables a third choice.
      await page.getByRole("button", { name: /^Burger Orme,/ }).click();
      await expect(page.getByRole("button", { name: "Ajouter à la commande" })).toBeDisabled();
      await expect(page.getByText("Choisissez une option.")).toBeVisible();
      await page.getByRole("radio", { name: "Saignant" }).click();
      await expect(page.getByRole("button", { name: "Ajouter à la commande" })).toBeEnabled();
      await page.getByRole("checkbox", { name: "Bacon" }).click();
      await page.getByRole("checkbox", { name: "Cheddar vieilli" }).click();
      await expect(page.getByRole("checkbox", { name: "Œuf" })).toBeDisabled();
      // Deselect cheddar so the burger total is 22,00 $ + 3,00 $ bacon = 25,00 $.
      await page.getByRole("checkbox", { name: "Cheddar vieilli" }).click();
      await page.getByRole("button", { name: "Ajouter à la commande" }).click();

      // Mild guest allergy (milk) requires guest confirmation, not a manager PIN.
      await expect(page.getByRole("heading", { name: "Alerte allergène" })).toBeVisible();
      await expect(page.getByText("lait (légère) — Camille Tremblay")).toBeVisible();
      await expect(page.getByRole("button", { name: "Ajouter quand même" })).toBeDisabled();
      await page.getByRole("checkbox", { name: /Confirmer avec l.invité/ }).click();
      await expect(page.getByLabel("PIN du gérant (6 chiffres)")).toHaveCount(0);
      await page.getByRole("button", { name: "Ajouter quand même" }).click();
      await expect(page.getByText("1 article(s) · 25,00 $")).toBeVisible();

      // Seat 2 assignment does not change the seat 1 burger.
      await page.getByRole("button", { name: "Place 2", exact: true }).click();
      await quickAdd(page, "Frites maison");
      await expect(page.getByText("2 article(s) · 34,00 $")).toBeVisible();
      await page.getByRole("button", { name: "Voir la commande" }).click();
      await expect(page.getByRole("heading", { name: "Commande" })).toBeVisible();
      await expect(page.getByText("Place 1", { exact: true })).toBeVisible();
      await expect(page.getByText("Place 2", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Modifier Burger Orme" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Modifier Frites maison" })).toBeVisible();

      // Hold fries; fired burger sends while held fries remain in the cart.
      await page.getByRole("button", { name: "Tenir", exact: true }).last().click();
      await expect(page.getByText("Tenue", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Garder", exact: true }).click();
      await page.getByRole("button", { name: "Envoyer en cuisine", exact: true }).click();
      await expect(page.getByRole("alert").filter({ hasText: "Envoyé en cuisine." })).toBeVisible();
      const fired = await waitFor(async () => {
        const result = await rows<{ menu_item_id: string; seat: number | null }>(
          "select menu_item_id, seat from order_item where order_id = $1",
          [ORDER],
        );
        return result[0];
      });
      expect(fired).toEqual({ menu_item_id: ITEM.burger, seat: 1 });
      await expect(page.getByText("1 article(s) · 9,00 $")).toBeVisible();
      await page.getByRole("button", { name: "Voir la commande" }).click();
      await expect(page.getByRole("button", { name: "Modifier Frites maison" })).toBeVisible();
      await page.getByRole("button", { name: "Retirer Frites maison" }).click();
      await page.getByRole("button", { name: "Garder", exact: true }).click();

      // Severe fish allergy requires checkbox + manager PIN; choosing else cancels the add.
      await quickAdd(page, "Saumon poêlé");
      await expect(page.getByRole("heading", { name: "Alerte allergène" })).toBeVisible();
      await expect(page.getByText("poisson (sévère) — Camille Tremblay")).toBeVisible();
      await page.getByRole("button", { name: "Choisir autre chose" }).click();
      await expect(page.getByRole("heading", { name: "Alerte allergène" })).toHaveCount(0);
      await expect(page.getByText("1 article(s) · 9,00 $")).toHaveCount(0);

      await quickAdd(page, "Saumon poêlé");
      await page.getByRole("checkbox", { name: /Confirmer avec l.invité/ }).click();
      await expect(page.getByRole("button", { name: "Ajouter quand même" })).toBeDisabled();
      const pinInput = page.getByLabel("PIN du gérant (6 chiffres)");
      await pinInput.fill("000000");
      await expect(page.getByRole("button", { name: "Ajouter quand même" })).toBeEnabled();
      await page.getByRole("button", { name: "Ajouter quand même" }).click();
      await expect(page.getByText("PIN du gérant non reconnu.")).toBeVisible();
      await pinInput.fill(fixtures.APPROVAL_PINS.managerA);
      await page.getByRole("button", { name: "Ajouter quand même" }).click();
      await expect(page.getByText("1 article(s) · 34,00 $")).toBeVisible();

      await page.getByRole("button", { name: "Envoyer en cuisine", exact: true }).click();
      const salmon = await waitFor(async () => {
        const result = await rows<{ menu_item_id: string }>(
          "select menu_item_id from order_item where order_id = $1 and menu_item_id = $2",
          [ORDER, ITEM.saumon],
        );
        return result[0];
      });
      expect(salmon.menu_item_id).toBe(ITEM.saumon);
      const approvals = await rows<{ consumed_at: Date | null }>(
        "select consumed_at from approval where venue_id = $1 and purpose = 'allergen_override'",
        [fixtures.VENUE_A1],
      );
      expect(approvals).toHaveLength(1);
      expect(approvals[0]?.consumed_at).not.toBeNull();
      const approvalAudits = await rows<{ actor_id: string | null; count: number }>(
        `select actor_id, count(*)::int as count from audit_event
         where action = 'approval.granted' and venue_id = $1 group by actor_id`,
        [fixtures.VENUE_A1],
      );
      expect(approvalAudits).toEqual([{ actor_id: fixtures.USER_IDS.managerA, count: 1 }]);
    } finally {
      await context.close();
    }
  });

  test("disables 86 items with substitutes and blocks sending a cart line that becomes 86", async ({
    browser,
  }) => {
    const { context, page } = await openServer(browser);
    try {
      await openTable(page);
      await expect(page.getByRole("button", { name: /^Tartare épuisé, .*Épuisé$/ })).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Ajouter Tartare épuisé à la commande" }),
      ).toBeDisabled();
      await page.getByRole("button", { name: /^Tartare épuisé,/ }).click();
      await expect(page.getByRole("heading", { name: "Article épuisé" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Suggestion : Poulet rôti" })).toBeVisible();
      await page.getByRole("button", { name: "Suggestion : Frites maison" }).click();
      await expect(page.getByRole("button", { name: "Ajouter à la commande" })).toBeVisible();
      await page.getByRole("button", { name: "Fermer", exact: true }).click();

      await quickAdd(page, "Frites maison");
      await expect(page.getByText("1 article(s) · 9,00 $")).toBeVisible();
      if (!pool) {
        throw new Error("Test pool is not initialized");
      }
      await pool.query(
        `insert into item_86 (id, tenant_id, venue_id, menu_item_id, reason, actor_id)
         values ('i86_e2e_ord_frites', $1, $2, $3, 'Plus de pommes de terre', $4)`,
        [fixtures.TENANT_A, fixtures.VENUE_A1, ITEM.frites, fixtures.USER_IDS.managerA],
      );
      await page.reload();
      await expect(page.getByRole("heading", { name: "Table D02 · 3 couverts" })).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.getByText("1 article(s) · 9,00 $")).toBeVisible();
      await page.getByRole("button", { name: "Voir la commande" }).click();
      await expect(
        page.getByText("Article épuisé — retirez-le ou choisissez un substitut."),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Envoyer en cuisine", exact: true }).last(),
      ).toBeDisabled();
      await expect(page.getByRole("button", { name: "Suggestion : Poulet rôti" })).toBeVisible();
      const items = await rows("select id from order_item where order_id = $1", [ORDER]);
      expect(items).toHaveLength(0);
      await page.getByRole("button", { name: "Retirer Frites maison" }).click();
      await expect(page.getByText("Aucun article dans la commande.")).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test("persists the cart across reloads and queues an offline send until reconnect without duplicates", async ({
    browser,
  }) => {
    const { context, page } = await openServer(browser);
    try {
      await openTable(page);
      await quickAdd(page, "Poulet rôti");
      await expect(page.getByText("1 article(s) · 28,00 $")).toBeVisible();
      await page.reload();
      await expect(page.getByRole("heading", { name: "Table D02 · 3 couverts" })).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.getByText("1 article(s) · 28,00 $")).toBeVisible();

      await context.setOffline(true);
      await page.getByRole("button", { name: "Envoyer en cuisine", exact: true }).click();
      await expect(
        page
          .getByRole("alert")
          .filter({ hasText: "Hors ligne : commande en attente de synchronisation." }),
      ).toBeVisible({ timeout: 10_000 });
      await page.getByRole("button", { name: "Voir la commande" }).click();
      await expect(page.getByText("En attente de synchronisation", { exact: true })).toBeVisible();
      await expect(page.getByText("Envoyé dès le retour du réseau.")).toBeVisible();
      expect(await rows("select id from order_item where order_id = $1", [ORDER])).toHaveLength(0);

      await context.setOffline(false);
      const sent = await waitFor(async () => {
        const result = await rows<{ menu_item_id: string; seat: number | null; status: string }>(
          "select menu_item_id, seat, status from order_item where order_id = $1",
          [ORDER],
        );
        return result[0];
      }, 25_000);
      expect(sent).toEqual({ menu_item_id: ITEM.poulet, seat: 1, status: "sent" });
      await expect(page.getByText("En attente de synchronisation", { exact: true })).toHaveCount(
        0,
        {
          timeout: 10_000,
        },
      );
      expect(await rows("select id from order_item where order_id = $1", [ORDER])).toHaveLength(1);
      expect(
        await rows("select id from order_send where venue_id = $1 and order_id = $2", [
          fixtures.VENUE_A1,
          ORDER,
        ]),
      ).toHaveLength(1);
      expect(
        await rows(
          "select seq from realtime_event where venue_id = $1 and event_type = 'order.sent'",
          [fixtures.VENUE_A1],
        ),
      ).toHaveLength(1);
    } finally {
      await context.close();
    }
  });
});
