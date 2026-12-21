/**
 * Pure reservation engine helpers shared by the API service and unit tests
 * (`pnpm test -- reservations`): venue-timezone parsing with DST rejection,
 * service windows, turn times, availability with table combos/pacing/section
 * load, no-show grace/undo rules, waitlist quotes/suggestions, and contact
 * normalization for duplicate guest detection.
 */

export type ReservationService = "dinner" | "brunch";

export const RESERVATION_SERVICES: ReadonlyArray<ReservationService> = ["dinner", "brunch"];
export const SLOT_MINUTES = 15;
export const GRACE_PERIOD_MINUTES = 15;
export const NO_SHOW_UNDO_MINUTES = 5;
export const LARGE_PARTY_MIN = 8;
export const LARGE_PARTY_SERVICE_CHARGE_BPS = 1800;
export const REMINDER_WINDOW_HOURS = 24;
export const ACTIVE_RESERVATION_STATUSES = ["pending", "confirmed", "seated"] as const;
export const RESERVATION_STATUSES = [
  "pending",
  "confirmed",
  "seated",
  "completed",
  "no_show",
  "cancelled",
] as const;
export const RESERVATION_SOURCES = ["web", "phone", "walk_in", "google", "partner"] as const;

export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];
export type ReservationSource = (typeof RESERVATION_SOURCES)[number];

export interface ServiceWindow {
  service: ReservationService;
  startMinute: number;
  endMinute: number;
  lastSeatingMinute: number;
  slotMinutes: number;
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function zonedParts(date: Date, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = formatter.formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour") % 24,
    minute: read("minute"),
    second: read("second"),
  };
}

