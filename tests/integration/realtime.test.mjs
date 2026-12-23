import { performance } from "node:perf_hooks";
import { io as ioClient } from "socket.io-client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FloorEventsService } from "../../apps/api/dist/floors/floor-events.service.js";
import { HostBoardEventsService } from "../../apps/api/dist/host-board/host-board-events.service.js";
import { createApp } from "../../apps/api/dist/index.js";
import { MenuEventsService } from "../../apps/api/dist/menus/menu-events.service.js";
import { RealtimeService } from "../../apps/api/dist/realtime/realtime.service.js";
import {
  createDb,
  createPool,
  defaultSeedBatches,
  loadRootEnv,
  resolveDatabaseConfig,
  runMigrations,
  runSeedBatches,
} from "../../packages/db/dist/index.js";
import {
  cleanupFixtures,
  EMAILS,
  installFixtures,
  PASSWORDS,
  TENANT_A,
  TENANT_B,
  USER_IDS,
  VENUE_A1,
  VENUE_A2,
  VENUE_B1,
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
const apps = [];
const sockets = [];

async function startApp() {
  const app = await createApp();
  await app.init();
  await app.listen(0, "127.0.0.1");
  const address = app.getHttpServer().address();
  const port = typeof address === "object" && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;
  apps.push(app);
  return { app, baseUrl };
}

async function stopApp(app) {
  const index = apps.indexOf(app);
  if (index >= 0) {
    apps.splice(index, 1);
  }
  await app.close();
}

async function rows(sql, values = []) {
  return (await pool.query(sql, values)).rows;
}

async function login(app, email, password) {
  const response = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    payload: { email, password },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json().token;
}

function openSocket(baseUrl, auth, options = {}) {
  const socket = ioClient(baseUrl, {
    path: "/socket.io",
    transports: ["websocket"],
    reconnection: false,
    forceNew: true,
    timeout: 5_000,
    auth,
    ...options,
  });
  sockets.push(socket);
  return socket;
}

function closeSocket(socket) {
  const index = sockets.indexOf(socket);
  if (index >= 0) {
    sockets.splice(index, 1);
  }
  socket.removeAllListeners();
  socket.disconnect();
}

function waitFor(socket, event, timeoutMs = 5_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timed out waiting for ${event}.`));
    }, timeoutMs);
    const onEvent = (payload) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(event, onEvent);
  });
}

async function waitForStatus(getValue, predicate, timeoutMs = 8_000) {
  const startedAt = Date.now();
  for (;;) {
    const value = getValue();
    if (predicate(value)) {
      return value;
    }
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error(`Condition not met in time: ${JSON.stringify(value)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

function waitForError(socket, timeoutMs = 5_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Timed out waiting for connect_error.")),
      timeoutMs,
    );
    socket.once("connect_error", (error) => {
      clearTimeout(timer);
      resolve({ message: error.message, code: error.data?.code ?? null });
    });
    socket.once("connect", () => {
      clearTimeout(timer);
      reject(new Error("Socket connected unexpectedly."));
    });
  });
}

async function connectReady(socket) {
  const ready = await waitFor(socket, "realtime.ready", 8_000);
  if (!ready) {
    throw new Error("Missing realtime.ready payload.");
  }
  return ready;
}

function collectEvents(socket, eventNames = []) {
  const received = [];
  for (const name of eventNames) {
    socket.on(name, (event) => received.push(event));
  }
  return received;
}

