import type {
  FloorAlignMode,
  FloorDistributeAxis,
  FloorJoin,
  FloorLayout,
  FloorObject,
  FloorObjectKind,
  FloorSavePayload,
  FloorSection,
  FloorSummary,
  FloorTable,
  FloorTableShape,
  FloorValidationIssue,
  FloorValidationResult,
  HistoryState,
  TableBounds,
} from "./types";

/**
 * Pure client model for the floor plan editor (STEP-008): grid/snap geometry,
 * validation mirroring the API publish rules, history, multi-select
 * align/distribute, and immutable version helpers. Keeping this module free of
 * React/Konva lets `pnpm --filter web test -- floor-plan` run in Node.
 */

export const GRID_SIZE = 8;
export const SNAP_SIZE = 8;
export const UNDO_LIMIT = 50;
export const JOIN_ADJACENCY_THRESHOLD_PX = 64;
export const MIN_TABLE_SIZE = 32;

export const SECTION_COLOR_NAMES = ["amber", "indigo", "violet", "moss", "stone"] as const;
export type SectionColorName = (typeof SECTION_COLOR_NAMES)[number];

export const TABLE_SHAPE_OPTIONS: ReadonlyArray<{ value: FloorTableShape; key: string }> = [
  { value: "rect", key: "shapeRect" },
  { value: "round", key: "shapeRound" },
  { value: "square", key: "shapeSquare" },
  { value: "booth", key: "shapeBooth" },
  { value: "high-top", key: "shapeHighTop" },
  { value: "bar", key: "shapeBar" },
];

export interface ShapeDefaults {
  shape: FloorTableShape;
  w: number;
  h: number;
  seats: number;
}

export const PALETTE_TABLE_DEFAULTS: Record<
  "rectangle" | "round" | "booth" | "barSeat",
  ShapeDefaults
> = {
  rectangle: { shape: "rect", w: 128, h: 96, seats: 4 },
  round: { shape: "round", w: 96, h: 72, seats: 2 },
  booth: { shape: "booth", w: 160, h: 96, seats: 6 },
  barSeat: { shape: "bar", w: 72, h: 72, seats: 1 },
};

let clientIdCounter = 0;

export function createClientId(prefix: string): string {
  clientIdCounter += 1;
  const random =
    typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.randomUUID === "function"
      ? globalThis.crypto.randomUUID().replaceAll("-", "").slice(0, 16)
      : `${Date.now().toString(36)}${clientIdCounter.toString(36)}`;
  return `${prefix}_${random}`;
}

export function cloneLayout(layout: FloorLayout): FloorLayout {
  return {
    ...layout,
    sections: layout.sections.map((section) => ({ ...section })),
    tables: layout.tables.map((table) => ({ ...table })),
    joins: layout.joins.map((join) => ({ ...join })),
    objects: layout.objects.map((object) => ({ ...object })),
  };
}

export function snapValue(value: number, step = SNAP_SIZE): number {
  const snapped = Math.round(value / step) * step;
  return snapped === 0 ? 0 : snapped;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function normalizeRotation(rotation: number): number {
  const rounded = Math.round(Number.isFinite(rotation) ? rotation : 0);
  return ((rounded % 360) + 360) % 360;
}

/** Axis-aligned bounding box of a rotated table; mirrors the API validation. */
export function tableBounds(table: {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: number;
}): TableBounds {
  const rotation = table.rotation ?? 0;
  if (rotation === 0) {
    return { x: table.x, y: table.y, w: table.w, h: table.h };
  }
  const radians = (rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  const halfW = (table.w * cos + table.h * sin) / 2;
  const halfH = (table.w * sin + table.h * cos) / 2;
  return {
    x: table.x + table.w / 2 - halfW,
    y: table.y + table.h / 2 - halfH,
    w: halfW * 2,
    h: halfH * 2,
  };
}

export function rectsOverlap(a: TableBounds, b: TableBounds): boolean {
  const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return overlapX > 0.5 && overlapY > 0.5;
}

export function areTablesAdjacent(
  first: { x: number; y: number; w: number; h: number; rotation?: number },
  second: { x: number; y: number; w: number; h: number; rotation?: number },
  threshold = JOIN_ADJACENCY_THRESHOLD_PX,
): boolean {
  const a = tableBounds(first);
  const b = tableBounds(second);
  const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), 0);
  const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h), 0);
  return (overlapY >= 0 && gapX <= threshold) || (overlapX >= 0 && gapY <= threshold);
}

