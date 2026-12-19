import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useI18n } from "../providers/i18n-provider";
import { usePreferences } from "../providers/preferences-provider";
import { radii, spacing, typeStyle } from "../theme/theme";

/** Fallback for unknown tablet routes. */
export default function NotFoundScreen() {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: colors.canvas,
          paddingTop: insets.top + spacing[8],
          paddingBottom: insets.bottom + spacing[8],
        },
      ]}
    >
      <View style={[styles.emptyIcon, { backgroundColor: colors.accentSoft }]}>
        <Ionicons name="compass-outline" size={28} color={colors.accent} />
      </View>
      <Text
        accessibilityRole="header"
        style={[typeStyle("xl", { weight: "600" }), { color: colors.ink }]}
      >
        {t("tablet.notFoundTitle")}
      </Text>
      <Text style={[typeStyle("base"), styles.body, { color: colors.ink2 }]}>
        {t("tablet.notFoundBody")}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.replace("/")}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: pressed ? colors.accentPress : colors.accent },
        ]}
      >
        <Text style={[typeStyle("md", { weight: "600" }), { color: colors.accentInk }]}>
          {t("tablet.backToHost")}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[4],
    paddingHorizontal: spacing[8],
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    textAlign: "center",
    maxWidth: 420,
  },
  button: {
    minHeight: 52,
    minWidth: 160,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing[7],
    borderRadius: radii.md,
    marginTop: spacing[2],
  },
});
