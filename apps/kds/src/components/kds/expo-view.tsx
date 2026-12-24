import { Button, cn, EmptyState } from "@vif/ui";
import { ChefHat, CircleCheck, Flame, TriangleAlert } from "lucide-react";
import { courseLabelKey, stationLabelKey } from "../../features/kds/labels";
import {
  buildExpoColumns,
  type ExpoCourseCard,
  type ExpoStationStatus,
} from "../../features/kds/model";
import type { KdsSnapshot } from "../../features/kds/types";
import { useKdsI18n } from "../../i18n/provider";

interface ExpoViewProps {
  snapshot: KdsSnapshot;
  courseFilter: string;
  nowMs: number;
  onReady: (card: ExpoCourseCard) => void;
}

const CARD_BORDER: Record<"normal" | "warning" | "critical", string> = {
  normal: "border-pass-line",
  warning: "border-pass-warning",
  critical: "border-pass-critical",
};

function cardTone(card: ExpoCourseCard): "normal" | "warning" | "critical" {
  if (card.critical) {
    return "critical";
  }
  return card.late ? "warning" : "normal";
}

function StationRow({
  line,
  stationLabel,
  firedLabel,
  readyLabel,
}: {
  line: ExpoStationStatus;
  stationLabel: string;
  firedLabel: string;
  readyLabel: string;
}) {
  const { t } = useKdsI18n();
  const ready = line.status === "ready";
  const statusText = ready ? readyLabel : firedLabel;
  return (
    <li
      data-testid={`kds-expo-station-${line.station}`}
      className={cn(
        "flex min-h-11 items-center justify-between gap-2 rounded-md border px-2.5 py-1.5",
        ready
          ? "border-pass-line bg-pass-raised text-pass-ink-2"
          : "border-pass-warning/70 bg-pass-surface text-pass-warning",
      )}
      aria-label={t("kds.stationStatusAria", { station: stationLabel, status: statusText })}
    >
      <span className="flex min-w-0 items-center gap-2 text-base font-medium text-ink">
        {ready ? (
          <CircleCheck
            className="size-icon-md shrink-0 text-moss"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        ) : (
          <Flame
            className="size-icon-md shrink-0 text-pass-warning"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        )}
        <span className="truncate">{stationLabel}</span>
      </span>
      <span
        className={cn(
          "shrink-0 text-xs font-semibold uppercase",
          ready ? "text-moss" : "text-pass-warning",
        )}
      >
        {statusText}
      </span>
    </li>
  );
}

export function ExpoView({ snapshot, courseFilter, nowMs, onReady }: ExpoViewProps) {
  const { t } = useKdsI18n();
  const columns = buildExpoColumns(snapshot, courseFilter, nowMs, {
    warningMinutes: snapshot.warningMinutes,
    criticalMinutes: snapshot.criticalMinutes,
  });
  const stationLabel = (station: string) => {
    const key = stationLabelKey(station);
    return key ? t(key) : station;
  };
  const courseLabel = (course: string) => {
    const key = courseLabelKey(course);
    return key ? t(key) : course;
  };

  if (columns.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <EmptyState
          icon={<ChefHat strokeWidth={1.75} />}
          tone="stone"
          title={t("kds.expoEmptyTitle")}
          description={t("kds.expoEmptyBody")}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="kds-expo-view">
      <h2 className="text-xs font-semibold tracking-[0.06em] text-ink-2 uppercase">
        {t("kds.expoHeading")}
      </h2>
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto md:grid-cols-2 xl:grid-cols-4">
        {columns.map((column) => (
          <section
            key={column.course}
            data-testid={`kds-expo-column-${column.course}`}
            className="flex min-w-0 flex-col gap-3"
          >
            <h3 className="border-b border-line pb-2 text-sm font-semibold tracking-[0.04em] text-pass-ink uppercase">
              {courseLabel(column.course)}
            </h3>
            <div className="flex flex-col gap-3">
              {column.cards.map((card) => {
                const tone = cardTone(card);
                const stationItems = card.stations.map((line) => ({
                  ...line,
                  label: stationLabel(line.station),
                }));
                return (
                  <article
                    key={`${card.orderId}:${card.course}`}
                    data-testid={`kds-expo-card-${card.orderId}-${card.course}`}
                    data-tone={tone}
                    className={cn(
                      "flex flex-col gap-3 rounded-lg border bg-surface p-4 text-ink",
                      CARD_BORDER[tone],
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2">
                          <span className="vif-tabular text-3xl leading-none font-semibold tracking-tight text-ink">
                            {card.tableLabel}
                          </span>
                          <span className="text-xs font-medium text-ink-2">
                            {t("kds.covers", { count: card.covers })}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm text-ink-2">
                          {card.guestName ?? card.serverName ?? ""}
                        </p>
                      </div>
                      {card.late ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-pass-warning px-2 py-0.5 text-2xs font-semibold text-pass-warning">
                          <TriangleAlert
                            className="size-icon-sm"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          {t("kds.overdueBadge")}
                        </span>
                      ) : null}
                    </div>

                    <ul className="flex flex-col gap-2 border-t border-line pt-3">
                      {stationItems.map((line) => (
                        <StationRow
                          key={line.station}
                          line={line}
                          stationLabel={line.label}
                          firedLabel={t("kds.stationFired")}
                          readyLabel={t("kds.stationReady")}
                        />
                      ))}
                    </ul>

                    <Button
                      type="button"
                      variant="primary"
                      size="xl"
                      fullWidth
                      aria-label={t("kds.allReadyAria", {
                        table: card.tableLabel,
                        course: courseLabel(card.course),
                      })}
                      className="bg-pass-bump text-pass-ink hover:bg-pass-bump active:bg-pass-bump"
                      onClick={() => onReady(card)}
                    >
                      {t("kds.allReady")}
                    </Button>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
