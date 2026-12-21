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
const TENANT = "tst_ten_a";
const VENUE = "tst_ven_a1";
const TABLES = {
  d01: "tbl_bk_d01",
  d02: "tbl_bk_d02",
  d03: "tbl_bk_d03",
  d04: "tbl_bk_d04",
  d05: "tbl_bk_d05",
  d06: "tbl_bk_d06",
};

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

async function setupBookingFixture(): Promise<void> {
  if (!pool) {
    throw new Error("Test pool is not initialized");
  }
  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ('flr_e2e_booking', $1, $2, 'Salle', 1200, 800, 1, 'published', now())`,
    [TENANT, VENUE],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values
       ('sec_e2e_booking_a', $1, $2, 'flr_e2e_booking', 'A', 'Façade', 'amber', 1),
       ('sec_e2e_booking_b', $1, $2, 'flr_e2e_booking', 'B', 'Arrière', 'indigo', 2)`,
    [TENANT, VENUE],
  );
  const definitions: Array<[string, string, number, string, string]> = [
    [TABLES.d01, "D01", 2, "sec_e2e_booking_a", "round"],
    [TABLES.d02, "D02", 2, "sec_e2e_booking_a", "square"],
    [TABLES.d03, "D03", 4, "sec_e2e_booking_a", "square"],
    [TABLES.d04, "D04", 4, "sec_e2e_booking_b", "square"],
    [TABLES.d05, "D05", 6, "sec_e2e_booking_b", "square"],
    [TABLES.d06, "D06", 8, "sec_e2e_booking_b", "square"],
  ];
  for (const [index, [id, label, seats, sectionId, shape]] of definitions.entries()) {
    await pool.query(
      `insert into "table"
         (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h,
          joinable, accessible, status)
       values ($1, $2, $3, 'flr_e2e_booking', $4, $5, $6, $7, $8, 80, 112, 80, false, false, 'available')`,
      [id, TENANT, VENUE, sectionId, label, seats, shape, 70 + index * 180],
    );
  }
}

