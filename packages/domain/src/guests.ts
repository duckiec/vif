/**
 * Pure Guest CRM helpers shared by API, web, and unit tests
 * (`pnpm test -- guests`): contact normalization, consent state/log rules,
 * merge field combiners (tags/allergies/notes), and structured CSV export.
 */

export const consentChannels = ["email", "sms"] as const;
export type ConsentChannel = (typeof consentChannels)[number];

export const consentPurposes = ["transactional", "marketing"] as const;
export type ConsentPurpose = (typeof consentPurposes)[number];

export type AllergySeverity = "mild" | "moderate" | "severe";

export interface ConsentRecord {
  id?: string;
  channel: string;
  purpose: string;
  granted: boolean;
  source: string;
  createdAt: string | Date;
}

export interface ConsentState {
  channel: ConsentChannel;
  purpose: ConsentPurpose;
  granted: boolean;
  source: string | null;
  recordedAt: string | null;
  basis: "express" | "implied" | "none";
}

export interface GuestAllergyInput {
  id?: string;
  allergen: string;
  severity: string;
  notes?: string | null;
  createdAt?: string | Date;
}

export interface GuestTagInput {
  id?: string;
  tag: string;
  createdAt?: string | Date;
}

/**
 * Normalizes North American phone numbers to E.164 (`(514) 555-0101` and
 * `5145550101` both become `+15145550101`). Matches the SQL trigger in
 * migration 0006. Returns null for invalid input.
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

/**
 * Accent/case/whitespace-insensitive name key for ranked search. Mirrors the
 * immutable `vif_normalize_guest_name` SQL function so the API can precompute
 * the lookup term and index guests by `name_normalized`.
 */
export function normalizeGuestName(value: string | null | undefined): string {
  if (!value) {
    return "";
  }
  return value
    .toLowerCase()
    .replaceAll("œ", "oe")
    .replaceAll("æ", "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeAllergenKey(value: string): string {
  return normalizeGuestName(value);
}

const severityOrder: Record<string, number> = {
  mild: 1,
  moderate: 2,
  severe: 3,
};

export function normalizeSeverity(value: string | null | undefined): AllergySeverity {
  const normalized = (value ?? "").trim().toLowerCase();
  if (normalized === "mild" || normalized === "severe") {
    return normalized;
  }
  return "moderate";
}

function parseTime(value: string | Date | undefined): number {
  if (!value) {
    return 0;
  }
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Returns the latest consent record for each channel/purpose pair. Consent
 * rows are append-only log entries; the newest row for the pair wins
 * immediately after withdrawal.
 */
export function latestConsentState(consents: ReadonlyArray<ConsentRecord>): ConsentState[] {
  const states: ConsentState[] = [];
  for (const channel of consentChannels) {
    for (const purpose of consentPurposes) {
      const matching = consents
        .filter((entry) => entry.channel === channel && entry.purpose === purpose)
        .sort((a, b) => {
          const timeDiff = parseTime(a.createdAt) - parseTime(b.createdAt);
          if (timeDiff !== 0) {
            return timeDiff;
          }
          return String(a.id ?? "").localeCompare(String(b.id ?? ""));
        });
      const latest = matching[matching.length - 1];
      if (!latest) {
        states.push({
          channel,
          purpose,
          granted: purpose === "transactional",
          source: null,
          recordedAt: null,
          basis: purpose === "transactional" ? "implied" : "none",
        });
        continue;
      }
      states.push({
        channel,
        purpose,
        granted: latest.granted,
        source: latest.source,
        recordedAt: new Date(parseTime(latest.createdAt)).toISOString(),
        basis: latest.granted ? "express" : "none",
      });
    }
  }
  return states;
}

/**
 * Marketing requires express consent for the channel; it is blocked as soon
 * as the newest row for that channel/purpose is revoked. Transactional
 * messages use the legitimate-purpose basis unless explicitly denied.
 */
export function canSendMarketing(
  consents: ReadonlyArray<ConsentRecord>,
  channel: ConsentChannel,
): boolean {
  const state = latestConsentState(consents).find(
    (entry) => entry.channel === channel && entry.purpose === "marketing",
  );
  return state?.granted === true;
}

export function canSendTransactional(
  consents: ReadonlyArray<ConsentRecord>,
  channel: ConsentChannel,
): boolean {
  const state = latestConsentState(consents).find(
    (entry) => entry.channel === channel && entry.purpose === "transactional",
  );
  return state?.granted !== false;
}

export function mergeTags(
  primary: ReadonlyArray<GuestTagInput>,
  duplicate: ReadonlyArray<GuestTagInput>,
): GuestTagInput[] {
  const merged: GuestTagInput[] = [];
  const seen = new Set<string>();
  for (const entry of [...primary, ...duplicate]) {
    const tag = entry.tag.trim();
    if (!tag) {
      continue;
    }
    const key = normalizeGuestName(tag);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push({ ...entry, tag });
  }
  return merged;
}

export function mergeAllergies(
  primary: ReadonlyArray<GuestAllergyInput>,
  duplicate: ReadonlyArray<GuestAllergyInput>,
): GuestAllergyInput[] {
  const byKey = new Map<string, GuestAllergyInput>();
  for (const entry of [...primary, ...duplicate]) {
    const allergen = entry.allergen.trim();
    if (!allergen) {
      continue;
    }
    const key = normalizeAllergenKey(allergen);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        ...entry,
        allergen,
        severity: normalizeSeverity(entry.severity),
        notes: entry.notes?.trim() ? entry.notes.trim() : null,
      });
      continue;
    }
    const primaryRank = severityOrder[normalizeSeverity(existing.severity)] ?? 0;
    const nextRank = severityOrder[normalizeSeverity(entry.severity)] ?? 0;
    const notes = [existing.notes, entry.notes?.trim()]
      .filter((value): value is string => Boolean(value))
      .filter((value, index, list) => list.indexOf(value) === index)
      .join("; ");
    byKey.set(key, {
      ...existing,
      severity: nextRank > primaryRank ? normalizeSeverity(entry.severity) : existing.severity,
      notes: notes.length > 0 ? notes : null,
    });
  }
  return [...byKey.values()];
}

