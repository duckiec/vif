import { Ionicons } from "@expo/vector-icons";
import type { MessageKey } from "@vif/i18n";
import type { ComponentProps, ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { TableState } from "../../features/host/types";
import { usePreferences } from "../../providers/preferences-provider";
import { radii, spacing, type TabletColors, touch, typeStyle } from "../../theme/theme";

export type IoniconName = ComponentProps<typeof Ionicons>["name"];

export interface StateMeta {
  color: string;
  soft: string;
  icon: IoniconName;
  labelKey: MessageKey;
}

export function stateMeta(state: TableState, colors: TabletColors): StateMeta {
  switch (state) {
    case "available":
      return {
        color: colors.moss,
        soft: colors.mossSoft,
        icon: "checkmark-circle-outline",
        labelKey: "host.stateAvailable",
      };
    case "reserved":
      return {
        color: colors.indigo,
        soft: colors.indigoSoft,
        icon: "calendar-outline",
        labelKey: "host.stateReserved",
      };
    case "seated":
      return {
        color: colors.accent,
        soft: colors.accentSoft,
        icon: "people-outline",
        labelKey: "host.stateSeated",
      };
    case "ordering":
      return {
        color: colors.amber,
        soft: colors.amberSoft,
        icon: "create-outline",
        labelKey: "host.stateOrdering",
      };
    case "coursed":
      return {
        color: colors.violet,
        soft: colors.violetSoft,
        icon: "restaurant-outline",
        labelKey: "host.stateCoursed",
      };
    case "bill":
      return {
        color: colors.amber,
        soft: colors.amberSoft,
        icon: "receipt-outline",
        labelKey: "host.stateBill",
      };
    case "paid":
      return {
        color: colors.moss,
        soft: colors.mossSoft,
        icon: "checkmark-done-circle-outline",
        labelKey: "host.statePaid",
      };
    case "dirty":
      return {
        color: colors.stone,
        soft: colors.stoneSoft,
        icon: "sparkles-outline",
        labelKey: "host.stateDirty",
      };
    case "cleaning":
      return {
        color: colors.stone,
        soft: colors.stoneSoft,
        icon: "water-outline",
        labelKey: "host.stateCleaning",
      };
    case "blocked":
      return {
        color: colors.red,
        soft: colors.redSoft,
        icon: "ban-outline",
        labelKey: "host.stateBlocked",
      };
  }
}

export function timerColor(tone: "normal" | "warning" | "critical", colors: TabletColors): string {
  if (tone === "critical") {
    return colors.red;
  }
  if (tone === "warning") {
    return colors.amber;
  }
  return colors.ink2;
}

export function sectionColor(name: string | undefined, colors: TabletColors): string {
  switch (name) {
    case "amber":
      return colors.amber;
    case "indigo":
      return colors.indigo;
    case "violet":
      return colors.violet;
    case "moss":
      return colors.moss;
    default:
      return colors.stone;
  }
}

export function toneColor(
  tone: "quiet" | "steady" | "peak" | "none",
  colors: TabletColors,
): string {
  if (tone === "peak") {
    return colors.red;
  }
  if (tone === "steady") {
    return colors.amber;
  }
  if (tone === "quiet") {
    return colors.moss;
  }
  return colors.line;
}

export interface HostButtonProps {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  fullWidth?: boolean;
  icon?: IoniconName;
  selected?: boolean;
  testID?: string;
}

export function HostButton({
  label,
  onPress,
  variant = "secondary",
  size = "md",
  disabled = false,
  fullWidth = false,
  icon,
  selected = false,
  testID,
}: HostButtonProps) {
  const { colors } = usePreferences();
  const height = size === "lg" ? touch.primary : size === "sm" ? touch.minimum : touch.minimum;
  const background =
    variant === "primary"
      ? selected
        ? colors.accentPress
        : colors.accent
      : variant === "ghost"
        ? selected
          ? colors.accentSoft
          : "transparent"
        : selected
          ? colors.accentSoft
          : colors.surfaceRaised;
  const borderColor =
    variant === "primary"
      ? colors.accent
      : variant === "danger"
        ? colors.red
        : selected
          ? colors.accent
          : colors.lineStrong;
  const textColor =
    variant === "primary"
      ? colors.accentInk
      : variant === "danger"
        ? colors.red
        : variant === "ghost"
          ? colors.ink
          : selected
            ? colors.ink
            : colors.ink;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: variant === "ghost" ? selected : undefined }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          minHeight: height,
          backgroundColor: background,
          borderColor,
          opacity: disabled ? 0.45 : pressed ? 0.86 : 1,
          alignSelf: fullWidth ? "stretch" : "auto",
        },
      ]}
    >
      {icon ? <Ionicons name={icon} size={size === "lg" ? 20 : 16} color={textColor} /> : null}
      <Text
        style={[
          size === "lg" ? typeStyle("md", { weight: "600" }) : typeStyle("sm", { weight: "600" }),
          { color: textColor },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export interface HostSheetProps {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}

export function HostSheet({ title, children, footer, width = 500 }: HostSheetProps) {
  const { colors } = usePreferences();
  return (
    <View style={[styles.sheetOverlay, { backgroundColor: colors.scrim }]}>
      <View
        accessibilityViewIsModal
        style={[
          styles.sheetPanel,
          {
            backgroundColor: colors.surface,
            borderColor: colors.lineStrong,
            maxWidth: width,
          },
        ]}
      >
        <View style={[styles.sheetHeader, { borderBottomColor: colors.line }]}>
          <Text
            accessibilityRole="header"
            style={[typeStyle("xl", { weight: "600" }), { color: colors.ink }]}
          >
            {title}
          </Text>
        </View>
        <ScrollView
          style={styles.sheetScroll}
          contentContainerStyle={styles.sheetContent}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
        {footer ? (
          <View
            style={[
              styles.sheetFooter,
              { borderTopColor: colors.line, backgroundColor: colors.surfaceRaised },
            ]}
          >
            {footer}
          </View>
        ) : null}
      </View>
    </View>
  );
}

export function InlineNotice({
  message,
  tone = "error",
}: {
  message: string;
  tone?: "error" | "warning" | "info";
}) {
  const { colors } = usePreferences();
  const color = tone === "error" ? colors.red : tone === "warning" ? colors.amber : colors.indigo;
  const background =
    tone === "error" ? colors.redSoft : tone === "warning" ? colors.amberSoft : colors.indigoSoft;
  const icon: IoniconName =
    tone === "error"
      ? "alert-circle-outline"
      : tone === "warning"
        ? "warning-outline"
        : "information-circle-outline";
  return (
    <View
      accessibilityRole="alert"
      accessibilityLabel={message}
      style={[styles.notice, { backgroundColor: background, borderColor: color }]}
    >
      <Ionicons name={icon} size={20} color={color} />
      <Text style={[typeStyle("base"), styles.noticeText, { color }]}>{message}</Text>
    </View>
  );
}

export function FieldLabel({ children }: { children: string }) {
  const { colors } = usePreferences();
  return (
    <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.ink2 }]}>{children}</Text>
  );
}

const styles = StyleSheet.create({
  button: {
    minWidth: touch.minimum,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[6],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  sheetOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 50,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing[6],
  },
  sheetPanel: {
    width: "100%",
    maxHeight: "92%",
    borderRadius: radii.xl,
    borderWidth: 1,
    overflow: "hidden",
  },
  sheetHeader: {
    paddingHorizontal: spacing[7],
    paddingVertical: spacing[6],
    borderBottomWidth: 1,
  },
  sheetScroll: {
    flexGrow: 0,
  },
  sheetContent: {
    padding: spacing[7],
    gap: spacing[6],
  },
  sheetFooter: {
    flexDirection: "row",
    justifyContent: "flex-end",
    flexWrap: "wrap",
    gap: spacing[4],
    paddingHorizontal: spacing[7],
    paddingVertical: spacing[6],
    borderTopWidth: 1,
  },
  notice: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[4],
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[4],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  noticeText: {
    flex: 1,
  },
});
