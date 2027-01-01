import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { createApp } from "../apps/api/dist/index.js";
import { createHub } from "../apps/hub/dist/index.js";
import {
  createDb,
  createPool,
  loadRootEnv,
  resolveDatabaseConfig,
  runMigrations,
} from "../packages/db/dist/index.js";
import {
  ERROR_BUDGET_POLICY,
  evaluateErrorBudget,
  evaluateRestoreDrill,
  RELIABILITY_TARGETS,
} from "../packages/domain/dist/reliability.js";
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
 * STEP-032 reliability chaos scenarios (run after `pnpm build`).
 *
 * Scenarios:
 * - hub-restart (AT-CHAOS-02 / AT-SYNC-06/07): real hub process killed mid-outage,
 *   restarted on the same SQLite data dir, queue replayed once, and an invalid
 *   order proves all-or-nothing (no partial order/KDS ticket).
 * - printer-failure (AT-CHAOS-03): printer offline; KDS ticket still created,
 *   print job retries/alerts without duplicates, then prints exactly once.
 * - terminal-failure (AT-CHAOS-04 / AT-PAY-06/10/17): terminal timeout returns
 *   safe timeout status, replays idempotently, standalone manual-reference
 *   fallback records one payment with no double charge.
 * - duplicate-order (AT-CHAOS-05): five concurrent sends with one Idempotency-Key
 *   produce one order, one KDS ticket, one event, one audit.
 * - duplicate-payment (AT-CHAOS-06 / AT-PAY-05): five concurrent payment intents
 *   with one Idempotency-Key produce one intent, one charge, one payment.
 * - error-budget: evaluates SLO/error-budget policy + restore drill thresholds.
 */

const root = fileURLToPath(new URL("..", import.meta.url));
const scenario = process.argv[2] ?? "error-budget";
const supported = [
  "hub-restart",
  "printer-failure",
  "terminal-failure",
  "duplicate-order",
  "duplicate-payment",
  "error-budget",
];
if (!supported.includes(scenario)) {
  console.error(`Unknown reliability scenario "${scenario}". Supported: ${supported.join(", ")}`);
  process.exit(2);
}

const FLOOR = "flr_chaos_rel_salle";
const SECTION = "sec_chaos_rel_a";
const TABLE = "tbl_chaos_rel_d01";
const SESSION = "tses_chaos_rel_1";
const STATION = "stn_chaos_rel_chaud";
const MENU = "menu_chaos_rel_v1";
const CATEGORY = "cat_chaos_rel_plats";
const ITEM = "mit_chaos_rel_poulet";
const CHECK = "chk_chaos_rel_1";
const PAYMENT_CHECK_TOTAL = 9658;

