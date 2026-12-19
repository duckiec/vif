import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router/js-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useI18n } from "../../providers/i18n-provider";
import { usePreferences } from "../../providers/preferences-provider";

/** Host + Server tab navigator (DESIGN.md 6.2 / 6.3). */
export default function TabsLayout() {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.canvas },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.ink2,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.line,
          borderTopWidth: 1,
          height: 64 + insets.bottom,
          paddingTop: 6,
          paddingBottom: 6 + insets.bottom,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "600",
        },
        tabBarItemStyle: {
          minHeight: 48,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("nav.host"),
          tabBarAccessibilityLabel: t("nav.host"),
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? "grid" : "grid-outline"}
              size={24}
              color={focused ? colors.accent : colors.ink2}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="server"
        options={{
          title: t("nav.server"),
          tabBarAccessibilityLabel: t("nav.server"),
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? "receipt" : "receipt-outline"}
              size={24}
              color={focused ? colors.accent : colors.ink2}
            />
          ),
        }}
      />
    </Tabs>
  );
}
