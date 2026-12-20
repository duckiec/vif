import { Ionicons } from "@expo/vector-icons";
import type { MessageKey } from "@vif/i18n";
import { useMemo, useState } from "react";
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from "react-native";
import type { HostBoardReservation, HostBoardSnapshot } from "../features/host/types";
import { useI18n } from "../providers/i18n-provider";
import { usePreferences } from "../providers/preferences-provider";
import { radii, spacing, type TabletColors, touch, typeStyle } from "../theme/theme";
import { toneColor } from "./host/primitives";

/** Placeholder date anchors carrying the 17:00-22:00 service window in venue time. */
const FALLBACK_OPEN = new Date("2026-01-01T17:00:00-05:00");
const FALLBACK_CLOSE = new Date("2026-01-01T22:00:00-05:00");
const AXIS_PAD_MS = 30 * 60 * 1000;

export interface RoomRibbonProps {
  board?: HostBoardSnapshot | null;
  nowMs?: number;
  selectedReservationId?: string | null;
  onSelectReservation?: (reservationId: string) => void;
}

function sectionColorForReservation(
  reservation: HostBoardReservation,
  board: HostBoardSnapshot,
  colors: TabletColors,
): string {
  if (!reservation.tableId) {
    return colors.stone;
  }
  for (const floor of board.floors) {
    const table = floor.tables.find((candidate) => candidate.id === reservation.tableId);
    if (!table) {
      continue;
    }
    const section = floor.sections.find((candidate) => candidate.id === table.sectionId);
    switch (section?.color) {
      case "amber":
        return colors.amber;
      case "indigo":
        return colors.indigo;
      case "violet":
        return colors.violet;
      case "moss":
        return colors.moss;
      case "stone":
        return colors.stone;
      default:
        return colors.stone;
    }
  }
  return colors.stone;
}

function pacingKey(level: "none" | "quiet" | "steady" | "peak"): MessageKey {
  switch (level) {
    case "peak":
      return "host.pacingPeak";
    case "steady":
      return "host.pacingSteady";
    case "quiet":
      return "host.pacingQuiet";
    case "none":
      return "host.pacingEmpty";
  }
}

/**
 * 72 px reservation timeline + pacing strip (DESIGN.md 6.2 / 7.16). The axis
 * spans open - 30 min to close + 30 min, reservation blocks are proportional
 * to their turn duration, tapped blocks open the reservation in the context
 * rail, and the ribbon collapses to 40 px for more canvas height.
 */
