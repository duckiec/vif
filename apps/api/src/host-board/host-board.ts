import { z } from "zod";

/**
 * Host board contracts and pure helpers (STEP-009). The tablet carries a
 * matching pure model in `apps/tablet/src/features/host/model.ts`; keep timer
 * thresholds, state sets, and optimistic semantics aligned with DESIGN.md
 * 4.4 / 7.15 / 9.2.
 */

export const DEFAULT_TURN_MIN = 105;
export const TIMER_WARNING_RATIO = 0.8;
export const TIMER_CRITICAL_RATIO = 1;
export const SERVICE_OPEN_TIME = "17:00";
export const SERVICE_CLOSE_TIME = "22:00";

export const tableStates = [
  "available",
  "reserved",
  "seated",
  "ordering",
  "coursed",
  "bill",
  "paid",
  "dirty",
  "cleaning",
  "blocked",
] as const;

export type TableState = (typeof tableStates)[number];
export type TimerTone = "normal" | "warning" | "critical";

export const SEATABLE_DB_STATES = new Set(["available", "reserved"]);
export const LIVE_TABLE_STATES = new Set(["seated", "ordering", "coursed", "bill", "paid"]);
export const NON_SEATABLE_DB_STATES = new Set(["dirty", "cleaning", "blocked"]);

export function isTableState(value: string): value is TableState {
  return (tableStates as ReadonlyArray<string>).includes(value);
}

export function timerToneAt(elapsedSeconds: number, targetMin: number): TimerTone {
  const targetSeconds = Math.max(1, targetMin * 60);
  const ratio = Math.max(0, elapsedSeconds) / targetSeconds;
  if (ratio >= TIMER_CRITICAL_RATIO) {
    return "critical";
  }
  if (ratio >= TIMER_WARNING_RATIO) {
    return "warning";
  }
  return "normal";
}

export function timerSnapshot(
  openedAt: Date,
  now: Date,
  targetMin: number,
): { elapsedSeconds: number; targetMin: number; tone: TimerTone } {
  const safeTarget = Math.max(1, Math.round(targetMin));
  const elapsedSeconds = Math.max(0, Math.floor((now.getTime() - openedAt.getTime()) / 1000));
  return {
    elapsedSeconds,
    targetMin: safeTarget,
    tone: timerToneAt(elapsedSeconds, safeTarget),
  };
}

function isValidServiceDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

export const hostBoardQuerySchema = z.object({
  date: z
    .string()
    .trim()
    .refine(isValidServiceDate, "Use a valid YYYY-MM-DD service date.")
    .optional(),
});

const entityId = z.string().trim().min(1).max(64);

export const seatPartySchema = z
  .object({
    tableId: entityId,
    covers: z.number().int().min(1).max(200),
    reservationId: entityId.optional(),
    waitlistEntryId: entityId.optional(),
    guestId: entityId.optional(),
    serverId: entityId.optional(),
    /** Stable offline idempotency key; replays return the original seating. */
    clientRequestId: z.string().trim().min(8).max(200).optional(),
  })
  .strict()
  .refine((input) => !(input.reservationId && input.waitlistEntryId), {
    message: "A seating can convert a reservation or a waitlist entry, not both.",
    path: ["waitlistEntryId"],
  });

export const transferTableSchema = z
  .object({
    fromTableId: entityId,
    toTableId: entityId,
  })
  .strict();

export const mergeTablesSchema = z
  .object({
    sourceTableId: entityId,
    targetTableId: entityId,
  })
  .strict();

export const blockTableSchema = z.union([
  z
    .object({
      tableId: entityId,
      blocked: z.literal(true),
      reason: z.string().trim().min(3).max(280),
    })
    .strict(),
  z
    .object({
      tableId: entityId,
      blocked: z.literal(false),
      reason: z.string().trim().max(280).optional(),
    })
    .strict(),
]);

export type SeatPartyInput = z.infer<typeof seatPartySchema>;
export type TransferTableInput = z.infer<typeof transferTableSchema>;
export type MergeTablesInput = z.infer<typeof mergeTablesSchema>;
export type BlockTableInput = z.infer<typeof blockTableSchema>;

export interface HostBoardAllergy {
  allergen: string;
  severity: string;
}

export interface HostBoardServer {
  id: string;
  name: string;
  initials: string;
}

export interface HostBoardSession {
  id: string;
  covers: number;
  serverId: string | null;
  serverName: string | null;
  serverInitials: string | null;
  guestId: string | null;
  guestName: string | null;
  openedAt: string;
  status: string;
  targetTurnMin: number;
  orderId: string | null;
  checkId: string | null;
  checkTotalCents: number;
}

