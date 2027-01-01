/**
 * Observability and support contracts shared by the API, web, hub heartbeat,
 * diagnostics, alerts, and tests (STEP-033). Browser-safe: no Node built-ins.
 */

export const OBSERVABILITY_COMPONENTS = ["api", "sync", "kds", "payments", "hub"] as const;
export type ObservabilityComponent = (typeof OBSERVABILITY_COMPONENTS)[number];

export const HEALTH_STATES = ["ok", "degraded", "down", "unknown"] as const;
export type HealthState = (typeof HEALTH_STATES)[number];

/**
 * Operational alert thresholds from PLAN.md 3.10 plus the KDS/payment windows
 * used by the dashboard. Values are deliberately shared by API evaluation,
 * documentation, and tests.
 */
export const OBSERVABILITY_THRESHOLDS = {
  apiErrorRatePct: 5,
  apiErrorMinRequests: 5,
  syncLagSeconds: 60,
  syncLagCriticalSeconds: 180,
  syncDlqCount: 1,
  paymentFailureWindowMinutes: 15,
  paymentFailureSpikeCount: 3,
  paymentFailureRatePct: 20,
  paymentFailureRateMinIntents: 5,
  kdsOfflineMinutes: 5,
  kdsLateMinutes: 8,
  hubOfflineSeconds: 120,
} as const;

export const ALERT_RULE_IDS = [
  "api_down",
  "api_error_rate",
  "sync_lag",
  "sync_dlq",
  "payment_failure_spike",
  "kds_offline",
  "hub_offline",
] as const;
export type AlertRuleId = (typeof ALERT_RULE_IDS)[number];

export const ALERT_SEVERITIES = ["warning", "critical"] as const;
export type AlertSeverity = (typeof ALERT_SEVERITIES)[number];

export const ALERT_RULES: ReadonlyArray<{
  id: AlertRuleId;
  component: ObservabilityComponent;
  defaultSeverity: AlertSeverity;
}> = [
  { id: "api_down", component: "api", defaultSeverity: "critical" },
  { id: "api_error_rate", component: "api", defaultSeverity: "critical" },
  { id: "sync_lag", component: "sync", defaultSeverity: "warning" },
  { id: "sync_dlq", component: "sync", defaultSeverity: "critical" },
  { id: "payment_failure_spike", component: "payments", defaultSeverity: "warning" },
  { id: "kds_offline", component: "kds", defaultSeverity: "warning" },
  { id: "hub_offline", component: "hub", defaultSeverity: "warning" },
];

export interface AlertMetricsInput {
  api: {
    healthy: boolean;
    requestCount: number;
    errorRatePct: number;
  };
  sync: {
    lagSeconds: number;
    pendingCount: number;
    dlqCount: number;
    openConflicts: number;
  };
  kds: {
    online: boolean;
    activeTickets: number;
    lateTickets: number;
    oldestTicketMinutes: number;
  };
  payments: {
    intentsLastWindow: number;
    failuresLastWindow: number;
    offlineTerminals: number;
  };
  hub: {
    status: "ok" | "degraded" | "offline" | "unknown";
    lastSeenSeconds: number | null;
  };
}

export interface AlertEvaluation {
  ruleId: AlertRuleId;
  component: ObservabilityComponent;
  severity: AlertSeverity;
  fired: boolean;
  value: number;
  threshold: number;
}