test.describe("reservation booking and host book (STEP-010)", () => {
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
    await setupBookingFixture();
  });

  test.afterAll(async () => {
    if (pool) {
      await fixtures.cleanupFixtures(pool);
      await pool.end();
    }
  });

  test("public booking works in French at 390 px, prevents double-booking, and sends localized confirmation within 2 s", async ({
    browser,
  }) => {
    // Only one 2-top remains free: the first booking must remove the slot for everyone else.
    await pool!.query(`update "table" set status = 'blocked' where venue_id = $1 and id <> $2`, [
      VENUE,
      TABLES.d01,
    ]);
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto("/book/test-venue-a1");
    await expect(page.locator('main[data-hydrated="true"]')).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "fr-CA");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Réservez votre table");
    await expect(page.getByRole("heading", { name: "Date et party" })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);

    await page.getByLabel("Date").fill("2027-04-02");
    await page.getByRole("button", { name: "Choisir l'heure" }).click();
    await expect(page.getByRole("heading", { name: "Choisissez une heure" })).toBeVisible();
    const slotButton = page.getByRole("button", { name: "19:00", exact: true });
    await expect(slotButton).toBeVisible();
    await slotButton.click();
    await expect(page.getByRole("heading", { name: "Vos coordonnées" })).toBeVisible();
    await expect(page.getByText("Politique d'annulation").first()).toBeVisible();

    await page.getByLabel("Prénom", { exact: true }).fill("Camille");
    await page.getByLabel("Nom", { exact: true }).fill("Lavoie");
    await page.getByLabel("Téléphone", { exact: true }).fill("(514) 555-0711");
    await page.getByLabel("Courriel", { exact: true }).fill("camille.lavoie@example.test");
    await page.getByLabel("Notes (facultatif)", { exact: true }).fill("Près de la fenêtre");
    await page.getByLabel("J'ai pris connaissance de la politique d'annulation.").check();
    // Warm the Next dev route compiler so the measured booking is the request itself.
    await page.request.post("/api/public/venues/test-venue-a1/reservations", { data: {} });
    const started = Date.now();
    await page.getByRole("button", { name: "Confirmer la réservation" }).click();
    await expect(page.getByText("Réservation confirmée")).toBeVisible({ timeout: 5_000 });
    const elapsed = Date.now() - started;
    expect(elapsed).toBeLessThan(2_000);
    await expect(page.getByRole("heading", { name: /Au plaisir de vous recevoir/ })).toBeVisible();
    await expect(page.getByText(/^VIF-[A-Z0-9]+$/)).toBeVisible();
    await expect(page.getByText("100 Rue Test, Montréal (Québec) H2X 1A1")).toBeVisible();
    await expect(page.getByRole("link", { name: "Ouvrir l'itinéraire" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ajouter au calendrier" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Modifier ou annuler" })).toBeVisible();
    const finalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(finalOverflow).toBe(false);

    const reservationRows = (
      await pool!.query(
        `select id, source, status, guest_id, public_code from reservation where venue_id = $1`,
        [VENUE],
      )
    ).rows as Array<Record<string, unknown>>;
    expect(reservationRows).toHaveLength(1);
    expect(reservationRows[0]).toMatchObject({ source: "web", status: "confirmed" });
    const notifications = (
      await pool!.query(
        `select channel, template, status, payload from notification where guest_id = $1 order by channel`,
        [reservationRows[0]!.guest_id],
      )
    ).rows as Array<Record<string, unknown>>;
    expect(notifications.map((row) => row.channel).sort()).toEqual(["email", "sms"]);
    for (const notification of notifications) {
      expect(notification.template).toBe("reservation_confirmation");
      expect(notification.status).toBe("delivered");
      const payload = notification.payload as Record<string, unknown>;
      expect(payload.locale).toBe("fr-CA");
      expect(String(payload.subject)).toContain("confirmée");
    }

    // A second public visitor can no longer book 19:00 and is offered the waitlist.
    const secondContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const secondPage = await secondContext.newPage();
    await secondPage.goto("/book/test-venue-a1");
    await expect(secondPage.locator('main[data-hydrated="true"]')).toBeVisible();
    await secondPage.getByLabel("Date").fill("2027-04-02");
    await secondPage.getByRole("button", { name: "Choisir l'heure" }).click();
    await expect(secondPage.getByRole("heading", { name: "Choisissez une heure" })).toBeVisible();
    const unavailableSlot = secondPage.getByRole("button", { name: "19:00 - Complet" });
    await expect(unavailableSlot).toBeVisible();
    await expect(unavailableSlot).toBeDisabled();
    await expect(secondPage.getByRole("button", { name: "19:00", exact: true })).toHaveCount(0);
    await expect(
      secondPage.getByRole("button", { name: "Rejoindre la liste d'attente" }),
    ).toBeVisible();
    await secondContext.close();
    await context.close();
  });

  test("EN toggle switches the public booking mid-flow while preserving inputs and announces validation errors", async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto("/book/test-venue-a1");
    await expect(page.locator('main[data-hydrated="true"]')).toBeVisible();
    await page.getByLabel("Date").fill("2027-04-03");
    await page.getByRole("button", { name: "4 pers." }).click();
    await page.getByRole("button", { name: "Choisir l'heure" }).click();
    await expect(page.getByRole("heading", { name: "Choisissez une heure" })).toBeVisible();
    await page.getByRole("button", { name: "19:00", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Vos coordonnées" })).toBeVisible();

    await page.getByLabel("Prénom", { exact: true }).fill("Emma");
    await page.getByLabel("Nom", { exact: true }).fill("Stone");
    await page.getByLabel("Téléphone", { exact: true }).fill("(514) 555-0722");
    await page.getByLabel("Courriel", { exact: true }).fill("emma.stone.e2e@example.test");
    await page.getByLabel("Notes (facultatif)", { exact: true }).fill("Anniversaire");

    await page.getByRole("radio", { name: "EN" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en-CA");
    await expect(page.getByRole("heading", { name: "Your details" })).toBeVisible();
    await expect(page.getByLabel("First name", { exact: true })).toHaveValue("Emma");
    await expect(page.getByLabel("Last name", { exact: true })).toHaveValue("Stone");
    await expect(page.getByLabel("Phone", { exact: true })).toHaveValue("(514) 555-0722");
    await expect(page.getByLabel("Email", { exact: true })).toHaveValue(
      "emma.stone.e2e@example.test",
    );
    await expect(page.getByLabel("Notes (optional)", { exact: true })).toHaveValue("Anniversaire");
    await expect(page.getByText("Cancellation policy").first()).toBeVisible();

    // Accessible form error before confirming; inputs remain intact.
    await page.getByRole("button", { name: "Confirm reservation" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Check the highlighted fields." }),
    ).toBeVisible();
    await expect(page.getByLabel("First name", { exact: true })).toHaveValue("Emma");

    await page.getByLabel("I have read the cancellation policy.").check();
    await page.getByRole("button", { name: "Confirm reservation" }).click();
    await expect(page.getByText("Reservation confirmed")).toBeVisible({ timeout: 5_000 });
    await expect(
      page.getByRole("heading", { name: /We look forward to welcoming you/ }),
    ).toBeVisible();
    await expect(page.getByText("100 Rue Test, Montréal (Québec) H2X 1A1")).toBeVisible();

    const rows = (
      await pool!.query(`select guest_id from reservation where venue_id = $1`, [VENUE])
    ).rows as Array<{ guest_id: string }>;
    const notifications = (
      await pool!.query(
        `select payload from notification where guest_id = $1 and template = 'reservation_confirmation'`,
        [rows[0]!.guest_id],
      )
    ).rows as Array<{ payload: Record<string, unknown> }>;
    expect(notifications.length).toBeGreaterThanOrEqual(2);
    for (const notification of notifications) {
      expect(notification.payload.locale).toBe("en-CA");
      expect(String(notification.payload.subject)).toContain("confirmed");
    }
    await context.close();
  });

  test("manager reservation book seats, drag-moves with 15-minute snap, marks no-show, cancels, and updates metrics", async ({
    page,
  }: {
    page: Page;
  }) => {
    const hostToken = await apiLogin(fixtures.EMAILS.hostA, fixtures.PASSWORDS.hostA);
    const created = [];
    const specs = [
      {
        guestName: "Camille Tremblay",
        phone: "514-555-0731",
        email: "camille.e2e@example.test",
        partySize: 4,
        time: "19:00",
        tableId: TABLES.d03,
      },
      {
        guestName: "Move Guest",
        phone: "514-555-0732",
        email: "move.e2e@example.test",
        partySize: 4,
        time: "19:00",
        tableId: TABLES.d04,
      },
      {
        guestName: "No Show Guest",
        phone: "514-555-0733",
        email: "noshow.e2e@example.test",
        partySize: 2,
        time: "20:00",
        tableId: TABLES.d02,
      },
    ];
    for (const spec of specs) {
      const response = await apiCall("POST", `/v1/venues/${VENUE}/reservations`, {
        token: hostToken,
        payload: { ...spec, date: "2027-04-02" },
      });
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      created.push((response.body as { reservation: { id: string } }).reservation.id);
    }
    const [seatId, moveId, noShowId] = created as [string, string, string];

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/login");
    await page.getByLabel("Courriel").fill(fixtures.EMAILS.ownerA);
    await page.getByLabel("Mot de passe").fill(fixtures.PASSWORDS.ownerA);
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page.getByRole("heading", { name: /Choisir l.établissement/ })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Continuer" }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
    await page.goto("/reservations");
    await expect(page.getByRole("heading", { name: "Réservations" })).toBeVisible();
    await expect(
      page.getByRole("application", { name: "Grille horaire des réservations" }),
    ).toBeVisible({ timeout: 15_000 });
    await page.getByLabel("Date").fill("2027-04-02");
    await expect(page.locator(`[data-reservation-id="${seatId}"]`)).toBeVisible({
      timeout: 15_000,
    });

    // Seat reservation from detail panel.
    await page.locator(`[data-reservation-id="${seatId}"]`).click();
    await expect(page.getByText("Camille Tremblay").first()).toBeVisible();
    await page.getByRole("button", { name: "Installer", exact: true }).click();
    await expect(page.getByText("Réservation installée.")).toBeVisible({ timeout: 10_000 });
    const seatedRows = (
      await pool!.query("select status, source, seated_at from reservation where id = $1", [seatId])
    ).rows as Array<Record<string, unknown>>;
    expect(seatedRows[0]).toMatchObject({ status: "seated", source: "phone" });
    expect(seatedRows[0]!.seated_at).toBeTruthy();

    // Drag move 19:00 -> 19:30 on table D05 (15-minute snap + confirmation).
    const source = page.locator(`[data-reservation-id="${moveId}"]`);
    const target = page.locator(`[data-table-id="${TABLES.d05}"][data-time="19:30"]`);
    await source.dragTo(target);
    const moveDialog = page.getByRole("dialog");
    await expect(
      moveDialog.getByRole("heading", { name: "Déplacer la réservation" }),
    ).toBeVisible();
    await expect(moveDialog.getByText(/19:30/).first()).toBeVisible();
    await moveDialog.getByRole("button", { name: "Déplacer", exact: true }).click();
    await expect(page.getByText("Réservation déplacée.")).toBeVisible({ timeout: 10_000 });
    const movedRows = (
      await pool!.query("select start_at, table_id from reservation where id = $1", [moveId])
    ).rows as Array<{ start_at: Date; table_id: string | null }>;
    expect(new Date(movedRows[0]!.start_at).toISOString()).toBe("2027-04-02T23:30:00.000Z");
    expect(movedRows[0]!.table_id).toBe(TABLES.d05);
    const movedAudit = (
      await pool!.query(
        "select count(*)::int as count from audit_event where entity_id = $1 and action = 'reservation.moved'",
        [moveId],
      )
    ).rows as Array<{ count: number }>;
    expect(movedAudit[0]!.count).toBeGreaterThanOrEqual(1);
    // Host board snapshot reflects the move (SSE/poll refresh contract).
    const board = await apiCall("GET", `/v1/venues/${VENUE}/host-board?date=2027-04-02`, {
      token: hostToken,
    });
    expect(board.status).toBe(200);
    const boardReservation = (
      board.body as { reservations: Array<{ id: string; startAt: string; tableId: string }> }
    ).reservations.find((entry) => entry.id === moveId);
    expect(boardReservation).toMatchObject({
      startAt: "2027-04-02T23:30:00.000Z",
      tableId: TABLES.d05,
    });

    // Cancel the moved reservation from detail panel.
    await page.locator(`[data-reservation-id="${moveId}"]`).click();
    await page.getByRole("button", { name: "Annuler", exact: true }).click();
    const cancelDialog = page.getByRole("dialog");
    await expect(
      cancelDialog.getByRole("heading", { name: "Annuler la réservation" }),
    ).toBeVisible();
    await cancelDialog.getByLabel("Raison (facultatif)").fill("Plan changé");
    await cancelDialog.getByRole("button", { name: "Annuler la réservation" }).click();
    await expect(page.getByText("Réservation annulée.")).toBeVisible({ timeout: 10_000 });
    const cancelledRows = (
      await pool!.query(
        "select status, cancel_reason, cancelled_at from reservation where id = $1",
        [moveId],
      )
    ).rows as Array<Record<string, unknown>>;
    expect(cancelledRows[0]).toMatchObject({ status: "cancelled", cancel_reason: "Plan changé" });
    expect(cancelledRows[0]!.cancelled_at).toBeTruthy();

    // Manager override no-show before the future grace period, then metrics populate.
    await page.locator(`[data-reservation-id="${noShowId}"]`).click();
    await page.getByRole("button", { name: "No-show", exact: true }).click();
    const noShowDialog = page.getByRole("dialog");
    await expect(
      noShowDialog.getByRole("heading", { name: "Marquer comme non-présentée" }),
    ).toBeVisible();
    await noShowDialog.getByLabel("Dérogation gérant (raison requise)").check();
    await noShowDialog.getByLabel("Raison de la dérogation").fill("Client absent");
    await noShowDialog.getByRole("button", { name: "Confirmer le no-show" }).click();
    await expect(page.getByText("No-show enregistré.")).toBeVisible({ timeout: 10_000 });
    const noShowRows = (
      await pool!.query("select status, no_show_at from reservation where id = $1", [noShowId])
    ).rows as Array<Record<string, unknown>>;
    expect(noShowRows[0]).toMatchObject({ status: "no_show" });
    expect(noShowRows[0]!.no_show_at).toBeTruthy();
    const noShowAudit = (
      await pool!.query(
        "select after from audit_event where entity_id = $1 and action = 'reservation.no_show'",
        [noShowId],
      )
    ).rows as Array<{ after: Record<string, unknown> }>;
    expect(noShowAudit[0]!.after).toMatchObject({ override: true, reason: "Client absent" });
    const metrics = await apiCall(
      "GET",
      `/v1/venues/${VENUE}/reservations/metrics?date=2027-04-02`,
      { token: hostToken },
    );
    expect(metrics.status).toBe(200);
    expect(metrics.body).toMatchObject({ noShowCount: 1, noShowCoversLost: 2 });
    await expect(page.getByRole("heading", { name: "Détail de la réservation" })).toBeVisible();
    await expect(page.getByText("Non-présentée").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Annuler le no-show" })).toBeVisible();
  });
});
