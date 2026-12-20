import { createServer } from "node:http";
import { gunzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const db = createDb(pool);

async function startMockServer() {
  const requests = [];
  const server = createServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      let body = Buffer.concat(chunks);
      if (req.headers["content-encoding"] === "gzip") {
        try {
          body = gunzipSync(body);
        } catch {
          // Keep the raw bytes; assertions report the mismatch.
        }
      }
      requests.push({
        method: req.method,
        url: req.url,
        headers: req.headers,
        contentType: String(req.headers["content-type"] ?? ""),
        body: body.toString("utf8"),
      });
      res.writeHead(200, { "content-type": "application/json" });
      res.end("{}");
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return {
    requests,
    port: address.port,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function waitFor(check, timeoutMs = 5_000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (check()) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return check();
}

const envKeys = [
  "SENTRY_DSN",
  "OTEL_EXPORTER_OTLP_ENDPOINT",
  "OTEL_EXPORTER_OTLP_TRACES_ENDPOINT",
  "OTEL_SERVICE_NAME",
  "OBSERVABILITY_TEST_ROUTE",
  "LOG_LEVEL",
  "VIF_ENV",
  "VIF_RELEASE",
  "GITHUB_SHA",
];
const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));

let sentryMock;
let otlpMock;
let app;
let logLines;
let errorTraceId;

function parseLogLines() {
  return logLines
    .join("")
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line));
}

function otlpAttribute(attributes, key) {
  const entry = (attributes ?? []).find((attribute) => attribute.key === key);
  if (!entry) {
    return undefined;
  }
  const value = entry.value ?? {};
  return value.stringValue ?? value.intValue ?? value.boolValue ?? value.doubleValue;
}

