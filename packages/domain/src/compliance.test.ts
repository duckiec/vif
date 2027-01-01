import { describe, expect, it } from "vitest";
import { TIP_PRESET_BPS } from "./checks.js";
import {
  COMPLIANCE_PIA,
  COMPLIANCE_PRIVACY_NOTICE_VERSION,
  COMPLIANCE_PRIVACY_OFFICER,
  COMPLIANCE_SUBPROCESSORS,
  COMPLIANCE_TIP_POLICY,
  evaluateGuestRetention,
  FRENCH_AUDIT_CRITICAL_FLOW_IDS,
  guestRetentionCutoff,
  PIA_CHECKLIST_IDS,
  RETENTION_POLICY,
  RETENTION_SCHEDULE,
  subtractUtcMonths,
} from "./compliance.js";
import { preTaxSubtotalCents, tipPresetOptions } from "./payments.js";

describe("privacy compliance profile", () => {
  it("ships a signed PIA with all PLAN 7.12 checklist items and named officer", () => {
    expect(COMPLIANCE_PRIVACY_NOTICE_VERSION).toBe("2026-12-31");
    expect(COMPLIANCE_PIA.status).toBe("signed");
    expect(COMPLIANCE_PIA.signedAt).toBe("2026-12-31");
    expect(COMPLIANCE_PIA.signedBy).toBe(COMPLIANCE_PRIVACY_OFFICER.name);
    expect(COMPLIANCE_PRIVACY_OFFICER.email).toContain("@maison-orme.example");
    expect(PIA_CHECKLIST_IDS).toEqual([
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
    ]);
    expect(COMPLIANCE_PIA.checklist).toEqual(PIA_CHECKLIST_IDS);
    expect(COMPLIANCE_SUBPROCESSORS.map((entry) => entry.id)).toEqual(
      expect.arrayContaining([
        "fly_io",
        "twilio",
        "postmark",
        "lightspeed",
        "moneris",
        "quickbooks",
      ]),
    );
    expect(COMPLIANCE_SUBPROCESSORS.find((entry) => entry.id === "fly_io")?.region).toContain(
      "Canada",
    );
    for (const vendor of COMPLIANCE_SUBPROCESSORS.filter(
      (entry) => !["fly_io", "sentry"].includes(entry.id),
    )) {
      expect(vendor.mode, vendor.id).toBe("sandbox");
    }
  });

  it("encodes the records retention schedule from PLAN 7.10", () => {
    expect(RETENTION_POLICY).toMatchObject({
      fiscalRecordsYears: 6,
      guestInactiveMonths: 24,
      auditLogsMonths: 24,
      paymentReferencesYears: 7,
      backupsPitrDays: 35,
      backupArchivesMonths: 12,
      guestExportMinutes: 15,
      accessRequestTargetHours: 24,
      deletionTargetDays: 30,
    });
    const byId = new Map(RETENTION_SCHEDULE.map((entry) => [entry.id, entry]));
    expect(byId.get("fiscal_records")).toMatchObject({ value: 6, unit: "years", immutable: true });
    expect(byId.get("guest_data")).toMatchObject({ value: 24, unit: "months" });
    expect(byId.get("audit_logs")).toMatchObject({ value: 24, unit: "months", immutable: true });
    expect(byId.get("payment_references")).toMatchObject({
      value: 7,
      unit: "years",
      immutable: true,
    });
    expect(byId.get("backups_pitr")).toMatchObject({ value: 35, unit: "days" });
    expect(byId.get("backup_archives")).toMatchObject({ value: 12, unit: "months" });
    expect(byId.get("guest_exports")).toMatchObject({ value: 15, unit: "minutes" });
  });
});

