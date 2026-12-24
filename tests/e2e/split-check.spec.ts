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
const FLOOR = "flr_e2e_chk_salle";
const SECTION = "sec_e2e_chk_a";
const TABLE = "tbl_e2e_chk_d02";
const SESSION = "tses_e2e_chk_1";
const ORDER = "ord_e2e_chk_1";
const CHECK = "chk_e2e_chk_1";
const GUEST = "gst_e2e_chk_camille";
const STATION = "stn_e2e_chk_chaud";
const ITEM = {
  a: "mit_e2e_chk_a",
  b: "mit_e2e_chk_b",
  shared: "mit_e2e_chk_shared",
};
const ORDER_ITEM = {
  a: "oit_e2e_chk_a",
  b: "oit_e2e_chk_b",
  shared: "oit_e2e_chk_shared",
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

async function setupCheckFixture(): Promise<void> {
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
     values ($1, $2, $3, $4, $5, 'D02', 4, 'square', 60, 60, 96, 72, 'ordering')`,
    [TABLE, tenant, venue, FLOOR, SECTION],
  );
  await pool.query(
    `insert into station (id, tenant_id, venue_id, name, sort_order)
     values ($1, $2, $3, 'chaud', 1)`,
    [STATION, tenant, venue],
  );
  await pool.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ('menu_e2e_chk_1', $1, $2, 'Dîner', 'fr-CA', 1, 'published', now())`,
    [tenant, venue],
  );
  await pool.query(
    `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
     values ('cat_e2e_chk_1', $1, $2, 'menu_e2e_chk_1', 'Plats', 'Mains', 1)`,
    [tenant, venue],
  );
  const items: Array<[string, string, string, number]> = [
    [ITEM.a, "Salade de saison", "Seasonal salad", 4000],
    [ITEM.b, "Saumon poêlé", "Pan-seared salmon", 6000],
    [ITEM.shared, "Frites à partager", "Shared fries", 1500],
  ];
  for (const [id, nameFr, nameEn, priceCents] of items) {
    await pool.query(
      `insert into menu_item
         (id, tenant_id, venue_id, category_id, name_fr, name_en, description_fr, description_en,
          price_cents, cost_cents, tax_class, allergens, dietary, available, station_id, metadata,
          sort_order)
       values ($1, $2, $3, 'cat_e2e_chk_1', $4, $5, $6, $7, $8, 400, 'prepared_food', '[]'::jsonb,
               '[]'::jsonb, true, $9, '{"kind":"food","food":true}'::jsonb, 1)`,
      [id, tenant, venue, nameFr, nameEn, `${nameFr}.`, `${nameEn}.`, priceCents, STATION],
    );
  }
  await pool.query(
    `insert into guest (id, tenant_id, name, phone, email)
     values ($1, $2, 'Camille Tremblay', '+15145550931', 'camille.split-e2e@example.test')`,
    [GUEST, tenant],
  );
  await pool.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, guest_id, covers, server_id, status, opened_at)
     values ($1, $2, $3, $4, $5, 2, $6, 'open', now() - interval '8 minutes')`,
    [SESSION, tenant, venue, TABLE, GUEST, fixtures.USER_IDS.serverA],
  );
  await pool.query(
    `insert into "order" (id, tenant_id, venue_id, table_session_id, server_id, status, channel)
     values ($1, $2, $3, $4, $5, 'open', 'dine_in')`,
    [ORDER, tenant, venue, SESSION, fixtures.USER_IDS.serverA],
  );
  await pool.query(
    `insert into "check"
       (id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents, gst_cents,
        qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents)
     values ($1, $2, $3, $4, 'open', 11500, 0, 575, 1147, 1722, 0, 0, 13222)`,
    [CHECK, tenant, venue, ORDER],
  );
  await pool.query(
    `insert into order_item
       (id, tenant_id, venue_id, order_id, menu_item_id, seat, course, qty, status, price_cents)
     values
       ($1, $2, $3, $4, $5, 1, 'starter', 1, 'sent', 4000),
       ($6, $2, $3, $4, $7, 2, 'main', 1, 'sent', 6000),
       ($8, $2, $3, $4, $9, null, 'main', 1, 'sent', 1500)`,
    [
      ORDER_ITEM.a,
      tenant,
      venue,
      ORDER,
      ITEM.a,
      ORDER_ITEM.b,
      ITEM.b,
      ORDER_ITEM.shared,
      ITEM.shared,
    ],
  );
  await pool.query(
    `insert into kds_ticket (id, tenant_id, venue_id, order_id, station, course, status)
     values ('kds_e2e_chk_1', $1, $2, $3, 'chaud', 'main', 'fired')`,
    [tenant, venue, ORDER],
  );
  await pool.query(
    `insert into kds_ticket_item (id, tenant_id, venue_id, ticket_id, order_item_id, status)
     values ('kdi_e2e_chk_a', $1, $2, 'kds_e2e_chk_1', $3, 'fired'),
            ('kdi_e2e_chk_b', $1, $2, 'kds_e2e_chk_1', $4, 'fired'),
            ('kdi_e2e_chk_s', $1, $2, 'kds_e2e_chk_1', $5, 'fired')`,
    [tenant, venue, ORDER_ITEM.a, ORDER_ITEM.b, ORDER_ITEM.shared],
  );
}

async function openServer(
  browser: Browser,
  credentials: { email: string; password: string },
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width: 1194, height: 834 } });
  const page = await context.newPage();
  await page.goto(`${TABLET_URL}/server`);
  await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible({
    timeout: 120_000,
  });
  await page.getByLabel("Courriel").fill(credentials.email);
  await page.getByLabel("Mot de passe").fill(credentials.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: "Tables ouvertes" })).toBeVisible({
    timeout: 30_000,
  });
  return { context, page };
}

async function openCheck(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^Table D02,/ }).click();
  await expect(page.getByRole("heading", { name: "Table D02 · 2 couverts" })).toBeVisible();
  await page.getByRole("button", { name: "Addition", exact: true }).click();
  await expect(page.getByRole("heading", { name: /^Addition #/ })).toBeVisible();
}

async function fillManagerApproval(page: Page, pin: string): Promise<void> {
  const pinInput = page.getByLabel("PIN du gérant (6 chiffres)");
  await expect(pinInput).toBeVisible();
  await pinInput.fill(pin);
}

test.describe("check management and splits (STEP-016)", () => {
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
    await setupCheckFixture();
  });

  test.afterAll(async () => {
    if (pool) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("splits by seat, shared weights, moves items with undo, saves amount/equal splits, and blocks close until settled", async ({
    browser,
  }) => {
    const { context, page } = await openServer(browser, {
      email: fixtures.EMAILS.serverA,
      password: fixtures.PASSWORDS.serverA,
    });
    try {
      await openCheck(page);
      // Open check with outstanding balance cannot close.
      await expect(page.getByText("Solde impayé : 132,22 $")).toBeVisible();
      await expect(page.getByRole("button", { name: /Fermer l.addition/ })).toBeDisabled();

      // Default seat split: seats 1/2 + shared item split 1:1.
      await expect(page.getByRole("button", { name: "Par siège" })).toBeVisible();
      await expect(page.getByText("Total 54,62 $")).toBeVisible();
      await expect(page.getByText("Total 77,60 $")).toBeVisible();
      await expect(page.getByText("Équilibré", { exact: true })).toBeVisible();

      // Custom shared weight 2:1 => 5000 / 6500 subtotals => 57,49 / 74,73 totals.
      await page.getByRole("button", { name: "Augmenter le poids de la place 1" }).click();
      await expect(page.getByText("Total 57,49 $")).toBeVisible();
      await expect(page.getByText("Total 74,73 $")).toBeVisible();
      await expect(page.getByText("Équilibré", { exact: true })).toBeVisible();

      // Move Saumon poêlé from seat 2 to seat 1; totals recompute.
      await page.getByRole("button", { name: "Déplacer Saumon poêlé vers la place 1" }).click();
      await expect(page.getByText("Total 126,47 $")).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Déplacer Saumon poêlé vers la place 2" }),
      ).toBeVisible();
      await expect(page.getByText("Équilibré", { exact: true })).toBeVisible();

      // Undo restores the previous draft (seat 2 and 2:1 weights).
      await page.getByRole("button", { name: "Annuler la dernière action" }).click();
      await expect(
        page.getByRole("button", { name: "Déplacer Saumon poêlé vers la place 1" }),
      ).toBeVisible();
      await expect(page.getByText("Total 57,49 $")).toBeVisible();
      await expect(page.getByRole("button", { name: "Annuler la dernière action" })).toBeEnabled();
      await page.getByRole("button", { name: "Annuler la dernière action" }).click();
      await expect(page.getByText("Total 54,62 $")).toBeVisible();
      await expect(page.getByRole("button", { name: "Annuler la dernière action" })).toBeDisabled();

      await page.getByRole("button", { name: "Créer les additions" }).click();
      await expect(page.getByText("Partage enregistré.")).toBeVisible();
      const saved = await waitFor(async () => {
        const result = await rows<{ kind: string; total: number; count: number }>(
          `select kind, sum(amount_cents)::int as total, count(*)::int as count
           from check_split where check_id = $1 and status = 'open' group by kind`,
          [CHECK],
        );
        return result[0];
      });
      expect(saved).toEqual({ kind: "seat", total: 13222, count: 2 });

      await page.getByRole("button", { name: "Remettre à zéro" }).click();
      await expect(page.getByText("Partage réinitialisé.")).toBeVisible();
      expect(await rows("select id from check_split where check_id = $1", [CHECK])).toEqual([]);

      // Amount split: 50 + 65 = 115 subtotal.
      await page.getByRole("button", { name: "Montants", exact: true }).click();
      await page.getByLabel("Payer 1").fill("50");
      await page.getByLabel("Payer 2").fill("65");
      await expect(page.getByText("Reste à répartir : 0,00 $")).toBeVisible();
      await expect(page.getByText("Équilibré", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Créer les additions" }).click();
      await expect(page.getByText("Partage enregistré.")).toBeVisible();
      const amountRows = await waitFor(async () => {
        const result = await rows<{ kind: string; count: number; total: number }>(
          `select kind, count(*)::int as count, sum(amount_cents)::int as total
           from check_split where check_id = $1 and status = 'open' group by kind`,
          [CHECK],
        );
        return result[0];
      });
      expect(amountRows).toEqual({ kind: "amount", count: 2, total: 13222 });

      // Equal split 3 ways.
      await page.getByRole("button", { name: "Égal", exact: true }).click();
      await page.getByRole("button", { name: "Augmenter le nombre de parts" }).click();
      await expect(page.getByText("3 parts", { exact: true })).toBeVisible();
      await expect(page.getByText("Équilibré", { exact: true })).toBeVisible();
      await expect(page.getByText("Total 44,09 $", { exact: true })).toHaveCount(1);
      await expect(page.getByText("Total 44,07 $", { exact: true })).toHaveCount(1);
      await expect(page.getByText("Total 44,06 $", { exact: true })).toHaveCount(1);

      // Pre-fire/ticket context untouched by split actions.
      const items = await rows<{ id: string; status: string }>(
        "select id, status from order_item where order_id = $1 order by id",
        [ORDER],
      );
      expect(items.every((item) => item.status === "sent")).toBe(true);
    } finally {
      await context.close();
    }
  });

  test("applies discount, void, and comp with reason + manager PIN approval and audits them", async ({
    browser,
  }) => {
    const { context, page } = await openServer(browser, {
      email: fixtures.EMAILS.serverA,
      password: fixtures.PASSWORDS.serverA,
    });
    try {
      await openCheck(page);

      // 10% discount via manager PIN.
      await page.getByRole("button", { name: "Remise", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Appliquer une remise" })).toBeVisible();
      await page.getByRole("textbox", { name: "Pourcentage" }).fill("10");
      await page.getByRole("button", { name: "Geste commercial", exact: true }).click();
      await fillManagerApproval(page, "000000");
      await page.getByRole("button", { name: "Confirmer", exact: true }).click();
      await expect(page.getByText("PIN du gérant non reconnu.")).toBeVisible();
      await page.getByLabel("PIN du gérant (6 chiffres)").fill(fixtures.APPROVAL_PINS.managerA);
      await page.getByRole("button", { name: "Confirmer", exact: true }).click();
      await expect(page.getByText("Ajustement enregistré.")).toBeVisible();
      await expect(page.getByText("119,00 $", { exact: true }).first()).toBeVisible();
      const discount = await waitFor(async () => {
        const result = await rows<{
          type: string;
          amount_cents: number;
          reason: string;
          approved_by: string | null;
        }>(
          "select type, amount_cents, reason, approved_by from discount where check_id = $1 order by created_at",
          [CHECK],
        );
        return result[0];
      });
      expect(discount).toEqual({
        type: "discount",
        amount_cents: 1150,
        reason: "Geste commercial",
        approved_by: fixtures.USER_IDS.managerA,
      });

      // Void a fired item via manager PIN.
      await page.getByRole("button", { name: "Retirer Salade de saison" }).click();
      await expect(page.getByRole("heading", { name: /Retirer l.article/ })).toBeVisible();
      await page.getByRole("button", { name: "Brûlé", exact: true }).click();
      await fillManagerApproval(page, fixtures.APPROVAL_PINS.managerA);
      await page.getByRole("button", { name: "Confirmer", exact: true }).click();
      await expect(page.getByText("Retiré", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Retirer Salade de saison" })).toHaveCount(0);
      const itemStatus = await waitFor(async () => {
        const result = await rows<{ status: string }>(
          "select status from order_item where id = $1",
          [ORDER_ITEM.a],
        );
        return result[0]?.status === "voided" ? result[0] : null;
      });
      expect(itemStatus.status).toBe("voided");
      const voids = await rows<{ reason: string; actor_id: string; approved_by: string | null }>(
        "select reason, actor_id, approved_by from void_log where order_item_id = $1",
        [ORDER_ITEM.a],
      );
      expect(voids).toEqual([
        {
          reason: "Brûlé",
          actor_id: fixtures.USER_IDS.serverA,
          approved_by: fixtures.USER_IDS.managerA,
        },
      ]);

      // Comp a shared item via manager PIN.
      await page.getByRole("button", { name: "Offrir Frites à partager" }).click();
      await expect(page.getByRole("heading", { name: "Offrir", exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Geste commercial", exact: true }).click();
      await fillManagerApproval(page, fixtures.APPROVAL_PINS.managerA);
      await page.getByRole("button", { name: "Confirmer", exact: true }).click();
      await expect(page.getByText("Ajustement enregistré.")).toBeVisible();
      const comp = await waitFor(async () => {
        const result = await rows<{
          type: string;
          amount_cents: number;
          reason: string;
          approved_by: string | null;
        }>(
          "select type, amount_cents, reason, approved_by from discount where check_id = $1 and type = 'comp'",
          [CHECK],
        );
        return result[0];
      });
      expect(comp).toEqual({
        type: "comp",
        amount_cents: 1500,
        reason: "Geste commercial",
        approved_by: fixtures.USER_IDS.managerA,
      });

      const audits = await rows<{ action: string; actor_id: string }>(
        `select distinct action, actor_id from audit_event
         where venue_id = $1 and action in ('check.discount_applied', 'order.item.voided', 'check.comp_applied')
         order by action`,
        [fixtures.VENUE_A1],
      );
      expect(audits).toEqual([
        { action: "check.comp_applied", actor_id: fixtures.USER_IDS.serverA },
        { action: "check.discount_applied", actor_id: fixtures.USER_IDS.serverA },
        { action: "order.item.voided", actor_id: fixtures.USER_IDS.serverA },
      ]);
      const approvals = await rows<{ purpose: string; consumed_at: Date | null }>(
        "select purpose, consumed_at from approval where venue_id = $1 order by purpose",
        [fixtures.VENUE_A1],
      );
      expect(approvals.map((entry) => entry.purpose).sort()).toEqual([
        "apply_comp",
        "apply_discount",
        "void_after_fire",
      ]);
      expect(approvals.every((entry) => entry.consumed_at !== null)).toBe(true);
      const approvedAudits = await rows<{ count: number }>(
        "select count(*)::int as count from audit_event where action = 'approval.granted' and venue_id = $1",
        [fixtures.VENUE_A1],
      );
      expect(approvedAudits[0]?.count).toBe(3);
    } finally {
      await context.close();
    }
  });

  test("manager comps a check to zero, closes it, and reopens it with reason and audit", async ({
    browser,
  }) => {
    const { context, page } = await openServer(browser, {
      email: fixtures.EMAILS.managerA,
      password: fixtures.PASSWORDS.managerA,
    });
    try {
      await openCheck(page);
      // Manager approval is direct (no PIN field).
      await page.getByRole("button", { name: /Offrir l.addition/ }).click();
      await expect(page.getByRole("heading", { name: "Offrir", exact: true })).toBeVisible();
      await expect(page.getByLabel("PIN du gérant (6 chiffres)")).toHaveCount(0);
      await page.getByRole("button", { name: "Geste commercial", exact: true }).click();
      await page.getByRole("button", { name: "Confirmer", exact: true }).click();
      await expect(page.getByText("Ajustement enregistré.")).toBeVisible();
      await expect(page.getByText("− 115,00 $", { exact: true })).toBeVisible();
      const closeButton = page.getByRole("button", { name: /Fermer l.addition/ });
      await expect(closeButton).toBeEnabled();
      await closeButton.click();
      await expect(page.getByText("Addition fermée.")).toBeVisible();
      await expect(page.getByText("Fermée", { exact: true })).toBeVisible();
      const closed = await waitFor(async () => {
        const result = await rows<{ status: string }>('select status from "check" where id = $1', [
          CHECK,
        ]);
        return result[0]?.status === "closed" ? result[0] : null;
      });
      expect(closed.status).toBe("closed");
      const closedAudit = await rows<{ actor_id: string; after: Record<string, unknown> }>(
        "select actor_id, after from audit_event where action = 'check.closed' and entity_id = $1",
        [CHECK],
      );
      expect(closedAudit).toHaveLength(1);
      expect(closedAudit[0]).toMatchObject({
        actor_id: fixtures.USER_IDS.managerA,
        after: { status: "closed", tableStatus: "dirty" },
      });

      // Reopen requires manager role + reason.
      await page.getByRole("button", { name: /Rouvrir l.addition/ }).click();
      await expect(page.getByRole("heading", { name: "Rouvrir l’addition" })).toBeVisible();
      const confirmReopen = page.getByRole("button", { name: "Confirmer", exact: true });
      await expect(confirmReopen).toBeDisabled();
      await page.getByLabel("Raison de la réouverture").fill("Correction pourboire");
      await expect(confirmReopen).toBeEnabled();
      await confirmReopen.click();
      await expect(page.getByText("Addition rouverte.")).toBeVisible();
      await expect(page.getByText("Ouverte", { exact: true })).toBeVisible();
      await expect(page.getByText("115,00 $", { exact: true })).toBeVisible();
      const reopened = await waitFor(async () => {
        const result = await rows<{ status: string }>('select status from "check" where id = $1', [
          CHECK,
        ]);
        return result[0]?.status === "open" ? result[0] : null;
      });
      expect(reopened.status).toBe("open");
      const reopenAudit = await rows<{ actor_id: string; after: Record<string, unknown> }>(
        "select actor_id, after from audit_event where action = 'check.reopened' and entity_id = $1",
        [CHECK],
      );
      expect(reopenAudit).toHaveLength(1);
      expect(reopenAudit[0]).toMatchObject({
        actor_id: fixtures.USER_IDS.managerA,
        after: { status: "open", reason: "Correction pourboire", tableStatus: "bill" },
      });
    } finally {
      await context.close();
    }
  });
});
