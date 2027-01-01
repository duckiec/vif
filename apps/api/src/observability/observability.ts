import type { AlertEvaluation, AlertSeverity, HealthState } from "@vif/domain";
import { z } from "zod";
import type { DependencyCheck } from "../common.js";

/** Validated hub heartbeat body (STEP-033). No secrets or PII are accepted. */
export const hubHeartbeatSchema = z
  .object({
    instanceId: z.string().trim().min(1).max(128),
    instanceName: z.string().trim().min(1).max(160).optional(),
    version: z.string().trim().min(1).max(64).optional(),
    status: z.enum(["ok", "degraded"]),
    syncLagMs: z.number().int().min(0).max(86_400_000).optional(),
    checks: z
      .record(
        z.string().min(1).max(64),
        z.union([z.string().max(120), z.number().finite(), z.boolean(), z.null()]),
      )
      .optional(),
  })
  .strict();

export type HubHeartbeatInput = z.infer<typeof hubHeartbeatSchema>;

export interface ApiComponentHealth {
  status: HealthState;
  database: DependencyCheck;
  redis: DependencyCheck;
  requestCount: number;
  errorRatePct: number;
  p95Ms: number;
  windowMinutes: number;
}

export interface SyncComponentHealth {
  status: HealthState;
  pendingCount: number;
  failedCount: number;
  dlqCount: number;
  openConflicts: number;
  lagSeconds: number;
  lastSyncAt: string | null;
}

export interface KdsComponentHealth {
  status: HealthState;
  online: boolean;
  viewers: number;
  activeTickets: number;
  lateTickets: number;
  oldestTicketMinutes: number;
  lateMinutes: number;
}

export interface PaymentsComponentHealth {
  status: HealthState;
  terminalCount: number;
  unhealthyTerminals: number;
  offlineTerminals: number;
  intentsLastWindow: number;
  failuresLastWindow: number;
  failureRatePct: number;
  windowMinutes: number;
}

export interface HubComponentHealth {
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
  api: ApiComponentHealth;
  sync: SyncComponentHealth;
  kds: KdsComponentHealth;
  payments: PaymentsComponentHealth;
  hub: HubComponentHealth;
}

export interface ObservabilityOverview {
  venueId: string;
  serverTime: string;
  overall: HealthState;
  environment: string;
  release: string;
  uptimeSeconds: number;
  components: ObservabilityComponents;
  alerts: Array<AlertEvaluation & { firedAt: string }>;
}

export interface ObservabilityDiagnostics extends ObservabilityOverview {
  service: string;
  nodeVersion: string;
  logBufferSize: number;
  thresholds: Record<string, number>;
  redactionPolicy: string;
  supportRunbook: string;
}

export interface PublicStatusComponent {
  status: HealthState;
}

export interface PublicStatusResponse {
  status: HealthState;
  updatedAt: string;
  components: Record<keyof ObservabilityComponents, PublicStatusComponent>;
  alerts: Array<{ ruleId: string; severity: AlertSeverity }>;
  supportPath: string;
  redactionPolicy: string;
}

export interface AlertEvaluationResult {
  venueId: string;
  evaluatedAt: string;
  alerts: Array<AlertEvaluation & { firedAt: string }>;
  resolvedRuleIds: string[];
  persisted: boolean;
}
