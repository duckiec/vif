import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, loadRootEnv } from "../../apps/api/dist/index.js";
import {
  calculateCheckTotals,
  createDb,
  createPool,
  localDateTime,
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

const FLOOR_ID = "flr_host_salle";
const SECTION_ID = "sec_host_a";
const TABLE = {
  d01: "tbl_host_d01",
  d02: "tbl_host_d02",
  d03: "tbl_host_d03",
  d04: "tbl_host_d04",
  d05: "tbl_host_d05",
};
const RESERVATION = {
  camille: "res_host_camille",
  priya: "res_host_priya",
};
const WAITLIST = {
  alex: "wtl_host_alex",
  sam: "wtl_host_sam",
};
const GUEST = {
  camille: "gst_host_camille",
  priya: "gst_host_priya",
  alex: "gst_host_alex",
  sam: "gst_host_sam",
};
const MENU_ITEM_ID = "mit_host_item";

function torontoDateIso(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const read = (type) => parts.find((part) => part.type === type)?.value ?? "";
  return `${read("year")}-${read("month")}-${read("day")}`;
}

function todayLocal(hour, minute) {
  return localDateTime(torontoDateIso(), hour, minute);
}

async function setupHostFixture() {
  const dateIso = torontoDateIso();
  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ($1, $2, $3, 'Salle', 1200, 800, 1, 'published', now())`,
    [FLOOR_ID, TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ($1, $2, $3, $4, 'A', 'Façade', 'amber', 1)`,
    [SECTION_ID, TENANT_A, VENUE_A1, FLOOR_ID],
  );
  const tables = [
    [TABLE.d01, "D01", 4, 60, 60],
    [TABLE.d02, "D02", 2, 220, 60],
    [TABLE.d03, "D03", 4, 360, 60],
    [TABLE.d04, "D04", 2, 500, 60],
    [TABLE.d05, "D05", 4, 640, 60],
  ];
  for (const [id, label, seats, x, y] of tables) {
    await pool.query(
      `insert into "table"
         (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h,
          joinable, accessible, status)
       values ($1, $2, $3, $4, $5, $6, $7, 'square', $8, $9, 112, 80, false, false, 'available')`,
      [id, TENANT_A, VENUE_A1, FLOOR_ID, SECTION_ID, label, seats, x, y],
    );
  }

  await pool.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ('menu_host', $1, $2, 'Dîner', 'fr-CA', 1, 'published', now())`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into category (id, tenant_id, venue_id, menu_id, name, sort_order)
     values ('cat_host', $1, $2, 'menu_host', 'Plats', 1)`,
    [TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into menu_item (id, tenant_id, venue_id, category_id, name_fr, name_en, price_cents, cost_cents)
     values ($1, $2, $3, 'cat_host', 'Plat test', 'Test dish', 2400, 600)`,
    [MENU_ITEM_ID, TENANT_A, VENUE_A1],
  );

  await pool.query(
    `insert into shift (id, tenant_id, venue_id, name, starts_at, ends_at)
     values ('sht_host_today', $1, $2, 'Service du soir', $3, $4)`,
    [TENANT_A, VENUE_A1, localDateTime(dateIso, 16, 0), localDateTime(dateIso, 23, 59)],
  );
  await pool.query(
    `insert into section_assignment (id, tenant_id, venue_id, shift_id, section_id, user_id)
     values ('sas_host_a', $1, $2, 'sht_host_today', $3, $4)`,
    [TENANT_A, VENUE_A1, SECTION_ID, USER_IDS.serverA],
  );

  const guests = [
    [GUEST.camille, "Camille Tremblay", true, "514-555-0101", "camille@example.test"],
    [GUEST.priya, "Priya Sharma", false, "514-555-0102", "priya@example.test"],
    [GUEST.alex, "Alex Roy", false, "514-555-0103", "alex@example.test"],
    [GUEST.sam, "Sam Gagnon", false, "514-555-0104", "sam@example.test"],
  ];
  for (const [id, name, vip, phone, email] of guests) {
    await pool.query(
      `insert into guest (id, tenant_id, name, phone, email, vip, visits)
       values ($1, $2, $3, $4, $5, $6, 3)`,
      [id, TENANT_A, name, phone, email, vip],
    );
  }
  await pool.query(
    `insert into guest_allergy (id, tenant_id, guest_id, allergen, severity)
     values ('gal_host_camille', $1, $2, 'crustacés', 'severe')`,
    [TENANT_A, GUEST.camille],
  );

  await pool.query(
    `insert into reservation
       (id, tenant_id, venue_id, guest_id, party_size, start_at, duration_min, status, source,
        table_id, notes, created_at)
     values
       ($1, $3, $4, $5, 4, $6, 105, 'confirmed', 'web', $7, 'VIP; préfère près de la fenêtre', now()),
       ($2, $3, $4, $8, 2, $9, 80, 'confirmed', 'phone', $10, 'Chaise haute', now())`,
    [
      RESERVATION.camille,
      RESERVATION.priya,
      TENANT_A,
      VENUE_A1,
      GUEST.camille,
      todayLocal(19, 0),
      TABLE.d01,
      GUEST.priya,
      todayLocal(19, 30),
      TABLE.d03,
    ],
  );

  const now = Date.now();
  await pool.query(
    `insert into waitlist_entry
       (id, tenant_id, venue_id, guest_id, party_size, quoted_min, quoted_max, status, created_at)
     values
       ($1, $3, $4, $5, 3, 20, 30, 'waiting', $6),
       ($2, $3, $4, $7, 2, 15, 25, 'waiting', $8)`,
    [
      WAITLIST.alex,
      WAITLIST.sam,
      TENANT_A,
      VENUE_A1,
      GUEST.alex,
      new Date(now - 28 * 60_000),
      GUEST.sam,
      new Date(now - 50 * 60_000),
    ],
  );
}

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

async function rows(sql, values = []) {
  return (await pool.query(sql, values)).rows;
}

async function addOrderItem(orderId, priceCents, suffix = "1") {
  const itemId = `oit_host_${suffix}`;
  await pool.query(
    `insert into order_item
       (id, tenant_id, venue_id, order_id, menu_item_id, seat, course, qty, status, price_cents)
     values ($1, $2, $3, $4, $5, 1, 'main', 1, 'sent', $6)`,
    [itemId, TENANT_A, VENUE_A1, orderId, MENU_ITEM_ID, priceCents],
  );
  return itemId;
}

beforeAll(async () => {
  await runMigrations(appDb);
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

beforeEach(async () => {
  await installFixtures(pool);
  await setupHostFixture();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("host board API (STEP-009, requires `pnpm dev:infra`)", () => {
  it("snapshot renders every table, reservations, waitlist, section balance, and enforces auth/venue/RBAC/CORS", async () => {
    const anonymous = await call("GET", `/v1/venues/${VENUE_A1}/host-board`);
    expect(anonymous.statusCode).toBe(401);

    const preflight = await call("OPTIONS", `/v1/venues/${VENUE_A1}/host-board`, {
      headers: {
        origin: "http://localhost:8081",
        "access-control-request-method": "GET",
        "access-control-request-headers": "authorization",
      },
    });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers["access-control-allow-origin"]).toBe("http://localhost:8081");

    const hostA = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const serverA = await loginToken(EMAILS.serverA, PASSWORDS.serverA);
    const ownerB = await loginToken(EMAILS.ownerB, PASSWORDS.ownerB);

    const asServer = await call("GET", `/v1/venues/${VENUE_A1}/host-board`, { token: serverA });
    expect(asServer.statusCode, asServer.body).toBe(200);
    expect(
      (await call("GET", `/v1/venues/${VENUE_B1}/host-board`, { token: hostA })).statusCode,
    ).toBe(403);
    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/host-board`, { token: ownerB })).statusCode,
    ).toBe(403);

    const response = await call("GET", `/v1/venues/${VENUE_A1}/host-board`, { token: hostA });
    expect(response.statusCode, response.body).toBe(200);
    const board = response.json();
    expect(board.venue).toMatchObject({ id: VENUE_A1, name: "Test Venue A1" });
    expect(board.serviceDate).toBe(torontoDateIso());
    expect(board.floors).toHaveLength(1);
    expect(board.floors[0]).toMatchObject({ id: FLOOR_ID, name: "Salle", version: 1 });
    const tables = Object.fromEntries(board.floors[0].tables.map((table) => [table.label, table]));
    expect(Object.keys(tables).sort()).toEqual(["D01", "D02", "D03", "D04", "D05"]);
    expect(tables.D01.status).toBe("reserved");
    expect(tables.D02.status).toBe("available");
    expect(tables.D03.status).toBe("reserved");
    expect(tables.D01.session).toBeNull();
    expect(tables.D01.timer).toBeNull();
    expect(tables.D01.reservation).toMatchObject({
      guestName: "Camille Tremblay",
      partySize: 4,
      vip: true,
      allergies: [{ allergen: "crustacés", severity: "severe" }],
    });
    expect(tables.D02).toMatchObject({ seats: 2, session: null, timer: null });

    expect(board.reservations.map((reservation) => reservation.id)).toEqual([
      RESERVATION.camille,
      RESERVATION.priya,
    ]);
    expect(board.reservations[0]).toMatchObject({
      guestName: "Camille Tremblay",
      partySize: 4,
      status: "confirmed",
      source: "web",
      tableLabel: "D01",
      vip: true,
    });
    expect(board.waitlist.map((entry) => entry.id)).toEqual([WAITLIST.sam, WAITLIST.alex]);
    expect(board.waitlist[0]).toMatchObject({
      guestName: "Sam Gagnon",
      partySize: 2,
      quotedMin: 15,
      quotedMax: 25,
      status: "waiting",
    });
    expect(board.servers).toEqual([
      { id: USER_IDS.multiA, name: "Multi Venue A", initials: "MV" },
      { id: USER_IDS.serverA, name: "Server A", initials: "SA" },
    ]);
    expect(board.floors[0].sectionBalances[0]).toMatchObject({
      code: "A",
      servers: [{ id: USER_IDS.serverA, name: "Server A", initials: "SA" }],
      tables: 5,
      seats: 16,
      openTables: 0,
      openCovers: 0,
      reservedCovers: 6,
      availableTables: 5,
    });
    expect(board.summary).toMatchObject({
      reservationCount: 2,
      reservationCovers: 6,
      waitlistCount: 2,
      waitlistCovers: 5,
      seatedTables: 0,
      seatedCovers: 0,
      availableTables: 5,
    });
    expect(board.pacing.slots).toHaveLength(20);
    expect(new Date(board.serviceWindow.opensAt).toISOString()).toBe(
      new Date(todayLocal(17, 0)).toISOString(),
    );
    expect(new Date(board.serviceWindow.closesAt).toISOString()).toBe(
      new Date(todayLocal(22, 0)).toISOString(),
    );
  });

  it("AT-FLOOR-07/08/09 seats atomically, prevents double seating, converts waitlist, and blocks dirty/cleaning/blocked tables", async () => {
    const hostA = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const serverA = await loginToken(EMAILS.serverA, PASSWORDS.serverA);
    const seatUrl = `/v1/venues/${VENUE_A1}/host-board/seat`;

    const deniedRole = await call("POST", seatUrl, {
      token: serverA,
      payload: { tableId: TABLE.d01, covers: 4 },
    });
    expect(deniedRole.statusCode).toBe(403);

    const seatResponse = await call("POST", seatUrl, {
      token: hostA,
      payload: {
        tableId: TABLE.d01,
        covers: 4,
        reservationId: RESERVATION.camille,
      },
    });
    expect(seatResponse.statusCode, seatResponse.body).toBe(201);
    const seated = seatResponse.json();
    expect(seated).toMatchObject({
      tableId: TABLE.d01,
      covers: 4,
      reservationId: RESERVATION.camille,
      waitlistEntryId: null,
    });
    expect(seated.sessionId).toEqual(expect.any(String));
    expect(seated.orderId).toEqual(expect.any(String));
    expect(seated.checkId).toEqual(expect.any(String));

    const [sessionRow] = await rows("select * from table_session where id = $1", [
      seated.sessionId,
    ]);
    expect(sessionRow).toMatchObject({
      table_id: TABLE.d01,
      status: "open",
      covers: 4,
      server_id: USER_IDS.serverA,
      guest_id: GUEST.camille,
    });
    const [tableRow] = await rows('select status from "table" where id = $1', [TABLE.d01]);
    expect(tableRow.status).toBe("seated");
    const [orderRow] = await rows('select * from "order" where id = $1', [seated.orderId]);
    expect(orderRow).toMatchObject({
      table_session_id: seated.sessionId,
      status: "open",
      server_id: USER_IDS.serverA,
    });
    const [checkRow] = await rows('select * from "check" where id = $1', [seated.checkId]);
    expect(checkRow).toMatchObject({ order_id: seated.orderId, status: "open", total_cents: 0 });
    const [reservationRow] = await rows("select * from reservation where id = $1", [
      RESERVATION.camille,
    ]);
    expect(reservationRow).toMatchObject({
      status: "seated",
      table_id: TABLE.d01,
      guest_id: GUEST.camille,
    });
    expect(reservationRow.seated_at).not.toBeNull();
    const stateEvents = await rows(
      "select * from table_state_event where table_id = $1 order by occurred_at desc",
      [TABLE.d01],
    );
    expect(stateEvents[0]).toMatchObject({
      from_state: "reserved",
      to_state: "seated",
      session_id: seated.sessionId,
      actor_id: USER_IDS.hostA,
    });
    const audits = await rows(
      "select * from audit_event where action = 'table.session.opened' and entity_id = $1",
      [seated.sessionId],
    );
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actor_id: USER_IDS.hostA,
      venue_id: VENUE_A1,
      entity: "table_session",
    });
    expect(audits[0].after).toMatchObject({
      tableId: TABLE.d01,
      covers: 4,
      serverId: USER_IDS.serverA,
      reservationId: RESERVATION.camille,
      checkId: seated.checkId,
    });

    // Snapshot reflects the live seating with server, covers, elapsed time, and check total.
    const boardResponse = await call("GET", `/v1/venues/${VENUE_A1}/host-board`, { token: hostA });
    const board = boardResponse.json();
    const d01 = board.floors[0].tables.find((table) => table.id === TABLE.d01);
    expect(d01).toMatchObject({
      status: "seated",
      session: {
        covers: 4,
        serverName: "Server A",
        serverInitials: "SA",
        guestName: "Camille Tremblay",
        checkTotalCents: 0,
      },
      timer: { targetMin: 105, tone: "normal" },
    });
    expect(d01.timer.elapsedSeconds).toBeGreaterThanOrEqual(0);
    expect(board.summary).toMatchObject({ seatedTables: 1, seatedCovers: 4 });
    expect(board.floors[0].sectionBalances[0]).toMatchObject({ openTables: 1, openCovers: 4 });

    // AT-FLOOR-08: seating again (or reusing the reservation) returns 409 and never opens a second session.
    const doubleSeat = await call("POST", seatUrl, {
      token: hostA,
      payload: { tableId: TABLE.d01, covers: 2 },
    });
    expect(doubleSeat.statusCode).toBe(409);
    expect(doubleSeat.json()).toMatchObject({
      code: "conflict",
      errors: [expect.objectContaining({ code: "session_already_open" })],
    });
    const reusedReservation = await call("POST", seatUrl, {
      token: hostA,
      payload: { tableId: TABLE.d02, covers: 4, reservationId: RESERVATION.camille },
    });
    expect(reusedReservation.statusCode).toBe(409);
    expect(reusedReservation.json().errors[0].code).toBe("reservation_unavailable");

    // Concurrent seats on one table: exactly one 201 and one 409 at the database boundary.
    const concurrent = await Promise.all([
      call("POST", seatUrl, { token: hostA, payload: { tableId: TABLE.d02, covers: 2 } }),
      call("POST", seatUrl, { token: hostA, payload: { tableId: TABLE.d02, covers: 2 } }),
    ]);
    expect(concurrent.map((response) => response.statusCode).sort()).toEqual([201, 409]);
    const openAtD02 = await rows(
      "select count(*)::int as count from table_session where table_id = $1 and status = 'open'",
      [TABLE.d02],
    );
    expect(openAtD02[0].count).toBe(1);

    // AT-FLOOR-09: dirty, cleaning, and blocked tables return 409 with the state code.
    for (const [state, label] of [
      ["dirty", TABLE.d03],
      ["cleaning", TABLE.d03],
      ["blocked", TABLE.d03],
    ]) {
      await pool.query('update "table" set status = $2 where id = $1', [label, state]);
      const response = await call("POST", seatUrl, {
        token: hostA,
        payload: { tableId: label, covers: 2, reservationId: RESERVATION.priya },
      });
      expect(response.statusCode, response.body).toBe(409);
      expect(response.json()).toMatchObject({
        code: "conflict",
        errors: [expect.objectContaining({ code: `table_${state}` })],
      });
      const open = await rows(
        "select count(*)::int as count from table_session where table_id = $1 and status = 'open'",
        [label],
      );
      expect(open[0].count).toBe(0);
    }
    await pool.query('update "table" set status = $2 where id = $1', [TABLE.d03, "available"]);

    // Waitlist conversion is atomic and records the actual seated timestamp.
    const waitlistSeat = await call("POST", seatUrl, {
      token: hostA,
      payload: { tableId: TABLE.d04, covers: 3, waitlistEntryId: WAITLIST.alex },
    });
    expect(waitlistSeat.statusCode, waitlistSeat.body).toBe(201);
    const [waitlistRow] = await rows("select * from waitlist_entry where id = $1", [WAITLIST.alex]);
    expect(waitlistRow.status).toBe("seated");
    expect(waitlistRow.seated_at).not.toBeNull();
    const afterWaitlist = await call("GET", `/v1/venues/${VENUE_A1}/host-board`, { token: hostA });
    expect(afterWaitlist.json().waitlist.map((entry) => entry.id)).toEqual([WAITLIST.sam]);

    // AT-FLOOR-17: timer tone flips to amber at 80% and red at 100% of the target turn.
    await pool.query(
      "update table_session set opened_at = now() - interval '90 minutes' where id = $1",
      [seated.sessionId],
    );
    const warningBoard = await call("GET", `/v1/venues/${VENUE_A1}/host-board`, { token: hostA });
    const warningTable = warningBoard
      .json()
      .floors[0].tables.find((table) => table.id === TABLE.d01);
    expect(warningTable.timer.tone).toBe("warning");
    expect(warningTable.timer.elapsedSeconds).toBeGreaterThanOrEqual(90 * 60);
    await pool.query(
      "update table_session set opened_at = now() - interval '111 minutes' where id = $1",
      [seated.sessionId],
    );
    const criticalBoard = await call("GET", `/v1/venues/${VENUE_A1}/host-board`, { token: hostA });
    const criticalTable = criticalBoard
      .json()
      .floors[0].tables.find((table) => table.id === TABLE.d01);
    expect(criticalTable.timer.tone).toBe("critical");
  });

  it("AT-FLOOR-10 transfers session and check atomically, marks old table dirty, and audits", async () => {
    const hostA = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const seatResponse = await call("POST", `/v1/venues/${VENUE_A1}/host-board/seat`, {
      token: hostA,
      payload: { tableId: TABLE.d01, covers: 4, reservationId: RESERVATION.camille },
    });
    expect(seatResponse.statusCode, seatResponse.body).toBe(201);
    const seated = seatResponse.json();
    await addOrderItem(seated.orderId, 2400, "transfer");
    await pool.query(
      `update "check"
       set subtotal_cents = 2400, gst_cents = 120, qst_cents = 239, tax_cents = 359, total_cents = 2759
       where id = $1`,
      [seated.checkId],
    );

    const sameTable = await call("POST", `/v1/venues/${VENUE_A1}/host-board/transfer`, {
      token: hostA,
      payload: { fromTableId: TABLE.d01, toTableId: TABLE.d01 },
    });
    expect(sameTable.statusCode).toBe(422);

    const transfer = await call("POST", `/v1/venues/${VENUE_A1}/host-board/transfer`, {
      token: hostA,
      payload: { fromTableId: TABLE.d01, toTableId: TABLE.d02 },
    });
    expect(transfer.statusCode, transfer.body).toBe(200);
    expect(transfer.json()).toMatchObject({
      sessionId: seated.sessionId,
      fromTableId: TABLE.d01,
      toTableId: TABLE.d02,
      covers: 4,
      checkId: seated.checkId,
    });

    const [sessionRow] = await rows("select * from table_session where id = $1", [
      seated.sessionId,
    ]);
    expect(sessionRow.table_id).toBe(TABLE.d02);
    const tableRows = Object.fromEntries(
      (
        await rows('select id, status from "table" where id = any($1::text[])', [
          [TABLE.d01, TABLE.d02],
        ])
      ).map((row) => [row.id, row.status]),
    );
    expect(tableRows[TABLE.d01]).toBe("dirty");
    expect(tableRows[TABLE.d02]).toBe("seated");
    const [orderRow] = await rows('select * from "order" where id = $1', [seated.orderId]);
    expect(orderRow).toMatchObject({ table_session_id: seated.sessionId, status: "open" });
    const [checkRow] = await rows('select * from "check" where id = $1', [seated.checkId]);
    expect(checkRow).toMatchObject({ order_id: seated.orderId, total_cents: 2759, status: "open" });
    const [reservationRow] = await rows("select * from reservation where id = $1", [
      RESERVATION.camille,
    ]);
    expect(reservationRow).toMatchObject({ status: "seated", table_id: TABLE.d02 });

    const auditRows = await rows(
      "select * from audit_event where action = 'table.session.transferred' and entity_id = $1",
      [seated.sessionId],
    );
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]).toMatchObject({ actor_id: USER_IDS.hostA, venue_id: VENUE_A1 });
    expect(auditRows[0].before).toMatchObject({
      tableId: TABLE.d01,
      checkId: seated.checkId,
      checkTotalCents: 2759,
    });
    expect(auditRows[0].after).toMatchObject({
      tableId: TABLE.d02,
      fromTableStatus: "dirty",
      toTableStatus: "seated",
      checkId: seated.checkId,
      checkTotalCents: 2759,
    });
    const transferEvents = await rows(
      "select table_id, from_state, to_state from table_state_event where session_id = $1 and reason like 'Transferred%' order by occurred_at asc",
      [seated.sessionId],
    );
    expect(transferEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ table_id: TABLE.d01, from_state: "seated", to_state: "dirty" }),
        expect.objectContaining({
          table_id: TABLE.d02,
          from_state: "available",
          to_state: "seated",
        }),
      ]),
    );

    const board = (await call("GET", `/v1/venues/${VENUE_A1}/host-board`, { token: hostA })).json();
    const tables = Object.fromEntries(board.floors[0].tables.map((table) => [table.id, table]));
    expect(tables[TABLE.d01]).toMatchObject({ status: "dirty", session: null });
    expect(tables[TABLE.d02]).toMatchObject({
      status: "seated",
      session: { covers: 4, checkId: seated.checkId, checkTotalCents: 2759 },
    });

    // A dirty target and a table without an open session are rejected cleanly.
    const dirtyTarget = await call("POST", `/v1/venues/${VENUE_A1}/host-board/transfer`, {
      token: hostA,
      payload: { fromTableId: TABLE.d02, toTableId: TABLE.d01 },
    });
    expect(dirtyTarget.statusCode).toBe(409);
    expect(dirtyTarget.json().errors[0].code).toBe("table_dirty");
    const noSession = await call("POST", `/v1/venues/${VENUE_A1}/host-board/transfer`, {
      token: hostA,
      payload: { fromTableId: TABLE.d04, toTableId: TABLE.d03 },
    });
    expect(noSession.statusCode).toBe(409);
    expect(noSession.json().errors[0].code).toBe("session_not_open");
  });

  it("AT-FLOOR-11/12 merges open sessions and checks, preserves items, sums covers, and blocks paid/split/closed checks", async () => {
    const hostA = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const seat = async (tableId, covers) => {
      const response = await call("POST", `/v1/venues/${VENUE_A1}/host-board/seat`, {
        token: hostA,
        payload: { tableId, covers },
      });
      expect(response.statusCode, response.body).toBe(201);
      return response.json();
    };

    // AT-FLOOR-12 first: merge is blocked when the source check has a payment, split, or is closed.
    const first = await seat(TABLE.d01, 2);
    const second = await seat(TABLE.d02, 3);
    const mergeUrl = `/v1/venues/${VENUE_A1}/host-board/merge`;

    await pool.query(
      `insert into payment (id, tenant_id, venue_id, check_id, provider, amount_cents, status)
       values ('pay_host_1', $1, $2, $3, 'cash', 500, 'approved')`,
      [TENANT_A, VENUE_A1, second.checkId],
    );
    const paidBlocked = await call("POST", mergeUrl, {
      token: hostA,
      payload: { sourceTableId: TABLE.d02, targetTableId: TABLE.d01 },
    });
    expect(paidBlocked.statusCode, paidBlocked.body).toBe(409);
    expect(paidBlocked.json()).toMatchObject({
      code: "conflict",
      errors: [expect.objectContaining({ code: "merge_payments_exist" })],
    });
    await pool.query("delete from payment where id = 'pay_host_1'");

    await pool.query(
      `insert into check_split (id, tenant_id, venue_id, check_id, seat, amount_cents, status)
       values ('spl_host_1', $1, $2, $3, 1, 500, 'open')`,
      [TENANT_A, VENUE_A1, second.checkId],
    );
    const splitBlocked = await call("POST", mergeUrl, {
      token: hostA,
      payload: { sourceTableId: TABLE.d02, targetTableId: TABLE.d01 },
    });
    expect(splitBlocked.statusCode, splitBlocked.body).toBe(409);
    expect(splitBlocked.json().errors[0].code).toBe("merge_check_split");
    await pool.query("delete from check_split where id = 'spl_host_1'");

    await pool.query(`update "check" set status = 'closed', closed_at = now() where id = $1`, [
      second.checkId,
    ]);
    const closedBlocked = await call("POST", mergeUrl, {
      token: hostA,
      payload: { sourceTableId: TABLE.d02, targetTableId: TABLE.d01 },
    });
    expect(closedBlocked.statusCode, closedBlocked.body).toBe(409);
    expect(closedBlocked.json().errors[0].code).toBe("merge_check_closed");
    await pool.query(`update "check" set status = 'open', closed_at = null where id = $1`, [
      second.checkId,
    ]);

    // State unchanged after all blocks.
    const sessionsStillOpen = await rows(
      "select count(*)::int as count from table_session where id = any($1::text[]) and status = 'open'",
      [[first.sessionId, second.sessionId]],
    );
    expect(sessionsStillOpen[0].count).toBe(2);

    // AT-FLOOR-11: items preserved, target check recalculated, source check/order collapsed.
    await addOrderItem(first.orderId, 2100, "merge_a");
    await addOrderItem(second.orderId, 1500, "merge_b");
    const expectedTotals = calculateCheckTotals({ subtotalCents: 3600 });
    const merge = await call("POST", mergeUrl, {
      token: hostA,
      payload: { sourceTableId: TABLE.d02, targetTableId: TABLE.d01 },
    });
    expect(merge.statusCode, merge.body).toBe(200);
    expect(merge.json()).toMatchObject({
      sessionId: first.sessionId,
      sourceTableId: TABLE.d02,
      targetTableId: TABLE.d01,
      covers: 5,
      checkId: first.checkId,
      checkTotalCents: expectedTotals.totalCents,
    });

    const [targetSession] = await rows("select * from table_session where id = $1", [
      first.sessionId,
    ]);
    expect(targetSession).toMatchObject({ table_id: TABLE.d01, covers: 5, status: "open" });
    const [sourceSession] = await rows("select * from table_session where id = $1", [
      second.sessionId,
    ]);
    expect(sourceSession.status).toBe("merged");
    expect(sourceSession.closed_at).not.toBeNull();
    const openSessions = await rows(
      "select count(*)::int as count from table_session where table_id = any($1::text[]) and status = 'open'",
      [[TABLE.d01, TABLE.d02]],
    );
    expect(openSessions[0].count).toBe(1);
    const tableRows = Object.fromEntries(
      (
        await rows('select id, status from "table" where id = any($1::text[])', [
          [TABLE.d01, TABLE.d02],
        ])
      ).map((row) => [row.id, row.status]),
    );
    expect(tableRows[TABLE.d01]).toBe("seated");
    expect(tableRows[TABLE.d02]).toBe("dirty");

    const sourceCheck = await rows('select id from "check" where id = $1', [second.checkId]);
    expect(sourceCheck).toEqual([]);
    const sourceOrder = await rows('select id from "order" where id = $1', [second.orderId]);
    expect(sourceOrder).toEqual([]);
    const movedItems = await rows(
      "select id, order_id, price_cents from order_item where order_id = $1 order by id",
      [first.orderId],
    );
    expect(movedItems).toHaveLength(2);
    expect(movedItems.map((item) => item.price_cents)).toEqual([2100, 1500]);
    const [targetCheck] = await rows('select * from "check" where id = $1', [first.checkId]);
    expect(targetCheck).toMatchObject({
      status: "open",
      subtotal_cents: 3600,
      gst_cents: expectedTotals.gstCents,
      qst_cents: expectedTotals.qstCents,
      total_cents: expectedTotals.totalCents,
    });
    const mergeAudits = await rows(
      "select * from audit_event where action = 'table.session.merged' and entity_id = $1",
      [first.sessionId],
    );
    expect(mergeAudits).toHaveLength(1);
    expect(mergeAudits[0]).toMatchObject({ actor_id: USER_IDS.hostA, venue_id: VENUE_A1 });
    expect(mergeAudits[0].before).toMatchObject({
      sourceTableId: TABLE.d02,
      sourceCovers: 3,
      targetTableId: TABLE.d01,
      targetCovers: 2,
    });
    expect(mergeAudits[0].after).toMatchObject({
      covers: 5,
      checkId: first.checkId,
      checkTotalCents: expectedTotals.totalCents,
      movedItems: 1,
      movedOrders: 1,
      sourceSessionStatus: "merged",
      sourceTableStatus: "dirty",
    });
    const sourceEvent = await rows(
      "select * from table_state_event where table_id = $1 and to_state = 'dirty' order by occurred_at desc",
      [TABLE.d02],
    );
    expect(sourceEvent[0]).toMatchObject({
      from_state: "seated",
      to_state: "dirty",
      session_id: second.sessionId,
      actor_id: USER_IDS.hostA,
    });

    const board = (await call("GET", `/v1/venues/${VENUE_A1}/host-board`, { token: hostA })).json();
    const tables = Object.fromEntries(board.floors[0].tables.map((table) => [table.id, table]));
    expect(tables[TABLE.d01]).toMatchObject({
      status: "seated",
      session: { covers: 5, checkTotalCents: expectedTotals.totalCents },
    });
    expect(tables[TABLE.d02]).toMatchObject({ status: "dirty", session: null });
  });

  it("AT-FLOOR-13 blocks with reason and host/manager role, audits, explains, and unblocks", async () => {
    const hostA = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const serverA = await loginToken(EMAILS.serverA, PASSWORDS.serverA);
    const blockUrl = `/v1/venues/${VENUE_A1}/host-board/block`;

    const serverDenied = await call("POST", blockUrl, {
      token: serverA,
      payload: { tableId: TABLE.d05, blocked: true, reason: "Entretien" },
    });
    expect(serverDenied.statusCode).toBe(403);
    expect(serverDenied.json().code).toBe("forbidden");

    const noReason = await call("POST", blockUrl, {
      token: hostA,
      payload: { tableId: TABLE.d05, blocked: true },
    });
    expect(noReason.statusCode).toBe(422);
    const shortReason = await call("POST", blockUrl, {
      token: hostA,
      payload: { tableId: TABLE.d05, blocked: true, reason: "ab" },
    });
    expect(shortReason.statusCode).toBe(422);
    const [beforeBlock] = await rows('select status from "table" where id = $1', [TABLE.d05]);
    expect(beforeBlock.status).toBe("available");

    const blocked = await call("POST", blockUrl, {
      token: hostA,
      payload: { tableId: TABLE.d05, blocked: true, reason: "Réservée pour un événement" },
    });
    expect(blocked.statusCode, blocked.body).toBe(200);
    expect(blocked.json()).toMatchObject({
      tableId: TABLE.d05,
      blocked: true,
      status: "blocked",
      reason: "Réservée pour un événement",
    });
    const [blockedRow] = await rows('select status from "table" where id = $1', [TABLE.d05]);
    expect(blockedRow.status).toBe("blocked");
    const blockAudit = await rows(
      "select * from audit_event where action = 'table.blocked' and entity_id = $1",
      [TABLE.d05],
    );
    expect(blockAudit).toHaveLength(1);
    expect(blockAudit[0]).toMatchObject({ actor_id: USER_IDS.hostA, venue_id: VENUE_A1 });
    expect(blockAudit[0].after).toMatchObject({
      status: "blocked",
      reason: "Réservée pour un événement",
    });
    const blockEvent = await rows(
      "select * from table_state_event where table_id = $1 and to_state = 'blocked'",
      [TABLE.d05],
    );
    expect(blockEvent[0]).toMatchObject({
      from_state: "available",
      to_state: "blocked",
      reason: "Réservée pour un événement",
      actor_id: USER_IDS.hostA,
    });

    const board = (await call("GET", `/v1/venues/${VENUE_A1}/host-board`, { token: hostA })).json();
    const d05 = board.floors[0].tables.find((table) => table.id === TABLE.d05);
    expect(d05).toMatchObject({
      status: "blocked",
      blockReason: "Réservée pour un événement",
    });
    const seatBlocked = await call("POST", `/v1/venues/${VENUE_A1}/host-board/seat`, {
      token: hostA,
      payload: { tableId: TABLE.d05, covers: 2 },
    });
    expect(seatBlocked.statusCode).toBe(409);
    expect(seatBlocked.json().errors[0].code).toBe("table_blocked");

    const alreadyBlocked = await call("POST", blockUrl, {
      token: hostA,
      payload: { tableId: TABLE.d05, blocked: true, reason: "Toujours bloquée" },
    });
    expect(alreadyBlocked.statusCode).toBe(409);
    expect(alreadyBlocked.json().errors[0].code).toBe("table_already_blocked");

    const unblocked = await call("POST", blockUrl, {
      token: hostA,
      payload: { tableId: TABLE.d05, blocked: false },
    });
    expect(unblocked.statusCode, unblocked.body).toBe(200);
    expect(unblocked.json()).toMatchObject({
      tableId: TABLE.d05,
      blocked: false,
      status: "available",
    });
    const unblockAudit = await rows(
      "select * from audit_event where action = 'table.unblocked' and entity_id = $1",
      [TABLE.d05],
    );
    expect(unblockAudit).toHaveLength(1);
    expect(unblockAudit[0].before).toMatchObject({
      status: "blocked",
      reason: "Réservée pour un événement",
    });
    const seatAfterUnblock = await call("POST", `/v1/venues/${VENUE_A1}/host-board/seat`, {
      token: hostA,
      payload: { tableId: TABLE.d05, covers: 2 },
    });
    expect(seatAfterUnblock.statusCode, seatAfterUnblock.body).toBe(201);

    const blockSeated = await call("POST", blockUrl, {
      token: hostA,
      payload: { tableId: TABLE.d05, blocked: true, reason: "Impossible" },
    });
    expect(blockSeated.statusCode).toBe(409);
    expect(blockSeated.json().errors[0].code).toBe("table_has_open_session");
  });
});
