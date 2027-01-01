import {
  completeTrainingStep,
  emptyTrainingProgress,
  parseTrainingProgress,
  resumeTrainingProgress,
  resumeTrainingStep,
  serializeTrainingProgress,
  skipTrainingProgress,
  startTrainingStep,
  TRAINING_TOUR_STEPS,
  type TrainingProgress,
  type TrainingRoleGroup,
  type TrainingTourStepId,
  trainingProgressPercent,
  trainingProgressStorageKey,
  trainingRoleGroup,
} from "@vif/domain/training";

export interface TrainingStepMeta {
  id: TrainingTourStepId;
  surface: "host" | "server" | "kds";
  minutes: number;
}

export interface TrainingDemoSummary {
  serviceDate: string;
  reservations: number;
  waitlistWaiting: number;
  waitlistTotal: number;
  openSessions: number;
  openTables: string[];
  openChecks: number;
  orderItems: number;
  kdsTickets: number;
  tables: number;
  menuItems: number;
}

export interface TrainingStatus {
  venueId: string;
  venueName: string;
  timezone: string;
  isTraining: boolean;
  canReset: boolean;
  steps: TrainingStepMeta[];
  totalMinutes: number;
  budgetMinutes: number;
  demo: TrainingDemoSummary | null;
  serverTime: string;
}

export interface TrainingResetResult extends TrainingStatus {
  resetAt: string;
  serviceDate: string;
  summary: {
    reservations: number;
    waitlist: number;
    openSessions: number;
    openTables: string[];
    openChecks: number;
    orderItems: number;
    kdsTickets: number;
  };
}

export const trainingStorageKey = trainingProgressStorageKey;
export const trainingProgressFromStorage = parseTrainingProgress;
export const trainingProgressToStorage = serializeTrainingProgress;

export function emptyTrainingTourProgress(): TrainingProgress {
  return emptyTrainingProgress();
}

export function resumeTourStep(progress: TrainingProgress, steps: ReadonlyArray<TrainingStepMeta>) {
  return resumeTrainingStep(
    progress,
    steps.map((step) => ({
      id: step.id,
      surface: step.surface,
      roles: [],
      minutes: step.minutes,
    })),
  );
}

export function beginTourStep(
  progress: TrainingProgress,
  stepId: TrainingTourStepId,
  now: Date = new Date(),
): TrainingProgress {
  return startTrainingStep(progress, stepId, now);
}

export function finishTourStep(
  progress: TrainingProgress,
  stepId: TrainingTourStepId,
  steps: ReadonlyArray<TrainingStepMeta>,
  now: Date = new Date(),
): TrainingProgress {
  return completeTrainingStep(
    progress,
    stepId,
    steps.map((step) => ({
      id: step.id,
      surface: step.surface,
      roles: [],
      minutes: step.minutes,
    })),
    now,
  );
}

export function skipTour(progress: TrainingProgress, now: Date = new Date()): TrainingProgress {
  return skipTrainingProgress(progress, now);
}

export function resumeTour(
  progress: TrainingProgress,
  steps: ReadonlyArray<TrainingStepMeta>,
  now: Date = new Date(),
): TrainingProgress {
  return resumeTrainingProgress(
    progress,
    steps.map((step) => ({
      id: step.id,
      surface: step.surface,
      roles: [],
      minutes: step.minutes,
    })),
    now,
  );
}

export function tourPercent(
  steps: ReadonlyArray<TrainingStepMeta>,
  completed: ReadonlyArray<string>,
): number {
  return trainingProgressPercent(
    steps.map((step) => ({
      id: step.id,
      surface: step.surface,
      roles: [],
      minutes: step.minutes,
    })),
    completed,
  );
}

export const ALL_TRAINING_STEP_META: ReadonlyArray<TrainingStepMeta> = TRAINING_TOUR_STEPS.map(
  (step) => ({ id: step.id, surface: step.surface, minutes: step.minutes }),
);

export function trainingStepTitleKey(stepId: string): string {
  switch (stepId) {
    case "host":
      return "stepHostTitle";
    case "seat":
      return "stepSeatTitle";
    case "order":
      return "stepOrderTitle";
    case "kds":
      return "stepKdsTitle";
    case "pay":
      return "stepPayTitle";
    default:
      return "stepHostTitle";
  }
}

export function trainingStepBodyKey(stepId: string): string {
  switch (stepId) {
    case "host":
      return "stepHostBody";
    case "seat":
      return "stepSeatBody";
    case "order":
      return "stepOrderBody";
    case "kds":
      return "stepKdsBody";
    case "pay":
      return "stepPayBody";
    default:
      return "stepHostBody";
  }
}

export function trainingSurfaceKey(surface: string): string {
  switch (surface) {
    case "host":
      return "surfaceHost";
    case "server":
      return "surfaceServer";
    case "kds":
      return "surfaceKds";
    default:
      return "surfaceHost";
  }
}

export function trainingQuickRefKey(roleGroup: TrainingRoleGroup): {
  titleKey: string;
  bodyKey: string;
} {
  switch (roleGroup) {
    case "host":
      return { titleKey: "quickRefHostTitle", bodyKey: "quickRefHostBody" };
    case "server":
      return { titleKey: "quickRefServerTitle", bodyKey: "quickRefServerBody" };
    case "kitchen":
      return { titleKey: "quickRefKdsTitle", bodyKey: "quickRefKdsBody" };
    default:
      return {
        titleKey: "quickRefManagerTitle",
        bodyKey: "quickRefManagerBody",
      };
  }
}

export function trainingRoleLabelKey(roleGroup: TrainingRoleGroup): string {
  switch (roleGroup) {
    case "host":
      return "roleLabelHost";
    case "server":
      return "roleLabelServer";
    case "kitchen":
      return "roleLabelKitchen";
    default:
      return "roleLabelManager";
  }
}

export function trainingQuickRefGroups(roles: ReadonlyArray<string>): TrainingRoleGroup[] {
  const groups = roles.map((role) => trainingRoleGroup(role));
  return [...new Set(groups)];
}

export function formatTrainingDate(dateIso: string, locale: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    return dateIso;
  }
  const [year, month, day] = dateIso.split("-").map(Number) as [number, number, number];
  try {
    return new Intl.DateTimeFormat(locale, {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(new Date(Date.UTC(year, month - 1, day, 12, 0, 0)));
  } catch {
    return dateIso;
  }
}
