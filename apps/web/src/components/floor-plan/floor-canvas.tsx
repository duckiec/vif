"use client";

import { IconButton } from "@vif/ui";
import type Konva from "konva";
import { Maximize, Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ellipse, Group, Layer, Line, Path, Rect, Stage, Text, Transformer } from "react-konva";
import {
  clamp,
  computeSectionBounds,
  MIN_TABLE_SIZE,
  normalizeRotation,
  snapValue,
  tableBounds,
} from "@/features/floor-plan/model";
import type { FloorLayout, FloorSection, FloorTable } from "@/features/floor-plan/types";

type KonvaEvent = Konva.KonvaEventObject<MouseEvent | DragEvent | Event>;
type StageRef = Konva.Stage;
type GroupRef = Konva.Group;
type TransformerRef = Konva.Transformer;

interface CanvasColors {
  fontFamily: string;
  canvas: string;
  canvasDeep: string;
  surface: string;
  surfaceRaised: string;
  surfaceSunken: string;
  ink: string;
  ink2: string;
  ink3: string;
  line: string;
  lineStrong: string;
  accent: string;
  accentSoft: string;
  moss: string;
  amber: string;
  indigo: string;
  violet: string;
  red: string;
  stone: string;
}

const TOKEN_VARIABLES: Record<Exclude<keyof CanvasColors, "fontFamily">, string> = {
  canvas: "--canvas",
  canvasDeep: "--canvas-deep",
  surface: "--surface",
  surfaceRaised: "--surface-raised",
  surfaceSunken: "--surface-sunken",
  ink: "--ink",
  ink2: "--ink-2",
  ink3: "--ink-3",
  line: "--line",
  lineStrong: "--line-strong",
  accent: "--accent",
  accentSoft: "--accent-soft",
  moss: "--moss",
  amber: "--amber",
  indigo: "--indigo",
  violet: "--violet",
  red: "--red",
  stone: "--stone",
};

function readCanvasColors(): CanvasColors | null {
  if (typeof document === "undefined") {
    return null;
  }
  const styles = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string): string => {
    const value = styles.getPropertyValue(name).trim();
    return value || fallback;
  };
  const bodyFont = getComputedStyle(document.body).fontFamily;
  const fontFamily = read("--vif-font-sans", "") || bodyFont || "sans-serif";
  return {
    fontFamily,
    canvas: read(TOKEN_VARIABLES.canvas, "#f4f1ea"),
    canvasDeep: read(TOKEN_VARIABLES.canvasDeep, "#ebe6db"),
    surface: read(TOKEN_VARIABLES.surface, "#fcfaf5"),
    surfaceRaised: read(TOKEN_VARIABLES.surfaceRaised, "#ffffff"),
    surfaceSunken: read(TOKEN_VARIABLES.surfaceSunken, "#ede8de"),
    ink: read(TOKEN_VARIABLES.ink, "#191711"),
    ink2: read(TOKEN_VARIABLES.ink2, "#4f4a3f"),
    ink3: read(TOKEN_VARIABLES.ink3, "#8f8778"),
    line: read(TOKEN_VARIABLES.line, "#ded8cb"),
    lineStrong: read(TOKEN_VARIABLES.lineStrong, "#c9c1b1"),
    accent: read(TOKEN_VARIABLES.accent, "#c9431b"),
    accentSoft: read(TOKEN_VARIABLES.accentSoft, "#f6ddd3"),
    moss: read(TOKEN_VARIABLES.moss, "#3f6b4f"),
    amber: read(TOKEN_VARIABLES.amber, "#a8681a"),
    indigo: read(TOKEN_VARIABLES.indigo, "#3c5a8a"),
    violet: read(TOKEN_VARIABLES.violet, "#6a4c8f"),
    red: read(TOKEN_VARIABLES.red, "#b33a2b"),
    stone: read(TOKEN_VARIABLES.stone, "#6f6a5f"),
  };
}

