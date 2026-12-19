import { useEffect, useState } from "react";
import { type ColorValue, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useI18n } from "../providers/i18n-provider";
import { usePreferences } from "../providers/preferences-provider";
import { spacing, typeStyle } from "../theme/theme";
import { LocaleSwitcher, ThemeButton } from "./controls";

export interface TopbarProps {
  title: string;
  /** Host topbar shows the service date beside the service name. */
  showDate?: boolean;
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
        <Text style={[typeStyle("xs", { weight: "500" }), { color }]}>{label}</Text>
      ) : null}
    </View>
  );
}

/**
 * Shared tablet topbar (DESIGN.md 6.2/6.3): brand, screen title, optional
 * service date, venue clock, sync pill, locale switch, and theme toggle.
 */
export function Topbar({ title, showDate = false }: TopbarProps) {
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
  const showTitle = width >= 560;
  const showFullDate = showDate && width >= 960;
  const showSyncText = width >= 500;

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
          <View style={[styles.mark, { backgroundColor: colors.accent }]} />
          <Text style={[typeStyle("lg", { weight: "600" }), { color: colors.ink }]}>
            {t("common.appName")}
          </Text>
          {showTitle ? (
            <>
              <View style={[styles.divider, { backgroundColor: colors.lineStrong }]} />
              <Text
                numberOfLines={1}
                style={[typeStyle("sm", { weight: "500" }), { color: colors.ink2 }]}
              >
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

        <View style={styles.spacer} />

        <Text
          accessibilityLabel={`${t("tablet.clockLabel")} ${time}`}
          style={[typeStyle("md", { weight: "600", tabular: true }), { color: colors.ink }]}
        >
          {time}
        </Text>

        <SyncPill color={colors.moss} label={t("common.online")} showText={showSyncText} />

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
    flexWrap: "wrap",
    columnGap: spacing[5],
    rowGap: spacing[3],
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
    width: 10,
    height: 10,
    borderRadius: 999,
  },
  divider: {
    width: 1,
    height: 20,
  },
  dateText: {
    marginLeft: spacing[2],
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
    borderRadius: 999,
  },
});
