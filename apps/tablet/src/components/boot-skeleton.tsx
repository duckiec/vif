import { StyleSheet, Text, View } from "react-native";
import { radii, spacing, type TabletColors, typeStyle } from "../theme/theme";

export interface BootSkeletonProps {
  colors: TabletColors;
  appName: string;
  loadingLabel: string;
}

/**
 * App-boot skeleton (DESIGN.md 8.7): centered Vif mark over a thin accent
 * progress line, with layout-preserving skeleton panes from the host/server
 * shell so startup does not jump when data is ready.
 */
export function BootSkeleton({ colors, appName, loadingLabel }: BootSkeletonProps) {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={loadingLabel}
      style={[styles.root, { backgroundColor: colors.canvas }]}
    >
      <View style={styles.lockup}>
        <View style={styles.wordmarkRow}>
          <View style={[styles.mark, { backgroundColor: colors.accent }]} />
          <Text style={[typeStyle("2xl", { weight: "600" }), { color: colors.ink }]}>
            {appName}
          </Text>
        </View>
        <View style={[styles.progressTrack, { backgroundColor: colors.line }]}>
          <View style={[styles.progressFill, { backgroundColor: colors.accent }]} />
        </View>
        <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>{loadingLabel}</Text>
      </View>

      <View
        style={[
          styles.skeletonTopbar,
          { backgroundColor: colors.surface, borderColor: colors.line },
        ]}
      >
        <View style={[styles.skeletonBar, { backgroundColor: colors.surfaceSunken }]} />
        <View style={[styles.skeletonBarShort, { backgroundColor: colors.surfaceSunken }]} />
        <View style={styles.flexSpacer} />
        <View style={[styles.skeletonPill, { backgroundColor: colors.surfaceSunken }]} />
        <View style={[styles.skeletonCircle, { backgroundColor: colors.surfaceSunken }]} />
      </View>

      <View style={styles.skeletonBody}>
        <View
          style={[
            styles.skeletonRail,
            { backgroundColor: colors.surface, borderColor: colors.line },
          ]}
        >
          <View style={[styles.skeletonTitle, { backgroundColor: colors.surfaceSunken }]} />
          <View style={[styles.skeletonLine, { backgroundColor: colors.surfaceSunken }]} />
          <View style={[styles.skeletonLineShort, { backgroundColor: colors.surfaceSunken }]} />
        </View>
        <View
          style={[
            styles.skeletonCanvas,
            { backgroundColor: colors.surface, borderColor: colors.lineStrong },
          ]}
        >
          <View style={[styles.skeletonCircleLg, { backgroundColor: colors.surfaceSunken }]} />
          <View style={[styles.skeletonTitle, { backgroundColor: colors.surfaceSunken }]} />
          <View style={[styles.skeletonLine, { backgroundColor: colors.surfaceSunken }]} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  lockup: {
    position: "absolute",
    top: "38%",
    alignItems: "center",
    gap: spacing[4],
  },
  wordmarkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[4],
  },
  mark: {
    width: 10,
    height: 10,
    borderRadius: radii.full,
  },
  progressTrack: {
    width: 96,
    height: 1,
    overflow: "hidden",
  },
  progressFill: {
    width: "60%",
    height: 1,
  },
  skeletonTopbar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[5],
    paddingHorizontal: spacing[6],
    borderBottomWidth: 1,
    opacity: 0.55,
  },
  skeletonBar: {
    width: 96,
    height: 18,
    borderRadius: radii.sm,
  },
  skeletonBarShort: {
    width: 64,
    height: 14,
    borderRadius: radii.sm,
  },
  flexSpacer: {
    flex: 1,
  },
  skeletonPill: {
    width: 72,
    height: 28,
    borderRadius: radii.full,
  },
  skeletonCircle: {
    width: 32,
    height: 32,
    borderRadius: radii.full,
  },
  skeletonBody: {
    position: "absolute",
    left: spacing[6],
    right: spacing[6],
    bottom: spacing[8],
    height: "48%",
    flexDirection: "row",
    gap: spacing[6],
    opacity: 0.4,
  },
  skeletonRail: {
    width: 180,
    gap: spacing[5],
    padding: spacing[6],
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  skeletonCanvas: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[4],
    padding: spacing[6],
    borderRadius: radii.lg,
    borderWidth: 1,
    borderStyle: "dashed",
  },
  skeletonTitle: {
    width: 140,
    height: 20,
    borderRadius: radii.sm,
  },
  skeletonLine: {
    width: 200,
    height: 14,
    borderRadius: radii.sm,
  },
  skeletonLineShort: {
    width: 120,
    height: 14,
    borderRadius: radii.sm,
  },
  skeletonCircleLg: {
    width: 64,
    height: 64,
    borderRadius: radii.full,
  },
});
