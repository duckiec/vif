"use client";

import { trainingOnboardingMinutes } from "@vif/domain/training";
import { Badge, Button, Card } from "@vif/ui";
import {
  CheckCircle2,
  ClipboardList,
  CreditCard,
  GraduationCap,
  LayoutGrid,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Users,
  UtensilsCrossed,
} from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchTrainingStatus } from "@/features/training/client";
import {
  emptyTrainingTourProgress,
  finishTourStep,
  formatTrainingDate,
  resumeTour,
  resumeTourStep,
  skipTour,
  type TrainingStatus,
  type TrainingStepMeta,
  trainingProgressFromStorage,
  trainingProgressToStorage,
  trainingQuickRefGroups,
  trainingQuickRefKey,
  trainingRoleLabelKey,
  trainingStepBodyKey,
  trainingStepTitleKey,
  trainingStorageKey,
  trainingSurfaceKey,
} from "@/features/training/model";

function stepIcon(stepId: string) {
  const className = "size-icon-md shrink-0";
  switch (stepId) {
    case "host":
      return <Users className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "seat":
      return <LayoutGrid className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "order":
      return <ClipboardList className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "kds":
      return <UtensilsCrossed className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "pay":
      return <CreditCard className={className} strokeWidth={1.75} aria-hidden="true" />;
    default:
      return <GraduationCap className={className} strokeWidth={1.75} aria-hidden="true" />;
  }
}

