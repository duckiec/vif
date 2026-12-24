import type { OrderCourse } from "./ordering.js";

/**
 * Pure kitchen display rules shared by the KDS API and browser pass
 * (`pnpm test -- kds`): station routing, ticket aging thresholds, new/critical
 * chime detection, and all-day ticket summaries.
 */

export const KDS_STATIONS = [
  "garde-manger",
  "chaud",
  "grill",
  "patisserie",
  "bar",
  "pass",
] as const;
export type KdsStation = (typeof KDS_STATIONS)[number];

export const KDS_WARNING_MINUTES = 8;
export const KDS_CRITICAL_MINUTES = 15;
export const KDS_WARNING_SECONDS = KDS_WARNING_MINUTES * 60;
export const KDS_CRITICAL_SECONDS = KDS_CRITICAL_MINUTES * 60;
export const KDS_MAX_VISIBLE_TICKETS = 12;
export const KDS_NEW_TICKET_ANIMATION_MS = 180;

export type KdsAgingTone = "fresh" | "warning" | "critical";

export interface KdsAgingOptions {
  warningMinutes?: number;
  criticalMinutes?: number;
}

export interface KdsTicketAge {
  elapsedSeconds: number;
  elapsedLabel: string;
  tone: KdsAgingTone;
  warning: boolean;
  critical: boolean;
  late: boolean;
}

function normalizeToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[_\s]+/g, "-");
}

/**
 * Maps station names (seed names, aliases, or English labels) onto the six
 * canonical KDS station keys. Unknown names return null so callers can fall
 * back to course/kind routing.
 */
export function canonicalKdsStation(value: string | null | undefined): KdsStation | null {
  if (!value) {
    return null;
  }
  const token = normalizeToken(value);
  if (!token) {
    return null;
  }
  if (token.includes("garde") || token === "cold" || token === "froid") {
    return "garde-manger";
  }
  if (token.includes("grill")) {
    return "grill";
  }
  if (token.includes("chaud") || token === "hot" || token === "kitchen" || token === "cuisine") {
    return "chaud";
  }
  if (token.includes("patiss") || token === "pastry" || token === "dessert") {
    return "patisserie";
  }
  if (
    token.includes("bar") ||
    token === "drink" ||
    token === "drinks" ||
    token === "beverage" ||
    token === "boisson"
  ) {
    return "bar";
  }
  if (token === "pass" || token === "expo") {
    return "pass";
  }
  return null;
}

/** Course/kind fallback when an item has no explicit known station. */
export function fallbackKdsStation(
  course: OrderCourse | string | null | undefined,
  kind?: string | null,
): KdsStation {
  const normalizedKind = kind ? normalizeToken(kind) : "";
  if (course === "drink" || /beverage|cocktail|beer|wine|drink|boisson/.test(normalizedKind)) {
    return "bar";
  }
  if (course === "dessert" || /pastry|dessert/.test(normalizedKind)) {
    return "patisserie";
  }
  if (course === "starter") {
    return "garde-manger";
  }
  return "chaud";
}

/**
 * Route an order item to a KDS station: explicit station names win, then
 * course/kind fallback (cold starters → garde-manger, hot mains → chaud,
 * drinks → bar, desserts → pâtisserie).
 */
export function resolveKdsStation(input: {
  stationName?: string | null;
  course?: OrderCourse | string | null;
  kind?: string | null;
}): KdsStation {
  return (
    canonicalKdsStation(input.stationName) ??
    fallbackKdsStation(input.course ?? "main", input.kind ?? null)
  );
}

