import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, loadRootEnv } from "../../apps/api/dist/index.js";
import { createHub } from "../../apps/hub/dist/index.js";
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
  VENUE_A1,
} from "./auth-fixtures.mjs";

/**
 * Venue Hub integration (STEP-020, requires `pnpm dev:infra`).
 *
 * Runs the real hub against the real cloud API: queues local writes while the
 * WAN is cut, keeps printing during the outage, survives a hub restart with
 * SQLite state intact, replays to the cloud without duplicates, logs the
 * contested seating conflict, and reports health/version/DB/disk/printer/sync.
 */

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
const FLOOR = "flr_hub_salle";
const SECTION = "sec_hub_a";
const STATION = "stn_hub_chaud";
const MENU = "menu_hub_diner";
const CATEGORY = "cat_hub_plats";
const ITEM = "mit_hub_poulet";
const TABLES = Array.from(
  { length: 6 },
  (_, index) => `tbl_hub_d${String(index + 1).padStart(2, "0")}`,
);
let app;
let apiBaseUrl;
let tempDir;
let hub;
let hubOffline = true;
let cloudCalls = 0;

async function rows(sql, values = []) {
  return (await pool.query(sql, values)).rows;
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

async function hubCall(method, url, options = {}) {
  return hub.app.inject({
    method,
    url,
    ...(options.payload !== undefined ? { payload: options.payload } : {}),
  });
}

async function login(email, password) {
  const response = await call("POST", "/v1/auth/login", { payload: { email, password } });
  expect(response.statusCode, response.body).toBe(200);
  return response.json().token;
}

async function setupHubFixture() {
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
        `H${String(index + 1).padStart(2, "0")}`,
        60 + index * 180,
        index < 2 ? "seated" : "available",
      ],
    );
  }
  for (let index = 0; index < 2; index += 1) {
    await pool.query(
      `insert into table_session
         (id, tenant_id, venue_id, table_id, covers, status, opened_at)
       values ($1, $2, $3, $4, 2, 'open', now() - interval '10 minutes')`,
      [`tses_hub_existing_${index + 1}`, TENANT_A, VENUE_A1, TABLES[index]],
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
}

async function createTestHub(options = {}) {
  const instance = await createHub({
    env: {
      HUB_DATA_DIR: tempDir,
      HUB_VENUE_ID: VENUE_A1,
      HUB_VENUE_NAME: "Maison Orme Test",
      HUB_MDNS_ENABLED: "0",
      HUB_LOG_LEVEL: "silent",
      HUB_CLOUD_API_URL: apiBaseUrl,
      HUB_SYNC_TOKEN: options.token,
      HUB_SYNC_MAX_ATTEMPTS: "2",
      HUB_PRINT_INTERVAL_MS: "60000",
      ...(options.env ?? {}),
    },
    cwd: tempDir,
    fetchImpl: async (input, init) => {
      cloudCalls += 1;
      if (hubOffline) {
        throw new TypeError("fetch failed: simulated WAN outage");
      }
      return fetch(input, init);
    },
  });
  await instance.app.listen({ port: 0, host: "127.0.0.1" });
  const address = instance.app.server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return { hub: instance, url: `http://127.0.0.1:${port}` };
}

function seatEntry(key, tableId, covers, createdAt) {
  return {
    idempotencyKey: key,
    aggregateType: "table",
    aggregateId: tableId,
    eventType: "table.seat",
    payload: { tableId, covers },
    createdAt,
  };
}

function orderEntry(key, sessionId, index) {
  return {
    idempotencyKey: key,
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
    createdAt: `2026-12-28T17:10:${String(index).padStart(2, "0")}.000Z`,
  };
}

beforeAll(async () => {
  await runMigrations(appDb);
  app = await createApp({ logDestination: { write: () => {} } });
  await app.init();
  await app.listen(0, "127.0.0.1");
  const address = app.getHttpServer().address();
  const port = typeof address === "object" && address ? address.port : 0;
  apiBaseUrl = `http://127.0.0.1:${port}`;
});

beforeEach(async () => {
  await installFixtures(pool);
  await setupHubFixture();
  tempDir = mkdtempSync(join(tmpdir(), "vif-hub-integration-"));
  hubOffline = true;
  cloudCalls = 0;
  hub = null;
});

afterAll(async () => {
  if (hub) {
    await hub.close();
  }
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("Venue Hub appliance (STEP-020, requires `pnpm dev:infra`)", () => {
  it("AT-SYNC-01/02/04/06/07/10: serves LAN during WAN outage, survives restart, replays without duplicates, and reports health", async () => {
    const ownerA = await login(EMAILS.ownerA, PASSWORDS.ownerA);
    const created = await createTestHub({ token: ownerA });
    hub = created.hub;

    // Health and discovery work immediately for LAN clients.
    const initialHealth = await hubCall("GET", "/health");
    expect(initialHealth.statusCode).toBe(200);
    expect(initialHealth.json()).toMatchObject({
      status: "ok",
      service: "vif-hub",
      venueId: VENUE_A1,
      checks: {
        database: { status: "up", engine: "sqlite", schemaVersion: 1 },
        disk: { status: "ok" },
        printer: { status: "ok", online: true },
        sync: { status: "starting", configured: true, pendingCount: 0 },
      },
    });
    const discovery = await hubCall("GET", "/.well-known/vif-hub");
    expect(discovery.statusCode).toBe(200);
    expect(discovery.json()).toMatchObject({
      service: "vif-hub",
      venueId: VENUE_A1,
      host: "hub.local",
      mDNS: { serviceType: "_vif-hub._tcp.local" },
    });

    // 3 offline seats (one contested later) + 10 offline orders.
    const entries = [
      seatEntry("hub_seat_offline_0001", TABLES[2], 2, "2026-12-28T17:00:01.000Z"),
      seatEntry("hub_seat_offline_0002", TABLES[3], 3, "2026-12-28T17:00:02.000Z"),
      seatEntry("hub_seat_offline_0003", TABLES[4], 4, "2026-12-28T17:00:03.000Z"),
      seatEntry("hub_seat_contest_0002", TABLES[2], 2, "2026-12-28T17:00:04.000Z"),
      ...Array.from({ length: 10 }, (_, index) =>
        orderEntry(
          `hub_order_offline_${String(index + 1).padStart(2, "0")}`,
          `tses_hub_existing_${(index % 2) + 1}`,
          index,
        ),
      ),
    ];
    const pushed = await hubCall("POST", `/v1/venues/${VENUE_A1}/sync/push`, {
      payload: { deviceId: "ipad-hub-integration", entries },
    });
    expect(pushed.statusCode, pushed.body).toBe(200);
    expect(pushed.json().results).toHaveLength(14);
    expect(pushed.json().results.every((result) => result.status === "applied")).toBe(true);
    expect(pushed.json().pendingCount).toBe(14);

    const duplicateOrder = await hubCall("POST", `/v1/venues/${VENUE_A1}/sync/push`, {
      payload: { entries: [entries[4]] },
    });
    expect(duplicateOrder.json().results[0]).toMatchObject({
      status: "duplicate",
      duplicate: true,
    });
    const blocked = await hubCall("POST", `/v1/venues/${VENUE_A1}/sync/push`, {
      payload: {
        entries: [
          {
            idempotencyKey: "hub_block_payment_0001",
            aggregateType: "payment",
            aggregateId: "chk_1",
            eventType: "payment.completed",
            payload: { amountCents: 4200 },
          },
          {
            idempotencyKey: "hub_block_fiscal_00001",
            aggregateType: "fiscal_document",
            aggregateId: "fis_1",
            eventType: "fiscal.document.created",
            payload: { amountCents: 4200 },
          },
          {
            idempotencyKey: "hub_block_reserve_0001",
            aggregateType: "reservation",
            aggregateId: "res_1",
            eventType: "reservation.created",
            payload: { partySize: 2 },
          },
        ],
      },
    });
    expect(blocked.json().results.map((result) => result.status)).toEqual([
      "blocked",
      "blocked",
      "blocked",
    ]);
    const localOutbox = await hubCall("GET", `/v1/venues/${VENUE_A1}/sync/outbox`);
    expect(localOutbox.json().outbox).toHaveLength(14);

    // WAN cut: flush retains entries with zero attempts; LAN print still works.
    const offlineFlush = await hubCall("POST", `/v1/venues/${VENUE_A1}/sync/flush`);
    expect(offlineFlush.statusCode, offlineFlush.body).toBe(200);
    expect(offlineFlush.json().flush).toMatchObject({
      attempted: 0,
      online: false,
      lastError: "wan_unreachable",
      pendingCount: 14,
    });
    expect(offlineFlush.json().status.state).toBe("offline");
    expect(cloudCalls).toBe(1);
    expect(
      (
        await rows("select count(*)::int as count from table_session where venue_id = $1", [
          VENUE_A1,
        ])
      )[0].count,
    ).toBe(2);

    const printJob = await hubCall("POST", `/v1/venues/${VENUE_A1}/print/jobs`, {
      payload: {
        idempotencyKey: "hub_print_outage_001",
        station: "chaud",
        title: "Ticket cuisine",
        lines: ["Table H03", "1x Poulet rôti"],
      },
    });
    expect(printJob.statusCode).toBe(202);
    const printed = await hub.spooler.processDue(new Date());
    expect(printed.printed).toBe(1);
    const jobAfterPrint = await hubCall(
      "GET",
      `/v1/venues/${VENUE_A1}/print/jobs/${printJob.json().job.id}`,
    );
    expect(jobAfterPrint.json().job.status).toBe("printed");
    expect(existsSync(jobAfterPrint.json().job.outputPath)).toBe(true);

    const outageHealth = await hubCall("GET", "/health");
    expect(outageHealth.statusCode).toBe(200);
    expect(outageHealth.json().checks.sync).toMatchObject({
      status: "offline",
      wanOnline: false,
      pendingCount: 14,
    });
    expect(outageHealth.json().checks.printer).toMatchObject({ status: "ok", printed: 1 });
    expect(outageHealth.json().syncLagMs).toBeGreaterThan(0);

    // AT-SYNC-06: hub process dies mid-outage; SQLite queue and print spool survive.
    await hub.close();
    const restarted = await createTestHub({ token: ownerA });
    hub = restarted.hub;
    const afterRestart = await hubCall("GET", `/v1/venues/${VENUE_A1}/sync/outbox`);
    expect(afterRestart.json().outbox).toHaveLength(14);
    expect(afterRestart.json().outbox.every((entry) => entry.status === "pending")).toBe(true);
    expect(afterRestart.json().outbox.every((entry) => entry.attempts === 0)).toBe(true);
    const printAfterRestart = await hubCall(
      "GET",
      `/v1/venues/${VENUE_A1}/print/jobs/${printJob.json().job.id}`,
    );
    expect(printAfterRestart.json().job.status).toBe("printed");

    // WAN restored: replay through the real cloud API, then replay again.
    hubOffline = false;
    const replayStart = Date.now();
    const restored = await hubCall("POST", `/v1/venues/${VENUE_A1}/sync/flush`);
    const replayMs = Date.now() - replayStart;
    expect(restored.statusCode, restored.body).toBe(200);
    expect(restored.json().flush).toMatchObject({
      attempted: 14,
      applied: 13,
      conflict: 1,
      pendingCount: 0,
      online: true,
      lastError: null,
    });
    expect(replayMs).toBeLessThan(60_000);
    expect(restored.json().status).toMatchObject({
      state: "conflict",
      pendingCount: 0,
      openConflicts: 1,
      wanOnline: true,
      lagMs: 0,
    });

    const sessions = await rows(
      "select id, table_id from table_session where venue_id = $1 order by id",
      [VENUE_A1],
    );
    expect(sessions).toHaveLength(5);
    const sends = await rows("select id, order_id from order_send where venue_id = $1", [VENUE_A1]);
    expect(sends).toHaveLength(10);
    expect(
      (
        await rows("select count(*)::int as count from order_item where venue_id = $1", [VENUE_A1])
      )[0].count,
    ).toBe(10);
    const cloudConflicts = await rows(
      "select id, entity, resolution from sync_conflict where venue_id = $1 and entity = 'table_seat'",
      [VENUE_A1],
    );
    expect(cloudConflicts).toHaveLength(1);
    expect(cloudConflicts[0].resolution).toBeNull();
    const hubOutbox = await hubCall("GET", `/v1/venues/${VENUE_A1}/sync/outbox`);
    expect(hubOutbox.json().outbox.filter((entry) => entry.status === "synced")).toHaveLength(13);
    expect(hubOutbox.json().outbox.filter((entry) => entry.status === "conflict")).toHaveLength(1);

    // Replaying already-pushed entries stays idempotent locally and in the cloud.
    const replayDuplicate = await hubCall("POST", `/v1/venues/${VENUE_A1}/sync/push`, {
      payload: { entries: [entries[4], entries[0]] },
    });
    expect(replayDuplicate.json().results.every((result) => result.status === "duplicate")).toBe(
      true,
    );
    const quietFlush = await hubCall("POST", `/v1/venues/${VENUE_A1}/sync/flush`);
    expect(quietFlush.json().flush.attempted).toBe(0);
    expect(
      (
        await rows("select count(*)::int as count from table_session where venue_id = $1", [
          VENUE_A1,
        ])
      )[0].count,
    ).toBe(5);
    expect(
      (
        await rows("select count(*)::int as count from order_send where venue_id = $1", [VENUE_A1])
      )[0].count,
    ).toBe(10);

    // Conflict is visible and resolvable on the hub; SyncPill state returns to online.
    const hubConflicts = await hubCall("GET", `/v1/venues/${VENUE_A1}/sync/conflicts?status=open`);
    expect(hubConflicts.json().openCount).toBe(1);
    expect(hubConflicts.json().conflicts[0]).toMatchObject({
      entity: "cloud_sync_conflict",
      entityId: cloudConflicts[0].id,
      open: true,
    });
    const resolved = await hubCall(
      "POST",
      `/v1/venues/${VENUE_A1}/sync/conflicts/${hubConflicts.json().conflicts[0].id}/resolve`,
      { payload: { resolution: "keep_remote", note: "Hub integration drill" } },
    );
    expect(resolved.statusCode, resolved.body).toBe(200);
    expect(resolved.json().openCount).toBe(0);
    const finalStatus = await hubCall("GET", `/v1/venues/${VENUE_A1}/sync/status`);
    expect(finalStatus.json()).toMatchObject({
      state: "online",
      pendingCount: 0,
      openConflicts: 0,
      wanOnline: true,
      lastError: null,
    });
    const finalHealth = await hubCall("GET", "/health");
    expect(finalHealth.statusCode).toBe(200);
    expect(finalHealth.json().checks).toMatchObject({
      database: { status: "up" },
      disk: { status: "ok" },
      printer: { status: "ok" },
      sync: {
        status: "ok",
        configured: true,
        wanOnline: true,
        pendingCount: 0,
        dlqCount: 0,
        lagMs: 0,
      },
    });
    expect(finalHealth.json().checks.sync).toHaveProperty("cloudApiUrl", apiBaseUrl);
    expect(finalHealth.json().version).toBeTruthy();
  });
});
