import { formatMoneyCents } from "./model";

export type MonerisTerminalHealth = "healthy" | "degraded" | "offline" | "unknown";

export interface MonerisTerminal {
  id: string;
  terminalId: string;
  label: string;
  status: "paired" | "unpaired";
  health: MonerisTerminalHealth;
  lastHealthCheckAt: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MonerisJob {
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

export interface MonerisSettlementDiscrepancy {
  field: string;
  localCents: number | null;
  remoteCents: number | null;
  deltaCents: number;
  toleranceCents: number;
  message: string;
}

export interface MonerisSettlement {
  id: string;
  businessDate: string;
  batchRef: string;
  status: "matched" | "discrepancy";
  remoteGrossCents: number;
  remoteRefundCents: number;
  remoteNetCents: number;
  remoteTipsCents: number;
  localGrossCents: number;
  localRefundCents: number;
  localNetCents: number;
  localTipsCents: number;
  posSalesCents: number | null;
  varianceCents: number;
  toleranceCents: number;
  discrepancies: MonerisSettlementDiscrepancy[];
  readbackAt: string;
}

export interface MonerisStatus {
  venueId: string;
  provider: "moneris";
  mode: "sandbox";
  state: "disconnected" | "connected" | "warning" | "reauth_required";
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
  terminals: MonerisTerminal[];
  connectivity: {
    pairedTerminals: number;
    healthyTerminals: number;
    offlineTerminals: number;
  };
  offlineQueue: {
    limitCents: number;
    queuedCount: number;
    oldestQueuedAt: string | null;
  };
  counts: {
    pending: number;
    processing: number;
    succeeded: number;
    failed: number;
    dlq: number;
  };
  jobs: MonerisJob[];
  errors: MonerisJob[];
  lastSyncAt: string | null;
  lastError: string | null;
  settlement: MonerisSettlement | null;
  retryPolicy: {
    maxAttempts: number;
    baseMs: number;
    maxMs: number;
  };
}

export interface PaymentRefund {
  id: string;
  paymentId: string;
  provider: "moneris";
  providerRef: string;
  amountCents: number;
  tipCents: number;
  reason: string;
  status: string;
  authCode: string | null;
  requestedBy: string | null;
  approvedBy: string | null;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  checkId: string;
  provider: string;
  providerRef: string | null;
  amountCents: number;
  tipCents: number;
  totalCents: number;
  status: string;
  authCode: string | null;
  refundedCents: number;
  refundStatus: "none" | "partial" | "full";
  refunds: PaymentRefund[];
  createdAt: string;
}

export interface PaymentIntentRecord {
  id: string;
  checkId: string;
  provider: "moneris";
  terminalId: string | null;
  amountCents: number;
  tipCents: number;
  chargeCents: number;
  status: string;
  providerRef: string | null;
  authCode: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  paymentId: string | null;
  manualReference: string | null;
  mode: "terminal" | "offline_queue" | "standalone";
  duplicate: boolean;
  timeline: Array<{ status: string; at: string }>;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface PaymentList {
  venueId: string;
  serverTime: string;
  payments: PaymentRecord[];
  intents: PaymentIntentRecord[];
  summary: {
    grossCents: number;
    refundsCents: number;
    netCents: number;
    count: number;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseMonerisStatus(value: unknown): MonerisStatus | null {
  if (!isRecord(value)) {
    return null;
  }
  if (
    typeof value.venueId !== "string" ||
    typeof value.state !== "string" ||
    !Array.isArray(value.terminals) ||
    !Array.isArray(value.errors)
  ) {
    return null;
  }
  return value as unknown as MonerisStatus;
}

export function parsePaymentList(value: unknown): PaymentList | null {
  if (!isRecord(value)) {
    return null;
  }
  if (
    typeof value.venueId !== "string" ||
    !Array.isArray(value.payments) ||
    !Array.isArray(value.intents)
  ) {
    return null;
  }
  return value as unknown as PaymentList;
}

export function monerisStateLabelKey(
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

export function monerisStateTone(state: string): "moss" | "amber" | "red" | "stone" {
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

export function terminalHealthKey(
  health: string,
): "healthHealthy" | "healthDegraded" | "healthOffline" | "healthUnknown" {
  switch (health) {
    case "healthy":
      return "healthHealthy";
    case "degraded":
      return "healthDegraded";
    case "offline":
      return "healthOffline";
    default:
      return "healthUnknown";
  }
}

export function terminalHealthTone(health: string): "moss" | "amber" | "red" | "stone" {
  switch (health) {
    case "healthy":
      return "moss";
    case "degraded":
      return "amber";
    case "offline":
      return "red";
    default:
      return "stone";
  }
}

export function monerisJobTypeKey(jobType: string): "jobTypePaymentForward" | "jobTypeSettlement" {
  return jobType === "settlement_readback" ? "jobTypeSettlement" : "jobTypePaymentForward";
}

export function monerisJobStatusKey(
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

export function monerisJobStatusTone(status: string): "moss" | "amber" | "red" | "stone" {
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

export function monerisErrorKey(
  code: string | null | undefined,
):
  | "errorReauth"
  | "errorNotConnected"
  | "errorUnavailable"
  | "errorTerminalOffline"
  | "errorGeneric" {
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
  if (normalized.includes("terminal_offline")) {
    return "errorTerminalOffline";
  }
  if (
    normalized.includes("unavailable") ||
    normalized.includes("outage") ||
    normalized.includes("timeout") ||
    normalized.includes("network")
  ) {
    return "errorUnavailable";
  }
  return "errorGeneric";
}

export function paymentStatusKey(
  status: string,
):
  | "paymentStatusApproved"
  | "paymentStatusRefunded"
  | "paymentStatusPartiallyRefunded"
  | "paymentStatusDeclined"
  | "paymentStatusFailed"
  | "paymentStatusVoided"
  | "paymentStatusOther" {
  switch (status) {
    case "approved":
      return "paymentStatusApproved";
    case "refunded":
      return "paymentStatusRefunded";
    case "partially_refunded":
      return "paymentStatusPartiallyRefunded";
    case "declined":
      return "paymentStatusDeclined";
    case "failed":
      return "paymentStatusFailed";
    case "voided":
      return "paymentStatusVoided";
    default:
      return "paymentStatusOther";
  }
}

export function paymentStatusTone(status: string): "moss" | "amber" | "red" | "stone" {
  switch (status) {
    case "approved":
      return "moss";
    case "partially_refunded":
      return "amber";
    case "refunded":
    case "declined":
    case "failed":
    case "voided":
      return "red";
    default:
      return "stone";
  }
}

export function refundStatusKey(
  status: string,
): "refundStatusNone" | "refundStatusPartial" | "refundStatusFull" {
  switch (status) {
    case "full":
      return "refundStatusFull";
    case "partial":
      return "refundStatusPartial";
    default:
      return "refundStatusNone";
  }
}

export function intentStatusKey(
  status: string,
):
  | "intentStatusApproved"
  | "intentStatusDeclined"
  | "intentStatusTimeout"
  | "intentStatusQueuedOffline"
  | "intentStatusSent"
  | "intentStatusWaiting"
  | "intentStatusFailed"
  | "intentStatusOther" {
  switch (status) {
    case "approved":
      return "intentStatusApproved";
    case "declined":
      return "intentStatusDeclined";
    case "timeout":
      return "intentStatusTimeout";
    case "queued_offline":
      return "intentStatusQueuedOffline";
    case "sent":
      return "intentStatusSent";
    case "waiting":
      return "intentStatusWaiting";
    case "failed":
      return "intentStatusFailed";
    default:
      return "intentStatusOther";
  }
}

export function intentStatusTone(status: string): "moss" | "amber" | "red" | "stone" {
  switch (status) {
    case "approved":
      return "moss";
    case "queued_offline":
    case "timeout":
    case "sent":
    case "waiting":
      return "amber";
    case "declined":
    case "failed":
      return "red";
    default:
      return "stone";
  }
}

export function intentModeKey(
  mode: string,
): "intentModeTerminal" | "intentModeOffline" | "intentModeStandalone" {
  switch (mode) {
    case "offline_queue":
      return "intentModeOffline";
    case "standalone":
      return "intentModeStandalone";
    default:
      return "intentModeTerminal";
  }
}

export function settlementFieldKey(field: string): "settlementFieldMoneris" | "settlementFieldPos" {
  return field === "pos_vs_vif" ? "settlementFieldPos" : "settlementFieldMoneris";
}

export function settlementDiscrepancyAmounts(
  discrepancy: MonerisSettlementDiscrepancy,
  locale: string,
): { local: string; other: string } {
  const localCents = discrepancy.localCents ?? 0;
  const remoteCents = discrepancy.remoteCents ?? discrepancy.localCents ?? 0;
  return {
    local: formatMoneyCents(locale, localCents),
    other: formatMoneyCents(locale, remoteCents),
  };
}
