import assert from "node:assert/strict";
import { createApp, loadRootEnv } from "../apps/api/dist/index.js";
import {
  createDb,
  createPool,
  resolveDatabaseConfig,
  runMigrations,
} from "../packages/db/dist/index.js";
import {
  cleanupFixtures,
  EMAILS,
  installFixtures,
  PASSWORDS,
  TENANT_A,
  USER_IDS,
  VENUE_A1,
} from "../tests/integration/auth-fixtures.mjs";

/**
 * STEP-033 manual alert test (`pnpm test:alerts`).
 *
 * Boots the real API against local Postgres/Redis with the deterministic test
 * tenant, injects threshold-breaking sync/payment/KDS conditions, calls the
 * manager alert-evaluation endpoint, and asserts the expected alerts fire and
 * persist. All fixture data is removed afterwards.
 */

let pool;
let app;

async function cleanup() {
  if (app) {
    await app.close().catch(() => undefined);
    app = undefined;
  }
  if (pool) {
    await cleanupFixtures(pool).catch(() => undefined);
    await pool.end().catch(() => undefined);
    pool = undefined;
  }
}

async function main() {
  loadRootEnv();
  pool = createPool(resolveDatabaseConfig());
  await runMigrations(createDb(pool));
  await installFixtures(pool);
  app = await createApp({ logDestination: { write() {} } });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  const login = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    payload: { email: EMAILS.ownerA, password: PASSWORDS.ownerA },
  });
  assert.equal(login.statusCode, 200, login.body);
  const token = login.json().token;
  const auth = { authorization: `Bearer ${token}` };
  const evaluate = () =>
    app.inject({
      method: "POST",
      url: `/v1/venues/${VENUE_A1}/observability/alerts/evaluate`,
      headers: auth,
    });

  const baseline = await evaluate();
  assert.equal(baseline.statusCode, 200, baseline.body);
  assert.deepEqual(baseline.json().alerts, [], "baseline must have no alerts");

  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ('flr_obs_drill', $1, $2, 'Salle', 1200, 800, 1, 'published', now())`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ('sec_obs_drill', $1, $2, 'flr_obs_drill', 'A', 'Façade', 'amber', 1)`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into "table"
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h, status)
     values ('tbl_obs_drill', $1, $2, 'flr_obs_drill', 'sec_obs_drill', 'D01', 4, 'square', 60, 60, 96, 72, 'seated')`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, covers, server_id, status, opened_at)
     values ('tses_obs_drill', $1, $2, 'tbl_obs_drill', 2, $3, 'open', now() - interval '10 minutes')`,
    [TENANT_A, VENUE_A1, USER_IDS.serverA],
  );
  await pool.query(
    `insert into "order" (id, tenant_id, venue_id, table_session_id, server_id, status, channel)
     values ('ord_obs_drill', $1, $2, 'tses_obs_drill', $3, 'open', 'dine_in')`,
    [TENANT_A, VENUE_A1, USER_IDS.serverA],
  );
  await pool.query(
    `insert into "check"
       (id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents, gst_cents,
        qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents)
     values ('chk_obs_drill', $1, $2, 'ord_obs_drill', 'open', 10000, 0, 500, 998, 1498, 0, 0, 11498)`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into sync_outbox
       (id, tenant_id, venue_id, aggregate_type, aggregate_id, event_type, payload,
        payload_hash, idempotency_key, status, origin, created_at)
     values
       ('sob_obs_drill_1', $1, $2, 'order', 'ord_obs_drill', 'order.send', '{}'::jsonb,
        repeat('a', 64), 'obs_drill_lag', 'pending', 'client', now() - interval '2 minutes'),
       ('sob_obs_drill_2', $1, $2, 'order', 'ord_obs_drill', 'order.send', '{}'::jsonb,
        repeat('b', 64), 'obs_drill_dlq', 'dlq', 'client', now() - interval '2 minutes')`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into payment_intent
       (id, tenant_id, venue_id, check_id, idempotency_key, request_hash, amount_cents, status, created_at)
     values
       ('pint_obs_drill_1', $1, $2, 'chk_obs_drill', 'obs_drill_pay_1', repeat('c', 64), 1500, 'timeout', now()),
       ('pint_obs_drill_2', $1, $2, 'chk_obs_drill', 'obs_drill_pay_2', repeat('d', 64), 1500, 'declined', now()),
       ('pint_obs_drill_3', $1, $2, 'chk_obs_drill', 'obs_drill_pay_3', repeat('e', 64), 1500, 'failed', now())`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into kds_ticket
       (id, tenant_id, venue_id, order_id, station, course, status, fired_at)
     values ('kds_obs_drill', $1, $2, 'ord_obs_drill', 'chaud', 'main', 'fired', now() - interval '10 minutes')`,
    [TENANT_A, VENUE_A1],
  );

  const fired = await evaluate();
  assert.equal(fired.statusCode, 200, fired.body);
  const result = fired.json();
  const ruleIds = result.alerts.map((alert) => alert.ruleId);
  for (const expected of ["sync_lag", "sync_dlq", "payment_failure_spike", "kds_offline"]) {
    assert.ok(ruleIds.includes(expected), `expected alert ${expected}, got ${ruleIds.join(",")}`);
  }
  const stored = await pool.query(
    `select rule_id, status, severity, value, threshold
     from ops_alert
     where venue_id = $1
     order by rule_id`,
    [VENUE_A1],
  );
  assert.equal(stored.rows.length, 4);
  assert.ok(stored.rows.every((row) => row.status === "fired"));

  console.log(
    JSON.stringify(
      {
        drill: "manual-alert",
        result: "PASS",
        venueId: VENUE_A1,
        evaluatedAt: result.evaluatedAt,
        fired: result.alerts.map((alert) => ({
          ruleId: alert.ruleId,
          severity: alert.severity,
          value: alert.value,
          threshold: alert.threshold,
        })),
        persisted: result.persisted,
      },
      null,
      2,
    ),
  );
}

try {
  await main();
} catch (error) {
  console.error("[alert:drill] FAIL", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await cleanup();
  process.exit(process.exitCode ?? 0);
}
