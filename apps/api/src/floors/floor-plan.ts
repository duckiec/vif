import { z } from "zod";

/**
 * Floor plan structures shared by the API service, validation, and event
 * payloads. The web editor has a matching client model in
 * `apps/web/src/features/floor-plan/model.ts`; keep geometry/validation rules
 * aligned.
 */

export const floorObjectSchema = z
  .object({
    id: z.string().min(1).max(64).optional(),
    kind: z.enum(["wall", "label", "section"]),
    x: z.number().finite().min(-10_000).max(10_000),
    y: z.number().finite().min(-10_000).max(10_000),
    w: z.number().finite().min(1).max(10_000),
    h: z.number().finite().min(1).max(10_000),
    rotation: z.number().finite().min(-360).max(360).optional(),
    label: z.string().max(120).optional(),
    color: z.string().max(32).optional(),
    sectionId: z.string().max(64).optional(),
  })
  .strict();

export const floorSectionSchema = z
  .object({
    id: z.string().min(1).max(64).optional(),
    code: z
      .string()
      .trim()
      .min(1)
      .max(8)
      .transform((value) => value.toUpperCase()),
    name: z.string().trim().min(1).max(80),
    color: z.string().trim().min(1).max(32).optional(),
    sortOrder: z.number().int().min(0).max(999).optional(),
  })
  .strict();

export const floorTableSchema = z
  .object({
    id: z.string().min(1).max(64).optional(),
    label: z.string().trim().min(1).max(32),
    seats: z.number().int().min(1).max(200),
    shape: z.string().trim().min(1).max(32).optional(),
    x: z.number().finite().min(-10_000).max(10_000),
    y: z.number().finite().min(-10_000).max(10_000),
    w: z.number().finite().min(1).max(10_000),
    h: z.number().finite().min(1).max(10_000),
    rotation: z.number().finite().min(-360).max(360).optional(),
    joinable: z.boolean().optional(),
    accessible: z.boolean().optional(),
    status: z.string().trim().min(1).max(32).optional(),
    sectionId: z.string().min(1).max(64).optional(),
    notes: z.string().max(500).nullable().optional(),
  })
  .strict();

export const floorJoinSchema = z
  .object({
    id: z.string().min(1).max(64).optional(),
    tableAId: z.string().min(1).max(64),
    tableBId: z.string().min(1).max(64),
    direction: z.enum(["horizontal", "vertical"]).optional(),
  })
  .strict();

const layoutContentShape = {
  width: z.number().int().min(200).max(5000).optional(),
  height: z.number().int().min(200).max(5000).optional(),
  sections: z.array(floorSectionSchema).max(100).optional(),
  tables: z.array(floorTableSchema).max(500).optional(),
  joins: z.array(floorJoinSchema).max(1000).optional(),
  objects: z.array(floorObjectSchema).max(500).optional(),
};

export const floorCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    ...layoutContentShape,
  })
  .strict();

export const floorSaveSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    ...layoutContentShape,
  })
  .strict();

export type FloorObjectInput = z.infer<typeof floorObjectSchema>;
export type FloorSectionInput = z.infer<typeof floorSectionSchema>;
export type FloorTableInput = z.infer<typeof floorTableSchema>;
export type FloorJoinInput = z.infer<typeof floorJoinSchema>;
export type FloorCreateInput = z.infer<typeof floorCreateSchema>;
export type FloorSaveInput = z.infer<typeof floorSaveSchema>;

export interface FloorObject {
  id: string;
  kind: "wall" | "label" | "section";
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  label?: string;
  color?: string;
  sectionId?: string;
}

export interface FloorSectionRecord {
  id: string;
  code: string;
  name: string;
  color: string;
  sortOrder: number;
}

export interface FloorTableRecord {
  id: string;
  label: string;
  seats: number;
  shape: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  joinable: boolean;
  accessible: boolean;
  status: string;
  sectionId: string;
  notes: string | null;
}

export interface FloorJoinRecord {
  id: string;
  tableAId: string;
  tableBId: string;
  direction: string;
}

export interface FloorLayout {
  id: string;
  venueId: string;
  name: string;
  width: number;
  height: number;
  version: number;
  status: string;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  sections: FloorSectionRecord[];
  tables: FloorTableRecord[];
  joins: FloorJoinRecord[];
  objects: FloorObject[];
}

export interface FloorValidationIssue {
  code: string;
  field: string;
  message: string;
  tableIds?: string[];
  labels?: string[];
}

export interface FloorValidationResult {
  errors: FloorValidationIssue[];
  warnings: FloorValidationIssue[];
}

