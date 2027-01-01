import { describe, expect, it } from "vitest";
import {
  completeTrainingStep,
  emptyTrainingProgress,
  isTrainingEnabledForVenue,
  isTrainingOnboardingWithinBudget,
  parseTrainingProgress,
  resumeTrainingProgress,
  resumeTrainingStep,
  serializeTrainingProgress,
  skipTrainingProgress,
  startTrainingStep,
  TRAINING_ONBOARDING_BUDGET_MINUTES,
  TRAINING_TOUR_STEPS,
  trainingOnboardingMinutes,
  trainingProgressPercent,
  trainingProgressStorageKey,
  trainingRoleGroup,
  trainingStepsForRole,
  trainingStepsForRoles,
} from "./training.js";

describe("training mode and onboarding rules (STEP-028)", () => {
  it("defines the five-step host/seat/order/KDS/pay tour and fits under 30 minutes", () => {
    expect(TRAINING_TOUR_STEPS.map((step) => step.id)).toEqual([
      "host",
      "seat",
      "order",
      "kds",
      "pay",
    ]);
    expect(TRAINING_ONBOARDING_BUDGET_MINUTES).toBe(30);
    expect(trainingOnboardingMinutes()).toBe(22);
    expect(isTrainingOnboardingWithinBudget()).toBe(true);
    expect(isTrainingOnboardingWithinBudget(TRAINING_TOUR_STEPS, 20)).toBe(false);
  });

  it("filters role-based onboarding paths for host, server, KDS, and managers", () => {
    expect(trainingStepsForRole("host").map((step) => step.id)).toEqual(["host", "seat"]);
    expect(trainingStepsForRole("server").map((step) => step.id)).toEqual(["seat", "order", "pay"]);
    expect(trainingStepsForRole("kitchen").map((step) => step.id)).toEqual(["kds"]);
    expect(trainingStepsForRole("owner").map((step) => step.id)).toEqual([
      "host",
      "seat",
      "order",
      "kds",
      "pay",
    ]);
    expect(trainingStepsForRoles(["host", "kitchen"]).map((step) => step.id)).toEqual([
      "host",
      "seat",
      "kds",
    ]);
    expect(trainingStepsForRoles([])).toEqual([]);
    expect(trainingRoleGroup("host")).toBe("host");
    expect(trainingRoleGroup("server")).toBe("server");
    expect(trainingRoleGroup("bartender")).toBe("server");
    expect(trainingRoleGroup("kitchen_manager")).toBe("kitchen");
    expect(trainingRoleGroup("accountant")).toBe("manager");
    expect(trainingOnboardingMinutes(trainingStepsForRole("server"))).toBe(14);
  });

  it("stores resumable, skippable progress and tolerates malformed storage", () => {
    const steps = trainingStepsForRole("host");
    let progress = emptyTrainingProgress();
    expect(resumeTrainingStep(progress, steps)?.id).toBe("host");
    progress = startTrainingStep(progress, "host", new Date("2027-03-20T12:00:00.000Z"));
    expect(progress.currentStepId).toBe("host");
    progress = completeTrainingStep(progress, "host", steps, new Date("2027-03-20T12:02:00.000Z"));
    expect(progress.completed).toEqual(["host"]);
    expect(progress.currentStepId).toBe("seat");
    expect(trainingProgressPercent(steps, progress.completed)).toBe(50);

    progress = skipTrainingProgress(progress, new Date("2027-03-20T12:03:00.000Z"));
    expect(progress.skipped).toBe(true);
    const resumed = resumeTrainingProgress(progress, steps, new Date("2027-03-20T12:04:00.000Z"));
    expect(resumed.skipped).toBe(false);
    expect(resumed.currentStepId).toBe("seat");

    const parsed = parseTrainingProgress(serializeTrainingProgress(resumed));
    expect(parsed).toMatchObject({
      completed: ["host"],
      skipped: false,
      currentStepId: "seat",
    });
    expect(parseTrainingProgress("not-json")).toEqual(emptyTrainingProgress());
    expect(parseTrainingProgress('{"completed":["bogus","kds"],"skipped":"yes"}')).toMatchObject({
      completed: ["kds"],
      skipped: false,
    });
    expect(trainingProgressStorageKey("ven_1", "usr_1")).toBe("vif.training.progress.ven_1.usr_1");
  });

  it("evaluates the training_mode flag per venue with override precedence", () => {
    const flag = {
      enabled: false,
      rules: { venues: { ven_training: true, ven_live: false } },
    };
    expect(isTrainingEnabledForVenue(flag, "ven_training")).toBe(true);
    expect(isTrainingEnabledForVenue(flag, "ven_live")).toBe(false);
    expect(isTrainingEnabledForVenue(flag, "ven_other")).toBe(false);
    expect(isTrainingEnabledForVenue({ enabled: true, rules: {} }, "ven_other")).toBe(true);
    expect(isTrainingEnabledForVenue(null, "ven_training")).toBe(false);
  });
});
