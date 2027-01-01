import { createServer } from "node:http";
import { gunzipSync } from "node:zlib";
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
  VENUE_B1,
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const db = createDb(pool);

async function startMockServer() {
  const requests = [];
  const server = createServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      let body = Buffer.concat(chunks);
      if (req.headers["content-encoding"] === "gzip") {
        try {
          body = gunzipSync(body);
        } catch {
          // Keep the raw bytes; assertions report the mismatch.
        }
      }
      requests.push({
        method: req.method,
        url: req.url,
        headers: req.headers,
        contentType: String(req.headers["content-type"] ?? ""),
        body: body.toString("utf8"),
      });
      res.writeHead(200, { "content-type": "application/json" });
      res.end("{}");
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return {
    requests,
    port: address.port,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function waitFor(check, timeoutMs = 5_000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (check()) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return check();
}

const envKeys = [
  "SENTRY_DSN",
  "OTEL_EXPORTER_OTLP_ENDPOINT",
  "OTEL_EXPORTER_OTLP_TRACES_ENDPOINT",
  "OTEL_SERVICE_NAME",
  "OBSERVABILITY_TEST_ROUTE",
  "LOG_LEVEL",
  "VIF_ENV",
  "VIF_RELEASE",
  "GITHUB_SHA",
  "OBSERVABILITY_STATUS_VENUE_ID",
];
const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));

let sentryMock;
let otlpMock;
let app;
let logLines;
let errorTraceId;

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

async function tokenFor(email, password) {
  const response = await call("POST", "/v1/auth/login", {
    payload: { email, password },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json().token;
}

async function cleanupObservabilityData() {
  await pool.query("delete from ops_alert where venue_id = any($1::text[])", [
    [VENUE_A1, VENUE_B1],
  ]);
  await pool.query("delete from ops_hub_heartbeat where venue_id = any($1::text[])", [
    [VENUE_A1, VENUE_B1],
  ]);
  await pool.query("delete from audit_event where action like 'observability.alert.%'");
  await pool.query("delete from sync_outbox where idempotency_key like 'obs_%'");
  await pool.query("delete from payment_intent where idempotency_key like 'obs_%'");
  await pool.query("delete from kds_ticket where id like 'kds_obs_%'");
  await pool.query("delete from \"check\" where id like 'chk_obs_%'");
  await pool.query("delete from \"order\" where id like 'ord_obs_%'");
  await pool.query("delete from table_session where id like 'tses_obs_%'");
  await pool.query("delete from \"table\" where id like 'tbl_obs_%'");
  await pool.query("delete from section where id like 'sec_obs_%'");
  await pool.query("delete from floor where id like 'flr_obs_%'");
}

async function insertOperationalFixture() {
  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ('flr_obs_salle', $1, $2, 'Salle', 1200, 800, 1, 'published', now())`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ('sec_obs_a', $1, $2, 'flr_obs_salle', 'A', 'Façade', 'amber', 1)`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into "table"
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h, status)
     values ('tbl_obs_d01', $1, $2, 'flr_obs_salle', 'sec_obs_a', 'D01', 4, 'square', 60, 60, 96, 72, 'seated')`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, covers, server_id, status, opened_at)
     values ('tses_obs_1', $1, $2, 'tbl_obs_d01', 2, $3, 'open', now() - interval '10 minutes')`,
    [TENANT_A, VENUE_A1, USER_IDS.serverA],
  );
  await pool.query(
    `insert into "order" (id, tenant_id, venue_id, table_session_id, server_id, status, channel)
     values ('ord_obs_1', $1, $2, 'tses_obs_1', $3, 'open', 'dine_in')`,
    [TENANT_A, VENUE_A1, USER_IDS.serverA],
  );
  await pool.query(
    `insert into "check"
       (id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents, gst_cents,
        qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents)
     values ('chk_obs_1', $1, $2, 'ord_obs_1', 'open', 10000, 0, 500, 998, 1498, 0, 0, 11498)`,
    [TENANT_A, VENUE_A1],
  );
}

function parseLogLines() {
  return logLines
    .join("")
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line));
}

function otlpAttribute(attributes, key) {
  const entry = (attributes ?? []).find((attribute) => attribute.key === key);
  if (!entry) {
    return undefined;
  }
  const value = entry.value ?? {};
  return value.stringValue ?? value.intValue ?? value.boolValue ?? value.doubleValue;
}

