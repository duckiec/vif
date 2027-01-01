import { describe, expect, it } from "vitest";
import { type ObservabilityConfig, resolveObservabilityConfig } from "../env.js";
import { createLogger, scrubSensitive, sensitiveKeyPattern } from "./logger.js";
import { sanitizeSentryEvent } from "./sentry.js";
import { createTelemetry, tracesEndpoint } from "./telemetry.js";

function baseConfig(overrides: Partial<ObservabilityConfig> = {}): ObservabilityConfig {
  return {
    environment: "test",
    release: "test-release",
    serviceName: "vif-api",
    logLevel: "info",
    testRouteEnabled: false,
    alertIntervalSeconds: 60,
    statusVenueId: "ven_maison_orme",
    ...overrides,
  };
}

function captureLogger(config: ObservabilityConfig): {
  lines: string[];
  logger: ReturnType<typeof createLogger>;
} {
  const lines: string[] = [];
  const destination = {
    write(chunk: string) {
      lines.push(chunk);
    },
  };
  return { lines, logger: createLogger(config, destination) };
}

describe("observability configuration", () => {
  it("resolves safe defaults and only enables the test route outside production", () => {
    const testDefault = resolveObservabilityConfig({ NODE_ENV: "test" });
    expect(testDefault.environment).toBe("development");
    expect(testDefault.logLevel).toBe("silent");
    expect(testDefault.serviceName).toBe("vif-api");
    expect(testDefault.testRouteEnabled).toBe(false);
    expect(testDefault.otelEndpoint).toBeUndefined();
    expect(testDefault.sentryDsn).toBeUndefined();

    const staging = resolveObservabilityConfig({
      VIF_ENV: "staging",
      NODE_ENV: "production",
      LOG_LEVEL: "debug",
      OBSERVABILITY_TEST_ROUTE: "1",
      OTEL_EXPORTER_OTLP_ENDPOINT: "http://collector:4318",
      SENTRY_DSN: "https://key@sentry.example/1",
      VIF_RELEASE: "abc123",
    });
    expect(staging.environment).toBe("staging");
    expect(staging.logLevel).toBe("debug");
    expect(staging.testRouteEnabled).toBe(true);
    expect(staging.otelEndpoint).toBe("http://collector:4318");
    expect(staging.sentryDsn).toBe("https://key@sentry.example/1");
    expect(staging.release).toBe("abc123");

    const production = resolveObservabilityConfig({
      NODE_ENV: "production",
      OBSERVABILITY_TEST_ROUTE: "1",
    });
    expect(production.environment).toBe("production");
    expect(production.testRouteEnabled).toBe(false);
    expect(() => resolveObservabilityConfig({ LOG_LEVEL: "loud" })).toThrow(/LOG_LEVEL/);
  });

  it("normalizes the OTLP traces endpoint", () => {
    expect(tracesEndpoint("http://collector:4318")).toBe("http://collector:4318/v1/traces");
    expect(tracesEndpoint("http://collector:4318/")).toBe("http://collector:4318/v1/traces");
    expect(tracesEndpoint("http://collector:4318/v1/traces")).toBe(
      "http://collector:4318/v1/traces",
    );
  });
});

describe("pino structured logger", () => {
  it("emits JSON with service metadata, ISO timestamps, and redacts credentials", () => {
    const { lines, logger } = captureLogger(baseConfig());
    logger.info(
      {
        trace_id: "abc123",
        tenant_id: "ten_orme",
        venue_id: "ven_maison_orme",
        user_id: "usr_1",
        password: "plain-password",
        authorization: "Bearer secret-token",
        nested: { token: "tok", cookie: "vif_session=abc", cardNumber: "4111111111111111" },
        user: { passwordHash: "$argon2id$hash" },
      },
      "request.completed",
    );

    expect(lines).toHaveLength(1);
    const raw = lines[0] ?? "";
    const entry = JSON.parse(raw);
    expect(entry).toMatchObject({
      level: "info",
      service: "vif-api",
      environment: "test",
      release: "test-release",
      msg: "request.completed",
      trace_id: "abc123",
      tenant_id: "ten_orme",
      venue_id: "ven_maison_orme",
      user_id: "usr_1",
      password: "[redacted]",
      authorization: "[redacted]",
      nested: { token: "[redacted]", cookie: "[redacted]", cardNumber: "[redacted]" },
      user: { passwordHash: "[redacted]" },
    });
    expect(typeof entry.time).toBe("string");
    expect(raw).not.toContain("plain-password");
    expect(raw).not.toContain("secret-token");
    expect(raw).not.toContain("4111111111111111");
    expect(raw).not.toContain("$argon2id$hash");
  });

  it("scrubs sensitive keys recursively for Sentry events", () => {
    const event = sanitizeSentryEvent({
      message: "request failed",
      tags: { trace_id: "abc123" },
      extra: {
        password: "secret",
        mfaSecret: "MFA",
        cvv: "123",
        nested: [{ card_number: "4111" }, { safe: "keep" }],
      },
      request: { headers: { cookie: "vif_session=abc", authorization: "Bearer x" } },
    });
    expect(event.extra).toMatchObject({
      password: "[redacted]",
      mfaSecret: "[redacted]",
      cvv: "[redacted]",
      nested: [{ card_number: "[redacted]" }, { safe: "keep" }],
    });
    expect(event.request.headers).toMatchObject({
      cookie: "[redacted]",
      authorization: "[redacted]",
    });
    expect(event.tags.trace_id).toBe("abc123");
    expect(sensitiveKeyPattern.test("password_hash")).toBe(true);
    expect(sensitiveKeyPattern.test("mfa_secret")).toBe(true);
    expect(sensitiveKeyPattern.test("duration_ms")).toBe(false);
    expect(scrubSensitive({ ok: true })).toEqual({ ok: true });
  });
});

describe("OpenTelemetry telemetry", () => {
  it("generates valid trace ids without an exporter and shuts down cleanly", async () => {
    const telemetry = createTelemetry(baseConfig());
    const span = telemetry.startSpan("GET /health", {
      "http.request.method": "GET",
      "url.path": "/health",
    });
    const traceId = span.spanContext().traceId;
    expect(traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(traceId).not.toBe("0".repeat(32));
    span.setAttribute("http.response.status_code", 200);
    span.end();
    await telemetry.forceFlush();
    await telemetry.shutdown();
  });
});
