/**
 * Pure privacy/compliance rules shared by the API, web compliance panel,
 * scripts, and tests (STEP-030): privacy notice/PIA metadata, retention
 * schedule, guest retention eligibility, subcontractor/DPA register,
 * Quebec tip policy, and French-audit critical flows.
 *
 * Browser-safe: no Node built-ins.
 */

export const COMPLIANCE_PRIVACY_NOTICE_VERSION = "2026-12-31";

export const COMPLIANCE_PRIVACY_OFFICER = {
  name: "Élise Bouchard",
  email: "confidentialite@maison-orme.example",
  roleFr: "Propriétaire et responsable de la protection des renseignements personnels",
  roleEn: "Owner and Privacy Officer",
} as const;

export const PIA_CHECKLIST_IDS = [
  "data_map",
  "necessity_proportionality",
  "consent_notice",
  "retention_deletion",
  "access_portability",
  "security_safeguards",
  "cross_border_transfer",
  "subprocessors_dpa",
  "breach_notification",
  "privacy_officer_signoff",
] as const;

export type PiaChecklistId = (typeof PIA_CHECKLIST_IDS)[number];

export const COMPLIANCE_PIA = {
  version: "1.0",
  status: "signed",
  signedAt: "2026-12-31",
  signedBy: COMPLIANCE_PRIVACY_OFFICER.name,
  checklist: PIA_CHECKLIST_IDS,
} as const;

export const RETENTION_POLICY = {
  fiscalRecordsYears: 6,
  guestInactiveMonths: 24,
  auditLogsMonths: 24,
  paymentReferencesYears: 7,
  backupsPitrDays: 35,
  backupArchivesMonths: 12,
  guestExportMinutes: 15,
  accessRequestTargetHours: 24,
  deletionTargetDays: 30,
} as const;

export type RetentionScheduleId =
  | "fiscal_records"
  | "guest_data"
  | "audit_logs"
  | "payment_references"
  | "backups_pitr"
  | "backup_archives"
  | "guest_exports";

export interface RetentionScheduleEntry {
  id: RetentionScheduleId;
  value: number;
  unit: "hours" | "days" | "minutes" | "months" | "years";
  category: "accounting" | "audit" | "backup" | "fiscal" | "privacy";
  immutable: boolean;
}

export const RETENTION_SCHEDULE: ReadonlyArray<RetentionScheduleEntry> = [
  {
    id: "fiscal_records",
    value: RETENTION_POLICY.fiscalRecordsYears,
    unit: "years",
    category: "fiscal",
    immutable: true,
  },
  {
    id: "guest_data",
    value: RETENTION_POLICY.guestInactiveMonths,
    unit: "months",
    category: "privacy",
    immutable: false,
  },
  {
    id: "audit_logs",
    value: RETENTION_POLICY.auditLogsMonths,
    unit: "months",
    category: "audit",
    immutable: true,
  },
  {
    id: "payment_references",
    value: RETENTION_POLICY.paymentReferencesYears,
    unit: "years",
    category: "accounting",
    immutable: true,
  },
  {
    id: "backups_pitr",
    value: RETENTION_POLICY.backupsPitrDays,
    unit: "days",
    category: "backup",
    immutable: false,
  },
  {
    id: "backup_archives",
    value: RETENTION_POLICY.backupArchivesMonths,
    unit: "months",
    category: "backup",
    immutable: false,
  },
  {
    id: "guest_exports",
    value: RETENTION_POLICY.guestExportMinutes,
    unit: "minutes",
    category: "privacy",
    immutable: false,
  },
];

export type SubprocessorMode = "active" | "optional" | "sandbox";

export interface ComplianceSubprocessor {
  id: string;
  name: string;
  purpose: string;
  region: string;
  mode: SubprocessorMode;
}

/** Subprocessor / DPA register (the full DPA template lives in docs/dpa.md). */
export const COMPLIANCE_SUBPROCESSORS: ReadonlyArray<ComplianceSubprocessor> = [
  {
    id: "fly_io",
    name: "Fly.io",
    purpose: "Hosting compute and managed Postgres (Toronto yyz / ca-central-1)",
    region: "Canada",
    mode: "active",
  },
  {
    id: "sentry",
    name: "Sentry",
    purpose: "Error monitoring only when a DSN is configured; PII/headers/cookies scrubbed",
    region: "Optional (US/EU depending on DSN)",
    mode: "optional",
  },
  {
    id: "twilio",
    name: "Twilio",
    purpose: "SMS confirmations/reminders/waitlist/marketing (sandbox contract fake in pilot)",
    region: "Sandbox",
    mode: "sandbox",
  },
  {
    id: "postmark",
    name: "Postmark",
    purpose: "Transactional and marketing email (sandbox contract fake in pilot)",
    region: "Sandbox",
    mode: "sandbox",
  },
  {
    id: "lightspeed",
    name: "Lightspeed",
    purpose: "POS menu/table/order/sales synchronization (sandbox contract fake in pilot)",
    region: "Sandbox",
    mode: "sandbox",
  },
  {
    id: "moneris",
    name: "Moneris",
    purpose: "Card-present terminal payments (sandbox contract fake; no card data stored)",
    region: "Sandbox",
    mode: "sandbox",
  },
  {
    id: "quickbooks",
    name: "QuickBooks",
    purpose: "Daily close accounting export (sandbox contract fake in pilot)",
    region: "Sandbox",
    mode: "sandbox",
  },
];

