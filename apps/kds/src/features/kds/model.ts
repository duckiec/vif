import {
  KDS_MAX_VISIBLE_TICKETS,
  KDS_STATIONS,
  type KdsAgingOptions,
  type KdsAllDaySummary,
  type KdsTicketAge,
  kdsTicketAge,
  summarizeKdsTickets,
} from "@vif/domain/kds";
import type { KdsFilters, KdsSnapshot, KdsTicket, KdsView } from "./types";

export const EXPO_COURSE_ORDER = ["starter", "main", "dessert", "drink"] as const;

export interface KdsLineView {
  filtered: KdsTicket[];
  visible: KdsTicket[];
  overflow: number;
  allDay: KdsAllDaySummary;
}

export interface ExpoStationStatus {
  station: string;
  status: "fired" | "ready";
  ticketIds: string[];
}

export interface ExpoCourseCard {
  orderId: string;
  tableId: string;
  tableLabel: string;
  covers: number;
  guestName: string | null;
  serverName: string | null;
  course: string;
  stations: ExpoStationStatus[];
  activeCount: number;
  late: boolean;
  critical: boolean;
  firedAt: string;
}

export interface ExpoColumn {
  course: string;
  cards: ExpoCourseCard[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asTicketList(value: unknown): KdsTicket[] {
  return Array.isArray(value) ? (value.filter(isRecord) as unknown as KdsTicket[]) : [];
}

export function filterKdsTickets(
  tickets: ReadonlyArray<KdsTicket>,
  filters: KdsFilters,
): KdsTicket[] {
  return tickets.filter((ticket) => {
    if (filters.station !== "all" && ticket.station !== filters.station) {
      return false;
    }
    if (filters.course !== "all" && ticket.course !== filters.course) {
      return false;
    }
    return true;
  });
}

/** Newest tickets enter at the left of the line grid. */
export function sortLineTickets(tickets: ReadonlyArray<KdsTicket>): KdsTicket[] {
  return [...tickets].sort((a, b) => {
    const timeDiff = Date.parse(b.firedAt) - Date.parse(a.firedAt);
    if (Number.isFinite(timeDiff) && timeDiff !== 0) {
      return timeDiff;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function lineTicketAge(
  ticket: Pick<KdsTicket, "firedAt">,
  nowMs: number,
  options: KdsAgingOptions = {},
): KdsTicketAge {
  return kdsTicketAge(ticket.firedAt, nowMs, options);
}

export function ticketsAllDay(
  tickets: ReadonlyArray<KdsTicket>,
  nowMs: number,
  options: KdsAgingOptions = {},
): KdsAllDaySummary {
  return summarizeKdsTickets(
    tickets.map((ticket) => ({
      firedAt: ticket.firedAt,
      items: ticket.items.map((item) => ({
        menuItemId: item.menuItemId,
        nameFr: item.nameFr,
        nameEn: item.nameEn,
        qty: item.qty,
      })),
    })),
    nowMs,
    options,
  );
}

export function buildLineView(
  snapshot: KdsSnapshot,
  filters: KdsFilters,
  nowMs: number,
  options: KdsAgingOptions = {},
): KdsLineView {
  const filtered = sortLineTickets(filterKdsTickets(snapshot.tickets, filters));
  return {
    filtered,
    visible: filtered.slice(0, KDS_MAX_VISIBLE_TICKETS),
    overflow: Math.max(0, filtered.length - KDS_MAX_VISIBLE_TICKETS),
    allDay: ticketsAllDay(filtered, nowMs, options),
  };
}

export function recallTickets(snapshot: KdsSnapshot): KdsTicket[] {
  return [...snapshot.bumped].sort((a, b) => {
    const timeDiff = Date.parse(b.bumpedAt ?? "") - Date.parse(a.bumpedAt ?? "");
    if (Number.isFinite(timeDiff) && timeDiff !== 0) {
      return timeDiff;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

function stationRank(station: string): number {
  const index = (KDS_STATIONS as ReadonlyArray<string>).indexOf(station);
  return index === -1 ? KDS_STATIONS.length : index;
}

/**
 * Expo groups active tickets into table cards under each course column. A
 * station that already bumped its ticket stays visible as "ready" while any
 * other station for the same table/course is still cooking. Late table cards
 * sort first (pinned left within the column).
 */
export function buildExpoColumns(
  snapshot: KdsSnapshot,
  courseFilter: string,
  nowMs: number,
  options: KdsAgingOptions = {},
): ExpoColumn[] {
  const active = snapshot.tickets.filter(
    (ticket) => courseFilter === "all" || ticket.course === courseFilter,
  );
  const keys = new Map<string, { active: KdsTicket[]; bumped: KdsTicket[] }>();
  const ensure = (orderId: string, course: string) => {
    const key = `${orderId}::${course}`;
    let entry = keys.get(key);
    if (!entry) {
      entry = { active: [], bumped: [] };
      keys.set(key, entry);
    }
    return entry;
  };
  for (const ticket of active) {
    ensure(ticket.orderId, ticket.course).active.push(ticket);
  }
  for (const ticket of snapshot.bumped) {
    if (courseFilter !== "all" && ticket.course !== courseFilter) {
      continue;
    }
    const entry = keys.get(`${ticket.orderId}::${ticket.course}`);
    if (entry) {
      entry.bumped.push(ticket);
    }
  }

  const cardsByCourse = new Map<string, ExpoCourseCard[]>();
  for (const entry of keys.values()) {
    if (entry.active.length === 0) {
      continue;
    }
    const first = entry.active[0];
    if (!first) {
      continue;
    }
    const stationIds = new Set<string>();
    for (const ticket of [...entry.active, ...entry.bumped]) {
      stationIds.add(ticket.station);
    }
    const stations: ExpoStationStatus[] = [...stationIds]
      .sort((a, b) => timeThenName(stationRank(a), stationRank(b), a, b))
      .map((station) => {
        const activeTickets = entry.active.filter((ticket) => ticket.station === station);
        if (activeTickets.length > 0) {
          return {
            station,
            status: "fired",
            ticketIds: activeTickets.map((ticket) => ticket.id),
          };
        }
        return {
          station,
          status: "ready",
          ticketIds: entry.bumped
            .filter((ticket) => ticket.station === station)
            .map((ticket) => ticket.id),
        };
      });
    let late = false;
    let critical = false;
    let firedAt = first.firedAt;
    for (const ticket of entry.active) {
      const age = kdsTicketAge(ticket.firedAt, nowMs, options);
      late = late || age.late;
      critical = critical || age.critical;
      if (Date.parse(ticket.firedAt) < Date.parse(firedAt)) {
        firedAt = ticket.firedAt;
      }
    }
    const card: ExpoCourseCard = {
      orderId: first.orderId,
      tableId: first.tableId,
      tableLabel: first.tableLabel,
      covers: first.covers,
      guestName: first.guestName,
      serverName: first.serverName,
      course: first.course,
      stations,
      activeCount: entry.active.length,
      late,
      critical,
      firedAt,
    };
    const list = cardsByCourse.get(first.course);
    if (list) {
      list.push(card);
    } else {
      cardsByCourse.set(first.course, [card]);
    }
  }

  const courseOrder: string[] =
    courseFilter === "all"
      ? [...EXPO_COURSE_ORDER]
      : (EXPO_COURSE_ORDER as ReadonlyArray<string>).includes(courseFilter)
        ? [courseFilter]
        : [courseFilter];
  const columns: ExpoColumn[] = [];
  for (const course of courseOrder) {
    const cards = cardsByCourse.get(course);
    if (!cards || cards.length === 0) {
      continue;
    }
    cards.sort((a, b) => {
      if (a.late !== b.late) {
        return a.late ? -1 : 1;
      }
      const timeDiff = Date.parse(a.firedAt) - Date.parse(b.firedAt);
      if (Number.isFinite(timeDiff) && timeDiff !== 0) {
        return timeDiff;
      }
      return a.tableLabel < b.tableLabel ? -1 : a.tableLabel > b.tableLabel ? 1 : 0;
    });
    columns.push({ course, cards });
  }
  return columns;
}

function timeThenName(aRank: number, bRank: number, a: string, b: string): number {
  if (aRank !== bRank) {
    return aRank - bRank;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

function mapItemsStatus(ticket: KdsTicket, status: "fired" | "bumped"): KdsTicket {
  return {
    ...ticket,
    status,
    items: ticket.items.map((item) => (item.status === "voided" ? item : { ...item, status })),
  };
}

function withAllDay(snapshot: KdsSnapshot, atIso: string): KdsSnapshot {
  const at = Date.parse(atIso);
  return {
    ...snapshot,
    allDay: ticketsAllDay(
      snapshot.tickets,
      Number.isFinite(at) ? at : Date.parse(snapshot.serverTime),
    ),
  };
}

/** Optimistically moves a fired ticket to the bumped rail (idempotent). */
export function withBumpedTicket(
  snapshot: KdsSnapshot,
  ticketId: string,
  atIso: string,
): KdsSnapshot {
  const target = snapshot.tickets.find((ticket) => ticket.id === ticketId);
  if (!target) {
    return snapshot;
  }
  const bumped = mapItemsStatus({ ...target, bumpedAt: atIso }, "bumped");
  return withAllDay(
    {
      ...snapshot,
      tickets: snapshot.tickets.filter((ticket) => ticket.id !== ticketId),
      bumped: [bumped, ...snapshot.bumped.filter((ticket) => ticket.id !== ticketId)].slice(0, 40),
    },
    atIso,
  );
}

/** Optimistically reopens a bumped ticket, keeping the original fired timer. */
export function withRecalledTicket(snapshot: KdsSnapshot, ticketId: string): KdsSnapshot {
  const target = snapshot.bumped.find((ticket) => ticket.id === ticketId);
  if (!target) {
    return snapshot;
  }
  const fired = mapItemsStatus({ ...target, bumpedAt: null }, "fired");
  return withAllDay(
    {
      ...snapshot,
      tickets: [fired, ...snapshot.tickets.filter((ticket) => ticket.id !== ticketId)],
      bumped: snapshot.bumped.filter((ticket) => ticket.id !== ticketId),
    },
    snapshot.serverTime,
  );
}

/** Expo "Tout prêt": bumps every fired ticket for an order + course. */
export function withBumpedCourse(
  snapshot: KdsSnapshot,
  orderId: string,
  course: string,
  atIso: string,
): KdsSnapshot {
  const targets = snapshot.tickets.filter(
    (ticket) => ticket.orderId === orderId && ticket.course === course,
  );
  if (targets.length === 0) {
    return snapshot;
  }
  const targetIds = new Set(targets.map((ticket) => ticket.id));
  const bumpedTargets = targets.map((ticket) =>
    mapItemsStatus({ ...ticket, bumpedAt: atIso }, "bumped"),
  );
  return withAllDay(
    {
      ...snapshot,
      tickets: snapshot.tickets.filter((ticket) => !targetIds.has(ticket.id)),
      bumped: [
        ...bumpedTargets,
        ...snapshot.bumped.filter((ticket) => !targetIds.has(ticket.id)),
      ].slice(0, 40),
    },
    atIso,
  );
}

/**
 * Merges a fired ticket delivered by the local venue hub channel while the
 * cloud is unreachable. Duplicate ticket ids replace in place.
 */
export function withHubTicket(snapshot: KdsSnapshot, ticket: KdsTicket): KdsSnapshot {
  if (ticket.status === "bumped") {
    const withoutActive = snapshot.tickets.filter((entry) => entry.id !== ticket.id);
    const merged = mapItemsStatus(ticket, "bumped");
    return withAllDay(
      {
        ...snapshot,
        tickets: withoutActive,
        bumped: [merged, ...snapshot.bumped.filter((entry) => entry.id !== ticket.id)],
      },
      snapshot.serverTime,
    );
  }
  const withoutOld = snapshot.tickets.filter((entry) => entry.id !== ticket.id);
  return withAllDay(
    {
      ...snapshot,
      tickets: [ticket, ...withoutOld],
      bumped: snapshot.bumped.filter((entry) => entry.id !== ticket.id),
    },
    snapshot.serverTime,
  );
}

export function selectStationOptions(snapshot: KdsSnapshot): string[] {
  const stations = new Set<string>();
  for (const station of snapshot.stations) {
    stations.add(station.name);
  }
  for (const ticket of snapshot.tickets) {
    stations.add(ticket.station);
  }
  const known = (KDS_STATIONS as ReadonlyArray<string>).filter((station) => stations.has(station));
  const extra = [...stations].filter(
    (station) => !(KDS_STATIONS as ReadonlyArray<string>).includes(station),
  );
  return [...known, ...extra.sort()];
}

export function resolveKdsView(value: string): KdsView {
  return value === "expo" ? "expo" : "line";
}

export { asTicketList };