beforeAll(async () => {
  sentryMock = await startMockServer();
  otlpMock = await startMockServer();

  process.env.SENTRY_DSN = `http://0123456789abcdef0123456789abcdef@127.0.0.1:${sentryMock.port}/1`;
  process.env.OTEL_EXPORTER_OTLP_ENDPOINT = `http://127.0.0.1:${otlpMock.port}`;
  process.env.OTEL_SERVICE_NAME = "vif-api";
  process.env.OBSERVABILITY_TEST_ROUTE = "1";
  process.env.LOG_LEVEL = "info";
  process.env.VIF_ENV = "test";
  process.env.VIF_RELEASE = "obs-test-release";

  logLines = [];
  const logDestination = {
    write(chunk) {
      logLines.push(chunk);
    },
  };
  app = await createApp({ logDestination });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  await runMigrations(db);
  await installFixtures(pool);
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
  await sentryMock?.close();
  await otlpMock?.close();
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe("observability pipeline (STEP-006, requires `pnpm dev:infra`)", () => {
  it("emits structured logs, exports OTLP traces, and delivers the Sentry test error with a shared trace id", async () => {
    const health = await app.inject({ method: "GET", url: "/health" });
    expect(health.statusCode).toBe(200);
    const healthTraceId = health.headers["x-trace-id"];
    expect(healthTraceId).toMatch(/^[0-9a-f]{32}$/);

    const login = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      payload: { email: EMAILS.ownerA, password: PASSWORDS.ownerA },
    });
    expect(login.statusCode, login.body).toBe(200);
    const token = login.json().token;

    const me = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(me.statusCode, me.body).toBe(200);
    const meTraceId = me.headers["x-trace-id"];
    expect(meTraceId).toMatch(/^[0-9a-f]{32}$/);

    const errorResponse = await app.inject({
      method: "POST",
      url: "/internal/observability/test-error",
    });
    expect(errorResponse.statusCode).toBe(500);
    expect(errorResponse.headers["content-type"]).toContain("application/problem+json");
    const problem = errorResponse.json();
    expect(problem.code).toBe("internal");
    errorTraceId = problem.traceId;
    expect(errorTraceId).toMatch(/^[0-9a-f]{32}$/);
    expect(errorResponse.headers["x-trace-id"]).toBe(errorTraceId);

    const logs = parseLogLines();
    const healthLog = logs.find(
      (entry) => entry.msg === "request.completed" && entry.trace_id === healthTraceId,
    );
    expect(healthLog).toMatchObject({
      service: "vif-api",
      environment: "test",
      release: "obs-test-release",
      method: "GET",
      route: "/health",
      status_code: 200,
      tenant_id: null,
      venue_id: null,
      user_id: null,
    });

    const meLog = logs.find(
      (entry) => entry.msg === "request.completed" && entry.trace_id === meTraceId,
    );
    expect(meLog).toMatchObject({
      method: "GET",
      route: "/v1/me",
      status_code: 200,
      tenant_id: TENANT_A,
      user_id: USER_IDS.ownerA,
      venue_id: null,
    });

    const errorCompleted = logs.find(
      (entry) => entry.msg === "request.completed" && entry.trace_id === errorTraceId,
    );
    expect(errorCompleted).toMatchObject({
      level: "error",
      method: "POST",
      route: "/internal/observability/test-error",
      status_code: 500,
    });
    const errorFailed = logs.find(
      (entry) => entry.msg === "request.failed" && entry.trace_id === errorTraceId,
    );
    expect(errorFailed).toMatchObject({ level: "error", code: "internal", status: 500 });
    expect(errorFailed.err.message).toBe("VIF observability test error");

    const rawLogs = logLines.join("");
    expect(rawLogs).not.toContain(PASSWORDS.ownerA);
    expect(rawLogs).not.toContain(token);

    // Closing the app flushes the batch span processor and Sentry transport.
    await app.close();
    app = undefined;

    const sentryReceived = await waitFor(() =>
      sentryMock.requests.some((request) => request.body.includes("VIF observability test error")),
    );
    expect(
      sentryReceived,
      sentryMock.requests
        .map((request) => `${request.url}: ${request.body.slice(0, 160)}`)
        .join("\n"),
    ).toBe(true);
    const sentryRequest = sentryMock.requests.find((request) =>
      request.body.includes("VIF observability test error"),
    );
    expect(sentryRequest.body).toContain(errorTraceId);
    expect(sentryRequest.body).not.toContain(PASSWORDS.ownerA);
    expect(sentryRequest.body).not.toContain(token);

    const otlpReceived = await waitFor(() => otlpMock.requests.length > 0);
    expect(otlpReceived).toBe(true);
    const traceRequest = otlpMock.requests.find((request) => request.url.includes("/v1/traces"));
    expect(traceRequest).toBeTruthy();
    const payload = JSON.parse(traceRequest.body);
    expect(payload.resourceSpans?.length).toBeGreaterThan(0);

    const resource = payload.resourceSpans[0].resource;
    expect(otlpAttribute(resource.attributes, "service.name")).toBe("vif-api");
    expect(otlpAttribute(resource.attributes, "service.version")).toBe("obs-test-release");
    expect(otlpAttribute(resource.attributes, "deployment.environment.name")).toBe("test");

    const spans = payload.resourceSpans.flatMap((resourceSpan) =>
      (resourceSpan.scopeSpans ?? []).flatMap((scopeSpan) => scopeSpan.spans ?? []),
    );
    const healthSpan = spans.find(
      (span) => span.traceId === healthTraceId && span.name === "GET /health",
    );
    expect(healthSpan).toBeTruthy();
    expect(otlpAttribute(healthSpan.attributes, "http.response.status_code")).toBe(200);

    const meSpan = spans.find((span) => span.traceId === meTraceId && span.name === "GET /v1/me");
    expect(meSpan).toBeTruthy();
    expect(otlpAttribute(meSpan.attributes, "vif.tenant_id")).toBe(TENANT_A);
    expect(otlpAttribute(meSpan.attributes, "vif.user_id")).toBe(USER_IDS.ownerA);

    const errorSpan = spans.find(
      (span) =>
        span.traceId === errorTraceId && span.name === "POST /internal/observability/test-error",
    );
    expect(errorSpan).toBeTruthy();
    expect(otlpAttribute(errorSpan.attributes, "http.response.status_code")).toBe(500);
  });
});
