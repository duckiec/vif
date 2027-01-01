import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { searchGuests } from "@vif/db";
import {
  type ConsentRecord,
  canSendMarketing,
  canSendTransactional,
  type GuestAllergyInput,
  type GuestTagInput,
  guestExportCsv,
  latestConsentState,
  mergeAllergies,
  mergeNotes,
  mergeTags,
  normalizeEmail,
  normalizePhone,
  normalizeSeverity,
  type SupportedLocale,
} from "@vif/domain";
import type { PoolClient } from "pg";
import { appendAudit } from "../audit/audit.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { DatabaseService } from "../database/database.service.js";
import { HostBoardEventsService } from "../host-board/host-board-events.service.js";
import { ProblemException } from "../problem.js";
import {
  type AnonymizeGuestInput,
  type CreateGuestInput,
  type DuplicateQuery,
  type GuestListQuery,
  guestFieldProblem,
  type LegalHoldInput,
  type MergeGuestInput,
  type PublicExportQuery,
  type SetConsentInput,
  type UpdateGuestInput,
} from "./guests.js";

const EXPORT_TTL_MS = 15 * 60_000;

interface GuestRow {
  id: string;
  tenant_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  locale: SupportedLocale;
  vip: boolean;
  no_show_count: number;
  visits: number;
  notes: string | null;
  merged_into_id: string | null;
  anonymized_at: Date | null;
  deletion_requested_at: Date | null;
  legal_hold: boolean;
  legal_hold_reason: string | null;
  legal_hold_at: Date | null;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
}

interface GuestAllergyRow {
  id: string;
  allergen: string;
  severity: string;
  notes: string | null;
  created_at: Date;
}

interface GuestTagRow {
  id: string;
  tag: string;
  created_at: Date;
}

interface GuestConsentRow {
  id: string;
  channel: string;
  purpose: string;
  granted: boolean;
  source: string;
  created_at: Date;
}

interface ReservationHistoryRow {
  id: string;
  venue_id: string;
  venue_name: string | null;
  status: string;
  start_at: Date;
  duration_min: number;
  party_size: number;
  source: string;
  table_id: string | null;
  table_label: string | null;
  notes: string | null;
  seated_at: Date | null;
  no_show_at: Date | null;
  cancelled_at: Date | null;
  created_at: Date;
}

interface SessionHistoryRow {
  id: string;
  venue_id: string;
  venue_name: string | null;
  table_id: string;
  table_label: string | null;
  covers: number;
  status: string;
  opened_at: Date;
  closed_at: Date | null;
  server_id: string | null;
  server_name: string | null;
}

interface CheckHistoryRow {
  session_id: string;
  id: string;
  status: string;
  total_cents: number;
  closed_at: Date | null;
  created_at: Date;
}

