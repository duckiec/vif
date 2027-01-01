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
  TENANT_B,
  USER_IDS,
  VENUE_A1,
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
const CORS_ORIGIN = "https://app.vif.test";
const previousCors = process.env.VIF_CORS_ORIGINS;
let app;

async function call(method, url, options = {}) {
  const headers = { ...(options.headers ?? {}) };
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  return app.inject({
    method,
    url,
    ...(options.payload !== undefined ? { payload: options.payload } : {}),
    ...(options.remoteAddress ? { remoteAddress: options.remoteAddress } : {}),
    headers,
  });
}

async function login(email, password, remoteAddress = "198.51.100.1") {
  return call("POST", "/v1/auth/login", {
    payload: { email, password },
    remoteAddress,
  });
}

async function tokenFor(email, password, remoteAddress = "198.51.100.1") {
  const response = await login(email, password, remoteAddress);
  expect(response.statusCode, response.body).toBe(200);
  return response.json().token;
}

async function rows(sql, values = []) {
  return (await pool.query(sql, values)).rows;
}

const venueGetPaths = [
  `/v1/venues/${VENUE_A1}`,
  `/v1/venues/${VENUE_A1}/audit`,
  `/v1/venues/${VENUE_A1}/feature-flags`,
  `/v1/venues/${VENUE_A1}/floors`,
  `/v1/venues/${VENUE_A1}/host-board`,
  `/v1/venues/${VENUE_A1}/reservations`,
  `/v1/venues/${VENUE_A1}/reservations/metrics`,
  `/v1/venues/${VENUE_A1}/waitlist`,
  `/v1/venues/${VENUE_A1}/guests`,
  `/v1/venues/${VENUE_A1}/guests/duplicates`,
  `/v1/venues/${VENUE_A1}/menus`,
  `/v1/venues/${VENUE_A1}/menus/missing-menu`,
  `/v1/venues/${VENUE_A1}/ordering`,
  `/v1/venues/${VENUE_A1}/kds/tickets`,
  `/v1/venues/${VENUE_A1}/86`,
  `/v1/venues/${VENUE_A1}/checks/missing-check`,
  `/v1/venues/${VENUE_A1}/sync/status`,
  `/v1/venues/${VENUE_A1}/sync/conflicts`,
  `/v1/venues/${VENUE_A1}/sync/outbox`,
  `/v1/venues/${VENUE_A1}/integrations/lightspeed/status`,
  `/v1/venues/${VENUE_A1}/integrations/moneris/status`,
  `/v1/venues/${VENUE_A1}/integrations/notifications/status`,
  `/v1/venues/${VENUE_A1}/integrations/quickbooks/status`,
  `/v1/venues/${VENUE_A1}/close`,
  `/v1/venues/${VENUE_A1}/reports/summary`,
  `/v1/venues/${VENUE_A1}/reports/sales`,
  `/v1/venues/${VENUE_A1}/payments/context`,
  `/v1/venues/${VENUE_A1}/realtime/events`,
  `/v1/venues/${VENUE_A1}/realtime/presence`,
  `/v1/venues/${VENUE_A1}/training`,
];

beforeAll(async () => {
  process.env.VIF_CORS_ORIGINS = CORS_ORIGIN;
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
  if (previousCors === undefined) {
    delete process.env.VIF_CORS_ORIGINS;
  } else {
    process.env.VIF_CORS_ORIGINS = previousCors;
  }
});