function issue(
  code: string,
  field: string,
  message: string,
  params: Record<string, string>,
  extra: { tableIds?: string[]; labels?: string[] } = {},
): FloorValidationIssue {
  return {
    code,
    field,
    message,
    params,
    ...(extra.tableIds ? { tableIds: extra.tableIds } : {}),
    ...(extra.labels ? { labels: extra.labels } : {}),
  };
}

/** Mirrors `apps/api/src/floors/floor-plan.ts` publish validation. */
export function validateFloorLayout(layout: FloorLayout): FloorValidationResult {
  const errors: FloorValidationIssue[] = [];
  const warnings: FloorValidationIssue[] = [];
  const tablesById = new Map(layout.tables.map((table) => [table.id, table]));
  const boundsById = new Map<string, TableBounds>();

  for (const table of layout.tables) {
    const bounds = tableBounds(table);
    boundsById.set(table.id, bounds);
    if (table.seats < 1) {
      errors.push(
        issue(
          "zero_seats",
          `tables.${table.id}.seats`,
          `Table "${table.label}" must seat at least one guest.`,
          { label: table.label },
          { tableIds: [table.id], labels: [table.label] },
        ),
      );
    }
    const outside =
      bounds.x < -0.5 ||
      bounds.y < -0.5 ||
      bounds.x + bounds.w > layout.width + 0.5 ||
      bounds.y + bounds.h > layout.height + 0.5;
    if (outside) {
      errors.push(
        issue(
          "outside_floor_bounds",
          `tables.${table.id}`,
          `Table "${table.label}" is outside the floor bounds.`,
          { label: table.label },
          { tableIds: [table.id], labels: [table.label] },
        ),
      );
    }
  }

  for (let firstIndex = 0; firstIndex < layout.sections.length; firstIndex += 1) {
    const first = layout.sections[firstIndex];
    if (!first) {
      continue;
    }
    for (let secondIndex = firstIndex + 1; secondIndex < layout.sections.length; secondIndex += 1) {
      const second = layout.sections[secondIndex];
      if (!second) {
        continue;
      }
      if (first.code.trim().toUpperCase() === second.code.trim().toUpperCase()) {
        errors.push(
          issue(
            "duplicate_section_code",
            `sections.${second.id}.code`,
            `Section code "${second.code}" is used more than once on this floor.`,
            { code: second.code },
          ),
        );
      }
    }
  }

  for (const table of layout.tables) {
    if (!layout.sections.some((section) => section.id === table.sectionId)) {
      errors.push(
        issue(
          "section_not_found",
          `tables.${table.id}.sectionId`,
          `Table "${table.label}" references an unknown section.`,
          { label: table.label },
          { tableIds: [table.id], labels: [table.label] },
        ),
      );
    }
  }

  for (let firstIndex = 0; firstIndex < layout.tables.length; firstIndex += 1) {
    const first = layout.tables[firstIndex];
    if (!first) {
      continue;
    }
    const firstBounds = boundsById.get(first.id);
    if (!firstBounds) {
      continue;
    }
    for (let secondIndex = firstIndex + 1; secondIndex < layout.tables.length; secondIndex += 1) {
      const second = layout.tables[secondIndex];
      if (!second) {
        continue;
      }
      const secondBounds = boundsById.get(second.id);
      if (!secondBounds) {
        continue;
      }
      if (rectsOverlap(firstBounds, secondBounds)) {
        errors.push(
          issue(
            "overlapping_tables",
            `tables.${first.id}`,
            `Tables "${first.label}" and "${second.label}" overlap.`,
            { first: first.label, second: second.label },
            { tableIds: [first.id, second.id], labels: [first.label, second.label] },
          ),
        );
      }
    }
  }

  const labels = new Map<string, FloorTable[]>();
  for (const table of layout.tables) {
    const key = table.label.trim().toLowerCase();
    const existing = labels.get(key);
    if (existing) {
      existing.push(table);
    } else {
      labels.set(key, [table]);
    }
  }
  for (const group of labels.values()) {
    if (group.length < 2) {
      continue;
    }
    const first = group[0];
    if (!first) {
      continue;
    }
    for (let index = 1; index < group.length; index += 1) {
      const duplicate = group[index];
      if (!duplicate) {
        continue;
      }
      errors.push(
        issue(
          "duplicate_label",
          `tables.${duplicate.id}.label`,
          `Table label "${duplicate.label}" is used more than once on this floor.`,
          { label: duplicate.label, other: first.label },
          { tableIds: [first.id, duplicate.id], labels: [first.label, duplicate.label] },
        ),
      );
    }
  }

  const seenJoinPairs = new Set<string>();
  for (const join of layout.joins) {
    const first = tablesById.get(join.tableAId);
    const second = tablesById.get(join.tableBId);
    if (join.tableAId === join.tableBId) {
      errors.push(
        issue(
          "invalid_join",
          `joins.${join.id}`,
          "A table cannot be joined to itself.",
          {},
          { tableIds: [join.tableAId], ...(first ? { labels: [first.label] } : {}) },
        ),
      );
      continue;
    }
    if (!first || !second) {
      errors.push(
        issue(
          "invalid_join",
          `joins.${join.id}`,
          "Join references a table that is not on this floor.",
          {},
        ),
      );
      continue;
    }
    const pairKey = [first.id, second.id].sort().join("|");
    if (seenJoinPairs.has(pairKey)) {
      errors.push(
        issue(
          "duplicate_join",
          `joins.${join.id}`,
          `Tables "${first.label}" and "${second.label}" are already joined.`,
          { first: first.label, second: second.label },
          { tableIds: [first.id, second.id], labels: [first.label, second.label] },
        ),
      );
      continue;
    }
    seenJoinPairs.add(pairKey);
    if (!areTablesAdjacent(first, second)) {
      errors.push(
        issue(
          "non_adjacent_join",
          `joins.${join.id}`,
          `Tables "${first.label}" and "${second.label}" are too far apart to join.`,
          { first: first.label, second: second.label },
          { tableIds: [first.id, second.id], labels: [first.label, second.label] },
        ),
      );
    }
  }

  if (layout.tables.length > 0 && layout.sections.length === 0) {
    errors.push(
      issue("section_required", "sections", "Add at least one section before placing tables.", {}),
    );
  }

  return { errors, warnings };
}

