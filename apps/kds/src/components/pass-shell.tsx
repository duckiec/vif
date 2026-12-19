"use client";

import type { MessageKey } from "@vif/i18n";
import { Card, EmptyState, IconButton, SegmentedControl, Select, StatusDot } from "@vif/ui";
import {
  ChefHat,
  ListOrdered,
  type LucideIcon,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  Wifi,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useKdsI18n } from "../i18n/provider";
import { kdsSoundStorageKey, readStoredSoundEnabled, soundStorageValue } from "../lib/preferences";
import { LocaleSwitcher } from "./locale-switcher";
import { PassSkeleton } from "./pass-skeleton";

type PassView = "line" | "expo";
type Station = "all" | "hot" | "grill" | "cold" | "bar" | "pastry";
type Course = "all" | "starter" | "main" | "dessert";

const stationOrder: readonly Station[] = ["all", "hot", "grill", "cold", "bar", "pastry"];
const courseOrder: readonly Course[] = ["all", "starter", "main", "dessert"];
const stationKeys: Record<Station, MessageKey> = {
  all: "kds.stationAll",
  hot: "kds.stationHot",
  grill: "kds.stationGrill",
  cold: "kds.stationCold",
  bar: "kds.stationBar",
  pastry: "kds.stationPastry",
};
const courseKeys: Record<Course, MessageKey> = {
  all: "kds.courseAll",
  starter: "kds.courseStarter",
  main: "kds.courseMain",
  dessert: "kds.courseDessert",
};

function isOneOf<T extends string>(values: readonly T[], value: string): value is T {
  return (values as ReadonlyArray<string>).includes(value);
}

/** Placeholder counts until tickets arrive in a later step. */
const placeholderCounts = { items: 0, late: 0 } as const;

/** Decorative all-day load bars; values double as stable keys. */
const passLoadRatios = [0.65, 0.4, 0.5, 0.25, 0.35, 0.3] as const;

function initialSoundEnabled(): boolean {
  if (typeof window === "undefined") {
    return true;
  }
  return readStoredSoundEnabled(window.localStorage);
}

function useVenueClock(): { now: Date; time: string; label: string } {
  const { t, formatTime } = useKdsI18n();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const time = formatTime(now);
  return { now, time, label: `${t("kds.clockLabel")} ${time}` };
}

