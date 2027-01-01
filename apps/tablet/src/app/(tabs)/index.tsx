import { Ionicons } from "@expo/vector-icons";
import { breakpoints } from "@vif/tokens";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { BootSkeleton } from "../../components/boot-skeleton";
import {
  type HostContextAction,
  HostContextPanel,
  type HostSelection,
} from "../../components/host/host-context-panel";
import { HostFloorCanvas } from "../../components/host/host-floor-canvas";
import { ReservationsRail, WaitlistRail } from "../../components/host/host-rails";
import {
  type HostSheetResult,
  type HostSheetState,
  HostSheets,
} from "../../components/host/host-sheets";
import { HostSignIn } from "../../components/host/host-sign-in";
import { HostSkeleton } from "../../components/host/host-skeleton";
import { HostButton, InlineNotice, stateMeta } from "../../components/host/primitives";
import { RoomRibbon } from "../../components/room-ribbon";
import { Topbar } from "../../components/topbar";
import { TrainingTourCard } from "../../components/training-tour-card";
import { isSeatable } from "../../features/host/model";
import type { HostBoardSnapshot } from "../../features/host/types";
import { useHostBoard } from "../../features/host/use-host-board";
import { type HostAuthSession, useAuth } from "../../providers/auth-provider";
import { useI18n } from "../../providers/i18n-provider";
import { usePreferences } from "../../providers/preferences-provider";
import { radii, spacing, touch, typeStyle } from "../../theme/theme";

type RailTab = "reservations" | "waitlist";

const railTabs: readonly RailTab[] = ["reservations", "waitlist"];

function readServiceDateFromUrl(): string | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }
  const raw = new URLSearchParams(window.location.search).get("date");
  return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : undefined;
}

function findTable(board: HostBoardSnapshot, tableId: string) {
  for (const floor of board.floors) {
    const table = floor.tables.find((candidate) => candidate.id === tableId);
    if (table) {
      return table;
    }
  }
  return null;
}