function nonNegative(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function ruleComponent(ruleId: AlertRuleId): ObservabilityComponent {
  return ALERT_RULES.find((rule) => rule.id === ruleId)?.component ?? "api";
}

function evaluation(
  ruleId: AlertRuleId,
  fired: boolean,
  severity: AlertSeverity,
  value: number,
  threshold: number,
): AlertEvaluation {
  return {
    ruleId,
    component: ruleComponent(ruleId),
    severity,
    fired,
    value: round2(value),
    threshold: round2(threshold),
  };
}

/** True when payments failed enough times (or at a high rate) in the window. */
export function isPaymentFailureSpike(input: {
  intentsLastWindow: number;
  failuresLastWindow: number;
}): boolean {
  const failures = nonNegative(input.failuresLastWindow);
  const intents = nonNegative(input.intentsLastWindow);
  if (failures >= OBSERVABILITY_THRESHOLDS.paymentFailureSpikeCount) {
    return true;
  }
  if (intents < OBSERVABILITY_THRESHOLDS.paymentFailureRateMinIntents) {
    return false;
  }
  const failureRatePct = intents === 0 ? 0 : (failures / intents) * 100;
  return failureRatePct >= OBSERVABILITY_THRESHOLDS.paymentFailureRatePct;
}

/**
 * Evaluates every operational alert rule. Pure and deterministic so the API
 * scheduler, manual alert test, dashboard, and unit tests share one policy.
 */
export function evaluateAlerts(input: AlertMetricsInput): AlertEvaluation[] {
  const t = OBSERVABILITY_THRESHOLDS;
  const apiErrorRate = nonNegative(input.api.errorRatePct);
  const syncLag = nonNegative(input.sync.lagSeconds);
  const syncDlq = nonNegative(input.sync.dlqCount);
  const paymentFailures = nonNegative(input.payments.failuresLastWindow);
  const paymentSpike = isPaymentFailureSpike(input.payments);
  const kdsOffline =
    !input.kds.online &&
    (nonNegative(input.kds.activeTickets) > 0 ||
      nonNegative(input.kds.oldestTicketMinutes) > t.kdsOfflineMinutes);
  const hubLastSeen = input.hub.lastSeenSeconds;
  const hubOffline =
    input.hub.status === "offline" || (hubLastSeen !== null && hubLastSeen > t.hubOfflineSeconds);
  const apiDown = !input.api.healthy;
  const apiErrorRateFired =
    input.api.requestCount >= t.apiErrorMinRequests && apiErrorRate > t.apiErrorRatePct;

  return [
    evaluation("api_down", apiDown, "critical", apiDown ? 1 : 0, 1),
    evaluation("api_error_rate", apiErrorRateFired, "critical", apiErrorRate, t.apiErrorRatePct),
    evaluation(
      "sync_lag",
      syncLag > t.syncLagSeconds,
      syncLag > t.syncLagCriticalSeconds ? "critical" : "warning",
      syncLag,
      t.syncLagSeconds,
    ),
    evaluation("sync_dlq", syncDlq >= t.syncDlqCount, "critical", syncDlq, t.syncDlqCount),
    evaluation(
      "payment_failure_spike",
      paymentSpike,
      paymentFailures >= t.paymentFailureSpikeCount * 2 ? "critical" : "warning",
      paymentFailures,
      t.paymentFailureSpikeCount,
    ),
    evaluation("kds_offline", kdsOffline, "warning", input.kds.activeTickets, 1),
    evaluation("hub_offline", hubOffline, "warning", hubLastSeen ?? 0, t.hubOfflineSeconds),
  ];
}

export function evaluateApiHealth(input: { databaseUp: boolean; redisUp: boolean }): HealthState {
  if (!input.databaseUp) {
    return "down";
  }
  if (!input.redisUp) {
    return "degraded";
  }
  return "ok";
}

export function evaluateSyncHealth(input: {
  lagSeconds: number;
  dlqCount: number;
  failedCount: number;
  openConflicts: number;
}): HealthState {
  if (
    nonNegative(input.dlqCount) > 0 ||
    nonNegative(input.lagSeconds) > OBSERVABILITY_THRESHOLDS.syncLagCriticalSeconds
  ) {
    return "down";
  }
  if (
    nonNegative(input.lagSeconds) > OBSERVABILITY_THRESHOLDS.syncLagSeconds ||
    nonNegative(input.failedCount) > 0 ||
    nonNegative(input.openConflicts) > 0
  ) {
    return "degraded";
  }
  return "ok";
}

export function evaluateKdsHealth(input: {
  online: boolean;
  activeTickets: number;
  lateTickets: number;
}): HealthState {
  if (input.online) {
    return nonNegative(input.lateTickets) > 0 ? "degraded" : "ok";
  }
  return nonNegative(input.activeTickets) > 0 ? "down" : "unknown";
}

export function evaluatePaymentsHealth(input: {
  terminalCount: number;
  unhealthyTerminals: number;
  offlineTerminals: number;
  intentsLastWindow: number;
  failuresLastWindow: number;
}): HealthState {
  if (isPaymentFailureSpike(input)) {
    return "degraded";
  }
  const terminals = nonNegative(input.terminalCount);
  if (terminals === 0) {
    return nonNegative(input.intentsLastWindow) > 0 ? "ok" : "unknown";
  }
  if (nonNegative(input.offlineTerminals) >= terminals) {
    return "down";
  }
  if (nonNegative(input.unhealthyTerminals) > 0) {
    return "degraded";
  }
  return "ok";
}

export function evaluateHubHealth(input: {
  status: "ok" | "degraded" | "offline" | "unknown";
  lastSeenSeconds: number | null;
}): HealthState {
  if (
    input.lastSeenSeconds !== null &&
    input.lastSeenSeconds > OBSERVABILITY_THRESHOLDS.hubOfflineSeconds
  ) {
    return "down";
  }
  switch (input.status) {
    case "ok":
      return "ok";
    case "degraded":
      return "degraded";
    case "offline":
      return "down";
    default:
      return "unknown";
  }
}

/** Aggregates component health: down > degraded > unknown > ok. */
export function overallHealth(states: ReadonlyArray<HealthState>): HealthState {
  if (states.includes("down")) {
    return "down";
  }
  if (states.includes("degraded")) {
    return "degraded";
  }
  if (states.length > 0 && states.every((state) => state === "unknown")) {
    return "unknown";
  }
  return "ok";
}

export const LOG_BUNDLE_POLICY = "vif-log-bundle-v1";

/** Keys that must never leave the process in logs, diagnostics, or bundles. */
export const OBSERVABILITY_SENSITIVE_KEY_PATTERN =
  /^(password|newPassword|currentPassword|password_hash|passwordHash|token|accessToken|refreshToken|challengeToken|secret|mfaSecret|mfa_secret|authorization|cookie|set-cookie|x-api-key|apiKey|cardNumber|card_number|pan|cvv|cvc|trackData|track_data|email|courriel|phone|telephone|tel|recipient|address|adresse|notes?|allergens?|userId|user_id|actorId|actor_id|guestId|guest_id|sessionId|session_id|ip|ipAddress|name|nom)$/i;

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;
const CARD_PATTERN = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g;
const PHONE_PATTERN = /(?<!\d)(?:\+?1[-.\s]?)?(?:\(\d{3}\)|\d{3})[-.\s]?\d{3}[-.\s]?\d{4}(?!\d)/g;

/** Removes emails, phone numbers, card-like sequences, and bearer/token strings. */
export function sanitizeObservabilityText(value: string): string {
  return value
    .replace(BEARER_PATTERN, "Bearer [redacted]")
    .replace(JWT_PATTERN, "[redacted-token]")
    .replace(EMAIL_PATTERN, "[redacted-email]")
    .replace(CARD_PATTERN, "[redacted-card]")
    .replace(PHONE_PATTERN, "[redacted-phone]");
}

function sanitizeLogPath(value: string): string {
  const queryIndex = value.indexOf("?");
  if (queryIndex < 0) {
    return sanitizeObservabilityText(value);
  }
  return `${sanitizeObservabilityText(value.slice(0, queryIndex))}?[redacted]`;
}

function sanitizeLogValue(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value === "string") {
    return sanitizeObservabilityText(value);
  }
  if (typeof value === "number" || typeof value === "boolean" || value === null) {
    return value;
  }
  if (value === undefined) {
    return undefined;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeLogValue(item, seen));
  }
  if (typeof value === "object") {
    if (seen.has(value)) {
      return "[circular]";
    }
    seen.add(value);
    const output: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (OBSERVABILITY_SENSITIVE_KEY_PATTERN.test(key)) {
        output[key] = "[redacted]";
        continue;
      }
      if (key === "path" || key === "url") {
        output[key] =
          typeof child === "string" ? sanitizeLogPath(child) : sanitizeLogValue(child, seen);
        continue;
      }
      output[key] = sanitizeLogValue(child, seen);
    }
    return output;
  }
  return String(value);
}

/** Returns a deep copy of a log entry with secrets and PII removed. */
export function sanitizeLogEntry(
  entry: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  const seen = new WeakSet<object>();
  for (const [key, value] of Object.entries(entry)) {
    if (OBSERVABILITY_SENSITIVE_KEY_PATTERN.test(key)) {
      output[key] = "[redacted]";
      continue;
    }
    if (key === "path" || key === "url") {
      output[key] =
        typeof value === "string" ? sanitizeLogPath(value) : sanitizeLogValue(value, seen);
      continue;
    }
    output[key] = sanitizeLogValue(value, seen);
  }
  return output;
}

/** Sanitizes a batch of log entries before exporting a support bundle. */
export function sanitizeLogBundle(
  entries: ReadonlyArray<Readonly<Record<string, unknown>>>,
): Record<string, unknown>[] {
  return entries.map((entry) => sanitizeLogEntry(entry));
}
