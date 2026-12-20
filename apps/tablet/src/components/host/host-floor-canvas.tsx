import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import {
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type {
  HostBoardFloor,
  HostBoardFloorObject,
  HostBoardSnapshot,
  HostBoardTable,
} from "../../features/host/types";
import { useI18n } from "../../providers/i18n-provider";
import { usePreferences } from "../../providers/preferences-provider";
import { radii, spacing, touch, typeStyle } from "../../theme/theme";
import { sectionColor } from "./primitives";
import { TableTile } from "./table-tile";

const DEFAULT_ROOM_NAME = "Salle";

export interface HostFloorCanvasProps {
  board: HostBoardSnapshot;
  selectedTableId: string | null;
  onSelectTable: (tableId: string) => void;
  onDeselect: () => void;
}

interface SectionBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

function computeSectionBounds(
  tables: HostBoardTable[],
  floor: HostBoardFloor,
): Record<string, SectionBounds> {
  const bounds: Record<string, SectionBounds> = {};
  for (const section of floor.sections) {
    const list = tables.filter((table) => table.sectionId === section.id);
    if (list.length === 0) {
      continue;
    }
    const minX = Math.min(...list.map((table) => table.x));
    const minY = Math.min(...list.map((table) => table.y));
    const maxX = Math.max(...list.map((table) => table.x + table.w));
    const maxY = Math.max(...list.map((table) => table.y + table.h));
    const pad = 14;
    const x = Math.max(0, minX - pad);
    const y = Math.max(0, minY - pad);
    bounds[section.id] = {
      x,
      y,
      w: Math.min(floor.width, maxX + pad) - x,
      h: Math.min(floor.height, maxY + pad) - y,
    };
  }
  return bounds;
}

function FloorObjectView({
  object,
  scale,
  offsetX,
  offsetY,
  colors,
}: {
  object: HostBoardFloorObject;
  scale: number;
  offsetX: number;
  offsetY: number;
  colors: ReturnType<typeof usePreferences>["colors"];
}) {
  if (object.kind === "section") {
    return null;
  }
  if (object.kind === "label") {
    if (!object.label) {
      return null;
    }
    return (
      <Text
        pointerEvents="none"
        style={[
          styles.objectLabel,
          {
            left: offsetX + object.x * scale,
            top: offsetY + object.y * scale,
            color: colors.ink2,
          },
        ]}
      >
        {object.label}
      </Text>
    );
  }
  return (
    <View
      pointerEvents="none"
      style={[
        styles.wallObject,
        {
          left: offsetX + object.x * scale,
          top: offsetY + object.y * scale,
          width: Math.max(2, object.w * scale),
          height: Math.max(2, object.h * scale),
          backgroundColor: colors.lineStrong,
          transform: object.rotation ? [{ rotate: `${object.rotation}deg` }] : undefined,
        },
      ]}
    />
  );
}

/**
 * Host board room canvas (DESIGN.md 7.15 / 9.2): floor tabs, section balance
 * chips with server initials, dashed section boundaries, drawable walls and
 * labels, and every published table positioned to fit the viewport without
 * scrolling. Tiles keep 13 px labels and 56 px touch height at the 1194x834
 * landscape target.
 */
export function HostFloorCanvas({
  board,
  selectedTableId,
  onSelectTable,
  onDeselect,
}: HostFloorCanvasProps) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const [selectedFloorName, setSelectedFloorName] = useState<string | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [stage, setStage] = useState({ width: 0, height: 0 });

  const roomNames = board.floors.map((floor) => floor.name);
  const activeRoomName =
    selectedFloorName && roomNames.includes(selectedFloorName)
      ? selectedFloorName
      : roomNames.includes(DEFAULT_ROOM_NAME)
        ? DEFAULT_ROOM_NAME
        : (roomNames[0] ?? null);
  const activeFloor = activeRoomName
    ? (board.floors.find((floor) => floor.name === activeRoomName) ?? null)
    : null;

  useEffect(() => {
    if (
      selectedSectionId &&
      activeFloor &&
      !activeFloor.sections.some((section) => section.id === selectedSectionId)
    ) {
      setSelectedSectionId(null);
    }
  }, [activeFloor, selectedSectionId]);

  const onStageLayout = (event: LayoutChangeEvent): void => {
    const { width, height } = event.nativeEvent.layout;
    setStage((current) =>
      Math.abs(current.width - width) < 1 && Math.abs(current.height - height) < 1
        ? current
        : { width, height },
    );
  };

  const sectionBounds = useMemo(
    () => (activeFloor ? computeSectionBounds(activeFloor.tables, activeFloor) : {}),
    [activeFloor],
  );

  if (!activeFloor) {
    return (
      <View
        style={[
          styles.panel,
          styles.emptyPanel,
          { backgroundColor: colors.surface, borderColor: colors.line },
        ]}
      >
        <View style={[styles.emptyIcon, { backgroundColor: colors.accentSoft }]}>
          <Ionicons name="map-outline" size={28} color={colors.accent} />
        </View>
        <Text
          accessibilityRole="header"
          style={[typeStyle("lg", { weight: "600" }), { color: colors.ink }]}
        >
          {t("host.noPublishedFloorTitle")}
        </Text>
        <Text style={[typeStyle("base"), styles.centerText, { color: colors.ink2 }]}>
          {t("host.noPublishedFloorBody")}
        </Text>
      </View>
    );
  }

  const pad = 12;
  const scale =
    stage.width > 0 && stage.height > 0
      ? Math.max(
          0.1,
          Math.min(
            (stage.width - pad * 2) / activeFloor.width,
            (stage.height - pad * 2) / activeFloor.height,
          ),
        )
      : 0.5;
  const offsetX = (stage.width - activeFloor.width * scale) / 2;
  const offsetY = (stage.height - activeFloor.height * scale) / 2;

  return (
    <View
      style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.line, flex: 1 }]}
    >
      <View
        style={[styles.header, { borderBottomColor: colors.line, backgroundColor: colors.surface }]}
      >
        <View
          accessibilityRole="tablist"
          accessibilityLabel={t("host.floorsLabel")}
          style={styles.floorTabs}
        >
          {board.floors.map((floor) => {
            const selected = floor.id === activeFloor.id;
            const openTables = floor.tables.filter((table) => table.session !== null).length;
            const label = t("host.floorTabAria", {
              name: floor.name,
              open: openTables,
              total: floor.tables.length,
            });
            return (
              <Pressable
                key={floor.id}
                accessibilityRole="tab"
                accessibilityLabel={label}
                accessibilityState={{ selected }}
                onPress={() => {
                  setSelectedFloorName(floor.name);
                  setSelectedSectionId(null);
                }}
                style={[
                  styles.floorTab,
                  {
                    backgroundColor: selected ? colors.accentSoft : colors.surface,
                    borderColor: selected ? colors.accent : colors.line,
                  },
                ]}
              >
                <Text
                  style={[
                    typeStyle("sm", { weight: "600" }),
                    { color: selected ? colors.ink : colors.ink2 },
                  ]}
                >
                  {floor.name}
                </Text>
                <Text
                  style={[
                    typeStyle("xs", { weight: "600", tabular: true }),
                    { color: colors.ink2 },
                  ]}
                >
                  {t("host.floorCount", { open: openTables, total: floor.tables.length })}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sectionRow}
          accessibilityLabel={t("host.sectionFilterLabel")}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("host.sectionAll")}
            accessibilityState={{ selected: selectedSectionId === null }}
            onPress={() => setSelectedSectionId(null)}
            style={[
              styles.sectionChip,
              {
                backgroundColor: selectedSectionId === null ? colors.accentSoft : colors.surface,
                borderColor: selectedSectionId === null ? colors.accent : colors.line,
              },
            ]}
          >
            <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink }]}>
              {t("host.sectionAll")}
            </Text>
          </Pressable>
          {activeFloor.sectionBalances.map((balance) => {
            const selected = selectedSectionId === balance.id;
            const serverInitials =
              balance.servers.length > 0
                ? balance.servers.map((server) => server.initials).join(", ")
                : t("host.noServer");
            const chipText = `${balance.code} \u00b7 ${serverInitials} \u00b7 ${balance.openCovers}/${balance.seats}`;
            return (
              <Pressable
                key={balance.id}
                accessibilityRole="button"
                accessibilityLabel={t("host.sectionChipAria", {
                  code: balance.code,
                  servers: serverInitials,
                  openCovers: balance.openCovers,
                  capacity: balance.seats,
                })}
                accessibilityState={{ selected }}
                onPress={() => setSelectedSectionId(selected ? null : balance.id)}
                style={[
                  styles.sectionChip,
                  {
                    backgroundColor: selected ? colors.accentSoft : colors.surface,
                    borderColor: selected ? colors.accent : colors.line,
                  },
                ]}
              >
                <View
                  style={[
                    styles.sectionDot,
                    { backgroundColor: sectionColor(balance.color, colors) },
                  ]}
                />
                <Text
                  style={[typeStyle("xs", { weight: "600", tabular: true }), { color: colors.ink }]}
                >
                  {chipText}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={[styles.stage, { backgroundColor: colors.canvasDeep }]} onLayout={onStageLayout}>
        <Pressable accessible={false} onPress={onDeselect} style={StyleSheet.absoluteFill} />
        {stage.width > 0 && stage.height > 0 ? (
          <>
            <View
              pointerEvents="none"
              style={[
                styles.floorBoundary,
                {
                  left: offsetX,
                  top: offsetY,
                  width: activeFloor.width * scale,
                  height: activeFloor.height * scale,
                  borderColor: colors.lineStrong,
                  backgroundColor: colors.surface,
                },
              ]}
            />
            {activeFloor.sectionBalances.map((balance) => {
              const bounds = sectionBounds[balance.id];
              if (!bounds) {
                return null;
              }
              const color = sectionColor(balance.color, colors);
              return (
                <View
                  key={balance.id}
                  pointerEvents="none"
                  style={[
                    styles.sectionBoundary,
                    {
                      left: offsetX + bounds.x * scale,
                      top: offsetY + bounds.y * scale,
                      width: bounds.w * scale,
                      height: bounds.h * scale,
                      borderColor: color,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.sectionLabel,
                      { backgroundColor: colors.surface, borderColor: color },
                    ]}
                  >
                    <Text style={[typeStyle("2xs", { weight: "600" }), { color: colors.ink2 }]}>
                      {balance.code}
                    </Text>
                  </View>
                </View>
              );
            })}
            {activeFloor.objects.map((object) => (
              <FloorObjectView
                key={object.id}
                object={object}
                scale={scale}
                offsetX={offsetX}
                offsetY={offsetY}
                colors={colors}
              />
            ))}
            {activeFloor.tables.map((table) => {
              const balance = activeFloor.sectionBalances.find(
                (candidate) => candidate.id === table.sectionId,
              );
              const suggestedServer = balance?.servers[0] ?? null;
              const left = offsetX + table.x * scale;
              const top = offsetY + table.y * scale;
              const width = Math.max(table.w * scale, 64);
              const height = Math.max(table.h * scale, touch.primary + spacing[4]);
              const dimmed = selectedSectionId !== null && table.sectionId !== selectedSectionId;
              return (
                <TableTile
                  key={table.id}
                  table={table}
                  suggestedServer={suggestedServer}
                  selected={selectedTableId === table.id}
                  dimmed={dimmed}
                  left={left}
                  top={top}
                  width={width}
                  height={height}
                  onPress={onSelectTable}
                />
              );
            })}
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderRadius: radii.lg,
    borderWidth: 1,
    overflow: "hidden",
  },
  emptyPanel: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[4],
    padding: spacing[8],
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
    maxWidth: 420,
  },
  header: {
    borderBottomWidth: 1,
    paddingTop: spacing[3],
    gap: spacing[2],
  },
  floorTabs: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[5],
    flexWrap: "wrap",
  },
  floorTab: {
    minHeight: touch.minimum,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[5],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[5],
    paddingBottom: spacing[4],
  },
  sectionChip: {
    minHeight: touch.minimum,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    paddingHorizontal: spacing[5],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  sectionDot: {
    width: 8,
    height: 8,
    borderRadius: radii.full,
  },
  stage: {
    flex: 1,
    position: "relative",
    overflow: "hidden",
  },
  floorBoundary: {
    position: "absolute",
    borderRadius: radii.md,
    borderWidth: 1,
  },
  sectionBoundary: {
    position: "absolute",
    borderWidth: 1,
    borderStyle: "dashed",
    borderRadius: radii.md,
  },
  sectionLabel: {
    position: "absolute",
    top: -1,
    left: 8,
    minWidth: 20,
    paddingHorizontal: spacing[2],
    borderRadius: radii.xs,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  wallObject: {
    position: "absolute",
    borderRadius: 2,
  },
  objectLabel: {
    position: "absolute",
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "600",
  },
});
