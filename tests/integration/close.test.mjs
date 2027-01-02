import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, loadRootEnv } from "../../apps/api/dist/index.js";
import {
  createDb,
  createPool,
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
  TENANT_B,
  VENUE_A1,
  VENUE_B1,
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
let app;

const DATE = "2027-03-21";
const FLOOR = "flr_cls_salle";
const SECTION = "sec_cls_salle";
const TABLE = "tbl_cls_d01";

async function call(method, url, options = {}) {
  const headers = { ...(options.headers ?? {}) };
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  return app.inject({
    method,
    url,
    ...(options.payload !== undefined ? { payload: options.payload } : {}),
    headers,
  });
}

async function loginToken(email, password) {
  const response = await call("POST", "/v1/auth/login", { payload: { email, password } });
  expect(response.statusCode, response.body).toBe(200);
  return response.json().token;
}

async function setupCloseFixture() {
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
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h,
        joinable, accessible, status)
     values ($1, $2, $3, $4, $5, 'D01', 4, 'square', 60, 60, 96, 72, false, false, 'available')`,
    [TABLE, TENANT_A, VENUE_A1, FLOOR, SECTION],
  );

  const sessions = [
    ["cls_ses_1", 4, "2027-03-21T17:30:00-04:00", "2027-03-21T19:00:00-04:00"],
    ["cls_ses_2", 2, "2027-03-21T19:30:00-04:00", "2027-03-21T21:00:00-04:00"],
  ];
  for (const [id, covers, openedAt, closedAt] of sessions) {
    await pool.query(
      `insert into table_session
         (id, tenant_id, venue_id, table_id, covers, status, opened_at, closed_at)
       values ($1, $2, $3, $4, $5, 'closed', $6, $7)`,
      [id, TENANT_A, VENUE_A1, TABLE, covers, openedAt, closedAt],
    );
    const orderId = id.replace("cls_ses", "cls_ord");
    await pool.query(
      `insert into "order"
         (id, tenant_id, venue_id, table_session_id, status, channel, opened_at, closed_at)
       values ($1, $2, $3, $4, 'closed', 'dine_in', $5, $6)`,
      [orderId, TENANT_A, VENUE_A1, id, openedAt, closedAt],
    );
  }

  // Check 1: subtotal 10000 - discount 500 = net 9500, GST 475, QST 948, tax 1423, tip 1800, total 10923.
  await pool.query(
    `insert into "check"
       (id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents, gst_cents,
        qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents, created_at, closed_at)
     values ('cls_chk_1', $1, $2, 'cls_ord_1', 'closed', 10000, 500, 475, 948, 1423, 0, 1800, 10923,
             '2027-03-21T17:30:00-04:00', '2027-03-21T19:00:00-04:00')`,
    [TENANT_A, VENUE_A1],
  );
  // Check 2: subtotal 6000, GST 300, QST 599, tax 899, tip 1000, total 6899.
  await pool.query(
    `insert into "check"
       (id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents, gst_cents,
        qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents, created_at, closed_at)
     values ('cls_chk_2', $1, $2, 'cls_ord_2', 'closed', 6000, 0, 300, 599, 899, 0, 1000, 6899,
             '2027-03-21T19:30:00-04:00', '2027-03-21T21:00:00-04:00')`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into payment
       (id, tenant_id, venue_id, check_id, provider, provider_ref, amount_cents, tip_cents, status, created_at)
     values
       ('cls_pay_1', $1, $2, 'cls_chk_1', 'cash', null, 10923, 1800, 'approved', '2027-03-21T19:00:00-04:00'),
       ('cls_pay_2', $1, $2, 'cls_chk_2', 'moneris', 'mon_sbx_cls_2', 6899, 1000, 'partially_refunded', '2027-03-21T21:00:00-04:00')`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into payment_refund
       (id, tenant_id, venue_id, payment_id, check_id, provider, provider_ref, idempotency_key,
        request_hash, amount_cents, tip_cents, reason, status, requested_by, approved_by, created_at)
     values ('cls_ref_1', $1, $2, 'cls_pay_2', 'cls_chk_2', 'moneris', 'mon_sbx_ref_1',
             'idem_cls_ref_1', 'hash_cls_ref_1', 1000, 100, 'Erreur facturation', 'approved',
             $3, $3, '2027-03-21T21:30:00-04:00')`,
    [TENANT_A, VENUE_A1, "usr_t_owner_a"],
  );
  // Moneris settlement readback after the card refund: net 5899 + tips 900 = 6799.
  await pool.query(
    `insert into payment_settlement
       (id, tenant_id, venue_id, provider, business_date, batch_ref, status,
        remote_gross_cents, remote_refund_cents, remote_net_cents, remote_tips_cents,
        local_gross_cents, local_refund_cents, local_net_cents, local_tips_cents,
        variance_cents, tolerance_cents, discrepancies)
     values ('cls_set_1', $1, $2, 'moneris', $3, 'mon_sbx_batch_cls', 'matched',
             6899, 1000, 5899, 900, 6899, 1000, 5899, 900, 0, 1, '[]'::jsonb)`,
    [TENANT_A, VENUE_A1, DATE],
  );
}

async function getState(token, query = `date=${DATE}`) {
  const response = await call("GET", `/v1/venues/${VENUE_A1}/close?${query}`, { token });
  expect(response.statusCode, response.body).toBe(200);
  return response.json();
}

async function createReopenApproval(token) {
  const response = await call("POST", `/v1/venues/${VENUE_A1}/approvals`, {
    token,
    payload: {
      purpose: "reopen_service_day",
      pin: APPROVAL_PINS.ownerA,
      reason: "Erreur de comptage de caisse",
    },
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json().approvalId;
}

beforeAll(async () => {
  await runMigrations(appDb);
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

beforeEach(async () => {
  await installFixtures(pool);
  await setupCloseFixture();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("daily close and QuickBooks export (STEP-026, requires `pnpm dev:infra`)", () => {
  it("enforces auth, RBAC (read-only accountant, closers, owner reopen), venue access, and validation", async () => {
    const anonymous = await call("GET", `/v1/venues/${VENUE_A1}/close?date=${DATE}`);
    expect(anonymous.statusCode).toBe(401);

    const owner = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const manager = await loginToken(EMAILS.managerA, PASSWORDS.managerA);
    const accountant = await loginToken(EMAILS.accountantA, PASSWORDS.accountantA);
    const host = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const server = await loginToken(EMAILS.serverA, PASSWORDS.serverA);
    const ownerB = await loginToken(EMAILS.ownerB, PASSWORDS.ownerB);

    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/close?date=${DATE}`, { token: manager }))
        .statusCode,
    ).toBe(200);
    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/close?date=${DATE}`, { token: accountant }))
        .statusCode,
    ).toBe(200);
    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/close?date=${DATE}`, { token: host })).statusCode,
    ).toBe(403);
    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/close?date=${DATE}`, { token: server }))
        .statusCode,
    ).toBe(403);
    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/close?date=${DATE}`, { token: ownerB }))
        .statusCode,
    ).toBe(403);
    expect(
      (await call("GET", `/v1/venues/${VENUE_B1}/close?date=${DATE}`, { token: ownerB }))
        .statusCode,
    ).toBe(200);

    const accountantClose = await call("POST", `/v1/venues/${VENUE_A1}/close`, {
      token: accountant,
      payload: { date: DATE, cashCountedCents: 12723 },
    });
    expect(accountantClose.statusCode, accountantClose.body).toBe(403);
    const hostClose = await call("POST", `/v1/venues/${VENUE_A1}/close`, {
      token: host,
      payload: { date: DATE, cashCountedCents: 12723 },
    });
    expect(hostClose.statusCode).toBe(403);

    for (const payload of [
      { date: "2027-02-30", cashCountedCents: 100 },
      { date: DATE, cashCountedCents: -1 },
      { date: DATE, cashCountedCents: 100, extra: true },
      { date: DATE, cashCountedCents: 100, cardBatchCents: "abc" },
    ]) {
      const invalid = await call("POST", `/v1/venues/${VENUE_A1}/close`, {
        token: owner,
        payload,
      });
      expect(invalid.statusCode, JSON.stringify(payload)).toBe(422);
      expect(invalid.json().code).toBe("validation");
    }
    const badQuery = await call("GET", `/v1/venues/${VENUE_A1}/close?date=2027-02-30`, {
      token: owner,
    });
    expect(badQuery.statusCode).toBe(422);
  });

  it("reconciles cash, card batch, refunds, tips, and tax against the daily summary and reports", async () => {
    const owner = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const state = await getState(owner);
    expect(state).toMatchObject({
      businessDate: DATE,
      dateDefaulted: false,
      boundaryHour: 4,
      state: "open",
      currentClose: null,
      permissions: {
        canClose: true,
        canReopen: true,
        canExportQuickBooks: true,
        canManageQuickBooks: true,
      },
    });
    expect(state.dailySummary.sales).toEqual({
      sessions: 2,
      covers: 6,
      checks: 2,
      subtotalCents: 16000,
      discountCents: 500,
      netSalesCents: 15500,
      gstCents: 775,
      qstCents: 1547,
      taxCents: 2322,
      serviceChargeCents: 0,
      tipsCents: 2800,
      totalCents: 17822,
    });
    expect(state.dailySummary.payments.cash).toEqual({
      payments: 1,
      amountCents: 10923,
      tipsCents: 1800,
      totalCents: 12723,
    });
    expect(state.dailySummary.payments.card).toEqual({
      payments: 1,
      amountCents: 6899,
      tipsCents: 1000,
      totalCents: 7899,
    });
    expect(state.dailySummary.refunds).toMatchObject({
      count: 1,
      amountCents: 1000,
      tipsCents: 100,
      totalCents: 1100,
      cashCents: 0,
      cardCents: 1100,
    });
    expect(state.dailySummary.expectedCashCents).toBe(12723);
    expect(state.dailySummary.expectedCardCents).toBe(6799);
    expect(state.dailySummary.cardBatchCents).toBe(6799);
    expect(state.dailySummary.cardBatchSource).toBe("settlement");
    expect(state.dailySummary.settlement).toMatchObject({
      batchRef: "mon_sbx_batch_cls",
      remoteCardCents: 6799,
      localCardCents: 6799,
      varianceCents: 0,
    });

    const reports = await call(
      "GET",
      `/v1/venues/${VENUE_A1}/reports/sales?from=${DATE}&to=${DATE}&service=all`,
      { token: owner },
    );
    expect(reports.statusCode, reports.body).toBe(200);
    const reportSheet = reports.json();
    const reportDaily = reportSheet.charts[0].table.rows[0];
    expect(reportDaily).toMatchObject({
      sessions: 2,
      covers: 6,
      checks: 2,
      subtotal: 16000,
      discounts: 500,
      net_sales: 15500,
      gst: 775,
      qst: 1547,
      tax: 2322,
      tips: 2800,
      total: 17822,
    });

    const closed = await call("POST", `/v1/venues/${VENUE_A1}/close`, {
      token: owner,
      payload: { date: DATE, cashCountedCents: 12723 },
    });
    expect(closed.statusCode, closed.body).toBe(200);
    const closedState = closed.json();
    expect(closedState.state).toBe("closed");
    expect(closedState.currentClose).toMatchObject({
      businessDate: DATE,
      revision: 1,
      status: "closed",
      cash: { expectedCents: 12723, countedCents: 12723, varianceCents: 0 },
      card: { expectedCents: 6799, batchCents: 6799, varianceCents: 0, source: "settlement" },
      totalVarianceCents: 0,
      closedBy: expect.any(String),
    });
    expect(closedState.currentClose.snapshot.sales).toEqual({
      sessions: 2,
      covers: 6,
      checks: 2,
      subtotalCents: 16000,
      discountCents: 500,
      netSalesCents: 15500,
      gstCents: 775,
      qstCents: 1547,
      taxCents: 2322,
      serviceChargeCents: 0,
      tipsCents: 2800,
      totalCents: 17822,
    });
    expect(closedState.currentClose.snapshot.payments.total).toEqual({
      payments: 2,
      amountCents: 17822,
      tipsCents: 2800,
      totalCents: 20622,
    });
    expect(closedState.currentClose.snapshot.refunds.totalCents).toBe(1100);

    // Automatic QuickBooks export matches the close snapshot (AT-INT-11).
    const exportDto = closedState.currentClose.quickbooks;
    expect(exportDto).toMatchObject({
      status: "succeeded",
      attempts: 1,
      closeId: closedState.currentClose.id,
      businessDate: DATE,
      revision: 1,
    });
    expect(exportDto.externalRef).toMatch(/^qbo_sbx_close_/);
    expect(exportDto.journalId).toMatch(/^qbo_sbx_jrn_/);
    expect(exportDto.totals).toMatchObject({
      netSalesCents: 15500,
      gstCents: 775,
      qstCents: 1547,
      taxCents: 2322,
      tipsCents: 2800,
      totalSalesCents: 17822,
      paymentsCents: 20622,
      refundsCents: 1100,
      cashExpectedCents: 12723,
      cardExpectedCents: 6799,
      varianceCents: 0,
    });
    expect(exportDto.lines.find((line) => line.account === "GST collected")).toBeTruthy();
    expect(exportDto.lines.find((line) => line.account === "QST collected")).toBeTruthy();
    expect(exportDto.lines.find((line) => line.account === "Tips payable")?.amountCents).toBe(2800);
    expect(exportDto.lines.find((line) => line.account === "Sales")?.amountCents).toBe(15500);

    const auditRows = (
      await pool.query(
        `select action, entity, entity_id, after from audit_event
         where venue_id = $1 and action in ('close.completed', 'integration.quickbooks.exported')
         order by created_at asc, (action = 'close.completed') desc`,
        [VENUE_A1],
      )
    ).rows;
    expect(auditRows.map((row) => row.action)).toEqual([
      "close.completed",
      "integration.quickbooks.exported",
    ]);
    expect(auditRows[0].after).toMatchObject({
      businessDate: DATE,
      revision: 1,
      varianceCents: 0,
      quickbooksJobId: exportDto.jobId,
    });
    expect(auditRows[1].after).toMatchObject({
      closeId: closedState.currentClose.id,
      externalId: exportDto.externalRef,
      totals: { netSalesCents: 15500, tipsCents: 2800, taxCents: 2322, paymentsCents: 20622 },
    });

    // Close is immutable: duplicate close is rejected, and the snapshot cannot be updated.
    const duplicate = await call("POST", `/v1/venues/${VENUE_A1}/close`, {
      token: owner,
      payload: { date: DATE, cashCountedCents: 12723 },
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().errors?.[0]?.code).toBe("already_closed");
    const before = (
      await pool.query("select snapshot::text as snapshot from daily_close where id = $1", [
        closedState.currentClose.id,
      ])
    ).rows[0].snapshot;
    await expect(
      pool.query("update daily_close set snapshot = '{}'::jsonb where id = $1", [
        closedState.currentClose.id,
      ]),
    ).rejects.toThrow(/immutable|may only reopen/i);
    const after = (
      await pool.query("select snapshot::text as snapshot from daily_close where id = $1", [
        closedState.currentClose.id,
      ])
    ).rows[0].snapshot;
    expect(after).toBe(before);

    // Re-export is idempotent once succeeded.
    const reexport = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/close/${closedState.currentClose.id}/export`,
      { token: owner },
    );
    expect(reexport.statusCode, reexport.body).toBe(200);
    expect(reexport.json()).toMatchObject({
      status: "succeeded",
      externalRef: exportDto.externalRef,
      journalId: exportDto.journalId,
    });

    // RLS keeps another tenant from reading the close row.
    const foreign = await withAppTransaction(pool, { tenantId: TENANT_B }, (client) =>
      client.query("select id from daily_close where id = $1", [closedState.currentClose.id]),
    );
    expect(foreign.rows).toHaveLength(0);
    const own = await withAppTransaction(pool, { tenantId: TENANT_A }, (client) =>
      client.query("select id from daily_close where id = $1", [closedState.currentClose.id]),
    );
    expect(own.rows).toHaveLength(1);
  });

  it("blocks closure until variance is explained, then requires manager approval to reopen", async () => {
    const owner = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const manager = await loginToken(EMAILS.managerA, PASSWORDS.managerA);
    const managerState = await getState(manager);
    expect(managerState.permissions).toMatchObject({
      canClose: true,
      canReopen: false,
      canExportQuickBooks: true,
      canManageQuickBooks: true,
    });

    const unexplained = await call("POST", `/v1/venues/${VENUE_A1}/close`, {
      token: owner,
      payload: { date: DATE, cashCountedCents: 12000 },
    });
    expect(unexplained.statusCode, unexplained.body).toBe(409);
    expect(unexplained.json()).toMatchObject({
      code: "conflict",
      errors: [{ field: "varianceReason", code: "variance_explained_required" }],
    });
    expect((await getState(owner)).currentClose).toBeNull();

    const explained = await call("POST", `/v1/venues/${VENUE_A1}/close`, {
      token: owner,
      payload: {
        date: DATE,
        cashCountedCents: 12000,
        varianceReason: "Écart de caisse : pourboire manquant",
        notes: "Enveloppe de dépôt #2",
      },
    });
    expect(explained.statusCode, explained.body).toBe(200);
    const closed = explained.json();
    const closeId = closed.currentClose.id;
    expect(closed.currentClose).toMatchObject({
      status: "closed",
      revision: 1,
      cash: { expectedCents: 12723, countedCents: 12000, varianceCents: -723 },
      card: { expectedCents: 6799, batchCents: 6799, varianceCents: 0, source: "settlement" },
      totalVarianceCents: -723,
      varianceReason: "Écart de caisse : pourboire manquant",
      notes: "Enveloppe de dépôt #2",
    });
    const originalSnapshot = closed.currentClose.snapshot;
    const originalHash = closed.currentClose.snapshotHash;

    // Manager cannot reopen (owner-only per RBAC matrix).
    const managerReopen = await call("POST", `/v1/venues/${VENUE_A1}/close/reopen`, {
      token: manager,
      payload: { date: DATE, reason: "Correction", approvalId: "apr_fake" },
    });
    expect(managerReopen.statusCode, managerReopen.body).toBe(403);

    // Owner needs a valid, unconsumed manager approval bound to the purpose.
    const missingApproval = await call("POST", `/v1/venues/${VENUE_A1}/close/reopen`, {
      token: owner,
      payload: { date: DATE, reason: "Correction de clôture" },
    });
    expect(missingApproval.statusCode).toBe(422);
    const fakeApproval = await call("POST", `/v1/venues/${VENUE_A1}/close/reopen`, {
      token: owner,
      payload: { date: DATE, reason: "Correction de clôture", approvalId: "apr_fake" },
    });
    expect(fakeApproval.statusCode).toBe(403);
    expect(fakeApproval.json().errors?.[0]?.code).toBe("approval_required");

    const approvalId = await createReopenApproval(owner);
    const reopened = await call("POST", `/v1/venues/${VENUE_A1}/close/reopen`, {
      token: owner,
      payload: { date: DATE, reason: "Erreur de comptage de caisse", approvalId },
    });
    expect(reopened.statusCode, reopened.body).toBe(200);
    const reopenedState = reopened.json();
    expect(reopenedState.state).toBe("reopened");
    expect(reopenedState.currentClose).toMatchObject({
      id: closeId,
      status: "reopened",
      reopenedBy: expect.any(String),
      reopenReason: "Erreur de comptage de caisse",
      reopenApprovalId: approvalId,
      snapshotHash: originalHash,
      totalVarianceCents: -723,
    });
    expect(reopenedState.currentClose.snapshot).toEqual(originalSnapshot);
    expect(reopenedState.recentCloses[0]).toMatchObject({
      id: closeId,
      businessDate: DATE,
      revision: 1,
      status: "reopened",
      totalVarianceCents: -723,
    });

    const approval = (
      await pool.query("select consumed_at, approved_by from approval where id = $1", [approvalId])
    ).rows[0];
    expect(approval.consumed_at).not.toBeNull();
    expect(approval.approved_by).toBe("usr_t_owner_a");
    const reopenAudit = (
      await pool.query(
        `select before, after from audit_event
         where venue_id = $1 and action = 'close.reopened' order by created_at desc limit 1`,
        [VENUE_A1],
      )
    ).rows[0];
    expect(reopenAudit.before).toMatchObject({
      revision: 1,
      status: "closed",
      snapshotHash: originalHash,
    });
    expect(reopenAudit.after).toMatchObject({
      status: "reopened",
      approvalId,
      reason: "Erreur de comptage de caisse",
    });

    // A reopened day cannot be reopened again; closing creates revision 2 with a new snapshot.
    const secondReopen = await call("POST", `/v1/venues/${VENUE_A1}/close/reopen`, {
      token: owner,
      payload: { date: DATE, reason: "Encore", approvalId: await createReopenApproval(owner) },
    });
    expect(secondReopen.statusCode).toBe(409);

    const reclosed = await call("POST", `/v1/venues/${VENUE_A1}/close`, {
      token: manager,
      payload: { date: DATE, cashCountedCents: 12723 },
    });
    expect(reclosed.statusCode, reclosed.body).toBe(200);
    const finalState = reclosed.json();
    expect(finalState.currentClose).toMatchObject({
      businessDate: DATE,
      revision: 2,
      status: "closed",
      totalVarianceCents: 0,
    });
    expect(finalState.currentClose.snapshotHash).not.toBe(originalHash);
    expect(finalState.recentCloses.slice(0, 2).map((row) => [row.revision, row.status])).toEqual([
      [2, "closed"],
      [1, "reopened"],
    ]);
    const jobs = (
      await pool.query(
        `select aggregate_id, status from integration_job
         where venue_id = $1 and provider = 'quickbooks' and aggregate_type = 'daily_close'
         order by created_at asc`,
        [VENUE_A1],
      )
    ).rows;
    expect(jobs).toHaveLength(2);
    expect(jobs.every((job) => job.status === "succeeded")).toBe(true);
  });

  it("recovers QuickBooks failures with retry/reconnect and keeps the day closed", async () => {
    const owner = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);

    // Owner connects a revoked sandbox token -> export fails and connection needs reauth.
    const connected = await call("POST", `/v1/venues/${VENUE_A1}/integrations/quickbooks/connect`, {
      token: owner,
      payload: { authorizationCode: "revoked-code" },
    });
    expect(connected.statusCode, connected.body).toBe(200);
    expect(connected.json()).toMatchObject({ state: "connected", connected: true });
    const denied = await call("POST", `/v1/venues/${VENUE_A1}/integrations/quickbooks/connect`, {
      token: owner,
      payload: { authorizationCode: "denied" },
    });
    expect(denied.statusCode).toBe(422);

    const closed = await call("POST", `/v1/venues/${VENUE_A1}/close`, {
      token: owner,
      payload: { date: DATE, cashCountedCents: 12723 },
    });
    expect(closed.statusCode, closed.body).toBe(200);
    const state = closed.json();
    expect(state.state).toBe("closed");
    expect(state.currentClose.quickbooks).toMatchObject({
      status: "failed",
      lastError: "reauth_required",
      attempts: 1,
    });
    expect(state.quickbooks).toMatchObject({ state: "reauth_required", reauthRequired: true });

    // Reconnect with a valid sandbox code, then retry the export from the closed day.
    const reconnected = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/integrations/quickbooks/connect`,
      {
        token: owner,
        payload: { authorizationCode: "sandbox-reconnect" },
      },
    );
    expect(reconnected.statusCode, reconnected.body).toBe(200);
    expect(reconnected.json()).toMatchObject({ state: "connected", reauthRequired: false });
    const exported = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/close/${state.currentClose.id}/export`,
      { token: owner },
    );
    expect(exported.statusCode, exported.body).toBe(200);
    expect(exported.json()).toMatchObject({
      status: "succeeded",
      closeId: state.currentClose.id,
      totals: {
        netSalesCents: 15500,
        gstCents: 775,
        qstCents: 1547,
        taxCents: 2322,
        tipsCents: 2800,
        paymentsCents: 20622,
      },
    });
    const refreshed = await getState(owner);
    expect(refreshed.currentClose.quickbooks).toMatchObject({ status: "succeeded" });
    expect(refreshed.quickbooks.state).toBe("connected");

    // Accountant can trigger QuickBooks export on a closed day (export_reports) but not manage integration.
    const accountant = await loginToken(EMAILS.accountantA, PASSWORDS.accountantA);
    const accountantExport = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/close/${state.currentClose.id}/export`,
      { token: accountant },
    );
    expect(accountantExport.statusCode, accountantExport.body).toBe(200);
    expect(accountantExport.json().status).toBe("succeeded");
    const accountantConnect = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/integrations/quickbooks/disconnect`,
      { token: accountant },
    );
    expect(accountantConnect.statusCode).toBe(403);

    // Disconnect: a later close still succeeds but its export waits for reconnect.
    const disconnected = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/integrations/quickbooks/disconnect`,
      { token: owner },
    );
    expect(disconnected.statusCode, disconnected.body).toBe(200);
    expect(disconnected.json()).toMatchObject({ state: "disconnected", connected: false });
    const audited = (
      await pool.query(
        `select action from audit_event where venue_id = $1
           and action like 'integration.quickbooks.%' order by created_at asc`,
        [VENUE_A1],
      )
    ).rows.map((row) => row.action);
    expect(audited).toContain("integration.quickbooks.connected");
    expect(audited).toContain("integration.quickbooks.disconnected");
    expect(audited).toContain("integration.quickbooks.exported");
    expect(audited).toContain("integration.quickbooks.export_failed");
  });
});
