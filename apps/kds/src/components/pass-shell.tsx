import { KDS_CRITICAL_MINUTES, KDS_WARNING_MINUTES, type KdsChimeEvent } from "@vif/domain/kds";
import {
  Button,
  cn,
  Dialog,
  EmptyState,
  IconButton,
  SegmentedControl,
  Select,
  StatusDot,
  ToastProvider,
  useToast,
} from "@vif/ui";
import {
  ArrowLeftRight,
  Ban,
  GraduationCap,
  History,
  ListOrdered,
  LogOut,
  Printer,
  RefreshCw,
  Router,
  TriangleAlert,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { signOutKds } from "../features/kds/api";
import { courseLabelKey, stationLabelKey } from "../features/kds/labels";
import {
  buildLineView,
  type ExpoCourseCard,
  filterKdsTickets,
  recallTickets,
  selectStationOptions,
  ticketsAllDay,
} from "../features/kds/model";
import { printerSummaryLabelKey } from "../features/kds/printers";
import { clearStoredSession, readStoredSession, writeStoredSession } from "../features/kds/session";
import type { KdsSession, KdsTicket, KdsView } from "../features/kds/types";
import { useKds } from "../features/kds/use-kds";
import { useKdsI18n } from "../i18n/provider";
import {
  kdsSessionStorageKey,
  kdsSoundStorageKey,
  kdsStationStorageKey,
  kdsViewStorageKey,
  readStoredSoundEnabled,
  readStoredStation,
  readStoredView,
  soundStorageValue,
  stationStorageValue,
  viewStorageValue,
} from "../lib/preferences";
import { ExpoView } from "./kds/expo-view";
import { KdsSignIn } from "./kds/kds-sign-in";
import { TicketCard } from "./kds/ticket-card";
import { LocaleSwitcher } from "./locale-switcher";
import { PassSkeleton } from "./pass-skeleton";
import { KdsTrainingTourCard } from "./training-tour-card";

function deviceStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function initialSoundEnabled(): boolean {
  return readStoredSoundEnabled(deviceStorage());
}

function initialView(): KdsView {
  return readStoredView(deviceStorage());
}

function initialStation(): string {
  return readStoredStation(deviceStorage());
}

function PassApp() {
  const [session, setSession] = useState<KdsSession | null>(() =>
    readStoredSession(deviceStorage(), kdsSessionStorageKey),
  );

  const handleSignedIn = useCallback((next: KdsSession): void => {
    writeStoredSession(deviceStorage(), kdsSessionStorageKey, next);
    setSession(next);
  }, []);

  const handleSignOut = useCallback((): void => {
    const token = session?.token;
    clearStoredSession(deviceStorage(), kdsSessionStorageKey);
    setSession(null);
    if (token) {
      void signOutKds(token);
    }
  }, [session?.token]);

  const handleUnauthorized = useCallback((): void => {
    const token = session?.token;
    clearStoredSession(deviceStorage(), kdsSessionStorageKey);
    setSession(null);
    if (token) {
      void signOutKds(token);
    }
  }, [session?.token]);

  const handleSwitchVenue = useCallback((venueId: string): void => {
    setSession((current) => {
      if (!current) {
        return current;
      }
      const venue = current.venues.find((candidate) => candidate.id === venueId);
      if (!venue || venue.id === current.venue.id) {
        return current;
      }
      const next = { ...current, venue };
      writeStoredSession(deviceStorage(), kdsSessionStorageKey, next);
      return next;
    });
  }, []);

  if (!session) {
    return <KdsSignIn onSignedIn={handleSignedIn} />;
  }

  return (
    <KdsWorkspace
      key={`${session.venue.id}:${session.user.id}`}
      session={session}
      onSignOut={handleSignOut}
      onUnauthorized={handleUnauthorized}
      onSwitchVenue={handleSwitchVenue}
    />
  );
}

function KdsWorkspace({
  session,
  onSignOut,
  onUnauthorized,
  onSwitchVenue,
}: {
  session: KdsSession;
  onSignOut: () => void;
  onUnauthorized: () => void;
  onSwitchVenue: (venueId: string) => void;
}) {
  const { t, locale, formatTime } = useKdsI18n();
  const { toast } = useToast();
  const [soundEnabled, setSoundEnabled] = useState<boolean>(initialSoundEnabled);
  const [view, setView] = useState<KdsView>(initialView);
  const [station, setStation] = useState<string>(initialStation);
  const [course, setCourse] = useState("all");
  const [recallOpen, setRecallOpen] = useState(false);
  const [venueOpen, setVenueOpen] = useState(false);
  const [chimeEvent, setChimeEvent] = useState<{
    nonce: number;
    ticketId: string;
    kind: "new" | "critical";
  } | null>(null);
  const [announcement, setAnnouncement] = useState<{ id: number; text: string } | null>(null);

  const handleChime = useCallback((event: KdsChimeEvent): void => {
    setChimeEvent({
      nonce: Date.now() + Math.random(),
      ticketId: event.ticketId,
      kind: event.kind,
    });
  }, []);

  const kds = useKds({
    token: session.token,
    venueId: session.venue.id,
    soundEnabled,
    onUnauthorized,
    onChime: handleChime,
  });
  const snapshot = kds.snapshot;

  const stationText = useCallback(
    (name: string): string => {
      const key = stationLabelKey(name);
      return key ? t(key) : name;
    },
    [t],
  );
  const courseText = useCallback(
    (name: string): string => {
      const key = courseLabelKey(name);
      return key ? t(key) : name;
    },
    [t],
  );

  const stationNames = useMemo(() => (snapshot ? selectStationOptions(snapshot) : []), [snapshot]);
  const effectiveStation = station === "all" || stationNames.includes(station) ? station : "all";
  const stationOptions = useMemo(
    () => [
      { value: "all", label: t("kds.stationAll") },
      ...stationNames.map((name) => ({ value: name, label: stationText(name) })),
    ],
    [stationNames, stationText, t],
  );
  const courseOptions = useMemo(
    () =>
      ["all", "starter", "main", "dessert", "drink"].map((value) => ({
        value,
        label: courseText(value),
      })),
    [courseText],
  );

  const aging = useMemo(
    () => ({
      warningMinutes: snapshot?.warningMinutes ?? KDS_WARNING_MINUTES,
      criticalMinutes: snapshot?.criticalMinutes ?? KDS_CRITICAL_MINUTES,
    }),
    [snapshot?.criticalMinutes, snapshot?.warningMinutes],
  );
  const lineView = useMemo(
    () =>
      snapshot && view === "line"
        ? buildLineView(snapshot, { station: effectiveStation, course }, kds.nowMs, aging)
        : null,
    [aging, course, effectiveStation, kds.nowMs, snapshot, view],
  );
  const allDay = useMemo(() => {
    if (!snapshot) {
      return null;
    }
    if (lineView) {
      return lineView.allDay;
    }
    const tickets = filterKdsTickets(snapshot.tickets, { station: "all", course });
    return ticketsAllDay(tickets, kds.nowMs, aging);
  }, [aging, course, kds.nowMs, lineView, snapshot]);
  const bumpedTickets = useMemo(() => (snapshot ? recallTickets(snapshot) : []), [snapshot]);

  useEffect(() => {
    if (!chimeEvent) {
      return;
    }
    const ticket = kds.snapshot?.tickets.find((entry) => entry.id === chimeEvent.ticketId);
    if (!ticket) {
      return;
    }
    setAnnouncement({
      id: chimeEvent.nonce,
      text:
        chimeEvent.kind === "critical"
          ? `${t("kds.criticalLabel")} ${ticket.tableLabel}`
          : t("kds.newTicketAnnouncement", {
              table: ticket.tableLabel,
              course: courseText(ticket.course),
            }),
    });
  }, [chimeEvent, courseText, kds.snapshot, t]);

  useEffect(() => {
    if (!announcement) {
      return;
    }
    const timer = window.setTimeout(() => setAnnouncement(null), 5000);
    return () => window.clearTimeout(timer);
  }, [announcement]);

  const toggleSound = useCallback((): void => {
    setSoundEnabled((current) => {
      const next = !current;
      const storage = deviceStorage();
      if (storage) {
        try {
          storage.setItem(kdsSoundStorageKey, soundStorageValue(next));
        } catch {
          // In-memory mute still applies for this session.
        }
      }
      return next;
    });
  }, []);

  const changeView = useCallback((next: KdsView): void => {
    setView(next);
    const storage = deviceStorage();
    if (storage) {
      try {
        storage.setItem(kdsViewStorageKey, viewStorageValue(next));
      } catch {
        // Ignore blocked storage.
      }
    }
  }, []);

  const changeStation = useCallback((value: string): void => {
    setStation(value);
    const storage = deviceStorage();
    if (storage) {
      try {
        storage.setItem(kdsStationStorageKey, stationStorageValue(value));
      } catch {
        // Ignore blocked storage.
      }
    }
  }, []);

  const handleRecallTicket = useCallback(
    (ticket: KdsTicket): void => {
      const label = t("kds.recallToast", {
        table: ticket.tableLabel,
        station: stationText(ticket.station),
      });
      void kds.recallTicket(ticket).then((outcome) => {
        if (outcome.ok) {
          toast({ title: label, tone: "success", duration: 5000 });
        } else {
          toast({ title: t("kds.actionFailed"), tone: "error" });
        }
      });
    },
    [kds, stationText, t, toast],
  );

  const handleBump = useCallback(
    (ticket: KdsTicket): void => {
      const label = t("kds.bumpedToast", {
        table: ticket.tableLabel,
        station: stationText(ticket.station),
      });
      toast({
        title: label,
        tone: "success",
        duration: 5000,
        action: {
          label: t("kds.undo"),
          onClick: () => {
            handleRecallTicket(ticket);
          },
        },
      });
      void kds.bumpTicket(ticket).then((outcome) => {
        if (!outcome.ok) {
          toast({ title: t("kds.actionFailed"), tone: "error" });
        }
      });
    },
    [handleRecallTicket, kds, stationText, t, toast],
  );

  const handleExpoReady = useCallback(
    (card: ExpoCourseCard): void => {
      toast({
        title: t("kds.courseReadyToast", {
          table: card.tableLabel,
          course: courseText(card.course),
        }),
        tone: "success",
        duration: 5000,
      });
      void kds.fireCourse(card.orderId, card.course).then((outcome) => {
        if (!outcome.ok) {
          toast({ title: t("kds.actionFailed"), tone: "error" });
        }
      });
    },
    [courseText, kds, t, toast],
  );

  const clockTime = formatTime(new Date(kds.nowMs));
  const clockLabel = `${t("kds.clockLabel")} ${clockTime}`;
  const soldOutItems = snapshot?.items86 ?? [];
  const syncOffline = kds.syncState === "offline";
  const syncConflict = kds.syncState === "conflict";
  const syncTone = syncConflict
    ? "red"
    : syncOffline
      ? "amber"
      : kds.syncState === "syncing"
        ? "stone"
        : "moss";
  const syncLabel = syncConflict
    ? t("kds.conflict")
    : syncOffline
      ? t("kds.cloudOffline")
      : kds.syncState === "syncing"
        ? t("kds.syncing")
        : t("kds.connection");
  const printerState = kds.printerState;
  const printerAlerts = printerState?.alerts ?? [];
  const printerOverall = printerState?.overall ?? "ok";
  const printerTone: "moss" | "amber" | "red" =
    printerOverall === "offline" ? "red" : printerOverall === "degraded" ? "amber" : "moss";
  const printerLabel = printerState ? t(printerSummaryLabelKey(printerState)) : t("kds.printers");
  const showPrinterStrip =
    printerState !== null && (printerState.overall !== "ok" || printerAlerts.length > 0);

  return (
    <div className="flex h-dvh min-h-dvh flex-col overflow-hidden bg-canvas text-ink">
      <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-line bg-surface px-3">
        <div className="flex shrink-0 items-center gap-2 pr-1">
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
          className="w-36 shrink-0"
          options={[
            { value: "line", label: t("kds.line") },
            { value: "expo", label: t("kds.expo") },
          ]}
          onValueChange={(value) => {
            if (value === "line" || value === "expo") {
              changeView(value);
            }
          }}
        />

        <Select
          label={t("kds.stationLabel")}
          labelClassName="sr-only"
          containerClassName="w-32 shrink-0"
          selectSize="lg"
          value={view === "expo" ? "all" : effectiveStation}
          options={stationOptions}
          placeholder={t("kds.stationLabel")}
          disabled={view === "expo"}
          onValueChange={changeStation}
        />

        <Select
          label={t("kds.courseLabel")}
          labelClassName="sr-only"
          containerClassName="w-32 shrink-0"
          selectSize="lg"
          value={course}
          options={courseOptions}
          placeholder={t("kds.courseLabel")}
          onValueChange={setCourse}
        />

        <div className="min-w-0 flex-1" />

        {session.venues.length > 1 ? (
          <button
            type="button"
            data-testid="venue-switcher"
            aria-label={t("training.switchVenue")}
            onClick={() => setVenueOpen(true)}
            className="vif-focus-ring inline-flex h-11 shrink-0 items-center gap-1 rounded-md border border-line bg-surface px-2 text-ink-2 hover:text-ink"
          >
            <ArrowLeftRight className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : null}

        {printerState !== null ? (
          <span
            role="status"
            data-testid="kds-printer-status"
            data-printer-state={printerOverall}
            aria-label={t("kds.printerStatusAria")}
            className="inline-flex h-11 shrink-0 items-center gap-1 rounded-md border border-line bg-surface px-2"
          >
            <StatusDot
              label={printerLabel}
              tone={printerTone}
              size="md"
              icon={<Printer className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />}
            />
            {printerAlerts.length > 0 ? (
              <span
                data-testid="kds-printer-alert-count"
                className="vif-tabular text-xs font-semibold text-amber"
              >
                {printerAlerts.length}
              </span>
            ) : null}
          </span>
        ) : null}

        {syncOffline ? (
          <span
            role="status"
            data-testid="kds-hub-badge"
            aria-label={t("kds.hubAria")}
            className="inline-flex h-11 shrink-0 items-center rounded-md border border-amber bg-pass-raised px-2"
          >
            <StatusDot
              label={t("kds.hubBadge")}
              tone="amber"
              size="md"
              icon={<Router className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />}
            />
          </span>
        ) : null}

        <StatusDot
          label={syncLabel}
          tone={syncTone}
          size="md"
          pulse={kds.syncState === "syncing"}
          className="shrink-0"
          icon={
            syncConflict ? (
              <TriangleAlert className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
            ) : syncOffline ? (
              <WifiOff className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Wifi className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
            )
          }
        />

        {kds.conflictCount > 0 ? (
          <span
            data-testid="kds-conflict-count"
            className="vif-tabular shrink-0 text-xs font-semibold text-red"
          >
            {t("sync.conflictCount", { count: kds.conflictCount })}
          </span>
        ) : null}

        {kds.pendingCount > 0 ? (
          <span
            data-testid="kds-pending-sync"
            className="vif-tabular shrink-0 text-xs font-semibold text-amber"
          >
            {t("kds.pendingSync", { count: kds.pendingCount })}
          </span>
        ) : null}

        <IconButton
          label={t("kds.refreshAria")}
          icon={RefreshCw}
          variant="ghost"
          size="md"
          onClick={() => {
            void kds.refresh();
          }}
        />

        <IconButton
          label={soundEnabled ? t("kds.soundOn") : t("kds.soundOff")}
          icon={soundEnabled ? Volume2 : VolumeX}
          variant="ghost"
          size="md"
          active={!soundEnabled}
          onClick={toggleSound}
        />

        <LocaleSwitcher />

        <div
          role="timer"
          aria-label={clockLabel}
          className="vif-tabular flex h-11 shrink-0 items-center px-1 text-lg font-semibold text-ink"
        >
          <time dateTime={new Date(kds.nowMs).toISOString()} aria-hidden="true">
            {clockTime}
          </time>
        </div>

        <IconButton
          label={t("kds.signOut")}
          icon={LogOut}
          variant="ghost"
          size="md"
          onClick={onSignOut}
        />
      </header>

      {session.venue.training ? (
        <div
          data-testid="training-banner"
          role="status"
          className="flex min-h-10 shrink-0 items-center justify-center gap-1.5 bg-amber-soft px-3 text-xs font-semibold text-ink sm:text-sm"
        >
          <GraduationCap className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
          {t("training.banner")}
        </div>
      ) : null}
      <KdsTrainingTourCard session={session} />
      {venueOpen ? (
        <div className="fixed inset-0 z-dialog flex items-start justify-end bg-scrim p-4">
          <button
            type="button"
            aria-label={t("training.close")}
            className="absolute inset-0"
            onClick={() => setVenueOpen(false)}
          />
          <div
            data-testid="venue-picker"
            role="dialog"
            aria-label={t("training.venuesTitle")}
            className="relative flex w-80 max-w-full flex-col gap-2 rounded-xl border border-line bg-surface-raised p-4 shadow-3"
          >
            <h2 className="text-sm font-semibold text-ink">{t("training.venuesTitle")}</h2>
            {session.venues.map((venue) => (
              <button
                key={venue.id}
                type="button"
                data-testid={`venue-option-${venue.id}`}
                aria-pressed={venue.id === session.venue.id}
                onClick={() => {
                  onSwitchVenue(venue.id);
                  setVenueOpen(false);
                }}
                className={[
                  "vif-focus-ring flex min-h-11 items-center justify-between gap-2 rounded-md border px-3 text-left text-sm font-medium",
                  venue.id === session.venue.id
                    ? "border-accent bg-accent-soft text-ink"
                    : "border-line bg-surface text-ink hover:bg-surface-sunken",
                ].join(" ")}
              >
                <span>{venue.name}</span>
                {venue.training ? (
                  <span className="text-xs font-semibold text-amber">
                    {t("training.trainingBadge")}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {showPrinterStrip && printerState ? (
        <div
          data-testid="kds-printer-strip"
          role="status"
          aria-live="polite"
          aria-label={t("kds.printerAlert")}
          className="flex min-h-10 shrink-0 items-center gap-2 overflow-x-auto border-b border-amber bg-amber-soft px-4 text-xs font-medium text-ink"
        >
          <Printer
            className="size-icon-sm shrink-0 text-amber"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className="shrink-0 font-semibold">{printerLabel}</span>
          <span className="shrink-0 text-ink-2">{t("kds.printerFallback")}</span>
          {printerAlerts.slice(0, 6).map((alert) => {
            const printerName = alert.printerName ?? alert.printerId ?? t("kds.printers");
            const label = alert.station
              ? t("kds.printerAlertLabel", {
                  printer: printerName,
                  station: stationText(alert.station),
                })
              : printerName;
            return (
              <span
                key={alert.id}
                data-testid={`kds-printer-alert-${alert.id}`}
                data-alert-severity={alert.severity}
                className="shrink-0 rounded-full border border-amber bg-surface px-2.5 py-0.5 font-semibold text-amber"
              >
                {label}
              </span>
            );
          })}
          {printerAlerts.length > 6 ? (
            <span className="vif-tabular shrink-0 text-ink-2">+{printerAlerts.length - 6}</span>
          ) : null}
        </div>
      ) : null}

      {soldOutItems.length > 0 ? (
        <div
          data-testid="kds-86-strip"
          role="status"
          aria-label={t("kds.soldOutAria")}
          className="flex min-h-10 shrink-0 items-center gap-2 overflow-x-auto border-b border-red bg-red-soft px-4 text-xs font-medium text-red"
        >
          <Ban className="size-icon-sm shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="shrink-0 font-semibold">{t("kds.soldOut")}</span>
          {soldOutItems.map((item) => (
            <span
              key={item.menuItemId}
              data-testid={`kds-86-${item.menuItemId}`}
              className="shrink-0 rounded-full border border-red bg-surface px-2.5 py-0.5 font-semibold text-red"
            >
              {locale === "en-CA" ? item.nameEn : item.nameFr}
            </span>
          ))}
        </div>
      ) : null}

      <main id="pass-grid" className="flex min-h-0 flex-1 flex-col p-4">
        {!snapshot && kds.loading ? (
          <div
            role="status"
            aria-live="polite"
            className="flex min-h-0 flex-1 items-center justify-center text-base font-medium text-ink-2"
          >
            {t("kds.loading")}
          </div>
        ) : null}

        {!snapshot && !kds.loading && kds.loadError ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 text-center">
            <span className="flex size-16 items-center justify-center rounded-full bg-red-soft text-red">
              <TriangleAlert className="size-icon-2xl" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div className="max-w-md">
              <h2 className="text-lg font-semibold text-ink">{t("kds.errorTitle")}</h2>
              <p className="mt-1 text-base text-ink-2">{t("kds.errorBody")}</p>
            </div>
            <Button
              variant="primary"
              size="xl"
              leadingIcon={
                <RefreshCw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
              }
              onClick={() => {
                void kds.refresh();
              }}
            >
              {t("kds.retry")}
            </Button>
          </div>
        ) : null}

        {snapshot && view === "line" && lineView ? (
          lineView.visible.length === 0 ? (
            <div className="flex min-h-0 flex-1 items-center justify-center">
              <EmptyState
                icon={<UtensilsCrossed strokeWidth={1.75} />}
                tone="stone"
                title={t("kds.noTicketsTitle")}
                description={t("kds.noTicketsBody")}
              />
            </div>
          ) : (
            <div
              data-testid="kds-ticket-grid"
              className="grid min-h-0 flex-1 grid-cols-1 content-start gap-4 overflow-y-auto md:grid-cols-2 xl:grid-cols-3"
            >
              {lineView.visible.map((ticket) => (
                <TicketCard
                  key={ticket.id}
                  ticket={ticket}
                  nowMs={kds.nowMs}
                  warningMinutes={snapshot.warningMinutes}
                  criticalMinutes={snapshot.criticalMinutes}
                  onBump={handleBump}
                />
              ))}
              {lineView.overflow > 0 ? (
                <p className="col-span-full text-center text-sm font-medium text-ink-2">
                  {t("kds.hiddenTickets", { count: lineView.overflow })}
                </p>
              ) : null}
            </div>
          )
        ) : null}

        {snapshot && view === "expo" ? (
          <ExpoView
            snapshot={snapshot}
            courseFilter={course}
            nowMs={kds.nowMs}
            onReady={handleExpoReady}
          />
        ) : null}
      </main>

      <footer className="flex min-h-16 shrink-0 items-center gap-4 overflow-hidden border-t border-line bg-surface px-4 py-1.5">
        <div className="flex shrink-0 items-center gap-2">
          <ListOrdered className="size-icon-lg text-ink-2" strokeWidth={1.75} aria-hidden="true" />
          <span className="text-sm font-semibold text-ink-2">{t("kds.allDay")}</span>
        </div>

        {allDay ? (
          <>
            <div data-testid="kds-all-day-count" className="flex shrink-0 items-baseline gap-1.5">
              <span className="vif-tabular text-2xl font-semibold text-ink">{allDay.totalQty}</span>
              <span className="text-xs font-medium text-ink-2">{t("kds.itemCount")}</span>
            </div>
            <div data-testid="kds-late-count" className="flex shrink-0 items-baseline gap-1.5">
              <span
                className={cn(
                  "vif-tabular text-2xl font-semibold",
                  allDay.lateTickets > 0 ? "text-pass-warning" : "text-ink",
                )}
              >
                {allDay.lateTickets}
              </span>
              <span className="text-xs font-medium text-ink-2">{t("kds.lateCount")}</span>
            </div>
            <section
              data-testid="kds-all-day-items"
              aria-label={t("kds.allDayAria")}
              className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto"
            >
              {allDay.items.length === 0 ? (
                <span className="text-xs font-medium text-ink-2">{t("kds.allDayEmpty")}</span>
              ) : (
                allDay.items.map((entry) => (
                  <span
                    key={entry.menuItemId}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface-sunken px-2.5 py-1 text-xs font-medium text-ink"
                  >
                    <span className="vif-tabular font-semibold text-pass-warning">
                      {t("kds.qtyTimes", { qty: entry.qty })}
                    </span>
                    <span>{locale === "en-CA" ? entry.nameEn : entry.nameFr}</span>
                  </span>
                ))
              )}
            </section>
          </>
        ) : (
          <div className="min-w-0 flex-1" />
        )}

        <span
          data-testid="kds-allergen-disclaimer"
          title={t("kds.allergenDisclaimer")}
          className="hidden min-w-0 max-w-[300px] shrink truncate text-xs text-ink-2 lg:inline"
        >
          {t("kds.allergenDisclaimer")}
        </span>

        <Button
          type="button"
          variant="secondary"
          size="md"
          className="shrink-0"
          aria-label={t("kds.recall")}
          leadingIcon={<History className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />}
          onClick={() => setRecallOpen(true)}
        >
          <span>{t("kds.recall")}</span>
          <span className="vif-tabular rounded-full bg-surface-sunken px-1.5 text-xs font-semibold text-ink-2">
            {snapshot?.bumped.length ?? 0}
          </span>
        </Button>
      </footer>

      <Dialog
        open={recallOpen}
        onOpenChange={setRecallOpen}
        title={t("kds.recallTitle")}
        description={t("kds.recallBody")}
        footer={
          <Button type="button" variant="secondary" size="lg" onClick={() => setRecallOpen(false)}>
            {t("kds.close")}
          </Button>
        }
      >
        {bumpedTickets.length === 0 ? (
          <p className="text-sm text-ink-2">{t("kds.recallEmpty")}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {bumpedTickets.map((ticket) => (
              <li
                key={ticket.id}
                className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">
                    {t("kds.pickedUpBy", {
                      table: ticket.tableLabel,
                      station: stationText(ticket.station),
                    })}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-2">
                    {`${courseText(ticket.course)}${
                      ticket.bumpedAt
                        ? ` · ${t("kds.bumpedAt", {
                            time: formatTime(new Date(ticket.bumpedAt)),
                          })}`
                        : ""
                    }`}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  className="shrink-0"
                  aria-label={t("kds.recallAria", {
                    table: ticket.tableLabel,
                    station: stationText(ticket.station),
                  })}
                  leadingIcon={
                    <History className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                  }
                  onClick={() => handleRecallTicket(ticket)}
                >
                  {t("kds.recallButton")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Dialog>

      <div className="sr-only" aria-live="polite">
        {announcement?.text ?? ""}
      </div>
    </div>
  );
}

/**
 * Full-screen pass route. Shows a skeleton during the first frame while the
 * shell hydrates, then the persistent workspace. The pass is always
 * `data-theme="pass"` and uses the shared ToastProvider for bump undo.
 */
export function PassShell() {
  const { t } = useKdsI18n();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setReady(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  if (!ready) {
    return <PassSkeleton />;
  }

  return (
    <ToastProvider label={t("kds.notifications")} position="bottom">
      <PassApp />
    </ToastProvider>
  );
}
