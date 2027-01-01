import { describe, expect, it } from "vitest";
import {
  ALL_TRAINING_STEP_META,
  beginTourStep,
  emptyTrainingTourProgress,
  finishTourStep,
  formatTrainingDate,
  resumeTour,
  resumeTourStep,
  skipTour,
  tourPercent,
  trainingProgressFromStorage,
  trainingProgressToStorage,
  trainingQuickRefGroups,
  trainingQuickRefKey,
  trainingRoleLabelKey,
  trainingStepBodyKey,
  trainingStepTitleKey,
  trainingSurfaceKey,
} from "./model";

const ROLE_STEPS = ALL_TRAINING_STEP_META.slice(0, 2);

describe("training web model", () => {
  it("maps every tour step, surface, quick reference, and role group to catalog keys", () => {
    expect(trainingStepTitleKey("host")).toBe("stepHostTitle");
    expect(trainingStepTitleKey("pay")).toBe("stepPayTitle");
    expect(trainingStepBodyKey("kds")).toBe("stepKdsBody");
    expect(trainingSurfaceKey("host")).toBe("surfaceHost");
    expect(trainingSurfaceKey("server")).toBe("surfaceServer");
    expect(trainingSurfaceKey("kds")).toBe("surfaceKds");
    expect(trainingQuickRefKey("host")).toEqual({
      titleKey: "quickRefHostTitle",
      bodyKey: "quickRefHostBody",
    });
    expect(trainingQuickRefKey("server").titleKey).toBe("quickRefServerTitle");
    expect(trainingQuickRefKey("kitchen").titleKey).toBe("quickRefKdsTitle");
    expect(trainingQuickRefKey("manager").titleKey).toBe("quickRefManagerTitle");
    expect(trainingRoleLabelKey("server")).toBe("roleLabelServer");
    expect(trainingRoleLabelKey("manager")).toBe("roleLabelManager");
    expect(trainingQuickRefGroups(["owner", "server", "kitchen", "server"])).toEqual([
      "manager",
      "server",
      "kitchen",
    ]);
  });

  it("resumes, skips, completes, restarts, and formats demo dates", () => {
    let progress = emptyTrainingTourProgress();
    expect(resumeTourStep(progress, ROLE_STEPS)?.id).toBe("host");
    progress = beginTourStep(progress, "host", new Date("2027-03-20T12:00:00.000Z"));
    progress = finishTourStep(progress, "host", ROLE_STEPS, new Date("2027-03-20T12:02:00.000Z"));
    expect(progress.completed).toEqual(["host"]);
    expect(resumeTourStep(progress, ROLE_STEPS)?.id).toBe("seat");
    expect(tourPercent(ROLE_STEPS, progress.completed)).toBe(50);
    const skipped = skipTour(progress, new Date("2027-03-20T12:03:00.000Z"));
    expect(skipped.skipped).toBe(true);
    const resumed = resumeTour(skipped, ROLE_STEPS, new Date("2027-03-20T12:04:00.000Z"));
    expect(resumed.skipped).toBe(false);
    expect(resumed.currentStepId).toBe("seat");

    const restored = trainingProgressFromStorage(trainingProgressToStorage(resumed));
    expect(restored.completed).toEqual(["host"]);
    expect(restored.currentStepId).toBe("seat");
    expect(trainingProgressFromStorage("broken")).toEqual(emptyTrainingTourProgress());
    expect(formatTrainingDate("2027-03-20", "fr-CA")).toContain("mars");
    expect(formatTrainingDate("not-a-date", "fr-CA")).toBe("not-a-date");
  });
});