async function presenceFromRest(baseUrl, token, predicate, timeoutMs = 8_000) {
  const startedAt = Date.now();
  for (;;) {
    const response = await fetch(`${baseUrl}/v1/venues/${VENUE_A1}/realtime/presence`, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (response.ok) {
      const body = await response.json();
      if (predicate(body)) {
        return body;
      }
    }
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error("Presence condition not met in time.");
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

beforeAll(async () => {
  await runMigrations(appDb);
  await runSeedBatches({ db: appDb, pool }, defaultSeedBatches);
});

beforeEach(async () => {
  await installFixtures(pool);
});

afterEach(async () => {
  while (sockets.length > 0) {
    closeSocket(sockets[0]);
  }
  while (apps.length > 0) {
    await stopApp(apps[0]);
  }
});

afterAll(async () => {
  await cleanupFixtures(pool);
  await pool.end();
});

describe("realtime layer (STEP-014, requires `pnpm dev:infra`)", () => {
  it("rejects unauthorized, cross-venue, revoked, and malformed sockets while accepting session, ticket, and cookie auth", async () => {
    const { app, baseUrl } = await startApp();
    const ownerA = await login(app, EMAILS.ownerA, PASSWORDS.ownerA);

    const anonymous = openSocket(baseUrl, { venueId: VENUE_A1 });
    await expect(waitForError(anonymous)).resolves.toMatchObject({
      code: "unauthorized",
      message: "Authentication is required.",
    });

    const invalid = openSocket(baseUrl, { token: "not-a-jwt", venueId: VENUE_A1 });
    await expect(waitForError(invalid)).resolves.toMatchObject({
      code: "unauthorized",
      message: "Your session is invalid or has expired.",
    });

    const missingVenue = openSocket(baseUrl, { token: ownerA });
    await expect(waitForError(missingVenue)).resolves.toMatchObject({
      code: "venue_required",
    });

    // A valid tenant-A session cannot subscribe to tenant B's venue room.
    const crossTenant = openSocket(baseUrl, { token: ownerA, venueId: VENUE_B1 });
    await expect(waitForError(crossTenant)).resolves.toMatchObject({
      code: "forbidden",
    });
    const deniedAudit = await rows(
      "select action from audit_event where tenant_id = $1 and actor_id = $2 and action in ('rbac.denied','venue.access') order by created_at desc limit 1",
      [TENANT_A, USER_IDS.ownerA],
    );
    expect(deniedAudit).toHaveLength(1);

    // Realtime ticket endpoint requires auth and mints a short-lived credential.
    const anonymousTicket = await app.inject({ method: "POST", url: "/v1/auth/realtime-token" });
    expect(anonymousTicket.statusCode).toBe(401);
    const ticketResponse = await app.inject({
      method: "POST",
      url: "/v1/auth/realtime-token",
      headers: { authorization: `Bearer ${ownerA}` },
    });
    expect(ticketResponse.statusCode, ticketResponse.body).toBe(200);
    const ticket = ticketResponse.json();
    expect(ticket.token).toEqual(expect.any(String));
    expect(Date.parse(ticket.expiresAt)).toBeGreaterThan(Date.now());

    const ticketed = openSocket(baseUrl, { token: ticket.token, venueId: VENUE_A1 });
    const ready = await connectReady(ticketed);
    expect(ready).toMatchObject({
      userId: USER_IDS.ownerA,
      tenantId: TENANT_A,
      venueId: VENUE_A1,
      rooms: expect.arrayContaining([
        `venue:${VENUE_A1}`,
        `tenant:${TENANT_A}`,
        `user:${USER_IDS.ownerA}`,
      ]),
    });
    expect(ready.connectionId).toMatch(/^rc_/);
    closeSocket(ticketed);

    // Cookie auth works too (web proxy flow stores the HTTP-only cookie).
    const cookieLogin = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      payload: { email: EMAILS.hostA, password: PASSWORDS.hostA },
    });
    const setCookie = cookieLogin.headers["set-cookie"];
    expect(setCookie).toBeTruthy();
    const cookieValue = String(Array.isArray(setCookie) ? setCookie[0] : setCookie).split(";")[0];
    const cookieSocket = openSocket(
      baseUrl,
      { venueId: VENUE_A1 },
      { transports: ["polling"], extraHeaders: { cookie: cookieValue } },
    );
    const cookieReady = await connectReady(cookieSocket);
    expect(cookieReady.userId).toBe(USER_IDS.hostA);
    closeSocket(cookieSocket);

    // Revoking the underlying session invalidates both session and ticket sockets.
    const logout = await app.inject({
      method: "POST",
      url: "/v1/auth/logout",
      headers: { authorization: `Bearer ${ownerA}` },
    });
    expect(logout.statusCode).toBe(200);
    const revokedSession = openSocket(baseUrl, { token: ownerA, venueId: VENUE_A1 });
    await expect(waitForError(revokedSession)).resolves.toMatchObject({ code: "unauthorized" });
    const revokedTicket = openSocket(baseUrl, { token: ticket.token, venueId: VENUE_A1 });
    await expect(waitForError(revokedTicket)).resolves.toMatchObject({ code: "unauthorized" });

    // Tenant B's own owner can still connect to venue B1.
    const ownerB = await login(app, EMAILS.ownerB, PASSWORDS.ownerB);
    const ownerBSocket = openSocket(baseUrl, { token: ownerB, venueId: VENUE_B1 });
    const ownerBReady = await connectReady(ownerBSocket);
    expect(ownerBReady.venueId).toBe(VENUE_B1);
    expect(ownerBReady.tenantId).toBe(TENANT_B);
  });

  it("fans table, order, KDS, 86, and bridged floor/menu/board events out to the right venue only with idempotency", async () => {
    const { app, baseUrl } = await startApp();
    const ownerA = await login(app, EMAILS.ownerA, PASSWORDS.ownerA);
    const multiA = await login(app, EMAILS.multiA, PASSWORDS.multiA);
    const ownerB = await login(app, EMAILS.ownerB, PASSWORDS.ownerB);
    const realtime = app.get(RealtimeService);

    const socketA1 = openSocket(baseUrl, { token: ownerA, venueId: VENUE_A1 });
    const socketA2 = openSocket(baseUrl, { token: multiA, venueId: VENUE_A2 });
    const socketB1 = openSocket(baseUrl, { token: ownerB, venueId: VENUE_B1 });
    const eventNames = [
      "table.state.changed",
      "table.session.opened",
      "order.sent",
      "order.item.fired",
      "order.item.bumped",
      "item.86ed",
      "floor.published",
      "menu.published",
      "host_board.updated",
    ];
    const receivedA1 = collectEvents(socketA1, eventNames);
    const receivedA2 = collectEvents(socketA2, eventNames);
    const receivedB1 = collectEvents(socketB1, eventNames);
    await Promise.all([connectReady(socketA1), connectReady(socketA2), connectReady(socketB1)]);

    const publish = (input) =>
      realtime.publish({
        tenantId: TENANT_A,
        venueId: VENUE_A1,
        actorId: USER_IDS.ownerA,
        traceId: "trc_realtime_test",
        ...input,
      });

    const tableEvent = await publish({
      type: "table.state.changed",
      aggregateId: "tbl_d01",
      idempotencyKey: "table-state-tbl_d01-1",
      payload: { tableId: "tbl_d01", from: "available", to: "seated", actorId: USER_IDS.ownerA },
    });
    expect(tableEvent).toMatchObject({
      type: "table.state.changed",
      version: 1,
      tenantId: TENANT_A,
      venueId: VENUE_A1,
      aggregateId: "tbl_d01",
      actorId: USER_IDS.ownerA,
      traceId: "trc_realtime_test",
      idempotencyKey: "table-state-tbl_d01-1",
      payload: { tableId: "tbl_d01", from: "available", to: "seated" },
    });
    expect(tableEvent.id).toMatch(/^evt_\d{16}$/);
    expect(Number.isNaN(Date.parse(tableEvent.occurredAt))).toBe(false);

    // Publishing the same idempotency key returns the existing event and does not fan out twice.
    const duplicate = await publish({
      type: "table.state.changed",
      aggregateId: "tbl_d01",
      idempotencyKey: "table-state-tbl_d01-1",
      payload: { tableId: "tbl_d01", from: "available", to: "seated" },
    });
    expect(duplicate.id).toBe(tableEvent.id);

    await publish({
      type: "order.sent",
      aggregateId: "ord_1",
      payload: {
        orderId: "ord_1",
        itemIds: ["oi_1", "oi_2"],
        course: "main",
        stationIds: ["stn_grill"],
      },
    });
    await publish({
      type: "order.item.fired",
      aggregateId: "oi_1",
      payload: { orderItemId: "oi_1", stationId: "stn_grill" },
    });
    await publish({
      type: "order.item.bumped",
      aggregateId: "oi_1",
      payload: { orderItemId: "oi_1", stationId: "stn_grill" },
    });
    await publish({
      type: "item.86ed",
      aggregateId: "itm_saumon",
      payload: { menuItemId: "itm_saumon", reason: "Rupture", actorId: USER_IDS.ownerA },
    });

    // Invalid type and timestamp are validation errors and must not be logged.
    await expect(publish({ type: "not.an.event" })).rejects.toMatchObject({ code: "validation" });
    await expect(publish({ type: "order.sent", occurredAt: "nope" })).rejects.toMatchObject({
      code: "validation",
    });

    // In-process services bridge to the realtime layer automatically.
    app.get(FloorEventsService).publish(VENUE_A1, {
      type: "floor.published",
      venueId: VENUE_A1,
      floorId: "flr_test",
      name: "Salle",
      version: 3,
      publishedAt: new Date().toISOString(),
      summary: { tables: 4, seats: 16, sections: 2, joins: 1, objects: 0 },
    });
    app.get(MenuEventsService).publish(VENUE_A1, {
      type: "menu.published",
      venueId: VENUE_A1,
      menuId: "menu_test",
      name: "Dîner",
      version: 2,
      publishedAt: new Date().toISOString(),
      summary: { categories: 2, items: 8, foodItems: 6, archivedItems: 1 },
    });
    app.get(HostBoardEventsService).publish(VENUE_A1, {
      type: "host_board.updated",
      venueId: VENUE_A1,
      action: "seat",
      tableId: "tbl_d02",
      occurredAt: new Date().toISOString(),
    });

    const timeoutAt = Date.now() + 4_000;
    while (receivedA1.length < 8 && Date.now() < timeoutAt) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    expect(receivedA1).toHaveLength(8);
    expect(receivedA1.map((event) => event.type).sort()).toEqual(
      [
        "floor.published",
        "host_board.updated",
        "item.86ed",
        "menu.published",
        "order.item.bumped",
        "order.item.fired",
        "order.sent",
        "table.state.changed",
      ].sort(),
    );
    expect(receivedA1.find((event) => event.type === "floor.published")).toMatchObject({
      aggregateId: "flr_test",
      idempotencyKey: "floor.published:flr_test:3",
      payload: { floorId: "flr_test", version: 3 },
    });
    expect(receivedA1.find((event) => event.type === "menu.published")).toMatchObject({
      aggregateId: "menu_test",
      idempotencyKey: "menu.published:menu_test:2",
      payload: { menuId: "menu_test", version: 2 },
    });
    expect(receivedA1.find((event) => event.type === "host_board.updated")).toMatchObject({
      aggregateId: "tbl_d02",
      payload: { action: "seat", tableId: "tbl_d02" },
    });

    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(receivedA2).toEqual([]);
    expect(receivedB1).toEqual([]);

    // Events are persisted in the RLS-protected log under the owning tenant.
    const [stored] = await rows(
      "select tenant_id, venue_id, event_type, seq::text as seq from realtime_event where seq = $1::bigint",
      [tableEvent.id.replace("evt_", "")],
    );
    expect(stored).toMatchObject({
      tenant_id: TENANT_A,
      venue_id: VENUE_A1,
      event_type: "table.state.changed",
    });

    // REST replay tail and validation.
    const listResponse = await app.inject({
      method: "GET",
      url: `/v1/venues/${VENUE_A1}/realtime/events?limit=5`,
      headers: { authorization: `Bearer ${ownerA}` },
    });
    expect(listResponse.statusCode, listResponse.body).toBe(200);
    expect(listResponse.json().events).toHaveLength(5);
    expect(listResponse.json().venueId).toBe(VENUE_A1);
    const badCursor = await app.inject({
      method: "GET",
      url: `/v1/venues/${VENUE_A1}/realtime/events?after=bogus`,
      headers: { authorization: `Bearer ${ownerA}` },
    });
    expect(badCursor.statusCode).toBe(422);
    expect(badCursor.json().errors[0].code).toBe("invalid_event_cursor");
    const foreign = await app.inject({
      method: "GET",
      url: `/v1/venues/${VENUE_B1}/realtime/events`,
      headers: { authorization: `Bearer ${ownerA}` },
    });
    expect(foreign.statusCode).toBe(403);
    const anonymous = await app.inject({
      method: "GET",
      url: `/v1/venues/${VENUE_A1}/realtime/events`,
    });
    expect(anonymous.statusCode).toBe(401);
  });

  it("replays missed events after last_event_id on reconnect and keeps live delivery flowing", async () => {
    const { app, baseUrl } = await startApp();
    const ownerA = await login(app, EMAILS.ownerA, PASSWORDS.ownerA);
    const ownerB = await login(app, EMAILS.ownerB, PASSWORDS.ownerB);
    const realtime = app.get(RealtimeService);
    const publish = (type, payload) =>
      realtime.publish({
        tenantId: TENANT_A,
        venueId: VENUE_A1,
        type,
        aggregateId: "ord_replay",
        payload,
      });

    const first = openSocket(baseUrl, { token: ownerA, venueId: VENUE_A1 });
    const ready = await connectReady(first);
    expect(ready.replay).toMatchObject({ count: 0, reset: false });
    const firstEvent = waitFor(first, "order.sent");
    await publish("order.sent", { orderId: "ord_replay", seq: 1 });
    const received1 = await firstEvent;
    expect(received1.payload.seq).toBe(1);
    closeSocket(first);

    // While disconnected, two venue events happen plus another venue's event.
    const missed1 = await publish("order.item.fired", { orderItemId: "oi_1", seq: 2 });
    const missed2 = await publish("order.item.bumped", { orderItemId: "oi_1", seq: 3 });
    await realtime.publish({
      tenantId: TENANT_A,
      venueId: VENUE_A2,
      type: "order.sent",
      aggregateId: "ord_other_venue",
      payload: { seq: "other" },
    });

    const reconnected = openSocket(baseUrl, {
      token: ownerA,
      venueId: VENUE_A1,
      lastEventId: received1.id,
    });
    const replayPromise = waitFor(reconnected, "realtime.replay");
    const liveReceived = [];
    for (const name of ["order.sent", "order.item.fired", "order.item.bumped"]) {
      reconnected.on(name, (event) => liveReceived.push(event));
    }
    const replay = await replayPromise;
    expect(replay.reset).toBe(false);
    expect(replay.events.map((event) => event.id)).toEqual([missed1.id, missed2.id]);
    expect(replay.events.map((event) => event.payload.seq)).toEqual([2, 3]);
    expect(replay.lastEventId).toBe(missed2.id);
    expect(replay.hasMore).toBe(false);
    const reconnectedReady = await connectReady(reconnected);
    expect(reconnectedReady.replay).toMatchObject({ count: 2, reset: false, hasMore: false });

    const liveAfter = waitFor(reconnected, "order.sent");
    await publish("order.sent", { orderId: "ord_replay", seq: 4 });
    const received4 = await liveAfter;
    expect(received4.payload.seq).toBe(4);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(liveReceived.map((event) => event.payload.seq)).toEqual([4]);
    expect(liveReceived.some((event) => event.payload.seq === "other")).toBe(false);

    // REST catch-up matches the socket replay and reports paging.
    const catchUp = await app.inject({
      method: "GET",
      url: `/v1/venues/${VENUE_A1}/realtime/events?after=${received1.id}&limit=1`,
      headers: { authorization: `Bearer ${ownerA}` },
    });
    expect(catchUp.statusCode, catchUp.body).toBe(200);
    expect(catchUp.json()).toMatchObject({
      venueId: VENUE_A1,
      events: [{ id: missed1.id }],
      lastEventId: missed1.id,
      hasMore: true,
    });
    const fullCatchUp = await app.inject({
      method: "GET",
      url: `/v1/venues/${VENUE_A1}/realtime/events?last_event_id=${received1.id}`,
      headers: { authorization: `Bearer ${ownerA}` },
    });
    expect(fullCatchUp.json().events.map((event) => event.id)).toEqual([
      missed1.id,
      missed2.id,
      received4.id,
    ]);
    expect(fullCatchUp.json().hasMore).toBe(false);

    // A cursor from before this venue's events returns no events and no cross-venue leak.
    const foreignCursor = openSocket(baseUrl, {
      token: ownerB,
      venueId: VENUE_B1,
      lastEventId: "evt_0000000000009999",
    });
    const foreignReplay = await waitFor(foreignCursor, "realtime.replay");
    expect(foreignReplay).toMatchObject({
      events: [],
      reset: false,
      hasMore: false,
      lastEventId: "evt_0000000000009999",
    });
    closeSocket(foreignCursor);

    // Bogus cursor format triggers a reset replay payload.
    const bogus = openSocket(baseUrl, {
      token: ownerA,
      venueId: VENUE_A1,
      lastEventId: "not-an-event-id",
    });
    const bogusReplay = await waitFor(bogus, "realtime.replay");
    expect(bogusReplay).toMatchObject({ events: [], reset: true, hasMore: false });
    closeSocket(bogus);
  });

  it("tracks who is viewing and editing per venue with presence snapshots and disconnect cleanup", async () => {
    const { app, baseUrl } = await startApp();
    const ownerA = await login(app, EMAILS.ownerA, PASSWORDS.ownerA);
    const hostA = await login(app, EMAILS.hostA, PASSWORDS.hostA);
    const managerA = await login(app, EMAILS.managerA, PASSWORDS.managerA);
    const ownerB = await login(app, EMAILS.ownerB, PASSWORDS.ownerB);

    const hostSocket = openSocket(baseUrl, {
      token: hostA,
      venueId: VENUE_A1,
      surface: "host_board",
    });
    const hostReady = await connectReady(hostSocket);
    expect(hostReady.presence).toMatchObject({ venueId: VENUE_A1, count: 1 });
    expect(hostReady.presence.viewers[0]).toMatchObject({
      userId: USER_IDS.hostA,
      name: "Host A",
      role: "host",
      surface: "host_board",
      editing: false,
      tableId: null,
    });

    const managerSocket = openSocket(baseUrl, {
      token: managerA,
      venueId: VENUE_A1,
      surface: "dashboard",
    });
    const presenceUpdates = [];
    managerSocket.on("presence.updated", (snapshot) => presenceUpdates.push(snapshot));
    await connectReady(managerSocket);
    const bothVisible = await waitForStatus(
      () => presenceUpdates.at(-1),
      (snapshot) => snapshot?.count === 2,
    );
    expect(bothVisible.venueId).toBe(VENUE_A1);
    expect(bothVisible.viewers.map((viewer) => viewer.name).sort()).toEqual([
      "Host A",
      "Manager A",
    ]);
    expect(bothVisible.viewers.map((viewer) => viewer.surface).sort()).toEqual([
      "dashboard",
      "host_board",
    ]);

    // Host starts editing a table.
    hostSocket.emit("presence.update", {
      surface: "host_board",
      tableId: "tbl_d06",
      editing: true,
    });
    const edited = await waitForStatus(
      () => presenceUpdates.at(-1),
      (snapshot) =>
        snapshot?.count === 2 &&
        snapshot.viewers.some(
          (viewer) =>
            viewer.userId === USER_IDS.hostA &&
            viewer.editing === true &&
            viewer.tableId === "tbl_d06",
        ),
    );
    expect(edited.count).toBe(2);

    // Invalid updates are rejected without changing presence.
    const errorPromise = waitFor(hostSocket, "realtime.error");
    hostSocket.emit("presence.update", { surface: "not-a-surface", editing: "yes" });
    const validationError = await errorPromise;
    expect(validationError.code).toBe("validation");
    expect(validationError.errors.length).toBeGreaterThan(0);

    // REST presence endpoint reflects the same venue snapshot.
    const presenceResponse = await app.inject({
      method: "GET",
      url: `/v1/venues/${VENUE_A1}/realtime/presence`,
      headers: { authorization: `Bearer ${ownerA}` },
    });
    expect(presenceResponse.statusCode, presenceResponse.body).toBe(200);
    expect(presenceResponse.json()).toMatchObject({
      venueId: VENUE_A1,
      count: 2,
      viewers: expect.arrayContaining([
        expect.objectContaining({ userId: USER_IDS.hostA, editing: true, tableId: "tbl_d06" }),
        expect.objectContaining({ userId: USER_IDS.managerA, surface: "dashboard" }),
      ]),
    });
    const foreignPresence = await app.inject({
      method: "GET",
      url: `/v1/venues/${VENUE_A1}/realtime/presence`,
      headers: { authorization: `Bearer ${ownerB}` },
    });
    expect(foreignPresence.statusCode).toBe(403);

    // Another venue does not see this venue's viewers.
    const venueBSocket = openSocket(baseUrl, { token: ownerB, venueId: VENUE_B1 });
    const venueBReady = await connectReady(venueBSocket);
    expect(venueBReady.presence).toMatchObject({ venueId: VENUE_B1, count: 1 });

    // Disconnect removes the host viewer for everyone.
    closeSocket(hostSocket);
    const afterLeave = await waitForStatus(
      () => presenceUpdates.at(-1),
      (snapshot) => snapshot?.count === 1 && snapshot.viewers[0]?.userId === USER_IDS.managerA,
    );
    expect(afterLeave.viewers).toHaveLength(1);
    expect(app.get(RealtimeService).status()).toMatchObject({ presenceViewers: 2 });
  });

  it("fans out across API instances through the Redis adapter, keeps local delivery when Redis drops, and degrades gracefully when Redis is down", async () => {
    const first = await startApp();
    const second = await startApp();
    const ownerA = await login(first.app, EMAILS.ownerA, PASSWORDS.ownerA);
    const hostA = await login(first.app, EMAILS.hostA, PASSWORDS.hostA);
    const managerA = await login(second.app, EMAILS.managerA, PASSWORDS.managerA);
    const realtimeOne = first.app.get(RealtimeService);
    const realtimeTwo = second.app.get(RealtimeService);
    await waitForStatus(
      () => realtimeOne.status(),
      (status) => status.adapter === "redis",
    );
    await waitForStatus(
      () => realtimeTwo.status(),
      (status) => status.adapter === "redis",
    );

    const secondSocket = openSocket(second.baseUrl, { token: ownerA, venueId: VENUE_A1 });
    await connectReady(secondSocket);

    // Event published on instance one reaches a socket connected to instance two.
    const crossInstance = waitFor(secondSocket, "order.sent");
    const published = await realtimeOne.publish({
      tenantId: TENANT_A,
      venueId: VENUE_A1,
      type: "order.sent",
      aggregateId: "ord_cross",
      payload: { orderId: "ord_cross", stationIds: ["stn_grill"] },
    });
    const received = await crossInstance;
    expect(received.id).toBe(published.id);
    expect(received.payload.orderId).toBe("ord_cross");

    // Presence merges viewers connected to different instances.
    const hostSocket = openSocket(first.baseUrl, {
      token: hostA,
      venueId: VENUE_A1,
      surface: "host_board",
    });
    await connectReady(hostSocket);
    const managerSocket = openSocket(second.baseUrl, {
      token: managerA,
      venueId: VENUE_A1,
      surface: "dashboard",
    });
    const managerPresence = [];
    managerSocket.on("presence.updated", (snapshot) => managerPresence.push(snapshot));
    await connectReady(managerSocket);
    const mergedPresence = await waitForStatus(
      () => managerPresence.at(-1),
      (snapshot) =>
        snapshot?.viewers.some((viewer) => viewer.userId === USER_IDS.hostA) &&
        snapshot?.viewers.some((viewer) => viewer.userId === USER_IDS.managerA),
      10_000,
    );
    // ownerA's earlier secondSocket is also viewing this venue, so all three appear.
    expect(mergedPresence.count).toBe(3);
    const restPresence = await presenceFromRest(
      second.baseUrl,
      ownerA,
      (snapshot) => snapshot.count === 3,
    );
    expect(restPresence.viewers.map((viewer) => viewer.userId).sort()).toEqual(
      [USER_IDS.hostA, USER_IDS.managerA, USER_IDS.ownerA].sort(),
    );

    // Simulate Redis dropping while sockets are connected: the gateway falls back
    // to the in-memory adapter and local readers keep receiving events.
    realtimeTwo.redisPub.disconnect();
    await waitForStatus(
      () => realtimeTwo.status(),
      (status) => status.adapter === "memory",
      8_000,
    );
    expect(realtimeTwo.status().redis).toBe("degraded");
    const localAfterDrop = waitFor(secondSocket, "order.item.bumped", 5_000);
    const localEvent = await realtimeTwo.publish({
      tenantId: TENANT_A,
      venueId: VENUE_A1,
      type: "order.item.bumped",
      aggregateId: "oi_cross",
      payload: { orderItemId: "oi_cross" },
    });
    expect((await localAfterDrop).id).toBe(localEvent.id);

    // A fresh instance pointed at an unreachable Redis still boots, connects
    // sockets in memory mode, and delivers events without data loss.
    // biome-ignore lint/suspicious/noUndeclaredEnvVars: test temporarily points the API config at an unreachable Redis.
    const previousRedisUrl = process.env.REDIS_URL;
    process.env.REDIS_URL = "redis://127.0.0.1:6399";
    let degraded;
    try {
      degraded = await startApp();
    } finally {
      if (previousRedisUrl === undefined) {
        // biome-ignore lint/suspicious/noUndeclaredEnvVars: restore the previous test environment.
        delete process.env.REDIS_URL;
      } else {
        process.env.REDIS_URL = previousRedisUrl;
      }
    }
    const degradedRealtime = degraded.app.get(RealtimeService);
    await waitForStatus(
      () => degradedRealtime.status(),
      (status) => status.adapter === "memory" && status.redis !== "connecting",
      8_000,
    );
    expect(degradedRealtime.status().redis).not.toBe("connected");
    const degradedSocket = openSocket(degraded.baseUrl, { token: ownerA, venueId: VENUE_A1 });
    const degradedReady = await connectReady(degradedSocket);
    expect(degradedReady.adapter).toBe("memory");
    const degradedEventPromise = waitFor(degradedSocket, "item.86ed");
    await degradedRealtime.publish({
      tenantId: TENANT_A,
      venueId: VENUE_A1,
      type: "item.86ed",
      aggregateId: "itm_86",
      payload: { menuItemId: "itm_86", reason: "Rupture" },
    });
    expect((await degradedEventPromise).type).toBe("item.86ed");
    closeSocket(degradedSocket);
    await stopApp(degraded.app);

    // Latency budget: publish → client receipt p95 stays well under 300 ms on loopback/LAN.
    const samples = [];
    for (let index = 0; index < 25; index += 1) {
      const expected = waitFor(secondSocket, "table.state.changed");
      const startedAt = performance.now();
      const event = await realtimeTwo.publish({
        tenantId: TENANT_A,
        venueId: VENUE_A1,
        type: "table.state.changed",
        aggregateId: `tbl_lat_${index}`,
        payload: { tableId: `tbl_lat_${index}`, index },
      });
      const receivedLatency = await expected;
      samples.push(performance.now() - startedAt);
      expect(receivedLatency.id).toBe(event.id);
    }
    const sorted = [...samples].sort((a, b) => a - b);
    const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
    expect(p95).toBeLessThan(300);
    expect(realtimeTwo.latencyStats().samples).toBeGreaterThan(0);
  });
});