beforeAll(async () => {
  sentryMock = await startMockServer();
  otlpMock = await startMockServer();

  process.env.SENTRY_DSN = `http://0123456789abcdef0123456789abcdef@127.0.0.1:${sentryMock.port}/1`;
  process.env.OTEL_EXPORTER_OTLP_ENDPOINT = `http://127.0.0.1:${otlpMock.port}`;
  process.env.OTEL_SERVICE_NAME = "vif-api";
  process.env.OBSERVABILITY_TEST_ROUTE = "1";
  process.env.LOG_LEVEL = "info";
  process.env.VIF_ENV = "test";
  process.env.VIF_RELEASE = "obs-test-release";
  process.env.OBSERVABILITY_STATUS_VENUE_ID = VENUE_A1;

  logLines = [];
  const logDestination = {
    write(chunk) {
      logLines.push(chunk);
    },
  };
  app = await createApp({ logDestination });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  await runMigrations(db);
  await installFixtures(pool);
});

beforeEach(async () => {
  await cleanupObservabilityData();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
  await sentryMock?.close();
  await otlpMock?.close();
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe("observability and support tooling (STEP-033)", () => {
  it("serves the five-component dashboard with RBAC and tenant isolation", async () => {
    const owner = await tokenFor(EMAILS.ownerA, PASSWORDS.ownerA);
    const manager = await tokenFor(EMAILS.managerA, PASSWORDS.managerA);
    const accountant = await tokenFor(EMAILS.accountantA, PASSWORDS.accountantA);
    const host = await tokenFor(EMAILS.hostA, PASSWORDS.hostA);
    const ownerB = await tokenFor(EMAILS.ownerB, PASSWORDS.ownerB);

    const overview = await call("GET", `/v1/venues/${VENUE_A1}/observability/overview`, {
      token: owner,
    });
    expect(overview.statusCode, overview.body).toBe(200);
    const body = overview.json();
    expect(body).toMatchObject({
      venueId: VENUE_A1,
      environment: "test",
      release: "obs-test-release",
    });
    expect(typeof body.overall).toBe("string");
    expect(Object.keys(body.components).sort()).toEqual(["api", "hub", "kds", "payments", "sync"]);
    for (const component of Object.values(body.components)) {
      expect(["ok", "degraded", "down", "unknown"]).toContain(component.status);
    }
    expect(body.components.api.database.status).toBe("up");
    expect(body.components.api.redis.status).toBe("up");
    expect(Array.isArray(body.alerts)).toBe(true);
    expect(body.alerts).toEqual([]);

    // Accountant can read the dashboard; host and other tenants are denied.
    const accountantOverview = await call("GET", `/v1/venues/${VENUE_A1}/observability/overview`, {
      token: accountant,
    });
    expect(accountantOverview.statusCode, accountantOverview.body).toBe(200);
    const hostOverview = await call("GET", `/v1/venues/${VENUE_A1}/observability/overview`, {
      token: host,
    });
    expect(hostOverview.statusCode).toBe(403);
    expect(hostOverview.json().code).toBe("forbidden");
    const crossTenant = await call("GET", `/v1/venues/${VENUE_A1}/observability/overview`, {
      token: ownerB,
    });
    expect(crossTenant.statusCode).toBe(403);

    // Evaluation is a manager/owner-only action.
    const managerEvaluate = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/observability/alerts/evaluate`,
      { token: manager },
    );
    expect(managerEvaluate.statusCode, managerEvaluate.body).toBe(200);
    expect(managerEvaluate.json()).toMatchObject({ venueId: VENUE_A1, persisted: true });
    const accountantEvaluate = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/observability/alerts/evaluate`,
      { token: accountant },
    );
    expect(accountantEvaluate.statusCode).toBe(403);

    const diagnostics = await call("GET", `/v1/venues/${VENUE_A1}/observability/diagnostics`, {
      token: accountant,
    });
    expect(diagnostics.statusCode, diagnostics.body).toBe(200);
    expect(diagnostics.json()).toMatchObject({
      venueId: VENUE_A1,
      environment: "test",
      release: "obs-test-release",
      redactionPolicy: "vif-log-bundle-v1",
      supportRunbook: "docs/support-runbook.md",
    });
    expect(typeof diagnostics.json().nodeVersion).toBe("string");
    expect(diagnostics.json().components.sync.status).toBe("ok");
  });

  it("records hub heartbeats and fires hub_offline when the heartbeat is stale", async () => {
    const owner = await tokenFor(EMAILS.ownerA, PASSWORDS.ownerA);
    const heartbeat = await call("POST", `/v1/venues/${VENUE_A1}/hub/heartbeat`, {
      token: owner,
      payload: {
        instanceId: "hub_obs_1",
        instanceName: "Hub Obs",
        version: "0.1.0",
        status: "degraded",
        syncLagMs: 1200,
        checks: {
          database: "up",
          disk: "ok",
          printer: "offline",
          sync: "degraded",
          realtime: 2,
        },
      },
    });
    expect(heartbeat.statusCode, heartbeat.body).toBe(200);
    expect(heartbeat.json()).toMatchObject({
      venueId: VENUE_A1,
      instanceId: "hub_obs_1",
    });

    const overview = await call("GET", `/v1/venues/${VENUE_A1}/observability/overview`, {
      token: owner,
    });
    expect(overview.statusCode, overview.body).toBe(200);
    expect(overview.json().components.hub).toMatchObject({
      status: "degraded",
      instanceName: "Hub Obs",
      version: "0.1.0",
      reportedStatus: "degraded",
      syncLagMs: 1200,
      checks: { database: "up", disk: "ok", printer: "offline" },
    });
    expect(overview.json().components.hub.lastSeenSeconds).toBeLessThan(30);
    expect(overview.json().alerts.map((alert) => alert.ruleId)).not.toContain("hub_offline");

    await pool.query(
      `update ops_hub_heartbeat
       set last_seen_at = now() - interval '10 minutes',
           reported_at = now() - interval '10 minutes'
       where venue_id = $1 and instance_id = 'hub_obs_1'`,
      [VENUE_A1],
    );
    const evaluated = await call("POST", `/v1/venues/${VENUE_A1}/observability/alerts/evaluate`, {
      token: owner,
    });
    expect(evaluated.statusCode, evaluated.body).toBe(200);
    const hubAlert = evaluated.json().alerts.find((alert) => alert.ruleId === "hub_offline");
    expect(hubAlert).toMatchObject({
      severity: "warning",
      value: 600,
      threshold: 120,
    });
    const stored = await pool.query(
      `select rule_id, status, severity from ops_alert
       where venue_id = $1 and rule_id = 'hub_offline'`,
      [VENUE_A1],
    );
    expect(stored.rows).toEqual([{ rule_id: "hub_offline", status: "fired", severity: "warning" }]);
    const audits = await pool.query(
      `select action, entity_id from audit_event
       where tenant_id = $1 and action = 'observability.alert.fired'
       order by created_at desc`,
      [TENANT_A],
    );
    expect(audits.rows.some((row) => row.entity_id === `${VENUE_A1}:hub_offline`)).toBe(true);

    const nextOverview = await call("GET", `/v1/venues/${VENUE_A1}/observability/overview`, {
      token: owner,
    });
    expect(nextOverview.json().components.hub.status).toBe("down");
    expect(nextOverview.json().alerts.map((alert) => alert.ruleId)).toContain("hub_offline");
  });

  it("fires sync, payment, KDS, and DLQ alerts at thresholds and resolves them when healthy", async () => {
    const owner = await tokenFor(EMAILS.ownerA, PASSWORDS.ownerA);
    const ownerB = await tokenFor(EMAILS.ownerB, PASSWORDS.ownerB);
    await insertOperationalFixture();
    await pool.query(
      `insert into sync_outbox
         (id, tenant_id, venue_id, aggregate_type, aggregate_id, event_type, payload,
          payload_hash, idempotency_key, status, origin, created_at)
       values
         ('sob_obs_1', $1, $2, 'order', 'ord_obs_1', 'order.send', '{}'::jsonb,
          repeat('a', 64), 'obs_sync_lag', 'pending', 'client', now() - interval '2 minutes'),
         ('sob_obs_2', $1, $2, 'order', 'ord_obs_2', 'order.send', '{}'::jsonb,
          repeat('b', 64), 'obs_sync_dlq', 'dlq', 'client', now() - interval '2 minutes')`,
      [TENANT_A, VENUE_A1],
    );
    await pool.query(
      `insert into payment_intent
         (id, tenant_id, venue_id, check_id, idempotency_key, request_hash, amount_cents,
          status, created_at)
       values
         ('pint_obs_1', $1, $2, 'chk_obs_1', 'obs_pay_1', repeat('c', 64), 1500, 'timeout', now()),
         ('pint_obs_2', $1, $2, 'chk_obs_1', 'obs_pay_2', repeat('d', 64), 1500, 'declined', now()),
         ('pint_obs_3', $1, $2, 'chk_obs_1', 'obs_pay_3', repeat('e', 64), 1500, 'failed', now())`,
      [TENANT_A, VENUE_A1],
    );
    await pool.query(
      `insert into kds_ticket
         (id, tenant_id, venue_id, order_id, station, course, status, fired_at)
       values ('kds_obs_1', $1, $2, 'ord_obs_1', 'chaud', 'main', 'fired', now() - interval '10 minutes')`,
      [TENANT_A, VENUE_A1],
    );

    const evaluated = await call("POST", `/v1/venues/${VENUE_A1}/observability/alerts/evaluate`, {
      token: owner,
    });
    expect(evaluated.statusCode, evaluated.body).toBe(200);
    const fired = evaluated.json().alerts;
    const ruleIds = fired.map((alert) => alert.ruleId);
    expect(ruleIds).toEqual(
      expect.arrayContaining(["sync_lag", "sync_dlq", "payment_failure_spike", "kds_offline"]),
    );
    expect(ruleIds).not.toContain("hub_offline");
    expect(fired.find((alert) => alert.ruleId === "sync_lag")).toMatchObject({
      threshold: 60,
      severity: "warning",
    });
    expect(fired.find((alert) => alert.ruleId === "sync_dlq")).toMatchObject({
      threshold: 1,
      severity: "critical",
    });
    expect(fired.find((alert) => alert.ruleId === "payment_failure_spike")).toMatchObject({
      value: 3,
      threshold: 3,
      severity: "warning",
    });
    expect(fired.find((alert) => alert.ruleId === "kds_offline")).toMatchObject({
      value: 1,
      threshold: 1,
    });

    const stored = await pool.query(
      "select rule_id, status from ops_alert where venue_id = $1 order by rule_id",
      [VENUE_A1],
    );
    expect(stored.rows).toEqual([
      { rule_id: "kds_offline", status: "fired" },
      { rule_id: "payment_failure_spike", status: "fired" },
      { rule_id: "sync_dlq", status: "fired" },
      { rule_id: "sync_lag", status: "fired" },
    ]);

    const overview = await call("GET", `/v1/venues/${VENUE_A1}/observability/overview`, {
      token: owner,
    });
    expect(overview.json().overall).toBe("down");
    expect(overview.json().components.sync.status).toBe("down");
    expect(overview.json().components.kds.status).toBe("down");
    expect(overview.json().components.payments.status).toBe("degraded");
    expect(overview.json().alerts.length).toBeGreaterThanOrEqual(4);

    // Tenant B sees none of tenant A's degraded state.
    const otherTenant = await call("GET", `/v1/venues/${VENUE_B1}/observability/overview`, {
      token: ownerB,
    });
    expect(otherTenant.statusCode, otherTenant.body).toBe(200);
    expect(otherTenant.json().components.sync.pendingCount).toBe(0);
    expect(otherTenant.json().components.sync.dlqCount).toBe(0);
    expect(otherTenant.json().alerts).toEqual([]);

    // Clear the underlying conditions; evaluation resolves the persisted alerts.
    await pool.query(
      `update sync_outbox set status = 'synced', synced_at = now()
       where idempotency_key like 'obs_%'`,
    );
    await pool.query("delete from payment_intent where idempotency_key like 'obs_%'");
    await pool.query(
      `update kds_ticket set status = 'bumped', bumped_at = now()
       where id = 'kds_obs_1'`,
    );
    const resolved = await call("POST", `/v1/venues/${VENUE_A1}/observability/alerts/evaluate`, {
      token: owner,
    });
    expect(resolved.statusCode, resolved.body).toBe(200);
    expect(resolved.json().alerts).toEqual([]);
    expect(resolved.json().resolvedRuleIds).toEqual(
      expect.arrayContaining(["sync_lag", "sync_dlq", "payment_failure_spike", "kds_offline"]),
    );
    const resolvedRows = await pool.query(
      "select rule_id, status, resolved_at from ops_alert where venue_id = $1",
      [VENUE_A1],
    );
    expect(resolvedRows.rows).toHaveLength(4);
    expect(resolvedRows.rows.every((row) => row.status === "resolved")).toBe(true);
    expect(resolvedRows.rows.every((row) => row.resolved_at !== null)).toBe(true);
    const resolvedAudits = await pool.query(
      `select count(*)::int as count from audit_event
       where tenant_id = $1 and action = 'observability.alert.resolved'`,
      [TENANT_A],
    );
    expect(resolvedAudits.rows[0].count).toBe(4);
  });

  it("exports a redacted log bundle and diagnostics without secrets or PII", async () => {
    const owner = await tokenFor(EMAILS.ownerA, PASSWORDS.ownerA);
    const ownerB = await tokenFor(EMAILS.ownerB, PASSWORDS.ownerB);
    const host = await tokenFor(EMAILS.hostA, PASSWORDS.hostA);
    const accountant = await tokenFor(EMAILS.accountantA, PASSWORDS.accountantA);

    // Tenant B request must never leak into tenant A's bundle.
    await call("GET", `/v1/venues/${VENUE_B1}/observability/overview`, { token: ownerB });
    // Put PII-shaped query params into a tenant A access log line.
    const me = await call(
      "GET",
      `/v1/me?email=${encodeURIComponent(EMAILS.ownerA)}&phone=514-555-0199&token=query-secret-token&cardNumber=4111111111111111`,
      { token: owner },
    );
    expect(me.statusCode, me.body).toBe(200);

    const bundleResponse = await call("GET", `/v1/venues/${VENUE_A1}/observability/log-bundle`, {
      token: owner,
    });
    expect(bundleResponse.statusCode, bundleResponse.body).toBe(200);
    expect(bundleResponse.headers["content-disposition"]).toContain("attachment");
    expect(bundleResponse.headers["content-disposition"]).toContain(".json");
    expect(bundleResponse.headers["cache-control"]).toBe("no-store");
    const rawBundle = bundleResponse.body;
    const bundle = bundleResponse.json();
    expect(bundle).toMatchObject({
      bundleVersion: 1,
      policy: "vif-log-bundle-v1",
      venueId: VENUE_A1,
      redaction: { secrets: true, pii: true, policy: "vif-log-bundle-v1" },
    });
    expect(bundle.logCount).toBeGreaterThan(0);
    expect(bundle.logs).toHaveLength(bundle.logCount);
    expect(bundle.logs.every((entry) => entry.tenant_id === TENANT_A)).toBe(true);
    expect(bundle.logs.some((entry) => entry.route === "/v1/me")).toBe(true);
    const meLog = bundle.logs.find((entry) => entry.route === "/v1/me");
    expect(meLog.path).toBe("/v1/me?[redacted]");
    expect(bundle.diagnostics).toMatchObject({
      venueId: VENUE_A1,
      redactionPolicy: "vif-log-bundle-v1",
      supportRunbook: "docs/support-runbook.md",
    });

    for (const forbidden of [
      PASSWORDS.ownerA,
      owner,
      EMAILS.ownerA,
      "514-555-0199",
      "query-secret-token",
      "4111111111111111",
      VENUE_B1,
      "Bearer ",
    ]) {
      expect(rawBundle, `bundle leaked ${forbidden.slice(0, 18)}`).not.toContain(forbidden);
    }

    const diagnostics = await call("GET", `/v1/venues/${VENUE_A1}/observability/diagnostics`, {
      token: owner,
    });
    expect(diagnostics.statusCode, diagnostics.body).toBe(200);
    expect(diagnostics.json()).toMatchObject({
      redactionPolicy: "vif-log-bundle-v1",
      supportRunbook: "docs/support-runbook.md",
      thresholds: { syncLagSeconds: 60, hubOfflineSeconds: 120 },
    });
    expect(diagnostics.body).not.toContain(EMAILS.ownerA);
    expect(diagnostics.body).not.toContain("query-secret-token");

    const accountantBundle = await call("GET", `/v1/venues/${VENUE_A1}/observability/log-bundle`, {
      token: accountant,
    });
    expect(accountantBundle.statusCode).toBe(403);
    const hostBundle = await call("GET", `/v1/venues/${VENUE_A1}/observability/log-bundle`, {
      token: host,
    });
    expect(hostBundle.statusCode).toBe(403);
    const crossTenantBundle = await call("GET", `/v1/venues/${VENUE_A1}/observability/log-bundle`, {
      token: ownerB,
    });
    expect(crossTenantBundle.statusCode).toBe(403);
  });

  it("publishes a sanitized public status feed for the status page", async () => {
    const owner = await tokenFor(EMAILS.ownerA, PASSWORDS.ownerA);
    const initial = await call("GET", "/v1/public/status");
    expect(initial.statusCode, initial.body).toBe(200);
    const initialBody = initial.json();
    expect(initialBody).toMatchObject({
      status: "ok",
      supportPath: "/support",
      redactionPolicy: "vif-log-bundle-v1",
    });
    expect(Object.keys(initialBody.components).sort()).toEqual([
      "api",
      "hub",
      "kds",
      "payments",
      "sync",
    ]);
    for (const component of Object.values(initialBody.components)) {
      expect(["ok", "degraded", "down", "unknown"]).toContain(component.status);
    }
    expect(initialBody.components.api.status).toBe("ok");
    expect(initialBody.components.hub.status).toBe("unknown");
    expect(initialBody).not.toHaveProperty("venueId");
    expect(initialBody).not.toHaveProperty("tenantId");
    expect(initial.body).not.toContain(EMAILS.ownerA);

    const heartbeat = await call("POST", `/v1/venues/${VENUE_A1}/hub/heartbeat`, {
      token: owner,
      payload: {
        instanceId: "hub_public_1",
        instanceName: "Hub Public",
        version: "0.1.0",
        status: "degraded",
        syncLagMs: 0,
        checks: { database: "up" },
      },
    });
    expect(heartbeat.statusCode, heartbeat.body).toBe(200);
    const degraded = await call("GET", "/v1/public/status");
    expect(degraded.statusCode, degraded.body).toBe(200);
    expect(degraded.json().status).toBe("degraded");
    expect(degraded.json().components.hub.status).toBe("degraded");

    await pool.query(
      `update ops_hub_heartbeat
       set last_seen_at = now() - interval '5 minutes'
       where venue_id = $1 and instance_id = 'hub_public_1'`,
      [VENUE_A1],
    );
    const down = await call("GET", "/v1/public/status");
    expect(down.statusCode, down.body).toBe(200);
    expect(down.json().status).toBe("down");
    expect(down.json().components.hub.status).toBe("down");
    expect(down.json().alerts.map((alert) => alert.ruleId)).toContain("hub_offline");
  });
});

describe("observability pipeline (STEP-006, requires `pnpm dev:infra`)", () => {
  it("emits structured logs, exports OTLP traces, and delivers the Sentry test error with a shared trace id", async () => {
    const health = await app.inject({ method: "GET", url: "/health" });
    expect(health.statusCode).toBe(200);
    const healthTraceId = health.headers["x-trace-id"];
    expect(healthTraceId).toMatch(/^[0-9a-f]{32}$/);

    const login = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      payload: { email: EMAILS.ownerA, password: PASSWORDS.ownerA },
    });
    expect(login.statusCode, login.body).toBe(200);
    const token = login.json().token;

    const me = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(me.statusCode, me.body).toBe(200);
    const meTraceId = me.headers["x-trace-id"];
    expect(meTraceId).toMatch(/^[0-9a-f]{32}$/);

    const errorResponse = await app.inject({
      method: "POST",
      url: "/internal/observability/test-error",
    });
    expect(errorResponse.statusCode).toBe(500);
    expect(errorResponse.headers["content-type"]).toContain("application/problem+json");
    const problem = errorResponse.json();
    expect(problem.code).toBe("internal");
    errorTraceId = problem.traceId;
    expect(errorTraceId).toMatch(/^[0-9a-f]{32}$/);
    expect(errorResponse.headers["x-trace-id"]).toBe(errorTraceId);

    const logs = parseLogLines();
    const healthLog = logs.find(
      (entry) => entry.msg === "request.completed" && entry.trace_id === healthTraceId,
    );
    expect(healthLog).toMatchObject({
      service: "vif-api",
      environment: "test",
      release: "obs-test-release",
      method: "GET",
      route: "/health",
      status_code: 200,
      tenant_id: null,
      venue_id: null,
      user_id: null,
    });

    const meLog = logs.find(
      (entry) => entry.msg === "request.completed" && entry.trace_id === meTraceId,
    );
    expect(meLog).toMatchObject({
      method: "GET",
      route: "/v1/me",
      status_code: 200,
      tenant_id: TENANT_A,
      user_id: USER_IDS.ownerA,
      venue_id: null,
    });

    const errorCompleted = logs.find(
      (entry) => entry.msg === "request.completed" && entry.trace_id === errorTraceId,
    );
    expect(errorCompleted).toMatchObject({
      level: "error",
      method: "POST",
      route: "/internal/observability/test-error",
      status_code: 500,
    });
    const errorFailed = logs.find(
      (entry) => entry.msg === "request.failed" && entry.trace_id === errorTraceId,
    );
    expect(errorFailed).toMatchObject({ level: "error", code: "internal", status: 500 });
    expect(errorFailed.err.message).toBe("VIF observability test error");

    const rawLogs = logLines.join("");
    expect(rawLogs).not.toContain(PASSWORDS.ownerA);
    expect(rawLogs).not.toContain(token);

    // Closing the app flushes the batch span processor and Sentry transport.
    await app.close();
    app = undefined;

    const sentryReceived = await waitFor(() =>
      sentryMock.requests.some((request) => request.body.includes("VIF observability test error")),
    );
    expect(
      sentryReceived,
      sentryMock.requests
        .map((request) => `${request.url}: ${request.body.slice(0, 160)}`)
        .join("\n"),
    ).toBe(true);
    const sentryRequest = sentryMock.requests.find((request) =>
      request.body.includes("VIF observability test error"),
    );
    expect(sentryRequest.body).toContain(errorTraceId);
    expect(sentryRequest.body).not.toContain(PASSWORDS.ownerA);
    expect(sentryRequest.body).not.toContain(token);

    const otlpReceived = await waitFor(() => otlpMock.requests.length > 0);
    expect(otlpReceived).toBe(true);
    const traceRequest = otlpMock.requests.find((request) => request.url.includes("/v1/traces"));
    expect(traceRequest).toBeTruthy();
    const payload = JSON.parse(traceRequest.body);
    expect(payload.resourceSpans?.length).toBeGreaterThan(0);

    const resource = payload.resourceSpans[0].resource;
    expect(otlpAttribute(resource.attributes, "service.name")).toBe("vif-api");
    expect(otlpAttribute(resource.attributes, "service.version")).toBe("obs-test-release");
    expect(otlpAttribute(resource.attributes, "deployment.environment.name")).toBe("test");

    const spans = payload.resourceSpans.flatMap((resourceSpan) =>
      (resourceSpan.scopeSpans ?? []).flatMap((scopeSpan) => scopeSpan.spans ?? []),
    );
    const healthSpan = spans.find(
      (span) => span.traceId === healthTraceId && span.name === "GET /health",
    );
    expect(healthSpan).toBeTruthy();
    expect(otlpAttribute(healthSpan.attributes, "http.response.status_code")).toBe(200);

    const meSpan = spans.find((span) => span.traceId === meTraceId && span.name === "GET /v1/me");
    expect(meSpan).toBeTruthy();
    expect(otlpAttribute(meSpan.attributes, "vif.tenant_id")).toBe(TENANT_A);
    expect(otlpAttribute(meSpan.attributes, "vif.user_id")).toBe(USER_IDS.ownerA);

    const errorSpan = spans.find(
      (span) =>
        span.traceId === errorTraceId && span.name === "POST /internal/observability/test-error",
    );
    expect(errorSpan).toBeTruthy();
    expect(otlpAttribute(errorSpan.attributes, "http.response.status_code")).toBe(500);
  });
});
