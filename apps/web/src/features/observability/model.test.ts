import { describe, expect, it } from "vitest";
import {
  alertRuleKey,
  alertSeverityTone,
  checkText,
  componentTestId,
  formatObservabilityTime,
  healthLabelKey,
  healthTone,
  parseAlertEvaluationResult,
  parseObservabilityOverview,
  parsePublicStatus,
} from "./model.js";

function validOverview() {
  return {
    venueId: "ven_1",
    serverTime: "2027-01-01T12:00:00.000Z",
    overall: "degraded",
    environment: "test",
    release: "abc123",
    uptimeSeconds: 42,
    components: {
      api: {
        status: "ok",
        database: { status: "up", latencyMs: 2 },
        redis: { status: "up", latencyMs: 1 },
        requestCount: 12,
        errorRatePct: 0,
        p95Ms: 14,
        windowMinutes: 5,
      },
      sync: {
        status: "degraded",
        pendingCount: 2,
        failedCount: 1,
        dlqCount: 0,
        openConflicts: 0,
        lagSeconds: 90,
        lastSyncAt: "2027-01-01T11:58:00.000Z",
      },
      kds: {
        status: "unknown",
        online: false,
        viewers: 0,
        activeTickets: 0,
        lateTickets: 0,
        oldestTicketMinutes: 0,
        lateMinutes: 8,
      },
      payments: {
        status: "ok",
        terminalCount: 1,
        unhealthyTerminals: 0,
        offlineTerminals: 0,
        intentsLastWindow: 3,
        failuresLastWindow: 0,
        failureRatePct: 0,
        windowMinutes: 15,
      },
      hub: {
        status: "ok",
        instanceId: "hub_1",
        instanceName: "Hub Test",
        version: "0.1.0",
        reportedStatus: "ok",
        lastSeenAt: "2027-01-01T11:59:30.000Z",
        lastSeenSeconds: 30,
        syncLagMs: 0,
        checks: { database: "up" },
      },
    },
    alerts: [
      {
        ruleId: "sync_lag",
        component: "sync",
        severity: "warning",
        fired: true,
        value: 90,
        threshold: 60,
        firedAt: "2027-01-01T12:00:00.000Z",
      },
    ],
  };
}

describe("observability web model", () => {
  it("parses overview payloads defensively and rejects malformed data", () => {
    const parsed = parseObservabilityOverview(validOverview());
    expect(parsed).not.toBeNull();
    expect(parsed?.overall).toBe("degraded");
    expect(parsed?.components.sync).toMatchObject({ pendingCount: 2, lagSeconds: 90 });
    expect(parsed?.components.hub.lastSeenSeconds).toBe(30);
    expect(parsed?.alerts[0]).toMatchObject({ ruleId: "sync_lag", severity: "warning" });
    expect(parseObservabilityOverview({ nonsense: true })).toBeNull();
    expect(parseObservabilityOverview(null)).toBeNull();

    const fallback = parseObservabilityOverview({
      venueId: "ven_1",
      serverTime: "2027-01-01T12:00:00.000Z",
      overall: "bogus",
      components: { api: { status: "bogus" }, hub: { lastSeenSeconds: "nope" } },
    });
    expect(fallback?.overall).toBe("unknown");
    expect(fallback?.components.api.status).toBe("unknown");
    expect(fallback?.components.hub.lastSeenSeconds).toBeNull();
  });

  it("parses alert evaluations and public status payloads", () => {
    const evaluation = parseAlertEvaluationResult({
      venueId: "ven_1",
      evaluatedAt: "2027-01-01T12:00:00.000Z",
      alerts: validOverview().alerts,
      resolvedRuleIds: ["kds_offline"],
      persisted: true,
    });
    expect(evaluation).toMatchObject({
      venueId: "ven_1",
      resolvedRuleIds: ["kds_offline"],
      persisted: true,
    });
    expect(parseAlertEvaluationResult({ venueId: "ven_1" })).toBeNull();

    const status = parsePublicStatus({
      status: "ok",
      updatedAt: "2027-01-01T12:00:00.000Z",
      components: {
        api: { status: "ok" },
        sync: { status: "ok" },
        kds: { status: "unknown" },
        payments: { status: "degraded" },
        hub: { status: "down" },
      },
      alerts: [{ ruleId: "hub_offline", severity: "warning" }],
      supportPath: "/support",
    });
    expect(status?.components.api.status).toBe("ok");
    expect(status?.components.kds.status).toBe("unknown");
    expect(status?.alerts[0]).toEqual({ ruleId: "hub_offline", severity: "warning" });
    expect(parsePublicStatus({})).toBeNull();
  });

  it("maps health states, alert rules, tones, labels, and timestamps", () => {
    expect(healthLabelKey("ok")).toBe("observability.states.ok");
    expect(healthLabelKey("degraded")).toBe("observability.states.degraded");
    expect(healthLabelKey("down")).toBe("observability.states.down");
    expect(healthLabelKey("unknown")).toBe("observability.states.unknown");
    expect(healthTone("ok")).toBe("moss");
    expect(healthTone("degraded")).toBe("amber");
    expect(healthTone("down")).toBe("red");
    expect(alertSeverityTone("critical")).toBe("red");
    expect(alertSeverityTone("warning")).toBe("amber");
    expect(alertRuleKey("plate_failure_spike")).toBe("observability.alertApiDown");
    expect(alertRuleKey("payment_failure_spike")).toBe("observability.alertPaymentFailureSpike");
    expect(componentTestId("hub")).toBe("health-card-hub");
    expect(checkText("up")).toBe("up");
    expect(checkText(3)).toBe("3");
    expect(checkText(undefined)).toBe("—");
    expect(formatObservabilityTime("not-a-date", "fr-CA")).toBe("not-a-date");
    expect(formatObservabilityTime("2027-01-01T12:00:00.000Z", "fr-CA")).toMatch(/2027/);
  });
});
