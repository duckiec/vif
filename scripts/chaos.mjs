import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { createApp } from "../apps/api/dist/index.js";
import {
  createDb,
  createPool,
  LocalSyncStore,
  loadRootEnv,
  resolveDatabaseConfig,
  runMigrations,
} from "../packages/db/dist/index.js";
import {
  cleanupFixtures,
  EMAILS,
  installFixtures,
  PASSWORDS,
  TENANT_A,
  VENUE_A1,
} from "../tests/integration/auth-fixtures.mjs";

/**
 * Chaos scenarios for STEP-019.
 *
 * `pnpm test:chaos -- wan-outage` simulates a 30-minute WAN outage on a Venue
 * Hub local SQLite store: 3 offline seatings (plus one contested seating), 10
 * offline orders with a duplicate retry, blocked payment/fiscal/reservation
 * writes, a hub process restart mid-outage, then WAN restoration with replay
 * and duplicate replay. Assertions cover AT-CHAOS-01/10, AT-SYNC-01/02/03/04/
 * 05/06/08.
 */

const scenario = process.argv[2] ?? "wan-outage";
if (scenario !== "wan-outage") {
  console.error(`Unknown chaos scenario "${scenario}". Supported: wan-outage`);
  process.exit(1);
}

const OUTAGE_MINUTES = 30;
const SYNC_BUDGET_MS = 60_000;
const FLOOR = "flr_chaos_salle";
const SECTION = "sec_chaos_a";
const STATION = "stn_chaos_chaud";
const MENU = "menu_chaos_diner";
const CATEGORY = "cat_chaos_plats";
const ITEM = "mit_chaos_poulet";
const TABLES = Array.from({ length: 12 }, (_, index) => `tbl_chaos_d${index + 1}`);

