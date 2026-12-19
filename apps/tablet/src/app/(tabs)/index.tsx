import { Ionicons } from "@expo/vector-icons";
import { breakpoints } from "@vif/tokens";
import type { ComponentProps } from "react";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { RoomRibbon } from "../../components/room-ribbon";
import { Topbar } from "../../components/topbar";
import { useI18n } from "../../providers/i18n-provider";
import { usePreferences } from "../../providers/preferences-provider";
import { radii, spacing, type TabletColors, typeStyle } from "../../theme/theme";

type RailTab = "reservations" | "waitlist";
type IoniconName = ComponentProps<typeof Ionicons>["name"];

const railTabs: readonly RailTab[] = ["reservations", "waitlist"];

function EmptyBlock({
  colors,
  icon,
  title,
  body,
}: {
  colors: TabletColors;
  icon: IoniconName;
  title: string;
  body: string;
}) {
  return (
    <View style={styles.emptyBlock}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.accentSoft }]}>
        <Ionicons name={icon} size={28} color={colors.accent} />
      </View>
      <Text
        accessibilityRole="header"
        style={[typeStyle("lg", { weight: "600" }), styles.centerText, { color: colors.ink }]}
      >
        {title}
      </Text>
      <Text style={[typeStyle("base"), styles.centerText, { color: colors.ink2 }]}>{body}</Text>
    </View>
  );
}

function CountBadge({ colors }: { colors: TabletColors }) {
  return (
    <View style={[styles.countBadge, { backgroundColor: colors.surfaceSunken }]}>
      <Text style={[typeStyle("2xs", { weight: "600", tabular: true }), { color: colors.ink2 }]}>
        0
      </Text>
    </View>
  );
}

/** Host board shell (DESIGN.md 6.2 / 9.2): ribbon, rail, canvas, context panel. */
export default function HostScreen() {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const { width } = useWindowDimensions();
  const [railTab, setRailTab] = useState<RailTab>("reservations");

  const wide = width >= breakpoints.xl;
  const medium = width >= breakpoints.md;

  const leftRail = (
    <View
      style={[
        styles.panel,
        styles.leftRail,
        wide ? styles.leftRailWide : medium ? styles.leftRailMedium : styles.fullWidth,
        { backgroundColor: colors.surface, borderColor: colors.line },
      ]}
    >
      <View
        accessibilityRole="tablist"
        style={[
          styles.railTabs,
          { backgroundColor: colors.surfaceSunken, borderColor: colors.line },
        ]}
      >
        {railTabs.map((tab) => {
          const selected = tab === railTab;
          const label =
            tab === "reservations"
              ? t("tablet.hostRailReservations")
              : t("tablet.hostRailWaitlist");

          return (
            <Pressable
              key={tab}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => setRailTab(tab)}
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
              <CountBadge colors={colors} />
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.railDivider, { backgroundColor: colors.line }]} />

      <EmptyBlock
        colors={colors}
        icon={railTab === "reservations" ? "calendar-outline" : "people-outline"}
        title={
          railTab === "reservations"
            ? t("tablet.hostRailReservationsEmpty")
            : t("tablet.hostRailWaitlistEmpty")
        }
        body={
          railTab === "reservations"
            ? t("tablet.hostRailReservationsBody")
            : t("tablet.hostRailWaitlistBody")
        }
      />
    </View>
  );

  const canvas = (
    <View
      style={[
        styles.panel,
        styles.canvas,
        { backgroundColor: colors.surface, borderColor: colors.lineStrong },
      ]}
    >
      <EmptyBlock
        colors={colors}
        icon="map-outline"
        title={t("tablet.roomTitle")}
        body={t("tablet.roomBody")}
      />
    </View>
  );

  const rightRail = (
    <View
      style={[
        styles.panel,
        styles.rightRail,
        { backgroundColor: colors.surface, borderColor: colors.line },
      ]}
    >
      <Text style={[typeStyle("md", { weight: "600" }), { color: colors.ink }]}>
        {t("tablet.hostContextTitle")}
      </Text>
      <Text style={[typeStyle("base"), { color: colors.ink2 }]}>{t("tablet.hostContextBody")}</Text>
      <View style={[styles.contextDivider, { backgroundColor: colors.line }]} />
      <View style={styles.contextRow}>
        <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>{t("tablet.coversLabel")}</Text>
        <Text style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink }]}>
          —
        </Text>
      </View>
      <View style={styles.contextRow}>
        <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>{t("tablet.pacingLabel")}</Text>
        <Text style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink }]}>
          —
        </Text>
      </View>
    </View>
  );

  return (
    <View style={[styles.screen, { backgroundColor: colors.canvas }]}>
      <Topbar title={t("tablet.serviceName")} showDate />
      <RoomRibbon />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {wide ? (
          <View style={[styles.row, styles.fill]}>
            {leftRail}
            {canvas}
            {rightRail}
          </View>
        ) : medium ? (
          <View style={[styles.row, styles.fill]}>
            {leftRail}
            {canvas}
          </View>
        ) : (
          <View style={[styles.stack, styles.fill]}>
            {canvas}
            {leftRail}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    padding: spacing[6],
  },
  fill: {
    flex: 1,
  },
  row: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: spacing[6],
  },
  stack: {
    flexDirection: "column",
    gap: spacing[6],
  },
  panel: {
    borderWidth: 1,
    borderRadius: radii.lg,
    overflow: "hidden",
  },
  leftRail: {
    padding: spacing[5],
    gap: spacing[5],
    minHeight: 280,
  },
  leftRailWide: {
    width: 280,
  },
  leftRailMedium: {
    width: 240,
  },
  fullWidth: {
    alignSelf: "stretch",
  },
  canvas: {
    flex: 1,
    minHeight: 280,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing[6],
  },
  rightRail: {
    width: 320,
    padding: spacing[6],
    gap: spacing[4],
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
    minHeight: 44,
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
  railDivider: {
    height: 1,
  },
  emptyBlock: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[4],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[8],
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  centerText: {
    textAlign: "center",
  },
  contextDivider: {
    height: 1,
    marginVertical: spacing[2],
  },
  contextRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 32,
  },
});
