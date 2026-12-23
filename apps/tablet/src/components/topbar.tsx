import { useEffect, useState } from "react";
import { type ColorValue, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { RealtimePresenceViewer } from "../features/realtime/client";
import { useI18n } from "../providers/i18n-provider";
import { usePreferences } from "../providers/preferences-provider";
import { radii, spacing, typeStyle } from "../theme/theme";
import { LocaleSwitcher, ThemeButton } from "./controls";

export type TopbarSyncState = "online" | "syncing" | "offline";

export interface TopbarProps {
  title: string;
  /** Venue name shown beside the Vif mark on the host board. */
  venueName?: string;
  /** Host topbar shows the service date and Aujourd'hui chip beside the service name. */
  showDate?: boolean;
  syncState?: TopbarSyncState;
  /** Authenticated viewers/editors connected to this venue (Socket.IO presence). */
  presence?: ReadonlyArray<RealtimePresenceViewer>;
  /** Current device user, shown as "Vous" in the presence list. */
  currentUserId?: string;
}

function SyncPill({
  color,
  label,
  showText,
}: {
  color: ColorValue;
  label: string;
  showText: boolean;
}) {
  return (
    <View accessible accessibilityLabel={label} style={styles.syncPill}>
      <View style={[styles.syncDot, { backgroundColor: color }]} />
      {showText ? (
        <Text style={[typeStyle("xs", { weight: "600" }), { color }]}>{label}</Text>
      ) : null}
    </View>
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
  presence,
  currentUserId,
}: TopbarProps) {
  const { t, formatDate, formatTime } = useI18n();
  const { colors } = usePreferences();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [now, setNow] = useState(() => new Date());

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
  const syncLabel =
    syncState === "offline"
      ? t("common.offline")
      : syncState === "syncing"
        ? t("common.syncing")
        : t("common.online");
  const syncColor =
    syncState === "offline" ? colors.stone : syncState === "syncing" ? colors.amber : colors.moss;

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

        <SyncPill color={syncColor} label={syncLabel} showText={showSyncText} />

        <LocaleSwitcher />
        <ThemeButton />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
  },
  syncDot: {
    width: 8,
    height: 8,
    borderRadius: radii.full,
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
});