let pool;
let app;
let apiUrl;
let tempDir;
let hub;
let hubProcess;

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function login(email, password) {
  const response = await fetch(`${apiUrl}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const raw = await response.text();
  assert(response.ok, `login failed for ${email}: ${response.status} ${raw}`);
  return JSON.parse(raw).token;
}

async function api(method, path, options = {}) {
  const headers = { accept: "application/json", ...(options.headers ?? {}) };
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  if (options.idempotencyKey) {
    headers["idempotency-key"] = options.idempotencyKey;
  }
  if (options.payload !== undefined) {
    headers["content-type"] = "application/json";
  }
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers,
    ...(options.payload !== undefined ? { body: JSON.stringify(options.payload) } : {}),
  });
  const raw = await response.text();
  let body = {};
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    body = { raw };
  }
  return { status: response.status, body, raw };
}

async function setupOrderingFixture() {
  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ($1, $2, $3, 'Salle', 1200, 800, 1, 'published', now())`,
    [FLOOR, TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ($1, $2, $3, $4, 'A', 'Fa\u00e7ade', 'amber', 1)`,
    [SECTION, TENANT_A, VENUE_A1, FLOOR],
  );
  await pool.query(
    `insert into "table"
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h, status)
     values ($1, $2, $3, $4, $5, 'D01', 4, 'square', 60, 60, 96, 72, 'seated')`,
    [TABLE, TENANT_A, VENUE_A1, FLOOR, SECTION],
  );
  await pool.query(
    `insert into station (id, tenant_id, venue_id, name, sort_order)
     values ($1, $2, $3, 'chaud', 1)`,
    [STATION, TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ($1, $2, $3, 'D\u00eener', 'fr-CA', 1, 'published', now())`,
    [MENU, TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
     values ($1, $2, $3, $4, 'Plats principaux', 'Mains', 1)`,
    [CATEGORY, TENANT_A, VENUE_A1, MENU],
  );
  await pool.query(
    `insert into menu_item
       (id, tenant_id, venue_id, category_id, name_fr, name_en, description_fr, description_en,
        price_cents, cost_cents, tax_class, allergens, dietary, available, station_id, metadata, sort_order)
     values ($1, $2, $3, $4, 'Poulet r\u00f4ti', 'Roast chicken', 'Poulet r\u00f4ti.', 'Roast chicken.',
             2800, 700, 'prepared_food', '[]'::jsonb, '[]'::jsonb, true, $5,
             '{"kind":"food","food":true}'::jsonb, 1)`,
    [ITEM, TENANT_A, VENUE_A1, CATEGORY, STATION],
  );
  await pool.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, covers, server_id, status, opened_at)
     values ($1, $2, $3, $4, 2, $5, 'open', now() - interval '5 minutes')`,
    [SESSION, TENANT_A, VENUE_A1, TABLE, USER_IDS.serverA],
  );
}

async function setupPaymentFixture() {
  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ($1, $2, $3, 'Salle', 1200, 800, 1, 'published', now())`,
    [FLOOR, TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ($1, $2, $3, $4, 'A', 'Fa\u00e7ade', 'amber', 1)`,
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
     values ('ord_chaos_rel_1', $1, $2, $3, $4, 'open', 'dine_in')`,
    [TENANT_A, VENUE_A1, SESSION, USER_IDS.serverA],
  );
  await pool.query(
    `insert into "check"
       (id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents, gst_cents,
        qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents)
     values ($1, $2, $3, 'ord_chaos_rel_1', 'open', 8400, 0, 420, 838, 1258, 0, 0, $4)`,
    [CHECK, TENANT_A, VENUE_A1, PAYMENT_CHECK_TOTAL],
  );
}

function orderItemLine(seat = 1) {
  return {
    menuItemId: ITEM,
    seat,
    course: "main",
    qty: 1,
    modifierOptionIds: [],
    allergenAcknowledged: false,
  };
}

async function count(sql, values = []) {
  const result = await pool.query(sql, values);
  return Number(result.rows[0]?.count ?? 0);
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function waitForHttp(url, timeoutMs, child, label) {
  const deadline = Date.now() + timeoutMs;
  let lastError = "no response";
  while (Date.now() < deadline) {
    if (child && child.exitCode !== null) {
      throw new Error(`${label} exited before becoming ready (code ${child.exitCode})`);
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1_500) });
      if (response.ok) {
        return;
      }
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${label}: ${lastError}`);
}

