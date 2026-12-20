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
  TENANT_A: string;
  VENUE_A1: string;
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
  timeoutMs = 8_000,
): Promise<T> {
  const startedAt = Date.now();
  let last: T | null | undefined | false = false;
  while (Date.now() - startedAt < timeoutMs) {
    last = await check();
    if (last) {
      return last;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  if (last) {
    return last;
  }
  throw new Error("Condition was not met before timeout");
}

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Courriel").fill(email);
  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
}

async function signInOwner(page: Page): Promise<void> {
  await signIn(page, fixtures.EMAILS.ownerA, fixtures.PASSWORDS.ownerA);
  await expect(page.getByRole("heading", { name: "Choisir l’établissement" })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
  await expect(page.getByText("Test Venue A1").first()).toBeVisible();
}

async function createFloor(page: Page, name: string): Promise<void> {
  await page.goto("/floor");
  await expect(page.getByRole("heading", { name: "Plan de salle" })).toBeVisible();
  await page.getByRole("button", { name: "Nouveau plancher" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nom").fill(name);
  await dialog.getByRole("button", { name: "Créer le plancher" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("tab", { name })).toBeVisible();
  await expect(page.getByRole("application", { name: "Canevas du plan de salle" })).toBeVisible();
}

async function saveDraft(page: Page): Promise<void> {
  const put = page
    .waitForResponse(
      (response) => response.request().method() === "PUT" && response.url().includes("/floors/"),
      { timeout: 4_000 },
    )
    .catch(() => null);
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  const response = await put;
  if (response) {
    expect(response.ok(), await response.text()).toBe(true);
  }
}

async function tableButton(page: Page, label: string, seats = 4) {
  return page.getByRole("button", { name: `Table ${label}, ${seats} places` });
}

async function readNumber(page: Page, label: string): Promise<number> {
  const value = await page.getByLabel(label, { exact: true }).inputValue();
  return Number(value);
}

async function fillNumber(page: Page, label: string, value: number): Promise<void> {
  await page.getByLabel(label, { exact: true }).fill(String(value));
}

test.describe("floor plan editor (STEP-008)", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(180_000);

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

  test("hosts cannot open the editor; the empty state offers a new floor", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await signIn(page, fixtures.EMAILS.hostA, fixtures.PASSWORDS.hostA);
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
    await page.goto("/floor");
    await expect(page.getByText("Accès réservé")).toBeVisible();
    await expect(page.getByText("Demandez à un gérant")).toBeVisible();
    await context.close();
  });

  test("creates tables, sections, objects, and joins with snapping, keyboard nudges, undo/redo, and draft save", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInOwner(page);
    await createFloor(page, "Salle E2E");

    // Palette adds a rectangle and selects it in the inspector/table list.
    await page.getByRole("button", { name: "Rectangle", exact: true }).click();
    await expect(await tableButton(page, "T01", 4)).toBeVisible();
    await page.getByLabel("Libellé", { exact: true }).fill("D01");
    await expect(await tableButton(page, "D01", 4)).toBeVisible();
    await fillNumber(page, "Largeur", 128);
    await fillNumber(page, "Hauteur", 96);
    await fillNumber(page, "X", 80);
    await fillNumber(page, "Y", 80);
    await fillNumber(page, "Rotation", 90);
    await expect.poll(() => readNumber(page, "Rotation")).toBe(90);
    await fillNumber(page, "Rotation", 0);

    // Add a round table and configure it adjacent to D01.
    await page.getByRole("button", { name: "Ronde", exact: true }).click();
    await page.getByLabel("Libellé", { exact: true }).fill("D02");
    await expect(await tableButton(page, "D02", 2)).toBeVisible();
    await fillNumber(page, "X", 220);
    await fillNumber(page, "Y", 80);

    // Drag D01 on the Konva canvas and verify the 8 px snap.
    await (await tableButton(page, "D01", 4)).click();
    const xBeforeDrag = await readNumber(page, "X");
    const yBeforeDrag = await readNumber(page, "Y");
    const canvas = page.getByRole("application", { name: "Canevas du plan de salle" });
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (!box) {
      throw new Error("Canvas has no bounding box");
    }
    const zoom = Math.min((box.width - 96) / 1200, (box.height - 96) / 800);
    const panX = (box.width - 1200 * zoom) / 2;
    const panY = (box.height - 800 * zoom) / 2;
    const tableCenterX = 80 + 128 / 2;
    const tableCenterY = 80 + 96 / 2;
    const screenX = box.x + panX + tableCenterX * zoom;
    const screenY = box.y + panY + tableCenterY * zoom;
    await page.mouse.move(screenX, screenY);
    await page.mouse.down();
    await page.mouse.move(screenX + 60, screenY + 30, { steps: 6 });
    await page.mouse.up();
    const xAfterDrag = await waitFor(async () => {
      const value = await readNumber(page, "X");
      return value !== xBeforeDrag ? value : null;
    });
    const yAfterDrag = await readNumber(page, "Y");
    expect(xAfterDrag % 8).toBe(0);
    expect(yAfterDrag % 8).toBe(0);
    expect(yAfterDrag).not.toBe(yBeforeDrag);

    // Keyboard: arrows nudge 1 px, Shift+arrows 8 px, undo/redo restore.
    await (await tableButton(page, "D01", 4)).click();
    const xStart = await readNumber(page, "X");
    const yStart = await readNumber(page, "Y");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => readNumber(page, "X")).toBe(xStart + 1);
    await page.keyboard.press("Shift+ArrowDown");
    await expect.poll(() => readNumber(page, "Y")).toBe(yStart + 8);
    await page.getByRole("button", { name: "Annuler", exact: true }).click();
    await expect.poll(() => readNumber(page, "Y")).toBe(yStart);
    await page.getByRole("button", { name: "Rétablir", exact: true }).click();
    await expect.poll(() => readNumber(page, "Y")).toBe(yStart + 8);
    // Undo the extra pixel before joining.
    await page.getByRole("button", { name: "Annuler", exact: true }).click();
    await page.keyboard.press("Control+z");
    await expect.poll(() => readNumber(page, "X")).toBe(xStart);

    // Re-set exact positions for an adjacent join and check multi-select/align.
    await fillNumber(page, "X", 80);
    await fillNumber(page, "Y", 80);
    await (await tableButton(page, "D02", 2)).click();
    await fillNumber(page, "X", 216);
    await fillNumber(page, "Y", 100);
    await (await tableButton(page, "D01", 4)).click();
    await (await tableButton(page, "D02", 2)).click({ modifiers: ["Shift"] });
    await expect(page.getByText("2 tables sélectionnées")).toBeVisible();
    await page.getByRole("button", { name: "Aligner en haut", exact: true }).click();
    await (await tableButton(page, "D02", 2)).click();
    await expect.poll(() => readNumber(page, "Y")).toBe(80);
    await (await tableButton(page, "D01", 4)).click();
    await (await tableButton(page, "D02", 2)).click({ modifiers: ["Shift"] });
    await page.getByRole("button", { name: "Joindre les tables", exact: true }).click();
    await expect(page.getByText("Jointure ajoutée.")).toBeVisible();
    await expect(page.getByText("D01 ↔ D02")).toBeVisible();

    // Section create/edit/delete and wall/label objects.
    await page.getByRole("button", { name: "Section", exact: true }).click();
    await page.getByLabel("Nom", { exact: true }).fill("Terrasse");
    await expect(page.getByRole("button", { name: "Section B — Terrasse" })).toBeVisible();
    await page.getByRole("button", { name: "Supprimer la section Terrasse" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Supprimer la section ?" })).toBeVisible();
    await dialog.getByRole("button", { name: "Supprimer", exact: true }).click();
    await expect(page.getByRole("button", { name: "Section B — Terrasse" })).toBeHidden();

    await page.getByRole("button", { name: "Mur", exact: true }).click();
    await expect(page.getByLabel("Largeur", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Étiquette", exact: true }).click();
    await page.getByLabel("Texte", { exact: true }).fill("Bar");
    await expect(page.getByLabel("Texte", { exact: true })).toHaveValue("Bar");

    await saveDraft(page);
    const saved = await waitFor(async () => {
      const result = await rows<{ status: string; version: number; id: string }>(
        "select id, status, version from floor where tenant_id = $1 and name = $2",
        [fixtures.TENANT_A, "Salle E2E"],
      );
      return result[0]?.status === "draft" ? result[0] : null;
    });
    const tables = await rows<{ label: string; x: number; y: number }>(
      'select label, x, y from "table" where floor_id = $1 order by label',
      [saved.id],
    );
    expect(tables.map((table) => table.label)).toEqual(["D01", "D02"]);
    expect(tables.every((table) => table.x % 8 === 0 && table.y % 8 === 0)).toBe(true);
    const joins = await rows<{ count: string }>(
      'select count(*)::text as count from table_join where venue_id = $1 and table_a_id in (select id from "table" where floor_id = $2)',
      [fixtures.VENUE_A1, saved.id],
    );
    expect(Number(joins[0]?.count)).toBe(1);

    // New draft floors can be deleted from the editor after confirmation.
    await page.getByRole("button", { name: "Nouveau plancher" }).click();
    const newDialog = page.getByRole("dialog");
    await newDialog.getByLabel("Nom").fill("Plancher temporaire");
    await newDialog.getByRole("button", { name: "Créer le plancher" }).click();
    await expect(newDialog).toBeHidden();
    await expect(page.getByRole("tab", { name: "Plancher temporaire" })).toBeVisible();
    await page.getByRole("button", { name: "Supprimer le brouillon", exact: true }).click();
    const deleteDialog = page.getByRole("dialog");
    await expect(
      deleteDialog.getByRole("heading", { name: "Supprimer le brouillon ?" }),
    ).toBeVisible();
    await deleteDialog.getByRole("button", { name: "Supprimer", exact: true }).click();
    await expect(page.getByRole("tab", { name: "Plancher temporaire" })).toBeHidden();
    await expect(page.getByRole("tab", { name: "Salle E2E" })).toBeVisible();
  });

  test("blocks invalid publishes, publishes immutable versions, updates preview devices, and keeps history", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInOwner(page);
    await createFloor(page, "Salle Publication");

    await page.getByRole("button", { name: "Rectangle", exact: true }).click();
    await page.getByLabel("Libellé", { exact: true }).fill("D01");
    await fillNumber(page, "X", 100);
    await fillNumber(page, "Y", 100);

    await page.getByRole("button", { name: "Rectangle", exact: true }).click();
    await page.getByLabel("Libellé", { exact: true }).fill("D02");
    await fillNumber(page, "X", 120);
    await fillNumber(page, "Y", 110);

    await page.getByRole("button", { name: "Publier", exact: true }).click();
    let publishDialog = page.getByRole("dialog");
    await expect(publishDialog.getByRole("heading", { name: "Publier le plan" })).toBeVisible();
    await expect(publishDialog.getByText(/se chevauchent/)).toBeVisible();
    await expect(publishDialog.getByText(/D01/)).toBeVisible();
    await expect(publishDialog.getByText(/D02/)).toBeVisible();
    await expect(
      publishDialog.getByRole("button", { name: "Publier", exact: true }),
    ).toBeDisabled();
    await publishDialog.getByRole("button", { name: "Annuler", exact: true }).click();
    await expect(publishDialog).toBeHidden();

    // Duplicate labels are also blocked before saving.
    await (await tableButton(page, "D02", 4)).click();
    await page.getByLabel("Libellé", { exact: true }).fill("D01");
    await page.getByRole("button", { name: "Publier", exact: true }).click();
    publishDialog = page.getByRole("dialog");
    await expect(publishDialog.getByText(/utilisé plus d'une fois/)).toBeVisible();
    await expect(
      publishDialog.getByRole("button", { name: "Publier", exact: true }),
    ).toBeDisabled();
    await publishDialog.getByRole("button", { name: "Annuler", exact: true }).click();
    await page.getByLabel("Libellé", { exact: true }).fill("D02");

    // Fix the overlap, save the draft, and open a second device in preview.
    await fillNumber(page, "X", 300);
    await fillNumber(page, "Y", 100);
    await saveDraft(page);

    const secondPage = await context.newPage();
    await secondPage.setViewportSize({ width: 1440, height: 900 });
    await secondPage.goto("/floor");
    await expect(secondPage.getByRole("heading", { name: "Plan de salle" })).toBeVisible();
    await secondPage.getByRole("button", { name: "Aperçu", exact: true }).click();
    await expect(
      secondPage.getByRole("heading", { name: "Aperçu du tableau d'accueil" }),
    ).toBeVisible();
    await expect(secondPage.getByText("Aucun plan publié pour le moment.")).toBeVisible();

    await page.getByRole("button", { name: "Publier", exact: true }).click();
    publishDialog = page.getByRole("dialog");
    await expect(publishDialog.getByText("Aucune erreur détectée.")).toBeVisible();
    await expect(publishDialog.getByText(/Le service est en cours/)).toBeVisible();
    await Promise.all([
      page.waitForResponse(
        (response) => response.request().method() === "POST" && response.url().includes("/publish"),
      ),
      publishDialog.getByRole("button", { name: "Publier", exact: true }).click(),
    ]);
    await expect(publishDialog).toBeHidden();
    await expect(page.getByText("Plan publié — version 1.")).toBeVisible();

    // A second device in preview refreshes within 5 seconds after publish.
    await expect(secondPage.getByRole("tab", { name: "Salle Publication" })).toBeVisible({
      timeout: 5_000,
    });
    await expect(secondPage.locator("aside").getByText("D01")).toBeVisible();
    await secondPage.close();

    const floorV1 = await waitFor(async () => {
      const result = await rows<{
        id: string;
        status: string;
        version: number;
        published_at: string | null;
      }>("select id, status, version, published_at from floor where tenant_id = $1 and name = $2", [
        fixtures.TENANT_A,
        "Salle Publication",
      ]);
      return result[0]?.status === "published" ? result[0] : null;
    });
    expect(floorV1.version).toBe(1);
    expect(floorV1.published_at).not.toBeNull();
    const audit = await rows<{ action: string }>(
      "select action from audit_event where tenant_id = $1 and action = 'floor.published'",
      [fixtures.TENANT_A],
    );
    expect(audit.length).toBe(1);

    // Preview renders the published layout.
    await page.getByRole("button", { name: "Aperçu", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Aperçu du tableau d'accueil" })).toBeVisible();
    await expect(page.locator("aside").getByText("D01")).toBeVisible();
    await page.getByRole("button", { name: "Quitter l'aperçu", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Plan de salle" })).toBeVisible();

    // Editing published v1 saves draft v2 only; v1 stays immutable.
    await (await tableButton(page, "D01", 4)).click();
    await fillNumber(page, "X", 140);
    await saveDraft(page);
    const versions = await waitFor(async () => {
      const result = await rows<{
        id: string;
        status: string;
        version: number;
        x: number | null;
      }>(
        `select f.id, f.status, f.version,
                (select t.x from "table" t where t.floor_id = f.id and t.label = 'D01') as x
         from floor f
         where f.tenant_id = $1 and f.name = $2
         order by f.version asc`,
        [fixtures.TENANT_A, "Salle Publication"],
      );
      return result.length >= 2 && result[1]?.status === "draft" ? result : null;
    });
    expect(versions.map((version) => [version.version, version.status])).toEqual([
      [1, "published"],
      [2, "draft"],
    ]);
    expect(versions[0]?.x).toBe(100);
    expect(versions[1]?.x).toBe(140);

    // History shows both versions and can restore v1 into the draft.
    await page.getByRole("button", { name: "Historique", exact: true }).click();
    const historyDialog = page.getByRole("dialog");
    await expect(
      historyDialog.getByRole("heading", { name: "Historique des versions" }),
    ).toBeVisible();
    await expect(historyDialog.getByText("Version 1")).toBeVisible();
    await expect(historyDialog.getByText("Version 2")).toBeVisible();
    await historyDialog
      .getByRole("listitem")
      .filter({ hasText: "Version 1" })
      .getByRole("button", { name: "Restaurer en brouillon" })
      .click();
    await expect(historyDialog).toBeHidden();
    await expect(page.getByText("Version chargée comme brouillon.")).toBeVisible();
    await saveDraft(page);
    const restored = await waitFor(async () => {
      const result = await rows<{ x: number | null }>(
        `select (select t.x from "table" t where t.floor_id = f.id and t.label = 'D01') as x
         from floor f
         where f.tenant_id = $1 and f.name = $2 and f.status = 'draft'`,
        [fixtures.TENANT_A, "Salle Publication"],
      );
      return result[0]?.x === 100 ? result[0] : null;
    });
    expect(restored.x).toBe(100);

    // Publish draft v2; the published list now serves version 2.
    await page.getByRole("button", { name: "Publier", exact: true }).click();
    publishDialog = page.getByRole("dialog");
    await Promise.all([
      page.waitForResponse(
        (response) => response.request().method() === "POST" && response.url().includes("/publish"),
      ),
      publishDialog.getByRole("button", { name: "Publier", exact: true }).click(),
    ]);
    await expect(page.getByText("Plan publié — version 2.")).toBeVisible();
    const publishedVersions = await rows<{ version: number; status: string }>(
      "select version, status from floor where tenant_id = $1 and name = $2 order by version",
      [fixtures.TENANT_A, "Salle Publication"],
    );
    expect(publishedVersions).toEqual([
      { version: 1, status: "published" },
      { version: 2, status: "published" },
    ]);
  });
});
