import { describe, expect, it } from "vitest";
import {
  evaluateAlerts,
  evaluateApiHealth,
  evaluateHubHealth,
  evaluateKdsHealth,
  evaluatePaymentsHealth,
  evaluateSyncHealth,
  LOG_BUNDLE_POLICY,
  OBSERVABILITY_THRESHOLDS,
  overallHealth,
  sanitizeLogBundle,
  sanitizeLogEntry,
  sanitizeObservabilityText,
} from "./observability.js";

function healthyMetrics() {
  return {
    api: { healthy: true, requestCount: 100, errorRatePct: 0.5 },
    sync: { lagSeconds: 0, pendingCount: 0, dlqCount: 0, openConflicts: 0 },
    kds: { online: true, activeTickets: 1, lateTickets: 0, oldestTicketMinutes: 1 },
    payments: { intentsLastWindow: 10, failuresLastWindow: 0, offlineTerminals: 0 },
    hub: { status: "ok" as const, lastSeenSeconds: 10 },
  };
}

describe("observability alerts", () => {
  it("stays quiet when every component is healthy", () => {
    const alerts = evaluateAlerts(healthyMetrics());
    expect(alerts).toHaveLength(7);
    expect(alerts.every((alert) => !alert.fired)).toBe(true);
    expect(alerts.map((alert) => alert.ruleId)).toEqual([
      "api_down",
      "api_error_rate",
      "sync_lag",
      "sync_dlq",
      "payment_failure_spike",
      "kds_offline",
      "hub_offline",
    ]);
  });

  it("fires API down and API error-rate alerts at configured thresholds", () => {
    const down = evaluateAlerts({
      ...healthyMetrics(),
      api: { healthy: false, requestCount: 100, errorRatePct: 0 },
    });
    expect(down.find((alert) => alert.ruleId === "api_down")).toMatchObject({
      fired: true,
      severity: "critical",
    });

    const fourPct = evaluateAlerts({
      ...healthyMetrics(),
      api: { healthy: true, requestCount: 100, errorRatePct: 4 },
    });
    expect(fourPct.find((alert) => alert.ruleId === "api_error_rate")?.fired).toBe(false);

    const sixPct = evaluateAlerts({
      ...healthyMetrics(),
      api: { healthy: true, requestCount: 100, errorRatePct: 6 },
    });
    expect(sixPct.find((alert) => alert.ruleId === "api_error_rate")).toMatchObject({
      fired: true,
      severity: "critical",
      value: 6,
      threshold: OBSERVABILITY_THRESHOLDS.apiErrorRatePct,
    });

    const tooFewRequests = evaluateAlerts({
      ...healthyMetrics(),
      api: { healthy: true, requestCount: 2, errorRatePct: 50 },
    });
    expect(tooFewRequests.find((alert) => alert.ruleId === "api_error_rate")?.fired).toBe(false);
  });

  it("fires sync lag above 60 s (critical above 180 s) and sync DLQ alerts", () => {
    const at60 = evaluateAlerts({
      ...healthyMetrics(),
      sync: { lagSeconds: 60, pendingCount: 1, dlqCount: 0, openConflicts: 0 },
    });
    expect(at60.find((alert) => alert.ruleId === "sync_lag")?.fired).toBe(false);

    const at61 = evaluateAlerts({
      ...healthyMetrics(),
      sync: { lagSeconds: 61, pendingCount: 1, dlqCount: 0, openConflicts: 0 },
    });
    expect(at61.find((alert) => alert.ruleId === "sync_lag")).toMatchObject({
      fired: true,
      severity: "warning",
      value: 61,
      threshold: 60,
    });

    const at181 = evaluateAlerts({
      ...healthyMetrics(),
      sync: { lagSeconds: 181, pendingCount: 1, dlqCount: 0, openConflicts: 0 },
    });
    expect(at181.find((alert) => alert.ruleId === "sync_lag")?.severity).toBe("critical");

    const dlq = evaluateAlerts({
      ...healthyMetrics(),
      sync: { lagSeconds: 0, pendingCount: 0, dlqCount: 1, openConflicts: 0 },
    });
    expect(dlq.find((alert) => alert.ruleId === "sync_dlq")).toMatchObject({
      fired: true,
      severity: "critical",
    });
  });

  it("fires payment failure spikes by count or rate, KDS offline, and stale hub", () => {
    const twoFailures = evaluateAlerts({
      ...healthyMetrics(),
      payments: { intentsLastWindow: 20, failuresLastWindow: 2, offlineTerminals: 0 },
    });
    expect(twoFailures.find((alert) => alert.ruleId === "payment_failure_spike")?.fired).toBe(
      false,
    );

    const threeFailures = evaluateAlerts({
      ...healthyMetrics(),
      payments: { intentsLastWindow: 10, failuresLastWindow: 3, offlineTerminals: 0 },
    });
    expect(threeFailures.find((alert) => alert.ruleId === "payment_failure_spike")).toMatchObject({
      fired: true,
      severity: "warning",
      value: 3,
    });

    const highRate = evaluateAlerts({
      ...healthyMetrics(),
      payments: { intentsLastWindow: 5, failuresLastWindow: 1, offlineTerminals: 0 },
    });
    expect(highRate.find((alert) => alert.ruleId === "payment_failure_spike")?.fired).toBe(true);

    const kdsOffline = evaluateAlerts({
      ...healthyMetrics(),
      kds: { online: false, activeTickets: 2, lateTickets: 0, oldestTicketMinutes: 0 },
    });
    expect(kdsOffline.find((alert) => alert.ruleId === "kds_offline")?.fired).toBe(true);

    const hubStale = evaluateAlerts({
      ...healthyMetrics(),
      hub: { status: "ok", lastSeenSeconds: 121 },
    });
    expect(hubStale.find((alert) => alert.ruleId === "hub_offline")).toMatchObject({
      fired: true,
      value: 121,
      threshold: 120,
    });

    const hubFresh = evaluateAlerts({
      ...healthyMetrics(),
      hub: { status: "unknown", lastSeenSeconds: null },
    });
    expect(hubFresh.find((alert) => alert.ruleId === "hub_offline")?.fired).toBe(false);
  });
});

