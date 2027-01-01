/**
 * Pure training-mode rules shared by the API, web, tablet, KDS, and tests:
 * the five-step guided tour (host, seat, order, KDS, pay), role-based
 * onboarding paths, honest time estimates under 30 minutes, resumable local
 * progress, and the `training_mode` feature-flag evaluation.
 */

export const TRAINING_ONBOARDING_BUDGET_MINUTES = 30;

export const TRAINING_TOUR_STEP_IDS = ["host", "seat", "order", "kds", "pay"] as const;
export type TrainingTourStepId = (typeof TRAINING_TOUR_STEP_IDS)[number];

export type TrainingTourSurface = "host" | "server" | "kds";

export interface TrainingTourStep {
  id: TrainingTourStepId;
  surface: TrainingTourSurface;
  roles: ReadonlyArray<string>;
  minutes: number;
}

export const TRAINING_TOUR_STEPS: ReadonlyArray<TrainingTourStep> = [
  {
    id: "host",
    surface: "host",
    roles: ["owner", "manager", "host"],
    minutes: 3,
  },
  {
    id: "seat",
    surface: "host",
    roles: ["owner", "manager", "host", "server"],
    minutes: 4,
  },
  {
    id: "order",
    surface: "server",
    roles: ["owner", "manager", "server"],
    minutes: 6,
  },
  {
    id: "kds",
    surface: "kds",
    roles: ["owner", "manager", "kitchen_manager", "kitchen"],
    minutes: 5,
  },
  {
    id: "pay",
    surface: "server",
    roles: ["owner", "manager", "server"],
    minutes: 4,
  },
];

export type TrainingRoleGroup = "host" | "server" | "kitchen" | "manager";

export function trainingRoleGroup(role: string): TrainingRoleGroup {
  if (role === "host") {
    return "host";
  }
  if (role === "server" || role === "bartender") {
    return "server";
  }
  if (role === "kitchen" || role === "kitchen_manager") {
    return "kitchen";
  }
  return "manager";
}

export function trainingStepsForRole(role: string): TrainingTourStep[] {
  return TRAINING_TOUR_STEPS.filter((step) => step.roles.includes(role));
}

export function trainingStepsForRoles(roles: ReadonlyArray<string>): TrainingTourStep[] {
  const roleSet = new Set(roles);
  if (roleSet.size === 0) {
    return [];
  }
  return TRAINING_TOUR_STEPS.filter((step) => step.roles.some((role) => roleSet.has(role)));
}

export function trainingOnboardingMinutes(
  steps: ReadonlyArray<TrainingTourStep> = TRAINING_TOUR_STEPS,
): number {
  return steps.reduce((sum, step) => sum + step.minutes, 0);
}

export function isTrainingOnboardingWithinBudget(
  steps: ReadonlyArray<TrainingTourStep> = TRAINING_TOUR_STEPS,
  budgetMinutes: number = TRAINING_ONBOARDING_BUDGET_MINUTES,
): boolean {
  return trainingOnboardingMinutes(steps) <= budgetMinutes;
}

export interface TrainingProgress {
  completed: string[];
  skipped: boolean;
  currentStepId: string | null;
  updatedAt: string | null;
}

const KNOWN_STEP_IDS = new Set<string>(TRAINING_TOUR_STEP_IDS);

export function trainingProgressStorageKey(venueId: string, userId: string): string {
  return `vif.training.progress.${venueId}.${userId}`;
}

export function emptyTrainingProgress(): TrainingProgress {
  return { completed: [], skipped: false, currentStepId: null, updatedAt: null };
}