async function startHubProcess(dataDir, cloudApiUrl, token) {
  const port = await freePort();
  const child = spawn(process.execPath, [join(root, "apps", "hub", "dist", "main.js")], {
    cwd: root,
    env: {
      ...process.env,
      HUB_HOST: "127.0.0.1",
      HUB_PORT: String(port),
      HUB_DATA_DIR: dataDir,
      HUB_VENUE_ID: VENUE_A1,
      HUB_VENUE_NAME: "Chaos Venue",
      HUB_INSTANCE_NAME: "Chaos Hub",
      HUB_MDNS_ENABLED: "0",
      HUB_LOG_LEVEL: "silent",
      HUB_CLOUD_API_URL: cloudApiUrl,
      HUB_SYNC_TOKEN: token,
      HUB_SYNC_INTERVAL_MS: "600000",
      HUB_PRINT_INTERVAL_MS: "600000",
      HUB_SYNC_MAX_ATTEMPTS: "2",
      HUB_ENV_FILE: join(dataDir, "no.env"),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stdout.on("data", (chunk) => {
    logs += chunk.toString();
  });
  child.stderr.on("data", (chunk) => {
    logs += chunk.toString();
  });
  const url = `http://127.0.0.1:${port}`;
  try {
    await waitForHttp(`${url}/health`, 30_000, child, "hub process");
  } catch (error) {
    child.kill();
    throw new Error(
      `${error instanceof Error ? error.message : String(error)}: ${logs.slice(-1000)}`,
    );
  }
  return { child, url, port, logs: () => logs };
}

async function killHubProcess(handle) {
  const child = handle?.child;
  if (!child || child.exitCode !== null) {
    return;
  }
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    child.kill("SIGKILL");
  }
  await Promise.race([once(child, "exit").catch(() => undefined), sleep(5_000)]);
  if (child.exitCode === null) {
    child.kill();
    await sleep(200);
  }
}

async function hubRequest(handle, method, path, payload) {
  const response = await fetch(`${handle.url}${path}`, {
    method,
    headers:
      payload === undefined
        ? { accept: "application/json" }
        : { "content-type": "application/json", accept: "application/json" },
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  });
  const raw = await response.text();
  let body = {};
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    body = { raw };
  }
  return { status: response.status, body, raw };
}

async function runHubRestart() {
  await setupOrderingFixture();
  const ownerToken = await login(EMAILS.ownerA, PASSWORDS.ownerA);
  const dataDir = mkdtempSync(join(tmpdir(), "vif-chaos-hub-restart-"));
  tempDir = dataDir;
  const entries = [
    {
      idempotencyKey: "chaos_hub_restart_order_0001",
      aggregateType: "order",
      aggregateId: SESSION,
      eventType: "order.send",
      payload: { tableSessionId: SESSION, items: [orderItemLine(1)] },
      createdAt: new Date().toISOString(),
    },
    {
      idempotencyKey: "chaos_hub_restart_order_0002",
      aggregateType: "order",
      aggregateId: SESSION,
      eventType: "order.send",
      payload: { tableSessionId: SESSION, items: [orderItemLine(2)] },
      createdAt: new Date().toISOString(),
    },
  ];

  // Hub A runs while WAN is cut (cloud URL is a closed local port).
  const hubA = await startHubProcess(dataDir, "http://127.0.0.1:9", ownerToken);
  hubProcess = hubA;
  const pushed = await hubRequest(hubA, "POST", `/v1/venues/${VENUE_A1}/sync/push`, {
    deviceId: "chaos-hub-restart",
    entries,
  });
  assert(pushed.status === 200, `hub push failed: ${pushed.status} ${pushed.raw}`);
  assert(pushed.body.pendingCount === 2, `expected 2 pending, got ${pushed.body.pendingCount}`);
  assert(
    pushed.body.results.every((entry) => entry.status === "applied"),
    "entries must queue locally",
  );
  assert(
    (await count("select count(*)::int as count from order_send where venue_id = $1", [
      VENUE_A1,
    ])) === 0,
    "offline hub must not create cloud orders",
  );

  // Kill the real hub process mid-outage.
  await killHubProcess(hubA);
  hubProcess = null;

  // Hub B restarts on the same SQLite data dir while still offline and recovers all queued state.
  const hubB = await startHubProcess(dataDir, "http://127.0.0.1:9", ownerToken);
  hubProcess = hubB;
  const recovered = await hubRequest(hubB, "GET", `/v1/venues/${VENUE_A1}/sync/outbox`);
  assert(recovered.status === 200, `outbox read failed: ${recovered.status}`);
  assert(
    recovered.body.outbox.length === 2,
    `expected 2 recovered entries, got ${recovered.body.outbox.length}`,
  );
  assert(
    recovered.body.outbox.every((entry) => entry.status === "pending"),
    "recovered entries must be pending",
  );
  assert(
    recovered.body.outbox.every((entry) => entry.attempts === 0),
    "offline probes must not burn attempts",
  );
  const offlineHealth = await hubRequest(hubB, "GET", "/health");
  assert(offlineHealth.body.checks.sync.wanOnline === false, "hub should report offline WAN");
  await killHubProcess(hubB);
  hubProcess = null;

  // Hub C starts after WAN restoration and drains the durable queue through the real cloud API.
  const replayStarted = performance.now();
  const hubC = await startHubProcess(dataDir, apiUrl, ownerToken);
  hubProcess = hubC;
  // Wait for the startup tick or manual flush to drain the outbox.
  let flush;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    flush = await hubRequest(hubC, "POST", `/v1/venues/${VENUE_A1}/sync/flush`);
    const outbox = await hubRequest(hubC, "GET", `/v1/venues/${VENUE_A1}/sync/outbox`);
    if (flush.status === 200 && outbox.body.outbox.every((entry) => entry.status === "synced")) {
      break;
    }
    await sleep(100);
  }
  const replayMs = performance.now() - replayStarted;
  assert(flush?.status === 200, `flush failed: ${flush?.status} ${flush?.raw}`);
  const syncedOutbox = await hubRequest(hubC, "GET", `/v1/venues/${VENUE_A1}/sync/outbox`);
  assert(syncedOutbox.body.outbox.length === 2, "outbox entries must remain after sync");
  assert(
    syncedOutbox.body.outbox.every((entry) => entry.status === "synced"),
    "all entries must be synced",
  );
  assert(replayMs < 60_000, `sync replay exceeded 60s: ${Math.round(replayMs)}ms`);

  const sendCount = await count(
    "select count(*)::int as count from order_send where venue_id = $1",
    [VENUE_A1],
  );
  const itemCount = await count(
    "select count(*)::int as count from order_item where venue_id = $1",
    [VENUE_A1],
  );
  const ticketCount = await count(
    "select count(*)::int as count from kds_ticket where venue_id = $1",
    [VENUE_A1],
  );
  const ticketItemCount = await count(
    "select count(*)::int as count from kds_ticket_item where venue_id = $1",
    [VENUE_A1],
  );
  assert(sendCount === 2, `expected 2 order sends after replay, got ${sendCount}`);
  assert(itemCount === 2, `expected 2 order items after replay, got ${itemCount}`);
  assert(ticketCount >= 1, "expected at least one KDS ticket");
  assert(ticketItemCount === 2, `expected 2 KDS ticket items, got ${ticketItemCount}`);
  assert(
    (await count(
      `select count(*)::int as count from kds_ticket_item kti
       left join kds_ticket kt on kt.id = kti.ticket_id
       where kti.venue_id = $1 and kt.id is null`,
      [VENUE_A1],
    )) === 0,
    "no orphan KDS ticket items expected",
  );

  // Duplicate flush and duplicate hub push must not create extra sends or tickets.
  await hubRequest(hubC, "POST", `/v1/venues/${VENUE_A1}/sync/push`, {
    deviceId: "chaos-hub-restart",
    entries: [entries[0]],
  });
  await hubRequest(hubC, "POST", `/v1/venues/${VENUE_A1}/sync/flush`);
  assert(
    (await count("select count(*)::int as count from order_send where venue_id = $1", [
      VENUE_A1,
    ])) === 2,
    "duplicate replay created an order send",
  );
  assert(
    (await count("select count(*)::int as count from kds_ticket_item where venue_id = $1", [
      VENUE_A1,
    ])) === 2,
    "duplicate replay created a KDS item",
  );

  // Atomicity: one invalid line must roll back the whole order (no partial item/ticket).
  const intoKds = await count("select count(*)::int as count from kds_ticket where venue_id = $1", [
    VENUE_A1,
  ]);
  const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
  const bad = await api("POST", `/v1/venues/${VENUE_A1}/ordering/send`, {
    token: serverToken,
    idempotencyKey: "chaos_hub_restart_atomic_0001",
    payload: {
      tableSessionId: SESSION,
      items: [orderItemLine(3), { ...orderItemLine(4), menuItemId: "mit_does_not_exist" }],
    },
  });
  assert(bad.status >= 400 && bad.status < 500, `invalid order should fail 4xx, got ${bad.status}`);
  assert(
    (await count("select count(*)::int as count from order_send where venue_id = $1", [
      VENUE_A1,
    ])) === 2,
    "failed order left a send row",
  );
  assert(
    (await count("select count(*)::int as count from order_item where venue_id = $1", [
      VENUE_A1,
    ])) === 2,
    "failed order left an item row",
  );
  assert(
    (await count("select count(*)::int as count from kds_ticket where venue_id = $1", [
      VENUE_A1,
    ])) === intoKds,
    "failed order left a partial KDS ticket",
  );

  await killHubProcess(hubC);
  hubProcess = null;

  return {
    scenario: "hub-restart",
    result: "PASS",
    processKilled: true,
    queuedEntriesRecovered: recovered.body.outbox.length,
    syncedEntries: syncedOutbox.body.outbox.length,
    replayMs: Math.round(replayMs),
    orderSends: sendCount,
    orderItems: itemCount,
    kdsTickets: ticketCount,
    kdsTicketItems: ticketItemCount,
    partialOrderRolledBack: true,
  };
}

