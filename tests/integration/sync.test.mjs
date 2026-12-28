import { performance } from "node:perf_hooks";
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
const appDb = createDb(pool);
let app;

const FLOOR = "flr_sync_salle";
const SECTION = "sec_sync_a";
const STATION = "stn_sync_chaud";
const MENU = "menu_sync_diner";
const CATEGORY = "cat_sync_plats";
const ITEM = "mit_sync_poulet";
const TABLES = Array.from(
  { length: 13 },
  (_, index) => `tbl_sync_d${String(index + 1).padStart(2, "0")}`,
);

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

async function login(email, password) {
  const response = await call("POST", "/v1/auth/login", { payload: { email, password } });
  expect(response.statusCode, response.body).toBe(200);
  return response.json().token;
}

function syncUrl(suffix) {
  return `/v1/venues/${VENUE_A1}/sync/${suffix}`;
}

async function setupSyncFixture() {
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
       values ($1, $2, $3, $4, $5, $6, 4, 'square', $7, 100, 112, 80, 'available')`,
      [
        tableId,
        TENANT_A,
        VENUE_A1,
        FLOOR,
        SECTION,
        `S${String(index + 1).padStart(2, "0")}`,
        60 + (index % 5) * 200,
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
}

function tableSeatEntry(key, tableId, covers = 2) {
  return {
    idempotencyKey: key,
    aggregateType: "table",
    aggregateId: tableId,
    eventType: "table.seat",
    payload: { tableId, covers },
    createdAt: new Date().toISOString(),
  };
}

function orderSendEntry(key, sessionId, seat = 1) {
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
          seat,
          course: "main",
          qty: 1,
          modifierOptionIds: [],
          allergenAcknowledged: false,
        },
      ],
    },
  };
}

beforeAll(async () => {
  await runMigrations(appDb);
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

beforeEach(async () => {
  await installFixtures(pool);
  await setupSyncFixture();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("offline-first sync API (STEP-019, requires `pnpm dev:infra`)", () => {
  it("exposes sync status, enforces auth/venue access, and reports authoritative domains", async () => {
    const anonymous = await call("GET", syncUrl("status"));
    expect(anonymous.statusCode).toBe(401);

    const ownerA = await login(EMAILS.ownerA, PASSWORDS.ownerA);
    const response = await call("GET", syncUrl("status"), { token: ownerA });
    expect(response.statusCode, response.body).toBe(200);
    const status = response.json();
    expect(status).toMatchObject({
      venueId: VENUE_A1,
      state: "online",
      pendingCount: 0,
      failedCount: 0,
      dlqCount: 0,
      openConflicts: 0,
    });
    expect(status.capabilities.serverAuthoritative).toEqual(
      expect.arrayContaining(["reservation", "payment", "fiscal"]),
    );
    expect(status.retryPolicy).toMatchObject({ maxAttempts: 6, baseMs: 1000 });
    expect(Date.parse(status.serverTime)).not.toBeNaN();

    // A venue outside the actor's memberships is forbidden.
    const forbidden = await call("GET", `/v1/venues/${VENUE_B1}/sync/status`, { token: ownerA });
    expect(forbidden.statusCode).toBe(403);
  });

  it("AT-SYNC-02/03/08 replays 10 orders + 3 seats offline without duplicates under 60s", async () => {
    const hostA = await login(EMAILS.hostA, PASSWORDS.hostA);
    const seatEntries = TABLES.slice(0, 3).map((tableId, index) =>
      tableSeatEntry(`sync_seat_offline_${index + 1}`, tableId, index + 1),
    );
    const seatStart = performance.now();
    const seatResponse = await call("POST", syncUrl("push"), {
      token: hostA,
      payload: { deviceId: "ipad-host-a", entries: seatEntries },
    });
    expect(seatResponse.statusCode, seatResponse.body).toBe(200);
    const seatResults = seatResponse.json().results;
    expect(seatResults.map((result) => result.status)).toEqual(["applied", "applied", "applied"]);
    const sessionIds = seatResults.map((result) => result.result.sessionId);
    expect(new Set(sessionIds).size).toBe(3);

    // Replaying the exact seat entries is idempotent and creates no sessions.
    const seatReplay = await call("POST", syncUrl("push"), {
      token: hostA,
      payload: { deviceId: "ipad-host-a", entries: seatEntries },
    });
    expect(seatReplay.statusCode, seatReplay.body).toBe(200);
    expect(seatReplay.json().results.map((result) => result.status)).toEqual([
      "duplicate",
      "duplicate",
      "duplicate",
    ]);
    expect(
      (await rows("select id from table_session where venue_id = $1", [VENUE_A1])).length,
    ).toBe(3);

    const serverA = await login(EMAILS.serverA, PASSWORDS.serverA);
    const orderEntries = Array.from({ length: 10 }, (_, index) =>
      orderSendEntry(
        `sync_order_offline_${String(index + 1).padStart(2, "0")}`,
        sessionIds[index % sessionIds.length],
        (index % 4) + 1,
      ),
    );
    // The same offline order is submitted twice with the same idempotency key.
    const duplicated = [...orderEntries, { ...orderEntries[0] }];
    const replayStart = performance.now();
    const ordersResponse = await call("POST", syncUrl("push"), {
      token: serverA,
      payload: { deviceId: "iphone-server-a", entries: duplicated },
    });
    const elapsedMs = performance.now() - replayStart;
    expect(ordersResponse.statusCode, ordersResponse.body).toBe(200);
    const orderResults = ordersResponse.json().results;
    expect(orderResults).toHaveLength(11);
    expect(orderResults.slice(0, 10).every((result) => result.status === "applied")).toBe(true);
    expect(orderResults[10]).toMatchObject({ status: "duplicate", duplicate: true });
    expect(elapsedMs).toBeLessThan(60_000);
    expect(ordersResponse.json().pendingCount).toBe(0);

    const sends = await rows(
      "select id, order_id, idempotency_key from order_send where venue_id = $1 order by id",
      [VENUE_A1],
    );
    expect(sends).toHaveLength(10);
    const items = await rows("select count(*)::int as count from order_item where venue_id = $1", [
      VENUE_A1,
    ]);
    expect(items[0].count).toBe(10);
    const tickets = await rows(
      "select count(*)::int as count from kds_ticket where venue_id = $1",
      [VENUE_A1],
    );
    expect(tickets[0].count).toBeGreaterThan(0);

    // AT-SYNC-08: outbox rows carry key, aggregate, payload hash, status, attempts.
    const outboxRows = await rows(
      `select aggregate_type, aggregate_id, event_type, payload_hash, idempotency_key,
              status, attempts, synced_at
       from sync_outbox
       where venue_id = $1 and origin = 'client'`,
      [VENUE_A1],
    );
    expect(outboxRows).toHaveLength(13);
    for (const row of outboxRows) {
      expect(row.payload_hash).toMatch(/^[a-f0-9]{64}$/);
      expect(row.idempotency_key.length).toBeGreaterThanOrEqual(8);
      expect(row.aggregate_type).toBeTruthy();
      expect(row.aggregate_id).toBeTruthy();
      expect(row.status).toBe("synced");
      expect(row.attempts).toBe(1);
      expect(row.synced_at).not.toBeNull();
    }
    expect(Date.now() - seatStart).toBeGreaterThanOrEqual(0);
  });

  it("AT-SYNC-04/AT-FLOOR-16/AT-CHAOS-10 logs and resolves a contested offline seating (first write wins)", async () => {
    const hostA = await login(EMAILS.hostA, PASSWORDS.hostA);
    const managerA = await login(EMAILS.managerA, PASSWORDS.managerA);
    const tableId = TABLES[0];
    const first = tableSeatEntry("sync_seat_contest_device_a", tableId, 4);
    const second = tableSeatEntry("sync_seat_contest_device_b", tableId, 2);

    const pushed = await call("POST", syncUrl("push"), {
      token: hostA,
      payload: { deviceId: "ipad-host-a", entries: [first, second] },
    });
    expect(pushed.statusCode, pushed.body).toBe(200);
    const [firstResult, secondResult] = pushed.json().results;
    expect(firstResult.status).toBe("applied");
    expect(secondResult).toMatchObject({
      status: "conflict",
      code: "sync_conflict",
      conflictId: expect.any(String),
    });
    expect(secondResult.result.localValue).toMatchObject({ covers: 2, tableId });
    expect(secondResult.result.remoteValue).toMatchObject({
      tableId,
      covers: 4,
      sessionId: firstResult.result.sessionId,
      winner: "first_write",
    });
    expect(pushed.json().openConflicts).toBe(1);

    const sessions = await rows(
      "select id from table_session where table_id = $1 and status = 'open'",
      [tableId],
    );
    expect(sessions).toHaveLength(1);
    expect(sessions[0].id).toBe(firstResult.result.sessionId);

    const conflicts = await rows(
      "select * from sync_conflict where venue_id = $1 and entity = 'table_seat'",
      [VENUE_A1],
    );
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].resolution).toBeNull();
    expect(conflicts[0].id).toBe(secondResult.conflictId);
    expect(conflicts[0].local_value).toMatchObject({ covers: 2 });
    expect(conflicts[0].remote_value).toMatchObject({
      covers: 4,
      sessionId: firstResult.result.sessionId,
    });

    const listed = await call("GET", syncUrl("conflicts?status=open"), { token: managerA });
    expect(listed.statusCode, listed.body).toBe(200);
    expect(listed.json().openCount).toBe(1);
    expect(listed.json().conflicts[0]).toMatchObject({
      id: secondResult.conflictId,
      entity: "table_seat",
      entityId: tableId,
      open: true,
    });

    const statusConflict = await call("GET", syncUrl("status"), { token: managerA });
    expect(statusConflict.json()).toMatchObject({ state: "conflict", openConflicts: 1 });

    // Hosts cannot resolve manager conflicts.
    const hostDenied = await call("POST", syncUrl(`conflicts/${secondResult.conflictId}/resolve`), {
      token: hostA,
      payload: { resolution: "keep_remote" },
    });
    expect(hostDenied.statusCode).toBe(403);

    // First write wins: trying to replace the server seating is rejected.
    const keepLocal = await call("POST", syncUrl(`conflicts/${secondResult.conflictId}/resolve`), {
      token: managerA,
      payload: { resolution: "keep_local" },
    });
    expect(keepLocal.statusCode).toBe(409);
    expect(keepLocal.json().code).toBe("sync_conflict");

    const resolved = await call("POST", syncUrl(`conflicts/${secondResult.conflictId}/resolve`), {
      token: managerA,
      payload: { resolution: "keep_remote", note: "Premier arrivé conservé" },
    });
    expect(resolved.statusCode, resolved.body).toBe(200);
    expect(resolved.json()).toMatchObject({
      id: secondResult.conflictId,
      resolution: "keep_remote",
      resolutionNote: "Premier arrivé conservé",
      resolvedBy: USER_IDS.managerA,
      open: false,
    });

    const statusResolved = await call("GET", syncUrl("status"), { token: managerA });
    expect(statusResolved.json()).toMatchObject({ state: "online", openConflicts: 0 });

    const auditActions = (
      await rows(
        `select action from audit_event
         where venue_id = $1 and action in ('sync.conflict.created', 'sync.conflict.resolved')`,
        [VENUE_A1],
      )
    ).map((row) => row.action);
    expect(auditActions).toEqual(
      expect.arrayContaining(["sync.conflict.created", "sync.conflict.resolved"]),
    );

    // Replaying the losing seat returns the stored conflict rather than creating another.
    const replay = await call("POST", syncUrl("push"), {
      token: hostA,
      payload: { deviceId: "ipad-host-b", entries: [second] },
    });
    expect(replay.json().results[0]).toMatchObject({
      status: "conflict",
      conflictId: secondResult.conflictId,
    });
    expect(
      (await rows("select id from sync_conflict where entity = 'table_seat'", [])).length,
    ).toBe(1);
  });

  it("AT-SYNC-05 protects server-authoritative domains, payload hashes, idempotency, and per-field LWW", async () => {
    const hostA = await login(EMAILS.hostA, PASSWORDS.hostA);
    const blockedResponse = await call("POST", syncUrl("push"), {
      token: hostA,
      payload: {
        deviceId: "ipad-host-a",
        entries: [
          {
            idempotencyKey: "sync_block_payment_0001",
            aggregateType: "payment",
            aggregateId: "chk_any",
            eventType: "payment.completed",
            payload: { amountCents: 2500 },
          },
          {
            idempotencyKey: "sync_block_fiscal_0001",
            aggregateType: "fiscal_document",
            aggregateId: "fis_any",
            eventType: "fiscal.document.created",
            payload: { amountCents: 2500 },
          },
          {
            idempotencyKey: "sync_block_reservation_0001",
            aggregateType: "reservation",
            aggregateId: "res_any",
            eventType: "reservation.created",
            payload: { partySize: 2 },
          },
        ],
      },
    });
    expect(blockedResponse.statusCode, blockedResponse.body).toBe(200);
    expect(blockedResponse.json().results).toEqual([
      expect.objectContaining({
        status: "blocked",
        code: "server_authoritative",
        domain: "payment",
      }),
      expect.objectContaining({
        status: "blocked",
        code: "server_authoritative",
        domain: "fiscal",
      }),
      expect.objectContaining({
        status: "blocked",
        code: "server_authoritative",
        domain: "reservation",
      }),
    ]);
    expect((await rows("select id from payment where venue_id = $1", [VENUE_A1])).length).toBe(0);
    expect(
      (await rows("select id from fiscal_document where venue_id = $1", [VENUE_A1])).length,
    ).toBe(0);
    expect((await rows("select id from reservation where venue_id = $1", [VENUE_A1])).length).toBe(
      0,
    );
    const blockedOutbox = await rows(
      "select idempotency_key, status, last_error from sync_outbox where venue_id = $1 and status = 'blocked'",
      [VENUE_A1],
    );
    expect(blockedOutbox).toHaveLength(3);
    expect(
      (
        await rows("select id from audit_event where venue_id = $1 and action = 'sync.blocked'", [
          VENUE_A1,
        ])
      ).length,
    ).toBe(3);

    // Tampered payload hash is rejected before touching the outbox.
    const payload = tableSeatEntry("sync_bad_hash_0001", TABLES[0]).payload;
    const tampered = await call("POST", syncUrl("push"), {
      token: hostA,
      payload: {
        entries: [
          {
            idempotencyKey: "sync_bad_hash_0001",
            aggregateType: "table",
            aggregateId: TABLES[0],
            eventType: "table.seat",
            payload,
            payloadHash: "0".repeat(64),
          },
        ],
      },
    });
    expect(tampered.json().results[0]).toMatchObject({
      status: "rejected",
      code: "payload_hash_mismatch",
    });
    expect(
      (
        await rows("select id from sync_outbox where venue_id = $1 and idempotency_key = $2", [
          VENUE_A1,
          "sync_bad_hash_0001",
        ])
      ).length,
    ).toBe(0);

    // Same idempotency key with a different body conflicts.
    const original = tableSeatEntry("sync_same_key_0001", TABLES[1], 2);
    const first = await call("POST", syncUrl("push"), {
      token: hostA,
      payload: { entries: [original] },
    });
    expect(first.json().results[0].status).toBe("applied");
    const different = tableSeatEntry("sync_same_key_0001", TABLES[1], 3);
    const second = await call("POST", syncUrl("push"), {
      token: hostA,
      payload: { entries: [different] },
    });
    expect(second.json().results[0]).toMatchObject({
      status: "conflict",
      code: "idempotency_conflict",
      conflictId: expect.any(String),
    });
    expect(
      (await rows("select id from table_session where table_id = $1", [TABLES[1]])).length,
    ).toBe(1);
    expect(
      (
        await rows("select id from sync_conflict where venue_id = $1 and entity = 'idempotency'", [
          VENUE_A1,
        ])
      ).length,
    ).toBe(1);

    // Per-field last-write-wins: newer notes win, older updates are logged as conflict.
    const updatedAt = new Date(Date.now() + 5_000).toISOString();
    const newer = await call("POST", syncUrl("push"), {
      token: hostA,
      payload: {
        entries: [
          {
            idempotencyKey: "sync_table_field_new_0001",
            aggregateType: "table",
            aggregateId: TABLES[2],
            eventType: "table.field_update",
            payload: { tableId: TABLES[2], fields: { notes: "Près de la fenêtre" }, updatedAt },
          },
        ],
      },
    });
    expect(newer.json().results[0].status).toBe("applied");
    const [tableRow] = await rows('select notes, status from "table" where id = $1', [TABLES[2]]);
    expect(tableRow.notes).toBe("Près de la fenêtre");
    expect(tableRow.status).toBe("available");

    const older = await call("POST", syncUrl("push"), {
      token: hostA,
      payload: {
        entries: [
          {
            idempotencyKey: "sync_table_field_old_0001",
            aggregateType: "table",
            aggregateId: TABLES[2],
            eventType: "table.field_update",
            payload: {
              tableId: TABLES[2],
              fields: { notes: "Ancienne note" },
              updatedAt: "2020-01-01T00:00:00.000Z",
            },
          },
        ],
      },
    });
    expect(older.json().results[0]).toMatchObject({ status: "conflict", code: "field_conflict" });
    const [stillNew] = await rows('select notes from "table" where id = $1', [TABLES[2]]);
    expect(stillNew.notes).toBe("Près de la fenêtre");
    const fieldConflict = await rows(
      "select local_value, remote_value from sync_conflict where venue_id = $1 and entity = 'table_field'",
      [VENUE_A1],
    );
    expect(fieldConflict).toHaveLength(1);
    expect(fieldConflict[0].local_value).toMatchObject({ notes: "Ancienne note" });
    expect(fieldConflict[0].remote_value).toMatchObject({ notes: "Près de la fenêtre" });
  });

  it("AT-SYNC-09 retries failed jobs with exponential backoff, moves to DLQ with an alert, and can be retried manually", async () => {
    const ownerA = await login(EMAILS.ownerA, PASSWORDS.ownerA);
    const jobId = "sbo_sync_worker_job_01";
    const key = "sync_worker_job_key_0001";
    await pool.query(
      `insert into sync_outbox
         (id, tenant_id, venue_id, aggregate_type, aggregate_id, event_type, payload,
          payload_hash, idempotency_key, status, attempts, max_attempts, origin,
          next_attempt_at, created_at, updated_at)
       values ($1, $2, $3, 'integration_job', 'job_1', 'integration.delivery',
               '{"ok":false,"error":"downstream_down"}'::jsonb, $4, $5, 'pending', 0, 3, 'worker',
               '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
      [jobId, TENANT_A, VENUE_A1, "a".repeat(64), key],
    );
    const t0 = "2026-12-28T15:00:00.000Z";
    const first = await call("POST", syncUrl("process"), {
      token: ownerA,
      payload: { now: t0 },
    });
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json().results).toEqual([
      expect.objectContaining({
        id: jobId,
        status: "failed",
        attempts: 1,
        nextAttemptAt: "2026-12-28T15:00:01.000Z",
        error: "downstream_down",
      }),
    ]);
    // Backoff not elapsed: worker skips the row.
    const tooSoon = await call("POST", syncUrl("process"), {
      token: ownerA,
      payload: { now: "2026-12-28T15:00:00.500Z" },
    });
    expect(tooSoon.json().processed).toBe(0);

    const t1 = "2026-12-28T15:00:01.000Z";
    const second = await call("POST", syncUrl("process"), {
      token: ownerA,
      payload: { now: t1 },
    });
    expect(second.json().results[0]).toMatchObject({
      status: "failed",
      attempts: 2,
      nextAttemptAt: "2026-12-28T15:00:03.000Z",
    });

    const third = await call("POST", syncUrl("process"), {
      token: ownerA,
      payload: { now: "2026-12-28T15:00:03.000Z" },
    });
    expect(third.json().results[0]).toMatchObject({
      status: "dlq",
      attempts: 3,
      nextAttemptAt: null,
    });
    expect(third.json().status).toMatchObject({ dlqCount: 1 });
    const [jobRow] = await rows(
      "select status, attempts, last_error, dead_lettered_at from sync_outbox where id = $1",
      [jobId],
    );
    expect(jobRow).toMatchObject({
      status: "dlq",
      attempts: 3,
      last_error: "downstream_down",
    });
    expect(jobRow.dead_lettered_at).not.toBeNull();
    const alerts = await rows(
      "select id, after from audit_event where venue_id = $1 and action = 'sync.outbox.dlq'",
      [VENUE_A1],
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0].after).toMatchObject({
      status: "dlq",
      attempts: 3,
      idempotencyKey: key,
      lastError: "downstream_down",
    });

    // Fix the downstream condition and retry the DLQ job manually.
    await pool.query(`update sync_outbox set payload = '{"ok":true}'::jsonb where id = $1`, [
      jobId,
    ]);
    const retried = await call("POST", syncUrl("retry"), {
      token: ownerA,
      payload: { outboxId: jobId },
    });
    expect(retried.statusCode, retried.body).toBe(200);
    expect(retried.json().reset).toBe(1);
    const delivered = await call("POST", syncUrl("process"), {
      token: ownerA,
      payload: { now: new Date(Date.now() + 60_000).toISOString() },
    });
    expect(delivered.json().results[0]).toMatchObject({ status: "synced", attempts: 1 });
    const [deliveredRow] = await rows(
      "select status, response, synced_at from sync_outbox where id = $1",
      [jobId],
    );
    expect(deliveredRow.status).toBe("synced");
    expect(deliveredRow.response).toMatchObject({ delivered: true });
    expect(deliveredRow.synced_at).not.toBeNull();
    const retriedOutbox = await call("GET", syncUrl("outbox?status=synced"), { token: ownerA });
    expect(retriedOutbox.statusCode, retriedOutbox.body).toBe(200);
    expect(retriedOutbox.json().outbox.some((entry) => entry.id === jobId)).toBe(true);
  });
});