function check(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function entryFromLocal(record) {
  return {
    idempotencyKey: record.idempotencyKey,
    aggregateType: record.aggregateType,
    aggregateId: record.aggregateId,
    eventType: record.eventType,
    payload: record.payload,
    payloadHash: record.payloadHash,
    createdAt: record.createdAt,
  };
}

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const db = createDb(pool);
const tempDir = mkdtempSync(join(tmpdir(), "vif-chaos-wan-"));
const sqlitePath = join(tempDir, "hub-local.sqlite");
let app;
let store;

async function setupFixture() {
  await installFixtures(pool);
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
  for (const [index, tableId] of TABLES.entries()) {
    await pool.query(
      `insert into "table"
         (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h, status)
       values ($1, $2, $3, $4, $5, $6, 4, 'square', $7, 100, 112, 80, $8)`,
      [
        tableId,
        TENANT_A,
        VENUE_A1,
        FLOOR,
        SECTION,
        `C${String(index + 1).padStart(2, "0")}`,
        60 + (index % 4) * 240,
        index < 3 ? "seated" : "available",
      ],
    );
  }
  await pool.query(
    `insert into station (id, tenant_id, venue_id, name, sort_order)
     values ($1, $2, $3, 'chaud', 1)`,
    [STATION, TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ($1, $2, $3, 'Dîner', 'fr-CA', 1, 'published', now())`,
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
        price_cents, cost_cents, tax_class, allergens, dietary, available, station_id, metadata,
        sort_order)
     values ($1, $2, $3, $4, 'Poulet rôti', 'Roast chicken', 'Poulet.', 'Chicken.', 2800, 700,
             'prepared_food', '[]'::jsonb, '[]'::jsonb, true, $5, '{"kind":"food","food":true}'::jsonb, 1)`,
    [ITEM, TENANT_A, VENUE_A1, CATEGORY, STATION],
  );
  // Three tables were already seated before the outage started.
  for (let index = 0; index < 3; index += 1) {
    const id = `tses_chaos_${index + 1}`;
    await pool.query(
      `insert into table_session
         (id, tenant_id, venue_id, table_id, covers, status, opened_at)
       values ($1, $2, $3, $4, 2, 'open', now() - interval '20 minutes')`,
      [id, TENANT_A, VENUE_A1, TABLES[index]],
    );
  }
}

async function login(baseUrl, email, password) {
  const response = await fetch(`${baseUrl}/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  check(response.ok, `login failed for ${email}: ${response.status}`);
  return (await response.json()).token;
}

async function main() {
  await runMigrations(db);
  await setupFixture();

  app = await createApp({ logDestination: { write: () => {} } });
  await app.init();
  await app.listen(0, "127.0.0.1");
  const address = app.getHttpServer().address();
  const port = typeof address === "object" && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;
  const hostToken = await login(baseUrl, EMAILS.hostA, PASSWORDS.hostA);
  const serverToken = await login(baseUrl, EMAILS.serverA, PASSWORDS.serverA);
  const ownerToken = await login(baseUrl, EMAILS.ownerA, PASSWORDS.ownerA);

  const asyncPush = async (token, entries, deviceId) => {
    const response = await fetch(`${baseUrl}/v1/venues/${VENUE_A1}/sync/push`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ deviceId, entries }),
    });
    const text = await response.text();
    check(response.ok, `sync push failed: ${response.status} ${text}`);
    return JSON.parse(text);
  };

  // -----------------------------------------------------------------------
  // WAN is cut at the hub: only local SQLite writes are allowed.
  // -----------------------------------------------------------------------
  store = new LocalSyncStore(sqlitePath);
  const outageStartMs = Date.parse("2026-12-28T17:00:00.000Z");
  const outageEndMs = outageStartMs + OUTAGE_MINUTES * 60_000;
  const duringOutage = (minute) => new Date(outageStartMs + minute * 60_000);

  const blocked = [
    store.enqueue(
      {
        idempotencyKey: "chaos_block_payment_0001",
        aggregateType: "payment",
        aggregateId: "chk_1",
        eventType: "payment.completed",
        payload: { amountCents: 4200 },
      },
      duringOutage(1),
    ),
    store.enqueue(
      {
        idempotencyKey: "chaos_block_fiscal_0001",
        aggregateType: "fiscal_document",
        aggregateId: "fis_1",
        eventType: "fiscal.document.created",
        payload: { amountCents: 4200 },
      },
      duringOutage(1),
    ),
    store.enqueue(
      {
        idempotencyKey: "chaos_block_reservation_0001",
        aggregateType: "reservation",
        aggregateId: "res_1",
        eventType: "reservation.created",
        payload: { partySize: 2 },
      },
      duringOutage(1),
    ),
  ];
  check(
    blocked.every((outcome) => outcome.queued === false && outcome.blocked === true),
    "server-authoritative domains must be blocked while offline",
  );

  // 3 seats on free tables + one contested second device seat on C04.
  const seatEntries = [
    {
      idempotencyKey: "chaos_seat_offline_0001",
      aggregateType: "table",
      aggregateId: TABLES[3],
      eventType: "table.seat",
      payload: { tableId: TABLES[3], covers: 2 },
    },
    {
      idempotencyKey: "chaos_seat_offline_0002",
      aggregateType: "table",
      aggregateId: TABLES[4],
      eventType: "table.seat",
      payload: { tableId: TABLES[4], covers: 3 },
    },
    {
      idempotencyKey: "chaos_seat_offline_0003",
      aggregateType: "table",
      aggregateId: TABLES[5],
      eventType: "table.seat",
      payload: { tableId: TABLES[5], covers: 4 },
    },
    {
      idempotencyKey: "chaos_seat_contest_0002",
      aggregateType: "table",
      aggregateId: TABLES[3],
      eventType: "table.seat",
      payload: { tableId: TABLES[3], covers: 2 },
    },
  ];
  for (const [index, entry] of seatEntries.entries()) {
    const outcome = store.enqueue(entry, duringOutage(3 + index));
    check(outcome.queued, `seat ${entry.idempotencyKey} should queue`);
  }

  // 10 orders spread over the outage plus a duplicate retry of the first order.
  const orderEntries = [];
  for (let index = 0; index < 10; index += 1) {
    const sessionId = `tses_chaos_${(index % 3) + 1}`;
    const entry = {
      idempotencyKey: `chaos_order_offline_${String(index + 1).padStart(2, "0")}`,
      aggregateType: "order",
      aggregateId: sessionId,
      eventType: "order.send",
      payload: {
        tableSessionId: sessionId,
        items: [
          {
            menuItemId: ITEM,
            seat: (index % 4) + 1,
            course: "main",
            qty: 1,
            modifierOptionIds: [],
            allergenAcknowledged: false,
          },
        ],
      },
    };
    orderEntries.push(entry);
    const outcome = store.enqueue(entry, duringOutage(6 + Math.floor(index * 2)));
    check(outcome.queued, `order ${entry.idempotencyKey} should queue`);
  }
  const duplicateRetry = store.enqueue(orderEntries[0], duringOutage(27));
  check(
    duplicateRetry.queued && duplicateRetry.duplicate,
    "duplicate offline order dedupes locally",
  );

  const beforeRestart = store.counts();
  check(beforeRestart.total === 14, `expected 14 queued writes, got ${beforeRestart.total}`);

  // AT-SYNC-06: hub process killed mid-service, local SQLite queue survives.
  store.close();
  store = new LocalSyncStore(sqlitePath);
  check(store.counts().total === 14, "SQLite outbox must survive a hub restart");
  const due = store.listDue(new Date(outageEndMs));
  check(due.length === 14, "all queued offline writes should be due at WAN restore");

  // -----------------------------------------------------------------------
  // WAN restored: replay over the cloud API and verify duplicates/conflicts.
  // -----------------------------------------------------------------------
  const replayStarted = performance.now();
  const seatPush = await asyncPush(
    hostToken,
    due.filter((entry) => entry.eventType === "table.seat").map(entryFromLocal),
    "hub-chaos",
  );
  const orderPush = await asyncPush(
    serverToken,
    due.filter((entry) => entry.eventType === "order.send").map(entryFromLocal),
    "hub-chaos",
  );
  const replayMs = performance.now() - replayStarted;
  check(replayMs < SYNC_BUDGET_MS, `sync replay exceeded 60s budget: ${Math.round(replayMs)} ms`);

  for (const result of [...seatPush.results, ...orderPush.results]) {
    check(
      ["applied", "duplicate", "conflict"].includes(result.status),
      `unexpected WAN replay result: ${JSON.stringify(result)}`,
    );
  }
  const conflict = seatPush.results.find(
    (result) => result.idempotencyKey === "chaos_seat_contest_0002",
  );
  check(conflict && conflict.status === "conflict", "contested seat must log a sync conflict");

  for (const result of [...seatPush.results, ...orderPush.results]) {
    if (result.status === "conflict") {
      store.markConflict(result.idempotencyKey, "sync_conflict", result);
    } else {
      store.markSynced(result.idempotencyKey, result.result ?? {});
    }
  }

  // Replay the exact same batches a second time; nothing may duplicate.
  const duplicateSeatPush = await asyncPush(
    hostToken,
    due.filter((entry) => entry.eventType === "table.seat").map(entryFromLocal),
    "hub-chaos",
  );
  const duplicateOrderPush = await asyncPush(
    serverToken,
    due.filter((entry) => entry.eventType === "order.send").map(entryFromLocal),
    "hub-chaos",
  );
  check(
    duplicateSeatPush.results
      .filter((result) => result.idempotencyKey !== "chaos_seat_contest_0002")
      .every((result) => result.status === "duplicate"),
    "seat replay must be idempotent",
  );
  check(
    duplicateOrderPush.results.every((result) => result.status === "duplicate"),
    "order replay must be idempotent",
  );

  const sessionCount = Number(
    (
      await pool.query("select count(*)::int as count from table_session where venue_id = $1", [
        VENUE_A1,
      ])
    ).rows[0].count,
  );
  check(sessionCount === 6, `expected 3 existing + 3 new sessions, got ${sessionCount}`);
  const sendCount = Number(
    (
      await pool.query("select count(*)::int as count from order_send where venue_id = $1", [
        VENUE_A1,
      ])
    ).rows[0].count,
  );
  check(sendCount === 10, `expected 10 order sends, got ${sendCount}`);
  const itemCount = Number(
    (
      await pool.query("select count(*)::int as count from order_item where venue_id = $1", [
        VENUE_A1,
      ])
    ).rows[0].count,
  );
  check(itemCount === 10, `expected 10 order items, got ${itemCount}`);
  const conflicts = (
    await pool.query(
      "select id, entity, resolution from sync_conflict where venue_id = $1 and entity = 'table_seat'",
      [VENUE_A1],
    )
  ).rows;
  check(
    conflicts.length === 1 && conflicts[0].resolution === null,
    "one open table conflict expected",
  );

  const conflictList = await fetch(`${baseUrl}/v1/venues/${VENUE_A1}/sync/conflicts?status=open`, {
    headers: { authorization: `Bearer ${ownerToken}` },
  });
  check(conflictList.ok, "conflict list should be readable by manager/owner");
  const conflictListBody = await conflictList.json();
  check(conflictListBody.openCount === 1, "open conflict should be visible");
  const resolveResponse = await fetch(
    `${baseUrl}/v1/venues/${VENUE_A1}/sync/conflicts/${conflicts[0].id}/resolve`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${ownerToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ resolution: "keep_remote", note: "Chaos drill" }),
    },
  );
  check(resolveResponse.ok, "conflict resolver should succeed");

  const statusResponse = await fetch(`${baseUrl}/v1/venues/${VENUE_A1}/sync/status`, {
    headers: { authorization: `Bearer ${ownerToken}` },
  });
  check(statusResponse.ok, "status endpoint should be healthy");
  const status = await statusResponse.json();
  check(status.state === "online", `expected online status after replay, got ${status.state}`);
  check(status.openConflicts === 0, "conflict should be resolved");
  check(status.pendingCount === 0, "no pending outbox rows after replay");
  check(store.counts().synced === 13, "local SQLite outbox should show 13 synced entries");

  console.log(
    JSON.stringify(
      {
        scenario: "wan-outage",
        result: "PASS",
        outageMinutes: OUTAGE_MINUTES,
        blockedDuringOutage: 3,
        queuedWrites: beforeRestart.total,
        replayedOrders: 10,
        replayedSeats: 3,
        conflictsResolved: 1,
        replayMs: Math.round(replayMs),
        budgetMs: SYNC_BUDGET_MS,
        sessions: sessionCount,
        orderSends: sendCount,
        orderItems: itemCount,
        localOutbox: store.counts(),
        status: status.state,
      },
      null,
      2,
    ),
  );
}

try {
  await main();
} catch (error) {
  console.error(
    `[chaos:wan-outage] FAIL ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
} finally {
  try {
    store?.close();
  } catch {
    // ignore close failures during cleanup
  }
  if (app) {
    await app.close();
  }
  try {
    await cleanupFixtures(pool);
  } catch {
    // ignore cleanup failures
  }
  await pool.end();
  rmSync(tempDir, { recursive: true, force: true });
}
