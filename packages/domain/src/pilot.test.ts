import { describe, expect, it } from "vitest";
import {
  evaluatePilotGate,
  evaluatePilotMetric,
  evaluatePilotReconciliation,
  evaluatePilotScorecard,
  PILOT_BUDGET_HYPOTHESIS_CAD,
  PILOT_EVIDENCE_KIND,
  PILOT_GATES,
  PILOT_GO_LIVE_CHECKLIST,
  PILOT_PHASES,
  PILOT_RECONCILIATION_TOLERANCE_CENTS,
  PILOT_REHEARSAL_FEEDBACK,
  PILOT_REHEARSAL_SERVICES,
  PILOT_REHEARSAL_SIGNOFF,
  PILOT_SCALE_DECISION,
  PILOT_SCALE_RISKS,
  PILOT_SCALE_ROADMAP,
  PILOT_SCORECARD_METRICS,
  POST_MVP_BACKLOG,
  POST_MVP_CATEGORIES,
  POST_MVP_FIRST_STEP,
  POST_MVP_PRIORITY_ORDER,
  scorePostMvpItem,
} from "./pilot.js";

describe("pilot readiness contracts", () => {
  it("covers the six bundled pilot phases and three rehearsal services", () => {
    expect(PILOT_EVIDENCE_KIND).toBe("rehearsal");
    expect(PILOT_PHASES).toHaveLength(6);
    expect(PILOT_PHASES.map((phase) => phase.step)).toEqual([
      "STEP-035",
      "STEP-036",
      "STEP-037",
      "STEP-038",
      "STEP-039",
      "STEP-040",
    ]);
    expect(PILOT_REHEARSAL_SERVICES.map((service) => service.date)).toEqual([
      "2027-03-16",
      "2027-03-19",
      "2027-03-20",
    ]);
    expect(PILOT_REHEARSAL_SERVICES.every((service) => service.rehearsal)).toBe(true);
    expect(PILOT_REHEARSAL_SIGNOFF).toMatchObject({
      status: "REHEARSAL_PASS",
      date: "2027-01-01",
      realProductionSignOff: false,
    });
  });

  it("evaluates reconciliation within $0.01 and flags count mismatches", () => {
    expect(PILOT_RECONCILIATION_TOLERANCE_CENTS).toBe(1);
    const exact = evaluatePilotReconciliation({
      businessDate: "2027-03-16",
      vifTotalCents: 1_040_014,
      paymentTotalCents: 1_040_014,
      fiscalTotalCents: 1_040_014,
      checkCount: 135,
      paymentCount: 135,
      fiscalCount: 135,
    });
    expect(exact.withinTolerance).toBe(true);
    expect(exact.maxVarianceCents).toBe(0);

    const oneCent = evaluatePilotReconciliation({
      businessDate: "2027-03-19",
      vifTotalCents: 1_676_196,
      paymentTotalCents: 1_676_195,
      fiscalTotalCents: 1_676_197,
    });
    expect(oneCent.withinTolerance).toBe(true);
    expect(oneCent.maxVarianceCents).toBe(1);

    const twoCents = evaluatePilotReconciliation({
      businessDate: "2027-03-20",
      vifTotalCents: 2_474_085,
      paymentTotalCents: 2_474_083,
      fiscalTotalCents: 2_474_085,
    });
    expect(twoCents.withinTolerance).toBe(false);

    const countMismatch = evaluatePilotReconciliation({
      businessDate: "2027-03-20",
      vifTotalCents: 2_474_085,
      paymentTotalCents: 2_474_085,
      fiscalTotalCents: 2_474_085,
      checkCount: 325,
      paymentCount: 324,
      fiscalCount: 325,
    });
    expect(countMismatch.withinTolerance).toBe(false);
    expect(countMismatch.countsAligned).toBe(false);
  });

  it("evaluates the scorecard against baseline and target direction", () => {
    expect(PILOT_SCORECARD_METRICS).toHaveLength(17);
    const turn = PILOT_SCORECARD_METRICS.find((metric) => metric.key === "turnTimeMinutes");
    expect(turn).toBeDefined();
    if (!turn) {
      throw new Error("turnTimeMinutes metric missing");
    }
    expect(evaluatePilotMetric(turn, 95)).toMatchObject({
      status: "met",
      meetsTarget: true,
      deltaFromBaseline: -10,
    });
    expect(evaluatePilotMetric(turn, 95.2)).toMatchObject({
      status: "missed",
      meetsTarget: false,
    });
    expect(evaluatePilotMetric(turn, null)).toMatchObject({ status: "not_measured" });

    const curve = evaluatePilotScorecard({
      checkAverageCents: 6778,
      turnTimeMinutes: 95.2,
      noShowRate: 0.124,
      staffAdoption: 0.82,
      guestRating: null,
    });
    expect(curve.find((metric) => metric.key === "checkAverageCents")?.status).toBe("missed");
    expect(curve.find((metric) => metric.key === "staffAdoption")?.status).toBe("met");
    expect(curve.find((metric) => metric.key === "guestRating")?.status).toBe("not_measured");
  });

  it("evaluates Gates A, B, and C with missing-item reporting", () => {
    expect(PILOT_GATES.map((gate) => gate.id)).toEqual(["A", "B", "C"]);
    expect(PILOT_GATES.find((gate) => gate.id === "A")?.items).toHaveLength(5);
    expect(PILOT_GATES.find((gate) => gate.id === "B")?.items).toHaveLength(13);
    expect(PILOT_GATES.find((gate) => gate.id === "C")?.items).toHaveLength(4);

    const gateA = evaluatePilotGate("A", {
      shadow_services: true,
      reconciliation: true,
      incidents: true,
      feedback: true,
      signoff: true,
    });
    expect(gateA).toMatchObject({ passed: true, passedCount: 5, totalCount: 5, missing: [] });

    const gateB = evaluatePilotGate("B", {
      live_services: true,
      order_to_kds: true,
      wan_outage: true,
      reconciliation: true,
      wait_estimate: false,
      propagation_86: true,
      split_bill: true,
      staff_adoption: false,
      guest_rating: false,
      no_show_double_seating: true,
      french_ui: true,
      privacy_security: true,
      p0_incidents: true,
    });
    expect(gateB.passed).toBe(false);
    expect(gateB.missing).toEqual(["wait_estimate", "staff_adoption", "guest_rating"]);
    expect(() => evaluatePilotGate("Z" as never, {})).toThrow(/Unknown pilot gate/);
  });

  it("covers go-live checklist, role feedback, and rehearsal disposition", () => {
    expect(PILOT_GO_LIVE_CHECKLIST).toHaveLength(12);
    for (const category of [
      "deploy",
      "data",
      "integrations",
      "payments",
      "hardware",
      "network",
      "training",
      "runbooks",
      "compliance",
      "rollback",
    ]) {
      expect(
        PILOT_GO_LIVE_CHECKLIST.some((item) => item.category === category),
        category,
      ).toBe(true);
    }

    expect(PILOT_REHEARSAL_FEEDBACK.length).toBeGreaterThanOrEqual(6);
    expect(PILOT_REHEARSAL_FEEDBACK.filter((entry) => entry.role === "host")).toHaveLength(1);
    expect(
      PILOT_REHEARSAL_FEEDBACK.filter((entry) => entry.role === "server").length,
    ).toBeGreaterThanOrEqual(3);
    expect(PILOT_REHEARSAL_FEEDBACK.some((entry) => entry.role === "kitchen")).toBe(true);
    expect(PILOT_REHEARSAL_FEEDBACK.some((entry) => entry.role === "owner")).toBe(true);
    for (const entry of PILOT_REHEARSAL_FEEDBACK) {
      expect(["addressed", "accepted"]).toContain(entry.disposition);
      expect(entry.action.length).toBeGreaterThan(10);
      expect(entry.date).toBe("2027-01-01");
    }
  });

  it("records the conditional scale decision, roadmap, budget, and risks", () => {
    expect(PILOT_SCALE_DECISION).toMatchObject({
      id: "CONDITIONAL_HOLD",
      requiresRealGateB: true,
      date: "2027-01-01",
    });
    expect(PILOT_SCALE_DECISION.conditions.length).toBeGreaterThanOrEqual(4);
    expect(PILOT_SCALE_ROADMAP).toHaveLength(5);
    expect(PILOT_SCALE_ROADMAP.map((phase) => phase.id)).toEqual(["R1", "R2", "R3", "R4", "R5"]);
    expect(PILOT_BUDGET_HYPOTHESIS_CAD).toHaveLength(4);
    expect(PILOT_BUDGET_HYPOTHESIS_CAD.reduce((sum, item) => sum + item.amountCad, 0)).toBe(65_500);
    for (const item of PILOT_BUDGET_HYPOTHESIS_CAD) {
      expect(item.owner.length).toBeGreaterThan(3);
    }
    expect(PILOT_SCALE_RISKS).toHaveLength(5);
  });

  it("prioritizes the post-MVP backlog by impact/effort and defines the first step", () => {
    expect(POST_MVP_CATEGORIES).toEqual([
      "Inventory",
      "Delivery",
      "Loyalty",
      "AI",
      "Native SRS",
      "Multi-location",
      "Enterprise features",
      "Operations",
    ]);
    for (const category of POST_MVP_CATEGORIES) {
      expect(
        POST_MVP_BACKLOG.some((item) => item.category === category),
        category,
      ).toBe(true);
    }
    expect(POST_MVP_BACKLOG).toHaveLength(10);
    expect(scorePostMvpItem({ impact: 5, effort: 3 })).toBe(7);
    expect(POST_MVP_PRIORITY_ORDER[0]).toEqual({ id: "PM-01", score: 7 });
    expect(POST_MVP_FIRST_STEP.id).toBe("PM-01");
    expect(POST_MVP_FIRST_STEP.acceptance.length).toBeGreaterThanOrEqual(3);
    for (const item of POST_MVP_BACKLOG) {
      expect(item.impact).toBeGreaterThanOrEqual(1);
      expect(item.effort).toBeGreaterThanOrEqual(1);
      expect(item.dependencies.length).toBeGreaterThan(0);
    }
  });
});
