export type LightspeedState = "disconnected" | "connected" | "warning" | "reauth_required";

export interface LightspeedJob {
  id: string;
  jobType: string;
  status: string;
  aggregateType: string;
  aggregateId: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  externalRef: string | null;
  nextAttemptAt: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface LightspeedUnmatchedItem {
  itemId: string;
  nameFr: string;
  nameEn: string;
  categoryId: string;
  categoryName: string;
  reason: string;
}

export interface LightspeedLastMenuSync {
  jobId: string;
  status: string;
  syncedAt: string | null;
  menuId: string | null;
  version: number | null;
  totalCategories: number;
  mappedCategories: number;
  totalItems: number;
  mappedItems: number;
  totalModifierGroups: number;
  mappedModifierGroups: number;
  totalModifierOptions: number;
  mappedModifierOptions: number;
  unmatchedItems: LightspeedUnmatchedItem[];
}

export interface LightspeedReconciliation {
  id: string;
  businessDate: string;
  status: "matched" | "discrepancy";
  localNetCents: number;
  remoteNetCents: number;
  localTaxCents: number;
  remoteTaxCents: number;
  localTipsCents: number;
  remoteTipsCents: number;
  localTotalCents: number;
  remoteTotalCents: number;
  varianceBps: number;
  toleranceBps: number;
  discrepancies: Array<Record<string, unknown>>;
  readbackAt: string;
}

export interface LightspeedStatus {
  venueId: string;
  provider: "lightspeed";
  mode: "sandbox";
  state: LightspeedState;
  connected: boolean;
  reauthRequired: boolean;
  serverTime: string;
  connection: {
    id: string;
    status: string;
    lastSyncAt: string | null;
    updatedAt: string | null;
    credentialsConfigured: boolean;
  } | null;
  token: {
    expiresAt: string | null;
    refreshedAt: string | null;
    revokedAt: string | null;
    hasRefreshToken: boolean;
  } | null;
  lastSyncAt: string | null;
  lastError: string | null;
  counts: {
    pending: number;
    processing: number;
    succeeded: number;
    failed: number;
    dlq: number;
  };
  jobs: LightspeedJob[];
  errors: LightspeedJob[];
  mappings: Record<string, number>;
  tableMapping: {
    mappedTables: number;
    totalTables: number;
  };
  lastMenuSync: LightspeedLastMenuSync | null;
  salesReconciliation: LightspeedReconciliation | null;
  retryPolicy: {
    maxAttempts: number;
    baseMs: number;
    maxMs: number;
  };
}

export const LIGHTSPEED_POLL_INTERVAL_MS = 10_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseLightspeedStatus(value: unknown): LightspeedStatus | null {
  if (!isRecord(value)) {
    return null;
  }
  if (
    typeof value.venueId !== "string" ||
    typeof value.state !== "string" ||
    !Array.isArray(value.jobs) ||
    !Array.isArray(value.errors)
  ) {
    return null;
  }
  return value as unknown as LightspeedStatus;
}

export function lightspeedStateLabelKey(
  state: string,
): "stateConnected" | "stateDisconnected" | "stateWarning" | "stateReauth" {
  switch (state) {
    case "connected":
      return "stateConnected";
    case "warning":
      return "stateWarning";
    case "reauth_required":
      return "stateReauth";
    default:
      return "stateDisconnected";
  }
}

export function lightspeedStateTone(state: string): "moss" | "amber" | "red" | "stone" {
  switch (state) {
    case "connected":
      return "moss";
    case "warning":
      return "amber";
    case "reauth_required":
      return "red";
    default:
      return "stone";
  }
}

export function lightspeedJobTypeKey(
  jobType: string,
): "jobTypeMenu" | "jobTypeTables" | "jobTypeOrder" | "jobTypeCheck" | "jobTypeSales" {
  switch (jobType) {
    case "menu_sync":
      return "jobTypeMenu";
    case "tables_sync":
      return "jobTypeTables";
    case "order_inject":
      return "jobTypeOrder";
    case "check_sync":
      return "jobTypeCheck";
    default:
      return "jobTypeSales";
  }
}

export function lightspeedJobStatusKey(
  status: string,
):
  | "jobStatusPending"
  | "jobStatusProcessing"
  | "jobStatusSucceeded"
  | "jobStatusFailed"
  | "jobStatusDlq" {
  switch (status) {
    case "pending":
      return "jobStatusPending";
    case "processing":
      return "jobStatusProcessing";
    case "succeeded":
      return "jobStatusSucceeded";
    case "dlq":
      return "jobStatusDlq";
    default:
      return "jobStatusFailed";
  }
}

export function lightspeedJobStatusTone(status: string): "moss" | "amber" | "red" | "stone" {
  switch (status) {
    case "succeeded":
      return "moss";
    case "pending":
    case "processing":
      return "amber";
    case "failed":
    case "dlq":
      return "red";
    default:
      return "stone";
  }
}

export function lightspeedErrorKey(
  code: string | null | undefined,
): "errorReauth" | "errorNotConnected" | "errorUnavailable" | "errorGeneric" {
  const normalized = (code ?? "").toLowerCase();
  if (
    normalized.includes("reauth") ||
    normalized.includes("invalid_grant") ||
    normalized.includes("revoked")
  ) {
    return "errorReauth";
  }
  if (normalized.includes("not_connected") || normalized.includes("disconnected")) {
    return "errorNotConnected";
  }
  if (
    normalized.includes("unavailable") ||
    normalized.includes("outage") ||
    normalized.includes("timeout") ||
    normalized.includes("network") ||
    normalized.includes("fail")
  ) {
    return "errorUnavailable";
  }
  return "errorGeneric";
}

export function discrepancyFieldKey(
  field: string,
): "discrepancyNet" | "discrepancyTax" | "discrepancyTips" | "discrepancyTotal" {
  switch (field) {
    case "netCents":
      return "discrepancyNet";
    case "taxCents":
      return "discrepancyTax";
    case "tipsCents":
      return "discrepancyTips";
    default:
      return "discrepancyTotal";
  }
}

export function formatVariancePercent(bps: number): string {
  if (!Number.isFinite(bps)) {
    return "0.00";
  }
  return (bps / 100).toFixed(2);
}

export function formatMoneyCents(locale: string, cents: number): string {
  return new Intl.NumberFormat(locale === "en-CA" ? "en-CA" : "fr-CA", {
    style: "currency",
    currency: "CAD",
  }).format(cents / 100);
}