class ChaosPrinterTransport {
  id = "default";
  name = "Pass";
  mode = "sandbox";
  vendor = "epson";
  online = false;
  calls = [];

  isOnline() {
    return this.online;
  }

  async print(job) {
    this.calls.push({ id: job.id, at: new Date().toISOString() });
    if (!this.online) {
      throw new Error("printer_offline");
    }
    return {
      outputPath: null,
      response: { transport: "chaos", jobId: job.id, title: job.title },
    };
  }
}

async function runPrinterFailure() {
  await setupOrderingFixture();
  const transport = new ChaosPrinterTransport();
  hub = await createHub({
    env: {
      HUB_DATA_DIR: mkdtempSync(join(tmpdir(), "vif-chaos-printer-")),
      HUB_VENUE_ID: VENUE_A1,
      HUB_VENUE_NAME: "Chaos Venue",
      HUB_INSTANCE_NAME: "Chaos Hub",
      HUB_MDNS_ENABLED: "0",
      HUB_LOG_LEVEL: "silent",
      HUB_PRINT_INTERVAL_MS: "600000",
      HUB_SYNC_MAX_ATTEMPTS: "2",
    },
    cwd: tmpdir(),
    printerTransport: transport,
    now: () => new Date(),
    loggerDestination: { write: () => {} },
  });
  tempDir = hub.config.dataDir;

  const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
  const kdsToken = await login(EMAILS.kitchenManagerA, PASSWORDS.kitchenManagerA);
  const sent = await api("POST", `/v1/venues/${VENUE_A1}/ordering/send`, {
    token: serverToken,
    idempotencyKey: "chaos_printer_order_0001",
    payload: { tableSessionId: SESSION, items: [orderItemLine(1)] },
  });
  assert(sent.status === 200, `order send failed: ${sent.status} ${sent.raw}`);
  assert(sent.body.orderId, "order must be created");
  const kdsTicket = await api("GET", `/v1/venues/${VENUE_A1}/kds/tickets`, { token: kdsToken });
  assert(kdsTicket.status === 200, `KDS tickets failed: ${kdsTicket.status}`);
  assert(
    Array.isArray(kdsTicket.body.tickets) &&
      kdsTicket.body.tickets.some((ticket) => ticket.orderId === sent.body.orderId),
    "KDS must still receive the ticket while the printer is offline",
  );

  const enqueued = await hub.app.inject({
    method: "POST",
    url: `/v1/venues/${VENUE_A1}/print/jobs`,
    payload: {
      idempotencyKey: "chaos_printer_job_0001",
      station: "chaud",
      title: "Ticket cuisine",
      lines: ["Table D01", "1x Poulet r\u00f4ti"],
    },
  });
  assert(enqueued.statusCode === 202, `print enqueue failed: ${enqueued.body}`);
  const jobId = enqueued.json().job.id;

  const failedPass = await hub.spooler.processDue(new Date());
  assert(
    failedPass.failed === 1 && failedPass.printed === 0,
    "offline printer should fail the job without printing",
  );
  assert(transport.calls.length === 0, "transport must not be called while offline");
  const offlineJob = await hub.app.inject({
    method: "GET",
    url: `/v1/venues/${VENUE_A1}/print/jobs/${jobId}`,
  });
  assert(offlineJob.json().job.status === "failed", "job should be failed while printer offline");
  assert(
    offlineJob.json().job.lastError === "printer_offline",
    "job should record printer_offline",
  );
  const alerts = await hub.app.inject({
    method: "GET",
    url: `/v1/venues/${VENUE_A1}/print/alerts`,
  });
  assert(alerts.json().alerts.length > 0, "offline printer/job should raise an alert");
  const health = await hub.app.inject({ method: "GET", url: "/health" });
  assert(health.statusCode === 200, "hub health should remain reachable");
  assert(health.json().status === "degraded", "offline printer should degrade hub health");

  // Printer recovers: retry the failed job and print exactly once.
  transport.online = true;
  const retried = await hub.app.inject({
    method: "POST",
    url: `/v1/venues/${VENUE_A1}/print/jobs/${jobId}/retry`,
  });
  assert(retried.statusCode === 200, `retry failed: ${retried.status}`);
  const printedPass = await hub.spooler.processDue(new Date(Date.now() + 1_000));
  assert(
    printedPass.printed === 1 && printedPass.failed === 0,
    "recovered printer should print the job",
  );
  assert(transport.calls.length === 1, "job must print exactly once");
  const duplicate = await hub.app.inject({
    method: "POST",
    url: `/v1/venues/${VENUE_A1}/print/jobs`,
    payload: {
      idempotencyKey: "chaos_printer_job_0001",
      station: "chaud",
      title: "Ticket cuisine",
      lines: ["Table D01", "1x Poulet r\u00f4ti"],
    },
  });
  assert(
    duplicate.statusCode === 200 && duplicate.json().duplicate === true,
    "duplicate print job must dedupe",
  );
  const secondPass = await hub.spooler.processDue(new Date(Date.now() + 2_000));
  assert(secondPass.processed === 0, "duplicate job must not print again");
  assert(transport.calls.length === 1, "no duplicate print allowed");

  return {
    scenario: "printer-failure",
    result: "PASS",
    kdsTicketCreatedWhilePrinterOffline: true,
    failedJobStatus: offlineJob.json().job.status,
    alertsRaised: alerts.json().alerts.length,
    hubHealthDegraded: true,
    retriedPrints: transport.calls.length,
    duplicatePrintSuppressed: true,
  };
}

