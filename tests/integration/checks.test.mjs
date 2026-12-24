import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, loadRootEnv } from "../../apps/api/dist/index.js";
import {
  calculateCheckTotals,
  createDb,
  createPool,
  recalculateCheckTotals,
  resolveDatabaseConfig,
  runMigrations,
  withAppTransaction,
} from "../../packages/db/dist/index.js";
import {
  APPROVAL_PINS,
  cleanupFixtures,
  EMAILS,
  installFixtures,
  PASSWORDS,
  TENANT_A,
  USER_IDS,
  VENUE_A1,
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
let app;

const FLOOR = "flr_chk_salle";
const SECTION = "sec_chk_a";
const TABLE = "tbl_chk_d02";
const SESSION = "tses_chk_1";
const ORDER = "ord_chk_1";
const CHECK = "chk_chk_1";
const GUEST = "gst_chk_1";
const STATION = "stn_chk_chaud";
const ITEM = {
  a: "mit_chk_a",
  b: "mit_chk_b",
  shared: "mit_chk_shared",
  pending: "mit_chk_pending",
};
const ORDER_ITEM = {
  a: "oit_chk_a",
  b: "oit_chk_b",
  shared: "oit_chk_shared",
  pending: "oit_chk_pending",
};
const THIS_AMOUNTS = calculateCheckTotals({ subtotalCents: 10000 });

async function rows(sql, values = []) {
  return (await pool.query(sql, values)).rows;
}

async function login(email, password) {
  const response = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    payload: { email, password },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json().token;
}

async function call(method, url, options = {}) {
  const headers = {};
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  return app.inject({
    method,
    url,
    headers,
    ...(options.payload !== undefined ? { payload: options.payload } : {}),
  });
}

function checkUrl(suffix = "") {
  return `/v1/venues/${VENUE_A1}/checks/${CHECK}${suffix}`;
}

async function createApproval(token, purpose, metadata) {
  const response = await call("POST", `/v1/venues/${VENUE_A1}/approvals`, {
    token,
    payload: {
      purpose,
      pin: APPROVAL_PINS.managerA,
      ...(metadata ? { metadata } : {}),
    },
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json().approvalId;
}

async function recalcCheck() {
  return withAppTransaction(pool, { tenantId: TENANT_A }, (client) =>
    recalculateCheckTotals(client, CHECK),
  );
}

async function setupCheckFixture() {
  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ($1, $2, $3, 'Salle', 1200, 800, 1, 'published', now())`,
    [FLOOR, TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ($1, $2, $3, $4, 'A', 'Façade', 'amber', 1)`,
    [SECTION, TENANT_A, VENUE_A1, FLOOR],
  );
  await pool.query(
    `insert into "table"
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h, status)
     values ($1, $2, $3, $4, $5, 'D02', 4, 'square', 60, 60, 96, 72, 'ordering')`,
    [TABLE, TENANT_A, VENUE_A1, FLOOR, SECTION],
  );
  await pool.query(
    `insert into station (id, tenant_id, venue_id, name, sort_order)
     values ($1, $2, $3, 'chaud', 1)`,
    [STATION, TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ('menu_chk_1', $1, $2, 'Dîner', 'fr-CA', 1, 'published', now())`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
     values ('cat_chk_1', $1, $2, 'menu_chk_1', 'Plats', 'Mains', 1)`,
    [TENANT_A, VENUE_A1],
  );
  const items = [
    [ITEM.a, "Salade de saison", "Seasonal salad", 4000],
    [ITEM.b, "Saumon poêlé", "Pan-seared salmon", 6000],
    [ITEM.shared, "Frites à partager", "Shared fries", 1500],
    [ITEM.pending, "Pain maison", "House bread", 800],
  ];
  for (const [id, nameFr, nameEn, priceCents] of items) {
    await pool.query(
      `insert into menu_item
         (id, tenant_id, venue_id, category_id, name_fr, name_en, description_fr, description_en,
          price_cents, cost_cents, tax_class, allergens, dietary, available, station_id, metadata,
          sort_order)
       values ($1, $2, $3, 'cat_chk_1', $4, $5, $6, $7, $8, 400, 'prepared_food', '[]'::jsonb,
               '[]'::jsonb, true, $9, '{"kind":"food","food":true}'::jsonb, 1)`,
      [id, TENANT_A, VENUE_A1, nameFr, nameEn, `${nameFr}.`, `${nameEn}.`, priceCents, STATION],
    );
  }
  await pool.query(
    `insert into guest (id, tenant_id, name, phone, email)
     values ($1, $2, 'Camille Tremblay', '+15145550921', 'camille.check-e2e@example.test')`,
    [GUEST, TENANT_A],
  );
  await pool.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, guest_id, covers, server_id, status, opened_at)
     values ($1, $2, $3, $4, $5, 4, $6, 'open', now() - interval '12 minutes')`,
    [SESSION, TENANT_A, VENUE_A1, TABLE, GUEST, USER_IDS.serverA],
  );
  await pool.query(
    `insert into "order" (id, tenant_id, venue_id, table_session_id, server_id, status, channel)
     values ($1, $2, $3, $4, $5, 'open', 'dine_in')`,
    [ORDER, TENANT_A, VENUE_A1, SESSION, USER_IDS.serverA],
  );
  await pool.query(
    `insert into "check"
       (id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents, gst_cents,
        qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents)
     values ($1, $2, $3, $4, 'open', $5, 0, $6, $7, $8, 0, 0, $9)`,
    [
      CHECK,
      TENANT_A,
      VENUE_A1,
      ORDER,
      THIS_AMOUNTS.subtotalCents,
      THIS_AMOUNTS.gstCents,
      THIS_AMOUNTS.qstCents,
      THIS_AMOUNTS.taxCents,
      THIS_AMOUNTS.totalCents,
    ],
  );
  await pool.query(
    `insert into order_item
       (id, tenant_id, venue_id, order_id, menu_item_id, seat, course, qty, status, price_cents)
     values ($1, $2, $3, $4, $5, 1, 'starter', 1, 'sent', 4000),
            ($6, $2, $3, $4, $7, 2, 'main', 1, 'sent', 6000)`,
    [ORDER_ITEM.a, TENANT_A, VENUE_A1, ORDER, ITEM.a, ORDER_ITEM.b, ITEM.b],
  );
  await pool.query(
    `insert into kds_ticket (id, tenant_id, venue_id, order_id, station, course, status)
     values ('kds_chk_a', $1, $2, $3, 'chaud', 'starter', 'fired'),
            ('kds_chk_b', $1, $2, $3, 'chaud', 'main', 'fired')`,
    [TENANT_A, VENUE_A1, ORDER],
  );
  await pool.query(
    `insert into kds_ticket_item (id, tenant_id, venue_id, ticket_id, order_item_id, status)
     values ('kdi_chk_a', $1, $2, 'kds_chk_a', $3, 'fired'),
            ('kdi_chk_b', $1, $2, 'kds_chk_b', $4, 'fired')`,
    [TENANT_A, VENUE_A1, ORDER_ITEM.a, ORDER_ITEM.b],
  );
}

async function insertExtraOrderItem(input) {
  await pool.query(
    `insert into order_item
       (id, tenant_id, venue_id, order_id, menu_item_id, seat, course, qty, status, price_cents)
     values ($1, $2, $3, $4, $5, $6, $7, 1, $8, $9)`,
    [
      input.id,
      TENANT_A,
      VENUE_A1,
      ORDER,
      input.menuItemId,
      input.seat,
      input.course ?? "main",
      input.status ?? "sent",
      input.priceCents,
    ],
  );
  await recalcCheck();
}

beforeAll(async () => {
  await runMigrations(appDb);
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

beforeEach(async () => {
  await installFixtures(pool);
  await setupCheckFixture();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("check management API (STEP-016, requires `pnpm dev:infra`)", () => {
  it("serves check detail with items, totals, splits, payments, and enforces auth/RBAC", async () => {
    const anonymous = await call("GET", checkUrl());
    expect(anonymous.statusCode).toBe(401);

    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
    const hostToken = await login(EMAILS.hostA, PASSWORDS.hostA);
    const denied = await call("GET", checkUrl(), { token: hostToken });
    expect(denied.statusCode).toBe(403);

    const response = await call("GET", checkUrl(), { token: serverToken });
    expect(response.statusCode, response.body).toBe(200);
    const detail = response.json();
    expect(detail).toMatchObject({
      id: CHECK,
      orderId: ORDER,
      tableSessionId: SESSION,
      tableId: TABLE,
      tableLabel: "D02",
      covers: 4,
      guestName: "Camille Tremblay",
      status: "open",
      sessionStatus: "open",
      tableStatus: "ordering",
      closedAt: null,
      totals: {
        subtotalCents: 10000,
        discountCents: 0,
        gstCents: 500,
        qstCents: 998,
        taxCents: 1498,
        serviceChargeCents: 0,
        tipCents: 0,
        totalCents: 11498,
        paidCents: 0,
        balanceCents: 11498,
      },
      splits: [],
      payments: [],
      discounts: [],
      voids: [],
    });
    expect(detail.reference).toMatch(/^[A-Z0-9]{6}$/);
    expect(detail.items).toHaveLength(2);
    expect(detail.items[0]).toMatchObject({
      id: ORDER_ITEM.a,
      menuItemId: ITEM.a,
      nameFr: "Salade de saison",
      nameEn: "Seasonal salad",
      seat: 1,
      course: "starter",
      qty: 1,
      status: "sent",
      unitPriceCents: 4000,
      lineTotalCents: 4000,
      modifiers: [],
    });
    expect(detail.items[1]).toMatchObject({
      id: ORDER_ITEM.b,
      seat: 2,
      unitPriceCents: 6000,
      lineTotalCents: 6000,
    });
  });

  it("previews, saves, replaces, clears, and moves items in seat/item/amount/equal splits with exact totals", async () => {
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
    const previewSeat = await call("POST", checkUrl("/splits/preview"), {
      token: serverToken,
      payload: { mode: "seat", seats: [1, 2] },
    });
    expect(previewSeat.statusCode, previewSeat.body).toBe(200);
    const seatPlan = previewSeat.json().plan;
    expect(seatPlan.splits.map((split) => split.totalCents)).toEqual([4599, 6899]);
    expect(seatPlan.sumTotalCents).toBe(11498);
    expect(seatPlan.differenceCents).toBe(0);
    expect(seatPlan.balanced).toBe(true);

    const saveSeat = await call("PUT", checkUrl("/splits"), {
      token: serverToken,
      payload: { mode: "seat", seats: [1, 2] },
    });
    expect(saveSeat.statusCode, saveSeat.body).toBe(200);
    const savedDetail = saveSeat.json();
    expect(savedDetail.splits).toHaveLength(2);
    expect(savedDetail.splits.map((split) => split.amountCents)).toEqual([4599, 6899]);
    expect(savedDetail.splits.map((split) => split.kind)).toEqual(["seat", "seat"]);
    expect(savedDetail.splits.map((split) => split.itemIds)).toEqual([
      [ORDER_ITEM.a],
      [ORDER_ITEM.b],
    ]);
    expect(savedDetail.splits[0]).toMatchObject({
      subtotalCents: 4000,
      gstCents: 200,
      qstCents: 399,
      taxCents: 599,
      status: "open",
    });
    const savedRows = await rows(
      "select id, status, amount_cents, subtotal_cents, discount_cents, gst_cents, qst_cents, tax_cents, service_charge_cents, kind, label, seat, metadata from check_split where check_id = $1 order by amount_cents desc",
      [CHECK],
    );
    expect(savedRows).toHaveLength(2);
    expect(savedRows[0]).toMatchObject({
      status: "open",
      amount_cents: 6899,
      subtotal_cents: 6000,
      gst_cents: 300,
      qst_cents: 599,
      tax_cents: 899,
      kind: "seat",
      seat: 2,
    });
    const splitAudit = await rows(
      "select actor_id, after from audit_event where action = 'check.splits_created' and entity_id = $1",
      [CHECK],
    );
    expect(splitAudit).toHaveLength(1);
    expect(splitAudit[0].actor_id).toBe(USER_IDS.serverA);
    expect(splitAudit[0].after).toMatchObject({
      mode: "seat",
      totalCents: 11498,
      checkTotalCents: 11498,
      differenceCents: 0,
    });
    const splitEvents = await rows(
      "select event_type, payload from realtime_event where venue_id = $1 and event_type = 'check.split'",
      [VENUE_A1],
    );
    expect(splitEvents).toHaveLength(1);
    expect(splitEvents[0].payload).toMatchObject({
      checkId: CHECK,
      mode: "seat",
      totalCents: 11498,
    });

    // Move item A from seat 1 to seat 2 via seatOverrides.
    const movedPreview = await call("POST", checkUrl("/splits/preview"), {
      token: serverToken,
      payload: { mode: "seat", seats: [1, 2], seatOverrides: { [ORDER_ITEM.a]: 2 } },
    });
    expect(movedPreview.statusCode, movedPreview.body).toBe(200);
    const movedPlan = movedPreview.json().plan;
    expect(movedPlan.splits.map((split) => split.subtotalCents)).toEqual([0, 10000]);
    expect(movedPlan.splits.map((split) => split.itemIds)).toEqual([
      [],
      [ORDER_ITEM.a, ORDER_ITEM.b],
    ]);
    expect(movedPlan.sumTotalCents).toBe(11498);
    expect(movedPlan.balanced).toBe(true);
    const movedSave = await call("PUT", checkUrl("/splits"), {
      token: serverToken,
      payload: { mode: "seat", seats: [1, 2], seatOverrides: { [ORDER_ITEM.a]: 2 } },
    });
    expect(movedSave.statusCode, movedSave.body).toBe(200);
    expect(movedSave.json().splits.map((split) => split.itemIds)).toEqual([
      [],
      [ORDER_ITEM.a, ORDER_ITEM.b],
    ]);

    // Replace with an amount split 30/30/40.
    const amountSave = await call("PUT", checkUrl("/splits"), {
      token: serverToken,
      payload: { mode: "amount", amountsCents: [3000, 3000, 4000] },
    });
    expect(amountSave.statusCode, amountSave.body).toBe(200);
    expect(amountSave.json().splits.map((split) => split.qstCents)).toEqual([300, 299, 399]);
    expect(amountSave.json().splits.reduce((sum, split) => sum + split.amountCents, 0)).toBe(11498);

    const mismatch = await call("POST", checkUrl("/splits/preview"), {
      token: serverToken,
      payload: { mode: "amount", amountsCents: [3000, 3000] },
    });
    expect(mismatch.statusCode, mismatch.body).toBe(422);
    expect(mismatch.json().errors[0]).toMatchObject({
      code: "amounts_mismatch",
      field: "amountsCents",
    });

    const equalPreview = await call("POST", checkUrl("/splits/preview"), {
      token: serverToken,
      payload: { mode: "equal", ways: 3 },
    });
    expect(equalPreview.statusCode, equalPreview.body).toBe(200);
    expect(equalPreview.json().plan.sumTotalCents).toBe(11498);
    expect(equalPreview.json().plan.balanced).toBe(true);

    const itemPreview = await call("POST", checkUrl("/splits/preview"), {
      token: serverToken,
      payload: { mode: "item", itemGroups: [[ORDER_ITEM.a, ORDER_ITEM.b]] },
    });
    expect(itemPreview.statusCode, itemPreview.body).toBe(200);
    expect(itemPreview.json().plan.splits).toHaveLength(1);
    expect(itemPreview.json().plan.sumTotalCents).toBe(11498);

    const cleared = await call("DELETE", checkUrl("/splits"), { token: serverToken });
    expect(cleared.statusCode, cleared.body).toBe(200);
    expect(cleared.json().splits).toEqual([]);
    const remaining = await rows("select id from check_split where check_id = $1", [CHECK]);
    expect(remaining).toEqual([]);
    const clearAudit = await rows(
      "select after from audit_event where action = 'check.splits_cleared' and entity_id = $1",
      [CHECK],
    );
    expect(clearAudit).toHaveLength(1);
    expect(clearAudit[0].after).toMatchObject({ openSplits: 0 });
  });

  it("allocates shared items by seat count or custom weights so split totals balance (AT-ORD-13)", async () => {
    await insertExtraOrderItem({
      id: ORDER_ITEM.shared,
      menuItemId: ITEM.shared,
      seat: null,
      priceCents: 1500,
    });
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
    const detailResponse = await call("GET", checkUrl(), { token: serverToken });
    expect(detailResponse.json().totals).toMatchObject({
      subtotalCents: 11500,
      gstCents: 575,
      qstCents: 1147,
      taxCents: 1722,
      totalCents: 13222,
    });

    const equalResponse = await call("POST", checkUrl("/splits/preview"), {
      token: serverToken,
      payload: { mode: "seat", seats: [1, 2] },
    });
    expect(equalResponse.statusCode, equalResponse.body).toBe(200);
    const equalPlan = equalResponse.json().plan;
    expect(equalPlan.splits.map((split) => split.subtotalCents)).toEqual([4750, 6750]);
    expect(equalPlan.splits.map((split) => split.itemIds)).toEqual([
      [ORDER_ITEM.a],
      [ORDER_ITEM.b],
    ]);
    expect(equalPlan.splits[0].sharedItemIds).toEqual([ORDER_ITEM.shared]);
    expect(equalPlan.sumSubtotalCents).toBe(11500);
    expect(equalPlan.sumTotalCents).toBe(13222);
    expect(equalPlan.differenceCents).toBe(0);
    expect(equalPlan.balanced).toBe(true);

    const weightedResponse = await call("POST", checkUrl("/splits/preview"), {
      token: serverToken,
      payload: {
        mode: "seat",
        seats: [1, 2],
        sharedWeights: { 1: 1, 2: 3 },
      },
    });
    expect(weightedResponse.statusCode, weightedResponse.body).toBe(200);
    const weightedPlan = weightedResponse.json().plan;
    expect(weightedPlan.splits.map((split) => split.subtotalCents)).toEqual([4375, 7125]);
    expect(weightedPlan.sumTotalCents).toBe(13222);
    expect(weightedPlan.balanced).toBe(true);

    const saveWeighted = await call("PUT", checkUrl("/splits"), {
      token: serverToken,
      payload: { mode: "seat", seats: [1, 2], sharedWeights: { 1: 1, 2: 3 } },
    });
    expect(saveWeighted.statusCode, saveWeighted.body).toBe(200);
    expect(saveWeighted.json().splits.reduce((sum, split) => sum + split.amountCents, 0)).toBe(
      13222,
    );
    expect(saveWeighted.json().splits.map((split) => split.sharedItemIds)).toEqual([
      [ORDER_ITEM.shared],
      [ORDER_ITEM.shared],
    ]);

    const invalidWeights = await call("POST", checkUrl("/splits/preview"), {
      token: serverToken,
      payload: { mode: "seat", seats: [1, 2], sharedWeights: { 1: 0, 2: 0 } },
    });
    expect(invalidWeights.statusCode, invalidWeights.body).toBe(422);
    expect(invalidWeights.json().errors[0].code).toBe("invalid_weights");
  });

  it("applies manager discounts with exact totals and audits actor, approver, reason, before/after totals (AT-ORD-10/11/21)", async () => {
    const managerToken = await login(EMAILS.managerA, PASSWORDS.managerA);
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);

    const denied = await call("POST", checkUrl("/discounts"), {
      token: serverToken,
      payload: { mode: "percent", percentBps: 1000, reason: "Geste commercial" },
    });
    expect(denied.statusCode, denied.body).toBe(403);

    const shortReason = await call("POST", checkUrl("/discounts"), {
      token: managerToken,
      payload: { mode: "percent", percentBps: 1000, reason: "ab" },
    });
    expect(shortReason.statusCode, shortReason.body).toBe(422);

    const discount = await call("POST", checkUrl("/discounts"), {
      token: managerToken,
      payload: { mode: "percent", percentBps: 1000, reason: "Geste commercial" },
    });
    expect(discount.statusCode, discount.body).toBe(200);
    const detail = discount.json();
    expect(detail.totals).toMatchObject({
      subtotalCents: 10000,
      discountCents: 1000,
      gstCents: 450,
      qstCents: 898,
      taxCents: 1348,
      totalCents: 10348,
      balanceCents: 10348,
    });
    expect(detail.discounts).toHaveLength(1);
    expect(detail.discounts[0]).toMatchObject({
      type: "discount",
      amountCents: 1000,
      reason: "Geste commercial",
      approvedBy: USER_IDS.managerA,
      approvedByName: "Manager A",
    });
    const audit = await rows(
      "select actor_id, before, after from audit_event where action = 'check.discount_applied' and entity_id = $1",
      [CHECK],
    );
    expect(audit).toHaveLength(1);
    expect(audit[0].actor_id).toBe(USER_IDS.managerA);
    expect(audit[0].before.totals).toMatchObject({ totalCents: 11498 });
    expect(audit[0].after).toMatchObject({
      type: "discount",
      amountCents: 1000,
      reason: "Geste commercial",
      approverId: USER_IDS.managerA,
      approverName: "Manager A",
      afterTotals: { subtotalCents: 10000, discountCents: 1000, totalCents: 10348 },
    });

    const tooLarge = await call("POST", checkUrl("/discounts"), {
      token: managerToken,
      payload: { mode: "amount", amountCents: 9500, reason: "Trop gros rabais" },
    });
    expect(tooLarge.statusCode, tooLarge.body).toBe(422);
    expect(tooLarge.json().errors[0].code).toBe("discount_exceeds_subtotal");
  });

  it("requires single-use manager approvals for server discounts/comps and binds them to the check", async () => {
    const managerToken = await login(EMAILS.managerA, PASSWORDS.managerA);
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);

    const noApproval = await call("POST", checkUrl("/discounts"), {
      token: serverToken,
      payload: { mode: "amount", amountCents: 500, reason: "Erreur de saisie" },
    });
    expect(noApproval.statusCode, noApproval.body).toBe(403);

    const approvalId = await createApproval(serverToken, "apply_discount", {
      checkId: CHECK,
    });
    // Wrong action purpose cannot consume the approval.
    const wrongPurpose = await call("POST", checkUrl("/comps"), {
      token: serverToken,
      payload: { reason: "Offert", approvalId },
    });
    expect(wrongPurpose.statusCode, wrongPurpose.body).toBe(403);

    const discount = await call("POST", checkUrl("/discounts"), {
      token: serverToken,
      payload: { mode: "amount", amountCents: 500, reason: "Erreur de saisie", approvalId },
    });
    expect(discount.statusCode, discount.body).toBe(200);
    const afterDiscount = discount.json();
    // 10000 - 500 = 9500 taxable; GST 475; QST 948; total 10923.
    expect(afterDiscount.totals).toMatchObject({
      subtotalCents: 10000,
      discountCents: 500,
      gstCents: 475,
      qstCents: 948,
      taxCents: 1423,
      totalCents: 10923,
    });
    expect(afterDiscount.discounts[0]).toMatchObject({
      type: "discount",
      amountCents: 500,
      approvedBy: USER_IDS.managerA,
    });
    const approvalRow = await rows("select consumed_at from approval where id = $1", [approvalId]);
    expect(approvalRow[0].consumed_at).not.toBeNull();

    const reused = await call("POST", checkUrl("/discounts"), {
      token: serverToken,
      payload: { mode: "amount", amountCents: 500, reason: "Encore", approvalId },
    });
    expect(reused.statusCode, reused.body).toBe(403);

    const compNoApproval = await call("POST", checkUrl("/comps"), {
      token: serverToken,
      payload: { orderItemId: ORDER_ITEM.a, reason: "Plat offert" },
    });
    expect(compNoApproval.statusCode, compNoApproval.body).toBe(403);

    const compApprovalId = await createApproval(serverToken, "apply_comp", {
      checkId: CHECK,
      orderItemId: ORDER_ITEM.a,
    });
    const comp = await call("POST", checkUrl("/comps"), {
      token: serverToken,
      payload: { orderItemId: ORDER_ITEM.a, reason: "Plat offert", approvalId: compApprovalId },
    });
    expect(comp.statusCode, comp.body).toBe(200);
    const afterComp = comp.json();
    // Discounts 500 + 4000 = 4500; taxable 5500; GST 275; QST 549; total 6324.
    expect(afterComp.totals).toMatchObject({
      subtotalCents: 10000,
      discountCents: 4500,
      gstCents: 275,
      qstCents: 549,
      taxCents: 824,
      totalCents: 6324,
    });
    expect(afterComp.discounts.find((row) => row.type === "comp")).toMatchObject({
      amountCents: 4000,
      reason: "Plat offert",
      approvedBy: USER_IDS.managerA,
    });
    const compAudit = await rows(
      "select actor_id, after from audit_event where action = 'check.comp_applied' and entity_id = $1",
      [CHECK],
    );
    expect(compAudit).toHaveLength(1);
    expect(compAudit[0].actor_id).toBe(USER_IDS.serverA);
    expect(compAudit[0].after).toMatchObject({
      type: "comp",
      amountCents: 4000,
      reason: "Plat offert",
      approverId: USER_IDS.managerA,
      approverName: "Manager A",
      orderItemId: ORDER_ITEM.a,
      afterTotals: { discountCents: 4500, totalCents: 6324 },
    });
    const approvalAudits = await rows(
      "select actor_id, action from audit_event where action = 'approval.granted' and venue_id = $1 order by created_at",
      [VENUE_A1],
    );
    expect(approvalAudits).toHaveLength(2);
    expect(approvalAudits.every((row) => row.actor_id === USER_IDS.managerA)).toBe(true);
    const managerComp = await call("POST", checkUrl("/comps"), {
      token: managerToken,
      payload: { reason: "Offert par la maison" },
    });
    expect(managerComp.statusCode, managerComp.body).toBe(200);
    expect(managerComp.json().totals.totalCents).toBe(0);
    expect(managerComp.json().totals.balanceCents).toBe(0);
  });

  it("enforces void RBAC and manager approval after fire, allows own pre-fire voids, and audits/KDS-notifies (AT-ORD-07/08)", async () => {
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
    const multiToken = await login(EMAILS.multiA, PASSWORDS.multiA);

    const denied = await call("POST", checkUrl(`/items/${ORDER_ITEM.a}/void`), {
      token: serverToken,
      payload: { reason: "Brûlé" },
    });
    expect(denied.statusCode, denied.body).toBe(403);
    const unchanged = await rows("select status from order_item where id = $1", [ORDER_ITEM.a]);
    expect(unchanged[0].status).toBe("sent");

    const approvalId = await createApproval(serverToken, "void_after_fire", {
      checkId: CHECK,
      orderItemId: ORDER_ITEM.a,
    });
    const voided = await call("POST", checkUrl(`/items/${ORDER_ITEM.a}/void`), {
      token: serverToken,
      payload: { reason: "Brûlé", approvalId },
    });
    expect(voided.statusCode, voided.body).toBe(200);
    const detail = voided.json();
    expect(detail.totals).toMatchObject({
      subtotalCents: 6000,
      gstCents: 300,
      qstCents: 599,
      taxCents: 899,
      totalCents: 6899,
    });
    expect(detail.items.find((item) => item.id === ORDER_ITEM.a)?.status).toBe("voided");
    expect(detail.voids).toHaveLength(1);
    expect(detail.voids[0]).toMatchObject({
      orderItemId: ORDER_ITEM.a,
      reason: "Brûlé",
      actorId: USER_IDS.serverA,
      actorName: "Server A",
      approvedBy: USER_IDS.managerA,
      approvedByName: "Manager A",
    });
    const voidLog = await rows(
      "select reason, actor_id, approved_by from void_log where order_item_id = $1",
      [ORDER_ITEM.a],
    );
    expect(voidLog).toEqual([
      { reason: "Brûlé", actor_id: USER_IDS.serverA, approved_by: USER_IDS.managerA },
    ]);
    const audit = await rows(
      "select actor_id, before, after from audit_event where action = 'order.item.voided' and entity_id = $1",
      [ORDER_ITEM.a],
    );
    expect(audit).toHaveLength(1);
    expect(audit[0].actor_id).toBe(USER_IDS.serverA);
    expect(audit[0].before.totals).toMatchObject({ subtotalCents: 10000, totalCents: 11498 });
    expect(audit[0].after).toMatchObject({
      preFire: false,
      reason: "Brûlé",
      approverId: USER_IDS.managerA,
      approverName: "Manager A",
      beforeTotals: { totalCents: 11498 },
      afterTotals: { subtotalCents: 6000, totalCents: 6899 },
    });
    const kdsRows = await rows(
      "select kti.status, kt.status as ticket_status from kds_ticket_item kti join kds_ticket kt on kt.id = kti.ticket_id where kti.order_item_id = $1",
      [ORDER_ITEM.a],
    );
    expect(kdsRows[0]).toEqual({ status: "voided", ticket_status: "voided" });
    const events = await rows(
      "select payload from realtime_event where venue_id = $1 and event_type = 'order.item.voided'",
      [VENUE_A1],
    );
    expect(events).toHaveLength(1);
    expect(events[0].payload).toMatchObject({
      checkId: CHECK,
      orderItemId: ORDER_ITEM.a,
      reason: "void_item",
      voidReason: "Brûlé",
    });
    const approvalRow = await rows("select consumed_at from approval where id = $1", [approvalId]);
    expect(approvalRow[0].consumed_at).not.toBeNull();

    // Pre-fire item: own server can void without approval; another server cannot.
    await insertExtraOrderItem({
      id: ORDER_ITEM.pending,
      menuItemId: ITEM.pending,
      seat: 1,
      status: "pending",
      priceCents: 800,
    });
    const otherServer = await call("POST", checkUrl(`/items/${ORDER_ITEM.pending}/void`), {
      token: multiToken,
      payload: { reason: "Retrait" },
    });
    expect(otherServer.statusCode, otherServer.body).toBe(403);
    const ownPrefire = await call("POST", checkUrl(`/items/${ORDER_ITEM.pending}/void`), {
      token: serverToken,
      payload: { reason: "Retrait" },
    });
    expect(ownPrefire.statusCode, ownPrefire.body).toBe(200);
    expect(ownPrefire.json().voids).toHaveLength(2);
    const prefireLog = await rows(
      "select reason, actor_id, approved_by from void_log where order_item_id = $1",
      [ORDER_ITEM.pending],
    );
    expect(prefireLog).toEqual([
      { reason: "Retrait", actor_id: USER_IDS.serverA, approved_by: null },
    ]);
    const prefireAudit = await rows(
      "select after from audit_event where action = 'order.item.voided' and entity_id = $1",
      [ORDER_ITEM.pending],
    );
    expect(prefireAudit[0].after).toMatchObject({
      preFire: true,
      reason: "Retrait",
      approverId: null,
      afterTotals: { subtotalCents: 6000, totalCents: 6899 },
    });
  });

  it("blocks check mutations once a split is paid", async () => {
    await pool.query(
      `insert into check_split
         (id, tenant_id, venue_id, check_id, seat, amount_cents, status, kind, label, subtotal_cents, gst_cents, qst_cents, tax_cents)
       values ('spl_chk_paid', $1, $2, $3, 1, 4000, 'paid', 'seat', '1', 3478, 174, 347, 521)`,
      [TENANT_A, VENUE_A1, CHECK],
    );
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
    const managerToken = await login(EMAILS.managerA, PASSWORDS.managerA);
    const save = await call("PUT", checkUrl("/splits"), {
      token: serverToken,
      payload: { mode: "seat", seats: [1, 2] },
    });
    expect(save.statusCode, save.body).toBe(409);
    expect(save.json().errors[0].code).toBe("paid_split_locked");
    const clear = await call("DELETE", checkUrl("/splits"), { token: serverToken });
    expect(clear.statusCode, clear.body).toBe(409);
    const voidItem = await call("POST", checkUrl(`/items/${ORDER_ITEM.a}/void`), {
      token: managerToken,
      payload: { reason: "Retrait" },
    });
    expect(voidItem.statusCode, voidItem.body).toBe(409);
    const discount = await call("POST", checkUrl("/discounts"), {
      token: managerToken,
      payload: { mode: "amount", amountCents: 500, reason: "Rabais" },
    });
    expect(discount.statusCode, discount.body).toBe(409);
    const paidRows = await rows("select id from check_split where id = 'spl_chk_paid'");
    expect(paidRows).toHaveLength(1);
  });

  it("rejects closing with a balance, closes with audit/state changes, and lets only managers reopen while preserving payments (AT-ORD-17/18/20)", async () => {
    const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
    const managerToken = await login(EMAILS.managerA, PASSWORDS.managerA);

    const unpaid = await call("POST", checkUrl("/close"), { token: serverToken });
    expect(unpaid.statusCode, unpaid.body).toBe(409);
    expect(unpaid.json().errors[0].code).toBe("balance_outstanding");
    const stillOpen = await rows('select status from "check" where id = $1', [CHECK]);
    expect(stillOpen[0].status).toBe("open");

    await pool.query(
      `insert into payment
         (id, tenant_id, venue_id, check_id, provider, provider_ref, amount_cents, tip_cents, status)
       values ('pay_chk_1', $1, $2, $3, 'cash', 'ref-chk-1', 11498, 0, 'approved')`,
      [TENANT_A, VENUE_A1, CHECK],
    );
    const unpaidDetail = await call("GET", checkUrl(), { token: serverToken });
    expect(unpaidDetail.json().totals).toMatchObject({
      paidCents: 11498,
      balanceCents: 0,
    });

    const closed = await call("POST", checkUrl("/close"), { token: serverToken });
    expect(closed.statusCode, closed.body).toBe(200);
    const closedDetail = closed.json();
    expect(closedDetail).toMatchObject({
      status: "closed",
      sessionStatus: "closed",
      tableStatus: "dirty",
      totals: { totalCents: 11498, paidCents: 11498, balanceCents: 0 },
    });
    expect(closedDetail.closedAt).not.toBeNull();
    expect(closedDetail.payments).toHaveLength(1);
    expect(closedDetail.payments[0]).toMatchObject({
      id: "pay_chk_1",
      provider: "cash",
      providerRef: "ref-chk-1",
      amountCents: 11498,
      status: "approved",
    });
    const stateRows = await rows(
      `select o.status as order_status, s.status as session_status, t.status as table_status
       from "order" o join table_session s on s.id = o.table_session_id join "table" t on t.id = s.table_id
       where o.id = $1`,
      [ORDER],
    );
    expect(stateRows[0]).toEqual({
      order_status: "closed",
      session_status: "closed",
      table_status: "dirty",
    });
    const closeAudit = await rows(
      "select actor_id, before, after from audit_event where action = 'check.closed' and entity_id = $1",
      [CHECK],
    );
    expect(closeAudit).toHaveLength(1);
    expect(closeAudit[0].actor_id).toBe(USER_IDS.serverA);
    expect(closeAudit[0].before).toMatchObject({
      status: "open",
      totals: { totalCents: 11498 },
      paymentRefs: [
        { id: "pay_chk_1", provider: "cash", providerRef: "ref-chk-1", amountCents: 11498 },
      ],
    });
    expect(closeAudit[0].after).toMatchObject({
      status: "closed",
      orderStatus: "closed",
      sessionStatus: "closed",
      tableStatus: "dirty",
      totals: { totalCents: 11498 },
    });

    const serverReopen = await call("POST", checkUrl("/reopen"), {
      token: serverToken,
      payload: { reason: "Correction" },
    });
    expect(serverReopen.statusCode, serverReopen.body).toBe(403);

    const managerReopen = await call("POST", checkUrl("/reopen"), {
      token: managerToken,
      payload: { reason: "Correction pourboire" },
    });
    expect(managerReopen.statusCode, managerReopen.body).toBe(200);
    const reopenedDetail = managerReopen.json();
    expect(reopenedDetail).toMatchObject({
      status: "open",
      sessionStatus: "open",
      tableStatus: "bill",
      closedAt: null,
      totals: { totalCents: 11498, paidCents: 11498, balanceCents: 0 },
    });
    expect(reopenedDetail.payments).toHaveLength(1);
    expect(reopenedDetail.payments[0].id).toBe("pay_chk_1");
    const reopenedState = await rows(
      `select o.status as order_status, s.status as session_status, t.status as table_status
       from "order" o join table_session s on s.id = o.table_session_id join "table" t on t.id = s.table_id
       where o.id = $1`,
      [ORDER],
    );
    expect(reopenedState[0]).toEqual({
      order_status: "open",
      session_status: "open",
      table_status: "bill",
    });
    const reopenAudit = await rows(
      "select actor_id, before, after from audit_event where action = 'check.reopened' and entity_id = $1",
      [CHECK],
    );
    expect(reopenAudit).toHaveLength(1);
    expect(reopenAudit[0].actor_id).toBe(USER_IDS.managerA);
    expect(reopenAudit[0].after).toMatchObject({
      status: "open",
      reason: "Correction pourboire",
      paymentRefs: [
        { id: "pay_chk_1", provider: "cash", providerRef: "ref-chk-1", amountCents: 11498 },
      ],
    });
    const stateEvent = await rows(
      "select from_state, to_state, reason from table_state_event where table_id = $1 and to_state = 'bill' order by occurred_at desc limit 1",
      [TABLE],
    );
    expect(stateEvent[0]).toEqual({
      from_state: "dirty",
      to_state: "bill",
      reason: "check_reopened",
    });
    const reopenEvent = await rows(
      "select payload from realtime_event where venue_id = $1 and event_type = 'check.opened' and aggregate_id = $2",
      [VENUE_A1, CHECK],
    );
    expect(reopenEventsContain(reopenEvent)).toBe(true);

    const reopenAgain = await call("POST", checkUrl("/reopen"), {
      token: managerToken,
      payload: { reason: "Encore" },
    });
    expect(reopenAgain.statusCode, reopenAgain.body).toBe(409);
    expect(reopenAgain.json().errors[0].code).toBe("check_open");
  });
});

function reopenEventsContain(events) {
  return events.some((event) => event.payload?.reopened === true);
}
