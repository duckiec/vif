import { Ionicons } from "@expo/vector-icons";
import { htmlLang, localeLabels, localeShortLabels, locales } from "@vif/i18n";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useI18n } from "../providers/i18n-provider";
import { usePreferences } from "../providers/preferences-provider";
import { radii, typeStyle } from "../theme/theme";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

/**
 * FR/EN switch for tablet. Segments are 44 pt tall and wide, and locale state
 * updates the i18n provider in place without reloading the app.
 */
export function LocaleSwitcher() {
  const { t, locale, setLocale } = useI18n();
  const { colors } = usePreferences();

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t("common.language")}
      style={[styles.track, { backgroundColor: colors.surfaceSunken, borderColor: colors.line }]}
    >
      {locales.map((value) => {
        const selected = value === locale;
        return (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityLabel={localeLabels[value]}
            accessibilityState={{ checked: selected }}
            onPress={() => {
              if (selected) {
                return;
              }
              setLocale(value);
              if (typeof document !== "undefined") {
                document.documentElement.lang = htmlLang[value];
              }
            }}
            style={[
              styles.segment,
              {
                backgroundColor: selected ? colors.surfaceRaised : "transparent",
                borderColor: selected ? colors.line : "transparent",
              },
            ]}
          >
            <Text
              style={[
                typeStyle("xs", { weight: "600" }),
                { color: selected ? colors.ink : colors.ink2 },
              ]}
            >
              {localeShortLabels[value]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Cycles light -> dark -> system and persists to AsyncStorage. */
export function ThemeButton() {
  const { t } = useI18n();
  const { colors, themePreference, cycleTheme } = usePreferences();

  const icon: IoniconName =
    themePreference === "light"
      ? "sunny-outline"
      : themePreference === "dark"
        ? "moon-outline"
        : "contrast-outline";

  const currentTheme =
    themePreference === "light"
      ? t("common.themeLight")
      : themePreference === "dark"
        ? t("common.themeDark")
        : t("common.themeSystem");

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("tablet.themeToggle")}
      accessibilityHint={t("common.themeCurrent", { theme: currentTheme })}
      hitSlop={4}
      onPress={cycleTheme}
      style={({ pressed }) => [
        styles.iconButton,
        {
          backgroundColor: pressed ? colors.surfaceSunken : colors.surface,
          borderColor: colors.line,
        },
      ]}
    >
      <Ionicons name={icon} size={20} color={colors.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    height: 44,
    borderRadius: radii.md,
    borderWidth: 1,
    overflow: "hidden",
  },
  segment: {
    width: 44,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.md,
    borderWidth: 1,
  },
});