async function setupMoneris(managerToken, terminals) {
  const connected = await api("POST", `/v1/venues/${VENUE_A1}/integrations/moneris/connect`, {
    token: managerToken,
    payload: { authorizationCode: "sandbox-chaos-032" },
  });
  assert(connected.status === 200, `moneris connect failed: ${connected.status} ${connected.raw}`);
  for (const [terminalId, sandboxOutcome] of terminals) {
    const paired = await api("POST", `/v1/venues/${VENUE_A1}/integrations/moneris/terminals`, {
      token: managerToken,
      payload: { terminalId, label: terminalId, sandboxOutcome },
    });
    assert(paired.status === 200, `terminal pair failed: ${paired.status} ${paired.raw}`);
  }
}

async function paymentIntent(serverToken, payload, key) {
  return api("POST", `/v1/venues/${VENUE_A1}/payments/intent`, {
    token: serverToken,
    idempotencyKey: key,
    payload,
  });
}

async function runTerminalFailure() {
  await setupPaymentFixture();
  const managerToken = await login(EMAILS.managerA, PASSWORDS.managerA);
  const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
  await setupMoneris(managerToken, [["term-chaos-timeout", "timeout"]]);

  const payload = {
    checkId: CHECK,
    method: "terminal",
    amountCents: 5000,
    tipCents: 250,
    terminalId: "term-chaos-timeout",
  };
  const started = performance.now();
  const intent = await paymentIntent(serverToken, payload, "chaos_terminal_timeout_0001");
  const elapsedMs = performance.now() - started;
  assert(intent.status === 200, `timeout intent failed: ${intent.status} ${intent.raw}`);
  assert(intent.body.status === "timeout", `expected timeout status, got ${intent.body.status}`);
  assert(intent.body.paymentId === null, "timeout must not create a payment");
  assert(
    elapsedMs < 5_000,
    `timeout intent should resolve safely under 5s, got ${Math.round(elapsedMs)}ms`,
  );

  const replays = await Promise.all(
    Array.from({ length: 5 }, () =>
      paymentIntent(serverToken, payload, "chaos_terminal_timeout_0001"),
    ),
  );
  for (const replay of replays) {
    assert(replay.status === 200, `timeout replay failed: ${replay.status} ${replay.raw}`);
    assert(replay.body.id === intent.body.id, "timeout replays must return the same intent");
    assert(replay.body.status === "timeout", "timeout replay must keep timeout status");
    assert(replay.body.duplicate === true, "timeout replay must be marked duplicate");
  }
  assert(
    (await count("select count(*)::int as count from payment where check_id = $1", [CHECK])) === 0,
    "timed-out terminal must create no payment/charge",
  );

  // Fallback path: standalone manual reference creates one approved manual payment.
  const fallbackPayload = {
    checkId: CHECK,
    method: "standalone",
    amountCents: PAYMENT_CHECK_TOTAL,
    tipCents: 0,
    standaloneReference: "CHAOS-MAN-42",
  };
  const fallback = await paymentIntent(
    serverToken,
    fallbackPayload,
    "chaos_terminal_fallback_0001",
  );
  assert(fallback.status === 200, `standalone fallback failed: ${fallback.status} ${fallback.raw}`);
  assert(
    fallback.body.status === "approved",
    `fallback should be approved, got ${fallback.body.status}`,
  );
  assert(fallback.body.mode === "standalone", "fallback must use standalone mode");
  assert(fallback.body.providerRef === "manual:CHAOS-MAN-42", "fallback must use manual reference");
  const fallbackReplay = await paymentIntent(
    serverToken,
    fallbackPayload,
    "chaos_terminal_fallback_0001",
  );
  assert(
    fallbackReplay.status === 200 && fallbackReplay.body.duplicate === true,
    "fallback replay must duplicate",
  );
  assert(
    fallbackReplay.body.paymentId === fallback.body.paymentId,
    "fallback replay must return the same payment",
  );
  const paymentCount = await count(
    "select count(*)::int as count from payment where check_id = $1",
    [CHECK],
  );
  const paidCents = await count(
    "select coalesce(sum(amount_cents), 0)::int as count from payment where check_id = $1",
    [CHECK],
  );
  assert(paymentCount === 1, `expected one payment after fallback, got ${paymentCount}`);
  assert(
    paidCents === PAYMENT_CHECK_TOTAL,
    `expected paid amount ${PAYMENT_CHECK_TOTAL}, got ${paidCents}`,
  );

  return {
    scenario: "terminal-failure",
    result: "PASS",
    timeoutStatus: intent.body.status,
    timeoutElapsedMs: Math.round(elapsedMs),
    timeoutReplaysIdempotent: replays.length,
    paymentDuringTimeout: 0,
    fallbackMode: fallback.body.mode,
    fallbackProviderRef: fallback.body.providerRef,
    paymentsRecorded: paymentCount,
    paidCents,
    doubleCharge: false,
  };
}