describe("observability health helpers", () => {
  it("derives component health and an overall status", () => {
    expect(evaluateApiHealth({ databaseUp: true, redisUp: true })).toBe("ok");
    expect(evaluateApiHealth({ databaseUp: true, redisUp: false })).toBe("degraded");
    expect(evaluateApiHealth({ databaseUp: false, redisUp: true })).toBe("down");
    expect(
      evaluateSyncHealth({ lagSeconds: 61, dlqCount: 0, failedCount: 0, openConflicts: 0 }),
    ).toBe("degraded");
    expect(
      evaluateSyncHealth({ lagSeconds: 181, dlqCount: 0, failedCount: 0, openConflicts: 0 }),
    ).toBe("down");
    expect(evaluateKdsHealth({ online: false, activeTickets: 0, lateTickets: 0 })).toBe("unknown");
    expect(evaluateKdsHealth({ online: false, activeTickets: 1, lateTickets: 0 })).toBe("down");
    expect(evaluateKdsHealth({ online: true, activeTickets: 1, lateTickets: 1 })).toBe("degraded");
    expect(
      evaluatePaymentsHealth({
        terminalCount: 2,
        unhealthyTerminals: 0,
        offlineTerminals: 0,
        intentsLastWindow: 5,
        failuresLastWindow: 0,
      }),
    ).toBe("ok");
    expect(
      evaluatePaymentsHealth({
        terminalCount: 2,
        unhealthyTerminals: 2,
        offlineTerminals: 2,
        intentsLastWindow: 5,
        failuresLastWindow: 0,
      }),
    ).toBe("down");
    expect(evaluateHubHealth({ status: "ok", lastSeenSeconds: 10 })).toBe("ok");
    expect(evaluateHubHealth({ status: "ok", lastSeenSeconds: 500 })).toBe("down");
    expect(overallHealth(["ok", "degraded", "unknown"])).toBe("degraded");
    expect(overallHealth(["ok", "down", "degraded"])).toBe("down");
    expect(overallHealth(["unknown", "unknown"])).toBe("unknown");
  });
});

