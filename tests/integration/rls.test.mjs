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
  USER_IDS,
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

async function seedTenantRows() {
  await pool.query(
    `insert into audit_event (id, tenant_id, venue_id, actor_id, action, entity, entity_id, after)
     values
       ('aud_t_rls_a', $1, $2, $4, 'test.event.a', 'venue', $2, '{"seed":"a"}'),
       ('aud_t_rls_b', $3, $5, $6, 'test.event.b', 'venue', $5, '{"seed":"b"}')`,
    [TENANT_A, VENUE_A1, TENANT_B, USER_IDS.ownerA, VENUE_B1, USER_IDS.ownerB],
  );
  await pool.query(
    `insert into auth_session (id, user_id, tenant_id, expires_at)
     values
       ('ses_t_rls_a', $1, $2, now() + interval '1 hour'),
       ('ses_t_rls_b', $3, $4, now() + interval '1 hour')`,
    [USER_IDS.ownerA, TENANT_A, USER_IDS.ownerB, TENANT_B],
  );
  await pool.query(
    `insert into invite (id, tenant_id, venue_id, email, name, role, token_hash, expires_at)
     values
       ('inv_t_rls_a', $1, $2, 'invite-a@test.vif.example', 'Invite A', 'host', 'hash_t_rls_a', now() + interval '1 day'),
       ('inv_t_rls_b', $3, $4, 'invite-b@test.vif.example', 'Invite B', 'host', 'hash_t_rls_b', now() + interval '1 day')`,
    [TENANT_A, VENUE_A1, TENANT_B, VENUE_B1],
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
  await seedTenantRows();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("RLS tenant isolation (STEP-005, requires `pnpm dev:infra`)", () => {
  it("scopes every tenant table to app.tenant_id even without a WHERE clause", async () => {
    const result = await withAppTransaction(pool, { tenantId: TENANT_A }, async (client) => {
      const tenants = await client.query("select id from tenant");
      const venues = await client.query("select id, tenant_id from venue");
      const memberships = await client.query("select id, tenant_id from membership");
      const invites = await client.query("select id, tenant_id from invite");
      const sessions = await client.query("select id, tenant_id from auth_session");
      const audits = await client.query("select id, tenant_id from audit_event");
      return {
        tenants: tenants.rows,
        venues: venues.rows,
        memberships: memberships.rows,
        invites: invites.rows,
        sessions: sessions.rows,
        audits: audits.rows,
      };
    });

    expect(result.tenants.map((row) => row.id)).toEqual([TENANT_A]);
    expect(result.venues.map((row) => row.id).sort()).toEqual([
      "tst_ven_a1",
      "tst_ven_a2",
      "tst_ven_a3",
    ]);
    expect(result.venues.every((row) => row.tenant_id === TENANT_A)).toBe(true);
    expect(result.memberships.length).toBeGreaterThan(0);
    expect(result.memberships.every((row) => row.tenant_id === TENANT_A)).toBe(true);
    expect(result.memberships.some((row) => row.id === "mem_t_owner_b")).toBe(false);
    expect(result.invites.map((row) => row.id)).toEqual(["inv_t_rls_a"]);
    expect(result.sessions.map((row) => row.id)).toEqual(["ses_t_rls_a"]);
    expect(result.audits.map((row) => row.id)).toEqual(["aud_t_rls_a"]);
  });

  it("blocks cross-tenant inserts and makes cross-tenant updates/deletes affect zero rows", async () => {
    await expect(
      withAppTransaction(pool, { tenantId: TENANT_A }, (client) =>
        client.query(
          "insert into venue (id, tenant_id, name) values ('tst_ven_evil', $1, 'Evil')",
          [TENANT_B],
        ),
      ),
    ).rejects.toMatchObject({ code: "42501" });

    const results = await withAppTransaction(pool, { tenantId: TENANT_A }, async (client) => {
      const update = await client.query("update venue set name = 'Pwned' where id = $1", [
        VENUE_B1,
      ]);
      const remove = await client.query("delete from membership where id = 'mem_t_owner_b'");
      const inviteUpdate = await client.query(
        "update invite set accepted_at = now() where id = 'inv_t_rls_b'",
      );
      return {
        update: update.rowCount,
        remove: remove.rowCount,
        inviteUpdate: inviteUpdate.rowCount,
      };
    });
    expect(results).toEqual({ update: 0, remove: 0, inviteUpdate: 0 });

    const venueB = await pool.query("select name from venue where id = $1", [VENUE_B1]);
    expect(venueB.rows[0].name).toBe("Test Venue B1");
    const ownerB = await pool.query("select role from membership where id = 'mem_t_owner_b'");
    expect(ownerB.rows[0].role).toBe("owner");

    const crossInsert = await withAppTransaction(pool, { tenantId: TENANT_A }, (client) =>
      client.query(
        "insert into membership (id, user_id, tenant_id, venue_id, role) values ('mem_t_evil', $1, $2, null, 'owner')",
        [USER_IDS.hostA, TENANT_B],
      ),
    ).catch((error) => error);
    expect(crossInsert.code).toBe("42501");
  });

  it("fails closed with zero rows when no tenant context is set", async () => {
    const counts = await withAppTransaction(pool, {}, async (client) => {
      const tenants = await client.query("select id from tenant");
      const venues = await client.query("select id from venue");
      const memberships = await client.query("select id from membership");
      const invites = await client.query("select id from invite");
      const audits = await client.query("select id from audit_event");
      return {
        tenants: tenants.rows.length,
        venues: venues.rows.length,
        memberships: memberships.rows.length,
        invites: invites.rows.length,
        audits: audits.rows.length,
      };
    });
    expect(counts).toEqual({ tenants: 0, venues: 0, memberships: 0, invites: 0, audits: 0 });
  });

  it("keeps audit_event append-only for the application role (INSERT/SELECT only)", async () => {
    const appended = await withAppTransaction(pool, { tenantId: TENANT_A }, async (client) => {
      await client.query(
        `insert into audit_event (id, tenant_id, action, entity)
         values ('aud_t_rls_new', $1, 'test.appended', 'test')`,
        [TENANT_A],
      );
      const select = await client.query("select id from audit_event order by id");
      return select.rows.map((row) => row.id);
    });
    expect(appended).toContain("aud_t_rls_new");
    expect(appended).not.toContain("aud_t_rls_b");

    await expect(
      withAppTransaction(pool, { tenantId: TENANT_A }, (client) =>
        client.query("update audit_event set action = 'tampered' where id = 'aud_t_rls_a'"),
      ),
    ).rejects.toMatchObject({ code: "42501" });

    await expect(
      withAppTransaction(pool, { tenantId: TENANT_A }, (client) =>
        client.query("delete from audit_event where id = 'aud_t_rls_a'"),
      ),
    ).rejects.toMatchObject({ code: "42501" });

    const unchanged = await pool.query("select action from audit_event where id = 'aud_t_rls_a'");
    expect(unchanged.rows[0].action).toBe("test.event.a");
  });

  it("lets a user discover only their own memberships across tenants (login), never other tenants' rows", async () => {
    const rows = await withAppTransaction(
      pool,
      { tenantId: TENANT_B, userId: USER_IDS.multiTenant },
      async (client) => {
        const result = await client.query(
          "select id, tenant_id, user_id from membership order by id",
        );
        return result.rows;
      },
    );
    const ids = rows.map((row) => row.id);
    // Own membership in tenant A is visible for login; other tenant B rows are visible via tenant context.
    expect(ids).toContain("mem_t_cross_a");
    expect(ids).toContain("mem_t_cross_b");
    expect(ids).toContain("mem_t_owner_b");
    expect(ids).not.toContain("mem_t_host_a");
    expect(ids).not.toContain("mem_t_server_a");
    expect(ids).not.toContain("mem_t_owner_a");
  });

  it("AT-AUTH-06 user A cannot read or write tenant B resources by ID through the API", async () => {
    const tokenA = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const tokenB = await loginToken(EMAILS.ownerB, PASSWORDS.ownerB);

    const attempts = [
      ["GET", `/v1/venues/${VENUE_B1}`, undefined],
      ["PATCH", `/v1/venues/${VENUE_B1}`, { name: "Taken over" }],
      ["GET", `/v1/venues/${VENUE_B1}/audit`, undefined],
      ["GET", `/v1/tenants/${TENANT_B}/venues`, undefined],
      ["GET", `/v1/tenants/${TENANT_B}/staff`, undefined],
      [
        "POST",
        `/v1/tenants/${TENANT_B}/invites`,
        { email: "intruder@test.vif.example", name: "Intruder", role: "host" },
      ],
      ["PATCH", `/v1/tenants/${TENANT_B}/memberships/mem_t_owner_b`, { role: "host" }],
    ];
    for (const [method, url, payload] of attempts) {
      const response = await call(method, url, {
        token: tokenA,
        ...(payload !== undefined ? { payload } : {}),
      });
      expect(response.statusCode, `${method} ${url}`).toBe(403);
      expect(response.headers["content-type"]).toContain("application/problem+json");
      expect(response.json().code).toBe("forbidden");
      expect(JSON.stringify(response.json())).not.toContain("Test Venue B1");
    }

    const venueB = await pool.query("select name, tenant_id from venue where id = $1", [VENUE_B1]);
    expect(venueB.rows[0]).toEqual({ name: "Test Venue B1", tenant_id: TENANT_B });
    const ownerB = await pool.query("select role from membership where id = 'mem_t_owner_b'");
    expect(ownerB.rows[0].role).toBe("owner");
    const intruder = await pool.query(
      "select id from app_user where email = 'intruder@test.vif.example'",
    );
    expect(intruder.rows).toHaveLength(0);

    // Denials by owner A are recorded in tenant A's audit trail, not tenant B's.
    const auditB = await pool.query(
      "select count(*)::int as count from audit_event where tenant_id = $1 and actor_id = $2",
      [TENANT_B, USER_IDS.ownerA],
    );
    expect(auditB.rows[0].count).toBe(0);

    const staffB = await call("GET", `/v1/tenants/${TENANT_B}/staff`, { token: tokenB });
    expect(staffB.statusCode).toBe(200);
    expect(
      staffB
        .json()
        .map((member) => member.email)
        .sort(),
    ).toEqual([EMAILS.multiTenant, EMAILS.ownerB]);
    expect(staffB.body).not.toContain(EMAILS.ownerA);
    expect(staffB.body).not.toContain(EMAILS.hostA);

    const venueBRead = await call("GET", `/v1/venues/${VENUE_B1}`, { token: tokenB });
    expect(venueBRead.statusCode).toBe(200);
    expect(venueBRead.json().name).toBe("Test Venue B1");

    const auditBRead = await call("GET", `/v1/venues/${VENUE_B1}/audit`, { token: tokenB });
    expect(auditBRead.statusCode).toBe(200);
    const actions = auditBRead.json().map((event) => event.action);
    expect(actions).toContain("test.event.b");
    expect(actions).not.toContain("test.event.a");
    expect(actions).not.toContain("venue.updated");
  });
});