/** Formats elapsed seconds as mm:ss (minutes may grow beyond two digits). */
export function formatKdsElapsed(elapsedSeconds: number): string {
  const safe = Number.isFinite(elapsedSeconds) ? Math.max(0, Math.floor(elapsedSeconds)) : 0;
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function kdsTicketAge(
  firedAt: string | number | Date,
  nowMs: number,
  options: KdsAgingOptions = {},
): KdsTicketAge {
  const warningSeconds = (options.warningMinutes ?? KDS_WARNING_MINUTES) * 60;
  const criticalSeconds = (options.criticalMinutes ?? KDS_CRITICAL_MINUTES) * 60;
  const firedMs =
    firedAt instanceof Date
      ? firedAt.getTime()
      : typeof firedAt === "number"
        ? firedAt
        : Date.parse(firedAt);
  const elapsedSeconds =
    Number.isFinite(firedMs) && Number.isFinite(nowMs)
      ? Math.max(0, Math.floor((nowMs - firedMs) / 1000))
      : 0;
  const critical = elapsedSeconds >= criticalSeconds;
  const warning = elapsedSeconds >= warningSeconds;
  const tone: KdsAgingTone = critical ? "critical" : warning ? "warning" : "fresh";
  return {
    elapsedSeconds,
    elapsedLabel: formatKdsElapsed(elapsedSeconds),
    tone,
    warning,
    critical,
    late: warning,
  };
}

export interface KdsChimeTicket {
  id: string;
  firedAt: string | number | Date;
}

export interface KdsChimeEvent {
  ticketId: string;
  kind: "new" | "critical";
}

/**
 * Diffs ticket age tones between snapshots: newly seen tickets ring once as
 * `new`, and a ticket crossing into critical rings once (`critical`). The
 * caller keeps the returned tones for the next diff so chimes never repeat.
 */
export function kdsChimeEvents(
  previousTones: Readonly<Record<string, KdsAgingTone>>,
  tickets: ReadonlyArray<KdsChimeTicket>,
  nowMs: number,
  options: KdsAgingOptions = {},
): { events: KdsChimeEvent[]; tones: Record<string, KdsAgingTone> } {
  const events: KdsChimeEvent[] = [];
  const tones: Record<string, KdsAgingTone> = {};
  for (const ticket of tickets) {
    const tone = kdsTicketAge(ticket.firedAt, nowMs, options).tone;
    tones[ticket.id] = tone;
    const previous = previousTones[ticket.id];
    if (previous === undefined) {
      events.push({ ticketId: ticket.id, kind: "new" });
      continue;
    }
    if (previous !== "critical" && tone === "critical") {
      events.push({ ticketId: ticket.id, kind: "critical" });
    }
  }
  return { events, tones };
}

export interface KdsAllDayTicketItem {
  menuItemId: string;
  nameFr: string;
  nameEn: string;
  qty: number;
}

export interface KdsAllDayTicket {
  firedAt: string | number | Date;
  items: ReadonlyArray<KdsAllDayTicketItem>;
}

export interface KdsAllDayItemCount {
  menuItemId: string;
  nameFr: string;
  nameEn: string;
  qty: number;
}

export interface KdsAllDaySummary {
  items: KdsAllDayItemCount[];
  totalQty: number;
  activeTickets: number;
  lateTickets: number;
  criticalTickets: number;
}

/**
 * Aggregates active ticket quantities by menu item for the all-day bar and
 * counts late/critical tickets using the same aging thresholds as cards.
 */
export function summarizeKdsTickets(
  tickets: ReadonlyArray<KdsAllDayTicket>,
  nowMs: number,
  options: KdsAgingOptions = {},
): KdsAllDaySummary {
  const counts = new Map<string, KdsAllDayItemCount>();
  let totalQty = 0;
  let lateTickets = 0;
  let criticalTickets = 0;
  for (const ticket of tickets) {
    const age = kdsTicketAge(ticket.firedAt, nowMs, options);
    if (age.late) {
      lateTickets += 1;
    }
    if (age.critical) {
      criticalTickets += 1;
    }
    for (const item of ticket.items) {
      const qty = Number.isFinite(item.qty) ? Math.max(0, Math.floor(item.qty)) : 0;
      if (qty === 0) {
        continue;
      }
      totalQty += qty;
      const existing = counts.get(item.menuItemId);
      if (existing) {
        existing.qty += qty;
      } else {
        counts.set(item.menuItemId, {
          menuItemId: item.menuItemId,
          nameFr: item.nameFr,
          nameEn: item.nameEn,
          qty,
        });
      }
    }
  }
  const items = [...counts.values()].sort((a, b) => {
    if (b.qty !== a.qty) {
      return b.qty - a.qty;
    }
    if (a.nameFr !== b.nameFr) {
      return a.nameFr < b.nameFr ? -1 : 1;
    }
    return a.menuItemId < b.menuItemId ? -1 : a.menuItemId > b.menuItemId ? 1 : 0;
  });
  return {
    items,
    totalQty,
    activeTickets: tickets.length,
    lateTickets,
    criticalTickets,
  };
}