export function RoomRibbon({
  board,
  nowMs,
  selectedReservationId,
  onSelectReservation,
}: RoomRibbonProps) {
  const { t, formatTime } = useI18n();
  const { colors } = usePreferences();
  const [collapsed, setCollapsed] = useState(false);
  const [axisWidth, setAxisWidth] = useState(0);

  const opensAt = board ? new Date(board.serviceWindow.opensAt) : FALLBACK_OPEN;
  const closesAt = board ? new Date(board.serviceWindow.closesAt) : FALLBACK_CLOSE;
  const axisStart = opensAt.getTime() - AXIS_PAD_MS;
  const axisEnd = closesAt.getTime() + AXIS_PAD_MS;
  const axisSpan = Math.max(1, axisEnd - axisStart);
  const currentMs = nowMs ?? (board ? Date.parse(board.serverTime) : Date.now());
  const nowFraction = Math.min(1, Math.max(0, (currentMs - axisStart) / axisSpan));

  const placedReservations = useMemo(() => {
    if (!board) {
      return [];
    }
    const lanes: Array<number> = [];
    return [...board.reservations]
      .sort((first, second) => Date.parse(first.startAt) - Date.parse(second.startAt))
      .map((reservation) => {
        const startMs = Date.parse(reservation.startAt);
        const left = (startMs - axisStart) / axisSpan;
        const width = (reservation.durationMin * 60_000) / axisSpan;
        let lane = lanes.findIndex((laneEnd) => laneEnd <= left + 0.001);
        if (lane === -1) {
          lane = lanes.length < 2 ? lanes.length : 0;
        }
        lanes[lane] = left + width;
        return { reservation, left, width, lane };
      });
  }, [axisSpan, axisStart, board]);

  const onAxisLayout = (event: LayoutChangeEvent): void => {
    setAxisWidth(event.nativeEvent.layout.width);
  };

  const startLabel = formatTime(opensAt);
  const endLabel = formatTime(closesAt);
  const statsCovers = board ? String(board.summary.reservationCovers) : t("host.pacingEmpty");
  const pacingLabel = board ? t(pacingKey(board.pacing.level)) : t("host.pacingEmpty");
  const expandedHeight = 72;

  const toggleLabel = collapsed ? t("host.ribbonExpand") : t("host.ribbonCollapse");

  return (
    <View
      accessibilityLabel={t("host.ribbonLabel")}
      style={[
        styles.ribbon,
        {
          height: collapsed ? 40 : expandedHeight,
          backgroundColor: colors.surface,
          borderBottomColor: colors.line,
        },
      ]}
    >
      <Text style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink2 }]}>
        {startLabel}
      </Text>

      {collapsed ? (
        <View style={styles.collapsedTrack} onLayout={onAxisLayout}>
          <View style={[styles.axisTrack, { backgroundColor: colors.lineStrong }]} />
          <View
            style={[
              styles.nowMarker,
              { left: `${nowFraction * 100}%`, backgroundColor: colors.accent },
            ]}
          >
            <View style={[styles.nowDot, { backgroundColor: colors.accent }]} />
          </View>
        </View>
      ) : (
        <View style={styles.timelineColumn}>
          <View style={styles.timelineArea} onLayout={onAxisLayout}>
            {board && placedReservations.length === 0 ? (
              <Text style={[typeStyle("xs"), styles.emptyText, { color: colors.ink2 }]}>
                {t("host.ribbonEmpty")}
              </Text>
            ) : null}
            {board && axisWidth > 0
              ? placedReservations.map(({ reservation, left, width, lane }) => {
                  const selected = reservation.id === selectedReservationId;
                  const blockLeft = Math.max(0, Math.min(1, left)) * axisWidth;
                  const blockWidth = Math.max(
                    6,
                    Math.min(1 - Math.max(0, left), width) * axisWidth,
                  );
                  const guest = reservation.guestName ?? t("host.guestWalkIn");
                  const party = t("host.partyAria", { party: reservation.partySize });
                  const label = t("host.ribbonBlockAria", {
                    guest,
                    party,
                    time: formatTime(new Date(reservation.startAt)),
                  });
                  return (
                    <Pressable
                      key={reservation.id}
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      accessibilityState={{ selected }}
                      hitSlop={{ top: 17, bottom: 17, left: 4, right: 4 }}
                      onPress={() => onSelectReservation?.(reservation.id)}
                      style={[
                        styles.reservationBlockHit,
                        {
                          left: blockLeft,
                          width: blockWidth,
                          top: lane * 11,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.reservationBlock,
                          {
                            backgroundColor: sectionColorForReservation(reservation, board, colors),
                            borderColor: selected ? colors.ink : "transparent",
                            borderWidth: selected ? 1 : 0,
                          },
                        ]}
                      />
                    </Pressable>
                  );
                })
              : null}
            <View
              pointerEvents="none"
              style={[
                styles.nowMarker,
                { left: `${nowFraction * 100}%`, backgroundColor: colors.accent },
              ]}
            >
              <View style={[styles.nowDot, { backgroundColor: colors.accent }]} />
            </View>
          </View>
          <View accessible accessibilityLabel={t("tablet.pacingLabel")} style={styles.pacingStrip}>
            {board && board.pacing.slots.length > 0
              ? board.pacing.slots.map((slot) => (
                  <View
                    key={slot.startAt}
                    style={[styles.pacingCell, { backgroundColor: toneColor(slot.level, colors) }]}
                  />
                ))
              : Array.from({ length: 20 }, (_, index) => (
                  <View
                    key={String(index)}
                    style={[styles.pacingCell, { backgroundColor: colors.line }]}
                  />
                ))}
          </View>
        </View>
      )}

      <Text style={[typeStyle("sm", { weight: "600", tabular: true }), { color: colors.ink2 }]}>
        {endLabel}
      </Text>

      {!collapsed ? (
        <View style={styles.stats}>
          <View style={styles.stat}>
            <Text style={[typeStyle("2xs"), { color: colors.ink2 }]}>
              {t("tablet.coversLabel")}
            </Text>
            <Text
              style={[typeStyle("md", { weight: "600", tabular: true }), { color: colors.ink }]}
            >
              {statsCovers}
            </Text>
          </View>
          <View style={[styles.statDivider, { backgroundColor: colors.line }]} />
          <View style={styles.stat}>
            <Text style={[typeStyle("2xs"), { color: colors.ink2 }]}>
              {t("tablet.pacingLabel")}
            </Text>
            <Text style={[typeStyle("md", { weight: "600" }), { color: colors.ink }]}>
              {pacingLabel}
            </Text>
          </View>
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={toggleLabel}
        onPress={() => setCollapsed((value) => !value)}
        style={({ pressed }) => [
          styles.toggle,
          {
            backgroundColor: pressed ? colors.surfaceSunken : "transparent",
            borderColor: colors.line,
          },
        ]}
      >
        <Ionicons
          name={collapsed ? "chevron-down-outline" : "chevron-up-outline"}
          size={20}
          color={colors.ink2}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  ribbon: {
    flexDirection: "row",
    alignItems: "center",
    columnGap: spacing[5],
    paddingHorizontal: spacing[6],
    borderBottomWidth: 1,
    flexShrink: 0,
  },
  timelineColumn: {
    flex: 1,
    minWidth: 96,
    gap: spacing[2],
    justifyContent: "center",
  },
  timelineArea: {
    height: 24,
    position: "relative",
    justifyContent: "center",
  },
  collapsedTrack: {
    flex: 1,
    minWidth: 96,
    height: 24,
    position: "relative",
    justifyContent: "center",
  },
  axisTrack: {
    height: 1,
    width: "100%",
  },
  emptyText: {
    textAlign: "center",
  },
  reservationBlockHit: {
    position: "absolute",
    height: 10,
    justifyContent: "center",
  },
  reservationBlock: {
    height: 8,
    borderRadius: radii.xs,
  },
  nowMarker: {
    position: "absolute",
    top: 0,
    width: 2,
    height: 24,
    marginLeft: -1,
    alignItems: "center",
    justifyContent: "flex-start",
  },
  nowDot: {
    width: 8,
    height: 8,
    borderRadius: radii.full,
    marginTop: -3,
  },
  pacingStrip: {
    flexDirection: "row",
    height: 6,
    gap: 2,
    alignItems: "stretch",
  },
  pacingCell: {
    flex: 1,
    borderRadius: 2,
  },
  stats: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[5],
    paddingLeft: spacing[4],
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
  toggle: {
    width: touch.minimum,
    height: touch.minimum,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