async function runDuplicateOrder() {
  await setupOrderingFixture();
  const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
  const payload = { tableSessionId: SESSION, items: [orderItemLine(1)] };
  const key = "chaos_duplicate_order_0001";
  const responses = await Promise.all(
    Array.from({ length: 5 }, () =>
      api("POST", `/v1/venues/${VENUE_A1}/ordering/send`, {
        token: serverToken,
        idempotencyKey: key,
        payload,
      }),
    ),
  );
  for (const response of responses) {
    assert(response.status === 200, `order replay failed: ${response.status} ${response.raw}`);
  }
  const sendIds = new Set(responses.map((response) => response.body.sendId));
  const orderIds = new Set(responses.map((response) => response.body.orderId));
  assert(sendIds.size === 1, `expected one sendId, got ${sendIds.size}`);
  assert(orderIds.size === 1, `expected one orderId, got ${orderIds.size}`);
  assert(
    responses.filter((response) => response.body.duplicate === false).length === 1,
    "exactly one replay should be the original send",
  );
  assert(
    responses.filter((response) => response.body.duplicate === true).length === 4,
    "four replays should be duplicates",
  );

  const conflict = await api("POST", `/v1/venues/${VENUE_A1}/ordering/send`, {
    token: serverToken,
    idempotencyKey: key,
    payload: { tableSessionId: SESSION, items: [orderItemLine(2)] },
  });
  assert(conflict.status === 409, `different body must conflict 409, got ${conflict.status}`);

  const counts = {
    sends: await count("select count(*)::int as count from order_send where venue_id = $1", [
      VENUE_A1,
    ]),
    items: await count("select count(*)::int as count from order_item where venue_id = $1", [
      VENUE_A1,
    ]),
    tickets: await count("select count(*)::int as count from kds_ticket where venue_id = $1", [
      VENUE_A1,
    ]),
    ticketItems: await count(
      "select count(*)::int as count from kds_ticket_item where venue_id = $1",
      [VENUE_A1],
    ),
    events: await count(
      "select count(*)::int as count from realtime_event where venue_id = $1 and event_type = 'order.sent'",
      [VENUE_A1],
    ),
    audits: await count(
      "select count(*)::int as count from audit_event where venue_id = $1 and action = 'order.sent'",
      [VENUE_A1],
    ),
  };
  assert(counts.sends === 1, `expected 1 order_send, got ${counts.sends}`);
  assert(counts.items === 1, `expected 1 order_item, got ${counts.items}`);
  assert(counts.tickets === 1, `expected 1 kds_ticket, got ${counts.tickets}`);
  assert(counts.ticketItems === 1, `expected 1 kds_ticket_item, got ${counts.ticketItems}`);
  assert(counts.events === 1, `expected 1 order.sent event, got ${counts.events}`);
  assert(counts.audits === 1, `expected 1 order.sent audit, got ${counts.audits}`);

  return {
    scenario: "duplicate-order",
    result: "PASS",
    concurrentReplays: responses.length,
    duplicateResponses: 4,
    conflictStatus: conflict.status,
    ...counts,
  };
}

