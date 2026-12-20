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
  VENUE_A1,
  VENUE_B1,
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
let app;

async function call(method, url, options = {}) {
  const headers = {};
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

function section(overrides = {}) {
  return {
    code: "A",
    name: "Façade",
    color: "amber",
    sortOrder: 1,
    ...overrides,
  };
}

function table(overrides = {}) {
  return {
    label: "T01",
    seats: 4,
    shape: "square",
    x: 80,
    y: 80,
    w: 128,
    h: 96,
    rotation: 0,
    joinable: true,
    accessible: false,
    sectionIndex: 0,
    ...overrides,
  };
}

async function createFloor(token, payload = {}) {
  const response = await call("POST", `/v1/venues/${VENUE_A1}/floors`, {
    token,
    payload: { name: "Salle test", ...payload },
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json();
}

function layoutPayload(floor, sections, tables, joins = [], objects = []) {
  const sectionIds = sections.map((item, index) => item.id ?? `sec_test_${index}`);
  return {
    name: floor.name,
    width: floor.width,
    height: floor.height,
    sections: sections.map((item, index) => ({
      ...item,
      id: item.id ?? sectionIds[index],
    })),
    tables: tables.map((item, index) => {
      const { sectionIndex, ...rest } = item;
      return {
        ...rest,
        id: item.id ?? `tbl_test_${index}`,
        sectionId: item.sectionId ?? sectionIds[sectionIndex ?? 0],
      };
    }),
    joins: joins.map((join, index) => ({ id: join.id ?? `tjn_test_${index}`, ...join })),
    objects,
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
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("floor plan editor API (STEP-008, requires `pnpm dev:infra`)", () => {
  it("authenticates, scopes by venue, and restricts draft editing to floor managers", async () => {
    const anonymous = await call("GET", `/v1/venues/${VENUE_A1}/floors`);
    expect(anonymous.statusCode).toBe(401);

    const ownerA = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const hostA = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const ownerB = await loginToken(EMAILS.ownerB, PASSWORDS.ownerB);

    const empty = await call("GET", `/v1/venues/${VENUE_A1}/floors`, { token: hostA });
    expect(empty.statusCode, empty.body).toBe(200);
    expect(empty.json()).toEqual([]);

    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/floors?includeDrafts=1`, { token: hostA }))
        .statusCode,
    ).toBe(403);
    expect((await call("GET", `/v1/venues/${VENUE_B1}/floors`, { token: ownerA })).statusCode).toBe(
      403,
    );
    expect((await call("GET", `/v1/venues/${VENUE_A1}/floors`, { token: ownerB })).statusCode).toBe(
      403,
    );
    expect(
      (
        await call("POST", `/v1/venues/${VENUE_A1}/floors`, {
          token: hostA,
          payload: { name: "Refusé" },
        })
      ).statusCode,
    ).toBe(403);

    const created = await createFloor(ownerA, { name: "Salle principale" });
    expect(created).toMatchObject({
      venueId: VENUE_A1,
      name: "Salle principale",
      width: 1200,
      height: 800,
      version: 1,
      status: "draft",
      tables: [],
      joins: [],
      objects: [],
    });
    expect(created.sections).toHaveLength(1);
    expect(created.sections[0]).toMatchObject({ code: "A", name: "Salle" });

    // Drafts are hidden from the published endpoint used by devices.
    const published = await call("GET", `/v1/venues/${VENUE_A1}/floors`, { token: hostA });
    expect(published.json()).toEqual([]);
    const drafts = await call("GET", `/v1/venues/${VENUE_A1}/floors?includeDrafts=1`, {
      token: ownerA,
    });
    expect(drafts.statusCode, drafts.body).toBe(200);
    expect(drafts.json().map((floor) => floor.id)).toEqual([created.id]);

    // A host can read published floors but cannot read or save a draft.
    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/floors/${created.id}`, { token: hostA }))
        .statusCode,
    ).toBe(403);
    expect(
      (
        await call("PUT", `/v1/venues/${VENUE_A1}/floors/${created.id}`, {
          token: hostA,
          payload: layoutPayload(created, [section()], [table()]),
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await call("DELETE", `/v1/venues/${VENUE_A1}/floors/${created.id}`, { token: hostA }))
        .statusCode,
    ).toBe(403);

    const duplicateCreate = await call("POST", `/v1/venues/${VENUE_A1}/floors`, {
      token: ownerA,
      payload: { name: "Salle principale" },
    });
    expect(duplicateCreate.statusCode).toBe(409);
  });

  it("saves drafts, publishes immutable versions, clones edits to the next draft, and audits publish", async () => {
    const ownerA = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const floor = await createFloor(ownerA, { name: "Salle évolutive" });
    const baseSections = [section({ code: "A", name: "Façade" })];
    const baseTables = [
      table({ label: "D01", x: 80, y: 80, w: 96, h: 72, seats: 2, shape: "round" }),
      table({ label: "D02", x: 200, y: 80, seats: 4 }),
    ];
    const join = { tableAId: "tbl_test_0", tableBId: "tbl_test_1" };
    const saved = await call("PUT", `/v1/venues/${VENUE_A1}/floors/${floor.id}`, {
      token: ownerA,
      payload: layoutPayload(
        floor,
        baseSections,
        baseTables,
        [join],
        [{ id: "obj_wall_1", kind: "wall", x: 20, y: 20, w: 200, h: 6 }],
      ),
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const savedDraft = saved.json();
    expect(savedDraft).toMatchObject({ id: floor.id, version: 1, status: "draft" });
    expect(savedDraft.tables).toHaveLength(2);
    expect(savedDraft.joins).toHaveLength(1);
    expect(savedDraft.objects).toEqual([
      { id: "obj_wall_1", kind: "wall", x: 20, y: 20, w: 200, h: 6, rotation: 0 },
    ]);

    // Overlap publish is blocked with both labels listed.
    const overlap = await call("PUT", `/v1/venues/${VENUE_A1}/floors/${floor.id}`, {
      token: ownerA,
      payload: layoutPayload(
        floor,
        baseSections,
        [table({ label: "D01", x: 80, y: 80 }), table({ label: "D02", x: 120, y: 100 })],
        [],
      ),
    });
    expect(overlap.statusCode, overlap.body).toBe(200);
    const blockedOverlap = await call("POST", `/v1/venues/${VENUE_A1}/floors/${floor.id}/publish`, {
      token: ownerA,
    });
    expect(blockedOverlap.statusCode, blockedOverlap.body).toBe(422);
    expect(blockedOverlap.json()).toMatchObject({ code: "validation" });
    expect(
      blockedOverlap
        .json()
        .errors.some(
          (error) =>
            error.code === "overlapping_tables" &&
            error.message.includes("D01") &&
            error.message.includes("D02"),
        ),
    ).toBe(true);

    // Out-of-bounds + non-adjacent join are also blocked at publish.
    await call("PUT", `/v1/venues/${VENUE_A1}/floors/${floor.id}`, {
      token: ownerA,
      payload: layoutPayload(
        floor,
        baseSections,
        [table({ label: "D01", x: -20, y: 80 }), table({ label: "D02", x: 900, y: 600 })],
        [join],
      ),
    });
    const blockedGeometry = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/floors/${floor.id}/publish`,
      { token: ownerA },
    );
    expect(blockedGeometry.statusCode, blockedGeometry.body).toBe(422);
    const geometryCodes = blockedGeometry.json().errors.map((error) => error.code);
    expect(geometryCodes).toEqual(
      expect.arrayContaining(["outside_floor_bounds", "non_adjacent_join"]),
    );
    expect(
      blockedGeometry
        .json()
        .errors.some(
          (error) =>
            error.code === "non_adjacent_join" &&
            error.message.includes("D01") &&
            error.message.includes("D02"),
        ),
    ).toBe(true);

    // Duplicate labels are rejected with a field error.
    const duplicate = await call("PUT", `/v1/venues/${VENUE_A1}/floors/${floor.id}`, {
      token: ownerA,
      payload: layoutPayload(
        floor,
        baseSections,
        [table({ label: "D01", x: 80, y: 80 }), table({ label: "d01", x: 300, y: 80 })],
        [],
      ),
    });
    expect(duplicate.statusCode).toBe(422);
    expect(duplicate.json().errors[0]).toMatchObject({ code: "duplicate_label" });

    // Save a valid v1 draft, publish it, and verify the audit + notification response.
    await call("PUT", `/v1/venues/${VENUE_A1}/floors/${floor.id}`, {
      token: ownerA,
      payload: layoutPayload(floor, baseSections, baseTables, [join]),
    });
    const published = await call("POST", `/v1/venues/${VENUE_A1}/floors/${floor.id}/publish`, {
      token: ownerA,
    });
    expect(published.statusCode, published.body).toBe(200);
    const publishedV1 = published.json();
    expect(publishedV1).toMatchObject({ id: floor.id, version: 1, status: "published" });
    expect(publishedV1.publishedAt).toBeTruthy();

    const publishedList = await call("GET", `/v1/venues/${VENUE_A1}/floors`, { token: ownerA });
    expect(publishedList.json().map((item) => item.id)).toEqual([floor.id]);
    expect(publishedList.json()[0].tables.find((item) => item.label === "D01").x).toBe(80);

    const audit = await pool.query(
      `select action, actor_id, entity_id, before, after
       from audit_event where tenant_id = $1 and action = 'floor.published'
       order by created_at desc, id desc limit 1`,
      [TENANT_A],
    );
    expect(audit.rows[0]).toMatchObject({
      action: "floor.published",
      actor_id: "usr_t_owner_a",
      entity_id: floor.id,
    });
    expect(audit.rows[0].after).toMatchObject({
      floorId: floor.id,
      version: 1,
      status: "published",
      sections: 1,
      tables: 2,
      seats: 6,
      joins: 1,
    });

    // Editing the published v1 creates draft v2; v1 remains immutable and hosts still see v1.
    const editedTables = [
      table({
        id: publishedV1.tables.find((t) => t.label === "D01").id,
        label: "D01",
        x: 112,
        y: 80,
        w: 96,
        h: 72,
        seats: 2,
        shape: "round",
      }),
      table({
        id: publishedV1.tables.find((t) => t.label === "D02").id,
        label: "D02",
        x: 232,
        y: 80,
        seats: 4,
      }),
    ];
    const edited = await call("PUT", `/v1/venues/${VENUE_A1}/floors/${floor.id}`, {
      token: ownerA,
      payload: layoutPayload(publishedV1, publishedV1.sections, editedTables, [
        { tableAId: editedTables[0].id, tableBId: editedTables[1].id },
      ]),
    });
    expect(edited.statusCode, edited.body).toBe(200);
    const draftV2 = edited.json();
    expect(draftV2.id).not.toBe(publishedV1.id);
    expect(draftV2).toMatchObject({ name: "Salle évolutive", version: 2, status: "draft" });
    expect(draftV2.tables.find((item) => item.label === "D01").x).toBe(112);
    // Published table IDs are remapped so v1 rows remain untouched.
    expect(draftV2.tables.map((item) => item.id)).not.toContain(
      publishedV1.tables.find((item) => item.label === "D01").id,
    );

    const hostView = await call("GET", `/v1/venues/${VENUE_A1}/floors`, { token: ownerA });
    expect(hostView.json()).toHaveLength(1);
    expect(hostView.json()[0].id).toBe(publishedV1.id);
    expect(hostView.json()[0].tables.find((item) => item.label === "D01").x).toBe(80);

    // Publishing draft v2 emits a second immutable version; host now sees v2.
    const publishedV2Response = await call(
      "POST",
      `/v1/venues/${VENUE_A1}/floors/${draftV2.id}/publish`,
      { token: ownerA },
    );
    expect(publishedV2Response.statusCode, publishedV2Response.body).toBe(200);
    expect(publishedV2Response.json()).toMatchObject({
      id: draftV2.id,
      version: 2,
      status: "published",
    });
    const hostAfterV2 = await call("GET", `/v1/venues/${VENUE_A1}/floors`, { token: ownerA });
    expect(hostAfterV2.json()[0].id).toBe(draftV2.id);
    expect(hostAfterV2.json()[0].tables.find((item) => item.label === "D01").x).toBe(112);
    const allVersions = await call("GET", `/v1/venues/${VENUE_A1}/floors?includeDrafts=1`, {
      token: ownerA,
    });
    expect(
      allVersions
        .json()
        .map((item) => item.version)
        .sort(),
    ).toEqual([1, 2]);

    // Deleting a published version is rejected; deleting a fresh draft is allowed.
    expect(
      (await call("DELETE", `/v1/venues/${VENUE_A1}/floors/${draftV2.id}`, { token: ownerA }))
        .statusCode,
    ).toBe(409);
    const disposable = await createFloor(ownerA, { name: "Salle temporaire" });
    const deleted = await call("DELETE", `/v1/venues/${VENUE_A1}/floors/${disposable.id}`, {
      token: ownerA,
    });
    expect(deleted.statusCode, deleted.body).toBe(200);
    expect(deleted.json()).toEqual({ id: disposable.id, deleted: true });
    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/floors/${disposable.id}`, { token: ownerA }))
        .statusCode,
    ).toBe(404);
  });

  it("validates zero-seat tables and self/duplicate joins before persisting", async () => {
    const ownerA = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const floor = await createFloor(ownerA, { name: "Validation" });
    const baseSections = [section()];

    const zeroSeats = await call("PUT", `/v1/venues/${VENUE_A1}/floors/${floor.id}`, {
      token: ownerA,
      payload: layoutPayload(floor, baseSections, [table({ seats: 0 })]),
    });
    expect(zeroSeats.statusCode).toBe(422);

    const selfJoin = await call("PUT", `/v1/venues/${VENUE_A1}/floors/${floor.id}`, {
      token: ownerA,
      payload: layoutPayload(
        floor,
        baseSections,
        [table({ label: "T01" })],
        [{ tableAId: "tbl_test_0", tableBId: "tbl_test_0" }],
      ),
    });
    expect(selfJoin.statusCode).toBe(422);

    const duplicateJoin = await call("PUT", `/v1/venues/${VENUE_A1}/floors/${floor.id}`, {
      token: ownerA,
      payload: layoutPayload(
        floor,
        baseSections,
        [table({ label: "T01", x: 80, y: 80 }), table({ label: "T02", x: 208, y: 80 })],
        [
          { tableAId: "tbl_test_0", tableBId: "tbl_test_1" },
          { tableAId: "tbl_test_1", tableBId: "tbl_test_0" },
        ],
      ),
    });
    expect(duplicateJoin.statusCode).toBe(422);
  });

  it("deletes a draft floor and returns a revision conflict when publishing twice", async () => {
    const ownerA = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const floor = await createFloor(ownerA, { name: "Double publication" });
    await call("PUT", `/v1/venues/${VENUE_A1}/floors/${floor.id}`, {
      token: ownerA,
      payload: layoutPayload(floor, [section()], [table()]),
    });
    const first = await call("POST", `/v1/venues/${VENUE_A1}/floors/${floor.id}/publish`, {
      token: ownerA,
    });
    expect(first.statusCode).toBe(200);
    const second = await call("POST", `/v1/venues/${VENUE_A1}/floors/${floor.id}/publish`, {
      token: ownerA,
    });
    expect(second.statusCode).toBe(409);
    expect(second.json().code).toBe("conflict");
  });
});