const SAVE_BLOCKING_CODES = new Set([
  "duplicate_label",
  "zero_seats",
  "duplicate_section_code",
  "section_required",
  "section_not_found",
  "invalid_join",
  "duplicate_join",
  "duplicate_section_id",
  "duplicate_table_id",
]);

/** Structural issues that prevent saving a draft at all (DB/API constraints). */
export function saveBlockingErrors(layout: FloorLayout): FloorValidationIssue[] {
  return validateFloorLayout(layout).errors.filter((item) => SAVE_BLOCKING_CODES.has(item.code));
}

export function summarizeFloor(layout: FloorLayout): FloorSummary {
  return {
    sections: layout.sections.length,
    tables: layout.tables.length,
    seats: layout.tables.reduce((sum, table) => sum + table.seats, 0),
    joins: layout.joins.length,
  };
}

/** Converts a client layout into the strict API PUT payload (no server fields). */
export function toFloorSavePayload(layout: FloorLayout): FloorSavePayload {
  return {
    name: layout.name.trim(),
    width: Math.round(layout.width),
    height: Math.round(layout.height),
    sections: layout.sections.map((section) => ({
      id: section.id,
      code: section.code.trim().toUpperCase(),
      name: section.name.trim(),
      color: section.color,
      sortOrder: section.sortOrder,
    })),
    tables: layout.tables.map((table) => ({
      id: table.id,
      label: table.label.trim(),
      seats: Math.round(table.seats),
      shape: table.shape,
      x: Math.round(table.x),
      y: Math.round(table.y),
      w: Math.round(table.w),
      h: Math.round(table.h),
      rotation: normalizeRotation(table.rotation),
      joinable: table.joinable,
      accessible: table.accessible,
      status: table.status || "available",
      sectionId: table.sectionId,
      notes: table.notes?.trim() ? table.notes.trim() : null,
    })),
    joins: layout.joins.map((join) => ({
      id: join.id,
      tableAId: join.tableAId,
      tableBId: join.tableBId,
      direction: join.direction === "vertical" ? "vertical" : "horizontal",
    })),
    objects: layout.objects.map((object) => ({
      id: object.id,
      kind: object.kind,
      x: Math.round(object.x),
      y: Math.round(object.y),
      w: Math.round(object.w),
      h: Math.round(object.h),
      rotation: normalizeRotation(object.rotation),
      ...(object.label !== undefined ? { label: object.label } : {}),
      ...(object.color !== undefined ? { color: object.color } : {}),
      ...(object.sectionId !== undefined ? { sectionId: object.sectionId } : {}),
    })),
  };
}

