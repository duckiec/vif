import {
  completeTrainingStep,
  emptyTrainingProgress,
  parseTrainingProgress,
  resumeTrainingProgress,
  resumeTrainingStep,
  serializeTrainingProgress,
  skipTrainingProgress,
  type TrainingProgress,
  trainingProgressStorageKey,
  trainingStepsForRoles,
} from "@vif/domain/training";
import type { MessageKey } from "@vif/i18n";
import { GraduationCap, SkipForward } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { KdsSession } from "../features/kds/types";
import { useKdsI18n } from "../i18n/provider";

function stepTitleKey(stepId: string): MessageKey {
  switch (stepId) {
    case "host":
      return "training.stepHostTitle";
    case "seat":
      return "training.stepSeatTitle";
    case "order":
      return "training.stepOrderTitle";
    case "kds":
      return "training.stepKdsTitle";
    case "pay":
      return "training.stepPayTitle";
    default:
      return "training.stepHostTitle";
  }
}

function stepBodyKey(stepId: string): MessageKey {
  switch (stepId) {
    case "host":
      return "training.stepHostBody";
    case "seat":
      return "training.stepSeatBody";
    case "order":
      return "training.stepOrderBody";
    case "kds":
      return "training.stepKdsBody";
    case "pay":
      return "training.stepPayBody";
    default:
      return "training.stepHostBody";
  }
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // In-memory progress still works when storage is blocked.
  }
}

export function KdsTrainingTourCard({ session }: { session: KdsSession }) {
  const { t } = useKdsI18n();
  const storageKey = useMemo(
    () => trainingProgressStorageKey(session.venue.id, session.user.id),
    [session.user.id, session.venue.id],
  );
  const steps = useMemo(
    () => trainingStepsForRoles(session.venue.roles).filter((step) => step.surface === "kds"),
    [session.venue.roles],
  );
  const [progress, setProgress] = useState<TrainingProgress>(() => emptyTrainingProgress());
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setProgress(parseTrainingProgress(readStorage(storageKey)));
    setHydrated(true);
  }, [storageKey]);

  if (!session.venue.training || steps.length === 0) {
    return null;
  }

  function persist(next: TrainingProgress): void {
    setProgress(next);
    writeStorage(storageKey, serializeTrainingProgress(next));
  }

  const current = hydrated ? resumeTrainingStep(progress, steps) : null;
  const completedCount = steps.filter((step) => progress.completed.includes(step.id)).length;

  return (
    <section
      data-testid="training-tour"
      aria-label={t("training.rolePath")}
      className="flex min-h-10 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-surface-raised px-3 py-2 text-xs text-ink"
    >
      <span className="inline-flex items-center gap-1.5 font-medium text-ink-2">
        <GraduationCap className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
        {t("training.stepOf", {
          current: Math.min(completedCount + 1, steps.length),
          total: steps.length,
        })}
      </span>
      {progress.skipped ? (
        <>
          <span data-testid="training-skipped" className="text-ink-2">
            {t("training.skipped")}
          </span>
          <button
            type="button"
            data-testid="training-resume"
            onClick={() => persist(resumeTrainingProgress(progress, steps))}
            className="vif-focus-ring min-h-11 rounded-md border border-line bg-surface px-3 text-xs font-semibold text-ink"
          >
            {t("training.resumeTour")}
          </button>
        </>
      ) : current ? (
        <>
          <span data-testid="training-tour-step" className="min-w-0 flex-1">
            <strong className="font-semibold text-ink">{t(stepTitleKey(current.id))}</strong>
            <span className="text-ink-2"> · {t(stepBodyKey(current.id))}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-testid="training-skip"
              onClick={() => persist(skipTrainingProgress(progress))}
              className="vif-focus-ring inline-flex min-h-11 items-center gap-1 rounded-md border border-line bg-surface px-2.5 font-semibold text-ink-2"
            >
              <SkipForward className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
              {t("training.skipTour")}
            </button>
            <button
              type="button"
              data-testid="training-next"
              onClick={() => persist(completeTrainingStep(progress, current.id, steps))}
              className="vif-focus-ring min-h-11 rounded-md bg-accent px-3 font-semibold text-accent-ink"
            >
              {current.id === steps[steps.length - 1]?.id
                ? t("training.completeStep")
                : t("training.nextStep")}
            </button>
          </span>
        </>
      ) : (
        <>
          <span data-testid="training-completed" className="font-semibold text-ink">
            {t("training.completedTitle")}
          </span>
          <button
            type="button"
            data-testid="training-restart"
            onClick={() => persist(emptyTrainingProgress())}
            className="vif-focus-ring min-h-11 rounded-md border border-line bg-surface px-3 text-xs font-semibold text-ink"
          >
            {t("training.restartTour")}
          </button>
        </>
      )}
    </section>
  );
}
