import { Ionicons } from "@expo/vector-icons";
import { createTranslator, defaultLocale } from "@vif/i18n";
import { darkColors, lightColors } from "@vif/tokens";
import { type ErrorBoundaryProps, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, useColorScheme, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppProviders } from "../providers/app-providers";
import { usePreferences } from "../providers/preferences-provider";
import { radii, spacing, typeStyle } from "../theme/theme";

function RootNavigator() {
  const { colors, resolvedTheme } = usePreferences();

  return (
    <>
      <StatusBar style={resolvedTheme === "dark" ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.canvas },
        }}
      >
        <Stack.Screen name="(tabs)" />
      </Stack>
    </>
  );
}

/**
 * Root layout: safe areas, persisted locale/theme providers, then the
 * navigator (tab stack or not-found). Preference hydration shows a boot
 * skeleton instead of a blank screen.
 */
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProviders>
        <RootNavigator />
      </AppProviders>
    </SafeAreaProvider>
  );
}

/**
 * Route-level error boundary rendered by Expo Router when a screen throws.
 * It stays outside the preference providers, so it uses the French source
 * catalog and the OS color scheme directly.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const t = createTranslator(defaultLocale);
  const scheme = useColorScheme();
  const colors = scheme === "dark" ? darkColors : lightColors;

  useEffect(() => {
    console.error("Tablet route error", error);
  }, [error]);

  return (
    <SafeAreaProvider>
      <View style={[styles.errorRoot, { backgroundColor: colors.canvas }]}>
        <View style={[styles.errorIcon, { backgroundColor: colors.redSoft }]}>
          <Ionicons name="alert-circle-outline" size={28} color={colors.red} />
        </View>
        <Text style={[typeStyle("lg", { weight: "600" }), { color: colors.ink }]}>
          {t.t("tablet.errorTitle")}
        </Text>
        <Text style={[typeStyle("base"), styles.errorBody, { color: colors.ink2 }]}>
          {t.t("tablet.errorBody")}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            void retry();
          }}
          style={({ pressed }) => [
            styles.errorButton,
            {
              backgroundColor: pressed ? colors.accentPress : colors.accent,
            },
          ]}
        >
          <Text style={[typeStyle("md", { weight: "600" }), { color: colors.accentInk }]}>
            {t.t("errors.retry")}
          </Text>
        </Pressable>
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  errorRoot: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[4],
    padding: spacing[8],
  },
  errorIcon: {
    width: 64,
    height: 64,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  errorBody: {
    textAlign: "center",
    maxWidth: 420,
  },
  errorButton: {
    minHeight: 52,
    minWidth: 160,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing[7],
    borderRadius: radii.md,
    marginTop: spacing[2],
  },
});