export interface FloorSummary {
  sections: number;
  tables: number;
  seats: number;
  joins: number;
}

/** Joins are allowed when the visual gap between the two tables is <= 64 px. */
export const JOIN_ADJACENCY_THRESHOLD_PX = 64;

export function normalizeRotation(rotation: number): number {
  const rounded = Math.round(rotation);
  return ((rounded % 360) + 360) % 360;
}

export interface TableBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Axis-aligned bounding box of a table, accounting for rotation around center. */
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
  const centerX = table.x + table.w / 2;
  const centerY = table.y + table.h / 2;
  return {
    x: centerX - halfW,
    y: centerY - halfH,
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
  const horizontalNeighbors = overlapY >= 0 && gapX <= threshold;
  const verticalNeighbors = overlapX >= 0 && gapY <= threshold;
  return horizontalNeighbors || verticalNeighbors;
}

export function validateFloorLayout(layout: FloorLayout): FloorValidationResult {
  const errors: FloorValidationIssue[] = [];
  const warnings: FloorValidationIssue[] = [];
  const tablesById = new Map(layout.tables.map((table) => [table.id, table]));
  const boundsById = new Map<string, TableBounds>();

  for (const table of layout.tables) {
    const bounds = tableBounds(table);
    boundsById.set(table.id, bounds);
    if (table.seats < 1) {
      errors.push({
        code: "zero_seats",
        field: `tables.${table.id}.seats`,
        message: `Table "${table.label}" must seat at least one guest.`,
        tableIds: [table.id],
        labels: [table.label],
      });
    }
    const outside =
      bounds.x < -0.5 ||
      bounds.y < -0.5 ||
      bounds.x + bounds.w > layout.width + 0.5 ||
      bounds.y + bounds.h > layout.height + 0.5;
    if (outside) {
      errors.push({
        code: "outside_floor_bounds",
        field: `tables.${table.id}`,
        message: `Table "${table.label}" is outside the floor bounds.`,
        tableIds: [table.id],
        labels: [table.label],
      });
    }
  }

  // Overlapping tables (all pairs, deterministic by input order).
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
        errors.push({
          code: "overlapping_tables",
          field: `tables.${first.id}`,
          message: `Tables "${first.label}" and "${second.label}" overlap.`,
          tableIds: [first.id, second.id],
          labels: [first.label, second.label],
        });
      }
    }
  }

  // Duplicate labels (case-insensitive, normalized whitespace).
  const labels = new Map<string, FloorTableRecord[]>();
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
    const [first, ...rest] = group;
    if (!first) {
      continue;
    }
    for (const duplicate of rest) {
      errors.push({
        code: "duplicate_label",
        field: `tables.${duplicate.id}.label`,
        message: `Table label "${duplicate.label}" is used more than once on this floor.`,
        tableIds: [first.id, duplicate.id],
        labels: [first.label, duplicate.label],
      });
    }
  }

  // Joins: self, missing tables, duplicates, non-adjacent tables.
  const seenJoinPairs = new Set<string>();
  for (const join of layout.joins) {
    const first = tablesById.get(join.tableAId);
    const second = tablesById.get(join.tableBId);
    if (join.tableAId === join.tableBId) {
      errors.push({
        code: "invalid_join",
        field: `joins.${join.id}`,
        message: "A table cannot be joined to itself.",
        tableIds: [join.tableAId],
        labels: first ? [first.label] : [],
      });
      continue;
    }
    if (!first || !second) {
      errors.push({
        code: "invalid_join",
        field: `joins.${join.id}`,
        message: "Join references a table that is not on this floor.",
      });
      continue;
    }
    const pairKey = [first.id, second.id].sort().join("|");
    if (seenJoinPairs.has(pairKey)) {
      errors.push({
        code: "duplicate_join",
        field: `joins.${join.id}`,
        message: `Tables "${first.label}" and "${second.label}" are already joined.`,
        tableIds: [first.id, second.id],
        labels: [first.label, second.label],
      });
      continue;
    }
    seenJoinPairs.add(pairKey);
    if (!areTablesAdjacent(first, second)) {
      errors.push({
        code: "non_adjacent_join",
        field: `joins.${join.id}`,
        message: `Tables "${first.label}" and "${second.label}" are too far apart to join.`,
        tableIds: [first.id, second.id],
        labels: [first.label, second.label],
      });
    }
  }

  return { errors, warnings };
}

export function summarizeFloor(layout: FloorLayout): FloorSummary {
  return {
    sections: layout.sections.length,
    tables: layout.tables.length,
    seats: layout.tables.reduce((sum, table) => sum + table.seats, 0),
    joins: layout.joins.length,
  };
}