async function runDuplicatePayment() {
  await setupPaymentFixture();
  const managerToken = await login(EMAILS.managerA, PASSWORDS.managerA);
  const serverToken = await login(EMAILS.serverA, PASSWORDS.serverA);
  await setupMoneris(managerToken, [["term-chaos-approved", "approved"]]);

  const payload = {
    checkId: CHECK,
    method: "terminal",
    amountCents: 5000,
    tipCents: 250,
    terminalId: "term-chaos-approved",
  };
  const key = "chaos_duplicate_payment_0001";
  const responses = await Promise.all(
    Array.from({ length: 5 }, () => paymentIntent(serverToken, payload, key)),
  );
  for (const response of responses) {
    assert(response.status === 200, `payment replay failed: ${response.status} ${response.raw}`);
    assert(response.body.status === "approved", `expected approved, got ${response.body.status}`);
  }
  const intentIds = new Set(responses.map((response) => response.body.id));
  const paymentIds = new Set(responses.map((response) => response.body.paymentId));
  assert(intentIds.size === 1, `expected one intent id, got ${intentIds.size}`);
  assert(paymentIds.size === 1, `expected one payment id, got ${paymentIds.size}`);
  assert(
    responses.filter((response) => response.body.duplicate === false).length === 1,
    "exactly one replay should be the original payment",
  );
  assert(
    responses.filter((response) => response.body.duplicate === true).length === 4,
    "four replays should be duplicates",
  );
  const sequentialReplay = await paymentIntent(serverToken, payload, key);
  assert(
    sequentialReplay.status === 200 && sequentialReplay.body.duplicate === true,
    "sequential replay must duplicate",
  );

  const counts = {
    intents: await count("select count(*)::int as count from payment_intent where check_id = $1", [
      CHECK,
    ]),
    payments: await count("select count(*)::int as count from payment where check_id = $1", [
      CHECK,
    ]),
    paidCents: await count(
      "select coalesce(sum(amount_cents), 0)::int as count from payment where check_id = $1",
      [CHECK],
    ),
  };
  assert(counts.intents === 1, `expected 1 payment_intent, got ${counts.intents}`);
  assert(counts.payments === 1, `expected 1 payment, got ${counts.payments}`);
  assert(counts.paidCents === 5000, `expected 5000 cents charged, got ${counts.paidCents}`);

  return {
    scenario: "duplicate-payment",
    result: "PASS",
    concurrentReplays: responses.length,
    duplicateResponses: 4,
    ...counts,
  };
}