function withAlpha(color: string, alpha: number): string {
  const trimmed = color.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
    const r = Number.parseInt(trimmed.slice(1, 3), 16);
    const g = Number.parseInt(trimmed.slice(3, 5), 16);
    const b = Number.parseInt(trimmed.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const r = Number.parseInt(`${trimmed[1]}${trimmed[1]}`, 16);
    const g = Number.parseInt(`${trimmed[2]}${trimmed[2]}`, 16);
    const b = Number.parseInt(`${trimmed[3]}${trimmed[3]}`, 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return trimmed;
}

function sectionColorName(color: string, colors: CanvasColors): string {
  switch (color) {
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

function useCanvasColors(): CanvasColors | null {
  const [colors, setColors] = useState<CanvasColors | null>(null);
  useEffect(() => {
    const update = (): void => {
      const next = readCanvasColors();
      if (next) {
        setColors(next);
      }
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "class", "style"],
    });
    return () => observer.disconnect();
  }, []);
  return colors;
}

const LINK_PATH =
  "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71 M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71";

export interface TableTransform {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
}

export interface FloorCanvasProps {
  layout: FloorLayout;
  variant?: "editor" | "preview";
  selectedTableIds?: ReadonlyArray<string>;
  selectedObjectId?: string | null;
  joinFirstTableId?: string | null;
  tool?: "select" | "pan" | "join";
  readOnly?: boolean;
  onTableClick?: (tableId: string, additive: boolean) => void;
  onObjectClick?: (objectId: string) => void;
  onTableDragStart?: (tableId: string) => void;
  onTableDragMove?: (tableId: string, snappedX: number, snappedY: number) => void;
  onTableDragEnd?: (tableId: string) => void;
  onTableTransform?: (tableId: string, changes: TableTransform) => void;
  onObjectDragStart?: (objectId: string) => void;
  onObjectDragMove?: (objectId: string, snappedX: number, snappedY: number) => void;
  onObjectDragEnd?: (objectId: string) => void;
  onObjectTransform?: (objectId: string, changes: TableTransform) => void;
  onMarqueeSelect?: (tableIds: string[], additive: boolean) => void;
  onStageClick?: () => void;
  onFit?: () => void;
}

interface MarqueeState {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

function TableChairs({ table, fill }: { table: FloorTable; fill: string }) {
  const count = Math.min(Math.max(table.seats, 0), 12);
  const overflow = table.seats > 12 ? table.seats - 12 : 0;
  const chairs: Array<{ key: string; x: number; y: number; rotation: number }> = [];
  const halfW = table.w / 2;
  const halfH = table.h / 2;
  if (table.shape === "round" || table.shape === "square") {
    if (table.shape === "round") {
      for (let index = 0; index < count; index += 1) {
        const angle = -Math.PI / 2 + (index * Math.PI * 2) / Math.max(count, 1);
        chairs.push({
          key: `c${index}`,
          x: Math.cos(angle) * (halfW + 10),
          y: Math.sin(angle) * (halfH + 10),
          rotation: (angle * 180) / Math.PI + 90,
        });
      }
    } else {
      const perSide = Math.ceil(count / 2);
      for (let index = 0; index < perSide; index += 1) {
        const x = -halfW + ((index + 1) * table.w) / (perSide + 1);
        chairs.push({ key: `t${index}`, x, y: -halfH - 6, rotation: 0 });
        if (index + perSide < count) {
          chairs.push({ key: `b${index}`, x, y: halfH + 6, rotation: 0 });
        }
      }
    }
  } else if (table.shape === "bar") {
    const positions = Math.min(count, 4);
    for (let index = 0; index < positions; index += 1) {
      const x = -halfW + ((index + 1) * table.w) / (positions + 1);
      chairs.push({ key: `bar${index}`, x, y: halfH + 7, rotation: 90 });
    }
  } else {
    const perSide = Math.ceil(count / 2);
    for (let index = 0; index < perSide; index += 1) {
      const x = -halfW + ((index + 1) * table.w) / (perSide + 1);
      chairs.push({ key: `t${index}`, x, y: -halfH - 6, rotation: 0 });
      if (index + perSide < count) {
        chairs.push({ key: `b${index}`, x, y: halfH + 6, rotation: 0 });
      }
    }
  }
  return (
    <>
      {chairs.map((chair) => (
        <Rect
          key={chair.key}
          x={chair.x}
          y={chair.y}
          width={8}
          height={3}
          cornerRadius={1.5}
          offsetX={4}
          offsetY={1.5}
          rotation={chair.rotation}
          fill={fill}
          listening={false}
        />
      ))}
      {overflow > 0 ? (
        <Text
          text={`+${overflow}`}
          x={halfW - 4}
          y={halfH + 8}
          fontSize={10}
          fontStyle="600"
          fill={fill}
          listening={false}
        />
      ) : null}
    </>
  );
}

export default function FloorCanvas({
  layout,
  variant = "editor",
  selectedTableIds = [],
  selectedObjectId = null,
  joinFirstTableId = null,
  tool = "select",
  readOnly = false,
  onTableClick,
  onObjectClick,
  onTableDragStart,
  onTableDragMove,
  onTableDragEnd,
  onTableTransform,
  onObjectDragStart,
  onObjectDragMove,
  onObjectDragEnd,
  onObjectTransform,
  onMarqueeSelect,
  onStageClick,
}: FloorCanvasProps) {
  const t = useTranslations("floor");
  const colors = useCanvasColors();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<StageRef | null>(null);
  const trRef = useRef<TransformerRef | null>(null);
  const nodeRefs = useRef(new Map<string, GroupRef>());
  const sizeRef = useRef({ width: 0, height: 0 });
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [marquee, setMarquee] = useState<MarqueeState | null>(null);
  const suppressedClickTableRef = useRef<string | null>(null);
  const floorSizeRef = useRef({ width: layout.width, height: layout.height });
  floorSizeRef.current = { width: layout.width, height: layout.height };

  const fitFloor = useCallback(
    (width: number, height: number, floorOverride?: { width: number; height: number }): void => {
      const floor = floorOverride ?? floorSizeRef.current;
      if (width <= 0 || height <= 0) {
        return;
      }
      const padding = 48;
      const nextZoom = clamp(
        Math.min((width - padding * 2) / floor.width, (height - padding * 2) / floor.height),
        0.5,
        2,
      );
      setZoom(nextZoom);
      setPan({
        x: (width - floor.width * nextZoom) / 2,
        y: (height - floor.height * nextZoom) / 2,
      });
    },
    [],
  );

  useEffect(() => {
    const node = containerRef.current;
    if (!node) {
      return;
    }
    const update = (): void => {
      const rect = node.getBoundingClientRect();
      const next = {
        width: Math.max(1, Math.round(rect.width)),
        height: Math.max(1, Math.round(rect.height)),
      };
      sizeRef.current = next;
      setSize(next);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Fit the floor when its id or dimensions change and the container has a size.
  useEffect(() => {
    const currentSize = sizeRef.current;
    const floorId = layout.id;
    if (!floorId || currentSize.width <= 0 || currentSize.height <= 0) {
      return;
    }
    fitFloor(currentSize.width, currentSize.height, {
      width: layout.width,
      height: layout.height,
    });
  }, [fitFloor, layout.height, layout.id, layout.width]);

  const zoomBy = useCallback(
    (factor: number): void => {
      const width = sizeRef.current.width;
      const height = sizeRef.current.height;
      if (width <= 0 || height <= 0) {
        return;
      }
      const nextZoom = clamp(zoom * factor, 0.5, 2);
      const worldX = (width / 2 - pan.x) / zoom;
      const worldY = (height / 2 - pan.y) / zoom;
      setZoom(nextZoom);
      setPan({
        x: width / 2 - worldX * nextZoom,
        y: height / 2 - worldY * nextZoom,
      });
    },
    [pan.x, pan.y, zoom],
  );

  const pattern = useMemo(() => {
    if (!colors || typeof document === "undefined") {
      return undefined;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 8;
    canvas.height = 8;
    const context = canvas.getContext("2d");
    if (!context) {
      return undefined;
    }
    context.fillStyle = withAlpha(colors.ink, 0.04);
    context.beginPath();
    context.arc(4, 4, 0.9, 0, Math.PI * 2);
    context.fill();
    return canvas;
  }, [colors]);

  const pointerWorld = useCallback((): { x: number; y: number } | null => {
    const stage = stageRef.current;
    if (!stage) {
      return null;
    }
    const pointer = stage.getPointerPosition();
    if (!pointer) {
      return null;
    }
    return {
      x: (pointer.x - pan.x) / zoom,
      y: (pointer.y - pan.y) / zoom,
    };
  }, [pan.x, pan.y, zoom]);

  const handleBackgroundDown = useCallback(
    (event: KonvaEvent): void => {
      if (readOnly || tool === "pan") {
        return;
      }
      const mouseEvent = event.evt as MouseEvent;
      if ("button" in mouseEvent && mouseEvent.button !== 0) {
        return;
      }
      const point = pointerWorld();
      if (!point) {
        return;
      }
      event.cancelBubble = true;
      if (tool === "join") {
        onStageClick?.();
        return;
      }
      setMarquee({
        startX: point.x,
        startY: point.y,
        currentX: point.x,
        currentY: point.y,
      });
    },
    [onStageClick, pointerWorld, readOnly, tool],
  );

  // Stage-level move/up handles marquee selection even when the pointer leaves
  // the floor rectangle.
  useEffect(() => {
    if (!marquee) {
      return;
    }
    const handleWindowMouseUp = (): void => {
      const active = marquee;
      setMarquee(null);
      const width = Math.abs(active.currentX - active.startX);
      const height = Math.abs(active.currentY - active.startY);
      if (width < 4 || height < 4) {
        onStageClick?.();
        return;
      }
      const rect = {
        x: Math.min(active.startX, active.currentX),
        y: Math.min(active.startY, active.currentY),
        w: width,
        h: height,
      };
      const ids = layout.tables
        .filter((table) => {
          const bounds = tableBounds(table);
          const overlapX =
            Math.min(bounds.x + bounds.w, rect.x + rect.w) - Math.max(bounds.x, rect.x);
          const overlapY =
            Math.min(bounds.y + bounds.h, rect.y + rect.h) - Math.max(bounds.y, rect.y);
          return overlapX > 0 && overlapY > 0;
        })
        .map((table) => table.id);
      onMarqueeSelect?.(ids, false);
    };
    window.addEventListener("mouseup", handleWindowMouseUp);
    return () => window.removeEventListener("mouseup", handleWindowMouseUp);
  }, [layout.tables, marquee, onMarqueeSelect, onStageClick]);

  const updateMarquee = useCallback(
    (event: KonvaEvent): void => {
      if (!marquee) {
        return;
      }
      void event;
      const point = pointerWorld();
      if (!point) {
        return;
      }
      setMarquee((current) =>
        current ? { ...current, currentX: point.x, currentY: point.y } : current,
      );
    },
    [marquee, pointerWorld],
  );

  // Attach the Transformer to a single selected table or object.
  useEffect(() => {
    const transformer = trRef.current;
    if (!transformer) {
      return;
    }
    if (readOnly || tool !== "select") {
      transformer.nodes([]);
      transformer.getLayer()?.batchDraw();
      return;
    }
    const singleTableId = selectedTableIds.length === 1 ? selectedTableIds[0] : undefined;
    if (singleTableId && !selectedObjectId) {
      const node = nodeRefs.current.get(`table:${singleTableId}`);
      transformer.nodes(node ? [node] : []);
    } else if (!singleTableId && selectedObjectId) {
      const object = layout.objects.find((item) => item.id === selectedObjectId);
      const node =
        object && object.kind !== "section"
          ? nodeRefs.current.get(`object:${selectedObjectId}`)
          : undefined;
      transformer.nodes(node ? [node] : []);
    } else {
      transformer.nodes([]);
    }
    transformer.getLayer()?.batchDraw();
  }, [layout.objects, readOnly, selectedObjectId, selectedTableIds, tool]);

  if (!colors) {
    return (
      <div
        ref={containerRef}
        className="relative h-full min-h-0 w-full overflow-hidden"
        aria-busy="true"
      />
    );
  }

  const worldRect = marquee
    ? {
        x: Math.min(marquee.startX, marquee.currentX),
        y: Math.min(marquee.startY, marquee.currentY),
        w: Math.abs(marquee.currentX - marquee.startX),
        h: Math.abs(marquee.currentY - marquee.startY),
      }
    : null;

  const selectedSet = new Set(selectedTableIds);
  const multiSelectedBounds =
    selectedTableIds.length > 1
      ? selectedTableIds
          .map((id) => layout.tables.find((table) => table.id === id))
          .filter((table): table is FloorTable => Boolean(table))
          .map((table) => tableBounds(table))
      : [];
  const multiBounds =
    multiSelectedBounds.length > 0
      ? {
          x: Math.min(...multiSelectedBounds.map((item) => item.x)),
          y: Math.min(...multiSelectedBounds.map((item) => item.y)),
          x2: Math.max(...multiSelectedBounds.map((item) => item.x + item.w)),
          y2: Math.max(...multiSelectedBounds.map((item) => item.y + item.h)),
        }
      : null;

  const visibleObjects = layout.objects.filter((object) => object.kind !== "section");

  const renderSection = (section: FloorSection): React.ReactNode => {
    const bounds = computeSectionBounds(section.id, layout.tables, layout.objects);
    if (!bounds) {
      return null;
    }
    const stroke = sectionColorName(section.color, colors);
    return (
      <Group key={`section:${section.id}`} listening={false}>
        <Rect
          x={bounds.x}
          y={bounds.y}
          width={bounds.w}
          height={bounds.h}
          fill={withAlpha(stroke, 0.08)}
          stroke={stroke}
          strokeWidth={1 / zoom}
          dash={[6 / zoom, 4 / zoom]}
          cornerRadius={8}
        />
        <Text
          text={`${section.code} — ${section.name}`.toUpperCase()}
          x={bounds.x + 8}
          y={bounds.y + 6}
          fontSize={11}
          fontStyle="600"
          letterSpacing={0.5}
          fill={colors.ink2}
          fontFamily={colors.fontFamily}
        />
      </Group>
    );
  };

  return (
    <div
      ref={containerRef}
      className={[
        "relative h-full min-h-0 w-full overflow-hidden",
        tool === "pan" ? "cursor-grab active:cursor-grabbing" : "",
      ].join(" ")}
      style={{ backgroundColor: colors.canvasDeep }}
      role="application"
      aria-label={t("canvasLabel")}
      data-variant={variant}
    >
      {size.width > 0 && size.height > 0 ? (
        <Stage
          ref={stageRef}
          width={size.width}
          height={size.height}
          scaleX={zoom}
          scaleY={zoom}
          x={pan.x}
          y={pan.y}
          draggable={!readOnly && tool === "pan"}
          onDragMove={(event) => {
            const stage = event.target.getStage();
            if (stage) {
              setPan({ x: stage.x(), y: stage.y() });
            }
          }}
          onDragEnd={(event) => {
            const stage = event.target.getStage();
            if (stage) {
              setPan({ x: stage.x(), y: stage.y() });
            }
          }}
          onMouseMove={updateMarquee}
          onMouseDown={(event) => {
            const target = event.target;
            const isStage = target === target.getStage();
            const isBackground = target.name() === "floor-background";
            if (isStage || isBackground) {
              handleBackgroundDown(event);
            } else if (tool === "pan") {
              return;
            }
          }}
        >
          <Layer>
            <Rect
              x={0}
              y={0}
              width={layout.width}
              height={layout.height}
              fill={colors.surface}
              stroke={colors.lineStrong}
              strokeWidth={1 / zoom}
              name="floor-background"
              listening={!readOnly}
            />
            {pattern ? (
              <Rect
                x={0}
                y={0}
                width={layout.width}
                height={layout.height}
                fillPatternImage={pattern as unknown as HTMLImageElement}
                fillPatternRepeat="repeat"
                listening={false}
              />
            ) : null}

            {layout.sections.map(renderSection)}

            {layout.joins.map((join) => {
              const first = layout.tables.find((table) => table.id === join.tableAId);
              const second = layout.tables.find((table) => table.id === join.tableBId);
              if (!first || !second) {
                return null;
              }
              const x1 = first.x + first.w / 2;
              const y1 = first.y + first.h / 2;
              const x2 = second.x + second.w / 2;
              const y2 = second.y + second.h / 2;
              const midX = (x1 + x2) / 2;
              const midY = (y1 + y2) / 2;
              return (
                <Group key={`join:${join.id}`} listening={false}>
                  <Line
                    points={[x1, y1, x2, y2]}
                    stroke={colors.ink3}
                    strokeWidth={2 / zoom}
                    dash={[6 / zoom, 4 / zoom]}
                  />
                  <Group x={midX - 9} y={midY - 9} scaleX={0.75} scaleY={0.75}>
                    <Rect
                      x={0}
                      y={0}
                      width={24}
                      height={24}
                      cornerRadius={4}
                      fill={colors.surface}
                      opacity={0.92}
                    />
                    <Path data={LINK_PATH} stroke={colors.ink2} strokeWidth={2} x={2} y={2} />
                  </Group>
                </Group>
              );
            })}

            {visibleObjects.map((object) => {
              const selected = selectedObjectId === object.id;
              const centerX = object.x + object.w / 2;
              const centerY = object.y + object.h / 2;
              const nodeKey = `object:${object.id}`;
              const isWall = object.kind === "wall";
              return (
                <Group
                  key={`object:${object.id}`}
                  ref={(node) => {
                    if (node) {
                      nodeRefs.current.set(nodeKey, node);
                    } else {
                      nodeRefs.current.delete(nodeKey);
                    }
                  }}
                  x={centerX}
                  y={centerY}
                  rotation={object.rotation}
                  draggable={!readOnly && tool === "select"}
                  onMouseDown={(event) => {
                    if (tool === "join") {
                      return;
                    }
                    event.cancelBubble = true;
                    onObjectClick?.(object.id);
                  }}
                  onDragStart={(event) => {
                    event.cancelBubble = true;
                    onObjectDragStart?.(object.id);
                  }}
                  onDragMove={(event) => {
                    const node = event.target;
                    const x = snapValue(node.x() - object.w / 2);
                    const y = snapValue(node.y() - object.h / 2);
                    node.position({ x: x + object.w / 2, y: y + object.h / 2 });
                    onObjectDragMove?.(object.id, x, y);
                  }}
                  onDragEnd={() => onObjectDragEnd?.(object.id)}
                  onTransformEnd={(event) => {
                    const node = event.target as unknown as GroupRef;
                    const scaleX = node.scaleX();
                    const scaleY = node.scaleY();
                    const w = Math.max(32, snapValue(object.w * scaleX));
                    const h = Math.max(32, snapValue(object.h * scaleY));
                    const rotation = normalizeRotation(node.rotation());
                    const x = snapValue(node.x() - w / 2);
                    const y = snapValue(node.y() - h / 2);
                    node.scaleX(1);
                    node.scaleY(1);
                    onObjectTransform?.(object.id, { x, y, w, h, rotation });
                  }}
                >
                  {isWall ? (
                    <Rect
                      x={-object.w / 2}
                      y={-object.h / 2}
                      width={object.w}
                      height={Math.max(6, object.h)}
                      cornerRadius={Math.min(4, Math.max(3, object.h / 2))}
                      fill={selected ? colors.accent : colors.ink}
                    />
                  ) : (
                    <>
                      <Rect
                        x={-object.w / 2}
                        y={-object.h / 2}
                        width={object.w}
                        height={object.h}
                        fill={withAlpha(colors.ink, 0.001)}
                      />
                      <Text
                        text={object.label ?? ""}
                        x={-object.w / 2}
                        y={-object.h / 2}
                        width={object.w}
                        height={object.h}
                        align="left"
                        verticalAlign="middle"
                        fontSize={15}
                        fontStyle="500"
                        fill={selected ? colors.accent : colors.ink}
                        fontFamily={colors.fontFamily}
                        listening={false}
                      />
                    </>
                  )}
                </Group>
              );
            })}

            {layout.tables.map((table) => {
              const selected = selectedSet.has(table.id);
              const isJoinFirst = joinFirstTableId === table.id;
              const centerX = table.x + table.w / 2;
              const centerY = table.y + table.h / 2;
              const nodeKey = `table:${table.id}`;
              const isRound = table.shape === "round";
              const fill = colors.surfaceRaised;
              const stroke = selected
                ? colors.accent
                : isJoinFirst
                  ? colors.accent
                  : colors.lineStrong;
              return (
                <Group
                  key={`table:${table.id}`}
                  ref={(node) => {
                    if (node) {
                      nodeRefs.current.set(nodeKey, node);
                    } else {
                      nodeRefs.current.delete(nodeKey);
                    }
                  }}
                  x={centerX}
                  y={centerY}
                  rotation={table.rotation}
                  draggable={!readOnly && tool === "select"}
                  onMouseDown={(event) => {
                    event.cancelBubble = true;
                  }}
                  onClick={(event) => {
                    const mouse = event.evt as MouseEvent;
                    if (suppressedClickTableRef.current === table.id) {
                      suppressedClickTableRef.current = null;
                      return;
                    }
                    const additive = Boolean(mouse.shiftKey || mouse.metaKey || mouse.ctrlKey);
                    onTableClick?.(table.id, additive);
                  }}
                  onDragStart={(event) => {
                    event.cancelBubble = true;
                    suppressedClickTableRef.current = table.id;
                    onTableDragStart?.(table.id);
                  }}
                  onDragMove={(event) => {
                    const node = event.target;
                    const x = snapValue(node.x() - table.w / 2);
                    const y = snapValue(node.y() - table.h / 2);
                    node.position({ x: x + table.w / 2, y: y + table.h / 2 });
                    onTableDragMove?.(table.id, x, y);
                  }}
                  onDragEnd={() => {
                    onTableDragEnd?.(table.id);
                    window.setTimeout(() => {
                      if (suppressedClickTableRef.current === table.id) {
                        suppressedClickTableRef.current = null;
                      }
                    }, 0);
                  }}
                  onTransformEnd={(event) => {
                    const node = event.target as unknown as GroupRef;
                    const scaleX = node.scaleX();
                    const scaleY = node.scaleY();
                    const w = Math.max(MIN_TABLE_SIZE, snapValue(table.w * scaleX));
                    const h = Math.max(MIN_TABLE_SIZE, snapValue(table.h * scaleY));
                    const rotation = normalizeRotation(node.rotation());
                    const x = snapValue(node.x() - w / 2);
                    const y = snapValue(node.y() - h / 2);
                    node.scaleX(1);
                    node.scaleY(1);
                    onTableTransform?.(table.id, { x, y, w, h, rotation });
                  }}
                >
                  {isRound ? (
                    <Ellipse
                      x={0}
                      y={0}
                      radiusX={table.w / 2}
                      radiusY={table.h / 2}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={selected ? 2 : 1}
                    />
                  ) : (
                    <Rect
                      x={-table.w / 2}
                      y={-table.h / 2}
                      width={table.w}
                      height={table.h}
                      cornerRadius={table.shape === "booth" ? 14 : table.shape === "bar" ? 6 : 8}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={selected ? 2 : 1}
                    />
                  )}
                  <TableChairs table={table} fill={colors.lineStrong} />
                  <Text
                    text={table.label}
                    x={-table.w / 2}
                    y={-table.h / 2}
                    width={table.w}
                    height={table.h}
                    align="center"
                    verticalAlign="middle"
                    fontSize={13}
                    fontStyle="600"
                    fill={colors.ink}
                    fontFamily={colors.fontFamily}
                    listening={false}
                  />
                </Group>
              );
            })}

            {selectedTableIds.length === 1 && tool !== "select"
              ? (() => {
                  const table = layout.tables.find((item) => item.id === selectedTableIds[0]);
                  if (!table) {
                    return null;
                  }
                  const bounds = tableBounds(table);
                  return (
                    <Rect
                      x={bounds.x - 4}
                      y={bounds.y - 4}
                      width={bounds.w + 8}
                      height={bounds.h + 8}
                      stroke={colors.accent}
                      strokeWidth={2 / zoom}
                      dash={[6 / zoom, 4 / zoom]}
                      listening={false}
                    />
                  );
                })()
              : null}

            {multiBounds ? (
              <Rect
                x={multiBounds.x - 6}
                y={multiBounds.y - 6}
                width={multiBounds.x2 - multiBounds.x + 12}
                height={multiBounds.y2 - multiBounds.y + 12}
                stroke={colors.accent}
                strokeWidth={2 / zoom}
                dash={[6 / zoom, 4 / zoom]}
                listening={false}
              />
            ) : null}

            {worldRect ? (
              <Rect
                x={worldRect.x}
                y={worldRect.y}
                width={worldRect.w}
                height={worldRect.h}
                fill={withAlpha(colors.accent, 0.08)}
                stroke={colors.accent}
                strokeWidth={1 / zoom}
                dash={[6 / zoom, 4 / zoom]}
                listening={false}
              />
            ) : null}

            <Transformer
              ref={trRef}
              rotateEnabled={!readOnly && tool === "select"}
              resizeEnabled={!readOnly && tool === "select"}
              keepRatio={false}
              rotationSnaps={[0, 15, 30, 45, 60, 75, 90, 135, 180, 225, 270, 315]}
              rotationSnapTolerance={5}
              rotationAnchorOffset={24}
              anchorSize={8}
              anchorCornerRadius={2}
              anchorStroke={colors.accent}
              anchorFill={colors.surfaceRaised}
              borderStroke={colors.accent}
              borderStrokeWidth={2 / zoom}
              boundBoxFunc={(oldBox, newBox) => {
                if (
                  Math.abs(newBox.width) < MIN_TABLE_SIZE ||
                  Math.abs(newBox.height) < MIN_TABLE_SIZE
                ) {
                  return oldBox;
                }
                return newBox;
              }}
            />
          </Layer>
        </Stage>
      ) : null}

      <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-end px-3">
        <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-line bg-surface-raised p-1 shadow-2">
          <IconButton
            icon={Minus}
            label={t("zoomOut")}
            variant="ghost"
            size="md"
            onClick={() => zoomBy(0.85)}
          />
          <span className="min-w-12 text-center font-mono text-xs tabular-nums text-ink-2">
            {Math.round(zoom * 100)} %
          </span>
          <IconButton
            icon={Plus}
            label={t("zoomIn")}
            variant="ghost"
            size="md"
            onClick={() => zoomBy(1.15)}
          />
          <IconButton
            icon={Maximize}
            label={t("zoomFit")}
            variant="ghost"
            size="md"
            onClick={() => fitFloor(sizeRef.current.width, sizeRef.current.height)}
          />
        </div>
      </div>
    </div>
  );
}