function RailTabs({
  active,
  onChange,
  reservationCount,
  waitlistCount,
}: {
  active: RailTab;
  onChange: (tab: RailTab) => void;
  reservationCount: number;
  waitlistCount: number;
}) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.railTabs, { backgroundColor: colors.surfaceSunken, borderColor: colors.line }]}
    >
      {railTabs.map((tab) => {
        const selected = tab === active;
        const label =
          tab === "reservations" ? t("tablet.hostRailReservations") : t("tablet.hostRailWaitlist");
        const count = tab === "reservations" ? reservationCount : waitlistCount;
        return (
          <Pressable
            key={tab}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            onPress={() => onChange(tab)}
            style={[
              styles.railTab,
              {
                backgroundColor: selected ? colors.surfaceRaised : "transparent",
                borderColor: selected ? colors.line : "transparent",
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                typeStyle("sm", { weight: "600" }),
                { color: selected ? colors.ink : colors.ink2 },
              ]}
            >
              {label}
            </Text>
            <View style={[styles.countBadge, { backgroundColor: colors.surface }]}>
              <Text
                style={[typeStyle("2xs", { weight: "600", tabular: true }), { color: colors.ink2 }]}
              >
                {count}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function HostBoardView({
  session,
  onUnauthorized,
}: {
  session: HostAuthSession;
  onUnauthorized: () => void;
}) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const { width } = useWindowDimensions();
  const [serviceDate] = useState<string | undefined>(() => readServiceDateFromUrl());
  const [railTab, setRailTab] = useState<RailTab>("reservations");
  const [selection, setSelection] = useState<HostSelection>(null);
  const [sheet, setSheet] = useState<HostSheetState | null>(null);
  const [offlineDismissed, setOfflineDismissed] = useState(false);

  const host = useHostBoard({
    token: session.token,
    venueId: session.venue.id,
    ...(serviceDate ? { serviceDate } : {}),
    onUnauthorized,
  });
  const {
    board,
    loading,
    loadError,
    syncState,
    nowMs,
    pending,
    pendingCount,
    conflictCount,
    lastSyncAt,
    presence,
    updatePresence,
  } = host;
  const viewingTableId = selection?.kind === "table" ? selection.tableId : null;
  const editingSheet = sheet !== null;

  useEffect(() => {
    updatePresence({ tableId: viewingTableId, editing: editingSheet });
  }, [editingSheet, updatePresence, viewingTableId]);

  useEffect(() => {
    if (syncState !== "offline") {
      setOfflineDismissed(false);
    }
  }, [syncState]);

  const isWide = width >= breakpoints.xl;
  const isTabletLandscape = width >= breakpoints.lg;
  const isNarrow = width < breakpoints.lg;

  useEffect(() => {
    if (!board || !selection) {
      return;
    }
    if (selection.kind === "table" && !findTable(board, selection.tableId)) {
      setSelection(null);
    } else if (
      selection.kind === "reservation" &&
      !board.reservations.some((entry) => entry.id === selection.reservationId)
    ) {
      setSelection(null);
    } else if (
      selection.kind === "waitlist" &&
      !board.waitlist.some((entry) => entry.id === selection.waitlistId)
    ) {
      setSelection(null);
    }
  }, [board, selection]);

  const selectedTable = useMemo(() => {
    if (!board || selection?.kind !== "table") {
      return null;
    }
    return findTable(board, selection.tableId);
  }, [board, selection]);

  const selectedReservation = useMemo(() => {
    if (!board || selection?.kind !== "reservation") {
      return null;
    }
    return board.reservations.find((entry) => entry.id === selection.reservationId) ?? null;
  }, [board, selection]);

  const selectedWaitlist = useMemo(() => {
    if (!board || selection?.kind !== "waitlist") {
      return null;
    }
    return board.waitlist.find((entry) => entry.id === selection.waitlistId) ?? null;
  }, [board, selection]);

  const handleSelectTable = useCallback((tableId: string) => {
    setSelection({ kind: "table", tableId });
  }, []);

  const handleSelectReservation = useCallback((reservationId: string) => {
    setSelection({ kind: "reservation", reservationId });
  }, []);

  const handleSelectWaitlist = useCallback((waitlistId: string) => {
    setSelection({ kind: "waitlist", waitlistId });
  }, []);

  const handleContextAction = useCallback((action: HostContextAction) => {
    if (action.type === "seat") {
      setSheet({
        kind: "seat",
        ...(action.tableId ? { tableId: action.tableId } : {}),
        ...(action.reservationId ? { reservationId: action.reservationId } : {}),
        ...(action.waitlistId ? { waitlistId: action.waitlistId } : {}),
      });
    } else if (action.type === "transfer") {
      setSheet({ kind: "transfer", tableId: action.tableId });
    } else if (action.type === "merge") {
      setSheet({ kind: "merge", tableId: action.tableId });
    } else if (action.type === "block") {
      setSheet({ kind: "block", tableId: action.tableId, blocked: action.blocked });
    } else if (action.type === "move-reservation") {
      setSheet({ kind: "move-reservation", reservationId: action.reservationId });
    } else if (action.type === "cancel-reservation") {
      setSheet({ kind: "cancel-reservation", reservationId: action.reservationId });
    } else if (action.type === "no-show-reservation") {
      setSheet({ kind: "no-show-reservation", reservationId: action.reservationId });
    } else {
      setSheet({ kind: "call-waitlist", waitlistId: action.waitlistId });
    }
  }, []);

  const handleSheetDone = useCallback((result: HostSheetResult) => {
    setSheet(null);
    if (result.kind === "transfer" || result.kind === "merge") {
      setSelection({ kind: "table", tableId: result.targetTableId });
    } else if (result.kind === "seat" || result.kind === "block") {
      setSelection({ kind: "table", tableId: result.tableId });
    } else if (result.kind === "move-reservation") {
      setSelection({ kind: "reservation", reservationId: result.reservationId });
    } else if (result.kind === "call-waitlist") {
      setSelection({ kind: "waitlist", waitlistId: result.waitlistId });
    } else {
      setSelection(null);
    }
  }, []);

  const primaryAction = useMemo((): {
    label: string;
    icon: "people-outline" | "swap-horizontal-outline";
    run: () => void;
  } | null => {
    if (!board || !selection) {
      return null;
    }
    if (selectedTable) {
      if (isSeatable(selectedTable.status)) {
        return {
          label: t("host.primarySeatFor", { label: selectedTable.label }),
          icon: "people-outline",
          run: () =>
            setSheet({
              kind: "seat",
              tableId: selectedTable.id,
              ...(selectedTable.reservation?.status === "confirmed"
                ? { reservationId: selectedTable.reservation.id }
                : {}),
            }),
        };
      }
      if (selectedTable.session) {
        return {
          label: t("host.primaryTransferFor", { label: selectedTable.label }),
          icon: "swap-horizontal-outline",
          run: () => setSheet({ kind: "transfer", tableId: selectedTable.id }),
        };
      }
      return null;
    }
    if (selectedReservation && selectedReservation.status === "confirmed") {
      return {
        label: t("host.primarySeatFor", {
          label: selectedReservation.guestName ?? t("host.guestWalkIn"),
        }),
        icon: "people-outline",
        run: () => setSheet({ kind: "seat", reservationId: selectedReservation.id }),
      };
    }
    if (selectedWaitlist) {
      return {
        label: t("host.primarySeatFor", {
          label: selectedWaitlist.guestName ?? t("host.guestWalkIn"),
        }),
        icon: "people-outline",
        run: () => setSheet({ kind: "seat", waitlistId: selectedWaitlist.id }),
      };
    }
    return null;
  }, [board, selectedReservation, selectedTable, selectedWaitlist, selection, t]);

  const selectionSummary = useMemo(() => {
    if (selectedTable) {
      const meta = stateMeta(selectedTable.status, colors);
      return `${selectedTable.label} \u00b7 ${t(meta.labelKey)}`;
    }
    if (selectedReservation) {
      const statusLabel =
        selectedReservation.status === "pending"
          ? t("host.resStatusPending")
          : selectedReservation.status === "seated"
            ? t("host.resStatusSeated")
            : selectedReservation.status === "cancelled"
              ? t("host.resStatusCancelled")
              : selectedReservation.status === "no_show"
                ? t("host.resStatusNoShow")
                : t("host.resStatusConfirmed");
      return `${selectedReservation.guestName ?? t("host.guestWalkIn")} \u00b7 ${statusLabel}`;
    }
    if (selectedWaitlist) {
      return selectedWaitlist.guestName ?? t("host.guestWalkIn");
    }
    return "";
  }, [colors, selectedReservation, selectedTable, selectedWaitlist, t]);

  const topbarTitle = t("tablet.serviceName");
  const venueName = board?.venue.name ?? session.venue.name;

  if (loading && !board) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.canvas }]}>
        <Topbar
          title={topbarTitle}
          venueName={venueName}
          showDate
          syncState="syncing"
          pendingCount={pendingCount}
          conflictCount={conflictCount}
          lastSyncAt={lastSyncAt}
          onRetry={() => {
            void host.refresh();
          }}
        />
        <RoomRibbon board={null} />
        <View style={styles.skeletonWrap}>
          <HostSkeleton />
        </View>
      </View>
    );
  }

  if (!board) {
    const message =
      loadError && (loadError.code === "network" || loadError.status === 0)
        ? t("host.errorNetwork")
        : loadError?.status === 403
          ? t("host.loadError")
          : t("host.loadError");
    return (
      <View style={[styles.screen, { backgroundColor: colors.canvas }]}>
        <Topbar
          title={topbarTitle}
          venueName={venueName}
          showDate
          syncState={syncState}
          pendingCount={pendingCount}
          conflictCount={conflictCount}
          lastSyncAt={lastSyncAt}
          onRetry={() => {
            void host.refresh();
          }}
        />
        <RoomRibbon board={null} />
        <View style={styles.errorWrap}>
          <InlineNotice message={message} tone="error" />
          <HostButton
            label={t("errors.retry")}
            icon="refresh-outline"
            variant="primary"
            size="lg"
            onPress={() => {
              void host.refresh();
            }}
          />
        </View>
      </View>
    );
  }

  const reservationsRail = (
    <ReservationsRail
      reservations={board.reservations}
      timeZone={board.venue.timezone}
      selectedReservationId={selection?.kind === "reservation" ? selection.reservationId : null}
      onSelectReservation={handleSelectReservation}
    />
  );
  const waitlistRail = (
    <WaitlistRail
      entries={board.waitlist}
      nowMs={nowMs}
      selectedWaitlistId={selection?.kind === "waitlist" ? selection.waitlistId : null}
      suggestions={board.waitlistSuggestions ?? []}
      onSelectWaitlist={handleSelectWaitlist}
      onSuggestionPress={(suggestion) => {
        setSelection({ kind: "waitlist", waitlistId: suggestion.entryId });
        setSheet({
          kind: "seat",
          waitlistId: suggestion.entryId,
          tableId: suggestion.tableId,
        });
      }}
    />
  );

  const tabbedRails = (
    <View
      style={[
        styles.tabbedRailPanel,
        { backgroundColor: colors.surface, borderColor: colors.line },
      ]}
    >
      <RailTabs
        active={railTab}
        onChange={setRailTab}
        reservationCount={board.summary.reservationCount}
        waitlistCount={board.summary.waitlistCount}
      />
      <View style={styles.tabbedRailBody}>
        {railTab === "reservations" ? reservationsRail : waitlistRail}
      </View>
    </View>
  );

  const canvas = (
    <HostFloorCanvas
      board={board}
      selectedTableId={selection?.kind === "table" ? selection.tableId : null}
      onSelectTable={handleSelectTable}
      onDeselect={() => setSelection(null)}
    />
  );

  const contextPanel =
    selection && !sheet ? (
      <View
        style={[
          styles.contextOverlay,
          isNarrow ? styles.contextOverlayNarrow : styles.contextOverlayWide,
        ]}
      >
        <HostContextPanel
          board={board}
          selection={selection}
          nowMs={nowMs}
          onAction={handleContextAction}
          onSelectTable={(tableId) => setSelection({ kind: "table", tableId })}
          onClose={() => setSelection(null)}
        />
      </View>
    ) : null;

  const mainContent = isWide ? (
    <View style={styles.wideRow}>
      <View style={styles.reservationsRailWide}>{reservationsRail}</View>
      <View style={styles.waitlistRailWide}>{waitlistRail}</View>
      <View style={styles.canvasWrap}>{canvas}</View>
    </View>
  ) : isTabletLandscape ? (
    <View style={styles.wideRow}>
      <View style={styles.tabbedRailWrap}>{tabbedRails}</View>
      <View style={styles.canvasWrap}>{canvas}</View>
    </View>
  ) : (
    <ScrollView
      style={styles.narrowScroll}
      contentContainerStyle={styles.narrowContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.narrowCanvas}>{canvas}</View>
      <View style={styles.narrowRail}>{tabbedRails}</View>
    </ScrollView>
  );

  return (
    <View style={[styles.screen, { backgroundColor: colors.canvas }]}>
      <Topbar
        title={topbarTitle}
        venueName={venueName}
        showDate
        syncState={syncState}
        pendingCount={pendingCount}
        conflictCount={conflictCount}
        lastSyncAt={lastSyncAt}
        onRetry={() => {
          void host.refresh();
        }}
        presence={presence}
        currentUserId={session.user.id}
      />
      {session.venue.training ? <TrainingTourCard session={session} surface="host" /> : null}
      <RoomRibbon
        board={board}
        nowMs={nowMs}
        selectedReservationId={selection?.kind === "reservation" ? selection.reservationId : null}
        onSelectReservation={handleSelectReservation}
      />
      {syncState === "offline" && !offlineDismissed ? (
        <View
          accessibilityRole="alert"
          testID="host-offline-banner"
          style={[
            styles.offlineBanner,
            { backgroundColor: colors.stoneSoft, borderBottomColor: colors.stone },
          ]}
        >
          <Ionicons name="cloud-offline-outline" size={16} color={colors.ink2} />
          <Text
            style={[typeStyle("sm", { weight: "500" }), styles.offlineText, { color: colors.ink }]}
          >
            {t("host.offlineBanner")}
            {pendingCount > 0 ? ` ${t("sync.pendingCount", { count: pendingCount })}` : ""}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("sync.offlineBannerDismiss")}
            onPress={() => setOfflineDismissed(true)}
            style={styles.bannerClose}
          >
            <Ionicons name="close-outline" size={18} color={colors.ink2} />
          </Pressable>
        </View>
      ) : null}
      <View style={styles.contentWrap}>
        {mainContent}
        {contextPanel}
      </View>
      {selection && !sheet ? (
        <View
          style={[
            styles.bottomBar,
            {
              backgroundColor: colors.surfaceRaised,
              borderTopColor: colors.line,
            },
          ]}
        >
          <Text
            numberOfLines={1}
            style={[
              typeStyle("md", { weight: "600" }),
              styles.bottomSummary,
              { color: colors.ink },
            ]}
          >
            {selectionSummary}
          </Text>
          {primaryAction ? (
            <HostButton
              label={primaryAction.label}
              icon={primaryAction.icon}
              variant="primary"
              size="lg"
              disabled={pending}
              onPress={primaryAction.run}
            />
          ) : null}
        </View>
      ) : null}
      <HostSheets
        board={board}
        sheet={sheet}
        onClose={() => setSheet(null)}
        onSeat={host.performSeat}
        onTransfer={host.performTransfer}
        onMerge={host.performMerge}
        onBlock={host.performBlock}
        onMoveReservation={host.performMoveReservation}
        onCancelReservation={host.performCancelReservation}
        onNoShowReservation={host.performNoShowReservation}
        onCallWaitlist={host.performCallWaitlist}
        onDone={handleSheetDone}
      />
    </View>
  );
}

