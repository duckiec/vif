import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import {
  type ColorValue,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { RealtimePresenceViewer } from "../features/realtime/client";
import { useAuth } from "../providers/auth-provider";
import { useI18n } from "../providers/i18n-provider";
import { usePreferences } from "../providers/preferences-provider";
import { radii, spacing, typeStyle } from "../theme/theme";
import { LocaleSwitcher, ThemeButton } from "./controls";

export type TopbarSyncState = "online" | "syncing" | "offline" | "conflict";

export interface TopbarProps {
  title: string;
  /** Venue name shown beside the Vif mark on the host board. */
  venueName?: string;
  /** Host topbar shows the service date and Aujourd'hui chip beside the service name. */
  showDate?: boolean;
  syncState?: TopbarSyncState;
  pendingCount?: number;
  conflictCount?: number;
  lastSyncAt?: string | null;
  onRetry?: () => void;
  /** Authenticated viewers/editors connected to this venue (Socket.IO presence). */
  presence?: ReadonlyArray<RealtimePresenceViewer>;
  /** Current device user, shown as "Vous" in the presence list. */
  currentUserId?: string;
}

function stateLabel(state: TopbarSyncState, t: ReturnType<typeof useI18n>["t"]): string {
  if (state === "offline") {
    return t("sync.offline");
  }
  if (state === "conflict") {
    return t("sync.conflict");
  }
  if (state === "syncing") {
    return t("sync.syncing");
  }
  return t("sync.online");
}

function SyncPill({
  state,
  label,
  showText,
  pendingCount,
  conflictCount,
  onPress,
}: {
  state: TopbarSyncState;
  label: string;
  showText: boolean;
  pendingCount: number;
  conflictCount: number;
  onPress: () => void;
}) {
  const { colors } = usePreferences();
  const color: ColorValue =
    state === "offline"
      ? colors.stone
      : state === "conflict"
        ? colors.red
        : state === "syncing"
          ? colors.amber
          : colors.moss;
  const icon =
    state === "offline"
      ? "cloud-offline-outline"
      : state === "conflict"
        ? "warning-outline"
        : state === "syncing"
          ? "sync-outline"
          : null;
  const count = state === "conflict" ? conflictCount : pendingCount;
  const aria =
    state === "conflict" && conflictCount > 0
      ? `${label}, ${conflictCount}`
      : pendingCount > 0
        ? `${label}, ${pendingCount}`
        : label;

  return (
    <Pressable
      testID="sync-pill"
      accessibilityRole="button"
      accessibilityLabel={aria}
      accessibilityHint={label}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [
        styles.syncPill,
        {
          backgroundColor: pressed ? colors.surfaceSunken : "transparent",
          borderColor: pressed ? colors.line : "transparent",
        },
      ]}
    >
      {icon ? (
        <Ionicons name={icon} size={16} color={color} />
      ) : (
        <View style={[styles.syncDot, { backgroundColor: color }]} />
      )}
      {showText ? (
        <Text style={[typeStyle("xs", { weight: "600" }), { color }]}>{label}</Text>
      ) : null}
      {count > 0 ? (
        <View
          style={[
            styles.syncCount,
            {
              backgroundColor: state === "conflict" ? colors.redSoft : colors.amberSoft,
            },
          ]}
        >
          <Text
            style={[
              typeStyle("2xs", { weight: "600", tabular: true }),
              { color: state === "conflict" ? colors.red : colors.amber },
            ]}
          >
            {count}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * Shared tablet topbar (DESIGN.md 6.2/6.3): Vif mark, venue + service name,
 * service date with Aujourd'hui chip, venue clock, status pill, locale switch,
 * and theme toggle. Height stays 64 px on the 1194 px host landscape target.
 */
export function Topbar({
  title,
  venueName,
  showDate = false,
  syncState = "online",
  pendingCount = 0,
  conflictCount = 0,
  lastSyncAt,
  onRetry,
  presence,
  currentUserId,
}: TopbarProps) {
  const { t, formatDate, formatTime } = useI18n();
  const { colors } = usePreferences();
  const auth = useAuth();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [now, setNow] = useState(() => new Date());
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [venueOpen, setVenueOpen] = useState(false);
  const training = auth.session?.venue.training === true;
  const venues = auth.session?.venues ?? [];
  const showVenueSwitcher = venues.length > 1 && auth.session !== null;

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const time = formatTime(now);
  const date = formatDate(now, { weekday: "short", day: "numeric", month: "short" });
  const showVenue = width >= 560;
  const showFullDate = showDate && width >= 960;
  const showTodayChip = showDate && width >= 744;
  const showSyncText = width >= 500;
  const viewers = presence ?? [];
  const showPresenceNames = viewers.length > 0 && width >= 1024;
  const viewerNames = viewers.map((viewer) =>
    viewer.userId === currentUserId ? t("realtime.self") : viewer.name,
  );
  const presenceNamesText = viewerNames.slice(0, 2).join(", ");
  const presenceAria = t("realtime.viewingAria", { names: viewerNames.join(", ") });
  const presenceEditing = viewers.find(
    (viewer) => viewer.editing && viewer.userId !== currentUserId,
  );
  const presenceLabel = presenceEditing
    ? `${presenceAria} · ${t("realtime.editing", { name: presenceEditing.name })}`
    : presenceAria;
  const syncLabel = stateLabel(syncState, t);
  const syncColor =
    syncState === "offline"
      ? colors.stone
      : syncState === "conflict"
        ? colors.red
        : syncState === "syncing"
          ? colors.amber
          : colors.moss;
  const lastSyncDate = lastSyncAt ? new Date(lastSyncAt) : null;
  const lastSyncText =
    lastSyncDate && !Number.isNaN(lastSyncDate.getTime())
      ? formatTime(lastSyncDate)
      : t("sync.neverSynced");

  const openDetails = (): void => {
    setDetailsOpen(true);
  };
  const closeDetails = (): void => {
    setDetailsOpen(false);
  };

  return (
    <View
      style={[
        styles.shell,
        {
          paddingTop: insets.top,
          backgroundColor: colors.surface,
          borderBottomColor: colors.line,
        },
      ]}
    >
      <View style={styles.bar}>
        <View style={styles.brandGroup}>
          <View style={[styles.mark, { backgroundColor: colors.accent }]}>
            <View style={[styles.markDot, { backgroundColor: colors.surface }]} />
          </View>
          <Text style={[typeStyle("lg", { weight: "600" }), { color: colors.ink }]}>
            {venueName ?? t("common.appName")}
          </Text>
          {showVenue ? (
            <>
              <View style={[styles.divider, { backgroundColor: colors.lineStrong }]} />
              <Text style={[typeStyle("sm", { weight: "500" }), { color: colors.ink2 }]}>
                {title}
              </Text>
            </>
          ) : null}
        </View>

        {showFullDate ? (
          <Text
            numberOfLines={1}
            style={[typeStyle("sm"), styles.dateText, { color: colors.ink2 }]}
          >
            {date}
          </Text>
        ) : null}
        {showTodayChip ? (
          <View
            style={[
              styles.todayChip,
              { backgroundColor: colors.surfaceSunken, borderColor: colors.line },
            ]}
          >
            <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink2 }]}>
              {t("host.today")}
            </Text>
          </View>
        ) : null}

        <View style={styles.spacer} />

        <Text
          accessibilityLabel={`${t("tablet.clockLabel")} ${time}`}
          style={[typeStyle("md", { weight: "600", tabular: true }), { color: colors.ink }]}
        >
          {time}
        </Text>

        {viewers.length > 0 ? (
          <View
            testID="presence-pill"
            accessible
            accessibilityLabel={presenceLabel}
            style={[
              styles.presencePill,
              { backgroundColor: colors.surfaceSunken, borderColor: colors.line },
            ]}
          >
            <View style={[styles.presenceDot, { backgroundColor: colors.moss }]} />
            <Text
              numberOfLines={1}
              style={[typeStyle("xs", { weight: "600", tabular: true }), { color: colors.ink }]}
            >
              {viewers.length === 1
                ? t("realtime.viewingOne")
                : t("realtime.viewingCount", { count: viewers.length })}
            </Text>
            {showPresenceNames ? (
              <Text
                numberOfLines={1}
                style={[typeStyle("xs"), styles.presenceNames, { color: colors.ink2 }]}
              >
                {presenceNamesText}
              </Text>
            ) : null}
          </View>
        ) : null}

        <SyncPill
          state={syncState}
          label={syncLabel}
          showText={showSyncText}
          pendingCount={pendingCount}
          conflictCount={conflictCount}
          onPress={openDetails}
        />

        {showVenueSwitcher ? (
          <Pressable
            testID="venue-switcher"
            accessibilityRole="button"
            accessibilityLabel={t("training.switchVenue")}
            hitSlop={4}
            onPress={() => setVenueOpen(true)}
            style={({ pressed }) => [
              styles.venueButton,
              {
                backgroundColor: pressed ? colors.surfaceSunken : "transparent",
                borderColor: colors.line,
              },
            ]}
          >
            <Ionicons name="swap-horizontal-outline" size={18} color={colors.ink2} />
          </Pressable>
        ) : null}

        <LocaleSwitcher />
        <ThemeButton />
      </View>
      {training ? (
        <View
          testID="training-banner"
          accessibilityRole="text"
          style={[styles.trainingBanner, { backgroundColor: colors.amberSoft }]}
        >
          <Ionicons name="school-outline" size={16} color={colors.amber} />
          <Text
            numberOfLines={1}
            style={[typeStyle("xs", { weight: "600" }), { color: colors.ink }]}
          >
            {t("training.banner")}
          </Text>
        </View>
      ) : null}

      <Modal
        transparent
        visible={venueOpen}
        animationType="fade"
        onRequestClose={() => setVenueOpen(false)}
      >
        <View style={styles.modalRoot}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.close")}
            style={[styles.modalBackdrop, { backgroundColor: colors.scrim }]}
            onPress={() => setVenueOpen(false)}
          />
          <View
            testID="venue-picker"
            style={[
              styles.venuePicker,
              {
                top: insets.top + spacing[8] + spacing[8],
                backgroundColor: colors.surfaceRaised,
                borderColor: colors.line,
              },
            ]}
          >
            <Text style={[typeStyle("md", { weight: "600" }), { color: colors.ink }]}>
              {t("training.venuesTitle")}
            </Text>
            {venues.map((venue) => {
              const selected = auth.session?.venue.id === venue.id;
              return (
                <Pressable
                  key={venue.id}
                  testID={`venue-option-${venue.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={venue.name}
                  accessibilityState={{ selected }}
                  onPress={() => {
                    void auth.switchVenue(venue.id);
                    setVenueOpen(false);
                  }}
                  style={({ pressed }) => [
                    styles.venueOption,
                    {
                      backgroundColor: selected
                        ? colors.accentSoft
                        : pressed
                          ? colors.surfaceSunken
                          : colors.surface,
                      borderColor: selected ? colors.accent : colors.line,
                    },
                  ]}
                >
                  <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.ink }]}>
                    {venue.name}
                  </Text>
                  {venue.training ? (
                    <Text style={[typeStyle("2xs", { weight: "600" }), { color: colors.amber }]}>
                      {t("training.trainingBadge")}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      </Modal>
      <Modal transparent visible={detailsOpen} animationType="fade" onRequestClose={closeDetails}>
        <View style={styles.modalRoot}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.close")}
            style={[styles.modalBackdrop, { backgroundColor: colors.scrim }]}
            onPress={closeDetails}
          />
          <View
            testID="sync-details"
            style={[
              styles.detailsPanel,
              {
                top: insets.top + spacing[8] + spacing[8],
                backgroundColor: colors.surfaceRaised,
                borderColor: colors.line,
              },
            ]}
          >
            <View style={styles.detailsHeader}>
              <Text style={[typeStyle("md", { weight: "600" }), { color: colors.ink }]}>
                {t("sync.detailsTitle")}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("common.close")}
                onPress={closeDetails}
                style={styles.detailsClose}
              >
                <Ionicons name="close-outline" size={20} color={colors.ink2} />
              </Pressable>
            </View>

            <View style={styles.detailsRow}>
              <View style={styles.detailsState}>
                <View
                  style={[
                    styles.syncDot,
                    {
                      backgroundColor:
                        syncState === "offline"
                          ? colors.stone
                          : syncState === "conflict"
                            ? colors.red
                            : syncState === "syncing"
                              ? colors.amber
                              : colors.moss,
                    },
                  ]}
                />
                <Text style={[typeStyle("sm", { weight: "600" }), { color: syncColor }]}>
                  {syncLabel}
                </Text>
              </View>
              {syncState === "conflict" && conflictCount > 0 ? (
                <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.red }]}>
                  {t("sync.conflictCount", { count: conflictCount })}
                </Text>
              ) : null}
            </View>

            <View style={styles.detailsRow}>
              <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>{t("sync.lastSync")}</Text>
              <Text
                style={[typeStyle("xs", { weight: "600", tabular: true }), { color: colors.ink }]}
              >
                {lastSyncText}
              </Text>
            </View>

            <View style={styles.detailsRow}>
              <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
                {t("sync.pendingCount", { count: pendingCount })}
              </Text>
            </View>

            <Text
              style={[
                typeStyle("xs"),
                styles.detailsNote,
                { color: colors.ink2, backgroundColor: colors.surfaceSunken },
              ]}
            >
              {t("sync.authoritativeNote")}
            </Text>

            {onRetry ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("sync.retry")}
                onPress={() => {
                  onRetry();
                  closeDetails();
                }}
                style={({ pressed }) => [
                  styles.retryButton,
                  {
                    backgroundColor: pressed ? colors.surfaceSunken : colors.surface,
                    borderColor: colors.lineStrong,
                  },
                ]}
              >
                <Ionicons name="refresh-outline" size={16} color={colors.ink} />
                <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.ink }]}>
                  {t("sync.retry")}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  trainingBanner: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[2],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
  },
  venueButton: {
    minHeight: 44,
    minWidth: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.md,
    borderWidth: 1,
  },
  venuePicker: {
    position: "absolute",
    right: spacing[4],
    width: 320,
    maxWidth: "90%",
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing[4],
    gap: spacing[2],
  },
  venueOption: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing[4],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  shell: {
    borderBottomWidth: 1,
  },
  bar: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "nowrap",
    columnGap: spacing[5],
    paddingHorizontal: spacing[6],
    paddingVertical: spacing[4],
  },
  brandGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    flexShrink: 1,
  },
  mark: {
    width: 24,
    height: 24,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  markDot: {
    width: 8,
    height: 8,
    borderRadius: radii.full,
  },
  divider: {
    width: 1,
    height: 20,
  },
  dateText: {
    marginLeft: spacing[2],
  },
  todayChip: {
    minHeight: 28,
    paddingHorizontal: spacing[4],
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  spacer: {
    flexGrow: 1,
    minWidth: spacing[2],
  },
  syncPill: {
    minHeight: 44,
    minWidth: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[2],
    paddingHorizontal: spacing[2],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  syncDot: {
    width: 8,
    height: 8,
    borderRadius: radii.full,
  },
  syncCount: {
    minWidth: 20,
    height: 20,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing[1],
  },
  presencePill: {
    minHeight: 32,
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
    paddingHorizontal: spacing[4],
    borderRadius: radii.full,
    borderWidth: 1,
    maxWidth: 240,
  },
  presenceDot: {
    width: 8,
    height: 8,
    borderRadius: radii.full,
  },
  presenceNames: {
    flexShrink: 1,
    maxWidth: 110,
  },
  modalRoot: {
    flex: 1,
  },
  modalBackdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  detailsPanel: {
    position: "absolute",
    right: spacing[4],
    width: 320,
    maxWidth: "92%",
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing[5],
    gap: spacing[4],
  },
  detailsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[4],
  },
  detailsClose: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.md,
  },
  detailsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[3],
  },
  detailsState: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
  },
  detailsNote: {
    borderRadius: radii.md,
    padding: spacing[3],
  },
  retryButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[2],
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing[5],
  },
});
