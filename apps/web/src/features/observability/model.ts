import type { AlertRuleId, AlertSeverity, HealthState } from "@vif/domain/observability";

export type ObservabilityComponentKey = "api" | "sync" | "kds" | "payments" | "hub";

export interface ApiHealth {
  status: HealthState;
  database: { status: "up" | "down"; latencyMs: number; error?: string };
  redis: { status: "up" | "down"; latencyMs: number; error?: string };
  requestCount: number;
  errorRatePct: number;
  p95Ms: number;
  windowMinutes: number;
}

export interface SyncHealth {
  status: HealthState;
  pendingCount: number;
  failedCount: number;
  dlqCount: number;
  openConflicts: number;
  lagSeconds: number;
  lastSyncAt: string | null;
}

export interface KdsHealth {
  status: HealthState;
  online: boolean;
  viewers: number;
  activeTickets: number;
  lateTickets: number;
  oldestTicketMinutes: number;
  lateMinutes: number;
}

export interface PaymentsHealth {
  status: HealthState;
  terminalCount: number;
  unhealthyTerminals: number;
  offlineTerminals: number;
  intentsLastWindow: number;
  failuresLastWindow: number;
  failureRatePct: number;
  windowMinutes: number;
}

export interface HubHealth {
  status: HealthState;
  instanceId: string | null;
  instanceName: string | null;
  version: string | null;
  reportedStatus: "ok" | "degraded" | "offline" | "unknown";
  lastSeenAt: string | null;
  lastSeenSeconds: number | null;
  syncLagMs: number;
  checks: Record<string, unknown>;
}

export interface ObservabilityComponents {
  api: ApiHealth;
  sync: SyncHealth;
  kds: KdsHealth;
  payments: PaymentsHealth;
  hub: HubHealth;
}

export interface ObservabilityAlert {
  ruleId: AlertRuleId;
  component: ObservabilityComponentKey;
  severity: AlertSeverity;
  fired: boolean;
  value: number;
  threshold: number;
  firedAt: string;
}

export interface ObservabilityOverview {
  venueId: string;
  serverTime: string;
  overall: HealthState;
  environment: string;
  release: string;
  uptimeSeconds: number;
  components: ObservabilityComponents;
  alerts: ObservabilityAlert[];
}

export interface AlertEvaluationResult {
  venueId: string;
  evaluatedAt: string;
  alerts: ObservabilityAlert[];
  resolvedRuleIds: string[];
  persisted: boolean;
}

export interface PublicStatus {
  status: HealthState;
  updatedAt: string;
  components: Record<ObservabilityComponentKey, { status: HealthState }>;
  alerts: Array<{ ruleId: string; severity: AlertSeverity }>;
  supportPath: string;
}

const HEALTH_STATES: ReadonlyArray<HealthState> = ["ok", "degraded", "down", "unknown"];
const ALERT_SEVERITIES: ReadonlyArray<AlertSeverity> = ["warning", "critical"];
const COMPONENTS: ReadonlyArray<ObservabilityComponentKey> = [
  "api",
  "sync",
  "kds",
  "payments",
  "hub",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asHealthState(value: unknown): HealthState {
  return typeof value === "string" && (HEALTH_STATES as ReadonlyArray<string>).includes(value)
    ? (value as HealthState)
    : "unknown";
}

function asSeverity(value: unknown): AlertSeverity {
  return typeof value === "string" && (ALERT_SEVERITIES as ReadonlyArray<string>).includes(value)
    ? (value as AlertSeverity)
    : "warning";
}

function asComponent(value: unknown): ObservabilityComponentKey {
  return typeof value === "string" && (COMPONENTS as ReadonlyArray<string>).includes(value)
    ? (value as ObservabilityComponentKey)
    : "api";
}

function parseDependency(value: unknown): {
  status: "up" | "down";
  latencyMs: number;
  error?: string;
} {
  if (!isRecord(value)) {
    return { status: "down", latencyMs: 0 };
  }
  const parsed: { status: "up" | "down"; latencyMs: number; error?: string } = {
    status: value.status === "up" ? "up" : "down",
    latencyMs: asNumber(value.latencyMs),
  };
  if (typeof value.error === "string" && value.error.length > 0) {
    parsed.error = value.error;
  }
  return parsed;
}

function parseAlert(value: unknown): ObservabilityAlert | null {
  if (!isRecord(value) || typeof value.ruleId !== "string") {
    return null;
  }
  return {
    ruleId: value.ruleId as AlertRuleId,
    component: asComponent(value.component),
    severity: asSeverity(value.severity),
    fired: value.fired !== false,
    value: asNumber(value.value),
    threshold: asNumber(value.threshold),
    firedAt: asString(value.firedAt),
  };
}

function parseChecks(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    return {};
  }
  return { ...value };
}

