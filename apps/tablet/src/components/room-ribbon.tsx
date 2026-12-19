import { breakpoints } from "@vif/tokens";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useI18n } from "../providers/i18n-provider";
import { usePreferences } from "../providers/preferences-provider";
import { spacing, typeStyle } from "../theme/theme";

/** Placeholder date anchors carrying the 17:00–22:00 service window in venue time. */
const serviceOpen = new Date("2026-01-01T17:00:00-05:00");
const serviceClose = new Date("2026-01-01T22:00:00-05:00");

const ticks = [
  { key: "quarter", left: "25%" as const },
  { key: "half", left: "50%" as const },
  { key: "three-quarter", left: "75%" as const },
];

/** 72 px room ribbon (DESIGN.md 6.2 / 7.16) with service window and pacing stats. */
export function RoomRibbon() {
  const { t, formatTime } = useI18n();
  const { colors } = usePreferences();
  const { width } = useWindowDimensions();
  const showStats = width >= breakpoints.md;

  return (
    <View
      accessibilityLabel={`${t("tablet.serviceName")} ${formatTime(serviceOpen)} – ${formatTime(serviceClose)}`}
      style={[styles.ribbon, { backgroundColor: colors.surface, borderBottomColor: colors.line }]}
    >
      <Text style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink2 }]}>
        {formatTime(serviceOpen)}
      </Text>

      <View style={styles.axis} aria-hidden>
        <View style={[styles.axisTrack, { backgroundColor: colors.lineStrong }]} />
        {ticks.map((tick) => (
          <View
            key={tick.key}
            style={[styles.tick, { left: tick.left, backgroundColor: colors.lineStrong }]}
          />
        ))}
        <View style={[styles.nowMarker, { backgroundColor: colors.accent }]}>
          <View style={[styles.nowDot, { backgroundColor: colors.accent }]} />
        </View>
      </View>

      <Text style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink2 }]}>
        {formatTime(serviceClose)}
      </Text>

      {showStats ? (
        <View style={styles.stats}>
          <View style={styles.stat}>
            <Text style={[typeStyle("2xs"), { color: colors.ink2 }]}>
              {t("tablet.coversLabel")}
            </Text>
            <Text
              style={[typeStyle("md", { weight: "600", tabular: true }), { color: colors.ink }]}
            >
              —
            </Text>
          </View>
          <View style={[styles.statDivider, { backgroundColor: colors.line }]} />
          <View style={styles.stat}>
            <Text style={[typeStyle("2xs"), { color: colors.ink2 }]}>
              {t("tablet.pacingLabel")}
            </Text>
            <Text
              style={[typeStyle("md", { weight: "600", tabular: true }), { color: colors.ink }]}
            >
              —
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  ribbon: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    columnGap: spacing[5],
    rowGap: spacing[2],
    paddingHorizontal: spacing[6],
    paddingVertical: spacing[5],
    borderBottomWidth: 1,
    flexWrap: "wrap",
  },
  axis: {
    position: "relative",
    flexGrow: 1,
    minWidth: 96,
    height: 24,
    justifyContent: "center",
  },
  axisTrack: {
    height: 1,
    width: "100%",
  },
  tick: {
    position: "absolute",
    top: 7,
    width: 1,
    height: 10,
  },
  nowMarker: {
    position: "absolute",
    left: "42%",
    top: 0,
    width: 2,
    height: 24,
    alignItems: "center",
    justifyContent: "flex-start",
  },
  nowDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    marginTop: -3,
  },
  stats: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[6],
    paddingLeft: spacing[5],
  },
  stat: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: spacing[3],
  },
  statDivider: {
    width: 1,
    height: 24,
  },
});
