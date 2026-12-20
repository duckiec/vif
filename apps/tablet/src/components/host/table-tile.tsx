import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { elapsedParts, formatElapsedCompact, timerToneAt } from "../../features/host/model";
import type { HostBoardServer, HostBoardTable } from "../../features/host/types";
import { useI18n } from "../../providers/i18n-provider";
import { usePreferences } from "../../providers/preferences-provider";
import { radii, spacing, touch, typeStyle } from "../../theme/theme";
import { stateMeta, timerColor } from "./primitives";

export interface TableTileProps {
  table: HostBoardTable;
  suggestedServer?: HostBoardServer | null;
  selected: boolean;
  dimmed?: boolean;
  left: number;
  top: number;
  width: number;
  height: number;
  onPress: (tableId: string) => void;
}

function shortServerName(name: string | null): string | null {
  if (!name) {
    return null;
  }
  const first = name.trim().split(/\s+/)[0] ?? name;
  return first.length <= 9 ? first : first.slice(0, 9);
}

/**
 * TableTile (DESIGN.md 4.4 / 7.15): full state-toned border + tint, leading
 * state icon + label, table label at 13 px, tabular timer, server + covers,
 * and timer tone carrying both an icon and a Bientôt / Dépassé label. Touch
 * targets are at least 56 px tall and remain tappable in every state.
 */
export function TableTile({
  table,
  suggestedServer,
  selected,
  dimmed = false,
  left,
  top,
  width,
  height,
  onPress,
}: TableTileProps) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const meta = stateMeta(table.status, colors);
  const stateLabel = t(meta.labelKey);
  const session = table.session;
  const serverName = session?.serverName ?? suggestedServer?.name ?? null;
  const serverAria = serverName ? t("host.serverAria", { name: serverName }) : t("host.noServer");
  const reservedParty =
    !session && table.reservation?.status === "confirmed" ? table.reservation.partySize : null;
  const coversAria =
    session || reservedParty !== null
      ? t("host.coverCountAria", { count: session?.covers ?? reservedParty ?? 0 })
      : t("host.seatCountAria", { count: table.seats });
  const timer = session && table.timer ? table.timer : null;
  const timerTone = timer ? timerToneAt(timer.elapsedSeconds, timer.targetMin) : "normal";
  const timerColorValue = timerColor(timerTone, colors);
  const elapsedCompact = timer ? formatElapsedCompact(timer.elapsedSeconds) : null;
  const parts = timer ? elapsedParts(timer.elapsedSeconds) : null;
  const elapsedAria =
    timer && parts
      ? parts.hours > 0
        ? t("host.timerAriaHours", { hours: parts.hours, minutes: parts.minutes })
        : t("host.timerAriaMinutes", { minutes: parts.minutes })
      : t("host.noTimerAria");
  const timerAria =
    timerTone === "critical"
      ? `${elapsedAria}, ${t("host.timerOver")}`
      : timerTone === "warning"
        ? `${elapsedAria}, ${t("host.timerSoon")}`
        : elapsedAria;
  const ariaLabel = t("host.tableAria", {
    label: table.label,
    state: stateLabel,
    covers: coversAria,
    server: serverAria,
    timer: timerAria,
  });
  const serverShort = shortServerName(serverName) ?? t("host.pacingEmpty");
  const rowCovers = session?.covers ?? reservedParty ?? table.seats;
  const rowThreeText = `${serverShort} \u00b7 ${rowCovers}`;
  const filledCovers = session?.covers ?? reservedParty ?? 0;
  const dotCapacity = Math.max(table.seats, filledCovers);
  const dotCount = Math.min(dotCapacity, 8);
  const dotsOverflow = dotCapacity > 8;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={ariaLabel}
      accessibilityState={{ selected }}
      onPress={() => onPress(table.id)}
      style={({ pressed }) => [
        styles.tile,
        {
          left,
          top,
          width,
          height,
          minWidth: 64,
          minHeight: touch.primary + spacing[4],
          backgroundColor: meta.soft,
          borderColor: selected ? colors.accent : meta.color,
          borderWidth: selected ? 2 : 1.5,
          opacity: dimmed ? 0.25 : pressed ? 0.86 : 1,
        },
      ]}
    >
      <View style={styles.row}>
        <Text
          numberOfLines={1}
          style={[typeStyle("sm", { weight: "600" }), styles.label, { color: colors.ink }]}
        >
          {table.label}
        </Text>
        <View style={styles.timerGroup}>
          <Ionicons
            name={
              timerTone === "critical"
                ? "alert-circle-outline"
                : timerTone === "warning"
                  ? "warning-outline"
                  : "time-outline"
            }
            size={12}
            color={timerColorValue}
          />
          <Text
            style={[typeStyle("xs", { weight: "600", tabular: true }), { color: timerColorValue }]}
          >
            {elapsedCompact ?? t("host.pacingEmpty")}
          </Text>
        </View>
      </View>

      <View style={styles.row}>
        <View style={styles.stateGroup}>
          <Ionicons name={meta.icon} size={14} color={meta.color} />
          <Text
            numberOfLines={1}
            style={[typeStyle("2xs", { weight: "600" }), { color: colors.ink }]}
          >
            {stateLabel}
          </Text>
        </View>
        {timerTone !== "normal" ? (
          <View style={styles.timerGroup}>
            <Ionicons name="alert-circle-outline" size={12} color={timerColorValue} />
            <Text style={[typeStyle("2xs", { weight: "600" }), { color: timerColorValue }]}>
              {timerTone === "critical" ? t("host.timerOver") : t("host.timerSoon")}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.dotsRow}>
        {Array.from({ length: dotCount }, (_, index) => (
          <View
            key={String(index)}
            style={[
              styles.coverDot,
              {
                backgroundColor: index < filledCovers ? colors.ink : "transparent",
                borderColor: index < filledCovers ? colors.ink : colors.lineStrong,
              },
            ]}
          />
        ))}
        {dotsOverflow ? (
          <Text style={[typeStyle("2xs", { weight: "600" }), { color: colors.ink2 }]}>{"8+"}</Text>
        ) : null}
      </View>

      <Text
        numberOfLines={1}
        style={[typeStyle("xs", { weight: "500", tabular: true }), { color: colors.ink2 }]}
      >
        {rowThreeText}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    position: "absolute",
    borderRadius: radii.md,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    justifyContent: "space-between",
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[2],
  },
  label: {
    flexShrink: 1,
    fontSize: 13,
    lineHeight: 16,
  },
  timerGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  stateGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    flexShrink: 1,
  },
  dotsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    height: 6,
    overflow: "hidden",
  },
  coverDot: {
    width: 5,
    height: 5,
    borderRadius: radii.full,
    borderWidth: 1,
  },
});