export function mergeNotes(
  primaryNotes: string | null | undefined,
  duplicateNotes: string | null | undefined,
): string | null {
  const first = primaryNotes?.trim() ?? "";
  const second = duplicateNotes?.trim() ?? "";
  if (!first) {
    return second || null;
  }
  if (!second || first === second) {
    return first;
  }
  return `${first}\n${second}`;
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  const text = typeof value === "boolean" ? (value ? "true" : "false") : String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

/** RFC 4180-style CSV formatter with a header row and deterministic column order. */
export function formatCsv(
  columns: ReadonlyArray<string>,
  rows: ReadonlyArray<Record<string, unknown>>,
): string {
  const lines = [columns.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(columns.map((column) => csvCell(row[column])).join(","));
  }
  return lines.join("\n");
}

export interface GuestExportCsvInput {
  guest: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    locale: string;
    vip: boolean;
    visits: number;
    noShowCount: number;
    notes: string | null;
    createdAt: string | Date;
  };
  allergies: ReadonlyArray<GuestAllergyInput>;
  tags: ReadonlyArray<GuestTagInput>;
  consents: ReadonlyArray<{
    id?: string;
    channel: string;
    purpose: string;
    granted: boolean;
    source: string;
    createdAt: string | Date;
  }>;
  reservations: ReadonlyArray<{
    id: string;
    status: string;
    startAt: string | Date;
    partySize: number;
    source: string;
    tableLabel?: string | null;
    notes?: string | null;
    createdAt?: string | Date;
  }>;
  sessions: ReadonlyArray<{
    id: string;
    tableLabel?: string | null;
    openedAt: string | Date;
    closedAt?: string | Date | null;
    covers: number;
    checkTotalCents?: number | null;
  }>;
}

export const GUEST_EXPORT_CSV_COLUMNS = [
  "record_type",
  "record_id",
  "name",
  "phone",
  "email",
  "locale",
  "vip",
  "visits",
  "no_show_count",
  "notes",
  "tag",
  "allergen",
  "severity",
  "channel",
  "purpose",
  "granted",
  "source",
  "reservation_status",
  "start_at",
  "party_size",
  "table_label",
  "covers",
  "closed_at",
  "amount_cents",
  "created_at",
] as const;

function isoOrEmpty(value: string | Date | null | undefined): string {
  if (!value) {
    return "";
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

/** Flattens a guest export bundle into a structured, one-row-per-record CSV. */
export function guestExportCsv(input: GuestExportCsvInput): string {
  const rows: Array<Record<string, unknown>> = [
    {
      record_type: "guest",
      record_id: input.guest.id,
      name: input.guest.name,
      phone: input.guest.phone,
      email: input.guest.email,
      locale: input.guest.locale,
      vip: input.guest.vip,
      visits: input.guest.visits,
      no_show_count: input.guest.noShowCount,
      notes: input.guest.notes,
      created_at: isoOrEmpty(input.guest.createdAt),
    },
  ];
  for (const allergy of input.allergies) {
    rows.push({
      record_type: "allergy",
      record_id: allergy.id ?? "",
      allergen: allergy.allergen,
      severity: allergy.severity,
      notes: allergy.notes ?? "",
      created_at: isoOrEmpty(allergy.createdAt),
    });
  }
  for (const tag of input.tags) {
    rows.push({
      record_type: "tag",
      record_id: tag.id ?? "",
      tag: tag.tag,
      created_at: isoOrEmpty(tag.createdAt),
    });
  }
  for (const consent of input.consents) {
    rows.push({
      record_type: "consent",
      record_id: consent.id ?? "",
      channel: consent.channel,
      purpose: consent.purpose,
      granted: consent.granted,
      source: consent.source,
      created_at: isoOrEmpty(consent.createdAt),
    });
  }
  for (const reservation of input.reservations) {
    rows.push({
      record_type: "reservation",
      record_id: reservation.id,
      notes: reservation.notes ?? "",
      source: reservation.source,
      reservation_status: reservation.status,
      start_at: isoOrEmpty(reservation.startAt),
      party_size: reservation.partySize,
      table_label: reservation.tableLabel ?? "",
      created_at: isoOrEmpty(reservation.createdAt),
    });
  }
  for (const session of input.sessions) {
    rows.push({
      record_type: "session",
      record_id: session.id,
      table_label: session.tableLabel ?? "",
      covers: session.covers,
      closed_at: isoOrEmpty(session.closedAt),
      amount_cents: session.checkTotalCents ?? "",
      created_at: isoOrEmpty(session.openedAt),
    });
  }
  return formatCsv(GUEST_EXPORT_CSV_COLUMNS, rows);
}