function offsetMs(date: Date, timeZone: string): number {
  const parts = zonedParts(date, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

export function isValidDateIso(value: string): boolean {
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

export function isValidTimeHHMM(value: string): boolean {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
}

export function addDaysIso(dateIso: string, days: number): string {
  const [year, month, day] = dateIso.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** 0 = Sunday, 1 = Monday, ... 6 = Saturday. */
export function weekdayForDateIso(dateIso: string): number {
  return new Date(`${dateIso}T00:00:00.000Z`).getUTCDay();
}

export function localDateIso(date: Date, timeZone: string): string {
  const parts = zonedParts(date, timeZone);
  return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}-${String(
    parts.day,
  ).padStart(2, "0")}`;
}

export function localMinutesOfDay(date: Date, timeZone: string): number {
  const parts = zonedParts(date, timeZone);
  return parts.hour * 60 + parts.minute;
}

export function localTimeHHMM(date: Date, timeZone: string): string {
  return minutesToHHMM(localMinutesOfDay(date, timeZone));
}

export function formatLocalTime(date: Date, timeZone: string): string {
  return localTimeHHMM(date, timeZone);
}

/**
 * Converts a venue-local date + HH:MM into a UTC instant. Returns null for
 * invalid dates and nonexistent DST wall times (for example 02:30 on
 * 2027-03-14 in America/Toronto).
 */
export function parseVenueLocalDateTime(
  dateIso: string,
  timeHHMM: string,
  timeZone: string,
): Date | null {
  if (!isValidDateIso(dateIso) || !isValidTimeHHMM(timeHHMM)) {
    return null;
  }
  const [year, month, day] = dateIso.split("-").map(Number) as [number, number, number];
  const [hour, minute] = timeHHMM.split(":").map(Number) as [number, number];
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const firstOffset = offsetMs(new Date(guess), timeZone);
  let candidateMs = guess - firstOffset;
  const secondOffset = offsetMs(new Date(candidateMs), timeZone);
  if (secondOffset !== firstOffset) {
    candidateMs = guess - secondOffset;
  }
  const candidate = new Date(candidateMs);
  const parts = zonedParts(candidate, timeZone);
  if (
    parts.year !== year ||
    parts.month !== month ||
    parts.day !== day ||
    parts.hour !== hour ||
    parts.minute !== minute
  ) {
    return null;
  }
  return candidate;
}

/**
 * Venue service windows: dinner Tue-Sun 17:00-22:00 (last seating 21:45),
 * brunch Sat-Sun 10:00-14:00 (last seating 13:45), closed Monday.
 */
export function serviceWindowForDate(
  dateIso: string,
  service: ReservationService,
): ServiceWindow | null {
  if (!isValidDateIso(dateIso)) {
    return null;
  }
  const dow = weekdayForDateIso(dateIso);
  if (service === "brunch") {
    if (dow !== 0 && dow !== 6) {
      return null;
    }
    return {
      service,
      startMinute: 10 * 60,
      endMinute: 14 * 60,
      lastSeatingMinute: 13 * 60 + 45,
      slotMinutes: SLOT_MINUTES,
    };
  }
  if (dow === 1) {
    return null;
  }
  return {
    service,
    startMinute: 17 * 60,
    endMinute: 22 * 60,
    lastSeatingMinute: 21 * 60 + 45,
    slotMinutes: SLOT_MINUTES,
  };
}

export function serviceForLocalMinutes(minutes: number): ReservationService | null {
  if (minutes >= 10 * 60 && minutes < 14 * 60) {
    return "brunch";
  }
  if (minutes >= 17 * 60 && minutes < 22 * 60) {
    return "dinner";
  }
  return null;
}

export function slotTimesForWindow(window: ServiceWindow): number[] {
  const times: number[] = [];
  for (
    let minute = window.startMinute;
    minute <= window.lastSeatingMinute;
    minute += window.slotMinutes
  ) {
    times.push(minute);
  }
  return times;
}

export function minutesToHHMM(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** Turn-time forecast: 2-top 80 min, 3-4 top 105 min, 5+ top 130 min. */
export function turnTimeForParty(partySize: number): number {
  if (partySize <= 2) {
    return 80;
  }
  if (partySize <= 4) {
    return 105;
  }
  return 130;
}

/** Patio season is May 1 - October 15; Terrasse/Patio floors are closed otherwise. */
export function isPatioClosed(dateIso: string, floorName: string): boolean {
  const normalized = floorName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (!normalized.includes("terrasse") && !normalized.includes("patio")) {
    return false;
  }
  const [, month, day] = dateIso.split("-").map(Number) as [number, number, number];
  if (month < 5 || month > 10) {
    return true;
  }
  if (month === 5 && day < 1) {
    return true;
  }
  if (month === 10 && day > 15) {
    return true;
  }
  return false;
}

/** UTC boundaries for a venue-local calendar day (DST-safe because it uses local midnight). */
export function venueDayBounds(
  dateIso: string,
  timeZone: string,
): { start: Date; end: Date } | null {
  const start = parseVenueLocalDateTime(dateIso, "00:00", timeZone);
  const end = parseVenueLocalDateTime(addDaysIso(dateIso, 1), "00:00", timeZone);
  if (!start || !end) {
    return null;
  }
  return { start, end };
}

/** Rounds an instant down to the nearest 15-minute slot (timezone offsets are 15-min multiples). */
export function snapToQuarterHour(date: Date, _timeZone: string): Date {
  const step = SLOT_MINUTES * 60_000;
  return new Date(Math.floor(date.getTime() / step) * step);
}

export function normalizeReservationSource(value: string): ReservationSource | null {
  const normalized = value.trim().toLowerCase().replaceAll("-", "_").replaceAll(" ", "_");
  if (normalized === "walkin" || normalized === "walk_in") {
    return "walk_in";
  }
  return (RESERVATION_SOURCES as ReadonlyArray<string>).includes(normalized)
    ? (normalized as ReservationSource)
    : null;
}

/**
 * Normalizes North American phone numbers to E.164 (`(514) 555-0101` and
 * `5145550101` both become `+15145550101`). Returns null for invalid input.
 */
export function normalizePhone(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 10) {
    return `+1${digits}`;
  }
  if (digits.length === 11 && digits.startsWith("1")) {
    return `+${digits}`;
  }
  if (digits.length >= 8 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

/** Last ten digits used for comparing legacy formatted numbers in the database. */
export function phoneMatchDigits(value: string | null | undefined): string {
  if (!value) {
    return "";
  }
  const digits = value.replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function normalizeEmail(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) || normalized.length > 254) {
    return null;
  }
  return normalized;
}

export function noShowGraceEndsAt(
  startAt: Date,
  graceMinutes: number = GRACE_PERIOD_MINUTES,
): Date {
  return new Date(startAt.getTime() + graceMinutes * 60_000);
}

/** No-show is allowed only after the 15-minute grace period unless a manager overrides. */
export function canMarkNoShow(
  startAt: Date,
  now: Date,
  override = false,
  graceMinutes: number = GRACE_PERIOD_MINUTES,
): boolean {
  if (override) {
    return true;
  }
  return now.getTime() >= noShowGraceEndsAt(startAt, graceMinutes).getTime();
}

export function noShowUndoEndsAt(noShowAt: Date): Date {
  return new Date(noShowAt.getTime() + NO_SHOW_UNDO_MINUTES * 60_000);
}

/** No-show can be undone for five minutes after it was applied. */
export function canUndoNoShow(
  noShowAt: Date,
  now: Date,
  undoMinutes: number = NO_SHOW_UNDO_MINUTES,
): boolean {
  return now.getTime() <= noShowAt.getTime() + undoMinutes * 60_000;
}

export function waitlistElapsedMinutes(createdAt: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - createdAt.getTime()) / 60_000));
}

export function isWaitlistOverdue(
  entry: { createdAt: Date; quotedMax: number },
  now: Date,
): boolean {
  return waitlistElapsedMinutes(entry.createdAt, now) > entry.quotedMax;
}

export function computeRate(numerator: number, denominator: number): number {
  if (denominator <= 0) {
    return 0;
  }
  return Math.round((numerator / denominator) * 10_000) / 10_000;
}

export interface AvailabilityTable {
  id: string;
  label: string;
  seats: number;
  shape: string;
  floorId: string;
  floorName: string;
  sectionId: string;
  sectionCode: string;
  status: string;
}

export interface AvailabilityJoin {
  tableAId: string;
  tableBId: string;
}

export interface AvailabilityReservation {
  id: string;
  startAt: string;
  durationMin: number;
  partySize: number;
  status: string;
  tableId: string | null;
  tableIds?: ReadonlyArray<string>;
}

export interface PacingRuleInput {
  dayOfWeek: number | null;
  service: string;
  startMinute: number;
  endMinute: number;
  slotMinutes: number;
  maxCovers: number;
}

export interface AvailabilityOption {
  tableIds: string[];
  labels: string[];
  sectionIds: string[];
  sectionCodes: string[];
  totalSeats: number;
  sectionLoad: number;
  combination: boolean;
}

export interface AvailabilitySlot {
  time: string;
  startAt: string;
  options: AvailabilityOption[];
}

export interface ReservationAvailabilityInput {
  dateIso: string;
  timeZone: string;
  service: ReservationService;
  partySize: number;
  tables: ReadonlyArray<AvailabilityTable>;
  joins: ReadonlyArray<AvailabilityJoin>;
  reservations: ReadonlyArray<AvailabilityReservation>;
  pacingRules: ReadonlyArray<PacingRuleInput>;
  defaultPacingMaxCovers?: number;
  notBefore?: Date;
  excludeReservationId?: string;
}

export interface ReservationAvailabilityResult {
  service: ReservationService;
  closed: boolean;
  dayOfWeek: number;
  turnMin: number;
  window: Omit<ServiceWindow, "service"> | null;
  allTimes: string[];
  slots: AvailabilitySlot[];
  unavailableTimes: string[];
  defaultPacingMaxCovers: number;
}

function tableIdsForReservation(reservation: AvailabilityReservation): string[] {
  const ids = new Set<string>();
  if (reservation.tableId) {
    ids.add(reservation.tableId);
  }
  for (const id of reservation.tableIds ?? []) {
    ids.add(id);
  }
  return [...ids];
}

function isActiveStatus(status: string): boolean {
  return (ACTIVE_RESERVATION_STATUSES as ReadonlyArray<string>).includes(status);
}

export function activePacingMaxCovers(
  rules: ReadonlyArray<PacingRuleInput>,
  dayOfWeek: number,
  service: ReservationService,
  slotMinute: number,
  defaultMax: number,
): number {
  const matching = rules.filter(
    (rule) =>
      (rule.dayOfWeek === null || rule.dayOfWeek === dayOfWeek) &&
      (rule.service === service || rule.service === "all") &&
      slotMinute >= rule.startMinute &&
      slotMinute < rule.endMinute,
  );
  if (matching.length === 0) {
    return defaultMax;
  }
  return Math.min(...matching.map((rule) => rule.maxCovers));
}

/** Returns active reservations that overlap [startAt, startAt + durationMin). */
export function overlappingReservations(
  reservations: ReadonlyArray<AvailabilityReservation>,
  startAt: Date,
  durationMin: number,
  excludeReservationId?: string,
): AvailabilityReservation[] {
  const startMs = startAt.getTime();
  const endMs = startMs + durationMin * 60_000;
  return reservations.filter((reservation) => {
    if (!isActiveStatus(reservation.status)) {
      return false;
    }
    if (excludeReservationId && reservation.id === excludeReservationId) {
      return false;
    }
    const reservationStart = Date.parse(reservation.startAt);
    if (!Number.isFinite(reservationStart)) {
      return false;
    }
    const reservationEnd = reservationStart + reservation.durationMin * 60_000;
    return reservationStart < endMs && reservationEnd > startMs;
  });
}

export function tableHasConflict(
  reservations: ReadonlyArray<AvailabilityReservation>,
  tableIds: ReadonlyArray<string>,
  startAt: Date,
  durationMin: number,
  excludeReservationId?: string,
): boolean {
  const targets = new Set(tableIds);
  return overlappingReservations(reservations, startAt, durationMin, excludeReservationId).some(
    (reservation) => tableIdsForReservation(reservation).some((id) => targets.has(id)),
  );
}

/** Party-of-2 rule: only 2-tops, high-tops, bar counters, or B-prefixed tables. */
export function isSingleTableEligible(table: AvailabilityTable, partySize: number): boolean {
  if (table.seats < partySize) {
    return false;
  }
  if (partySize <= 2) {
    const shape = table.shape.toLowerCase();
    const label = table.label.toLowerCase();
    return (
      table.seats <= 2 ||
      shape === "high-top" ||
      shape === "bar" ||
      label.startsWith("b") ||
      label.includes("comptoir")
    );
  }
  return true;
}

export function bookedCoversAtSlot(
  reservations: ReadonlyArray<AvailabilityReservation>,
  dateIso: string,
  timeZone: string,
  slotMinute: number,
  excludeReservationId?: string,
): number {
  return coversAtSlot(reservations, dateIso, timeZone, slotMinute, excludeReservationId);
}

function coversAtSlot(
  reservations: ReadonlyArray<AvailabilityReservation>,
  dateIso: string,
  timeZone: string,
  slotMinute: number,
  excludeReservationId?: string,
): number {
  let covers = 0;
  for (const reservation of reservations) {
    if (!isActiveStatus(reservation.status)) {
      continue;
    }
    if (excludeReservationId && reservation.id === excludeReservationId) {
      continue;
    }
    const start = new Date(reservation.startAt);
    if (Number.isNaN(start.getTime()) || localDateIso(start, timeZone) !== dateIso) {
      continue;
    }
    const bucket = Math.floor(localMinutesOfDay(start, timeZone) / SLOT_MINUTES) * SLOT_MINUTES;
    if (bucket === slotMinute) {
      covers += reservation.partySize;
    }
  }
  return covers;
}

export function computeReservationAvailability(
  input: ReservationAvailabilityInput,
): ReservationAvailabilityResult {
  if (!Number.isInteger(input.partySize) || input.partySize < 1) {
    throw new RangeError("partySize must be a positive integer");
  }
  const dayOfWeek = weekdayForDateIso(input.dateIso);
  const window = serviceWindowForDate(input.dateIso, input.service);
  const turnMin = turnTimeForParty(input.partySize);
  const usableTables = input.tables.filter(
    (table) =>
      table.status !== "blocked" &&
      !isPatioClosed(input.dateIso, table.floorName) &&
      table.seats > 0,
  );
  const totalSeats = usableTables.reduce((sum, table) => sum + table.seats, 0);
  const defaultPacingMaxCovers =
    input.defaultPacingMaxCovers ?? Math.max(12, Math.round(totalSeats * 0.6));

  if (!window) {
    return {
      service: input.service,
      closed: true,
      dayOfWeek,
      turnMin,
      window: null,
      allTimes: [],
      slots: [],
      unavailableTimes: [],
      defaultPacingMaxCovers,
    };
  }

  const windowInfo = {
    startMinute: window.startMinute,
    endMinute: window.endMinute,
    lastSeatingMinute: window.lastSeatingMinute,
    slotMinutes: window.slotMinutes,
  };
  const slotMinutes = slotTimesForWindow(window);
  const allTimes = slotMinutes.map(minutesToHHMM);
  const slots: AvailabilitySlot[] = [];
  const unavailableTimes: string[] = [];
  const tableById = new Map(usableTables.map((table) => [table.id, table]));
  const eligibleSingles = usableTables.filter((table) =>
    isSingleTableEligible(table, input.partySize),
  );
  const singleCapacity = eligibleSingles.reduce((max, table) => Math.max(max, table.seats), 0);
  const joins = input.joins.filter((join) => join.tableAId !== join.tableBId);

  for (const minute of slotMinutes) {
    const time = minutesToHHMM(minute);
    const startAt = parseVenueLocalDateTime(input.dateIso, time, input.timeZone);
    if (!startAt) {
      unavailableTimes.push(time);
      continue;
    }
    if (input.notBefore && startAt.getTime() < input.notBefore.getTime()) {
      unavailableTimes.push(time);
      continue;
    }
    const maxCovers = activePacingMaxCovers(
      input.pacingRules,
      dayOfWeek,
      input.service,
      minute,
      defaultPacingMaxCovers,
    );
    const existingCovers = coversAtSlot(
      input.reservations,
      input.dateIso,
      input.timeZone,
      minute,
      input.excludeReservationId,
    );
    if (existingCovers + input.partySize > maxCovers) {
      unavailableTimes.push(time);
      continue;
    }

    const overlapping = overlappingReservations(
      input.reservations,
      startAt,
      turnMin,
      input.excludeReservationId,
    );
    const occupied = new Set<string>();
    for (const reservation of overlapping) {
      for (const id of tableIdsForReservation(reservation)) {
        occupied.add(id);
      }
    }
    const sectionLoads = new Map<string, number>();
    for (const reservation of overlapping) {
      for (const id of tableIdsForReservation(reservation)) {
        const table = tableById.get(id);
        if (table) {
          sectionLoads.set(
            table.sectionId,
            (sectionLoads.get(table.sectionId) ?? 0) + reservation.partySize,
          );
        }
      }
    }

    const options: AvailabilityOption[] = [];
    for (const table of eligibleSingles) {
      if (occupied.has(table.id)) {
        continue;
      }
      options.push({
        tableIds: [table.id],
        labels: [table.label],
        sectionIds: [table.sectionId],
        sectionCodes: [table.sectionCode],
        totalSeats: table.seats,
        sectionLoad: sectionLoads.get(table.sectionId) ?? 0,
        combination: false,
      });
    }
    const wantsCombo = input.partySize >= 4 || singleCapacity < input.partySize;
    if (wantsCombo) {
      const seenPairs = new Set<string>();
      for (const join of joins) {
        const first = tableById.get(join.tableAId);
        const second = tableById.get(join.tableBId);
        if (!first || !second) {
          continue;
        }
        if (occupied.has(first.id) || occupied.has(second.id)) {
          continue;
        }
        if (first.seats + second.seats < input.partySize) {
          continue;
        }
        const pairKey = [first.id, second.id].sort().join("|");
        if (seenPairs.has(pairKey)) {
          continue;
        }
        seenPairs.add(pairKey);
        const pair = [first, second].sort((a, b) => a.label.localeCompare(b.label));
        options.push({
          tableIds: pair.map((table) => table.id),
          labels: pair.map((table) => table.label),
          sectionIds: [...new Set(pair.map((table) => table.sectionId))],
          sectionCodes: [...new Set(pair.map((table) => table.sectionCode))],
          totalSeats: first.seats + second.seats,
          sectionLoad: Math.max(
            sectionLoads.get(first.sectionId) ?? 0,
            sectionLoads.get(second.sectionId) ?? 0,
          ),
          combination: true,
        });
      }
    }
    options.sort((a, b) => {
      if (a.combination !== b.combination) {
        return a.combination ? 1 : -1;
      }
      if (a.totalSeats !== b.totalSeats) {
        return a.totalSeats - b.totalSeats;
      }
      if (a.sectionLoad !== b.sectionLoad) {
        return a.sectionLoad - b.sectionLoad;
      }
      return a.labels.join(" ").localeCompare(b.labels.join(" "));
    });
    if (options.length === 0) {
      unavailableTimes.push(time);
      continue;
    }
    slots.push({
      time,
      startAt: startAt.toISOString(),
      options: options.slice(0, 8),
    });
  }

  return {
    service: input.service,
    closed: false,
    dayOfWeek,
    turnMin,
    window: windowInfo,
    allTimes,
    slots,
    unavailableTimes,
    defaultPacingMaxCovers,
  };
}

function percentile(sorted: ReadonlyArray<number>, ratio: number): number {
  if (sorted.length === 0) {
    return 0;
  }
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1));
  return sorted[index] ?? sorted[sorted.length - 1] ?? 0;
}

/**
 * Wait quote as a p50-p80 range (never a single number). Uses recent actual
 * waits for a similar party size when available, otherwise a deterministic
 * party-size baseline, and shifts slightly for parties already waiting ahead.
 */
export function computeWaitQuote(input: {
  samples: ReadonlyArray<number>;
  partySize: number;
  waitingAhead?: number;
}): { quotedMin: number; quotedMax: number } {
  const round5 = (value: number): number => Math.max(5, Math.round(value / 5) * 5);
  const shift = Math.ceil(Math.max(0, input.waitingAhead ?? 0) * 1.5);
  let p50: number;
  let p80: number;
  if (input.samples.length >= 2) {
    const sorted = [...input.samples].filter((value) => value > 0).sort((a, b) => a - b);
    p50 = percentile(sorted, 0.5);
    p80 = percentile(sorted, 0.8);
  } else {
    p50 = 10 + input.partySize * 4;
    p80 = p50 + 10;
  }
  const quotedMin = round5(p50 + shift);
  let quotedMax = round5(p80 + shift);
  if (quotedMax < quotedMin + 5) {
    quotedMax = quotedMin + 5;
  }
  return { quotedMin, quotedMax };
}

export interface WaitlistSuggestionEntry {
  id: string;
  partySize: number;
  createdAt: Date;
  quotedMax?: number;
}

export interface WaitlistSuggestionTable {
  id: string;
  label: string;
  seats: number;
}

export interface WaitlistSuggestion {
  entryId: string;
  partySize: number;
  tableId: string;
  tableLabel: string;
  tableSeats: number;
  waitMin: number;
  overdue: boolean;
}

/**
 * Smart seat suggestions: longest-waiting parties first, smallest free table
 * that fits each party, never inventing a suggestion when no table fits.
 */
export function computeWaitlistSuggestions(input: {
  entries: ReadonlyArray<WaitlistSuggestionEntry>;
  freeTables: ReadonlyArray<WaitlistSuggestionTable>;
  now: Date;
}): WaitlistSuggestion[] {
  const entries = [...input.entries].sort((a, b) => {
    const waitDiff = a.createdAt.getTime() - b.createdAt.getTime();
    if (waitDiff !== 0) {
      return waitDiff;
    }
    return b.partySize - a.partySize;
  });
  const tables = [...input.freeTables].sort((a, b) => {
    if (a.seats !== b.seats) {
      return a.seats - b.seats;
    }
    return a.label.localeCompare(b.label);
  });
  const usedTables = new Set<string>();
  const suggestions: WaitlistSuggestion[] = [];
  for (const entry of entries) {
    const fit = tables.find((table) => !usedTables.has(table.id) && table.seats >= entry.partySize);
    if (!fit) {
      continue;
    }
    usedTables.add(fit.id);
    const waitMin = waitlistElapsedMinutes(entry.createdAt, input.now);
    suggestions.push({
      entryId: entry.id,
      partySize: entry.partySize,
      tableId: fit.id,
      tableLabel: fit.label,
      tableSeats: fit.seats,
      waitMin,
      overdue: entry.quotedMax !== undefined && waitMin > entry.quotedMax,
    });
  }
  return suggestions;
}
