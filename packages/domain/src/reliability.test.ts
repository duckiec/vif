import { describe, expect, it } from "vitest";
import {
  BACKUP_POLICY,
  CHAOS_SCENARIO_IDS,
  ERROR_BUDGET_POLICY,
  evaluateErrorBudget,
  evaluateRestoreDrill,
  RELIABILITY_TARGETS,
} from "./reliability.js";

describe("reliability targets and error budget", () => {
  it("encodes the PLAN technical SLOs, backup policy, and chaos IDs", () => {
    expect(RELIABILITY_TARGETS).toMatchObject({
      uptime: 0.999,
      syncSuccess: 0.999,
      apiP95Ms: 300,
      orderToKdsP95Ms: 2000,
      lostOrders: 0,
      reconciliationVarianceCents: 1,
      wanOutageMinutes: 30,
      rpoMinutes: 5,
      rtoMinutes: 60,
    });
    expect(ERROR_BUDGET_POLICY).toMatchObject({
      windowDays: 30,
      windowMinutes: 43_200,
      availabilityTarget: 0.999,
      warningRemainingFraction: 0.25,
      criticalRemainingFraction: 0.1,
    });
    expect(BACKUP_POLICY).toMatchObject({
      pitrDays: 35,
      monthlyArchivesMonths: 12,
      rpoMinutes: 5,
      rtoMinutes: 60,
      drillCadence: "monthly",
    });
    expect(CHAOS_SCENARIO_IDS).toEqual([
      "AT-CHAOS-01",
      "AT-CHAOS-02",
      "AT-CHAOS-03",
      "AT-CHAOS-04",
      "AT-CHAOS-05",
      "AT-CHAOS-06",
      "AT-CHAOS-07",
      "AT-CHAOS-08",
      "AT-CHAOS-09",
      "AT-CHAOS-10",
    ]);
  });

  it("computes the 30-day 99.9% downtime budget as 43.2 minutes", () => {
    const result = evaluateErrorBudget({
      totalEvents: 1_000_000,
      failedEvents: 0,
    });
    expect(result).toMatchObject({
      availability: 1,
      errorRate: 0,
      allowedDowntimeMinutes: 43.2,
      consumedFraction: 0,
      remainingFraction: 1,
      burnRate: 0,
      status: "healthy",
      meetsSlo: true,
    });
  });

  it("classifies healthy, warning, critical, exhausted, and breached budgets", () => {
    // 400 failures out of 1,000,000 = 0.04% vs 0.1% budget: 40% consumed.
    expect(evaluateErrorBudget({ totalEvents: 1_000_000, failedEvents: 400 })).toMatchObject({
      availability: 0.9996,
      consumedFraction: 0.4,
      remainingFraction: 0.6,
      burnRate: 0.4,
      status: "healthy",
      meetsSlo: true,
    });
    // 800 failures = 80% consumed, 20% remaining -> warning.
    expect(evaluateErrorBudget({ totalEvents: 1_000_000, failedEvents: 800 })).toMatchObject({
      consumedFraction: 0.8,
      remainingFraction: 0.2,
      status: "warning",
      meetsSlo: true,
    });
    // 950 failures = 95% consumed -> critical.
    expect(evaluateErrorBudget({ totalEvents: 1_000_000, failedEvents: 950 })).toMatchObject({
      consumedFraction: 0.95,
      remainingFraction: 0.05,
      status: "critical",
      meetsSlo: true,
    });
    // Exactly the 1,000 allowed failures: still meets SLO but budget exhausted.
    expect(evaluateErrorBudget({ totalEvents: 1_000_000, failedEvents: 1_000 })).toMatchObject({
      availability: 0.999,
      consumedFraction: 1,
      remainingFraction: 0,
      status: "exhausted",
      meetsSlo: true,
    });
    // 1,001 failures breach the SLO.
    expect(evaluateErrorBudget({ totalEvents: 1_000_000, failedEvents: 1_001 })).toMatchObject({
      consumedFraction: 1.001,
      remainingFraction: 0,
      status: "breached",
      meetsSlo: false,
    });
  });

  it("handles zero events and sync SLO evaluations", () => {
    expect(evaluateErrorBudget({ totalEvents: 0, failedEvents: 0 })).toMatchObject({
      availability: 1,
      status: "healthy",
      meetsSlo: true,
    });
    const sync = evaluateErrorBudget({
      totalEvents: 10_000,
      failedEvents: 2,
      target: RELIABILITY_TARGETS.syncSuccess,
    });
    expect(sync).toMatchObject({
      availability: 0.9998,
      status: "healthy",
      meetsSlo: true,
    });
    expect(
      evaluateErrorBudget({ totalEvents: 10_000, failedEvents: 25, target: 0.999 }).status,
    ).toBe("breached");
  });
});

describe("restore drill evaluation", () => {
  const backup = "2027-01-01T10:00:00.000Z";

  it("passes when RPO <= 5 min, RTO <= 60 min, and verified data is true", () => {
    const result = evaluateRestoreDrill({
      backupAt: backup,
      incidentAt: "2027-01-01T10:04:00.000Z",
      restoreFinishedAt: "2027-01-01T10:44:00.000Z",
      verified: true,
    });
    expect(result).toEqual({
      rpoMinutes: 4,
      rtoMinutes: 40,
      meetsRpo: true,
      meetsRto: true,
      verified: true,
      passed: true,
    });
  });

  it("fails when the backup is too old, restore is too slow, or verification fails", () => {
    expect(
      evaluateRestoreDrill({
        backupAt: backup,
        incidentAt: "2027-01-01T10:06:00.000Z",
        restoreFinishedAt: "2027-01-01T10:30:00.000Z",
        verified: true,
      }),
    ).toMatchObject({ rpoMinutes: 6, meetsRpo: false, passed: false });
    expect(
      evaluateRestoreDrill({
        backupAt: backup,
        incidentAt: "2027-01-01T10:04:00.000Z",
        restoreFinishedAt: "2027-01-01T11:05:00.000Z",
        verified: true,
      }),
    ).toMatchObject({ rtoMinutes: 61, meetsRto: false, passed: false });
    expect(
      evaluateRestoreDrill({
        backupAt: backup,
        incidentAt: "2027-01-01T10:04:00.000Z",
        restoreFinishedAt: "2027-01-01T10:30:00.000Z",
        verified: false,
      }),
    ).toMatchObject({ meetsRpo: true, meetsRto: true, verified: false, passed: false });
    expect(() =>
      evaluateRestoreDrill({
        backupAt: "not-a-date",
        incidentAt: backup,
        restoreFinishedAt: backup,
        verified: true,
      }),
    ).toThrow(RangeError);
  });
});