describe("guest retention decisions", () => {
  const asOf = "2027-04-01T12:00:00.000Z";

  it("subtracts calendar months safely across month ends and leap years", () => {
    expect(subtractUtcMonths("2027-03-31T12:00:00.000Z", 1).toISOString()).toBe(
      "2027-02-28T12:00:00.000Z",
    );
    expect(subtractUtcMonths("2028-03-31T12:00:00.000Z", 1).toISOString()).toBe(
      "2028-02-29T12:00:00.000Z",
    );
    expect(subtractUtcMonths("2027-04-01T12:00:00.000Z", 24).toISOString()).toBe(
      "2025-04-01T12:00:00.000Z",
    );
    expect(guestRetentionCutoff(asOf).toISOString()).toBe("2025-04-01T12:00:00.000Z");
  });

  it("anonymizes inactive guests after 24 months and deletion requests without open activity", () => {
    expect(
      evaluateGuestRetention(
        {
          createdAt: "2024-01-01T00:00:00.000Z",
          lastActivityAt: "2025-03-31T23:59:59.000Z",
        },
        asOf,
      ),
    ).toMatchObject({ action: "anonymize", reason: "inactive_24_months" });
    expect(
      evaluateGuestRetention(
        {
          createdAt: "2027-03-01T00:00:00.000Z",
          lastActivityAt: "2027-03-20T00:00:00.000Z",
          deletionRequestedAt: "2027-03-25T00:00:00.000Z",
          hasOpenActivity: false,
        },
        asOf,
      ),
    ).toMatchObject({ action: "anonymize", reason: "deletion_requested" });
    // Uses creation date when there is no visit activity at all.
    expect(evaluateGuestRetention({ createdAt: "2025-04-01T12:00:00.000Z" }, asOf)).toMatchObject({
      action: "anonymize",
      reason: "inactive_24_months",
    });
  });

  it("honors legal hold, open activity, recent activity, and idempotent anonymization", () => {
    expect(
      evaluateGuestRetention(
        {
          createdAt: "2020-01-01T00:00:00.000Z",
          lastActivityAt: "2020-02-01T00:00:00.000Z",
          deletionRequestedAt: "2027-03-01T00:00:00.000Z",
          legalHold: true,
        },
        asOf,
      ),
    ).toMatchObject({ action: "skip", reason: "legal_hold" });
    expect(
      evaluateGuestRetention(
        {
          createdAt: "2020-01-01T00:00:00.000Z",
          lastActivityAt: "2020-02-01T00:00:00.000Z",
          hasOpenActivity: true,
        },
        asOf,
      ),
    ).toMatchObject({ action: "skip", reason: "open_activity" });
    expect(
      evaluateGuestRetention(
        {
          createdAt: "2024-01-01T00:00:00.000Z",
          lastActivityAt: "2025-04-01T12:00:01.000Z",
        },
        asOf,
      ),
    ).toMatchObject({ action: "skip", reason: "active" });
    expect(
      evaluateGuestRetention(
        {
          createdAt: "2020-01-01T00:00:00.000Z",
          anonymizedAt: "2026-01-01T00:00:00.000Z",
        },
        asOf,
      ),
    ).toMatchObject({ action: "skip", reason: "already_anonymized" });
  });
});

describe("Quebec tip and French audit policy constants", () => {
  it("matches the pre-tax neutral tip preset implementation", () => {
    expect(COMPLIANCE_TIP_POLICY.presetsBps).toEqual(TIP_PRESET_BPS);
    expect(COMPLIANCE_TIP_POLICY.neutralPreselection).toBe(false);
    expect(COMPLIANCE_TIP_POLICY.equalWeightPresets).toBe(true);
    expect(COMPLIANCE_TIP_POLICY.basis).toBe("pre_tax_subtotal");
    expect(COMPLIANCE_TIP_POLICY.serviceChargeTreatedAsTip).toBe(true);
    expect(COMPLIANCE_TIP_POLICY.cardFeesDeductedFromTips).toBe(false);
    const subtotal = preTaxSubtotalCents({ subtotalCents: 8400, discountCents: 400 });
    const presets = tipPresetOptions(subtotal);
    expect(presets.map((preset) => preset.tipCents)).toEqual([1200, 1440, 1600]);
  });

  it("lists the critical paths covered by the French UI audit", () => {
    expect(FRENCH_AUDIT_CRITICAL_FLOW_IDS).toEqual([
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
    ]);
  });
});