export interface HostBoardTimer {
  elapsedSeconds: number;
  targetMin: number;
  tone: TimerTone;
}

export interface HostBoardReservation {
  id: string;
  guestId: string | null;
  guestName: string | null;
  partySize: number;
  startAt: string;
  durationMin: number;
  status: string;
  source: string;
  tableId: string | null;
  tableLabel: string | null;
  tableIds: string[];
  publicCode: string | null;
  overrideReason: string | null;
  overbooked: boolean;
  notes: string | null;
  seatedAt: string | null;
  vip: boolean;
  allergies: HostBoardAllergy[];
}

export interface HostBoardWaitlistEntry {
  id: string;
  guestId: string | null;
  guestName: string | null;
  partySize: number;
  quotedMin: number;
  quotedMax: number;
  status: string;
  notes: string | null;
  createdAt: string;
  seatedAt: string | null;
  vip: boolean;
  allergies: HostBoardAllergy[];
}

export interface HostBoardTable {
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
  status: TableState;
  dbStatus: string;
  sectionId: string;
  floorId: string;
  floorName: string;
  notes: string | null;
  session: HostBoardSession | null;
  reservation: HostBoardReservation | null;
  timer: HostBoardTimer | null;
  blockReason: string | null;
}

export interface HostBoardSectionBalance {
  id: string;
  code: string;
  name: string;
  color: string;
  sortOrder: number;
  floorId: string;
  floorName: string;
  servers: HostBoardServer[];
  tables: number;
  seats: number;
  openTables: number;
  openCovers: number;
  reservedCovers: number;
  availableTables: number;
}

export interface HostBoardFloorSection {
  id: string;
  code: string;
  name: string;
  color: string;
  sortOrder: number;
}

export interface HostBoardFloorJoin {
  id: string;
  tableAId: string;
  tableBId: string;
  direction: string;
}

export interface HostBoardFloorObject {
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

export interface HostBoardFloor {
  id: string;
  name: string;
  width: number;
  height: number;
  version: number;
  sections: HostBoardFloorSection[];
  sectionBalances: HostBoardSectionBalance[];
  joins: HostBoardFloorJoin[];
  objects: HostBoardFloorObject[];
  tables: HostBoardTable[];
}

export interface HostBoardSummary {
  reservationCount: number;
  reservationCovers: number;
  waitlistCount: number;
  waitlistCovers: number;
  seatedTables: number;
  seatedCovers: number;
  availableTables: number;
  openChecksTotalCents: number;
  turnMin: number;
}

export interface HostBoardPacingSlot {
  startAt: string;
  covers: number;
  level: "quiet" | "steady" | "peak";
}

export interface HostBoardPacing {
  level: "none" | "quiet" | "steady" | "peak";
  peakCovers: number;
  slots: HostBoardPacingSlot[];
}

export interface HostBoardSnapshot {
  venue: { id: string; name: string; timezone: string };
  serviceDate: string;
  serverTime: string;
  serviceWindow: { opensAt: string; closesAt: string };
  floors: HostBoardFloor[];
  reservations: HostBoardReservation[];
  waitlist: HostBoardWaitlistEntry[];
  servers: HostBoardServer[];
  summary: HostBoardSummary;
  pacing: HostBoardPacing;
  waitlistSuggestions?: Array<{
    entryId: string;
    partySize: number;
    tableId: string;
    tableLabel: string;
    tableSeats: number;
    waitMin: number;
    overdue: boolean;
  }>;
}

export interface SeatPartyResult {
  tableId: string;
  sessionId: string;
  orderId: string;
  checkId: string;
  covers: number;
  reservationId: string | null;
  waitlistEntryId: string | null;
  source?: string | null;
  actualWaitMin?: number | null;
}

export interface TransferTableResult {
  sessionId: string;
  fromTableId: string;
  toTableId: string;
  covers: number;
  checkId: string | null;
}

export interface MergeTablesResult {
  sessionId: string;
  sourceTableId: string;
  targetTableId: string;
  covers: number;
  checkId: string | null;
  checkTotalCents: number;
}

export interface BlockTableResult {
  tableId: string;
  blocked: boolean;
  status: TableState;
  reason: string | null;
}

export function initialsForName(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  if (parts.length === 0) {
    return "?";
  }
  if (parts.length === 1) {
    const first = parts[0] as string;
    return first.slice(0, 2).toUpperCase();
  }
  return `${(parts[0] as string)[0] ?? ""}${(parts[1] as string)[0] ?? ""}`.toUpperCase();
}
