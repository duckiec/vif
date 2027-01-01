"use client";

import { Button, Card, Dialog, StatusDot } from "@vif/ui";
import { GraduationCap, RotateCcw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchTrainingStatus,
  resetTrainingDemo,
  TrainingApiError,
} from "@/features/training/client";
import {
  formatTrainingDate,
  type TrainingResetResult,
  type TrainingStatus,
} from "@/features/training/model";

type Notice = { tone: "success" | "error"; text: string };

export function TrainingSettingsPanel({
  venueId,
  venueName,
  isTraining,
  canReset,
}: {
  venueId: string;
  venueName: string;
  isTraining: boolean;
  canReset: boolean;
}) {
  const t = useTranslations("training");
  const locale = useLocale();
  const [status, setStatus] = useState<TrainingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const mountedRef = useRef(true);

  const refresh = useCallback(async (): Promise<void> => {
    if (!venueId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const next = await fetchTrainingStatus(venueId);
      if (mountedRef.current) {
        setStatus(next);
      }
    } catch {
      // The training page remains available even when the status card cannot load.
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [venueId]);

  useEffect(() => {
    mountedRef.current = true;
    if (isTraining) {
      void refresh();
    } else {
      setLoading(false);
    }
    return () => {
      mountedRef.current = false;
    };
  }, [isTraining, refresh]);

  async function reset(): Promise<void> {
    if (resetting) {
      return;
    }
    setResetting(true);
    setNotice(null);
    try {
      const result: TrainingResetResult = await resetTrainingDemo(venueId);
      if (mountedRef.current) {
        setStatus(result);
        setConfirmOpen(false);
        setNotice({
          tone: "success",
          text: t("resetSuccess", {
            reservations: result.summary.reservations,
            waitlist: result.summary.waitlist,
            tables: result.summary.openSessions,
          }),
        });
      }
    } catch (error) {
      if (mountedRef.current) {
        setConfirmOpen(false);
        const key =
          error instanceof TrainingApiError && error.fieldCode === "not_training_venue"
            ? "resetNotTraining"
            : error instanceof TrainingApiError && error.status === 403
              ? "resetForbidden"
              : "resetError";
        setNotice({ tone: "error", text: t(key) });
      }
    } finally {
      if (mountedRef.current) {
        setResetting(false);
      }
    }
  }

  const demo = status?.demo ?? null;

  return (
    <Card padding="lg" data-testid="training-settings-panel" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <GraduationCap
            className="mt-0.5 size-icon-md text-ink-2"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div className="flex flex-col gap-1">
            <h2 className="text-lg font-semibold text-ink">{t("resetTitle")}</h2>
            <p className="max-w-[65ch] text-sm text-ink-2">
              {isTraining ? t("resetSubtitle") : t("resetNotTraining")}
            </p>
          </div>
        </div>
        {isTraining ? (
          <StatusDot
            label={venueName}
            tone="amber"
            icon={<GraduationCap className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />}
          />
        ) : null}
      </div>

      {isTraining ? (
        <>
          {loading && !demo ? (
            <p className="text-sm text-ink-2">{t("resetting")}</p>
          ) : demo ? (
            <div data-testid="training-settings-demo" className="flex flex-wrap gap-2 text-sm">
              <span className="rounded-md bg-surface-sunken px-3 py-1.5 text-ink">
                {t("demoServiceDate", { date: formatTrainingDate(demo.serviceDate, locale) })}
              </span>
              <span className="rounded-md bg-surface-sunken px-3 py-1.5 text-ink">
                {t("demoReservations", { count: demo.reservations })}
              </span>
              <span className="rounded-md bg-surface-sunken px-3 py-1.5 text-ink">
                {t("demoWaitlist", { count: demo.waitlistWaiting })}
              </span>
              <span className="rounded-md bg-surface-sunken px-3 py-1.5 text-ink">
                {t("demoOpenTables", { count: demo.openSessions })}
              </span>
              <span className="rounded-md bg-surface-sunken px-3 py-1.5 text-ink">
                {t("demoOpenChecks", { count: demo.openChecks })}
              </span>
              <span className="rounded-md bg-surface-sunken px-3 py-1.5 text-ink">
                {t("demoKdsTickets", { count: demo.kdsTickets })}
              </span>
            </div>
          ) : null}
          <div>
            <Button
              variant="secondary"
              size="md"
              onClick={() => setConfirmOpen(true)}
              disabled={resetting || !canReset}
              leadingIcon={
                <RotateCcw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
              }
              data-testid="training-reset"
            >
              {resetting ? t("resetting") : t("resetButton")}
            </Button>
            {!canReset ? <p className="mt-1 text-xs text-ink-2">{t("resetForbidden")}</p> : null}
          </div>
        </>
      ) : null}

      {notice ? (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          data-testid="training-reset-notice"
          data-tone={notice.tone}
          className={[
            "rounded-md border px-3 py-2 text-sm",
            notice.tone === "error"
              ? "border-red bg-red-soft text-ink"
              : "border-moss bg-moss-soft text-ink",
          ].join(" ")}
        >
          {notice.text}
        </p>
      ) : null}

      <Dialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!resetting) {
            setConfirmOpen(open);
          }
        }}
        title={t("resetConfirmTitle")}
        description={t("resetConfirmBody")}
        closeLabel={t("resetCancel")}
        destructive
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={resetting}
              onClick={() => setConfirmOpen(false)}
              data-testid="training-reset-cancel"
            >
              {t("resetCancel")}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              loading={resetting}
              onClick={() => void reset()}
              data-testid="training-reset-confirm"
            >
              {t("resetConfirmAction")}
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-2">{venueName}</p>
      </Dialog>
    </Card>
  );
}