export function parseTrainingProgress(raw: string | null | undefined): TrainingProgress {
  if (!raw) {
    return emptyTrainingProgress();
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return emptyTrainingProgress();
    }
    const record = parsed as Record<string, unknown>;
    const completed = Array.isArray(record.completed)
      ? record.completed.filter(
          (item): item is string => typeof item === "string" && KNOWN_STEP_IDS.has(item),
        )
      : [];
    const currentStepId =
      typeof record.currentStepId === "string" && KNOWN_STEP_IDS.has(record.currentStepId)
        ? record.currentStepId
        : null;
    return {
      completed: [...new Set(completed)],
      skipped: record.skipped === true,
      currentStepId,
      updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : null,
    };
  } catch {
    return emptyTrainingProgress();
  }
}

export function serializeTrainingProgress(progress: TrainingProgress): string {
  return JSON.stringify({
    completed: [...new Set(progress.completed)].filter((id) => KNOWN_STEP_IDS.has(id)),
    skipped: progress.skipped,
    currentStepId:
      progress.currentStepId && KNOWN_STEP_IDS.has(progress.currentStepId)
        ? progress.currentStepId
        : null,
    updatedAt: progress.updatedAt,
  });
}

export function resumeTrainingStep(
  progress: TrainingProgress,
  steps: ReadonlyArray<TrainingTourStep>,
): TrainingTourStep | null {
  if (steps.length === 0) {
    return null;
  }
  if (progress.currentStepId) {
    const current = steps.find(
      (step) => step.id === progress.currentStepId && !progress.completed.includes(step.id),
    );
    if (current) {
      return current;
    }
  }
  return steps.find((step) => !progress.completed.includes(step.id)) ?? null;
}

export function startTrainingStep(
  progress: TrainingProgress,
  stepId: TrainingTourStepId,
  now: Date = new Date(),
): TrainingProgress {
  return {
    ...progress,
    skipped: false,
    currentStepId: stepId,
    updatedAt: now.toISOString(),
  };
}

export function completeTrainingStep(
  progress: TrainingProgress,
  stepId: TrainingTourStepId,
  steps: ReadonlyArray<TrainingTourStep>,
  now: Date = new Date(),
): TrainingProgress {
  const completed = [...new Set([...progress.completed, stepId])];
  const next = steps.find((step) => !completed.includes(step.id));
  return {
    completed,
    skipped: false,
    currentStepId: next?.id ?? null,
    updatedAt: now.toISOString(),
  };
}

export function skipTrainingProgress(
  progress: TrainingProgress,
  now: Date = new Date(),
): TrainingProgress {
  return { ...progress, skipped: true, updatedAt: now.toISOString() };
}

export function resumeTrainingProgress(
  progress: TrainingProgress,
  steps: ReadonlyArray<TrainingTourStep>,
  now: Date = new Date(),
): TrainingProgress {
  const step = resumeTrainingStep(progress, steps);
  return {
    ...progress,
    skipped: false,
    currentStepId: step?.id ?? null,
    updatedAt: now.toISOString(),
  };
}

export function trainingProgressPercent(
  steps: ReadonlyArray<TrainingTourStep>,
  completed: ReadonlyArray<string>,
): number {
  if (steps.length === 0) {
    return 100;
  }
  const done = steps.filter((step) => completed.includes(step.id)).length;
  return Math.round((done / steps.length) * 100);
}

export interface TrainingModeFlagRow {
  enabled: boolean;
  rules: { venues?: Record<string, boolean> } | null;
}

/** Evaluates the tenant `training_mode` flag for one venue (venue override wins). */
export function isTrainingEnabledForVenue(
  row: TrainingModeFlagRow | null | undefined,
  venueId: string | null | undefined,
): boolean {
  if (!row) {
    return false;
  }
  const override =
    venueId && row.rules?.venues && typeof row.rules.venues[venueId] === "boolean"
      ? row.rules.venues[venueId]
      : undefined;
  return override ?? row.enabled;
}

export const TRAINING_DEMO_OPEN_TABLES = ["D04", "D07", "D13", "PAT02", "B01"] as const;
export const TRAINING_DEMO_RESERVATION_TIMES = ["18:30", "19:00", "19:30", "20:00"] as const;