export const COMPLIANCE_TIP_POLICY = {
  presetsBps: [1500, 1800, 2000] as const,
  neutralPreselection: false,
  equalWeightPresets: true,
  basis: "pre_tax_subtotal",
  customTipAlwaysVisible: true,
  serviceChargeTreatedAsTip: true,
  cardFeesDeductedFromTips: false,
} as const;

export const FRENCH_AUDIT_CRITICAL_FLOW_IDS = [
  "login",
  "manager_shell",
  "dashboard",
  "host_board",
  "reservations",
  "guests",
  "menu_qr",
  "kds",
  "tablet_host",
  "tablet_server",
  "checks_payments",
  "close",
] as const;

export type FrenchAuditCriticalFlow = (typeof FRENCH_AUDIT_CRITICAL_FLOW_IDS)[number];

function toValidDate(value: Date | string): Date | null {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Subtracts calendar months in UTC, clamping to the last day of the target
 * month (e.g. Mar 31 - 1 month = Feb 28/29). DST-safe because UTC is used.
 */
export function subtractUtcMonths(value: Date | string, months: number): Date {
  const base = toValidDate(value);
  if (!base) {
    return new Date(Number.NaN);
  }
  const wholeMonths = Math.trunc(months);
  const day = base.getUTCDate();
  const shifted = new Date(
    Date.UTC(
      base.getUTCFullYear(),
      base.getUTCMonth() - wholeMonths,
      1,
      base.getUTCHours(),
      base.getUTCMinutes(),
      base.getUTCSeconds(),
      base.getUTCMilliseconds(),
    ),
  );
  const lastDay = new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 0),
  ).getUTCDate();
  shifted.setUTCDate(Math.min(day, lastDay));
  return shifted;
}

export function guestRetentionCutoff(
  asOf: Date | string = new Date(),
  months: number = RETENTION_POLICY.guestInactiveMonths,
): Date {
  return subtractUtcMonths(asOf, months);
}

export interface GuestRetentionInput {
  createdAt: Date | string;
  lastActivityAt?: Date | string | null;
  anonymizedAt?: Date | string | null;
  deletionRequestedAt?: Date | string | null;
  legalHold?: boolean;
  hasOpenActivity?: boolean;
}

export type GuestRetentionReason =
  | "already_anonymized"
  | "legal_hold"
  | "deletion_requested"
  | "open_activity"
  | "inactive_24_months"
  | "active";

export interface GuestRetentionDecision {
  action: "anonymize" | "skip";
  reason: GuestRetentionReason;
  cutoffAt: string | null;
  basisAt: string | null;
}

/**
 * Decides whether a guest profile is retained or anonymized.
 *
 * Precedence: already anonymized -> legal hold -> explicit deletion request
 * (once no open activity remains) -> open activity -> 24-month inactivity
 * (based on last visit/reservation/waitlist or creation date) -> active.
 * Legal hold always wins over a deletion request.
 */
export function evaluateGuestRetention(
  input: GuestRetentionInput,
  asOf: Date | string = new Date(),
  months: number = RETENTION_POLICY.guestInactiveMonths,
): GuestRetentionDecision {
  const now = toValidDate(asOf);
  const cutoff = now ? subtractUtcMonths(now, months) : null;
  const createdAt = toValidDate(input.createdAt);
  const lastActivity = input.lastActivityAt ? toValidDate(input.lastActivityAt) : null;
  const basis = lastActivity ?? createdAt;
  const deletionRequested = input.deletionRequestedAt
    ? toValidDate(input.deletionRequestedAt)
    : null;
  const base = {
    cutoffAt: cutoff ? cutoff.toISOString() : null,
    basisAt: basis ? basis.toISOString() : null,
  };
  if (input.anonymizedAt) {
    return { ...base, action: "skip", reason: "already_anonymized" };
  }
  if (input.legalHold === true) {
    return { ...base, action: "skip", reason: "legal_hold" };
  }
  if (deletionRequested && input.hasOpenActivity !== true) {
    return { ...base, action: "anonymize", reason: "deletion_requested" };
  }
  if (input.hasOpenActivity === true) {
    return { ...base, action: "skip", reason: "open_activity" };
  }
  if (!now || !cutoff || !basis) {
    return { ...base, action: "skip", reason: "active" };
  }
  if (basis.getTime() <= cutoff.getTime()) {
    return { ...base, action: "anonymize", reason: "inactive_24_months" };
  }
  return { ...base, action: "skip", reason: "active" };
}
