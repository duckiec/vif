import { StyleSheet, View } from "react-native";
import { useI18n } from "../../providers/i18n-provider";
import { usePreferences } from "../../providers/preferences-provider";
import { radii, spacing } from "../../theme/theme";

/** Host loading skeleton: 8 skeleton tiles plus reservation and waitlist rows (DESIGN 9.2). */
export function HostSkeleton() {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const tileKeys = ["1", "2", "3", "4", "5", "6", "7", "8"] as const;
  const rowKeys = ["1", "2", "3", "4", "5"] as const;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={t("host.loading")}
      style={styles.root}
    >
      <View style={[styles.rail, { backgroundColor: colors.surface, borderColor: colors.line }]}>
        <View style={[styles.heading, { backgroundColor: colors.surfaceSunken }]} />
        {rowKeys.map((key) => (
          <View key={key} style={[styles.row, { backgroundColor: colors.surfaceSunken }]} />
        ))}
      </View>
      <View
        style={[styles.canvas, { backgroundColor: colors.surface, borderColor: colors.lineStrong }]}
      >
        <View style={styles.tileGrid}>
          {tileKeys.map((key) => (
            <View key={key} style={[styles.tile, { backgroundColor: colors.surfaceSunken }]} />
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: "row",
    gap: spacing[5],
  },
  rail: {
    width: 210,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing[5],
    gap: spacing[4],
  },
  heading: {
    height: 24,
    width: "70%",
    borderRadius: radii.sm,
  },
  row: {
    height: 72,
    borderRadius: radii.md,
  },
  canvas: {
    flex: 1,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing[6],
  },
  tileGrid: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignContent: "space-between",
    justifyContent: "space-between",
    gap: spacing[5],
  },
  tile: {
    width: "22%",
    height: "22%",
    minHeight: 56,
    borderRadius: radii.md,
  },
});
