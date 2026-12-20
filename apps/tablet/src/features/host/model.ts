import type {
  HostBoardFloor,
  HostBoardReservation,
  HostBoardSectionBalance,
  HostBoardSession,
  HostBoardSnapshot,
  HostBoardTable,
  HostBoardTimer,
  HostBoardWaitlistEntry,
  TableState,
  TimerTone,
} from "./types";

/**
 * Pure host-board model used by the iPad screen and `pnpm --filter tablet test
 * -- host`: timer thresholds, server-clock elapsed math, optimistic seat /
 * transfer / merge / block derivations, waitlist sorting, and reservation slot
 * grouping. No React Native imports so Node can run it directly.
 */

export const DEFAULT_TURN_MIN = 105;
export const TIMER_WARNING_RATIO = 0.8;
export const TIMER_CRITICAL_RATIO = 1;
export const POLL_INTERVAL_MS = 1_000;

export const SEATABLE_STATUSES: ReadonlySet<TableState> = new Set(["available", "reserved"]);

export function isSeatable(status: TableState): boolean {
  return SEATABLE_STATUSES.has(status);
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

export function elapsedSecondsSince(openedAt: string, nowMs: number): number {
  const openedMs = Date.parse(openedAt);
  if (!Number.isFinite(openedMs)) {
    return 0;
  }
  return Math.max(0, Math.floor((nowMs - openedMs) / 1000));
}

export function liveTimer(
  timer: HostBoardTimer | null,
  openedAt: string | null,
  nowMs: number,
): HostBoardTimer | null {
  if (!timer || !openedAt) {
    return null;
  }
  const elapsedSeconds = elapsedSecondsSince(openedAt, nowMs);
  return {
    elapsedSeconds,
    targetMin: timer.targetMin,
    tone: timerToneAt(elapsedSeconds, timer.targetMin),
  };
}

/** Compact tile timer (DESIGN 7.15 anatomy "42m"); full copy lives in aria labels. */
export function formatElapsedCompact(seconds: number): string {
  const totalMinutes = Math.floor(Math.max(0, seconds) / 60);
  if (totalMinutes < 60) {
    return `${totalMinutes}m`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h${String(minutes).padStart(2, "0")}`;
}

export function elapsedParts(seconds: number): { hours: number; minutes: number } {
  const totalMinutes = Math.floor(Math.max(0, seconds) / 60);
  return { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 };
}

export function waitlistElapsedSeconds(createdAt: string, nowMs: number): number {
  const createdMs = Date.parse(createdAt);
  if (!Number.isFinite(createdMs)) {
    return 0;
  }
  return Math.max(0, Math.floor((nowMs - createdMs) / 1000));
}

export function isWaitlistOverdue(entry: HostBoardWaitlistEntry, nowMs: number): boolean {
  return waitlistElapsedSeconds(entry.createdAt, nowMs) > entry.quotedMax * 60;
}

export function sortWaitlist(
  entries: ReadonlyArray<HostBoardWaitlistEntry>,
  nowMs: number,
): HostBoardWaitlistEntry[] {
  return [...entries].sort((first, second) => {
    const waitDelta =
      waitlistElapsedSeconds(second.createdAt, nowMs) -
      waitlistElapsedSeconds(first.createdAt, nowMs);
    if (waitDelta !== 0) {
      return waitDelta;
    }
    if (second.partySize !== first.partySize) {
      return second.partySize - first.partySize;
    }
    return first.id.localeCompare(second.id);
  });
}

interface LocalSlot {
  hour: number;
  minute: number;
}

function localHourMinute(iso: string, timeZone: string): LocalSlot | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0") % 24;
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  return { hour, minute };
}

export interface ReservationSlotGroup {
  key: string;
  label: string;
  items: HostBoardReservation[];
}

/** Groups reservations by local 30-minute service slot (DESIGN 9.2 left rail). */
export function groupReservationSlots(
  reservations: ReadonlyArray<HostBoardReservation>,
  timeZone: string,
): ReservationSlotGroup[] {
  const groups = new Map<number, HostBoardReservation[]>();
  for (const reservation of reservations) {
    const local = localHourMinute(reservation.startAt, timeZone);
    const minutes = local ? Math.floor((local.hour * 60 + local.minute) / 30) * 30 : 0;
    const list = groups.get(minutes) ?? [];
    list.push(reservation);
    groups.set(minutes, list);
  }
  return [...groups.entries()]
    .sort(([first], [second]) => first - second)
    .map(([minutes, items]) => {
      const hour = Math.floor(minutes / 60) % 24;
      const minute = minutes % 60;
      const label = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
      return { key: String(minutes), label, items };
    });
}

function cloneSession(session: HostBoardSession | null): HostBoardSession | null {
  return session ? { ...session } : null;
}

function cloneReservation(reservation: HostBoardReservation | null): HostBoardReservation | null {
  return reservation
    ? { ...reservation, allergies: reservation.allergies.map((allergy) => ({ ...allergy })) }
    : null;
}

function cloneTable(table: HostBoardTable): HostBoardTable {
  return {
    ...table,
    session: cloneSession(table.session),
    reservation: cloneReservation(table.reservation),
    timer: table.timer ? { ...table.timer } : null,
  };
}

export function cloneBoard(board: HostBoardSnapshot): HostBoardSnapshot {
  return {
    ...board,
    venue: { ...board.venue },
    serviceWindow: { ...board.serviceWindow },
    floors: board.floors.map((floor) => ({
      ...floor,
      sections: floor.sections.map((section) => ({ ...section })),
      sectionBalances: floor.sectionBalances.map((balance) => ({
        ...balance,
        servers: balance.servers.map((server) => ({ ...server })),
      })),
      joins: floor.joins.map((join) => ({ ...join })),
      objects: floor.objects.map((object) => ({ ...object })),
      tables: floor.tables.map(cloneTable),
    })),
    reservations: board.reservations.map((reservation) => ({
      ...reservation,
      allergies: reservation.allergies.map((allergy) => ({ ...allergy })),
    })),
    waitlist: board.waitlist.map((entry) => ({
      ...entry,
      allergies: entry.allergies.map((allergy) => ({ ...allergy })),
    })),
    servers: board.servers.map((server) => ({ ...server })),
    summary: { ...board.summary },
    pacing: {
      ...board.pacing,
      slots: board.pacing.slots.map((slot) => ({ ...slot })),
    },
  };
}

function rebuildSectionBalances(
  floor: HostBoardFloor,
  reservations: HostBoardReservation[],
): HostBoardSectionBalance[] {
  return floor.sectionBalances.map((balance) => {
    const tables = floor.tables.filter((table) => table.sectionId === balance.id);
    const tableIds = new Set(tables.map((table) => table.id));
    return {
      ...balance,
      tables: tables.length,
      seats: tables.reduce((sum, table) => sum + table.seats, 0),
      openTables: tables.filter((table) => table.session !== null).length,
      openCovers: tables.reduce((sum, table) => sum + (table.session?.covers ?? 0), 0),
      reservedCovers: reservations
        .filter(
          (reservation) =>
            reservation.status === "confirmed" &&
            reservation.tableId !== null &&
            tableIds.has(reservation.tableId),
        )
        .reduce((sum, reservation) => sum + reservation.partySize, 0),
      availableTables: tables.filter((table) => isSeatable(table.status)).length,
    };
  });
}

function recomputeDerived(board: HostBoardSnapshot): HostBoardSnapshot {
  const floors = board.floors.map((floor) => ({
    ...floor,
    sectionBalances: rebuildSectionBalances(floor, board.reservations),
  }));
  const tables = floors.flatMap((floor) => floor.tables);
  const seated = tables.filter((table) => table.session !== null);
  return {
    ...board,
    floors,
    summary: {
      reservationCount: board.reservations.length,
      reservationCovers: board.reservations.reduce(
        (sum, reservation) => sum + reservation.partySize,
        0,
      ),
      waitlistCount: board.waitlist.length,
      waitlistCovers: board.waitlist.reduce((sum, entry) => sum + entry.partySize, 0),
      seatedTables: seated.length,
      seatedCovers: seated.reduce((sum, table) => sum + (table.session?.covers ?? 0), 0),
      availableTables: tables.filter((table) => isSeatable(table.status)).length,
      openChecksTotalCents: seated.reduce(
        (sum, table) => sum + (table.session?.checkTotalCents ?? 0),
        0,
      ),
      turnMin: board.summary.turnMin,
    },
  };
}

function findTable(
  board: HostBoardSnapshot,
  tableId: string,
): { table: HostBoardTable; floor: HostBoardFloor } | null {
  for (const floor of board.floors) {
    const table = floor.tables.find((candidate) => candidate.id === tableId);
    if (table) {
      return { table, floor };
    }
  }
  return null;
}

function findTableByLabel(board: HostBoardSnapshot, label: string | null): string | null {
  if (!label) {
    return null;
  }
  for (const floor of board.floors) {
    const table = floor.tables.find((candidate) => candidate.label === label);
    if (table) {
      return table.id;
    }
  }
  return null;
}

export interface OptimisticSeatInput {
  tableId: string;
  covers: number;
  serverId?: string | null;
  reservationId?: string | null;
  waitlistEntryId?: string | null;
  nowIso?: string;
}

export function applyOptimisticSeat(
  board: HostBoardSnapshot,
  input: OptimisticSeatInput,
): HostBoardSnapshot {
  const next = cloneBoard(board);
  const found = findTable(next, input.tableId);
  if (!found || !isSeatable(found.table.status)) {
    return next;
  }
  const reservation = input.reservationId
    ? (next.reservations.find((entry) => entry.id === input.reservationId) ?? null)
    : null;
  const waitlistEntry = input.waitlistEntryId
    ? (next.waitlist.find((entry) => entry.id === input.waitlistEntryId) ?? null)
    : null;
  const server =
    input.serverId !== undefined && input.serverId !== null
      ? (next.servers.find((candidate) => candidate.id === input.serverId) ?? null)
      : null;
  const nowIso = input.nowIso ?? next.serverTime;
  const table = found.table;
  const session: HostBoardSession = {
    id: `optimistic_${table.id}`,
    covers: input.covers,
    serverId: server?.id ?? input.serverId ?? null,
    serverName: server?.name ?? null,
    serverInitials: server?.initials ?? null,
    guestId: reservation?.guestId ?? waitlistEntry?.guestId ?? null,
    guestName: reservation?.guestName ?? waitlistEntry?.guestName ?? null,
    openedAt: nowIso,
    status: "open",
    targetTurnMin: DEFAULT_TURN_MIN,
    orderId: null,
    checkId: null,
    checkTotalCents: 0,
  };
  table.status = "seated";
  table.dbStatus = "seated";
  table.session = session;
  table.timer = {
    elapsedSeconds: 0,
    targetMin: DEFAULT_TURN_MIN,
    tone: "normal",
  };
  table.blockReason = null;
  if (reservation) {
    reservation.status = "seated";
    reservation.tableId = table.id;
    reservation.tableLabel = table.label;
    reservation.seatedAt = nowIso;
    table.reservation = cloneReservation(reservation);
  } else if (table.reservation && table.reservation.status === "confirmed") {
    table.reservation = null;
  }
  if (waitlistEntry) {
    next.waitlist = next.waitlist.filter((entry) => entry.id !== waitlistEntry.id);
  }
  return recomputeDerived(next);
}

export function applyOptimisticTransfer(
  board: HostBoardSnapshot,
  fromTableId: string,
  toTableId: string,
): HostBoardSnapshot {
  const next = cloneBoard(board);
  const source = findTable(next, fromTableId);
  const target = findTable(next, toTableId);
  if (!source || !target || !source.table.session || source.table.id === target.table.id) {
    return next;
  }
  if (!isSeatable(target.table.status)) {
    return next;
  }
  const movingSession = source.table.session;
  const movingTimer = source.table.timer;
  target.table.session = movingSession;
  target.table.timer = movingTimer;
  target.table.status = "seated";
  target.table.dbStatus = "seated";
  target.table.blockReason = null;
  source.table.session = null;
  source.table.timer = null;
  source.table.status = "dirty";
  source.table.dbStatus = "dirty";
  source.table.reservation = null;

  for (const reservation of next.reservations) {
    if (reservation.tableId === fromTableId && reservation.status === "seated") {
      reservation.tableId = target.table.id;
      reservation.tableLabel = target.table.label;
      target.table.reservation = cloneReservation(reservation);
    }
  }
  return recomputeDerived(next);
}

export function applyOptimisticMerge(
  board: HostBoardSnapshot,
  sourceTableId: string,
  targetTableId: string,
): HostBoardSnapshot {
  const next = cloneBoard(board);
  const source = findTable(next, sourceTableId);
  const target = findTable(next, targetTableId);
  if (
    !source ||
    !target ||
    !source.table.session ||
    !target.table.session ||
    source.table.id === target.table.id
  ) {
    return next;
  }
  const sourceSession = source.table.session;
  const targetSession = target.table.session;
  targetSession.covers += sourceSession.covers;
  if (!targetSession.guestId) {
    targetSession.guestId = sourceSession.guestId;
    targetSession.guestName = sourceSession.guestName;
  }
  if (!targetSession.serverId) {
    targetSession.serverId = sourceSession.serverId;
    targetSession.serverName = sourceSession.serverName;
    targetSession.serverInitials = sourceSession.serverInitials;
  }
  targetSession.checkTotalCents += sourceSession.checkTotalCents;
  target.table.status = "seated";
  target.table.dbStatus = "seated";
  target.table.session = targetSession;
  source.table.session = null;
  source.table.timer = null;
  source.table.status = "dirty";
  source.table.dbStatus = "dirty";
  source.table.reservation = null;

  for (const reservation of next.reservations) {
    if (reservation.tableId === sourceTableId && reservation.status === "seated") {
      reservation.tableId = target.table.id;
      reservation.tableLabel = target.table.label;
      target.table.reservation = cloneReservation(reservation);
    }
  }
  return recomputeDerived(next);
}

export function applyOptimisticBlock(
  board: HostBoardSnapshot,
  tableId: string,
  blocked: boolean,
  reason: string | null = null,
): HostBoardSnapshot {
  const next = cloneBoard(board);
  const found = findTable(next, tableId);
  if (!found) {
    return next;
  }
  if (blocked) {
    if (found.table.session) {
      return next;
    }
    found.table.status = "blocked";
    found.table.dbStatus = "blocked";
    found.table.blockReason = reason;
  } else {
    if (found.table.status !== "blocked") {
      return next;
    }
    found.table.status = "available";
    found.table.dbStatus = "available";
    found.table.blockReason = null;
  }
  return recomputeDerived(next);
}

export function liveSnapshotTimers(board: HostBoardSnapshot, nowMs: number): HostBoardSnapshot {
  return {
    ...board,
    floors: board.floors.map((floor) => ({
      ...floor,
      tables: floor.tables.map((table) => ({
        ...table,
        timer: liveTimer(table.timer, table.session?.openedAt ?? null, nowMs),
      })),
    })),
  };
}

export function tableOptionIdByLabel(
  board: HostBoardSnapshot,
  label: string | null,
): string | null {
  return findTableByLabel(board, label);
}
