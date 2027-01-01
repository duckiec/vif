import { describe, expect, it } from "vitest";
import {
  complianceRunErrorKey,
  formatComplianceDate,
  lastRunNumber,
  retentionLabelKey,
  subprocessorModeKey,
} from "./model";

describe("compliance web model", () => {
  it("maps retention schedule entries and subprocessor modes to catalog keys", () => {
    expect(retentionLabelKey("fiscal_records")).toBe("retentionFiscal");
    expect(retentionLabelKey("guest_data")).toBe("retentionGuestData");
    expect(retentionLabelKey("backups_pitr")).toBe("retentionBackupsPitr");
    expect(retentionLabelKey("unknown")).toBe("retentionGuestData");
    expect(subprocessorModeKey("active")).toBe("subprocessorModeActive");
    expect(subprocessorModeKey("optional")).toBe("subprocessorModeOptional");
    expect(subprocessorModeKey("sandbox")).toBe("subprocessorModeSandbox");
    expect(complianceRunErrorKey(403)).toBe("runForbidden");
    expect(complianceRunErrorKey(500)).toBe("runError");
  });

  it("extracts numeric last-run summaries and formats dates safely", () => {
    expect(lastRunNumber({ anonymized: 3, skippedLegalHold: 1 }, "anonymized")).toBe(3);
    expect(lastRunNumber({ anonymized: 3 }, "missing")).toBe(0);
    expect(lastRunNumber(null, "anonymized")).toBe(0);
    expect(formatComplianceDate("not-a-date", "fr-CA")).toBe("not-a-date");
    expect(formatComplianceDate("2026-12-31T12:00:00.000Z", "fr-CA")).toContain("2026");
  });
});