/** Host screen: auth gate + live host board (DESIGN.md 6.2 / 9.2). */
export default function HostScreen() {
  const auth = useAuth();
  const { t } = useI18n();
  const { colors } = usePreferences();

  const handleUnauthorized = useCallback(() => {
    void auth.signOut();
  }, [auth]);

  if (auth.status === "loading") {
    return (
      <BootSkeleton
        colors={colors}
        appName={t("common.appName")}
        loadingLabel={t("common.loading")}
      />
    );
  }

  if (auth.status === "unauthenticated" || !auth.session) {
    return <HostSignIn />;
  }

  return <HostBoardView session={auth.session} onUnauthorized={handleUnauthorized} />;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    position: "relative",
  },
  skeletonWrap: {
    flex: 1,
    padding: spacing[5],
  },
  errorWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[5],
    padding: spacing[8],
  },
  offlineBanner: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[4],
    paddingHorizontal: spacing[6],
    paddingVertical: spacing[3],
    borderBottomWidth: 1,
    flexShrink: 0,
  },
  offlineText: {
    flex: 1,
  },
  bannerClose: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  contentWrap: {
    flex: 1,
    minHeight: 0,
    position: "relative",
  },
  wideRow: {
    flex: 1,
    minHeight: 0,
    flexDirection: "row",
    alignItems: "stretch",
    gap: spacing[4],
    padding: spacing[5],
  },
  reservationsRailWide: {
    width: 214,
    flexShrink: 1,
    minHeight: 0,
  },
  waitlistRailWide: {
    width: 188,
    flexShrink: 1,
    minHeight: 0,
  },
  tabbedRailWrap: {
    width: 244,
    flexShrink: 1,
    minHeight: 0,
  },
  canvasWrap: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
  },
  tabbedRailPanel: {
    flex: 1,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing[4],
    gap: spacing[4],
    overflow: "hidden",
  },
  tabbedRailBody: {
    flex: 1,
    minHeight: 0,
  },
  railTabs: {
    flexDirection: "row",
    padding: spacing[2],
    borderRadius: radii.md,
    borderWidth: 1,
    gap: spacing[2],
  },
  railTab: {
    flex: 1,
    minHeight: touch.minimum,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[3],
    borderRadius: radii.sm,
    borderWidth: 1,
    paddingHorizontal: spacing[3],
  },
  countBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing[2],
  },
  narrowScroll: {
    flex: 1,
  },
  narrowContent: {
    padding: spacing[5],
    gap: spacing[5],
    flexGrow: 1,
  },
  narrowCanvas: {
    height: 420,
  },
  narrowRail: {
    height: 380,
  },
  contextOverlay: {
    position: "absolute",
    zIndex: 30,
  },
  contextOverlayWide: {
    top: spacing[5],
    right: spacing[5],
    bottom: spacing[5],
    width: 304,
  },
  contextOverlayNarrow: {
    top: spacing[4],
    right: spacing[4],
    bottom: spacing[4],
    left: spacing[4],
  },
  bottomBar: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[5],
    paddingHorizontal: spacing[6],
    borderTopWidth: 1,
    flexShrink: 0,
  },
  bottomSummary: {
    flex: 1,
  },
});
