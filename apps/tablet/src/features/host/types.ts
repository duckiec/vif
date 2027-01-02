export type TableState =
  | "available"
  | "reserved"
  | "seated"
  | "ordering"
  | "coursed"
  | "bill"
  | "paid"
  | "dirty"
  | "cleaning"
  | "blocked";

export type TimerTone = "normal" | "warning" | "critical";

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
  tableIds?: string[];
  publicCode?: string | null;
  overrideReason?: string | null;
  overbooked?: boolean;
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

export interface HostBoardWaitlistSuggestion {
  entryId: string;
  partySize: number;
  tableId: string;
  tableLabel: string;
  tableSeats: number;
  waitMin: number;
  overdue: boolean;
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
  waitlistSuggestions?: HostBoardWaitlistSuggestion[];
}

export interface SeatPartyResult {
  tableId: string;
  sessionId: string;
  orderId: string;
  checkId: string;
  covers: number;
  reservationId: string | null;
  waitlistEntryId: string | null;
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

export interface HostAuthUser {
  id: string;
  email: string | null;
  username: string | null;
  name: string;
  locale: string;
  mfaEnabled: boolean;
}

export interface HostVenueAccess {
  id: string;
  name: string;
  timezone: string;
  roles: string[];
  training?: boolean;
}

export interface HostLoginSession {
  mfaRequired: false;
  token: string;
  expiresAt: string;
  user: HostAuthUser;
  tenant: { id: string; name: string; plan: string };
  memberships: Array<{
    id: string;
    venueId: string | null;
    venueName: string | null;
    role: string;
  }>;
  venues: HostVenueAccess[];
  roles: string[];
  permissions: string[];
}

export interface HostMfaChallenge {
  mfaRequired: true;
  challengeToken: string;
  expiresAt: string;
}

export interface HostMe {
  user: HostAuthUser;
  tenant: { id: string; name: string; plan: string };
  memberships: Array<{
    id: string;
    venueId: string | null;
    venueName: string | null;
    role: string;
  }>;
  venues: HostVenueAccess[];
  roles: string[];
  permissions: string[];
}