export function layoutsEqual(a: FloorLayout, b: FloorLayout): boolean {
  return JSON.stringify(toFloorSavePayload(a)) === JSON.stringify(toFloorSavePayload(b));
}

export function pushHistory<T>(
  history: HistoryState<T>,
  next: T,
  limit = UNDO_LIMIT,
  equals: (left: T, right: T) => boolean = Object.is,
): HistoryState<T> {
  if (equals(history.present, next)) {
    return history;
  }
  const past = [...history.past, history.present];
  if (past.length > limit) {
    past.splice(0, past.length - limit);
  }
  return { past, present: next, future: [] };
}

export function undoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  const previous = history.past[history.past.length - 1];
  if (previous === undefined) {
    return history;
  }
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  const next = history.future[0];
  if (next === undefined) {
    return history;
  }
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  };
}

export function nextTableLabel(existingLabels: ReadonlyArray<string>, prefix = "T"): string {
  const taken = new Set(existingLabels.map((label) => label.trim().toUpperCase()));
  for (let index = 1; index <= 999; index += 1) {
    const candidate = `${prefix}${String(index).padStart(2, "0")}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
  return `${prefix}${Date.now().toString(36).toUpperCase()}`;
}

export function createTableDraft(params: {
  shape: FloorTableShape;
  sectionId: string;
  x: number;
  y: number;
  label?: string;
  existingLabels: ReadonlyArray<string>;
  width?: number;
  height?: number;
  seats?: number;
}): FloorTable {
  const defaultsByShape: Record<string, ShapeDefaults> = {
    rect: PALETTE_TABLE_DEFAULTS.rectangle,
    round: PALETTE_TABLE_DEFAULTS.round,
    booth: PALETTE_TABLE_DEFAULTS.booth,
    bar: PALETTE_TABLE_DEFAULTS.barSeat,
    square: { shape: "square", w: 128, h: 96, seats: 4 },
    "high-top": { shape: "high-top", w: 128, h: 96, seats: 4 },
  };
  const defaults = defaultsByShape[params.shape] ?? PALETTE_TABLE_DEFAULTS.rectangle;
  const w = Math.max(MIN_TABLE_SIZE, Math.round(params.width ?? defaults.w));
  const h = Math.max(MIN_TABLE_SIZE, Math.round(params.height ?? defaults.h));
  return {
    id: createClientId("tbl"),
    label: params.label?.trim() || nextTableLabel(params.existingLabels),
    seats: Math.max(1, Math.round(params.seats ?? defaults.seats)),
    shape: params.shape,
    x: snapValue(params.x - w / 2),
    y: snapValue(params.y - h / 2),
    w,
    h,
    rotation: 0,
    joinable: false,
    accessible: false,
    status: "available",
    sectionId: params.sectionId,
    notes: null,
  };
}

export function createSectionDraft(
  existingSections: ReadonlyArray<FloorSection>,
  defaultName?: string,
): FloorSection {
  const usedCodes = new Set(existingSections.map((section) => section.code.trim().toUpperCase()));
  let code = "";
  for (let index = 0; index < 26; index += 1) {
    const candidate = String.fromCharCode(65 + index);
    if (!usedCodes.has(candidate)) {
      code = candidate;
      break;
    }
  }
  if (!code) {
    for (let index = 27; index < 100; index += 1) {
      const candidate = `S${index}`;
      if (!usedCodes.has(candidate)) {
        code = candidate;
        break;
      }
    }
  }
  const color =
    SECTION_COLOR_NAMES[existingSections.length % SECTION_COLOR_NAMES.length] ?? "stone";
  return {
    id: createClientId("sec"),
    code: code || "S1",
    name: defaultName ? `${defaultName} ${code}` : `Section ${code}`,
    color,
    sortOrder: existingSections.length + 1,
  };
}

export function createObjectDraft(params: {
  kind: FloorObjectKind;
  x: number;
  y: number;
  label?: string;
  color?: string;
  sectionId?: string;
}): FloorObject {
  const id = createClientId("obj");
  if (params.kind === "wall") {
    return {
      id,
      kind: "wall",
      x: snapValue(params.x - 80),
      y: snapValue(params.y),
      w: 160,
      h: 6,
      rotation: 0,
    };
  }
  if (params.kind === "label") {
    return {
      id,
      kind: "label",
      x: snapValue(params.x - 60),
      y: snapValue(params.y),
      w: 120,
      h: 32,
      rotation: 0,
      ...(params.label !== undefined ? { label: params.label } : {}),
    };
  }
  return {
    id,
    kind: "section",
    x: snapValue(params.x - 100),
    y: snapValue(params.y - 80),
    w: 200,
    h: 160,
    rotation: 0,
    ...(params.color !== undefined ? { color: params.color } : {}),
    ...(params.sectionId !== undefined ? { sectionId: params.sectionId } : {}),
  };
}

export interface SectionBounds extends TableBounds {
  sectionId: string;
  objectId?: string;
  derived: boolean;
}

/** Stored section object rectangle or a padded hull around the section tables. */
export function computeSectionBounds(
  sectionId: string,
  tables: ReadonlyArray<FloorTable>,
  objects: ReadonlyArray<FloorObject>,
): SectionBounds | null {
  const stored = objects.find(
    (object) => object.kind === "section" && object.sectionId === sectionId,
  );
  if (stored) {
    return {
      x: stored.x,
      y: stored.y,
      w: stored.w,
      h: stored.h,
      sectionId,
      objectId: stored.id,
      derived: false,
    };
  }
  const sectionTables = tables.filter((table) => table.sectionId === sectionId);
  if (sectionTables.length === 0) {
    return null;
  }
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const table of sectionTables) {
    const bounds = tableBounds(table);
    minX = Math.min(minX, bounds.x);
    minY = Math.min(minY, bounds.y);
    maxX = Math.max(maxX, bounds.x + bounds.w);
    maxY = Math.max(maxY, bounds.y + bounds.h);
  }
  const padding = 32;
  return {
    x: minX - padding,
    y: minY - padding,
    w: maxX - minX + padding * 2,
    h: maxY - minY + padding * 2,
    sectionId,
    derived: true,
  };
}

export function updateTableInLayout(
  layout: FloorLayout,
  tableId: string,
  updater: (table: FloorTable) => FloorTable,
): FloorLayout {
  return {
    ...layout,
    tables: layout.tables.map((table) => (table.id === tableId ? updater(table) : table)),
  };
}

export function updateObjectInLayout(
  layout: FloorLayout,
  objectId: string,
  updater: (object: FloorObject) => FloorObject,
): FloorLayout {
  return {
    ...layout,
    objects: layout.objects.map((object) => (object.id === objectId ? updater(object) : object)),
  };
}

/** Moves tables by a snapped delta (used by drag and keyboard nudges). */
export function moveTables(
  layout: FloorLayout,
  tableIds: ReadonlyArray<string>,
  deltaX: number,
  deltaY: number,
  options: { snap?: boolean; clampToFloor?: boolean } = {},
): FloorLayout {
  const selected = new Set(tableIds);
  return {
    ...layout,
    tables: layout.tables.map((table) => {
      if (!selected.has(table.id)) {
        return table;
      }
      let x = table.x + deltaX;
      let y = table.y + deltaY;
      if (options.snap) {
        x = snapValue(x);
        y = snapValue(y);
      }
      if (options.clampToFloor) {
        x = clamp(x, 0, Math.max(0, layout.width - table.w));
        y = clamp(y, 0, Math.max(0, layout.height - table.h));
      }
      return { ...table, x: Math.round(x), y: Math.round(y) };
    }),
  };
}

export function alignTables(
  layout: FloorLayout,
  tableIds: ReadonlyArray<string>,
  mode: FloorAlignMode,
): FloorLayout {
  const selected = layout.tables.filter((table) => tableIds.includes(table.id));
  if (selected.length < 2) {
    return layout;
  }
  const bounds = new Map(selected.map((table) => [table.id, tableBounds(table)]));
  const all = [...bounds.values()];
  const minX = Math.min(...all.map((item) => item.x));
  const maxX = Math.max(...all.map((item) => item.x + item.w));
  const minY = Math.min(...all.map((item) => item.y));
  const maxY = Math.max(...all.map((item) => item.y + item.h));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  return {
    ...layout,
    tables: layout.tables.map((table) => {
      const current = bounds.get(table.id);
      if (!current) {
        return table;
      }
      let x = table.x;
      let y = table.y;
      if (mode === "left") {
        x += minX - current.x;
      } else if (mode === "right") {
        x += maxX - (current.x + current.w);
      } else if (mode === "centerX") {
        x += centerX - (current.x + current.w / 2);
      } else if (mode === "top") {
        y += minY - current.y;
      } else if (mode === "bottom") {
        y += maxY - (current.y + current.h);
      } else if (mode === "middleY") {
        y += centerY - (current.y + current.h / 2);
      }
      return { ...table, x: Math.round(x), y: Math.round(y) };
    }),
  };
}

export function distributeTables(
  layout: FloorLayout,
  tableIds: ReadonlyArray<string>,
  axis: FloorDistributeAxis,
): FloorLayout {
  const selected = layout.tables.filter((table) => tableIds.includes(table.id));
  if (selected.length < 3) {
    return layout;
  }
  const bounds = new Map(selected.map((table) => [table.id, tableBounds(table)]));
  const ordered = [...selected].sort((left, right) => {
    const a = bounds.get(left.id) ?? tableBounds(left);
    const b = bounds.get(right.id) ?? tableBounds(right);
    return axis === "horizontal" ? a.x - b.x : a.y - b.y;
  });
  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  if (!first || !last) {
    return layout;
  }
  const firstBounds = bounds.get(first.id) ?? tableBounds(first);
  const lastBounds = bounds.get(last.id) ?? tableBounds(last);
  const spanStart = axis === "horizontal" ? firstBounds.x : firstBounds.y;
  const spanEnd = axis === "horizontal" ? lastBounds.x + lastBounds.w : lastBounds.y + lastBounds.h;
  const totalSize = ordered.reduce((sum, table) => {
    const item = bounds.get(table.id) ?? tableBounds(table);
    return sum + (axis === "horizontal" ? item.w : item.h);
  }, 0);
  const gap = (spanEnd - spanStart - totalSize) / (ordered.length - 1);

  const nextPosition = new Map<string, number>();
  let cursor = spanStart;
  for (let index = 0; index < ordered.length; index += 1) {
    const table = ordered[index];
    if (!table) {
      continue;
    }
    const item = bounds.get(table.id) ?? tableBounds(table);
    if (index === 0) {
      nextPosition.set(table.id, spanStart);
      cursor = spanStart + (axis === "horizontal" ? item.w : item.h) + gap;
    } else if (index === ordered.length - 1) {
      nextPosition.set(table.id, spanEnd - (axis === "horizontal" ? item.w : item.h));
    } else {
      nextPosition.set(table.id, cursor);
      cursor += (axis === "horizontal" ? item.w : item.h) + gap;
    }
  }

  return {
    ...layout,
    tables: layout.tables.map((table) => {
      const targetBounds = nextPosition.get(table.id);
      const item = bounds.get(table.id);
      if (targetBounds === undefined || !item) {
        return table;
      }
      if (axis === "horizontal") {
        return { ...table, x: Math.round(table.x + (targetBounds - item.x)) };
      }
      return { ...table, y: Math.round(table.y + (targetBounds - item.y)) };
    }),
  };
}

export function addJoinToLayout(
  layout: FloorLayout,
  tableAId: string,
  tableBId: string,
): { layout: FloorLayout; error?: "self" | "duplicate" | "missing" } {
  if (tableAId === tableBId) {
    return { layout, error: "self" };
  }
  const first = layout.tables.find((table) => table.id === tableAId);
  const second = layout.tables.find((table) => table.id === tableBId);
  if (!first || !second) {
    return { layout, error: "missing" };
  }
  const already = layout.joins.some(
    (join) =>
      (join.tableAId === tableAId && join.tableBId === tableBId) ||
      (join.tableAId === tableBId && join.tableBId === tableAId),
  );
  if (already) {
    return { layout, error: "duplicate" };
  }
  const horizontal =
    Math.abs(first.x + first.w / 2 - (second.x + second.w / 2)) >=
    Math.abs(first.y + first.h / 2 - (second.y + second.h / 2));
  const join: FloorJoin = {
    id: createClientId("tjn"),
    tableAId,
    tableBId,
    direction: horizontal ? "horizontal" : "vertical",
  };
  return {
    layout: {
      ...layout,
      joins: [...layout.joins, join],
      // Joining two tables implies both tables are joinable; the inspector can
      // still override the flag for other workflows.
      tables: layout.tables.map((table) =>
        table.id === tableAId || table.id === tableBId ? { ...table, joinable: true } : table,
      ),
    },
  };
}

export function removeTablesFromLayout(
  layout: FloorLayout,
  tableIds: ReadonlyArray<string>,
): FloorLayout {
  const removed = new Set(tableIds);
  return {
    ...layout,
    tables: layout.tables.filter((table) => !removed.has(table.id)),
    joins: layout.joins.filter(
      (join) => !removed.has(join.tableAId) && !removed.has(join.tableBId),
    ),
  };
}

export function removeSectionFromLayout(layout: FloorLayout, sectionId: string): FloorLayout {
  return {
    ...layout,
    sections: layout.sections.filter((section) => section.id !== sectionId),
    objects: layout.objects.filter(
      (object) => !(object.kind === "section" && object.sectionId === sectionId),
    ),
  };
}

export function replaceTableSection(
  layout: FloorLayout,
  tableId: string,
  sectionId: string,
): FloorLayout {
  return updateTableInLayout(layout, tableId, (table) => ({ ...table, sectionId }));
}

/** Latest published version per room name, sorted by name. */
export function latestPublishedLayouts(layouts: ReadonlyArray<FloorLayout>): FloorLayout[] {
  const byName = new Map<string, FloorLayout>();
  for (const layout of layouts) {
    if (layout.status !== "published") {
      continue;
    }
    const current = byName.get(layout.name);
    if (!current || layout.version > current.version) {
      byName.set(layout.name, layout);
    }
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function roomNamesFromLayouts(layouts: ReadonlyArray<FloorLayout>): string[] {
  return [...new Set(layouts.map((layout) => layout.name))].sort((a, b) => a.localeCompare(b));
}

/** Chooses the latest draft for a room, otherwise the latest published version. */
export function activeLayoutForRoom(
  layouts: ReadonlyArray<FloorLayout>,
  roomName: string,
): FloorLayout | undefined {
  const versions = layouts.filter((layout) => layout.name === roomName);
  const drafts = versions.filter((layout) => layout.status === "draft");
  if (drafts.length > 0) {
    return drafts.reduce((best, item) => (item.version > best.version ? item : best));
  }
  const published = versions.filter((layout) => layout.status === "published");
  return published.reduce<FloorLayout | undefined>(
    (best, item) => (!best || item.version > best.version ? item : best),
    undefined,
  );
}

export function versionsForRoom(
  layouts: ReadonlyArray<FloorLayout>,
  roomName: string,
): FloorLayout[] {
  return layouts
    .filter((layout) => layout.name === roomName)
    .slice()
    .sort((a, b) => b.version - a.version);
}

export function upsertLayout(
  layouts: ReadonlyArray<FloorLayout>,
  layout: FloorLayout,
): FloorLayout[] {
  const index = layouts.findIndex((item) => item.id === layout.id);
  if (index < 0) {
    return [...layouts, layout];
  }
  const next = layouts.slice();
  next[index] = layout;
  return next;
}

/** Suggests a new room name that does not collide with existing floors. */
export function nextFloorName(
  existingNames: ReadonlyArray<string>,
  baseName = "New floor",
): string {
  const taken = new Set(existingNames.map((name) => name.trim().toLowerCase()));
  if (!taken.has(baseName.trim().toLowerCase())) {
    return baseName;
  }
  for (let index = 2; index < 100; index += 1) {
    const candidate = `${baseName} ${index}`;
    if (!taken.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return baseName;
}

export type { FloorAlignMode, FloorDistributeAxis, FloorSummary };
export { SECTION_COLOR_NAMES as FLOOR_SECTION_COLORS };