export function TrainingWorkspace({
  venueId,
  userId,
  venueName,
  roles,
  initialStatus,
}: {
  venueId: string;
  userId: string;
  venueName: string;
  roles: ReadonlyArray<string>;
  initialStatus: TrainingStatus | null;
}) {
  const t = useTranslations("training");
  const locale = useLocale();
  const storageKey = useMemo(() => trainingStorageKey(venueId, userId), [userId, venueId]);
  const [status, setStatus] = useState<TrainingStatus | null>(initialStatus);
  const [loadError, setLoadError] = useState(initialStatus === null);
  const [loading, setLoading] = useState(initialStatus === null);
  const [progress, setProgress] = useState(() => emptyTrainingTourProgress());
  const [hydrated, setHydrated] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    try {
      setProgress(trainingProgressFromStorage(window.localStorage.getItem(storageKey)));
    } catch {
      setProgress(emptyTrainingTourProgress());
    }
    setHydrated(true);
    return () => {
      mountedRef.current = false;
    };
  }, [storageKey]);

  const refresh = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      const next = await fetchTrainingStatus(venueId);
      if (mountedRef.current) {
        setStatus(next);
        setLoadError(false);
      }
    } catch {
      if (mountedRef.current) {
        setLoadError(true);
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [venueId]);

  useEffect(() => {
    if (initialStatus === null) {
      void refresh();
    }
  }, [initialStatus, refresh]);

  function persist(next: typeof progress): void {
    setProgress(next);
    try {
      window.localStorage.setItem(storageKey, trainingProgressToStorage(next));
    } catch {
      // Progress still lives in memory when storage is blocked.
    }
  }

  const steps: TrainingStepMeta[] = status?.steps ?? [];
  const currentStep = hydrated ? resumeTourStep(progress, steps) : null;
  const completedCount = steps.filter((step) => progress.completed.includes(step.id)).length;
  const fullMinutes = trainingOnboardingMinutes();
  const roleGroups = trainingQuickRefGroups(roles);
  const isTraining = status?.isTraining ?? false;

  if (!status) {
    return (
      <div
        className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 py-6 sm:px-6 lg:px-8"
        data-testid="training-workspace"
        data-hydrated={hydrated ? "true" : "false"}
      >
        {loadError ? (
          <Card padding="lg" data-testid="training-error" className="flex flex-col gap-3">
            <p className="text-sm text-ink-2">{t("resetError")}</p>
            <Button
              variant="secondary"
              size="md"
              onClick={() => void refresh()}
              loading={loading}
              data-testid="training-reload"
            >
              {t("refresh")}
            </Button>
          </Card>
        ) : (
          <Card padding="lg" className="text-sm text-ink-2">
            {t("subtitle")}
          </Card>
        )}
      </div>
    );
  }

  return (
    <div
      className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
      data-testid="training-workspace"
      data-hydrated={hydrated ? "true" : "false"}
    >
      {!isTraining ? (
        <Card padding="lg" data-testid="training-live-note" className="flex items-start gap-3">
          <Badge tone="amber">{t("trainingBadge")}</Badge>
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-semibold text-ink">{t("title")}</h2>
            <p className="text-sm text-ink-2">{t("liveVenueNote")}</p>
          </div>
        </Card>
      ) : (
        <Card padding="lg" data-testid="training-demo" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <GraduationCap
                  className="size-icon-md text-ink-2"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold text-ink">{venueName}</h2>
                <Badge tone="amber">{t("trainingBadge")}</Badge>
              </div>
              <p className="text-sm text-ink-2">
                {t("demoServiceDate", {
                  date: status.demo ? formatTrainingDate(status.demo.serviceDate, locale) : "",
                })}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="md"
                onClick={() => void refresh()}
                loading={loading}
                leadingIcon={
                  <RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                }
                data-testid="training-refresh"
              >
                {t("refresh")}
              </Button>
              <Link
                href="/settings"
                className="vif-focus-ring inline-flex h-11 items-center rounded-md border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-sunken"
                data-testid="training-open-reset"
              >
                {t("resetTitle")}
              </Link>
            </div>
          </div>
          {status.demo ? (
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3 lg:grid-cols-5">
              <span className="rounded-md bg-surface-sunken px-3 py-2 font-medium text-ink">
                {t("demoReservations", { count: status.demo.reservations })}
              </span>
              <span className="rounded-md bg-surface-sunken px-3 py-2 font-medium text-ink">
                {t("demoWaitlist", { count: status.demo.waitlistWaiting })}
              </span>
              <span className="rounded-md bg-surface-sunken px-3 py-2 font-medium text-ink">
                {t("demoOpenTables", { count: status.demo.openSessions })}
              </span>
              <span className="rounded-md bg-surface-sunken px-3 py-2 font-medium text-ink">
                {t("demoOpenChecks", { count: status.demo.openChecks })}
              </span>
              <span className="rounded-md bg-surface-sunken px-3 py-2 font-medium text-ink">
                {t("demoKdsTickets", { count: status.demo.kdsTickets })}
              </span>
            </div>
          ) : null}
        </Card>
      )}

      <div
        className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]"
        data-testid="training-tour"
      >
        <Card padding="lg" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-base font-semibold text-ink">{t("rolePath")}</h2>
              <p className="text-sm text-ink-2" data-testid="training-estimate">
                {t("estimatedTime", { minutes: fullMinutes })}
              </p>
            </div>
            <span data-testid="training-progress-label">
              <Badge tone="indigo">
                {t("progressLabel", { done: completedCount, total: steps.length })}
              </Badge>
            </span>
          </div>

          {progress.skipped ? (
            <div
              data-testid="training-skipped"
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface-sunken px-3 py-2 text-sm text-ink-2"
            >
              <span>{t("skipped")}</span>
              <Button
                variant="secondary"
                size="md"
                onClick={() => persist(resumeTour(progress, steps))}
                data-testid="training-resume"
              >
                {t("resumeTour")}
              </Button>
            </div>
          ) : null}

          {currentStep ? (
            <section
              data-testid="training-tour-current"
              data-step-id={currentStep.id}
              className="flex flex-col gap-3 rounded-lg border border-line bg-surface-sunken p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-ink-2">
                  {stepIcon(currentStep.id)}
                  {t("stepOf", { current: completedCount + 1, total: steps.length })}
                </span>
                <Badge tone="indigo">{t(trainingSurfaceKey(currentStep.surface))}</Badge>
              </div>
              <div className="flex flex-col gap-1">
                <h3 className="text-lg font-semibold tracking-tight text-ink">
                  {t(trainingStepTitleKey(currentStep.id))}
                </h3>
                <p className="max-w-[65ch] text-sm text-ink-2">
                  {t(trainingStepBodyKey(currentStep.id))}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => persist(finishTourStep(progress, currentStep.id, steps))}
                  data-testid="training-next"
                >
                  {currentStep.id === steps[steps.length - 1]?.id
                    ? t("completeStep")
                    : t("nextStep")}
                </Button>
                <Button
                  variant="ghost"
                  size="md"
                  onClick={() => persist(skipTour(progress))}
                  leadingIcon={
                    <SkipForward className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                  }
                  data-testid="training-skip"
                >
                  {t("skipTour")}
                </Button>
                <span className="text-xs text-ink-2">
                  {t("minutes", { minutes: currentStep.minutes })}
                </span>
              </div>
            </section>
          ) : hydrated && steps.length > 0 ? (
            <div
              data-testid="training-completed"
              role="status"
              className="flex flex-col items-start gap-2 rounded-lg border border-line bg-surface-sunken p-4"
            >
              <span className="inline-flex items-center gap-2 font-medium text-ink">
                <CheckCircle2
                  className="size-icon-md text-moss"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                {t("completedTitle")}
              </span>
              <p className="text-sm text-ink-2">{t("completedBody")}</p>
              <Button
                variant="secondary"
                size="md"
                onClick={() => persist(emptyTrainingTourProgress())}
                leadingIcon={
                  <RotateCcw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                }
                data-testid="training-restart"
              >
                {t("restartTour")}
              </Button>
            </div>
          ) : null}

          <ol className="flex flex-col gap-2" data-testid="training-steps-list">
            {steps.map((step) => {
              const done = progress.completed.includes(step.id);
              const active = currentStep?.id === step.id && !progress.skipped;
              return (
                <li
                  key={step.id}
                  data-testid={`training-step-${step.id}`}
                  data-completed={done ? "true" : "false"}
                  data-active={active ? "true" : "false"}
                  className={[
                    "flex items-start justify-between gap-3 rounded-md border px-3 py-2",
                    active ? "border-line-strong bg-accent-soft" : "border-line bg-surface",
                  ].join(" ")}
                >
                  <div className="flex min-w-0 items-start gap-2">
                    <span className="mt-0.5 text-ink-2">{stepIcon(step.id)}</span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-sm font-medium text-ink">
                        {t(trainingStepTitleKey(step.id))}
                      </span>
                      <span className="text-xs text-ink-2">
                        {t(trainingSurfaceKey(step.surface))} ·{" "}
                        {t("minutes", { minutes: step.minutes })}
                      </span>
                    </div>
                  </div>
                  {done ? (
                    <CheckCircle2
                      className="size-icon-md shrink-0 text-moss"
                      strokeWidth={1.75}
                      aria-label={t("completedTitle")}
                    />
                  ) : null}
                </li>
              );
            })}
          </ol>
          <p className="text-xs text-ink-2">{t("tourProgressStored")}</p>
        </Card>

        <Card padding="lg" className="flex flex-col gap-3" data-testid="training-quickref">
          <h2 className="text-base font-semibold text-ink">{t("quickRefTitle")}</h2>
          {roleGroups.map((group) => {
            const copy = trainingQuickRefKey(group);
            return (
              <section
                key={group}
                data-testid={`training-quickref-${group}`}
                className="flex flex-col gap-1"
              >
                <h3 className="text-sm font-semibold text-ink">
                  {t(copy.titleKey)}{" "}
                  <span className="font-normal text-ink-2">· {t(trainingRoleLabelKey(group))}</span>
                </h3>
                <p className="text-sm text-ink-2">{t(copy.bodyKey)}</p>
              </section>
            );
          })}
        </Card>
      </div>
    </div>
  );
}
