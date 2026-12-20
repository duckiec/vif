import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, loadRootEnv } from "../../apps/api/dist/index.js";
import {
  createDb,
  createPool,
  resolveDatabaseConfig,
  runMigrations,
  withAppTransaction,
} from "../../packages/db/dist/index.js";
import {
  cleanupFixtures,
  EMAILS,
  installFixtures,
  PASSWORDS,
  TENANT_A,
  TENANT_B,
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

async function seedFlags() {
  await pool.query(
    `insert into feature_flag (id, tenant_id, key, enabled, rules) values
       ('flag_t_a_training', $1, 'training_mode', false, '{"venues":{"tst_ven_a1":true}}'),
       ('flag_t_a_booking', $1, 'public_booking', true, '{}'),
       ('flag_t_b_booking', $2, 'public_booking', false, '{}'),
       ('flag_t_b_delivery', $2, 'delivery', true, '{}')`,
    [TENANT_A, TENANT_B],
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
  await seedFlags();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("feature flags (STEP-006, requires `pnpm dev:infra`)", () => {
  it("evaluates tenant flags with venue overrides and never leaks another tenant's keys", async () => {
    const ownerA = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);

    const venueA1 = await call("GET", `/v1/venues/${VENUE_A1}/feature-flags`, { token: ownerA });
    expect(venueA1.statusCode, venueA1.body).toBe(200);
    expect(venueA1.json()).toEqual({
      venueId: VENUE_A1,
      flags: { public_booking: true, training_mode: true },
    });

    const venueA2 = await call("GET", `/v1/venues/tst_ven_a2/feature-flags`, { token: ownerA });
    expect(venueA2.statusCode, venueA2.body).toBe(200);
    expect(venueA2.json()).toEqual({
      venueId: "tst_ven_a2",
      flags: { public_booking: true, training_mode: false },
    });

    const ownerB = await loginToken(EMAILS.ownerB, PASSWORDS.ownerB);
    const venueB1 = await call("GET", `/v1/venues/${VENUE_B1}/feature-flags`, { token: ownerB });
    expect(venueB1.statusCode, venueB1.body).toBe(200);
    expect(venueB1.json()).toEqual({
      venueId: VENUE_B1,
      flags: { delivery: true, public_booking: false },
    });
  });

  it("requires authentication and venue access", async () => {
    const anonymous = await call("GET", `/v1/venues/${VENUE_A1}/feature-flags`);
    expect(anonymous.statusCode).toBe(401);
    expect(anonymous.json().code).toBe("unauthorized");

    const ownerA = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const crossTenant = await call("GET", `/v1/venues/${VENUE_B1}/feature-flags`, {
      token: ownerA,
    });
    expect(crossTenant.statusCode).toBe(403);
    expect(crossTenant.json().code).toBe("forbidden");

    const ownerB = await loginToken(EMAILS.ownerB, PASSWORDS.ownerB);
    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/feature-flags`, { token: ownerB })).statusCode,
    ).toBe(403);
  });

  it("enforces tenant isolation on feature_flag at the database layer", async () => {
    const rows = await withAppTransaction(pool, { tenantId: TENANT_A }, async (client) => {
      const result = await client.query("select id, tenant_id from feature_flag order by id");
      return result.rows;
    });
    expect(rows.map((row) => row.id)).toEqual(["flag_t_a_booking", "flag_t_a_training"]);
    expect(rows.every((row) => row.tenant_id === TENANT_A)).toBe(true);

    await expect(
      withAppTransaction(pool, { tenantId: TENANT_A }, (client) =>
        client.query(
          "insert into feature_flag (id, tenant_id, key, enabled) values ('flag_t_evil', $1, 'evil', true)",
          [TENANT_B],
        ),
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });
});