describe("security hardening (STEP-029, requires `pnpm dev:infra`)", () => {
  it("sets API security headers and strict CORS allow-list/preflight responses", async () => {
    const health = await call("GET", "/health", {
      headers: { origin: CORS_ORIGIN },
      remoteAddress: "203.0.113.1",
    });
    expect(health.statusCode, health.body).toBe(200);
    expect(health.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(health.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(health.headers["x-content-type-options"]).toBe("nosniff");
    expect(health.headers["x-frame-options"]).toBe("DENY");
    expect(health.headers["referrer-policy"]).toBe("no-referrer");
    expect(health.headers["permissions-policy"]).toContain("camera=()");
    expect(health.headers["cross-origin-opener-policy"]).toBe("same-origin");
    expect(health.headers["access-control-allow-origin"]).toBe(CORS_ORIGIN);
    expect(health.headers["access-control-allow-credentials"]).toBe("true");
    expect(health.headers.vary).toContain("Origin");
    expect(health.headers["strict-transport-security"]).toBeUndefined();

    const evil = await call("GET", "/health", {
      headers: { origin: "https://evil.test" },
      remoteAddress: "203.0.113.1",
    });
    expect(evil.statusCode).toBe(200);
    expect(evil.headers["access-control-allow-origin"]).toBeUndefined();
    expect(evil.headers.vary).toBeUndefined();

    const preflight = await call("OPTIONS", "/v1/me", {
      headers: {
        origin: CORS_ORIGIN,
        "access-control-request-method": "GET",
        "access-control-request-headers": "authorization,content-type",
      },
      remoteAddress: "203.0.113.1",
    });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers["access-control-allow-origin"]).toBe(CORS_ORIGIN);
    expect(preflight.headers["access-control-allow-methods"]).toContain("POST");
    expect(preflight.headers["access-control-allow-headers"]).toContain("authorization");
    expect(preflight.headers["access-control-max-age"]).toBe("600");

    const deniedPreflight = await call("OPTIONS", "/v1/me", {
      headers: { origin: "https://evil.test", "access-control-request-method": "GET" },
      remoteAddress: "203.0.113.1",
    });
    expect(deniedPreflight.statusCode).toBe(403);
    expect(deniedPreflight.headers["access-control-allow-origin"]).toBeUndefined();

    const unauthenticated = await call("GET", "/v1/me", {
      headers: { origin: "https://evil.test" },
      remoteAddress: "203.0.113.2",
    });
    expect(unauthenticated.statusCode).toBe(401);
    expect(unauthenticated.headers["content-type"]).toContain("application/problem+json");
    expect(unauthenticated.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(unauthenticated.headers["x-trace-id"]).toEqual(expect.any(String));
    expect(unauthenticated.headers["x-ratelimit-limit"]).toBe("1000");
    expect(unauthenticated.headers["x-ratelimit-remaining"]).toBe("999");
  });

  it("rate limits login, public booking creation, and public exports with 429/Retry-After", async () => {
    // Auth endpoints get a stricter 100/min per-IP bucket (plus account lockout).
    const authIp = "203.0.113.20";
    for (let attempt = 1; attempt <= 100; attempt += 1) {
      const response = await call("POST", "/v1/auth/login", {
        payload: {},
        remoteAddress: authIp,
      });
      expect(response.statusCode, `auth attempt ${attempt}`).toBe(422);
    }
    const authLimited = await call("POST", "/v1/auth/login", {
      payload: {},
      remoteAddress: authIp,
    });
    expect(authLimited.statusCode).toBe(429);
    expect(authLimited.headers["content-type"]).toContain("application/problem+json");
    expect(authLimited.headers["retry-after"]).toEqual(expect.any(String));
    expect(Number(authLimited.headers["retry-after"])).toBeGreaterThan(0);
    expect(authLimited.headers["x-ratelimit-limit"]).toBe("100");
    expect(authLimited.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(authLimited.json()).toMatchObject({
      type: "https://vif.app/errors/rate_limited",
      code: "rate_limited",
      status: 429,
      title: "Too many requests",
      instance: "/v1/auth/login",
    });
    expect(authLimited.json().traceId).toEqual(expect.any(String));

    // Public booking creation is stricter (60/min) and independent of the global bucket.
    const publicIp = "203.0.113.30";
    for (let attempt = 1; attempt <= 60; attempt += 1) {
      const response = await call("POST", "/v1/public/venues/test-venue-a1/reservations", {
        payload: {},
        remoteAddress: publicIp,
      });
      expect(response.statusCode, `public attempt ${attempt}`).toBe(422);
    }
    const publicLimited = await call("POST", "/v1/public/venues/test-venue-a1/reservations", {
      payload: {},
      remoteAddress: publicIp,
    });
    expect(publicLimited.statusCode).toBe(429);
    expect(Number(publicLimited.headers["retry-after"])).toBeGreaterThan(0);
    expect(publicLimited.json().code).toBe("rate_limited");

    // Capability-token public exports get a 60/min per-IP bucket in the global hook.
    const exportIp = "203.0.113.40";
    for (let attempt = 1; attempt <= 60; attempt += 1) {
      const response = await call("GET", "/v1/public/guests/exports/invalid-token-1234567890", {
        remoteAddress: exportIp,
      });
      expect(response.statusCode, `export attempt ${attempt}`).toBe(404);
    }
    const exportLimited = await call("GET", "/v1/public/guests/exports/invalid-token-1234567890", {
      remoteAddress: exportIp,
    });
    expect(exportLimited.statusCode).toBe(429);
    expect(exportLimited.headers["retry-after"]).toEqual(expect.any(String));
    expect(exportLimited.json().code).toBe("rate_limited");
  });

  it("enforces the 1,000 requests/minute global per-IP limit", async () => {
    const ip = "203.0.113.10";
    for (let request = 1; request <= 1000; request += 1) {
      const response = await call("GET", "/v1/venues/missing-venue", {
        remoteAddress: ip,
      });
      expect(response.statusCode, `request ${request}`).toBe(401);
    }
    const limited = await call("GET", "/v1/venues/missing-venue", { remoteAddress: ip });
    expect(limited.statusCode).toBe(429);
    expect(limited.headers["retry-after"]).toEqual(expect.any(String));
    expect(Number(limited.headers["retry-after"])).toBeGreaterThan(0);
    expect(limited.headers["x-ratelimit-limit"]).toBe("1000");
    expect(limited.json()).toMatchObject({ code: "rate_limited", status: 429 });
    // Other clients remain unaffected by one IP's burst.
    const other = await call("GET", "/v1/venues/missing-venue", {
      remoteAddress: "203.0.113.11",
    });
    expect(other.statusCode).toBe(401);
  });

  it("enforces RBAC, tenant/venue isolation on every venue-scoped GET route, and audits denials", async () => {
    for (const path of venueGetPaths) {
      const unauth = await call("GET", path, { remoteAddress: "203.0.113.50" });
      expect(unauth.statusCode, `unauth GET ${path}`).toBe(401);
      expect(unauth.json().code).toBe("unauthorized");
    }

    const ownerBToken = await tokenFor(EMAILS.ownerB, PASSWORDS.ownerB, "203.0.113.51");
    for (const path of venueGetPaths) {
      const crossTenant = await call("GET", path, {
        token: ownerBToken,
        remoteAddress: "203.0.113.51",
      });
      expect(crossTenant.statusCode, `cross-tenant GET ${path}: ${crossTenant.body}`).toBe(403);
      expect(crossTenant.headers["content-type"]).toContain("application/problem+json");
      expect(crossTenant.json().code).toBe("forbidden");
      expect(crossTenant.body).not.toContain("Test Venue A1");
      expect(crossTenant.body).not.toContain("Test Tenant A");
    }
    const crossDenied = await rows(
      `select actor_id, after from audit_event
       where tenant_id = $1 and action = 'rbac.denied' and actor_id = $2`,
      [TENANT_B, USER_IDS.ownerB],
    );
    expect(crossDenied.length).toBeGreaterThanOrEqual(venueGetPaths.length);
    expect(crossDenied.some((row) => row.after?.action === "venue.access")).toBe(true);

    const ownerToken = await tokenFor(EMAILS.ownerA, PASSWORDS.ownerA, "203.0.113.52");
    const accountantToken = await tokenFor(
      EMAILS.accountantA,
      PASSWORDS.accountantA,
      "203.0.113.52",
    );
    const serverToken = await tokenFor(EMAILS.serverA, PASSWORDS.serverA, "203.0.113.52");
    const kitchenToken = await tokenFor(EMAILS.kitchenA, PASSWORDS.kitchenA, "203.0.113.52");
    const hostToken = await tokenFor(EMAILS.hostA, PASSWORDS.hostA, "203.0.113.52");

    // RBAC read cells: owner/manager/host/accountant audit log rules; host board read cells.
    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/audit`, { token: ownerToken })).statusCode,
    ).toBe(200);
    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/audit`, { token: accountantToken })).statusCode,
    ).toBe(200);
    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/audit`, { token: hostToken })).statusCode,
    ).toBe(403);
    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/audit`, { token: serverToken })).statusCode,
    ).toBe(403);
    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/host-board`, { token: hostToken })).statusCode,
    ).toBe(200);
    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/host-board`, { token: serverToken })).statusCode,
    ).toBe(200);
    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/host-board`, { token: kitchenToken })).statusCode,
    ).toBe(403);

    // A server cannot mutate venue settings; the denial is 403 + rbac.denied.
    const forbiddenMutation = await call("PATCH", `/v1/venues/${VENUE_A1}`, {
      token: serverToken,
      payload: { name: "Server takeover" },
    });
    expect(forbiddenMutation.statusCode).toBe(403);
    expect(forbiddenMutation.json().code).toBe("forbidden");
    const denied = await rows(
      `select actor_id, after from audit_event
       where tenant_id = $1 and action = 'rbac.denied' and actor_id = $2
       order by created_at desc limit 1`,
      [TENANT_A, USER_IDS.serverA],
    );
    expect(denied[0]).toMatchObject({ actor_id: USER_IDS.serverA });
    expect(denied[0].after).toMatchObject({ action: "edit_venue_settings" });
    expect((await rows("select name from venue where id = $1", [VENUE_A1]))[0].name).toBe(
      "Test Venue A1",
    );

    // Allowed privileged mutation: owner edits venue, audited with actor/trace.
    const updated = await call("PATCH", `/v1/venues/${VENUE_A1}`, {
      token: ownerToken,
      payload: { name: "Test Venue A1 Secure" },
    });
    expect(updated.statusCode, updated.body).toBe(200);
    expect(updated.json().name).toBe("Test Venue A1 Secure");
    const auditRow = (
      await rows(
        `select actor_id, before, after, trace_id from audit_event
         where tenant_id = $1 and action = 'venue.updated' order by created_at desc limit 1`,
        [TENANT_A],
      )
    )[0];
    expect(auditRow.actor_id).toBe(USER_IDS.ownerA);
    expect(auditRow.before).toMatchObject({ name: "Test Venue A1" });
    expect(auditRow.after).toMatchObject({ name: "Test Venue A1 Secure" });
    expect(auditRow.trace_id).toEqual(expect.any(String));
  });

  it("rejects mass assignment/injection/webhook forgery and keeps the audit log append-only and PII-free", async () => {
    const ownerToken = await tokenFor(EMAILS.ownerA, PASSWORDS.ownerA, "203.0.113.60");
    const hostToken = await tokenFor(EMAILS.hostA, PASSWORDS.hostA, "203.0.113.60");

    // Mass assignment: tenant/id fields in the body are stripped, never applied.
    const patched = await call("PATCH", `/v1/venues/${VENUE_A1}`, {
      token: ownerToken,
      payload: {
        name: "Secure Venue A1",
        tenantId: TENANT_B,
        id: "tst_ven_hijack",
      },
    });
    expect(patched.statusCode, patched.body).toBe(200);
    expect(patched.json()).toMatchObject({
      id: VENUE_A1,
      tenantId: TENANT_A,
      name: "Secure Venue A1",
    });
    const stored = (
      await rows("select id, tenant_id, name from venue where id = $1", [VENUE_A1])
    )[0];
    expect(stored).toEqual({ id: VENUE_A1, tenant_id: TENANT_A, name: "Secure Venue A1" });
    expect(await rows("select id from venue where id = 'tst_ven_hijack'")).toHaveLength(0);

    // SQL-injection-shaped login email is rejected by validation, never executed.
    const injectionLogin = await call("POST", "/v1/auth/login", {
      payload: {
        email: "owner-a@test.vif.example' OR '1'='1",
        password: "not-a-real-password",
      },
      remoteAddress: "203.0.113.61",
    });
    expect(injectionLogin.statusCode).toBe(422);
    expect(injectionLogin.json().code).toBe("validation");

    // Parameterized guest search handles hostile input without a 500 or data leak.
    const injectionSearch = await call(
      "GET",
      `/v1/venues/${VENUE_A1}/guests?q=${encodeURIComponent("' OR 1=1 --")}`,
      { token: hostToken },
    );
    expect(injectionSearch.statusCode, injectionSearch.body).toBe(200);
    expect(Array.isArray(injectionSearch.json().guests)).toBe(true);

    // Webhook forgery fails closed with 401 before touching state.
    const forgedWebhook = await call("POST", "/v1/webhooks/moneris", {
      payload: { id: "evt_forged", type: "payment.created", venueId: VENUE_A1 },
      headers: { "x-moneris-signature": "deadbeef" },
      remoteAddress: "203.0.113.62",
    });
    expect(forgedWebhook.statusCode).toBe(401);
    expect(forgedWebhook.json().code).toBe("unauthorized");
    const forgedLightspeed = await call("POST", "/v1/webhooks/lightspeed", {
      payload: { id: "evt_forged", type: "sale.created", venueId: VENUE_A1 },
      headers: { "x-lightspeed-signature": "deadbeef" },
      remoteAddress: "203.0.113.62",
    });
    expect(forgedLightspeed.statusCode).toBe(401);

    // Audit log grants stay append-only for the runtime role.
    const grants = await rows(
      `select privilege_type from information_schema.role_table_grants
       where grantee = 'vif_app' and table_name = 'audit_event'
       order by privilege_type`,
    );
    expect(grants.map((row) => row.privilege_type)).toEqual(["INSERT", "SELECT"]);

    // Passwords never reach the audit log; login/logout are audited with ip/trace.
    const sentinel = "Sentinel-Wrong-Password-029!";
    const wrong = await call("POST", "/v1/auth/login", {
      payload: { email: EMAILS.hostA, password: sentinel },
      remoteAddress: "203.0.113.63",
    });
    expect(wrong.statusCode).toBe(401);
    const logout = await call("POST", "/v1/auth/logout", { token: ownerToken });
    expect(logout.statusCode).toBe(200);
    const audit = await rows(
      "select action, actor_id, ip, trace_id, before, after from audit_event where tenant_id = $1",
      [TENANT_A],
    );
    expect(audit.some((row) => row.action === "auth.login")).toBe(true);
    expect(audit.some((row) => row.action === "auth.logout")).toBe(true);
    const loginAudit = audit.find((row) => row.action === "auth.login");
    expect(loginAudit.ip).toEqual(expect.any(String));
    expect(loginAudit.trace_id).toEqual(expect.any(String));
    expect(JSON.stringify(audit)).not.toContain(sentinel);
    expect(JSON.stringify(audit)).not.toContain(PASSWORDS.ownerA);
  });
});
