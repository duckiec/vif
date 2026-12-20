export type FloorStatus = "draft" | "published";

export type FloorObjectKind = "wall" | "label" | "section";

export type FloorTableShape = "rect" | "round" | "square" | "booth" | "high-top" | "bar" | string;

export interface FloorObject {
  id: string;
  kind: FloorObjectKind;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  label?: string;
  color?: string;
  sectionId?: string;
}

export interface FloorSection {
  id: string;
  code: string;
  name: string;
  color: string;
  sortOrder: number;
}

export interface FloorTable {
  id: string;
  label: string;
  seats: number;
  shape: FloorTableShape;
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

export interface FloorJoin {
  id: string;
  tableAId: string;
  tableBId: string;
  direction: "horizontal" | "vertical" | string;
}

export interface FloorLayout {
  id: string;
  venueId: string;
  name: string;
  width: number;
  height: number;
  version: number;
  status: FloorStatus;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  sections: FloorSection[];
  tables: FloorTable[];
  joins: FloorJoin[];
  objects: FloorObject[];
}

export type FloorIssueCode =
  | "overlapping_tables"
  | "duplicate_label"
  | "zero_seats"
  | "outside_floor_bounds"
  | "non_adjacent_join"
  | "invalid_join"
  | "duplicate_join"
  | "duplicate_section_code"
  | "section_required"
  | "section_not_found"
  | "duplicate_section_id"
  | "duplicate_table_id";

export interface FloorValidationIssue {
  code: string;
  field: string;
  message: string;
  params: Record<string, string>;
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

export interface TableBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FloorSavePayload {
  name: string;
  width: number;
  height: number;
  sections: Array<{
    id: string;
    code: string;
    name: string;
    color: string;
    sortOrder: number;
  }>;
  tables: Array<{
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
  }>;
  joins: Array<{
    id: string;
    tableAId: string;
    tableBId: string;
    direction: string;
  }>;
  objects: Array<{
    id: string;
    kind: FloorObjectKind;
    x: number;
    y: number;
    w: number;
    h: number;
    rotation: number;
    label?: string;
    color?: string;
    sectionId?: string;
  }>;
}

export type FloorAlignMode = "left" | "centerX" | "right" | "top" | "middleY" | "bottom";
export type FloorDistributeAxis = "horizontal" | "vertical";

export type FloorTool = "select" | "pan" | "join";

export type FloorSelection =
  | { kind: "none" }
  | { kind: "tables"; ids: string[] }
  | { kind: "object"; id: string }
  | { kind: "section"; id: string };

export interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}