interface WaitlistHistoryRow {
  id: string;
  venue_id: string;
  venue_name: string | null;
  party_size: number;
  quoted_min: number;
  quoted_max: number;
  status: string;
  notes: string | null;
  created_at: Date;
  seated_at: Date | null;
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

function newConsentId(): string {
  return `gcs_${String(Date.now()).padStart(13, "0")}_${randomUUID()
    .replaceAll("-", "")
    .slice(0, 10)}`;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function encodeCursor(offset: number): string {
  return Buffer.from(String(offset), "utf8").toString("base64url");
}

function decodeCursor(cursor: string | undefined): number {
  if (!cursor) {
    return 0;
  }
  try {
    const raw = Buffer.from(cursor, "base64url").toString("utf8");
    if (!/^\d+$/.test(raw)) {
      throw new Error("invalid");
    }
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error("invalid");
    }
    return value;
  } catch {
    throw guestFieldProblem(
      "validation",
      "cursor",
      "invalid_cursor",
      "The pagination cursor is invalid.",
    );
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

function uniqueViolationField(error: unknown): "phone" | "email" {
  if (typeof error !== "object" || error === null) {
    return "phone";
  }
  const record = error as { constraint?: unknown; detail?: unknown; message?: unknown };
  const haystack = [record.constraint, record.detail, record.message]
    .filter((value): value is string => typeof value === "string")
    .join(" ");
  return haystack.includes("email") ? "email" : "phone";
}

function asAllergyInput(row: GuestAllergyRow): GuestAllergyInput {
  return {
    id: row.id,
    allergen: row.allergen,
    severity: row.severity,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

function asTagInput(row: GuestTagRow): GuestTagInput {
  return { id: row.id, tag: row.tag, createdAt: row.created_at };
}

function asConsentRecord(row: GuestConsentRow): ConsentRecord {
  return {
    id: row.id,
    channel: row.channel,
    purpose: row.purpose,
    granted: row.granted,
    source: row.source,
    createdAt: row.created_at,
  };
}

@Injectable()
export class GuestsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
    @Inject(HostBoardEventsService) private readonly events: HostBoardEventsService,
  ) {}

  private publishGuestChanged(venueId: string): void {
    this.events.publish(venueId, {
      type: "host_board.updated",
      venueId,
      action: "guest",
      tableId: "",
      occurredAt: new Date().toISOString(),
    });
  }

  private async assertVenue(
    actor: Actor,
    venueId: string,
    meta: RequestMeta,
    action: "read" | "notes" | "allergies" | "privacy",
  ): Promise<void> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    if (action === "read") {
      await this.policies.assert(actor, "view_guest_profile", {}, meta, { venueId });
    } else if (action === "notes") {
      await this.policies.assert(actor, "edit_guest_notes_tags", {}, meta, { venueId });
    } else if (action === "allergies") {
      await this.policies.assert(actor, "edit_allergies_vip_merge_guests", {}, meta, {
        venueId,
      });
    } else {
      await this.policies.assert(actor, "export_anonymize_guest_data", {}, meta, { venueId });
    }
  }

  private async loadVenue(
    client: PoolClient,
    venueId: string,
  ): Promise<{ id: string; name: string; timezone: string }> {
    const result = await client.query<{ id: string; name: string; timezone: string }>(
      "select id, name, timezone from venue where id = $1",
      [venueId],
    );
    const venue = result.rows[0];
    if (!venue) {
      throw new ProblemException("not_found", { detail: "Venue not found." });
    }
    return venue;
  }

  private async lockGuest(
    client: PoolClient,
    guestId: string,
    options: { forUpdate?: boolean } = {},
  ): Promise<GuestRow> {
    const result = await client.query<GuestRow>(
      `select id, tenant_id, name, phone, email, locale, vip, no_show_count, visits, notes,
              merged_into_id, anonymized_at, deletion_requested_at, legal_hold, legal_hold_reason,
              legal_hold_at, created_at, updated_at, deleted_at
       from guest
       where id = $1
       ${options.forUpdate ? "for update" : ""}`,
      [guestId],
    );
    const row = result.rows[0];
    if (!row || row.deleted_at) {
      throw guestFieldProblem("not_found", "id", "guest_not_found", "Guest not found.");
    }
    return row;
  }

  private ensureMutable(row: GuestRow): void {
    if (row.anonymized_at || row.merged_into_id) {
      throw guestFieldProblem(
        "conflict",
        "id",
        "guest_unavailable",
        "This guest profile has been anonymized or merged and cannot be modified.",
      );
    }
  }

  private normalizePhoneValue(
    value: string | null | undefined,
    field = "phone",
  ): string | null | undefined {
    if (value === undefined) {
      return undefined;
    }
    if (value === null || value.trim() === "") {
      return null;
    }
    const normalized = normalizePhone(value);
    if (!normalized) {
      throw guestFieldProblem("validation", field, "invalid_phone", "Enter a valid phone number.");
    }
    return normalized;
  }

  private normalizeEmailValue(
    value: string | null | undefined,
    field = "email",
  ): string | null | undefined {
    if (value === undefined) {
      return undefined;
    }
    if (value === null || value.trim() === "") {
      return null;
    }
    const normalized = normalizeEmail(value);
    if (!normalized) {
      throw guestFieldProblem("validation", field, "invalid_email", "Enter a valid email address.");
    }
    return normalized;
  }

  private async findDuplicate(
    client: PoolClient,
    phone: string | null | undefined,
    email: string | null | undefined,
    excludeGuestIds: ReadonlyArray<string> = [],
  ): Promise<{ id: string; name: string; field: "phone" | "email" } | null> {
    if (!phone && !email) {
      return null;
    }
    const result = await client.query<{
      id: string;
      name: string;
      phone_match: boolean;
      email_match: boolean;
    }>(
      `select g.id, g.name,
              ($2::text is not null and g.phone_normalized = $2) as phone_match,
              ($3::text is not null and g.email_normalized = $3) as email_match
       from guest g
       where g.deleted_at is null
         and g.anonymized_at is null
         and g.merged_into_id is null
         and (cardinality($1::text[]) = 0 or not (g.id = any($1::text[])))
         and (
           ($2::text is not null and g.phone_normalized = $2)
           or ($3::text is not null and g.email_normalized = $3)
         )
       order by g.updated_at desc, g.id asc
       limit 1`,
      [excludeGuestIds, phone ?? null, email ?? null],
    );
    const row = result.rows[0];
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      name: row.name,
      field: row.email_match && email ? "email" : "phone",
    };
  }

  private throwDuplicate(match: { id: string; field: "phone" | "email" }): never {
    throw guestFieldProblem(
      "conflict",
      match.field,
      "duplicate_guest",
      "A guest with this phone or email already exists.",
    );
  }

  private async loadAllergyRows(client: PoolClient, guestId: string): Promise<GuestAllergyRow[]> {
    const result = await client.query<GuestAllergyRow>(
      `select id, allergen, severity, notes, created_at
       from guest_allergy where guest_id = $1 order by allergen asc, id asc`,
      [guestId],
    );
    return result.rows;
  }

  private async loadTagRows(client: PoolClient, guestId: string): Promise<GuestTagRow[]> {
    const result = await client.query<GuestTagRow>(
      `select id, tag, created_at
       from guest_tag where guest_id = $1 order by tag asc, id asc`,
      [guestId],
    );
    return result.rows;
  }

  private async loadConsentRows(client: PoolClient, guestId: string): Promise<GuestConsentRow[]> {
    const result = await client.query<GuestConsentRow>(
      `select id, channel, purpose, granted, source, created_at
       from guest_consent where guest_id = $1
       order by created_at asc, id asc`,
      [guestId],
    );
    return result.rows;
  }

  private async loadGuestDetail(
    client: PoolClient,
    guestId: string,
    options: { forUpdate?: boolean } = {},
  ): Promise<Record<string, unknown>> {
    const row = await this.lockGuest(client, guestId, options);
    const allergyRows = await this.loadAllergyRows(client, guestId);
    const tagRows = await this.loadTagRows(client, guestId);
    const consentRows = await this.loadConsentRows(client, guestId);
    const reservationRows = await client.query<ReservationHistoryRow>(
      `select r.id, r.venue_id, v.name as venue_name, r.status, r.start_at, r.duration_min,
              r.party_size, r.source, r.table_id, t.label as table_label, r.notes,
              r.seated_at, r.no_show_at, r.cancelled_at, r.created_at
       from reservation r
       left join venue v on v.id = r.venue_id
       left join "table" t on t.id = r.table_id
       where r.guest_id = $1
       order by r.start_at desc, r.id desc`,
      [guestId],
    );
    const sessionRows = await client.query<SessionHistoryRow>(
      `select ts.id, ts.venue_id, v.name as venue_name, ts.table_id, t.label as table_label,
              ts.covers, ts.status, ts.opened_at, ts.closed_at, ts.server_id,
              u.name as server_name
       from table_session ts
       left join venue v on v.id = ts.venue_id
       left join "table" t on t.id = ts.table_id
       left join app_user u on u.id = ts.server_id
       where ts.guest_id = $1
       order by ts.opened_at desc, ts.id desc`,
      [guestId],
    );
    const checkRows = await client.query<CheckHistoryRow>(
      `select ts.id as session_id, c.id, c.status, c.total_cents, c.closed_at, c.created_at
       from table_session ts
       join "order" o on o.table_session_id = ts.id
       join "check" c on c.order_id = o.id
       where ts.guest_id = $1
       order by c.created_at asc, c.id asc`,
      [guestId],
    );
    const waitlistRows = await client.query<WaitlistHistoryRow>(
      `select w.id, w.venue_id, v.name as venue_name, w.party_size, w.quoted_min, w.quoted_max,
              w.status, w.notes, w.created_at, w.seated_at
       from waitlist_entry w
       left join venue v on v.id = w.venue_id
       where w.guest_id = $1
       order by w.created_at desc, w.id desc`,
      [guestId],
    );

    const checksBySession = new Map<string, CheckHistoryRow[]>();
    for (const check of checkRows.rows) {
      const list = checksBySession.get(check.session_id) ?? [];
      list.push(check);
      checksBySession.set(check.session_id, list);
    }
    let closedCheckCount = 0;
    let closedSpendCents = 0;
    for (const check of checkRows.rows) {
      if (check.status !== "open" || check.closed_at) {
        closedCheckCount += 1;
        closedSpendCents += check.total_cents;
      }
    }

    const consents = consentRows.map((entry) => ({
      id: entry.id,
      channel: entry.channel,
      purpose: entry.purpose,
      granted: entry.granted,
      source: entry.source,
      createdAt: toIso(entry.created_at) as string,
    }));
    const consentRecords: ConsentRecord[] = consentRows.map(asConsentRecord);
    const consentState = latestConsentState(consentRecords);
    const reservations = reservationRows.rows.map((entry) => ({
      id: entry.id,
      venueId: entry.venue_id,
      venueName: entry.venue_name,
      status: entry.status,
      startAt: toIso(entry.start_at) as string,
      durationMin: entry.duration_min,
      partySize: entry.party_size,
      source: entry.source,
      tableId: entry.table_id,
      tableLabel: entry.table_label,
      notes: entry.notes,
      seatedAt: toIso(entry.seated_at),
      noShowAt: toIso(entry.no_show_at),
      cancelledAt: toIso(entry.cancelled_at),
      createdAt: toIso(entry.created_at) as string,
    }));
    const sessions = sessionRows.rows.map((entry) => {
      const checks = checksBySession.get(entry.id) ?? [];
      const latestCheck = checks[checks.length - 1];
      return {
        id: entry.id,
        venueId: entry.venue_id,
        venueName: entry.venue_name,
        tableId: entry.table_id,
        tableLabel: entry.table_label,
        covers: entry.covers,
        status: entry.status,
        openedAt: toIso(entry.opened_at) as string,
        closedAt: toIso(entry.closed_at),
        serverId: entry.server_id,
        serverName: entry.server_name,
        checkId: latestCheck?.id ?? null,
        checkStatus: latestCheck?.status ?? null,
        checkTotalCents: latestCheck?.total_cents ?? null,
        checkClosedAt: toIso(latestCheck?.closed_at),
      };
    });
    const waitlistEntries = waitlistRows.rows.map((entry) => ({
      id: entry.id,
      venueId: entry.venue_id,
      venueName: entry.venue_name,
      partySize: entry.party_size,
      quotedMin: entry.quoted_min,
      quotedMax: entry.quoted_max,
      status: entry.status,
      notes: entry.notes,
      createdAt: toIso(entry.created_at) as string,
      seatedAt: toIso(entry.seated_at),
    }));
    const visitTimestamps = [
      ...sessionRows.rows.map((entry) => new Date(entry.opened_at).getTime()),
      ...reservationRows.rows
        .filter((entry) => ["completed", "seated", "no_show"].includes(entry.status))
        .map((entry) => new Date(entry.start_at).getTime()),
    ].filter((value) => Number.isFinite(value));
    const lastVisitAt =
      visitTimestamps.length > 0 ? new Date(Math.max(...visitTimestamps)).toISOString() : null;

    return {
      id: row.id,
      name: row.name,
      phone: row.phone,
      email: row.email,
      locale: row.locale,
      vip: row.vip,
      noShowCount: row.no_show_count,
      visits: row.visits,
      notes: row.notes,
      createdAt: toIso(row.created_at) as string,
      updatedAt: toIso(row.updated_at) as string,
      anonymizedAt: toIso(row.anonymized_at),
      deletionRequestedAt: toIso(row.deletion_requested_at),
      legalHold: Boolean(row.legal_hold),
      legalHoldReason: row.legal_hold_reason,
      legalHoldAt: toIso(row.legal_hold_at),
      mergedIntoId: row.merged_into_id,
      anonymized: Boolean(row.anonymized_at),
      lastVisitAt,
      tags: tagRows.map((entry) => entry.tag),
      allergies: allergyRows.map((entry) => ({
        id: entry.id,
        allergen: entry.allergen,
        severity: entry.severity,
        notes: entry.notes,
        createdAt: toIso(entry.created_at) as string,
      })),
      consents,
      consentState,
      marketingEligibility: {
        email: canSendMarketing(consentRecords, "email"),
        sms: canSendMarketing(consentRecords, "sms"),
      },
      transactionalEligibility: {
        email: canSendTransactional(consentRecords, "email"),
        sms: canSendTransactional(consentRecords, "sms"),
      },
      reservations,
      sessions,
      waitlistEntries,
      spendSummary: {
        totalSpendCents: closedSpendCents,
        closedCheckCount,
        averageCheckCents:
          closedCheckCount > 0 ? Math.round(closedSpendCents / closedCheckCount) : 0,
      },
    };
  }

  private async enrichSearchPage(
    client: PoolClient,
    rows: Awaited<ReturnType<typeof searchGuests>>,
  ): Promise<Array<Record<string, unknown>>> {
    if (rows.length === 0) {
      return [];
    }
    const ids = rows.map((row) => row.id);
    const tagsResult = await client.query<{ guest_id: string; tag: string }>(
      "select guest_id, tag from guest_tag where guest_id = any($1::text[]) order by tag asc",
      [ids],
    );
    const allergiesResult = await client.query<{
      id: string;
      guest_id: string;
      allergen: string;
      severity: string;
      notes: string | null;
    }>(
      `select id, guest_id, allergen, severity, notes
       from guest_allergy where guest_id = any($1::text[]) order by allergen asc, id asc`,
      [ids],
    );
    const consentsResult = await client.query<GuestConsentRow & { guest_id: string }>(
      `select id, guest_id, channel, purpose, granted, source, created_at
       from guest_consent where guest_id = any($1::text[])
       order by created_at asc, id asc`,
      [ids],
    );
    const visitsResult = await client.query<{
      id: string;
      last_reservation_at: Date | null;
      last_session_at: Date | null;
      last_source: string | null;
    }>(
      `select g.id,
              (select max(r.start_at) from reservation r
               where r.guest_id = g.id and r.status in ('completed', 'seated', 'no_show'))
                as last_reservation_at,
              (select max(ts.opened_at) from table_session ts where ts.guest_id = g.id)
                as last_session_at,
              (select r.source from reservation r where r.guest_id = g.id
               order by r.start_at desc, r.id desc limit 1) as last_source
       from guest g where g.id = any($1::text[])`,
      [ids],
    );
    const tagsByGuest = new Map<string, string[]>();
    for (const row of tagsResult.rows) {
      const list = tagsByGuest.get(row.guest_id) ?? [];
      list.push(row.tag);
      tagsByGuest.set(row.guest_id, list);
    }
    const allergiesByGuest = new Map<string, Array<Record<string, unknown>>>();
    for (const row of allergiesResult.rows) {
      const list = allergiesByGuest.get(row.guest_id) ?? [];
      list.push({
        id: row.id,
        allergen: row.allergen,
        severity: row.severity,
        notes: row.notes,
      });
      allergiesByGuest.set(row.guest_id, list);
    }
    const consentsByGuest = new Map<string, GuestConsentRow[]>();
    for (const row of consentsResult.rows) {
      const list = consentsByGuest.get(row.guest_id) ?? [];
      list.push(row);
      consentsByGuest.set(row.guest_id, list);
    }
    const visitsById = new Map(visitsResult.rows.map((row) => [row.id, row]));

    return rows.map((row) => {
      const consentRows = consentsByGuest.get(row.id) ?? [];
      const consentRecords = consentRows.map(asConsentRecord);
      const consentState = latestConsentState(consentRecords);
      const visitInfo = visitsById.get(row.id);
      const times = [visitInfo?.last_reservation_at, visitInfo?.last_session_at]
        .filter((value): value is Date => value instanceof Date)
        .map((value) => value.getTime())
        .filter((value) => Number.isFinite(value));
      return {
        ...row,
        tags: tagsByGuest.get(row.id) ?? [],
        allergies: allergiesByGuest.get(row.id) ?? [],
        consentState,
        marketingEligibility: {
          email: canSendMarketing(consentRecords, "email"),
          sms: canSendMarketing(consentRecords, "sms"),
        },
        lastVisitAt: times.length > 0 ? new Date(Math.max(...times)).toISOString() : null,
        lastSource: visitInfo?.last_source ?? null,
      };
    });
  }

  async listGuests(
    actor: Actor,
    venueId: string,
    query: GuestListQuery,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertVenue(actor, venueId, meta, "read");
    if (query.lastVisitFrom && query.lastVisitTo && query.lastVisitFrom > query.lastVisitTo) {
      throw guestFieldProblem(
        "validation",
        "lastVisitFrom",
        "date_range",
        "The start date must be before or equal to the end date.",
      );
    }
    const offset = decodeCursor(query.cursor);
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      await this.loadVenue(client, venueId);
      const rows = await searchGuests(client, query.q ?? "", query.limit + 1, {
        ...(query.vip !== undefined ? { vip: query.vip } : {}),
        ...(query.allergy ? { allergy: query.allergy } : {}),
        ...(query.noShow !== undefined ? { noShow: query.noShow } : {}),
        ...(query.lastVisitFrom ? { lastVisitFrom: query.lastVisitFrom } : {}),
        ...(query.lastVisitTo ? { lastVisitTo: query.lastVisitTo } : {}),
        ...(query.source ? { source: query.source } : {}),
        ...(query.tag ? { tag: query.tag } : {}),
        offset,
      });
      const hasMore = rows.length > query.limit;
      const pageRows = rows.slice(0, query.limit);
      const guests = await this.enrichSearchPage(client, pageRows);
      return {
        guests,
        pageInfo: {
          limit: query.limit,
          hasMore,
          nextCursor: hasMore ? encodeCursor(offset + query.limit) : null,
        },
      };
    });
  }

  async findDuplicates(
    actor: Actor,
    venueId: string,
    query: DuplicateQuery,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertVenue(actor, venueId, meta, "read");
    const phone = this.normalizePhoneValue(query.phone) ?? null;
    const email = this.normalizeEmailValue(query.email) ?? null;
    if (!phone && !email) {
      return { matches: [] };
    }
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      await this.loadVenue(client, venueId);
      const result = await client.query<GuestRow>(
        `select id, tenant_id, name, phone, email, locale, vip, no_show_count, visits, notes,
                merged_into_id, anonymized_at, deletion_requested_at, legal_hold, legal_hold_reason,
                legal_hold_at, created_at, updated_at, deleted_at
         from guest
         where deleted_at is null
           and anonymized_at is null
           and merged_into_id is null
           and (
             ($1::text is not null and phone_normalized = $1)
             or ($2::text is not null and email_normalized = $2)
           )
         order by updated_at desc, id asc
         limit 10`,
        [phone, email],
      );
      const matches: Array<Record<string, unknown>> = [];
      for (const row of result.rows) {
        const allergyRows = await this.loadAllergyRows(client, row.id);
        const tagRows = await this.loadTagRows(client, row.id);
        matches.push({
          id: row.id,
          name: row.name,
          phone: row.phone,
          email: row.email,
          locale: row.locale,
          vip: row.vip,
          visits: row.visits,
          noShowCount: row.no_show_count,
          tags: tagRows.map((entry) => entry.tag),
          allergies: allergyRows.map((entry) => ({
            id: entry.id,
            allergen: entry.allergen,
            severity: entry.severity,
            notes: entry.notes,
          })),
          matchedBy: email && row.email && normalizeEmail(row.email) === email ? "email" : "phone",
        });
      }
      return { matches };
    });
  }

  async getGuest(
    actor: Actor,
    venueId: string,
    guestId: string,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertVenue(actor, venueId, meta, "read");
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      await this.loadVenue(client, venueId);
      return { guest: await this.loadGuestDetail(client, guestId) };
    });
  }

  async createGuest(
    actor: Actor,
    venueId: string,
    input: CreateGuestInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertVenue(actor, venueId, meta, "notes");
    if (input.vip === true || (input.allergies && input.allergies.length > 0)) {
      await this.assertVenue(actor, venueId, meta, "allergies");
    }
    const phone = this.normalizePhoneValue(input.phone) ?? null;
    const email = this.normalizeEmailValue(input.email) ?? null;
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const duplicate = await this.findDuplicate(client, phone, email);
        if (duplicate) {
          this.throwDuplicate(duplicate);
        }
        const guestId = newId("gst");
        try {
          await client.query(
            `insert into guest (id, tenant_id, name, phone, email, locale, vip, notes)
             values ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              guestId,
              actor.tenantId,
              input.name,
              phone,
              email,
              input.locale ?? "fr-CA",
              input.vip === true,
              input.notes ?? null,
            ],
          );
        } catch (error) {
          if (isUniqueViolation(error)) {
            // A failed statement aborts the transaction, so do not query again
            // here; the pre-check handles ordinary duplicates and the
            // constraint name tells us which normalized field raced.
            this.throwDuplicate({ id: guestId, field: uniqueViolationField(error) });
          }
          throw error;
        }
        const tags = mergeTags(
          [],
          (input.tags ?? []).map((tag) => ({ tag })),
        );
        for (const entry of tags) {
          await client.query(
            "insert into guest_tag (id, tenant_id, guest_id, tag) values ($1, $2, $3, $4)",
            [newId("gtg"), actor.tenantId, guestId, entry.tag],
          );
        }
        const allergies = mergeAllergies(
          [],
          (input.allergies ?? []).map((entry) => ({
            allergen: entry.allergen,
            severity: entry.severity,
            notes: entry.notes ?? null,
          })),
        );
        for (const entry of allergies) {
          await client.query(
            `insert into guest_allergy (id, tenant_id, guest_id, allergen, severity, notes)
             values ($1, $2, $3, $4, $5, $6)`,
            [
              newId("gal"),
              actor.tenantId,
              guestId,
              entry.allergen,
              normalizeSeverity(entry.severity),
              entry.notes ?? null,
            ],
          );
        }
        for (const entry of input.consents ?? []) {
          await client.query(
            `insert into guest_consent
               (id, tenant_id, guest_id, channel, purpose, granted, source, created_at)
             values ($1, $2, $3, $4, $5, $6, $7, clock_timestamp())`,
            [
              newConsentId(),
              actor.tenantId,
              guestId,
              entry.channel,
              entry.purpose,
              entry.granted,
              entry.source ?? "staff",
            ],
          );
        }
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "guest.created",
          entity: "guest",
          entityId: guestId,
          after: {
            guestId,
            source: "staff",
            vip: input.vip === true,
            tagCount: tags.length,
            allergyCount: allergies.length,
            consentCount: (input.consents ?? []).length,
          },
          meta,
        });
        return { guest: await this.loadGuestDetail(client, guestId) };
      },
    );
    this.publishGuestChanged(venueId);
    return result;
  }

  async updateGuest(
    actor: Actor,
    venueId: string,
    guestId: string,
    input: UpdateGuestInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertVenue(actor, venueId, meta, "notes");
    if (input.vip !== undefined || input.allergies !== undefined) {
      await this.assertVenue(actor, venueId, meta, "allergies");
    }
    const phone = this.normalizePhoneValue(input.phone);
    const email = this.normalizeEmailValue(input.email);
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const existing = await this.lockGuest(client, guestId, { forUpdate: true });
        this.ensureMutable(existing);
        const duplicate = await this.findDuplicate(
          client,
          phone === undefined ? undefined : phone,
          email === undefined ? undefined : email,
          [guestId],
        );
        if (duplicate) {
          this.throwDuplicate(duplicate);
        }
        const beforeTags = await this.loadTagRows(client, guestId);
        const beforeAllergies = await this.loadAllergyRows(client, guestId);
        const sets: string[] = [];
        const values: unknown[] = [];
        const param = (value: unknown): string => {
          values.push(value);
          return `$${values.length}`;
        };
        if (input.name !== undefined) {
          sets.push(`name = ${param(input.name)}`);
        }
        if (phone !== undefined) {
          sets.push(`phone = ${param(phone)}`);
        }
        if (email !== undefined) {
          sets.push(`email = ${param(email)}`);
        }
        if (input.locale !== undefined) {
          sets.push(`locale = ${param(input.locale)}`);
        }
        if (input.vip !== undefined) {
          sets.push(`vip = ${param(input.vip)}`);
        }
        if (input.notes !== undefined) {
          sets.push(`notes = ${param(input.notes)}`);
        }
        sets.push("updated_at = now()");
        try {
          await client.query(
            `update guest set ${sets.join(", ")} where id = ${param(guestId)}`,
            values,
          );
        } catch (error) {
          if (isUniqueViolation(error)) {
            this.throwDuplicate({
              id: existing.id,
              field: uniqueViolationField(error),
            });
          }
          throw error;
        }
        let allergyInputs: GuestAllergyInput[] | undefined;
        if (input.tags !== undefined) {
          const merged = mergeTags(
            [],
            input.tags.map((tag) => ({ tag })),
          );
          await client.query("delete from guest_tag where guest_id = $1", [guestId]);
          for (const entry of merged) {
            await client.query(
              "insert into guest_tag (id, tenant_id, guest_id, tag) values ($1, $2, $3, $4)",
              [newId("gtg"), actor.tenantId, guestId, entry.tag],
            );
          }
        }
        if (input.allergies !== undefined) {
          const merged = mergeAllergies(
            [],
            input.allergies.map((entry) => ({
              allergen: entry.allergen,
              severity: entry.severity,
              notes: entry.notes ?? null,
            })),
          );
          allergyInputs = merged;
          await client.query("delete from guest_allergy where guest_id = $1", [guestId]);
          for (const entry of merged) {
            await client.query(
              `insert into guest_allergy (id, tenant_id, guest_id, allergen, severity, notes)
               values ($1, $2, $3, $4, $5, $6)`,
              [
                newId("gal"),
                actor.tenantId,
                guestId,
                entry.allergen,
                normalizeSeverity(entry.severity),
                entry.notes ?? null,
              ],
            );
          }
        }
        const afterTags = await this.loadTagRows(client, guestId);
        const afterAllergies = await this.loadAllergyRows(client, guestId);
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "guest.updated",
          entity: "guest",
          entityId: guestId,
          before: {
            vip: existing.vip,
            notes: existing.notes,
            tags: beforeTags.map((entry) => entry.tag),
            allergies: beforeAllergies.map((entry) => ({
              allergen: entry.allergen,
              severity: entry.severity,
            })),
          },
          after: {
            guestId,
            changedFields: Object.keys(input),
            vip: input.vip ?? existing.vip,
            notes: input.notes !== undefined ? input.notes : existing.notes,
            tags: afterTags.map((entry) => entry.tag),
            allergies: (allergyInputs ?? afterAllergies).map((entry) => ({
              allergen: entry.allergen,
              severity: entry.severity,
            })),
          },
          meta,
        });
        return { guest: await this.loadGuestDetail(client, guestId) };
      },
    );
    this.publishGuestChanged(venueId);
    return result;
  }

  async setConsent(
    actor: Actor,
    venueId: string,
    guestId: string,
    input: SetConsentInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertVenue(actor, venueId, meta, "notes");
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const guest = await this.lockGuest(client, guestId, { forUpdate: true });
        this.ensureMutable(guest);
        const beforeRows = await this.loadConsentRows(client, guestId);
        const before = beforeRows
          .filter((entry) => entry.channel === input.channel && entry.purpose === input.purpose)
          .at(-1);
        const consentId = newConsentId();
        const source = input.source ?? "staff";
        const inserted = await client.query<GuestConsentRow>(
          `insert into guest_consent
             (id, tenant_id, guest_id, channel, purpose, granted, source, created_at)
           values ($1, $2, $3, $4, $5, $6, $7, clock_timestamp())
           returning id, channel, purpose, granted, source, created_at`,
          [consentId, actor.tenantId, guestId, input.channel, input.purpose, input.granted, source],
        );
        await client.query("update guest set updated_at = now() where id = $1", [guestId]);
        const rows = await this.loadConsentRows(client, guestId);
        const records = rows.map(asConsentRecord);
        const state = latestConsentState(records);
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "guest.consent_updated",
          entity: "guest",
          entityId: guestId,
          before: {
            channel: input.channel,
            purpose: input.purpose,
            granted: before?.granted ?? null,
            source: before?.source ?? null,
          },
          after: {
            guestId,
            consentId,
            channel: input.channel,
            purpose: input.purpose,
            granted: input.granted,
            source,
          },
          meta,
        });
        return {
          consent: {
            id: inserted.rows[0]?.id ?? consentId,
            channel: input.channel,
            purpose: input.purpose,
            granted: input.granted,
            source,
            createdAt: toIso(inserted.rows[0]?.created_at ?? new Date()) as string,
          },
          consents: rows.map((entry) => ({
            id: entry.id,
            channel: entry.channel,
            purpose: entry.purpose,
            granted: entry.granted,
            source: entry.source,
            createdAt: toIso(entry.created_at) as string,
          })),
          consentState: state,
          marketingEligibility: {
            email: canSendMarketing(records, "email"),
            sms: canSendMarketing(records, "sms"),
          },
          transactionalEligibility: {
            email: canSendTransactional(records, "email"),
            sms: canSendTransactional(records, "sms"),
          },
        };
      },
    );
    this.publishGuestChanged(venueId);
    return result;
  }

  async setLegalHold(
    actor: Actor,
    venueId: string,
    guestId: string,
    input: LegalHoldInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertVenue(actor, venueId, meta, "privacy");
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const row = await this.lockGuest(client, guestId, { forUpdate: true });
        this.ensureMutable(row);
        const nextReason = input.held ? input.reason?.trim() || null : null;
        const changed = Boolean(row.legal_hold) !== input.held;
        if (changed) {
          const now = new Date();
          await client.query(
            `update guest
             set legal_hold = $2, legal_hold_reason = $3, legal_hold_at = $4,
                 updated_at = $5
             where id = $1`,
            [guestId, input.held, nextReason, input.held ? now : null, now],
          );
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "guest.legal_hold_changed",
            entity: "guest",
            entityId: guestId,
            before: {
              legalHold: Boolean(row.legal_hold),
              legalHoldReason: row.legal_hold_reason,
            },
            after: {
              guestId,
              legalHold: input.held,
              legalHoldReason: nextReason,
            },
            meta,
          });
        }
        return {
          changed,
          guest: await this.loadGuestDetail(client, guestId),
        };
      },
    );
    if (result.changed) {
      this.publishGuestChanged(venueId);
    }
    return result;
  }

  async mergeGuest(
    actor: Actor,
    venueId: string,
    primaryId: string,
    input: MergeGuestInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertVenue(actor, venueId, meta, "allergies");
    if (input.duplicateId === primaryId) {
      throw guestFieldProblem(
        "validation",
        "duplicateId",
        "same_guest",
        "Choose a different guest to merge.",
      );
    }
    const overridePhone = this.normalizePhoneValue(input.overrides?.phone, "overrides.phone");
    const overrideEmail = this.normalizeEmailValue(input.overrides?.email, "overrides.email");
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const [firstId, secondId] = [primaryId, input.duplicateId].sort();
        const lockedRows = await client.query<GuestRow>(
          `select id, tenant_id, name, phone, email, locale, vip, no_show_count, visits, notes,
                  merged_into_id, anonymized_at, deletion_requested_at, legal_hold,
                  legal_hold_reason, legal_hold_at, created_at, updated_at, deleted_at
           from guest
           where id = any($1::text[])
           order by id asc
           for update`,
          [[firstId, secondId]],
        );
        const byId = new Map(lockedRows.rows.map((row) => [row.id, row]));
        const primary = byId.get(primaryId);
        const duplicate = byId.get(input.duplicateId);
        if (!primary || primary.deleted_at) {
          throw guestFieldProblem("not_found", "id", "guest_not_found", "Guest not found.");
        }
        if (!duplicate || duplicate.deleted_at) {
          throw guestFieldProblem(
            "not_found",
            "duplicateId",
            "duplicate_not_found",
            "Guest to merge not found.",
          );
        }
        this.ensureMutable(primary);
        this.ensureMutable(duplicate);

        const primaryAllergies = (await this.loadAllergyRows(client, primary.id)).map(
          asAllergyInput,
        );
        const duplicateAllergies = (await this.loadAllergyRows(client, duplicate.id)).map(
          asAllergyInput,
        );
        const primaryTags = (await this.loadTagRows(client, primary.id)).map(asTagInput);
        const duplicateTags = (await this.loadTagRows(client, duplicate.id)).map(asTagInput);
        const mergedAllergies = mergeAllergies(primaryAllergies, duplicateAllergies);
        const mergedTags = mergeTags(primaryTags, duplicateTags);

        const nextName = input.overrides?.name ?? primary.name;
        const nextPhone =
          overridePhone !== undefined ? overridePhone : (primary.phone ?? duplicate.phone);
        const nextEmail =
          overrideEmail !== undefined ? overrideEmail : (primary.email ?? duplicate.email);
        const nextLocale = input.overrides?.locale ?? primary.locale;
        const nextNotes =
          input.overrides?.notes !== undefined
            ? input.overrides.notes
            : mergeNotes(primary.notes, duplicate.notes);
        const nextVip =
          input.overrides?.vip !== undefined ? input.overrides.vip : primary.vip || duplicate.vip;
        const nextVisits = primary.visits + duplicate.visits;
        const nextNoShowCount = primary.no_show_count + duplicate.no_show_count;

        const conflict = await this.findDuplicate(
          client,
          nextPhone ? (normalizePhone(nextPhone) ?? undefined) : undefined,
          nextEmail ? (normalizeEmail(nextEmail) ?? undefined) : undefined,
          [primary.id, duplicate.id],
        );
        if (conflict) {
          this.throwDuplicate(conflict);
        }

        const reservationTransfer = await client.query(
          "update reservation set guest_id = $1, updated_at = now() where guest_id = $2",
          [primary.id, duplicate.id],
        );
        const waitlistTransfer = await client.query(
          "update waitlist_entry set guest_id = $1 where guest_id = $2",
          [primary.id, duplicate.id],
        );
        const sessionTransfer = await client.query(
          "update table_session set guest_id = $1 where guest_id = $2",
          [primary.id, duplicate.id],
        );
        const notificationTransfer = await client.query(
          "update notification set guest_id = $1 where guest_id = $2",
          [primary.id, duplicate.id],
        );
        const exportTransfer = await client.query(
          "update guest_export set guest_id = $1 where guest_id = $2",
          [primary.id, duplicate.id],
        );
        const consentTransfer = await client.query(
          "update guest_consent set guest_id = $1 where guest_id = $2",
          [primary.id, duplicate.id],
        );
        await client.query("delete from guest_tag where guest_id = any($1::text[])", [
          [primary.id, duplicate.id],
        ]);
        await client.query("delete from guest_allergy where guest_id = any($1::text[])", [
          [primary.id, duplicate.id],
        ]);
        for (const entry of mergedTags) {
          await client.query(
            "insert into guest_tag (id, tenant_id, guest_id, tag) values ($1, $2, $3, $4)",
            [newId("gtg"), actor.tenantId, primary.id, entry.tag],
          );
        }
        for (const entry of mergedAllergies) {
          await client.query(
            `insert into guest_allergy (id, tenant_id, guest_id, allergen, severity, notes)
             values ($1, $2, $3, $4, $5, $6)`,
            [
              newId("gal"),
              actor.tenantId,
              primary.id,
              entry.allergen,
              normalizeSeverity(entry.severity),
              entry.notes ?? null,
            ],
          );
        }
        const deletedAt = new Date();
        await client.query(
          `update guest
           set name = $2, phone = null, email = null, notes = null, vip = false, visits = 0,
               no_show_count = 0, merged_into_id = $3, anonymized_at = $4, deleted_at = $4,
               deletion_requested_at = null, legal_hold = false, legal_hold_reason = null,
               legal_hold_at = null, updated_at = $4
           where id = $1`,
          [duplicate.id, "Invité anonymisé", primary.id, deletedAt],
        );
        try {
          await client.query(
            `update guest
             set name = $2, phone = $3, email = $4, locale = $5, vip = $6, notes = $7,
                 visits = $8, no_show_count = $9, updated_at = now()
             where id = $1`,
            [
              primary.id,
              nextName,
              nextPhone,
              nextEmail,
              nextLocale,
              nextVip,
              nextNotes,
              nextVisits,
              nextNoShowCount,
            ],
          );
        } catch (error) {
          if (isUniqueViolation(error)) {
            this.throwDuplicate({
              id: primary.id,
              field: uniqueViolationField(error),
            });
          }
          throw error;
        }
        const summary = {
          primaryId: primary.id,
          duplicateId: duplicate.id,
          visits: nextVisits,
          noShowCount: nextNoShowCount,
          reservationsTransferred: reservationTransfer.rowCount ?? 0,
          waitlistTransferred: waitlistTransfer.rowCount ?? 0,
          sessionsTransferred: sessionTransfer.rowCount ?? 0,
          notificationsTransferred: notificationTransfer.rowCount ?? 0,
          exportsTransferred: exportTransfer.rowCount ?? 0,
          consentsTransferred: consentTransfer.rowCount ?? 0,
          tags: mergedTags.map((entry) => entry.tag),
          allergies: mergedAllergies.map((entry) => entry.allergen),
        };
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "guest.merged",
          entity: "guest",
          entityId: primary.id,
          before: {
            primaryId: primary.id,
            duplicateId: duplicate.id,
            primaryVisits: primary.visits,
            duplicateVisits: duplicate.visits,
            primaryNoShowCount: primary.no_show_count,
            duplicateNoShowCount: duplicate.no_show_count,
          },
          after: {
            ...summary,
            duplicateAnonymized: true,
            mergedTags: mergedTags.map((entry) => entry.tag),
            mergedAllergies: mergedAllergies.map((entry) => ({
              allergen: entry.allergen,
              severity: entry.severity,
            })),
          },
          meta,
        });
        return {
          guest: await this.loadGuestDetail(client, primary.id),
          merged: summary,
        };
      },
    );
    this.publishGuestChanged(venueId);
    return result;
  }

  async exportGuest(
    actor: Actor,
    venueId: string,
    guestId: string,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertVenue(actor, venueId, meta, "privacy");
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const venue = await this.loadVenue(client, venueId);
        const row = await this.lockGuest(client, guestId);
        this.ensureMutable(row);
        const detail = await this.loadGuestDetail(client, guestId);
        const guest = detail as {
          id: string;
          name: string;
          phone: string | null;
          email: string | null;
          locale: string;
          vip: boolean;
          visits: number;
          noShowCount: number;
          notes: string | null;
          createdAt: string;
          updatedAt: string;
          allergies: Array<{
            id: string;
            allergen: string;
            severity: string;
            notes: string | null;
            createdAt: string;
          }>;
          tags: string[];
          consents: Array<{
            id: string;
            channel: string;
            purpose: string;
            granted: boolean;
            source: string;
            createdAt: string;
          }>;
          reservations: Array<Record<string, unknown>>;
          sessions: Array<Record<string, unknown>>;
          waitlistEntries: Array<Record<string, unknown>>;
          spendSummary: Record<string, unknown>;
          marketingEligibility: { email: boolean; sms: boolean };
        };
        const exportedAt = new Date();
        const exportPayload = {
          schemaVersion: 1,
          exportedAt: exportedAt.toISOString(),
          venue: { id: venue.id, name: venue.name, timezone: venue.timezone },
          guest: {
            id: guest.id,
            name: guest.name,
            phone: guest.phone,
            email: guest.email,
            locale: guest.locale,
            vip: guest.vip,
            visits: guest.visits,
            noShowCount: guest.noShowCount,
            notes: guest.notes,
            createdAt: guest.createdAt,
            updatedAt: guest.updatedAt,
          },
          allergies: guest.allergies,
          tags: guest.tags,
          consents: guest.consents,
          reservations: guest.reservations,
          sessions: guest.sessions,
          waitlistEntries: guest.waitlistEntries,
          spendSummary: guest.spendSummary,
          marketingEligibility: guest.marketingEligibility,
        };
        const csvPayload = guestExportCsv({
          guest: {
            id: guest.id,
            name: guest.name,
            phone: guest.phone,
            email: guest.email,
            locale: guest.locale,
            vip: guest.vip,
            visits: guest.visits,
            noShowCount: guest.noShowCount,
            notes: guest.notes,
            createdAt: guest.createdAt,
          },
          allergies: guest.allergies.map((entry) => ({
            id: entry.id,
            allergen: entry.allergen,
            severity: entry.severity,
            notes: entry.notes,
            createdAt: entry.createdAt,
          })),
          tags: guest.tags.map((tag) => ({ tag })),
          consents: guest.consents.map((entry) => ({
            id: entry.id,
            channel: entry.channel,
            purpose: entry.purpose,
            granted: entry.granted,
            source: entry.source,
            createdAt: entry.createdAt,
          })),
          reservations: guest.reservations.map((entry) => ({
            id: String(entry.id),
            status: String(entry.status),
            startAt: String(entry.startAt),
            partySize: Number(entry.partySize),
            source: String(entry.source),
            tableLabel: (entry.tableLabel as string | null | undefined) ?? null,
            notes: (entry.notes as string | null | undefined) ?? null,
            createdAt: String(entry.createdAt ?? ""),
          })),
          sessions: guest.sessions.map((entry) => ({
            id: String(entry.id),
            tableLabel: (entry.tableLabel as string | null | undefined) ?? null,
            openedAt: String(entry.openedAt),
            closedAt: (entry.closedAt as string | null | undefined) ?? null,
            covers: Number(entry.covers),
            checkTotalCents: (entry.checkTotalCents as number | null | undefined) ?? null,
          })),
        });
        const token = randomBytes(24).toString("hex");
        const tokenHash = hashToken(token);
        const exportId = newId("gex");
        const expiresAt = new Date(exportedAt.getTime() + EXPORT_TTL_MS);
        await client.query(
          `insert into guest_export
             (id, tenant_id, venue_id, guest_id, token_hash, json_payload, csv_payload,
              expires_at, created_by, created_at)
           values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10)`,
          [
            exportId,
            actor.tenantId,
            venueId,
            guestId,
            tokenHash,
            JSON.stringify(exportPayload),
            csvPayload,
            expiresAt,
            actor.userId,
            exportedAt,
          ],
        );
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "guest.exported",
          entity: "guest",
          entityId: guestId,
          after: {
            guestId,
            exportId,
            expiresAt: expiresAt.toISOString(),
            formats: ["json", "csv"],
            counts: {
              allergies: guest.allergies.length,
              tags: guest.tags.length,
              consents: guest.consents.length,
              reservations: guest.reservations.length,
              sessions: guest.sessions.length,
            },
          },
          meta,
        });
        return {
          export: {
            exportId,
            expiresAt: expiresAt.toISOString(),
            urls: {
              json: `/v1/public/guests/exports/${token}?format=json`,
              csv: `/v1/public/guests/exports/${token}?format=csv`,
            },
            counts: {
              allergies: guest.allergies.length,
              tags: guest.tags.length,
              consents: guest.consents.length,
              reservations: guest.reservations.length,
              sessions: guest.sessions.length,
            },
          },
        };
      },
    );
    return result;
  }

  async anonymizeGuest(
    actor: Actor,
    venueId: string,
    guestId: string,
    input: AnonymizeGuestInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertVenue(actor, venueId, meta, "privacy");
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const row = await this.lockGuest(client, guestId, { forUpdate: true });
        if (row.anonymized_at) {
          return {
            status: "anonymized",
            alreadyAnonymized: true,
            deletionRequestedAt: null,
            openReservationIds: [],
            openSessionIds: [],
            guest: await this.loadGuestDetail(client, guestId),
          };
        }
        if (row.legal_hold) {
          throw new ProblemException("conflict", {
            detail: "This guest is under legal hold and cannot be anonymized.",
            errors: [
              {
                field: "id",
                code: "legal_hold",
                message: "Release the legal hold before anonymizing this guest.",
              },
            ],
          });
        }
        const openReservations = await client.query<{ id: string; status: string }>(
          `select id, status from reservation
           where guest_id = $1 and status in ('pending', 'confirmed', 'seated')
           order by start_at asc, id asc`,
          [guestId],
        );
        const openSessions = await client.query<{ id: string }>(
          "select id from table_session where guest_id = $1 and status = 'open' order by opened_at asc",
          [guestId],
        );
        if (openReservations.rows.length > 0 || openSessions.rows.length > 0) {
          const requestedAt = row.deletion_requested_at ?? new Date();
          if (!row.deletion_requested_at) {
            await client.query(
              "update guest set deletion_requested_at = $2, updated_at = now() where id = $1",
              [guestId, requestedAt],
            );
            await appendAudit(client, {
              tenantId: actor.tenantId,
              venueId,
              actorId: actor.userId,
              action: "guest.deletion_requested",
              entity: "guest",
              entityId: guestId,
              before: { deletionRequestedAt: null },
              after: {
                guestId,
                deletionRequestedAt: requestedAt.toISOString(),
                openReservationIds: openReservations.rows.map((entry) => entry.id),
                openSessionIds: openSessions.rows.map((entry) => entry.id),
                reason: input.reason ?? null,
              },
              meta,
            });
          }
          return {
            status: "flagged",
            alreadyAnonymized: false,
            deletionRequestedAt: requestedAt.toISOString(),
            openReservationIds: openReservations.rows.map((entry) => entry.id),
            openSessionIds: openSessions.rows.map((entry) => entry.id),
            guest: await this.loadGuestDetail(client, guestId),
          };
        }
        const beforeDetail = await this.loadGuestDetail(client, guestId);
        const summary = beforeDetail as {
          spendSummary?: { closedCheckCount?: number };
          reservations?: unknown[];
          sessions?: unknown[];
        };
        await client.query("delete from guest_tag where guest_id = $1", [guestId]);
        await client.query("delete from guest_allergy where guest_id = $1", [guestId]);
        await client.query("delete from guest_consent where guest_id = $1", [guestId]);
        await client.query("delete from guest_export where guest_id = $1", [guestId]);
        await client.query(
          `update notification set payload = '{"redacted": true}'::jsonb where guest_id = $1`,
          [guestId],
        );
        await client.query(
          "update reservation set notes = null where guest_id = $1 and notes is not null",
          [guestId],
        );
        const anonymizedAt = new Date();
        await client.query(
          `update guest
           set name = 'Invité anonymisé', phone = null, email = null, notes = null, vip = false,
               locale = 'fr-CA', deletion_requested_at = null, legal_hold = false,
               legal_hold_reason = null, legal_hold_at = null, anonymized_at = $2,
               updated_at = $2
           where id = $1`,
          [guestId, anonymizedAt],
        );
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "guest.anonymized",
          entity: "guest",
          entityId: guestId,
          before: {
            deletionRequested: Boolean(row.deletion_requested_at),
            anonymized: false,
          },
          after: {
            guestId,
            anonymized: true,
            anonymizedAt: anonymizedAt.toISOString(),
            reason: input.reason ?? null,
            previousDeletionRequest: Boolean(row.deletion_requested_at),
            preservedReservations: summary.reservations?.length ?? 0,
            preservedSessions: summary.sessions?.length ?? 0,
            preservedClosedChecks: summary.spendSummary?.closedCheckCount ?? 0,
          },
          meta,
        });
        return {
          status: "anonymized",
          alreadyAnonymized: false,
          deletionRequestedAt: null,
          openReservationIds: [],
          openSessionIds: [],
          guest: await this.loadGuestDetail(client, guestId),
        };
      },
    );
    this.publishGuestChanged(venueId);
    return result;
  }

  async getPublicExport(
    token: string,
    query: PublicExportQuery,
  ): Promise<{ content: string; contentType: string; filename: string; expiresAt: string }> {
    if (token.length < 16 || token.length > 200) {
      throw new ProblemException("not_found", { detail: "Export link not found or expired." });
    }
    const tokenHash = hashToken(token);
    const rows = await this.database.query<{
      id: string;
      json_payload: Record<string, unknown>;
      csv_payload: string;
      expires_at: Date;
    }>(
      `select id, json_payload, csv_payload, expires_at
       from guest_export where token_hash = $1 limit 1`,
      [tokenHash],
    );
    const row = rows[0];
    if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
      throw new ProblemException("not_found", { detail: "Export link not found or expired." });
    }
    return {
      content: query.format === "csv" ? row.csv_payload : JSON.stringify(row.json_payload, null, 2),
      contentType:
        query.format === "csv" ? "text/csv; charset=utf-8" : "application/json; charset=utf-8",
      filename: `vif-${row.id}.${query.format}`,
      expiresAt: new Date(row.expires_at).toISOString(),
    };
  }
}
