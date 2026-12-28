export type KdsAgingTone = "fresh" | "warning" | "critical";

export interface KdsGuestAllergen {
  allergen: string;
  severity: "mild" | "moderate" | "severe";
}

export interface KdsTicketModifier {
  nameFr: string;
  nameEn: string;
}

export interface KdsTicketItem {
  id: string;
  orderItemId: string;
  menuItemId: string;
  nameFr: string;
  nameEn: string;
  qty: number;
  seat: number | null;
  course: string;
  status: string;
  notes: string | null;
  allergens: string[];
  modifiers: KdsTicketModifier[];
}

export interface KdsTicket {
  id: string;
  orderId: string;
  tableSessionId: string;
  tableId: string;
  tableLabel: string;
  sectionName: string | null;
  covers: number;
  guestName: string | null;
  serverName: string | null;
  station: string;
  stationId: string | null;
  course: string;
  status: string;
  firedAt: string;
  bumpedAt: string | null;
  guestAllergens: KdsGuestAllergen[];
  items: KdsTicketItem[];
}

export interface KdsAllDayItem {
  menuItemId: string;
  nameFr: string;
  nameEn: string;
  qty: number;
}

export interface KdsAllDaySummary {
  items: KdsAllDayItem[];
  totalQty: number;
  activeTickets: number;
  lateTickets: number;
  criticalTickets: number;
}

export interface KdsStation {
  id: string;
  name: string;
}

export interface KdsSoldOutItem {
  menuItemId: string;
  nameFr: string;
  nameEn: string;
  scope: "item" | "ingredient" | string;
  ingredientKey: string | null;
  reason: string;
  startedAt: string;
}

export interface KdsSnapshot {
  serverTime: string;
  warningMinutes: number;
  criticalMinutes: number;
  tickets: KdsTicket[];
  bumped: KdsTicket[];
  stations: KdsStation[];
  allDay: KdsAllDaySummary;
  /** Active 86 items for the kitchen notice strip; existing tickets stay bumpable. */
  items86?: KdsSoldOutItem[];
}

export interface KdsVenue {
  id: string;
  name: string;
  timezone: string;
  roles: string[];
}

export interface KdsSession {
  token: string;
  expiresAt: string;
  venue: KdsVenue;
  user: { id: string; name: string };
}

export type KdsView = "line" | "expo";

export interface KdsFilters {
  station: string;
  course: string;
}

export interface KdsPendingOp {
  id: string;
  kind: "bump" | "recall" | "course_ready";
  ticketId?: string;
  orderId?: string;
  course?: string;
  createdAt: string;
}
