export interface ComplianceRetentionEntry {
  id: string;
  value: number;
  unit: string;
  category: string;
  immutable: boolean;
}

export interface ComplianceSubprocessor {
  id: string;
  name: string;
  purpose: string;
  region: string;
  mode: "active" | "optional" | "sandbox";
}

export interface ComplianceLastRun {
  id: string;
  actorId: string | null;
  summary: Record<string, unknown> | null;
  createdAt: string;
}

export interface ComplianceStatus {
  tenant: { id: string; name: string };
  privacyNoticeVersion: string;
  privacyOfficer: {
    name: string;
    email: string;
    roleFr: string;
    roleEn: string;
  };
  pia: {
    version: string;
    status: string;
    signedAt: string;
    signedBy: string;
    checklist: string[];
  };
  retentionPolicy: Record<string, number>;
  retentionSchedule: ComplianceRetentionEntry[];
  subprocessors: ComplianceSubprocessor[];
  counts: {
    totalGuests: number;
    anonymizedGuests: number;
    legalHoldGuests: number;
    deletionRequestedGuests: number;
    openActivityGuests: number;
    eligibleForRetention: number;
    eligibleInactive: number;
    eligibleDeletionRequested: number;
    expiredExports: number;
  };
  lastRun: ComplianceLastRun | null;
  canRunRetention: boolean;
  serverTime: string;
}

export interface ComplianceRetentionSummary {
  scanned: number;
  anonymized: number;
  deletionRequested: number;
  inactive24Months: number;
  skippedLegalHold: number;
  skippedOpenActivity: number;
  skippedActive: number;
  expiredExportsDeleted: number;
}

export interface ComplianceRetentionResult {
  runId: string | null;
  tenantId: string;
  asOf: string;
  performedAt: string;
  dryRun: boolean;
  summary: ComplianceRetentionSummary;
  expiredExportsEligible?: number;
}

const retentionKeyById: Record<string, string> = {
  fiscal_records: "retentionFiscal",
  guest_data: "retentionGuestData",
  audit_logs: "retentionAuditLogs",
  payment_references: "retentionPaymentRefs",
  backups_pitr: "retentionBackupsPitr",
  backup_archives: "retentionBackupArchives",
  guest_exports: "retentionGuestExports",
};

export function retentionLabelKey(id: string): string {
  return retentionKeyById[id] ?? "retentionGuestData";
}

export function subprocessorModeKey(mode: string): string {
  if (mode === "active") {
    return "subprocessorModeActive";
  }
  if (mode === "optional") {
    return "subprocessorModeOptional";
  }
  return "subprocessorModeSandbox";
}

export function complianceRunErrorKey(status: number): string {
  if (status === 403) {
    return "runForbidden";
  }
  return "runError";
}

export function lastRunNumber(summary: Record<string, unknown> | null, key: string): number {
  const value = summary?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function formatComplianceDate(iso: string, locale: string): string {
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
  }).format(date);
}
