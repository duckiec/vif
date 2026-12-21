export interface BookGuest {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  locale: string;
  vip: boolean;
  noShowCount: number;
  visits: number;
}

export interface BookAllergy {
  allergen: string;
  severity: string;
}

export interface BookReservation {
  id: string;
  publicCode: string | null;
  guestId: string | null;
  guest: BookGuest | null;
  partySize: number;
  startAt: string;
  durationMin: number;
  status: string;
  source: string;
  tableId: string | null;
  tableIds: string[];
  tableLabels: string[];
  tableLabel: string | null;
  serviceChargeBps: number;
  depositRequired: boolean;
  approvalRequired: boolean;
  approvedBy: string | null;
  approvalReason: string | null;
  overrideReason: string | null;
  overbooked: boolean;
  notes: string | null;
  seatedAt: string | null;
  noShowAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  confirmationSentAt: string | null;
  reminderSentAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  allergies: BookAllergy[];
  canUndoNoShow: boolean;
}

export interface BookTable {
  id: string;
  label: string;
  seats: number;
  shape: string;
  status: string;
  floorId: string;
  floorName: string;
  sectionId: string;
  sectionCode: string;
  sectionName: string;
  sectionColor: string;
  sectionSort: number;
}

export interface BookMetrics {
  from: string;
  to: string;
  timezone: string;
  reservationCount: number;
  reservedCovers: number;
  seatedCount: number;
  completedCount: number;
  confirmedCount: number;
  pendingCount: number;
  cancelledCount: number;
  noShowCount: number;
  noShowCoversLost: number;
  noShowRate: number;
  waitlistTotal: number;
  waitlistSeated: number;
  waitlistConversionRate: number;
  waitlistAvgActualWaitMin: number;
}

export interface ServiceWindowInfo {
  startMinute: number;
  endMinute: number;
  lastSeatingMinute: number;
  slotMinutes: number;
}

export interface ReservationBook {
  venue: {
    id: string;
    name: string;
    slug: string | null;
    address: string | null;
    timezone: string;
  };
  serviceDate: string;
  service: "dinner" | "brunch";
  serviceWindow: ServiceWindowInfo | null;
  serverTime: string;
  reservations: BookReservation[];
  tables: BookTable[];
  metrics: BookMetrics;
}

export interface WaitlistEntry {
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
  calledAt: string | null;
  actualWaitMin: number | null;
  elapsedMin: number;
  overdue: boolean;
  called: boolean;
  locale: string;
  phone: string | null;
  email: string | null;
  vip: boolean;
  allergies: BookAllergy[];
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

export interface WaitlistResponse {
  venue: { id: string; name: string; timezone: string };
  serverTime: string;
  suggestions: WaitlistSuggestion[];
  entries: WaitlistEntry[];
}
