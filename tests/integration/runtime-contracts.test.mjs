import { io as ioClient } from "socket.io-client";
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
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const db = createDb(pool);

const envKeys = [
  "VIF_TRUST_PROXY",
  "VIF_COOKIE_NAME",
  "VIF_COOKIE_DOMAIN",
  "VIF_COOKIE_SECURE",
  "VIF_PUBLIC_WEB_URL",
  "VIF_PUBLIC_API_URL",
  "VIF_PUBLIC_KDS_URL",
  "VIF_CORS_ORIGINS",
  "VIF_ENV",
  "VIF_RELEASE",
];
const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
let app;
let baseUrl;
let socket;

function restoreEnv() {
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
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
    ...(options.remoteAddress ? { remoteAddress: options.remoteAddress } : {}),
    headers,
  });
}

async function login(email = EMAILS.ownerA, password = PASSWORDS.ownerA, headers = {}) {
  return call("POST", "/v1/auth/login", {
    payload: { email, password },
    headers,
    remoteAddress: "198.51.100.10",
  });
}

function waitFor(socketInstance, event, timeoutMs = 8_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}.`)), timeoutMs);
    socketInstance.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

beforeAll(async () => {
  process.env.VIF_TRUST_PROXY = "true";
  process.env.VIF_COOKIE_NAME = "vif_test_session";
  process.env.VIF_COOKIE_DOMAIN = ".vif.test";
  process.env.VIF_COOKIE_SECURE = "true";
  process.env.VIF_PUBLIC_WEB_URL = "https://app.vif.test";
  process.env.VIF_PUBLIC_API_URL = "https://api.vif.test";
  process.env.VIF_PUBLIC_KDS_URL = "https://kds.vif.test";
  delete process.env.VIF_CORS_ORIGINS;
  process.env.VIF_ENV = "test";
  process.env.VIF_RELEASE = "runtime-test-release";

  await runMigrations(db);
  app = await createApp({ logDestination: { write() {} } });
  await app.init();
  await app.listen(0, "127.0.0.1");
  const address = app.getHttpServer().address();
  const port = typeof address === "object" && address ? address.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
});

beforeEach(async () => {
  await installFixtures(pool);
});

afterAll(async () => {
  if (socket) {
    socket.disconnect();
  }
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
  restoreEnv();
});

describe("runtime configuration and API contracts (STEP-042)", () => {
  it("serves health, liveness, and readiness probes with distinct semantics", async () => {
    const health = await call("GET", "/health");
    expect(health.statusCode, health.body).toBe(200);
    expect(health.headers["cache-control"]).toBe("no-store");
    expect(health.json().status).toBe("ok");
    expect(health.json().checks.database.status).toBe("up");
    expect(health.json().checks.redis.status).toBe("up");

    const live = await call("GET", "/healthz");
    expect(live.statusCode, live.body).toBe(200);
    expect(live.headers["cache-control"]).toBe("no-store");
    expect(live.json()).toMatchObject({ status: "ok", service: "vif-api" });
    expect(typeof live.json().uptimeSeconds).toBe("number");
    expect(live.json().checks).toBeUndefined();
    expect(live.headers["x-ratelimit-limit"]).toBeUndefined();

    const ready = await call("GET", "/readyz");
    expect(ready.statusCode, ready.body).toBe(200);
    expect(ready.headers["cache-control"]).toBe("no-store");
    expect(ready.json()).toMatchObject({
      status: "ok",
      service: "vif-api",
      checks: {
        database: { status: "up" },
        redis: { status: "up" },
      },
    });
  });

  it("publishes /v1/meta, /openapi.json, and a self-contained /docs reference", async () => {
    const meta = await call("GET", "/v1/meta");
    expect(meta.statusCode, meta.body).toBe(200);
    expect(meta.headers["cache-control"]).toBe("no-store");
    expect(meta.json()).toMatchObject({
      name: "vif-api",
      version: "0.1.0",
      apiVersion: "v1",
      release: "runtime-test-release",
      environment: "test",
      capabilities: {
        auth: { password: true, mfa: true, sessionCookie: true },
        health: { health: "/health", liveness: "/healthz", readiness: "/readyz" },
        realtime: { transport: "socket.io", path: "/socket.io" },
        adapters: {
          pos: "sandbox",
          payments: "sandbox",
          sms: "log",
          email: "log",
          storage: "local",
        },
      },
      publicUrls: {
        web: "https://app.vif.test",
        api: "https://api.vif.test",
        kds: "https://kds.vif.test",
      },
      docs: {
        openapi: "/openapi.json",
        reference: "/docs",
        health: "/health",
        liveness: "/healthz",
        readiness: "/readyz",
      },
    });
    expect(meta.body).not.toContain("vif_test_session");

    const openapi = await call("GET", "/openapi.json");
    expect(openapi.statusCode, openapi.body).toBe(200);
    expect(openapi.headers["cache-control"]).toBe("no-store");
    const spec = openapi.json();
    expect(spec.openapi).toMatch(/^3\./);
    expect(spec.info).toMatchObject({ title: "Vif API", version: "0.1.0" });
    expect(Object.keys(spec.paths).length).toBeGreaterThan(100);
    for (const path of [
      "/health",
      "/healthz",
      "/readyz",
      "/v1/meta",
      "/openapi.json",
      "/docs",
      "/v1/auth/login",
      "/v1/venues/{venueId}/reservations",
    ]) {
      expect(spec.paths[path], path).toBeDefined();
    }
    expect(spec.components?.securitySchemes?.bearerAuth).toBeDefined();

    const docs = await call("GET", "/docs");
    expect(docs.statusCode, docs.body).toBe(200);
    expect(docs.headers["content-type"]).toContain("text/html");
    expect(docs.headers["cache-control"]).toBe("no-store");
    expect(docs.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(docs.body).toContain("Vif API");
    expect(docs.body).toContain("/openapi.json");
    expect(docs.body).toContain("/v1/meta");
    expect(docs.body).toContain("GET");
    expect(docs.body).toContain("/healthz");
  });

  it("uses configurable secure cookies, proxy headers, derived CORS origins, and custom cookie auth", async () => {
    const origin = "https://app.vif.test";
    const loginResponse = await login(EMAILS.ownerA, PASSWORDS.ownerA, {
      origin,
      "x-forwarded-for": "203.0.113.77",
    });
    expect(loginResponse.statusCode, loginResponse.body).toBe(200);
    expect(loginResponse.headers["access-control-allow-origin"]).toBe(origin);
    const setCookie = loginResponse.headers["set-cookie"];
    expect(setCookie).toContain("vif_test_session=");
    expect(setCookie).toContain("Domain=.vif.test");
    expect(setCookie).toContain("Secure");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    const token = loginResponse.json().token;

    // trustProxy=true means audit/rate-limit IP uses X-Forwarded-For, not the loopback peer.
    const audits = (
      await pool.query(
        `select ip from audit_event
         where tenant_id = $1 and action = 'auth.login' and actor_id = $2
         order by created_at desc limit 1`,
        [TENANT_A, USER_IDS.ownerA],
      )
    ).rows;
    expect(audits[0]?.ip).toBe("203.0.113.77");

    // Custom cookie name is honored by the auth guard; the old default no longer works.
    const wrongCookie = await call("GET", "/v1/me", {
      headers: { cookie: `vif_session=${token}` },
      remoteAddress: "198.51.100.11",
    });
    expect(wrongCookie.statusCode).toBe(401);
    const customCookie = await call("GET", "/v1/me", {
      headers: { cookie: `vif_test_session=${token}` },
      remoteAddress: "198.51.100.11",
    });
    expect(customCookie.statusCode, customCookie.body).toBe(200);
    expect(customCookie.json().user.email).toBe(EMAILS.ownerA);

    // Derived CORS origins from public web/KDS URLs; unknown origins remain rejected.
    for (const allowedOrigin of ["https://app.vif.test", "https://kds.vif.test"]) {
      const preflight = await call("OPTIONS", "/v1/me", {
        headers: {
          origin: allowedOrigin,
          "access-control-request-method": "GET",
        },
        remoteAddress: "198.51.100.12",
      });
      expect(preflight.statusCode, allowedOrigin).toBe(204);
      expect(preflight.headers["access-control-allow-origin"]).toBe(allowedOrigin);
      expect(preflight.headers["access-control-allow-credentials"]).toBe("true");
    }
    const denied = await call("OPTIONS", "/v1/me", {
      headers: { origin: "https://evil.test", "access-control-request-method": "GET" },
      remoteAddress: "198.51.100.12",
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.headers["access-control-allow-origin"]).toBeUndefined();

    const logout = await call("POST", "/v1/auth/logout", { token });
    expect(logout.statusCode, logout.body).toBe(200);
    const cleared = logout.headers["set-cookie"];
    expect(cleared).toContain("vif_test_session=;");
    expect(cleared).toContain("Max-Age=0");
    expect(cleared).toContain("Domain=.vif.test");
    expect(cleared).toContain("Secure");
  });

  it("accepts an authenticated WebSocket upgrade with custom cookie and proxy headers behind a reverse proxy", async () => {
    const loginResponse = await login();
    expect(loginResponse.statusCode, loginResponse.body).toBe(200);
    const token = loginResponse.json().token;

    socket = ioClient(baseUrl, {
      path: "/socket.io",
      transports: ["websocket"],
      reconnection: false,
      forceNew: true,
      timeout: 8_000,
      auth: { venueId: VENUE_A1 },
      extraHeaders: {
        origin: "https://app.vif.test",
        cookie: `vif_test_session=${token}`,
        "x-forwarded-for": "203.0.113.88",
        "x-forwarded-proto": "https",
      },
    });
    const ready = await waitFor(socket, "realtime.ready");
    expect(ready.venueId).toBe(VENUE_A1);
    expect(socket.connected).toBe(true);
    socket.disconnect();
    socket = undefined;

    const deniedSocket = ioClient(baseUrl, {
      path: "/socket.io",
      transports: ["polling"],
      reconnection: false,
      forceNew: true,
      timeout: 5_000,
      auth: { venueId: VENUE_A1 },
      extraHeaders: {
        origin: "https://evil.test",
        cookie: `vif_test_session=${token}`,
      },
    });
    const error = await waitFor(deniedSocket, "connect_error");
    expect(error).toBeTruthy();
    expect(deniedSocket.connected).toBe(false);
    deniedSocket.disconnect();
  });
});