describe("observability log bundle redaction", () => {
  it("removes secrets and PII from arbitrary log records", () => {
    const entry = sanitizeLogEntry({
      level: "error",
      msg: "request.failed",
      trace_id: "a".repeat(32),
      tenant_id: "ten_orme",
      venue_id: "ven_maison_orme",
      route: "/v1/venues/ven_maison_orme/guests",
      path: "/v1/me?email=owner-a@test.vif.example&token=secret-query-token",
      status_code: 500,
      duration_ms: 12.5,
      password: "plain-password",
      authorization: "Bearer raw-token",
      cookie: "vif_session=abc",
      cardNumber: "4111111111111111",
      nested: {
        email: "guest@example.test",
        phone: "(514) 555-0199",
        notes: "Allergy note",
        safe: "ok",
      },
      err: {
        message: "Contact owner-a@test.vif.example or 514-555-0199",
        stack: "Bearer secret-token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature",
      },
      list: [{ token: "tok" }, "call 438 555 0101"],
    });

    expect(entry).toMatchObject({
      level: "error",
      msg: "request.failed",
      trace_id: "a".repeat(32),
      tenant_id: "ten_orme",
      venue_id: "ven_maison_orme",
      route: "/v1/venues/ven_maison_orme/guests",
      path: "/v1/me?[redacted]",
      status_code: 500,
      duration_ms: 12.5,
      password: "[redacted]",
      authorization: "[redacted]",
      cookie: "[redacted]",
      cardNumber: "[redacted]",
      nested: {
        email: "[redacted]",
        phone: "[redacted]",
        notes: "[redacted]",
        safe: "ok",
      },
    });
    expect(entry.err).toEqual({
      message: "Contact [redacted-email] or [redacted-phone]",
      stack: "Bearer [redacted] [redacted-token]",
    });
    expect(entry.list).toEqual([{ token: "[redacted]" }, "call [redacted-phone]"]);
    const raw = JSON.stringify(entry);
    expect(raw).not.toContain("owner-a@test.vif.example");
    expect(raw).not.toContain("guest@example.test");
    expect(raw).not.toContain("4111111111111111");
    expect(raw).not.toContain("plain-password");
    expect(raw).not.toContain("vif_session=abc");
    expect(raw).not.toContain("514-555-0199");
    expect(raw).not.toContain("secret-token");
    expect(raw).not.toContain("secret-query-token");
  });

  it("exports a sanitized log bundle preserving correlation fields", () => {
    const bundle = sanitizeLogBundle([
      {
        time: "2027-01-01T12:00:00.000Z",
        level: "info",
        msg: "request.completed",
        trace_id: "trace-123",
        route: "/health",
        method: "GET",
        status_code: 200,
        email: "person@example.test",
        path: "/health?card=4111111111111111",
      },
    ]);
    expect(bundle).toHaveLength(1);
    expect(bundle[0]).toMatchObject({
      time: "2027-01-01T12:00:00.000Z",
      level: "info",
      msg: "request.completed",
      trace_id: "trace-123",
      route: "/health",
      method: "GET",
      status_code: 200,
      email: "[redacted]",
      path: "/health?[redacted]",
    });
    expect(JSON.stringify(bundle)).not.toContain("person@example.test");
    expect(JSON.stringify(bundle)).not.toContain("4111111111111111");
    expect(LOG_BUNDLE_POLICY).toBe("vif-log-bundle-v1");
    expect(sanitizeObservabilityText("mail a@b.ca tel 514-555-0100")).toBe(
      "mail [redacted-email] tel [redacted-phone]",
    );
  });
});