export function parseObservabilityOverview(value: unknown): ObservabilityOverview | null {
  if (
    !isRecord(value) ||
    typeof value.venueId !== "string" ||
    typeof value.serverTime !== "string"
  ) {
    return null;
  }
  const components = isRecord(value.components) ? value.components : {};
  const api = isRecord(components.api) ? components.api : {};
  const sync = isRecord(components.sync) ? components.sync : {};
  const kds = isRecord(components.kds) ? components.kds : {};
  const payments = isRecord(components.payments) ? components.payments : {};
  const hub = isRecord(components.hub) ? components.hub : {};
  const alerts = Array.isArray(value.alerts)
    ? value.alerts.map(parseAlert).filter((alert): alert is ObservabilityAlert => alert !== null)
    : [];
  const lastSeenSeconds =
    typeof hub.lastSeenSeconds === "number" && Number.isFinite(hub.lastSeenSeconds)
      ? hub.lastSeenSeconds
      : null;
  return {
    venueId: value.venueId,
    serverTime: value.serverTime,
    overall: asHealthState(value.overall),
    environment: asString(value.environment, "unknown"),
    release: asString(value.release, "dev"),
    uptimeSeconds: asNumber(value.uptimeSeconds),
    components: {
      api: {
        status: asHealthState(api.status),
        database: parseDependency(api.database),
        redis: parseDependency(api.redis),
        requestCount: asNumber(api.requestCount),
        errorRatePct: asNumber(api.errorRatePct),
        p95Ms: asNumber(api.p95Ms),
        windowMinutes: asNumber(api.windowMinutes, 5),
      },
      sync: {
        status: asHealthState(sync.status),
        pendingCount: asNumber(sync.pendingCount),
        failedCount: asNumber(sync.failedCount),
        dlqCount: asNumber(sync.dlqCount),
        openConflicts: asNumber(sync.openConflicts),
        lagSeconds: asNumber(sync.lagSeconds),
        lastSyncAt: typeof sync.lastSyncAt === "string" ? sync.lastSyncAt : null,
      },
      kds: {
        status: asHealthState(kds.status),
        online: kds.online === true,
        viewers: asNumber(kds.viewers),
        activeTickets: asNumber(kds.activeTickets),
        lateTickets: asNumber(kds.lateTickets),
        oldestTicketMinutes: asNumber(kds.oldestTicketMinutes),
        lateMinutes: asNumber(kds.lateMinutes, 8),
      },
      payments: {
        status: asHealthState(payments.status),
        terminalCount: asNumber(payments.terminalCount),
        unhealthyTerminals: asNumber(payments.unhealthyTerminals),
        offlineTerminals: asNumber(payments.offlineTerminals),
        intentsLastWindow: asNumber(payments.intentsLastWindow),
        failuresLastWindow: asNumber(payments.failuresLastWindow),
        failureRatePct: asNumber(payments.failureRatePct),
        windowMinutes: asNumber(payments.windowMinutes, 15),
      },
      hub: {
        status: asHealthState(hub.status),
        instanceId: typeof hub.instanceId === "string" ? hub.instanceId : null,
        instanceName: typeof hub.instanceName === "string" ? hub.instanceName : null,
        version: typeof hub.version === "string" ? hub.version : null,
        reportedStatus:
          hub.reportedStatus === "ok" ||
          hub.reportedStatus === "degraded" ||
          hub.reportedStatus === "offline"
            ? hub.reportedStatus
            : "unknown",
        lastSeenAt: typeof hub.lastSeenAt === "string" ? hub.lastSeenAt : null,
        lastSeenSeconds,
        syncLagMs: asNumber(hub.syncLagMs),
        checks: parseChecks(hub.checks),
      },
    },
    alerts,
  };
}

