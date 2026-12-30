import { createHmac } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, loadRootEnv } from "../../apps/api/dist/index.js";
import {
  createDb,
  createPool,
  resolveDatabaseConfig,
  runMigrations,
} from "../../packages/db/dist/index.js";
import { serviceDateForInstant } from "../../packages/domain/dist/index.js";
import {
  cleanupFixtures,
  EMAILS,
  installFixtures,
  PASSWORDS,
  TENANT_A,
  USER_IDS,
  VENUE_A1,
  VENUE_B1,
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
let app;

const WEBHOOK_SECRET =
  process.env.MONERIS_WEBHOOK_SECRET ?? "vif-local-only-moneris-webhook-secret";
const OFFLINE_LIMIT_CENTS = Number(process.env.MONERIS_OFFLINE_LIMIT_CENTS ?? "10000");

const FLOOR = "flr_mon_salle";
const SECTION = "sec_mon_a";
const TABLE = "tbl_mon_d01";
const SESSION = "tses_mon_open";
const ORDER = "ord_mon_1";
const CHECK = "chk_mon_1";
const CHECK_TOTAL = 22995;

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

function signWebhook(rawBody, secret = WEBHOOK_SECRET) {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

async function connectManager(token, authorizationCode = "sandbox-moneris-connect") {
  const response = await call("POST", monerisUrl("/connect"), {
    token,
    payload: { authorizationCode },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json();
}

async function pairTerminal(
  token,
  { terminalId, label = terminalId, sandboxOutcome = "approved" },
) {
  const response = await call("POST", monerisUrl("/terminals"), {
    token,
    payload: { terminalId, label, sandboxOutcome },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json();
}

async function statusManager(token) {
  const response = await call("GET", monerisUrl("/status"), { token });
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

async function setupMonerisFixture() {
  const tenant = TENANT_A;
  const venue = VENUE_A1;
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
     values ($1, $2, $3, $4, $5, 'D01', 4, 'square', 60, 60, 96, 72, 'seated')`,
    [TABLE, tenant, venue, FLOOR, SECTION],
  );
  await pool.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, covers, server_id, status, opened_at)
     values ($1, $2, $3, $4, 2, $5, 'open', now() - interval '5 minutes')`,
    [SESSION, tenant, venue, TABLE, USER_IDS.serverA],
  );
  await pool.query(
    `insert into "order" (id, tenant_id, venue_id, table_session_id, server_id, status, channel)
     values ($1, $2, $3, $4, $5, 'open', 'dine_in')`,
    [ORDER, tenant, venue, SESSION, USER_IDS.serverA],
  );
  await pool.query(
    `insert into "check"
       (id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents, gst_cents,
        qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents)
     values ($1, $2, $3, $4, 'open', 20000, 0, 1000, 1995, 2995, 0, 0, $5)`,
    [CHECK, tenant, venue, ORDER, CHECK_TOTAL],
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
  await setupMonerisFixture();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("Moneris integration API (STEP-023, requires `pnpm dev:infra`)", () => {
  it("AT-INT-07 connects with encrypted credentials and pairs terminals with health, RBAC, and tenant isolation", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    const owner = await login(EMAILS.ownerA, PASSWORDS.ownerA);
    const host = await login(EMAILS.hostA, PASSWORDS.hostA);
    const server = await login(EMAILS.serverA, PASSWORDS.serverA);
    const ownerB = await login(EMAILS.ownerB, PASSWORDS.ownerB);

    expect((await call("GET", monerisUrl("/status"), { token: host })).statusCode).toBe(403);
    expect(
      (
        await call("POST", monerisUrl("/terminals"), {
          token: server,
          payload: { terminalId: "term-forbidden" },
        })
      ).statusCode,
    ).toBe(403);
    expect((await call("GET", monerisUrl("/status"), { token: ownerB })).statusCode).toBe(403);
    const ownVenueB = await call("GET", `/v1/venues/${VENUE_B1}/integrations/moneris/status`, {
      token: ownerB,
    });
    expect(ownVenueB.statusCode, ownVenueB.body).toBe(200);
    expect(ownVenueB.json()).toMatchObject({ state: "disconnected", connected: false });

    const denied = await call("POST", monerisUrl("/connect"), {
      token: manager,
      payload: { authorizationCode: "denied" },
    });
    expect(denied.statusCode, denied.body).toBe(422);
    expect(denied.json().errors[0].code).toBe("access_denied");

    const connected = await connectManager(manager, "sandbox-moneris-1");
    expect(connected).toMatchObject({
      venueId: VENUE_A1,
      provider: "moneris",
      mode: "sandbox",
      state: "connected",
      connected: true,
      reauthRequired: false,
    });
    expect(connected.connection.credentialsConfigured).toBe(true);
    expect(connected.connection.lastSyncAt).toEqual(expect.any(String));
    expect(connected.token?.expiresAt).toEqual(expect.any(String));

    const tokenRows = await rows(
      `select token_ciphertext, scopes from integration_oauth_token
       where venue_id = $1 and provider = 'moneris'`,
      [VENUE_A1],
    );
    expect(tokenRows).toHaveLength(1);
    expect(tokenRows[0].token_ciphertext).toMatch(/^v1\./);
    expect(tokenRows[0].token_ciphertext).not.toContain("mon_sbx_at_");
    expect(tokenRows[0].token_ciphertext).not.toContain("mon_sbx_rt_");
    expect(tokenRows[0].scopes).toContain("payments");
    const [connection] = await rows(
      `select status, credentials_ref, last_sync_at from integration_connection
       where venue_id = $1 and provider = 'moneris'`,
      [VENUE_A1],
    );
    expect(connection.status).toBe("connected");
    expect(connection.credentials_ref).toMatch(/^vault:\/\/encrypted\/tok_/);
    expect(connection.last_sync_at).not.toBeNull();
    const connectAudits = await rows(
      `select actor_id, after from audit_event
       where venue_id = $1 and action = 'integration.moneris.connected'`,
      [VENUE_A1],
    );
    expect(connectAudits).toHaveLength(1);
    expect(connectAudits[0].actor_id).toBe(USER_IDS.managerA);
    expect(JSON.stringify(connectAudits[0].after)).not.toContain("mon_sbx_at_");

    const ownerStatus = await statusManager(owner);
    expect(ownerStatus.state).toBe("connected");
    expect(ownerStatus.terminals).toEqual([]);

    const paired = await pairTerminal(manager, {
      terminalId: "term-comptoir-1",
      label: "Comptoir",
    });
    expect(paired.terminals).toEqual([
      expect.objectContaining({
        terminalId: "term-comptoir-1",
        label: "Comptoir",
        status: "paired",
        health: "healthy",
      }),
    ]);
    expect(paired.connectivity).toEqual({
      pairedTerminals: 1,
      healthyTerminals: 1,
      offlineTerminals: 0,
    });
    const terminalRows = await rows(
      `select terminal_id, label, status, health, sandbox_outcome from payment_terminal
       where venue_id = $1 and provider = 'moneris'`,
      [VENUE_A1],
    );
    expect(terminalRows).toEqual([
      {
        terminal_id: "term-comptoir-1",
        label: "Comptoir",
        status: "paired",
        health: "healthy",
        sandbox_outcome: "approved",
      },
    ]);
    const pairAudit = await rows(
      `select actor_id, after from audit_event
       where venue_id = $1 and action = 'integration.moneris.terminal_paired'`,
      [VENUE_A1],
    );
    expect(pairAudit).toHaveLength(1);
    expect(pairAudit[0].actor_id).toBe(USER_IDS.managerA);
    expect(pairAudit[0].after).toMatchObject({
      provider: "moneris",
      terminalId: "term-comptoir-1",
      health: "healthy",
    });

    const health = await call("POST", monerisUrl("/terminals/term-comptoir-1/health"), {
      token: manager,
    });
    expect(health.statusCode, health.body).toBe(200);
    expect(health.json().terminals[0]).toMatchObject({
      terminalId: "term-comptoir-1",
      health: "healthy",
    });
    expect(health.json().terminals[0].lastHealthCheckAt).toEqual(expect.any(String));
    const healthAudit = await rows(
      `select after from audit_event
       where venue_id = $1 and action = 'integration.moneris.terminal_health_checked'`,
      [VENUE_A1],
    );
    expect(healthAudit).toHaveLength(1);
    expect(healthAudit[0].after).toMatchObject({
      terminalId: "term-comptoir-1",
      health: "healthy",
    });

    const offline = await pairTerminal(manager, {
      terminalId: "term-offline-health",
      label: "Terrasse",
      sandboxOutcome: "offline",
    });
    expect(
      offline.terminals.find((terminal) => terminal.terminalId === "term-offline-health"),
    ).toMatchObject({ status: "paired", health: "offline" });
    expect(offline.connectivity).toMatchObject({
      pairedTerminals: 2,
      healthyTerminals: 1,
      offlineTerminals: 1,
    });

    const unpaired = await call("DELETE", monerisUrl("/terminals/term-offline-health"), {
      token: manager,
    });
    expect(unpaired.statusCode, unpaired.body).toBe(200);
    expect(
      unpaired.json().terminals.find((terminal) => terminal.terminalId === "term-offline-health"),
    ).toMatchObject({ status: "unpaired", health: "offline" });

    const disconnected = await call("POST", monerisUrl("/disconnect"), { token: manager });
    expect(disconnected.statusCode, disconnected.body).toBe(200);
    expect(disconnected.json()).toMatchObject({
      state: "disconnected",
      connected: false,
      connection: { status: "disconnected", credentialsConfigured: false },
    });
    expect(disconnected.json().terminals.every((terminal) => terminal.status === "unpaired")).toBe(
      true,
    );
    const tokensAfter = await rows(
      `select id from integration_oauth_token where venue_id = $1 and provider = 'moneris'`,
      [VENUE_A1],
    );
    expect(tokensAfter).toEqual([]);
    const disconnectAudit = await rows(
      `select id from audit_event
       where venue_id = $1 and action = 'integration.moneris.disconnected'`,
      [VENUE_A1],
    );
    expect(disconnectAudit).toHaveLength(1);
    expect((await statusManager(manager)).state).toBe("disconnected");
  });

  it("AT-PAY-04/05/08/11 returns approved/declined/timeout results idempotently without storing card data", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    const server = await login(EMAILS.serverA, PASSWORDS.serverA);
    await connectManager(manager, "sandbox-moneris-payments");
    await pairTerminal(manager, { terminalId: "term-main", label: "Comptoir" });
    await pairTerminal(manager, {
      terminalId: "term-decline",
      label: "Comptoir 2",
      sandboxOutcome: "declined",
    });
    await pairTerminal(manager, {
      terminalId: "term-timeout",
      label: "Comptoir 3",
      sandboxOutcome: "timeout",
    });

    const started = performance.now();
    const approved = await createIntent(
      server,
      { checkId: CHECK, amountCents: 10000, tipCents: 500, terminalId: "term-main" },
      "mon-intent-key-0001",
    );
    const elapsedMs = performance.now() - started;
    expect(approved.statusCode, approved.body).toBe(200);
    expect(elapsedMs).toBeLessThan(5000);
    const approvedBody = approved.json();
    expect(approvedBody).toMatchObject({
      checkId: CHECK,
      provider: "moneris",
      terminalId: "term-main",
      amountCents: 10000,
      tipCents: 500,
      chargeCents: 10500,
      status: "approved",
      providerRef: expect.stringMatching(/^mon_sbx_/),
      authCode: expect.stringMatching(/^AUTH/),
      failureCode: null,
      duplicate: false,
      mode: "terminal",
    });
    expect(approvedBody.paymentId).toEqual(expect.any(String));
    expect(approvedBody.timeline.map((entry) => entry.status)).toEqual([
      "sent",
      "waiting",
      "approved",
    ]);
    const [payment] = await rows(
      `select id, provider, provider_ref, amount_cents, tip_cents, status
       from payment where id = $1`,
      [approvedBody.paymentId],
    );
    expect(payment).toEqual({
      id: approvedBody.paymentId,
      provider: "moneris",
      provider_ref: approvedBody.providerRef,
      amount_cents: 10000,
      tip_cents: 500,
      status: "approved",
    });
    const [check] = await rows(`select tip_cents, total_cents from "check" where id = $1`, [CHECK]);
    expect(check).toEqual({ tip_cents: 500, total_cents: CHECK_TOTAL });
    const paymentSum = await rows(
      `select coalesce(sum(amount_cents), 0)::int as paid from payment where check_id = $1`,
      [CHECK],
    );
    expect(paymentSum[0].paid).toBe(10000);

    const retry = await createIntent(
      server,
      { checkId: CHECK, amountCents: 10000, tipCents: 500, terminalId: "term-main" },
      "mon-intent-key-0001",
    );
    expect(retry.statusCode, retry.body).toBe(200);
    expect(retry.json()).toMatchObject({
      id: approvedBody.id,
      paymentId: approvedBody.paymentId,
      providerRef: approvedBody.providerRef,
      status: "approved",
      duplicate: true,
    });
    const paymentCount = await rows(
      `select count(*)::int as count from payment where check_id = $1 and provider = 'moneris'`,
      [CHECK],
    );
    expect(paymentCount[0].count).toBe(1);
    const intentCount = await rows(
      `select count(*)::int as count from payment_intent where venue_id = $1`,
      [VENUE_A1],
    );
    expect(intentCount[0].count).toBe(1);

    const conflicting = await createIntent(
      server,
      { checkId: CHECK, amountCents: 10000, tipCents: 0, terminalId: "term-main" },
      "mon-intent-key-0001",
    );
    expect(conflicting.statusCode, conflicting.body).toBe(409);
    expect(conflicting.json().errors[0].code).toBe("idempotency_conflict");

    const withCardData = await createIntent(
      server,
      {
        checkId: CHECK,
        amountCents: 1000,
        terminalId: "term-main",
        pan: "4111111111111111",
        cvv: "123",
      },
      "mon-intent-key-pan",
    );
    expect(withCardData.statusCode, withCardData.body).toBe(422);
    expect(withCardData.json().code).toBe("validation");
    const sensitive = await rows(
      `select
         (select count(*)::int from payment_intent
          where idempotency_key = 'mon-intent-key-pan') as intents,
         (select count(*)::int from audit_event
          where after::text like '%4111111111111111%' or after::text like '%"cvv"%') as audits,
         (select count(*)::int from external_order
          where payload::text like '%4111111111111111%') as external`,
    );
    expect(sensitive[0]).toEqual({ intents: 0, audits: 0, external: 0 });
    const cardColumns = await rows(
      `select table_name, column_name from information_schema.columns
       where table_schema = 'public'
         and table_name in ('payment', 'payment_intent', 'payment_refund', 'payment_terminal',
                            'payment_settlement')
         and column_name ~ '(^|_)(pan|cvv|expiry|track|card)($|_)'`,
    );
    expect(cardColumns).toEqual([]);

    const declined = await createIntent(
      server,
      { checkId: CHECK, amountCents: 5000, terminalId: "term-decline" },
      "mon-intent-key-decline",
    );
    expect(declined.statusCode, declined.body).toBe(200);
    expect(declined.json()).toMatchObject({
      status: "declined",
      terminalId: "term-decline",
      failureCode: "DECLINED",
      failureMessage: "Card declined by issuer",
      paymentId: null,
      duplicate: false,
    });
    expect(declined.json().timeline.map((entry) => entry.status)).toEqual([
      "sent",
      "waiting",
      "declined",
    ]);
    const declinedAudit = await rows(
      `select after from audit_event
       where venue_id = $1 and action = 'payment.intent.declined'`,
      [VENUE_A1],
    );
    expect(declinedAudit).toHaveLength(1);
    expect(declinedAudit[0].after).toMatchObject({
      terminalId: "term-decline",
      failureCode: "DECLINED",
    });

    const timeout = await createIntent(
      server,
      { checkId: CHECK, amountCents: 5000, terminalId: "term-timeout" },
      "mon-intent-key-timeout",
    );
    expect(timeout.statusCode, timeout.body).toBe(200);
    expect(timeout.json()).toMatchObject({
      status: "timeout",
      terminalId: "term-timeout",
      providerRef: expect.stringMatching(/^mon_sbx_pending_/),
      paymentId: null,
      duplicate: false,
    });
    const timeoutAudit = await rows(
      `select id from audit_event where venue_id = $1 and action = 'payment.intent.timeout'`,
      [VENUE_A1],
    );
    expect(timeoutAudit).toHaveLength(1);
  });

  it("AT-PAY-12/AT-PAY-15 refunds only with manager approval and reason, audits, and reconciles Moneris batch vs Vif payments", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    const server = await login(EMAILS.serverA, PASSWORDS.serverA);
    await connectManager(manager, "sandbox-moneris-refunds");
    await pairTerminal(manager, { terminalId: "term-refund", label: "Comptoir" });

    const intent = await createIntent(
      server,
      { checkId: CHECK, tipCents: 500, terminalId: "term-refund" },
      "mon-refund-intent-1",
    );
    expect(intent.statusCode, intent.body).toBe(200);
    const paymentId = intent.json().paymentId;
    const providerRef = intent.json().providerRef;
    const totalCharge = CHECK_TOTAL + 500;
    const businessDate = serviceDateForInstant(new Date(), "America/Toronto");

    const matchedSync = await call("POST", monerisUrl("/sync"), {
      token: manager,
      payload: { date: businessDate },
    });
    expect(matchedSync.statusCode, matchedSync.body).toBe(200);
    expect(matchedSync.json().settlement).toMatchObject({
      businessDate,
      status: "matched",
      remoteGrossCents: totalCharge,
      remoteRefundCents: 0,
      remoteNetCents: totalCharge,
      localGrossCents: totalCharge,
      localRefundCents: 0,
      localNetCents: totalCharge,
      varianceCents: 0,
      toleranceCents: 1,
      discrepancies: [],
    });
    expect(matchedSync.json().settlement.batchRef).toMatch(/^mon_sbx_batch_/);

    const serverRefund = await call("POST", paymentsUrl(`/${paymentId}/refund`), {
      token: server,
      payload: { reason: "Client insatisfait" },
    });
    expect(serverRefund.statusCode, serverRefund.body).toBe(403);

    const invalidRefund = await call("POST", paymentsUrl(`/${paymentId}/refund`), {
      token: manager,
      payload: { reason: "no" },
    });
    expect(invalidRefund.statusCode, invalidRefund.body).toBe(422);

    const refund = await call("POST", paymentsUrl(`/${paymentId}/refund`), {
      token: manager,
      payload: { reason: "Client insatisfait" },
    });
    expect(refund.statusCode, refund.body).toBe(200);
    const refundBody = refund.json();
    expect(refundBody).toMatchObject({
      id: paymentId,
      provider: "moneris",
      providerRef,
      amountCents: CHECK_TOTAL,
      tipCents: 500,
      totalCents: totalCharge,
      status: "refunded",
      refundedCents: totalCharge,
      refundStatus: "full",
    });
    expect(refundBody.refunds).toHaveLength(1);
    expect(refundBody.refunds[0]).toMatchObject({
      paymentId,
      provider: "moneris",
      providerRef: expect.stringMatching(/^mon_sbx_ref_/),
      amountCents: totalCharge,
      tipCents: 500,
      reason: "Client insatisfait",
      status: "approved",
      requestedBy: USER_IDS.managerA,
      approvedBy: USER_IDS.managerA,
    });
    const refundRows = await rows(
      `select id, payment_id, check_id, amount_cents, tip_cents, reason, status, approved_by
       from payment_refund where payment_id = $1`,
      [paymentId],
    );
    expect(refundRows).toHaveLength(1);
    expect(refundRows[0]).toMatchObject({
      payment_id: paymentId,
      check_id: CHECK,
      amount_cents: totalCharge,
      tip_cents: 500,
      reason: "Client insatisfait",
      status: "approved",
      approved_by: USER_IDS.managerA,
    });
    const refundAudit = await rows(
      `select actor_id, before, after from audit_event
       where venue_id = $1 and action = 'payment.refunded' and entity_id = $2`,
      [VENUE_A1, paymentId],
    );
    expect(refundAudit).toHaveLength(1);
    expect(refundAudit[0].actor_id).toBe(USER_IDS.managerA);
    expect(refundAudit[0].before).toMatchObject({ status: "approved" });
    expect(refundAudit[0].after).toMatchObject({
      paymentId,
      checkId: CHECK,
      amountCents: totalCharge,
      tipCents: 500,
      reason: "Client insatisfait",
      providerRef: expect.stringMatching(/^mon_sbx_ref_/),
      approvedBy: USER_IDS.managerA,
      paymentStatus: "refunded",
      remainingRefundableCents: 0,
    });

    const secondRefund = await call("POST", paymentsUrl(`/${paymentId}/refund`), {
      token: manager,
      payload: { reason: "Deuxième demande" },
    });
    expect(secondRefund.statusCode, secondRefund.body).toBe(409);
    expect(secondRefund.json().errors[0].code).toBe("already_refunded");

    const listed = await call("GET", paymentsUrl(`?checkId=${CHECK}`), { token: server });
    expect(listed.statusCode, listed.body).toBe(200);
    const listedPayment = listed.json().payments.find((payment) => payment.id === paymentId);
    expect(listedPayment).toMatchObject({
      status: "refunded",
      refundedCents: totalCharge,
      refundStatus: "full",
      authCode: expect.stringMatching(/^AUTH/),
    });
    expect(listed.json().summary).toMatchObject({
      grossCents: totalCharge,
      refundsCents: totalCharge,
      netCents: 0,
    });

    const afterRefundSync = await call("POST", monerisUrl("/sync"), {
      token: manager,
      payload: { date: businessDate },
    });
    expect(afterRefundSync.statusCode, afterRefundSync.body).toBe(200);
    expect(afterRefundSync.json().settlement).toMatchObject({
      status: "matched",
      remoteGrossCents: totalCharge,
      remoteRefundCents: totalCharge,
      remoteNetCents: 0,
      localGrossCents: totalCharge,
      localRefundCents: totalCharge,
      localNetCents: 0,
      varianceCents: 0,
      discrepancies: [],
    });

    // A local-only payment missing from the Moneris batch must appear as a discrepancy.
    await pool.query(
      `insert into payment
         (id, tenant_id, venue_id, check_id, provider, provider_ref, amount_cents, tip_cents, status)
       values ('pay_mon_local_only', $1, $2, $3, 'moneris', 'mon_local_only', 5000, 0, 'approved')`,
      [TENANT_A, VENUE_A1, CHECK],
    );
    const discrepancySync = await call("POST", monerisUrl("/sync"), {
      token: manager,
      payload: { date: businessDate },
    });
    expect(discrepancySync.statusCode, discrepancySync.body).toBe(200);
    const discrepancy = discrepancySync.json().settlement;
    expect(discrepancy).toMatchObject({
      status: "discrepancy",
      remoteNetCents: 0,
      localNetCents: 5000,
      varianceCents: -5000,
      toleranceCents: 1,
    });
    expect(discrepancy.discrepancies).toEqual([
      expect.objectContaining({
        field: "moneris_vs_vif",
        localCents: 5000,
        remoteCents: 0,
        deltaCents: -5000,
        toleranceCents: 1,
      }),
    ]);
    const persisted = await rows(
      `select status, variance_cents, discrepancies from payment_settlement
       where venue_id = $1 and provider = 'moneris' and business_date = $2`,
      [VENUE_A1, businessDate],
    );
    expect(persisted).toHaveLength(1);
    expect(persisted[0].status).toBe("discrepancy");
    expect(persisted[0].variance_cents).toBe(-5000);
    expect(persisted[0].discrepancies.length).toBe(1);
    const settlementAudits = await rows(
      `select after from audit_event
       where venue_id = $1 and action = 'payment.settlement.reconciled'
       order by created_at asc`,
      [VENUE_A1],
    );
    expect(settlementAudits).toHaveLength(3);
    expect(settlementAudits[2].after).toMatchObject({
      businessDate,
      status: "discrepancy",
      varianceCents: -5000,
      discrepancyFields: ["moneris_vs_vif"],
    });
  });

  it("AT-INT-08/AT-PAY-07 verifies webhook signatures, dedupes events once, and reconciles timeout approvals", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    const server = await login(EMAILS.serverA, PASSWORDS.serverA);
    await connectManager(manager, "sandbox-moneris-webhooks");
    await pairTerminal(manager, {
      terminalId: "term-timeout-webhook",
      label: "Comptoir",
      sandboxOutcome: "timeout",
    });
    const intent = await createIntent(
      server,
      { checkId: CHECK, amountCents: 5000, tipCents: 0, terminalId: "term-timeout-webhook" },
      "mon-webhook-intent-1",
    );
    expect(intent.statusCode, intent.body).toBe(200);
    const intentBody = intent.json();
    expect(intentBody.status).toBe("timeout");

    const badBody = JSON.stringify({
      id: "evt_mon_bad_1",
      type: "payment.approved",
      venueId: VENUE_A1,
      data: { intentId: intentBody.id },
    });
    const rejected = await call("POST", "/v1/webhooks/moneris", {
      payload: badBody,
      headers: { "content-type": "application/json", "x-moneris-signature": "deadbeef" },
    });
    expect(rejected.statusCode, rejected.body).toBe(401);
    const rejectedAudit = await rows(
      `select after from audit_event
       where venue_id = $1 and action = 'integration.webhook.rejected'`,
      [VENUE_A1],
    );
    expect(rejectedAudit).toHaveLength(1);
    expect(rejectedAudit[0].after).toMatchObject({
      provider: "moneris",
      reason: "invalid_signature",
      eventId: "evt_mon_bad_1",
    });
    expect(
      await rows(
        `select id from external_order where venue_id = $1 and external_id = 'webhook:evt_mon_bad_1'`,
        [VENUE_A1],
      ),
    ).toEqual([]);

    const goodBody = JSON.stringify({
      id: "evt_mon_ok_1",
      type: "payment.approved",
      venueId: VENUE_A1,
      data: {
        intentId: intentBody.id,
        providerRef: intentBody.providerRef,
        authCode: "AUTH-WEBHOOK-1",
        pan: "4111111111111111",
        cvv: "999",
      },
    });
    const signature = signWebhook(goodBody);
    const processed = await call("POST", "/v1/webhooks/moneris", {
      payload: goodBody,
      headers: {
        "content-type": "application/json",
        "x-moneris-signature": `sha256=${signature}`,
      },
    });
    expect(processed.statusCode, processed.body).toBe(200);
    expect(processed.json()).toMatchObject({
      received: true,
      duplicate: false,
      eventId: "evt_mon_ok_1",
      type: "payment.approved",
    });
    const [approvedIntent] = await rows(
      `select status, payment_id, provider_ref, auth_code, status_history
       from payment_intent where id = $1`,
      [intentBody.id],
    );
    expect(approvedIntent.status).toBe("approved");
    expect(approvedIntent.provider_ref).toBe(intentBody.providerRef);
    expect(approvedIntent.auth_code).toBe("AUTH-WEBHOOK-1");
    expect(approvedIntent.payment_id).toEqual(expect.any(String));
    expect(approvedIntent.status_history.map((entry) => entry.status)).toContain("approved");
    const paymentRows = await rows(
      `select id, provider, provider_ref, amount_cents, tip_cents, status
       from payment where id = $1`,
      [approvedIntent.payment_id],
    );
    expect(paymentRows).toEqual([
      {
        id: approvedIntent.payment_id,
        provider: "moneris",
        provider_ref: intentBody.providerRef,
        amount_cents: 5000,
        tip_cents: 0,
        status: "approved",
      },
    ]);
    const paidSum = await rows(
      `select coalesce(sum(amount_cents), 0)::int as paid from payment where check_id = $1`,
      [CHECK],
    );
    expect(paidSum[0].paid).toBe(5000);
    const processedAudit = await rows(
      `select after from audit_event
       where venue_id = $1 and action = 'integration.webhook.processed'`,
      [VENUE_A1],
    );
    expect(processedAudit).toHaveLength(1);
    expect(processedAudit[0].after).toMatchObject({
      provider: "moneris",
      eventId: "evt_mon_ok_1",
      eventType: "payment.approved",
      matched: true,
    });
    const intentAudit = await rows(
      `select after from audit_event
       where venue_id = $1 and action = 'payment.intent.approved' and entity_id = $2`,
      [VENUE_A1, intentBody.id],
    );
    expect(intentAudit).toHaveLength(1);
    expect(intentAudit[0].after).toMatchObject({
      source: "webhook",
      paymentId: approvedIntent.payment_id,
      providerRef: intentBody.providerRef,
    });
    const storedWebhook = await rows(
      `select status, payload from external_order
       where venue_id = $1 and provider = 'moneris' and external_id = 'webhook:evt_mon_ok_1'`,
      [VENUE_A1],
    );
    expect(storedWebhook).toHaveLength(1);
    expect(storedWebhook[0].status).toBe("processed");
    expect(JSON.stringify(storedWebhook[0].payload)).not.toContain("4111111111111111");
    expect(JSON.stringify(storedWebhook[0].payload)).not.toContain('"cvv"');

    const duplicate = await call("POST", "/v1/webhooks/moneris", {
      payload: goodBody,
      headers: {
        "content-type": "application/json",
        "x-moneris-signature": signature,
      },
    });
    expect(duplicate.statusCode, duplicate.body).toBe(200);
    expect(duplicate.json()).toMatchObject({ received: true, duplicate: true });
    expect(
      await rows(
        `select count(*)::int as count from payment where check_id = $1 and provider = 'moneris'`,
        [CHECK],
      ),
    ).toEqual([{ count: 1 }]);
    expect(
      await rows(
        `select count(*)::int as count from audit_event
         where venue_id = $1 and action = 'integration.webhook.processed'`,
        [VENUE_A1],
      ),
    ).toEqual([{ count: 1 }]);
    expect(
      await rows(
        `select count(*)::int as count from external_order
         where venue_id = $1 and provider = 'moneris' and external_id = 'webhook:evt_mon_ok_1'`,
        [VENUE_A1],
      ),
    ).toEqual([{ count: 1 }]);
  });

  it("AT-PAY-10 queues offline payments within the store-and-forward limit and supports standalone fallback", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    const server = await login(EMAILS.serverA, PASSWORDS.serverA);
    await connectManager(manager, "sandbox-moneris-offline");
    await pairTerminal(manager, {
      terminalId: "term-offline-queue",
      label: "Terrasse",
      sandboxOutcome: "offline",
    });

    const queued = await createIntent(
      server,
      { checkId: CHECK, amountCents: 5000, terminalId: "term-offline-queue" },
      "mon-offline-intent-1",
    );
    expect(queued.statusCode, queued.body).toBe(200);
    expect(queued.json()).toMatchObject({
      status: "queued_offline",
      mode: "offline_queue",
      amountCents: 5000,
      providerRef: null,
      paymentId: null,
      duplicate: false,
    });
    expect(queued.json().timeline.map((entry) => entry.status)).toEqual(["sent", "queued_offline"]);
    const queuedIntents = await rows(
      `select count(*)::int as count from payment where check_id = $1`,
      [CHECK],
    );
    expect(queuedIntents[0].count).toBe(0);
    const jobs = await rows(
      `select id, job_type, status, aggregate_id, payload from integration_job
       where venue_id = $1 and provider = 'moneris'`,
      [VENUE_A1],
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      job_type: "payment_forward",
      status: "pending",
      aggregate_id: queued.json().id,
    });
    const statusAfterQueue = await statusManager(manager);
    expect(statusAfterQueue.offlineQueue).toMatchObject({
      limitCents: OFFLINE_LIMIT_CENTS,
      queuedCount: 1,
    });
    expect(statusAfterQueue.offlineQueue.oldestQueuedAt).toEqual(expect.any(String));
    expect(statusAfterQueue.counts.pending).toBe(1);

    const queueRetry = await createIntent(
      server,
      { checkId: CHECK, amountCents: 5000, terminalId: "term-offline-queue" },
      "mon-offline-intent-1",
    );
    expect(queueRetry.statusCode, queueRetry.body).toBe(200);
    expect(queueRetry.json()).toMatchObject({
      id: queued.json().id,
      status: "queued_offline",
      duplicate: true,
    });
    expect(
      await rows(
        `select count(*)::int as count from integration_job
         where venue_id = $1 and provider = 'moneris'`,
        [VENUE_A1],
      ),
    ).toEqual([{ count: 1 }]);

    // Restore the terminal simulator and let health/sync forward the queued payment.
    const restored = await pairTerminal(manager, {
      terminalId: "term-offline-queue",
      label: "Terrasse",
      sandboxOutcome: "approved",
    });
    expect(
      restored.terminals.find((terminal) => terminal.terminalId === "term-offline-queue"),
    ).toMatchObject({ health: "healthy" });
    const health = await call("POST", monerisUrl("/terminals/term-offline-queue/health"), {
      token: manager,
    });
    expect(health.statusCode, health.body).toBe(200);
    const healthBody = health.json();
    expect(healthBody.offlineQueue.queuedCount).toBe(0);
    expect(healthBody.errors).toEqual([]);
    expect(healthBody.counts.succeeded).toBeGreaterThanOrEqual(1);
    const [recoveredIntent] = await rows(
      `select status, payment_id, provider_ref, auth_code, metadata from payment_intent where id = $1`,
      [queued.json().id],
    );
    expect(recoveredIntent.status).toBe("approved");
    expect(recoveredIntent.payment_id).toEqual(expect.any(String));
    expect(recoveredIntent.provider_ref).toMatch(/^mon_sbx_/);
    expect(recoveredIntent.metadata.mode).toBe("offline_queue");
    const paymentsAfterQueue = await rows(
      `select id, provider, provider_ref, amount_cents, tip_cents, status from payment
       where check_id = $1`,
      [CHECK],
    );
    expect(paymentsAfterQueue).toHaveLength(1);
    expect(paymentsAfterQueue[0]).toMatchObject({
      provider: "moneris",
      amount_cents: 5000,
      tip_cents: 0,
      status: "approved",
    });
    const forwardAudit = await rows(
      `select after from audit_event
       where venue_id = $1 and action = 'payment.intent.approved' and entity_id = $2`,
      [VENUE_A1, queued.json().id],
    );
    expect(forwardAudit).toHaveLength(1);
    expect(forwardAudit[0].after).toMatchObject({
      mode: "offline_queue",
      source: "forward",
      paymentId: recoveredIntent.payment_id,
    });

    // Above the store-and-forward limit: conflict unless standalone fallback is provided.
    await pairTerminal(manager, {
      terminalId: "term-offline-high",
      label: "Terrasse 2",
      sandboxOutcome: "offline",
    });
    const tooHigh = await createIntent(
      server,
      {
        checkId: CHECK,
        amountCents: OFFLINE_LIMIT_CENTS + 5000,
        terminalId: "term-offline-high",
      },
      "mon-offline-intent-high",
    );
    expect(tooHigh.statusCode, tooHigh.body).toBe(409);
    const tooHighErrors = tooHigh.json().errors.map((error) => error.code);
    expect(tooHighErrors).toEqual(
      expect.arrayContaining(["terminal_offline", "manual_reference_required"]),
    );

    const manual = await createIntent(
      server,
      {
        checkId: CHECK,
        amountCents: OFFLINE_LIMIT_CENTS + 5000,
        terminalId: "term-offline-high",
        standaloneReference: "STANDALONE-123",
      },
      "mon-offline-intent-manual",
    );
    expect(manual.statusCode, manual.body).toBe(200);
    expect(manual.json()).toMatchObject({
      status: "approved",
      mode: "standalone",
      manualReference: "STANDALONE-123",
      providerRef: "manual:STANDALONE-123",
      amountCents: OFFLINE_LIMIT_CENTS + 5000,
    });
    const manualPolicy = await rows(
      `select provider, provider_ref, amount_cents, status from payment where id = $1`,
      [manual.json().paymentId],
    );
    expect(manualPolicy).toEqual([
      {
        provider: "moneris_manual",
        provider_ref: "manual:STANDALONE-123",
        amount_cents: OFFLINE_LIMIT_CENTS + 5000,
        status: "approved",
      },
    ]);
    const manualAudit = await rows(
      `select after from audit_event
       where venue_id = $1 and action = 'payment.manual_reference_recorded'`,
      [VENUE_A1],
    );
    expect(manualAudit).toHaveLength(1);
    expect(manualAudit[0].after).toMatchObject({
      manualReference: "STANDALONE-123",
      paymentId: manual.json().paymentId,
    });
  });

  it("AT-INT-12/BR-I-01 refreshes Moneris credentials silently and marks revoked credentials reauth_required until reconnect", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    const server = await login(EMAILS.serverA, PASSWORDS.serverA);
    await connectManager(manager, "sandbox-moneris-refresh");
    await pairTerminal(manager, { terminalId: "term-refresh", label: "Comptoir" });
    const [tokenBefore] = await rows(
      `select id, token_ciphertext from integration_oauth_token
       where venue_id = $1 and provider = 'moneris'`,
      [VENUE_A1],
    );
    await pool.query(
      `update integration_oauth_token
       set access_expires_at = now() - interval '1 minute', refreshed_at = null
       where id = $1`,
      [tokenBefore.id],
    );
    const refreshed = await createIntent(
      server,
      { checkId: CHECK, amountCents: 5000, terminalId: "term-refresh" },
      "mon-refresh-intent-1",
    );
    expect(refreshed.statusCode, refreshed.body).toBe(200);
    expect(refreshed.json().status).toBe("approved");
    const [tokenAfter] = await rows(
      `select token_ciphertext, refreshed_at, access_expires_at
       from integration_oauth_token where id = $1`,
      [tokenBefore.id],
    );
    expect(tokenAfter.token_ciphertext).not.toBe(tokenBefore.token_ciphertext);
    expect(tokenAfter.token_ciphertext).not.toContain("mon_sbx_at_");
    expect(tokenAfter.refreshed_at).not.toBeNull();
    expect(new Date(tokenAfter.access_expires_at).getTime()).toBeGreaterThan(Date.now());
    const refreshAudit = await rows(
      `select actor_id, after from audit_event
       where venue_id = $1 and action = 'integration.moneris.token_refreshed'`,
      [VENUE_A1],
    );
    expect(refreshAudit).toHaveLength(1);
    expect(refreshAudit[0].actor_id).toBe(USER_IDS.serverA);
    expect(JSON.stringify(refreshAudit[0].after)).not.toContain("mon_sbx_at_");
    expect(JSON.stringify(refreshAudit[0].after)).not.toContain("mon_sbx_rt_");

    const revokedConnect = await connectManager(manager, "revoked-moneris-code-1");
    expect(revokedConnect.state).toBe("connected");
    await pool.query(
      `update integration_oauth_token set access_expires_at = now() - interval '1 minute'
       where venue_id = $1 and provider = 'moneris'`,
      [VENUE_A1],
    );
    const reauthAttempt = await createIntent(
      server,
      { checkId: CHECK, amountCents: 1000, terminalId: "term-refresh" },
      "mon-reauth-intent-1",
    );
    expect(reauthAttempt.statusCode, reauthAttempt.body).toBe(409);
    expect(reauthAttempt.json().errors[0].code).toBe("reauth_required");
    const reauthStatus = await statusManager(manager);
    expect(reauthStatus).toMatchObject({
      state: "reauth_required",
      connected: false,
      reauthRequired: true,
      lastError: "reauth_required",
    });
    const [revokedToken] = await rows(
      `select revoked_at from integration_oauth_token
       where venue_id = $1 and provider = 'moneris'`,
      [VENUE_A1],
    );
    expect(revokedToken.revoked_at).not.toBeNull();
    expect(
      (
        await rows(
          `select id from audit_event
           where venue_id = $1 and action = 'integration.moneris.reauth_required'`,
          [VENUE_A1],
        )
      ).length,
    ).toBeGreaterThanOrEqual(1);
    const blockedPair = await call("POST", monerisUrl("/terminals"), {
      token: manager,
      payload: { terminalId: "term-blocked" },
    });
    expect(blockedPair.statusCode, blockedPair.body).toBe(409);
    expect(blockedPair.json().errors[0].code).toBe("reauth_required");
    const blockedSync = await call("POST", monerisUrl("/sync"), {
      token: manager,
      payload: {},
    });
    expect(blockedSync.statusCode, blockedSync.body).toBe(409);
    expect(blockedSync.json().errors[0].code).toBe("reauth_required");

    const reconnected = await connectManager(manager, "sandbox-moneris-reconnect");
    expect(reconnected).toMatchObject({
      state: "connected",
      connected: true,
      reauthRequired: false,
    });
    const recovered = await createIntent(
      server,
      { checkId: CHECK, amountCents: 1000, terminalId: "term-refresh" },
      "mon-reauth-recovered-1",
    );
    expect(recovered.statusCode, recovered.body).toBe(200);
    expect(recovered.json().status).toBe("approved");
  });

  it("auto-provisions encrypted sandbox credentials for a seeded local-sandbox Moneris connection", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    await pool.query(
      `insert into integration_connection
         (id, tenant_id, venue_id, provider, status, credentials_ref)
       values ('int_mon_seeded', $1, $2, 'moneris', 'connected',
               'vault://local-sandbox/moneris')`,
      [TENANT_A, VENUE_A1],
    );
    const status = await statusManager(manager);
    expect(status.state).toBe("connected");
    const paired = await pairTerminal(manager, { terminalId: "term-seeded", label: "Bar" });
    expect(paired.terminals).toEqual([
      expect.objectContaining({ terminalId: "term-seeded", health: "healthy" }),
    ]);
    const tokens = await rows(
      `select token_ciphertext from integration_oauth_token
       where venue_id = $1 and provider = 'moneris'`,
      [VENUE_A1],
    );
    expect(tokens).toHaveLength(1);
    expect(tokens[0].token_ciphertext).toMatch(/^v1\./);
    expect(tokens[0].token_ciphertext).not.toContain("mon_sbx_at_");
  });
});
