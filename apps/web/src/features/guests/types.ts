export type ConsentChannel = "email" | "sms";
export type ConsentPurpose = "transactional" | "marketing";
export type AllergySeverity = "mild" | "moderate" | "severe";

export interface GuestAllergy {
  id?: string;
  allergen: string;
  severity: string;
  notes?: string | null;
  createdAt?: string;
}

export interface ConsentState {
  channel: ConsentChannel;
  purpose: ConsentPurpose;
  granted: boolean;
  source: string | null;
  recordedAt: string | null;
  basis: "express" | "implied" | "none";
}

export interface ConsentLogEntry {
  id: string;
  channel: string;
  purpose: string;
  granted: boolean;
  source: string;
  createdAt: string;
}

export interface GuestSearchRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  locale: string;
  vip: boolean;
  noShowCount: number;
  visits: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  lastVisitAt: string | null;
  lastSource: string | null;
  tags: string[];
  allergies: GuestAllergy[];
  consentState: ConsentState[];
  marketingEligibility: { email: boolean; sms: boolean };
}

export interface GuestReservation {
  id: string;
  venueId: string;
  venueName: string | null;
  status: string;
  startAt: string;
  durationMin: number;
  partySize: number;
  source: string;
  tableId: string | null;
  tableLabel: string | null;
  notes: string | null;
  seatedAt: string | null;
  noShowAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
}

export interface GuestSession {
  id: string;
  venueId: string;
  venueName: string | null;
  tableId: string;
  tableLabel: string | null;
  covers: number;
  status: string;
  openedAt: string;
  closedAt: string | null;
  serverId: string | null;
  serverName: string | null;
  checkId: string | null;
  checkStatus: string | null;
  checkTotalCents: number | null;
  checkClosedAt: string | null;
}

export interface GuestWaitlistEntry {
  id: string;
  venueId: string;
  venueName: string | null;
  partySize: number;
  quotedMin: number;
  quotedMax: number;
  status: string;
  notes: string | null;
  createdAt: string;
  seatedAt: string | null;
}

export interface GuestDetail {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  locale: string;
  vip: boolean;
  noShowCount: number;
  visits: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  anonymizedAt: string | null;
  deletionRequestedAt: string | null;
  legalHold: boolean;
  legalHoldReason: string | null;
  legalHoldAt: string | null;
  mergedIntoId: string | null;
  anonymized: boolean;
  lastVisitAt: string | null;
  tags: string[];
  allergies: GuestAllergy[];
  consents: ConsentLogEntry[];
  consentState: ConsentState[];
  marketingEligibility: { email: boolean; sms: boolean };
  transactionalEligibility: { email: boolean; sms: boolean };
  reservations: GuestReservation[];
  sessions: GuestSession[];
  waitlistEntries: GuestWaitlistEntry[];
  spendSummary: {
    totalSpendCents: number;
    closedCheckCount: number;
    averageCheckCents: number;
  };
}

export interface GuestPageInfo {
  limit: number;
  hasMore: boolean;
  nextCursor: string | null;
}

export interface GuestListResponse {
  guests: GuestSearchRow[];
  pageInfo: GuestPageInfo;
}

export interface DuplicateMatch {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  locale: string;
  vip: boolean;
  visits: number;
  noShowCount: number;
  tags: string[];
  allergies: GuestAllergy[];
  matchedBy: "phone" | "email";
}

export interface GuestExportInfo {
  exportId: string;
  expiresAt: string;
  urls: { json: string; csv: string };
  counts: {
    allergies: number;
    tags: number;
    consents: number;
    reservations: number;
    sessions: number;
  };
}

export interface AnonymizeResponse {
  status: "flagged" | "anonymized";
  alreadyAnonymized: boolean;
  deletionRequestedAt: string | null;
  openReservationIds: string[];
  openSessionIds: string[];
  guest: GuestDetail;
}
