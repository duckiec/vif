import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, loadRootEnv } from "../../apps/api/dist/index.js";
import {
  createDb,
  createPool,
  resolveDatabaseConfig,
  runMigrations,
} from "../../packages/db/dist/index.js";
import {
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

const FLOOR = "flr_pay_salle";
const SECTION = "sec_pay_a";
const TABLE = "tbl_pay_d01";
const SESSION = "tses_pay_open";
const ORDER = "ord_pay_1";
const CHECK = "chk_pay_1";
const CHECK_TOTAL = 9658;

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
  const headers = { ...(options.headers ?? {}) };
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  if (options.idempotencyKey) {
    headers["idempotency-key"] = options.idempotencyKey;
  }
  return app.inject({
    method,
    url,
    headers,
    ...(options.payload !== undefined ? { payload: options.payload } : {}),
  });
}

function monerisUrl(suffix = "") {
  return `/v1/venues/${VENUE_A1}/integrations/moneris${suffix}`;
}

function paymentsUrl(suffix = "") {
  return `/v1/venues/${VENUE_A1}/payments${suffix}`;
}

async function connectManager(token) {
  const response = await call("POST", monerisUrl("/connect"), {
    token,
    payload: { authorizationCode: "sandbox-step-024" },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json();
}

async function pairTerminal(token, terminalId, sandboxOutcome = "approved") {
  const response = await call("POST", monerisUrl("/terminals"), {
    token,
    payload: { terminalId, label: terminalId, sandboxOutcome },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json();
}

async function createIntent(token, payload, key) {
  return call("POST", paymentsUrl("/intent"), {
    token,
    idempotencyKey: key,
    payload,
  });
}

async function setupPaymentFixture() {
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
     values ($1, $2, $3, $4, $5, 'D01', 4, 'square', 60, 60, 96, 72, 'seated')`,
    [TABLE, TENANT_A, VENUE_A1, FLOOR, SECTION],
  );
  await pool.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, covers, server_id, status, opened_at)
     values ($1, $2, $3, $4, 2, $5, 'open', now() - interval '5 minutes')`,
    [SESSION, TENANT_A, VENUE_A1, TABLE, USER_IDS.serverA],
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
     values ($1, $2, $3, $4, 'open', 8400, 0, 420, 838, 1258, 0, 0, $5)`,
    [CHECK, TENANT_A, VENUE_A1, ORDER, CHECK_TOTAL],
  );
}

beforeAll(async () => {
  await runMigrations(appDb);
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

beforeEach(async () => {
  await installFixtures(pool);
  await setupPaymentFixture();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("payment presentment API (STEP-024)", () => {
  it("takes card + card + cash split tender, tracks exact totals, enforces closure at zero, and records non-fiscal receipt choice", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    const server = await login(EMAILS.serverA, PASSWORDS.serverA);
    const host = await login(EMAILS.hostA, PASSWORDS.hostA);
    await connectManager(manager);
    await pairTerminal(manager, "term-split", "approved");

    expect((await call("GET", paymentsUrl("/context"), { token: host })).statusCode).toBe(403);
    const context = await call("GET", paymentsUrl("/context"), { token: server });
    expect(context.statusCode, context.body).toBe(200);
    expect(context.json()).toMatchObject({
      venueId: VENUE_A1,
      provider: "moneris",
      mode: "sandbox",
      state: "connected",
      connected: true,
      reauthRequired: false,
    });
    expect(context.json().terminals).toEqual([
      expect.objectContaining({
        terminalId: "term-split",
        status: "paired",
        health: "healthy",
      }),
    ]);
    expect(context.body).not.toContain("token_ciphertext");
    expect(context.body).not.toContain("mon_sbx_at_");

    const started = performance.now();
    const first = await createIntent(
      server,
      {
        checkId: CHECK,
        method: "terminal",
        amountCents: 5000,
        tipCents: 500,
        terminalId: "term-split",
      },
      "pay-step-024-card-1",
    );
    expect(performance.now() - started).toBeLessThan(5000);
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toMatchObject({
      checkId: CHECK,
      method: "terminal",
      terminalId: "term-split",
      amountCents: 5000,
      tipCents: 500,
      chargeCents: 5500,
      status: "approved",
      last4: "4242",
      duplicate: false,
      mode: "terminal",
    });
    const firstId = first.json().id;
    const firstPaymentId = first.json().paymentId;
    expect(firstPaymentId).toEqual(expect.any(String));

    const replay = await createIntent(
      server,
      {
        checkId: CHECK,
        method: "terminal",
        amountCents: 5000,
        tipCents: 500,
        terminalId: "term-split",
      },
      "pay-step-024-card-1",
    );
    expect(replay.statusCode, replay.body).toBe(200);
    expect(replay.json()).toMatchObject({
      id: firstId,
      paymentId: firstPaymentId,
      duplicate: true,
    });
    expect(
      await rows(`select count(*)::int as count from payment where check_id = $1`, [CHECK]),
    ).toEqual([{ count: 1 }]);

    const second = await createIntent(
      server,
      {
        checkId: CHECK,
        method: "terminal",
        amountCents: 2000,
        tipCents: 0,
        terminalId: "term-split",
      },
      "pay-step-024-card-2",
    );
    expect(second.statusCode, second.body).toBe(200);
    expect(second.json()).toMatchObject({ status: "approved", amountCents: 2000 });

    const partialClose = await call("POST", `/v1/venues/${VENUE_A1}/checks/${CHECK}/close`, {
      token: server,
    });
    expect(partialClose.statusCode, partialClose.body).toBe(409);
    expect(partialClose.json().errors[0].code).toBe("balance_outstanding");
    const stillOpen = await rows(`select status from "check" where id = $1`, [CHECK]);
    expect(stillOpen).toEqual([{ status: "open" }]);

    const insufficient = await createIntent(
      server,
      { checkId: CHECK, method: "cash", amountCents: 2658, tipCents: 0, cashTenderedCents: 1000 },
      "pay-step-024-cash-short",
    );
    expect(insufficient.statusCode, insufficient.body).toBe(422);
    expect(insufficient.json().errors[0].code).toBe("cash_tendered_insufficient");

    const cardField = await createIntent(
      server,
      {
        checkId: CHECK,
        method: "cash",
        amountCents: 2658,
        tipCents: 1000,
        cashTenderedCents: 5000,
        pan: "4111111111111111",
        cvv: "123",
      },
      "pay-step-024-card-field",
    );
    expect(cardField.statusCode, cardField.body).toBe(422);
    expect(
      await rows(
        `select count(*)::int as count from audit_event
         where after::text like '%4111111111111111%' or after::text like '%"pan"%'`,
      ),
    ).toEqual([{ count: 0 }]);

    const cash = await createIntent(
      server,
      {
        checkId: CHECK,
        method: "cash",
        amountCents: 2658,
        tipCents: 1000,
        cashTenderedCents: 5000,
      },
      "pay-step-024-cash-3",
    );
    expect(cash.statusCode, cash.body).toBe(200);
    expect(cash.json()).toMatchObject({
      method: "cash",
      mode: "cash",
      status: "approved",
      amountCents: 2658,
      tipCents: 1000,
      chargeCents: 3658,
      cashTenderedCents: 5000,
      changeCents: 1342,
      providerRef: expect.stringMatching(/^cash:/),
      authCode: null,
    });
    expect(cash.json().paymentId).toEqual(expect.any(String));
    const cashPayment = await rows(
      `select provider, provider_ref, amount_cents, tip_cents, status from payment where id = $1`,
      [cash.json().paymentId],
    );
    expect(cashPayment).toEqual([
      {
        provider: "cash",
        provider_ref: cash.json().providerRef,
        amount_cents: 2658,
        tip_cents: 1000,
        status: "approved",
      },
    ]);

    const [check] = await rows(`select status, tip_cents, total_cents from "check" where id = $1`, [
      CHECK,
    ]);
    expect(check).toEqual({ status: "open", tip_cents: 1500, total_cents: CHECK_TOTAL });
    const paymentSum = await rows(
      `select coalesce(sum(amount_cents), 0)::int as paid,
              coalesce(sum(tip_cents), 0)::int as tips,
              count(*)::int as count
       from payment where check_id = $1`,
      [CHECK],
    );
    expect(paymentSum).toEqual([{ paid: CHECK_TOTAL, tips: 1500, count: 3 }]);

    const checkDetail = await call("GET", `/v1/venues/${VENUE_A1}/checks/${CHECK}`, {
      token: server,
    });
    expect(checkDetail.statusCode, checkDetail.body).toBe(200);
    expect(checkDetail.json().totals).toMatchObject({
      subtotalCents: 8400,
      taxCents: 1258,
      totalCents: CHECK_TOTAL,
      paidCents: CHECK_TOTAL,
      balanceCents: 0,
      tipCents: 1500,
    });
    expect(checkDetail.json().payments).toHaveLength(3);

    const receipt = await call("POST", paymentsUrl(`/intent/${firstId}/receipt`), {
      token: server,
      payload: { channel: "email", destination: "guest@example.test" },
    });
    expect(receipt.statusCode, receipt.body).toBe(200);
    expect(receipt.json()).toMatchObject({ id: firstId, receiptChannel: "email" });
    expect(
      (
        await call("POST", paymentsUrl(`/intent/${firstId}/receipt`), {
          token: host,
          payload: { channel: "print" },
        })
      ).statusCode,
    ).toBe(403);
    const badReceipt = await call("POST", paymentsUrl(`/intent/${firstId}/receipt`), {
      token: server,
      payload: { channel: "email", destination: "not-an-email" },
    });
    expect(badReceipt.statusCode, badReceipt.body).toBe(422);
    const [intentRow] = await rows(`select metadata from payment_intent where id = $1`, [firstId]);
    expect(intentRow.metadata.receipt).toEqual({ channel: "email" });
    expect(JSON.stringify(intentRow.metadata)).not.toContain("guest@example.test");
    const receiptAudits = await rows(
      `select after from audit_event where action = 'payment.receipt.selected' and entity_id = $1`,
      [firstId],
    );
    expect(receiptAudits).toHaveLength(1);
    expect(JSON.stringify(receiptAudits[0].after)).not.toContain("guest@example.test");
    expect(receiptAudits[0].after).toMatchObject({ channel: "email", intentId: firstId });

    const close = await call("POST", `/v1/venues/${VENUE_A1}/checks/${CHECK}/close`, {
      token: server,
    });
    expect(close.statusCode, close.body).toBe(200);
    expect(close.json()).toMatchObject({ status: "closed" });
    const closeAudits = await rows(
      `select actor_id from audit_event where action = 'check.closed' and entity_id = $1`,
      [CHECK],
    );
    expect(closeAudits).toEqual([{ actor_id: USER_IDS.serverA }]);
    const closedAgain = await call("POST", `/v1/venues/${VENUE_A1}/checks/${CHECK}/close`, {
      token: server,
    });
    expect(closedAgain.statusCode, closedAgain.body).toBe(409);
    const closedIntent = await createIntent(
      server,
      { checkId: CHECK, method: "cash", amountCents: 100 },
      "pay-step-024-closed",
    );
    expect(closedIntent.statusCode, closedIntent.body).toBe(409);
    expect(closedIntent.json().errors[0].code).toBe("check_closed");

    const list = await call("GET", paymentsUrl(`?checkId=${CHECK}`), { token: server });
    expect(list.statusCode, list.body).toBe(200);
    expect(list.json().payments).toHaveLength(3);
    expect(list.json().summary).toMatchObject({
      grossCents: 11158,
      refundsCents: 0,
      netCents: 11158,
      count: 3,
    });
    expect(list.json().intents.find((intent) => intent.id === firstId)).toMatchObject({
      method: "terminal",
      status: "approved",
      last4: "4242",
      receiptChannel: "email",
    });
  });

  it("AT-PAY-05 replays five concurrent identical intents into one charge and one payment", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    const server = await login(EMAILS.serverA, PASSWORDS.serverA);
    await connectManager(manager);
    await pairTerminal(manager, "term-concurrent", "approved");

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        createIntent(
          server,
          { checkId: CHECK, amountCents: 5000, tipCents: 250, terminalId: "term-concurrent" },
          "pay-step-024-concurrent",
        ),
      ),
    );
    for (const result of results) {
      expect(result.statusCode, result.body).toBe(200);
      expect(result.json()).toMatchObject({
        status: "approved",
        amountCents: 5000,
        tipCents: 250,
        method: "terminal",
      });
    }
    const ids = new Set(results.map((result) => result.json().id));
    const paymentIds = new Set(results.map((result) => result.json().paymentId));
    expect(ids.size).toBe(1);
    expect(paymentIds.size).toBe(1);
    expect(
      await rows(`select count(*)::int as count from payment_intent where venue_id = $1`, [
        VENUE_A1,
      ]),
    ).toEqual([{ count: 1 }]);
    expect(
      await rows(`select count(*)::int as count from payment where check_id = $1`, [CHECK]),
    ).toEqual([{ count: 1 }]);
    expect(
      await rows(
        `select coalesce(sum(amount_cents), 0)::int as paid from payment where check_id = $1`,
        [CHECK],
      ),
    ).toEqual([{ paid: 5000 }]);
  });

  it("keeps declined/timeout retries safe and supports standalone manual reference fallback", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    const server = await login(EMAILS.serverA, PASSWORDS.serverA);
    await connectManager(manager);
    await pairTerminal(manager, "term-approve", "approved");
    await pairTerminal(manager, "term-decline", "declined");
    await pairTerminal(manager, "term-timeout", "timeout");

    const declined = await createIntent(
      server,
      { checkId: CHECK, amountCents: 1000, terminalId: "term-decline" },
      "pay-step-024-decline-1",
    );
    expect(declined.statusCode, declined.body).toBe(200);
    expect(declined.json()).toMatchObject({
      status: "declined",
      failureCode: "DECLINED",
      paymentId: null,
      method: "terminal",
    });
    const declinedReplay = await createIntent(
      server,
      { checkId: CHECK, amountCents: 1000, terminalId: "term-decline" },
      "pay-step-024-decline-1",
    );
    expect(declinedReplay.statusCode, declinedReplay.body).toBe(200);
    expect(declinedReplay.json()).toMatchObject({
      id: declined.json().id,
      status: "declined",
      duplicate: true,
    });
    expect(
      await rows(`select count(*)::int as count from payment where check_id = $1`, [CHECK]),
    ).toEqual([{ count: 0 }]);

    const retried = await createIntent(
      server,
      { checkId: CHECK, amountCents: 1000, terminalId: "term-approve" },
      "pay-step-024-retry-new-key",
    );
    expect(retried.statusCode, retried.body).toBe(200);
    expect(retried.json()).toMatchObject({
      status: "approved",
      amountCents: 1000,
      method: "terminal",
    });
    expect(
      await rows(`select count(*)::int as count from payment where check_id = $1`, [CHECK]),
    ).toEqual([{ count: 1 }]);

    const timeout = await createIntent(
      server,
      { checkId: CHECK, amountCents: 500, terminalId: "term-timeout" },
      "pay-step-024-timeout-1",
    );
    expect(timeout.statusCode, timeout.body).toBe(200);
    expect(timeout.json()).toMatchObject({
      status: "timeout",
      paymentId: null,
      providerRef: expect.stringMatching(/^mon_sbx_pending_/),
    });
    const timeoutReplay = await createIntent(
      server,
      { checkId: CHECK, amountCents: 500, terminalId: "term-timeout" },
      "pay-step-024-timeout-1",
    );
    expect(timeoutReplay.statusCode, timeoutReplay.body).toBe(200);
    expect(timeoutReplay.json()).toMatchObject({
      id: timeout.json().id,
      status: "timeout",
      duplicate: true,
    });
    expect(
      await rows(`select count(*)::int as count from payment where check_id = $1`, [CHECK]),
    ).toEqual([{ count: 1 }]);

    const receiptDeclined = await call(
      "POST",
      paymentsUrl(`/intent/${declined.json().id}/receipt`),
      { token: server, payload: { channel: "print" } },
    );
    expect(receiptDeclined.statusCode, receiptDeclined.body).toBe(409);
    expect(receiptDeclined.json().errors[0].code).toBe("payment_not_approved");

    const standalone = await createIntent(
      server,
      {
        checkId: CHECK,
        method: "standalone",
        amountCents: 2000,
        tipCents: 250,
        standaloneReference: "MAN-42",
      },
      "pay-step-024-standalone",
    );
    expect(standalone.statusCode, standalone.body).toBe(200);
    expect(standalone.json()).toMatchObject({
      method: "standalone",
      mode: "standalone",
      status: "approved",
      manualReference: "MAN-42",
      providerRef: "manual:MAN-42",
    });
    const manualPayment = await rows(
      `select provider, provider_ref, amount_cents, tip_cents from payment where id = $1`,
      [standalone.json().paymentId],
    );
    expect(manualPayment).toEqual([
      {
        provider: "moneris_manual",
        provider_ref: "manual:MAN-42",
        amount_cents: 2000,
        tip_cents: 250,
      },
    ]);
    const manualAudit = await rows(
      `select after from audit_event
       where action = 'payment.manual_reference_recorded' and entity_id = $1`,
      [standalone.json().id],
    );
    expect(manualAudit).toHaveLength(1);
    expect(manualAudit[0].after).toMatchObject({ manualReference: "MAN-42" });
  });
});