function PassWorkspace() {
  const { t } = useKdsI18n();
  const [view, setView] = useState<PassView>("line");
  const [station, setStation] = useState<Station>("all");
  const [course, setCourse] = useState<Course>("all");
  const [soundEnabled, setSoundEnabled] = useState<boolean>(initialSoundEnabled);
  const { now, time, label: clockLabel } = useVenueClock();

  const toggleSound = useCallback(() => {
    setSoundEnabled((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(kdsSoundStorageKey, soundStorageValue(next));
      } catch {
        // Storage can be unavailable; the in-memory toggle still applies.
      }
      return next;
    });
  }, []);

  const stationOptions = stationOrder.map((value) => ({ value, label: t(stationKeys[value]) }));
  const courseOptions = courseOrder.map((value) => ({ value, label: t(courseKeys[value]) }));

  const emptyTitle = view === "line" ? t("kds.noTicketsTitle") : t("kds.expoEmptyTitle");
  const emptyBody = view === "line" ? t("kds.noTicketsBody") : t("kds.expoEmptyBody");
  const EmptyIcon: LucideIcon = view === "line" ? UtensilsCrossed : ChefHat;

  return (
    <div className="flex h-dvh min-h-dvh flex-col overflow-hidden bg-canvas text-ink">
      <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-surface px-4 py-1.5">
        <div className="flex h-11 items-center gap-2 pr-1">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-accent" />
          <span className="text-lg font-semibold tracking-tight text-ink">
            {t("common.appName")}
          </span>
          <span aria-hidden="true" className="h-5 w-px bg-line-strong" />
          <span className="text-sm font-medium text-ink-2">{t("kds.title")}</span>
        </div>

        <SegmentedControl
          label={t("kds.viewLabel")}
          value={view}
          size="lg"
          fullWidth={false}
          className="w-40"
          options={[
            { value: "line", label: t("kds.line") },
            { value: "expo", label: t("kds.expo") },
          ]}
          onValueChange={(value) => {
            if (value === "line" || value === "expo") {
              setView(value);
            }
          }}
        />

        <Select
          label={t("kds.stationLabel")}
          labelClassName="sr-only"
          containerClassName="w-44"
          selectSize="lg"
          value={station}
          options={stationOptions}
          placeholder={t("kds.stationLabel")}
          onValueChange={(value) => {
            if (isOneOf(stationOrder, value)) {
              setStation(value);
            }
          }}
        />

        <Select
          label={t("kds.courseLabel")}
          labelClassName="sr-only"
          containerClassName="w-44"
          selectSize="lg"
          value={course}
          options={courseOptions}
          placeholder={t("kds.courseLabel")}
          onValueChange={(value) => {
            if (isOneOf(courseOrder, value)) {
              setCourse(value);
            }
          }}
        />

        <div className="min-w-0 flex-1" />

        <IconButton
          label={soundEnabled ? t("kds.soundOn") : t("kds.soundOff")}
          icon={soundEnabled ? Volume2 : VolumeX}
          variant="ghost"
          size="md"
          onClick={toggleSound}
        />

        <LocaleSwitcher />

        <div
          role="timer"
          aria-label={clockLabel}
          className="vif-tabular flex h-11 items-center px-1 text-lg font-semibold text-ink"
        >
          <time dateTime={now.toISOString()} aria-hidden="true">
            {time}
          </time>
        </div>

        <span className="sr-only" aria-live="polite">
          {t("kds.stationLabel")} : {t(stationKeys[station])} · {t("kds.courseLabel")} :{" "}
          {t(courseKeys[course])}
        </span>
      </header>

      <main id="pass-grid" className="flex min-h-0 flex-1 flex-col p-4">
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto min-[744px]:grid-cols-2 min-[1194px]:grid-cols-3">
          <Card
            padding="lg"
            className="col-span-full flex min-h-[320px] items-center justify-center border-dashed"
          >
            <EmptyState
              icon={<EmptyIcon strokeWidth={1.75} />}
              tone="amber"
              title={emptyTitle}
              description={emptyBody}
            />
          </Card>
        </div>
      </main>

      <footer className="flex min-h-16 shrink-0 flex-wrap items-center gap-x-6 gap-y-2 border-t border-line bg-surface px-4 py-2">
        <div className="flex h-11 items-center gap-2">
          <ListOrdered className="size-icon-lg text-ink-3" strokeWidth={1.75} aria-hidden="true" />
          <span className="text-sm font-semibold tracking-wide text-ink-2 uppercase">
            {t("kds.allDay")}
          </span>
        </div>

        <div className="flex items-center gap-5">
          <div className="flex items-baseline gap-1.5">
            <span className="vif-tabular text-2xl font-semibold text-ink">
              {placeholderCounts.items}
            </span>
            <span className="text-xs font-medium text-ink-2">{t("kds.itemCount")}</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="vif-tabular text-2xl font-semibold text-ink">
              {placeholderCounts.late}
            </span>
            <span className="text-xs font-medium text-ink-2">{t("kds.lateCount")}</span>
          </div>
        </div>

        <div className="hidden min-w-40 flex-1 items-center gap-1.5 md:flex" aria-hidden="true">
          {passLoadRatios.map((ratio) => (
            <span
              key={ratio}
              className="h-1.5 flex-1 rounded-full bg-surface-sunken"
              style={{ flexGrow: ratio }}
            />
          ))}
        </div>

        <StatusDot
          label={t("kds.connection")}
          tone="moss"
          size="md"
          icon={<Wifi className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />}
        />
      </footer>
    </div>
  );
}

/**
 * Full-screen pass route. Shows a skeleton during the first frame while the
 * shell hydrates, then the persistent workspace.
 */
export function PassShell() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setReady(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return ready ? <PassWorkspace /> : <PassSkeleton />;
}