function runErrorBudget() {
  const api = evaluateErrorBudget({ totalEvents: 1_000_000, failedEvents: 400 });
  const sync = evaluateErrorBudget({
    totalEvents: 50_000,
    failedEvents: 20,
    target: RELIABILITY_TARGETS.syncSuccess,
  });
  const warn = evaluateErrorBudget({ totalEvents: 1_000_000, failedEvents: 800 });
  const exhausted = evaluateErrorBudget({ totalEvents: 1_000_000, failedEvents: 1_000 });
  const breached = evaluateErrorBudget({ totalEvents: 1_000_000, failedEvents: 1_001 });
  const restorePass = evaluateRestoreDrill({
    backupAt: "2027-01-01T10:00:00.000Z",
    incidentAt: "2027-01-01T10:04:00.000Z",
    restoreFinishedAt: "2027-01-01T10:30:00.000Z",
    verified: true,
  });
  const restoreSlow = evaluateRestoreDrill({
    backupAt: "2027-01-01T10:00:00.000Z",
    incidentAt: "2027-01-01T10:06:00.000Z",
    restoreFinishedAt: "2027-01-01T11:30:00.000Z",
    verified: true,
  });
  assert(api.status === "healthy" && api.meetsSlo, "API sample should be healthy");
  assert(
    api.allowedDowntimeMinutes === 43.2,
    `expected 43.2 min budget, got ${api.allowedDowntimeMinutes}`,
  );
  assert(sync.status === "healthy", "sync sample should be healthy");
  assert(warn.status === "warning" && warn.remainingFraction === 0.2, "800 failures should warn");
  assert(exhausted.status === "exhausted" && exhausted.meetsSlo, "1000 failures exhaust budget");
  assert(breached.status === "breached" && !breached.meetsSlo, "1001 failures breach SLO");
  assert(
    restorePass.passed && restorePass.rpoMinutes === 4 && restorePass.rtoMinutes === 26,
    "restore pass sample",
  );
  assert(
    !restoreSlow.passed && !restoreSlow.meetsRpo && !restoreSlow.meetsRto,
    "restore fail sample",
  );
  return {
    scenario: "error-budget",
    result: "PASS",
    windowMinutes: ERROR_BUDGET_POLICY.windowMinutes,
    allowedDowntimeMinutes: api.allowedDowntimeMinutes,
    targets: RELIABILITY_TARGETS,
    samples: { api, sync, warn, exhausted, breached, restorePass, restoreSlow },
  };
}

async function main() {
  if (scenario === "error-budget") {
    console.log(JSON.stringify(runErrorBudget(), null, 2));
    return;
  }
  loadRootEnv();
  pool = createPool(resolveDatabaseConfig());
  await runMigrations(createDb(pool));
  await installFixtures(pool);
  app = await createApp({ logDestination: { write: () => {} } });
  await app.init();
  await app.listen(0, "127.0.0.1");
  const address = app.getHttpServer().address();
  const port = typeof address === "object" && address ? address.port : 0;
  apiUrl = `http://127.0.0.1:${port}`;

  let result;
  if (scenario === "hub-restart") {
    result = await runHubRestart();
  } else if (scenario === "printer-failure") {
    result = await runPrinterFailure();
  } else if (scenario === "terminal-failure") {
    result = await runTerminalFailure();
  } else if (scenario === "duplicate-order") {
    result = await runDuplicateOrder();
  } else if (scenario === "duplicate-payment") {
    result = await runDuplicatePayment();
  }
  console.log(JSON.stringify(result, null, 2));
}

async function cleanup() {
  if (hubProcess) {
    await killHubProcess(hubProcess).catch(() => undefined);
    hubProcess = null;
  }
  if (hub) {
    await hub.close().catch(() => undefined);
    hub = null;
  }
  if (app) {
    await app.close().catch(() => undefined);
    app = null;
  }
  if (pool) {
    await cleanupFixtures(pool).catch(() => undefined);
    await pool.end().catch(() => undefined);
    pool = null;
  }
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
    tempDir = null;
  }
}

try {
  await main();
} catch (error) {
  console.error(
    `[chaos:${scenario}] FAIL ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
  );
  process.exitCode = 1;
} finally {
  await cleanup();
  process.exit(process.exitCode ?? 0);
}