export function parseAlertEvaluationResult(value: unknown): AlertEvaluationResult | null {
  if (
    !isRecord(value) ||
    typeof value.venueId !== "string" ||
    typeof value.evaluatedAt !== "string"
  ) {
    return null;
  }
  const alerts = Array.isArray(value.alerts)
    ? value.alerts.map(parseAlert).filter((alert): alert is ObservabilityAlert => alert !== null)
    : [];
  const resolvedRuleIds = Array.isArray(value.resolvedRuleIds)
    ? value.resolvedRuleIds.filter((entry): entry is string => typeof entry === "string")
    : [];
  return {
    venueId: value.venueId,
    evaluatedAt: value.evaluatedAt,
    alerts,
    resolvedRuleIds,
    persisted: value.persisted === true,
  };
}

export function parsePublicStatus(value: unknown): PublicStatus | null {
  if (!isRecord(value) || typeof value.updatedAt !== "string") {
    return null;
  }
  const components = isRecord(value.components) ? value.components : {};
  const parsedComponents = {} as Record<ObservabilityComponentKey, { status: HealthState }>;
  for (const key of COMPONENTS) {
    const entry = components[key];
    parsedComponents[key] = {
      status: asHealthState(isRecord(entry) ? entry.status : undefined),
    };
  }
  const alerts = Array.isArray(value.alerts)
    ? value.alerts
        .filter(
          (entry): entry is { ruleId: string; severity?: unknown } =>
            isRecord(entry) && typeof entry.ruleId === "string",
        )
        .map((entry) => ({ ruleId: entry.ruleId, severity: asSeverity(entry.severity) }))
    : [];
  return {
    status: asHealthState(value.status),
    updatedAt: value.updatedAt,
    components: parsedComponents,
    alerts,
    supportPath: asString(value.supportPath, "/support"),
  };
}

export function healthLabelKey(
  state: HealthState,
):
  | "observability.states.ok"
  | "observability.states.degraded"
  | "observability.states.down"
  | "observability.states.unknown" {
  switch (state) {
    case "ok":
      return "observability.states.ok";
    case "degraded":
      return "observability.states.degraded";
    case "down":
      return "observability.states.down";
    default:
      return "observability.states.unknown";
  }
}

export function healthTone(state: HealthState): "moss" | "amber" | "red" | "stone" {
  switch (state) {
    case "ok":
      return "moss";
    case "degraded":
      return "amber";
    case "down":
      return "red";
    default:
      return "stone";
  }
}

export function overallTone(state: HealthState): "moss" | "amber" | "red" | "stone" {
  return healthTone(state);
}

export function alertSeverityTone(severity: AlertSeverity): "amber" | "red" {
  return severity === "critical" ? "red" : "amber";
}

export function alertRuleKey(ruleId: string): string {
  const keys: Record<string, string> = {
    api_down: "observability.alertApiDown",
    api_error_rate: "observability.alertApiErrorRate",
    sync_lag: "observability.alertSyncLag",
    sync_dlq: "observability.alertSyncDlq",
    payment_failure_spike: "observability.alertPaymentFailureSpike",
    kds_offline: "observability.alertKdsOffline",
    hub_offline: "observability.alertHubOffline",
  };
  return keys[ruleId] ?? "observability.alertApiDown";
}

export function componentTestId(component: ObservabilityComponentKey): string {
  return `health-card-${component}`;
}

export function checkText(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "—";
}

export function formatObservabilityTime(iso: string | null, locale: string): string {
  if (!iso) {
    return "—";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}
