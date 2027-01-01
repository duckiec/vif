import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  type AvailabilityJoin,
  type AvailabilityReservation,
  type AvailabilityTable,
  activePacingMaxCovers,
  bookedCoversAtSlot,
  canMarkNoShow,
  canUndoNoShow,
  computeRate,
  computeReservationAvailability,
  computeWaitlistSuggestions,
  computeWaitQuote,
  isPatioClosed,
  isSingleTableEligible,
  LARGE_PARTY_MIN,
  LARGE_PARTY_SERVICE_CHARGE_BPS,
  localDateIso,
  localMinutesOfDay,
  localTimeHHMM,
  normalizeEmail,
  normalizePhone,
  normalizeReservationSource,
  parseVenueLocalDateTime,
  phoneMatchDigits,
  type ReservationService,
  type ReservationSource,
  type SupportedLocale,
  serviceForLocalMinutes,
  serviceWindowForDate,
  tableHasConflict,
  turnTimeForParty,
  venueDayBounds,
  waitlistElapsedMinutes,
  weekdayForDateIso,
} from "@vif/domain";
import type { PoolClient } from "pg";
import { appendAudit } from "../audit/audit.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { DatabaseService } from "../database/database.service.js";
import { HostBoardService } from "../host-board/host-board.service.js";
import { HostBoardEventsService } from "../host-board/host-board-events.service.js";
import { ProblemException } from "../problem.js";
import {
  type NotificationChannel,
  NotificationsService,
  type NotificationTemplate,
  type SentNotification,
} from "./notifications.service.js";
import {
  type CreateReservationInput,
  type HostAvailabilityQuery,
  type MetricsQuery,
  type NoShowReservationInput,
  type PublicAvailabilityQuery,
  type PublicCreateReservationInput,
  type ReservationListQuery,
  reservationFieldProblem,
  type SeatReservationInput,
  type UpdateReservationInput,
  type WaitlistCreateInput,
  type WaitlistListQuery,
} from "./reservations.js";

interface VenueRow {
  id: string;
  tenant_id: string;
  name: string;
  slug: string | null;
  address: string | null;
  timezone: string;
  currency?: string;
}

interface GuestRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  locale: SupportedLocale;
  vip: boolean;
  no_show_count: number;
  visits: number;
}

interface PublishedTableRow extends AvailabilityTable {
  id: string;
  label: string;
  seats: number;
  shape: string;
  floor_id: string;
  floor_name: string;
  section_id: string;
  section_code: string;
  section_name: string;
  section_color: string;
  section_sort: number;
  floor_name_alias?: string;
}

interface ReservationListRow {
  id: string;
  guest_id: string | null;
  party_size: number;
  start_at: Date;
  duration_min: number;
  status: string;
  source: string;
  table_id: string | null;
  table_ids: unknown;
  public_code: string | null;
  approved_by: string | null;
  approval_reason: string | null;
  override_reason: string | null;
  deposit_required: boolean;
  service_charge_bps: number;
  notes: string | null;
  seated_at: Date | null;
  no_show_at: Date | null;
  cancelled_at: Date | null;
  cancel_reason: string | null;
  confirmation_sent_at: Date | null;
  reminder_sent_at: Date | null;
  created_at: Date;
  updated_at: Date;
  guest_name: string | null;
  guest_phone: string | null;
  guest_email: string | null;
  guest_locale: SupportedLocale | null;
  guest_vip: boolean | null;
  guest_no_show_count: number | null;
  guest_visits: number | null;
  allergies: unknown;
}

interface ReservationLockRow {
  id: string;
  guest_id: string | null;
  party_size: number;
  start_at: Date;
  duration_min: number;
  status: string;
  source: string;
  table_id: string | null;
  table_ids: unknown;
  public_code: string | null;
  approved_by: string | null;
  approval_reason: string | null;
  override_reason: string | null;
  deposit_required: boolean;
  service_charge_bps: number;
  notes: string | null;
  seated_at: Date | null;
  no_show_at: Date | null;
  cancelled_at: Date | null;
  cancel_reason: string | null;
  confirmation_sent_at: Date | null;
  reminder_sent_at: Date | null;
  manage_token_hash: string | null;
  created_at: Date;
  updated_at: Date;
}

interface WaitlistRow {
  id: string;
  guest_id: string | null;
  party_size: number;
  quoted_min: number;
  quoted_max: number;
  status: string;
  notes: string | null;
  actual_wait_min: number | null;
  called_at: Date | null;
  created_at: Date;
  seated_at: Date | null;
  guest_name: string | null;
  guest_phone: string | null;
  guest_email: string | null;
  guest_locale: SupportedLocale | null;
  guest_vip: boolean | null;
  allergies: unknown;
}

interface DuplicateGuestInfo {
  guestId: string;
  matchedBy: "email" | "phone";
  existingName: string;
  existingPhone: string | null;
  existingEmail: string | null;
  mergeSuggested: true;
  phoneMatches: boolean | null;
  emailMatches: boolean | null;
}

const RESERVATION_SELECT = `
  select r.id, r.guest_id, r.party_size, r.start_at, r.duration_min, r.status, r.source,
         r.table_id, r.table_ids, r.public_code, r.approved_by, r.approval_reason,
         r.override_reason, r.deposit_required, r.service_charge_bps, r.notes, r.seated_at,
         r.no_show_at, r.cancelled_at, r.cancel_reason, r.confirmation_sent_at,
         r.reminder_sent_at, r.created_at, r.updated_at,
         g.name as guest_name, g.phone as guest_phone, g.email as guest_email,
         g.locale as guest_locale, g.vip as guest_vip, g.no_show_count as guest_no_show_count,
         g.visits as guest_visits,
         coalesce((
           select json_agg(json_build_object('allergen', ga.allergen, 'severity', ga.severity)
                           order by ga.allergen)
           from guest_allergy ga where ga.guest_id = r.guest_id
         ), '[]'::json) as allergies
  from reservation r
  left join guest g on g.id = r.guest_id
`;

const RESERVATION_LOCK_COLUMNS = `
  id, guest_id, party_size, start_at, duration_min, status, source, table_id, table_ids,
  public_code, approved_by, approval_reason, override_reason, deposit_required,
  service_charge_bps, notes, seated_at, no_show_at, cancelled_at, cancel_reason,
  confirmation_sent_at, reminder_sent_at, manage_token_hash, created_at, updated_at
`;

const WAITLIST_SELECT = `
  select w.id, w.guest_id, w.party_size, w.quoted_min, w.quoted_max, w.status, w.notes,
         w.actual_wait_min, w.called_at, w.created_at, w.seated_at,
         g.name as guest_name, g.phone as guest_phone, g.email as guest_email,
         g.locale as guest_locale, g.vip as guest_vip,
         coalesce((
           select json_agg(json_build_object('allergen', ga.allergen, 'severity', ga.severity)
                           order by ga.allergen)
           from guest_allergy ga where ga.guest_id = w.guest_id
         ), '[]'::json) as allergies
  from waitlist_entry w
  left join guest g on g.id = w.guest_id
`;

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

function toIso(value: Date | null | undefined): string | null {
  return value ? new Date(value).toISOString() : null;
}

function asTableIds(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

function asAllergies(value: unknown): Array<{ allergen: string; severity: string }> {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(
    (entry): entry is { allergen: string; severity: string } =>
      typeof entry === "object" &&
      entry !== null &&
      "allergen" in entry &&
      "severity" in entry &&
      typeof entry.allergen === "string" &&
      typeof entry.severity === "string",
  );
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function generatePublicCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(6);
  let code = "";
  for (let index = 0; index < 6; index += 1) {
    code += alphabet[(bytes[index] ?? 0) % alphabet.length];
  }
  return `VIF-${code}`;
}

@Injectable()
export class ReservationsService {
  private readonly availabilityCache = new Map<
    string,
    { expiresAt: number; value: Record<string, unknown> }
  >();
  private readonly availabilityInFlight = new Map<string, Promise<Record<string, unknown>>>();
  private readonly availabilityGeneration = new Map<string, number>();

  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
    @Inject(HostBoardEventsService) private readonly events: HostBoardEventsService,
    @Inject(HostBoardService) private readonly hostBoard: HostBoardService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
  ) {}

  /** Invalidates cached/single-flight public availability for a venue after a write. */
  private invalidateAvailability(venueId: string): void {
    const next = (this.availabilityGeneration.get(venueId) ?? 0) + 1;
    this.availabilityGeneration.set(venueId, next);
    const prefix = `${venueId}|public|`;
    for (const key of this.availabilityCache.keys()) {
      if (key.startsWith(prefix)) {
        this.availabilityCache.delete(key);
      }
    }
  }

  private isManager(actor: Actor | null): boolean {
    return actor ? actor.roles.includes("manager") || actor.roles.includes("owner") : false;
  }

  private publish(
    venueId: string,
    action:
      | "reservation"
      | "reservation.seated"
      | "reservation.cancelled"
      | "reservation.no_show"
      | "reservation.moved"
      | "waitlist",
    tableId: string | null,
  ): void {
    this.events.publish(venueId, {
      type: "host_board.updated",
      venueId,
      action,
      tableId: tableId ?? "",
      occurredAt: new Date().toISOString(),
    });
  }

  private async serverNow(client: PoolClient): Promise<Date> {
    const result = await client.query<{ now: Date }>("select now() as now");
    return new Date(result.rows[0]?.now ?? new Date());
  }

  private async loadVenue(client: PoolClient, venueId: string): Promise<VenueRow> {
    const result = await client.query<VenueRow>(
      "select id, tenant_id, name, slug, address, timezone, currency from venue where id = $1",
      [venueId],
    );
    const venue = result.rows[0];
    if (!venue) {
      throw new ProblemException("not_found", { detail: "Venue not found." });
    }
    return venue;
  }

  private async loadVenueBySlug(slug: string): Promise<VenueRow> {
    const result = await this.database.query<VenueRow>(
      "select id, tenant_id, name, slug, address, timezone, currency from venue where slug = $1 limit 1",
      [slug],
    );
    const venue = result[0];
    if (!venue) {
      throw new ProblemException("not_found", { detail: "Venue not found." });
    }
    return venue;
  }

  private async loadPublishedTables(
    client: PoolClient,
    venueId: string,
  ): Promise<PublishedTableRow[]> {
    const result = await client.query<{
      id: string;
      label: string;
      seats: number;
      shape: string;
      status: string;
      floor_id: string;
      floor_name: string;
      section_id: string;
      section_code: string;
      section_name: string;
      section_color: string;
      section_sort: number;
    }>(
      `select t.id, t.label, t.seats, t.shape, t.status, t.floor_id,
              f.name as floor_name, t.section_id, s.code as section_code,
              s.name as section_name, s.color as section_color, s.sort_order as section_sort
       from "table" t
       join floor f on f.id = t.floor_id
       join section s on s.id = t.section_id
       where t.venue_id = $1
         and f.status = 'published'
         and f.version = (
           select max(f2.version) from floor f2
           where f2.venue_id = f.venue_id and f2.name = f.name and f2.status = 'published'
         )
       order by f.name asc, s.sort_order asc, s.code asc, t.label asc`,
      [venueId],
    );
    return result.rows.map((row) => ({
      ...row,
      floorId: row.floor_id,
      floorName: row.floor_name,
      sectionId: row.section_id,
      sectionCode: row.section_code,
    }));
  }

  private toAvailabilityTables(rows: PublishedTableRow[]): AvailabilityTable[] {
    return rows.map((row) => ({
      id: row.id,
      label: row.label,
      seats: row.seats,
      shape: row.shape,
      floorId: row.floor_id,
      floorName: row.floor_name,
      sectionId: row.section_id,
      sectionCode: row.section_code,
      status: row.status,
    }));
  }

  private async loadJoins(client: PoolClient, venueId: string): Promise<AvailabilityJoin[]> {
    const result = await client.query<{ table_a_id: string; table_b_id: string }>(
      "select table_a_id, table_b_id from table_join where venue_id = $1 order by created_at asc, id asc",
      [venueId],
    );
    return result.rows.map((row) => ({ tableAId: row.table_a_id, tableBId: row.table_b_id }));
  }

  private async loadPacingRules(
    client: PoolClient,
    venueId: string,
  ): Promise<
    Array<{
      dayOfWeek: number | null;
      service: string;
      startMinute: number;
      endMinute: number;
      slotMinutes: number;
      maxCovers: number;
    }>
  > {
    const result = await client.query<{
      day_of_week: number | null;
      service: string;
      start_minute: number;
      end_minute: number;
      slot_minutes: number;
      max_covers: number;
    }>(
      `select day_of_week, service, start_minute, end_minute, slot_minutes, max_covers
       from reservation_pacing_rule
       where venue_id = $1
       order by created_at asc, id asc`,
      [venueId],
    );
    return result.rows.map((row) => ({
      dayOfWeek: row.day_of_week,
      service: row.service,
      startMinute: row.start_minute,
      endMinute: row.end_minute,
      slotMinutes: row.slot_minutes,
      maxCovers: row.max_covers,
    }));
  }

  private async loadAvailabilityReservations(
    client: PoolClient,
    venueId: string,
    dateIso: string,
    timeZone: string,
    now: Date,
  ): Promise<AvailabilityReservation[]> {
    const bounds = venueDayBounds(dateIso, timeZone);
    if (!bounds) {
      return [];
    }
    const from = new Date(bounds.start.getTime() - 8 * 3_600_000);
    const to = new Date(bounds.end.getTime() + 12 * 3_600_000);
    const result = await client.query<{
      id: string;
      start_at: Date;
      duration_min: number;
      party_size: number;
      status: string;
      table_id: string | null;
      table_ids: unknown;
    }>(
      `select id, start_at, duration_min, party_size, status, table_id, table_ids
       from reservation
       where venue_id = $1
         and start_at >= $2
         and start_at < $3
         and status in ('pending', 'confirmed', 'seated')
       order by start_at asc, id asc`,
      [venueId, from, to],
    );
    const reservations: AvailabilityReservation[] = result.rows.map((row) => ({
      id: row.id,
      startAt: new Date(row.start_at).toISOString(),
      durationMin: row.duration_min,
      partySize: row.party_size,
      status: row.status,
      tableId: row.table_id,
      tableIds: asTableIds(row.table_ids),
    }));
    const sessions = await client.query<{
      id: string;
      table_id: string;
      covers: number;
      opened_at: Date;
    }>(
      `select id, table_id, covers, opened_at
       from table_session
       where venue_id = $1 and status = 'open'
       order by opened_at asc, id asc`,
      [venueId],
    );
    for (const session of sessions.rows) {
      const openedAt = new Date(session.opened_at);
      const endMs = Math.max(openedAt.getTime() + 105 * 60_000, now.getTime() + 30 * 60_000);
      const durationMin = Math.max(15, Math.ceil((endMs - openedAt.getTime()) / 60_000));
      reservations.push({
        id: `session:${session.id}`,
        startAt: openedAt.toISOString(),
        durationMin,
        partySize: session.covers,
        status: "seated",
        tableId: session.table_id,
        tableIds: [],
      });
    }
    return reservations;
  }

  private async loadAvailabilityContext(
    client: PoolClient,
    venue: VenueRow,
    dateIso: string,
    now: Date,
  ): Promise<{
    tableRows: PublishedTableRow[];
    tables: AvailabilityTable[];
    joins: AvailabilityJoin[];
    reservations: AvailabilityReservation[];
    pacingRules: Awaited<ReturnType<ReservationsService["loadPacingRules"]>>;
  }> {
    const tableRows = await this.loadPublishedTables(client, venue.id);
    const joins = await this.loadJoins(client, venue.id);
    const reservations = await this.loadAvailabilityReservations(
      client,
      venue.id,
      dateIso,
      venue.timezone,
      now,
    );
    const pacingRules = await this.loadPacingRules(client, venue.id);
    return {
      tableRows,
      tables: this.toAvailabilityTables(tableRows),
      joins,
      reservations,
      pacingRules,
    };
  }

  private async resolveInputStart(
    input: { startAt?: string | undefined; date?: string | undefined; time?: string | undefined },
    venue: VenueRow,
  ): Promise<{ startAt: Date; dateIso: string; time: string; localMinutes: number }> {
    if (input.date && input.time) {
      const parsed = parseVenueLocalDateTime(input.date, input.time, venue.timezone);
      if (!parsed) {
        throw reservationFieldProblem(
          "validation",
          "time",
          "dst_nonexistent_time",
          "This local time does not exist in the venue timezone because of the daylight saving transition.",
        );
      }
      return {
        startAt: parsed,
        dateIso: input.date,
        time: input.time,
        localMinutes: localMinutesOfDay(parsed, venue.timezone),
      };
    }
    if (input.startAt) {
      const parsed = new Date(input.startAt);
      if (Number.isNaN(parsed.getTime())) {
        throw reservationFieldProblem(
          "validation",
          "startAt",
          "invalid_start_at",
          "startAt must be a valid ISO 8601 timestamp.",
        );
      }
      const dateIso = localDateIso(parsed, venue.timezone);
      return {
        startAt: parsed,
        dateIso,
        time: localTimeHHMM(parsed, venue.timezone),
        localMinutes: localMinutesOfDay(parsed, venue.timezone),
      };
    }
    throw reservationFieldProblem(
      "validation",
      "startAt",
      "start_required",
      "Provide startAt or both date and time.",
    );
  }

  private async matchExistingGuest(
    client: PoolClient,
    emailNorm: string,
    phoneNormalized: string,
  ): Promise<GuestRow | null> {
    if (!emailNorm && !phoneNormalized) {
      return null;
    }
    const result = await client.query<GuestRow>(
      `select id, name, phone, email, locale, vip, no_show_count, visits
       from guest
       where deleted_at is null
         and anonymized_at is null
         and merged_into_id is null
         and (
           ($1 <> '' and email_normalized = $1)
           or ($2 <> '' and phone_normalized = $2)
         )
       order by
         case when $1 <> '' and email_normalized = $1 then 0 else 1 end,
         updated_at desc
       limit 1`,
      [emailNorm, phoneNormalized],
    );
    return result.rows[0] ?? null;
  }

  private async resolveOrCreateGuest(
    client: PoolClient,
    tenantId: string,
    input: {
      guestId?: string | undefined;
      firstName?: string | undefined;
      lastName?: string | undefined;
      guestName?: string | undefined;
      phone?: string | undefined;
      email?: string | undefined;
      locale?: SupportedLocale | undefined;
    },
  ): Promise<{ guest: GuestRow; duplicateGuest: DuplicateGuestInfo | null }> {
    if (input.guestId) {
      const result = await client.query<GuestRow>(
        `select id, name, phone, email, locale, vip, no_show_count, visits
         from guest
         where id = $1 and deleted_at is null`,
        [input.guestId],
      );
      const guest = result.rows[0];
      if (!guest) {
        throw reservationFieldProblem(
          "validation",
          "guestId",
          "guest_not_found",
          "Guest not found.",
        );
      }
      return { guest, duplicateGuest: null };
    }
    const name =
      input.guestName?.trim() ||
      [input.firstName?.trim(), input.lastName?.trim()].filter(Boolean).join(" ").trim();
    if (!name) {
      throw reservationFieldProblem(
        "validation",
        "guestName",
        "name_required",
        "A guest name is required.",
      );
    }
    let phoneNorm: string | null = null;
    if (input.phone?.trim()) {
      phoneNorm = normalizePhone(input.phone);
      if (!phoneNorm) {
        throw reservationFieldProblem(
          "validation",
          "phone",
          "invalid_phone",
          "Enter a valid phone number.",
        );
      }
    }
    let emailNorm: string | null = null;
    if (input.email?.trim()) {
      emailNorm = normalizeEmail(input.email);
      if (!emailNorm) {
        throw reservationFieldProblem(
          "validation",
          "email",
          "invalid_email",
          "Enter a valid email address.",
        );
      }
    }
    const emailMatch = emailNorm ?? "";
    const phoneDigits = phoneNorm ? phoneMatchDigits(phoneNorm) : "";
    const matched = await this.matchExistingGuest(client, emailMatch, phoneNorm ?? "");
    if (matched) {
      const matchedBy: "email" | "phone" =
        emailNorm && normalizeEmail(matched.email) === emailNorm ? "email" : "phone";
      const updated = await client.query<GuestRow>(
        `update guest
         set phone = coalesce(phone, $2),
             email = coalesce(email, $3),
             locale = $4,
             updated_at = now()
         where id = $1
         returning id, name, phone, email, locale, vip, no_show_count, visits`,
        [matched.id, phoneNorm, emailNorm, input.locale ?? matched.locale],
      );
      return {
        guest: updated.rows[0] ?? matched,
        duplicateGuest: {
          guestId: matched.id,
          matchedBy,
          existingName: matched.name,
          existingPhone: matched.phone,
          existingEmail: matched.email,
          mergeSuggested: true,
          phoneMatches: phoneDigits ? phoneMatchDigits(matched.phone) === phoneDigits : null,
          emailMatches: emailNorm ? normalizeEmail(matched.email) === emailNorm : null,
        },
      };
    }
    const guestId = newId("gst");
    const inserted = await client.query<GuestRow>(
      `insert into guest (id, tenant_id, name, phone, email, locale)
       values ($1, $2, $3, $4, $5, $6)
       returning id, name, phone, email, locale, vip, no_show_count, visits`,
      [guestId, tenantId, name, phoneNorm, emailNorm, input.locale ?? "fr-CA"],
    );
    const guest = inserted.rows[0];
    if (!guest) {
      throw new ProblemException("internal", { detail: "Guest could not be created." });
    }
    return { guest, duplicateGuest: null };
  }

  private guestPayload(guest: GuestRow): Record<string, unknown> {
    return {
      id: guest.id,
      name: guest.name,
      phone: guest.phone,
      email: guest.email,
      locale: guest.locale,
      vip: guest.vip,
      noShowCount: guest.no_show_count,
      visits: guest.visits,
    };
  }

  private async loadTableLabelMap(
    client: PoolClient,
    venueId: string,
  ): Promise<Map<string, string>> {
    const result = await client.query<{ id: string; label: string }>(
      'select id, label from "table" where venue_id = $1',
      [venueId],
    );
    return new Map(result.rows.map((row) => [row.id, row.label]));
  }

  private async loadTableSectionMap(
    client: PoolClient,
    venueId: string,
  ): Promise<Map<string, string>> {
    const result = await client.query<{ id: string; code: string }>(
      'select t.id, s.code from "table" t join section s on s.id = t.section_id where t.venue_id = $1',
      [venueId],
    );
    return new Map(result.rows.map((row) => [row.id, row.code]));
  }

  private mapReservationRow(
    row: ReservationListRow,
    venue: VenueRow,
    tableLabels: Map<string, string>,
    now: Date,
  ): Record<string, unknown> {
    const storedIds = asTableIds(row.table_ids);
    const tableIds = storedIds.length > 0 ? storedIds : row.table_id ? [row.table_id] : [];
    const labels = tableIds
      .map((id) => tableLabels.get(id))
      .filter((label): label is string => Boolean(label));
    return {
      id: row.id,
      publicCode: row.public_code,
      guestId: row.guest_id,
      guest: row.guest_id
        ? {
            id: row.guest_id,
            name: row.guest_name,
            phone: row.guest_phone,
            email: row.guest_email,
            locale: row.guest_locale ?? "fr-CA",
            vip: row.guest_vip === true,
            noShowCount: row.guest_no_show_count ?? 0,
            visits: row.guest_visits ?? 0,
          }
        : null,
      partySize: row.party_size,
      startAt: new Date(row.start_at).toISOString(),
      durationMin: row.duration_min,
      status: row.status,
      source: row.source,
      tableId: row.table_id,
      tableIds,
      tableLabels: labels,
      tableLabel: row.table_id ? (tableLabels.get(row.table_id) ?? labels[0] ?? null) : null,
      serviceChargeBps: row.service_charge_bps,
      depositRequired: row.deposit_required,
      approvalRequired: row.status === "pending" && row.party_size >= LARGE_PARTY_MIN,
      approvedBy: row.approved_by,
      approvalReason: row.approval_reason,
      overrideReason: row.override_reason,
      overbooked: Boolean(row.override_reason),
      notes: row.notes,
      seatedAt: toIso(row.seated_at),
      noShowAt: toIso(row.no_show_at),
      cancelledAt: toIso(row.cancelled_at),
      cancelReason: row.cancel_reason,
      confirmationSentAt: toIso(row.confirmation_sent_at),
      reminderSentAt: toIso(row.reminder_sent_at),
      createdAt: toIso(row.created_at),
      updatedAt: toIso(row.updated_at),
      allergies: asAllergies(row.allergies),
      canUndoNoShow:
        row.status === "no_show" && row.no_show_at
          ? canUndoNoShow(new Date(row.no_show_at), now)
          : false,
      venue: {
        id: venue.id,
        name: venue.name,
        slug: venue.slug,
        address: venue.address,
        timezone: venue.timezone,
      },
    };
  }

  private async loadReservationDto(
    client: PoolClient,
    venue: VenueRow,
    reservationId: string,
    now?: Date,
  ): Promise<Record<string, unknown>> {
    const result = await client.query<ReservationListRow>(
      `${RESERVATION_SELECT} where r.id = $1 and r.venue_id = $2`,
      [reservationId, venue.id],
    );
    const row = result.rows[0];
    if (!row) {
      throw new ProblemException("not_found", { detail: "Reservation not found." });
    }
    const labels = await this.loadTableLabelMap(client, venue.id);
    const serverNow = now ?? (await this.serverNow(client));
    return this.mapReservationRow(row, venue, labels, serverNow);
  }

  private async lockReservation(
    client: PoolClient,
    venueId: string,
    reservationId: string,
  ): Promise<ReservationLockRow> {
    const result = await client.query<ReservationLockRow>(
      `select ${RESERVATION_LOCK_COLUMNS}
       from reservation
       where id = $1 and venue_id = $2
       for update`,
      [reservationId, venueId],
    );
    const row = result.rows[0];
    if (!row) {
      throw reservationFieldProblem(
        "not_found",
        "id",
        "reservation_not_found",
        "Reservation not found.",
      );
    }
    return row;
  }

  private async sendReservationMessage(
    client: PoolClient,
    input: {
      tenantId: string;
      venue: VenueRow;
      guest: GuestRow | null;
      reservation: {
        id: string;
        publicCode: string | null;
        partySize: number;
        startAt: Date | string;
      };
      template: NotificationTemplate;
      locale?: SupportedLocale;
      channels?: ReadonlyArray<NotificationChannel>;
      now: Date;
    },
  ): Promise<SentNotification[]> {
    if (!input.guest) {
      return [];
    }
    return this.notifications.send(client, {
      tenantId: input.tenantId,
      venue: {
        id: input.venue.id,
        name: input.venue.name,
        address: input.venue.address,
        timezone: input.venue.timezone,
      },
      guest: {
        id: input.guest.id,
        name: input.guest.name,
        email: input.guest.email,
        phone: input.guest.phone,
        locale: input.guest.locale,
      },
      reservation: input.reservation,
      template: input.template,
      ...(input.locale ? { locale: input.locale } : {}),
      ...(input.channels ? { channels: input.channels } : {}),
      now: input.now,
    });
  }

  private async uniquePublicCode(client: PoolClient, venueId: string): Promise<string> {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const code = generatePublicCode();
      const exists = await client.query<{ exists: boolean }>(
        "select exists(select 1 from reservation where venue_id = $1 and public_code = $2) as exists",
        [venueId, code],
      );
      if (!exists.rows[0]?.exists) {
        return code;
      }
    }
    throw new ProblemException("internal", { detail: "Reservation code could not be generated." });
  }

  private async pickDirectTableIds(input: {
    tables: AvailabilityTable[];
    joins: AvailabilityJoin[];
    reservations: AvailabilityReservation[];
    dateIso: string;
    partySize: number;
    startAt: Date;
    durationMin: number;
    excludeReservationId?: string;
  }): Promise<string[]> {
    const usable = input.tables.filter(
      (table) => table.status !== "blocked" && !isPatioClosed(input.dateIso, table.floorName),
    );
    const freeSingles = usable
      .filter(
        (table) =>
          isSingleTableEligible(table, input.partySize) &&
          !tableHasConflict(
            input.reservations,
            [table.id],
            input.startAt,
            input.durationMin,
            input.excludeReservationId,
          ),
      )
      .sort((a, b) => {
        if (a.seats !== b.seats) {
          return a.seats - b.seats;
        }
        return a.label.localeCompare(b.label);
      });
    if (freeSingles[0]) {
      return [freeSingles[0].id];
    }
    if (input.partySize >= 4) {
      const byId = new Map(usable.map((table) => [table.id, table]));
      const pairs: Array<{ ids: string[]; seats: number; label: string }> = [];
      for (const join of input.joins) {
        if (join.tableAId === join.tableBId) {
          continue;
        }
        const first = byId.get(join.tableAId);
        const second = byId.get(join.tableBId);
        if (!first || !second || first.seats + second.seats < input.partySize) {
          continue;
        }
        if (
          tableHasConflict(
            input.reservations,
            [first.id, second.id],
            input.startAt,
            input.durationMin,
            input.excludeReservationId,
          )
        ) {
          continue;
        }
        const sorted = [first, second].sort((a, b) => a.label.localeCompare(b.label));
        pairs.push({
          ids: sorted.map((table) => table.id),
          seats: first.seats + second.seats,
          label: sorted.map((table) => table.label).join("+"),
        });
      }
      pairs.sort((a, b) =>
        a.seats !== b.seats ? a.seats - b.seats : a.label.localeCompare(b.label),
      );
      if (pairs[0]) {
        return pairs[0].ids;
      }
    }
    return [];
  }

  private async resolveTableAssignment(
    client: PoolClient,
    input: {
      venue: VenueRow;
      partySize: number;
      startAt: Date;
      dateIso: string;
      time: string;
      localMinutes: number;
      requestedTableIds: string[];
      override: boolean;
      canOverride: boolean;
      isPublic: boolean;
      excludeReservationId?: string;
      now: Date;
    },
  ): Promise<{ tableId: string | null; tableIds: string[] }> {
    const context = await this.loadAvailabilityContext(
      client,
      input.venue,
      input.dateIso,
      input.now,
    );
    const tablesById = new Map(context.tables.map((table) => [table.id, table]));
    const service = serviceForLocalMinutes(input.localMinutes);
    const window = service ? serviceWindowForDate(input.dateIso, service) : null;
    let availability: ReturnType<typeof computeReservationAvailability> | null = null;
    if (service && window) {
      availability = computeReservationAvailability({
        dateIso: input.dateIso,
        timeZone: input.venue.timezone,
        service,
        partySize: input.partySize,
        tables: context.tables,
        joins: context.joins,
        reservations: context.reservations,
        pacingRules: context.pacingRules,
        ...(input.excludeReservationId ? { excludeReservationId: input.excludeReservationId } : {}),
        ...(input.isPublic ? { notBefore: input.now } : {}),
      });
    }

    if (input.isPublic) {
      if (!service || !window || !availability) {
        throw reservationFieldProblem(
          "validation",
          "time",
          "outside_service_hours",
          "The selected time is outside service hours.",
        );
      }
      if (availability.closed) {
        throw reservationFieldProblem(
          "validation",
          "time",
          "closed_day",
          "The venue is closed for this service.",
        );
      }
      if (!availability.allTimes.includes(input.time)) {
        throw reservationFieldProblem(
          "validation",
          "time",
          "outside_service_hours",
          "Choose an available 15-minute slot within service hours.",
        );
      }
      const slot = availability.slots.find((entry) => entry.time === input.time);
      if (!slot || slot.options.length === 0) {
        throw reservationFieldProblem(
          "conflict",
          "time",
          "slot_unavailable",
          "No table is available for this party at the requested time.",
        );
      }
      const option = slot.options[0];
      if (!option) {
        throw reservationFieldProblem(
          "conflict",
          "time",
          "slot_unavailable",
          "No table is available for this party at the requested time.",
        );
      }
      return { tableId: option.tableIds[0] ?? null, tableIds: option.tableIds };
    }

    const durationMin = turnTimeForParty(input.partySize);
    const requested = input.requestedTableIds;
    const withinWindow = Boolean(availability?.allTimes.includes(input.time));
    let pacingExceeded = false;
    if (
      service &&
      window &&
      availability &&
      withinWindow &&
      input.localMinutes >= window.startMinute &&
      input.localMinutes <= window.lastSeatingMinute
    ) {
      const slotMinute = Math.floor(input.localMinutes / 15) * 15;
      const maxCovers = activePacingMaxCovers(
        context.pacingRules,
        weekdayForDateIso(input.dateIso),
        service,
        slotMinute,
        availability.defaultPacingMaxCovers,
      );
      const booked = bookedCoversAtSlot(
        context.reservations,
        input.dateIso,
        input.venue.timezone,
        slotMinute,
        input.excludeReservationId,
      );
      pacingExceeded = booked + input.partySize > maxCovers;
    }

    if (requested.length > 0) {
      const unique = [...new Set(requested)];
      if (unique.length !== requested.length) {
        throw reservationFieldProblem(
          "validation",
          "tableIds",
          "duplicate_table",
          "A table can only appear once in a reservation.",
        );
      }
      const selectedTables = unique.map((id) => tablesById.get(id));
      if (selectedTables.some((table) => !table)) {
        throw reservationFieldProblem(
          "validation",
          "tableId",
          "table_not_found",
          "Table not found.",
        );
      }
      const tables = selectedTables as AvailabilityTable[];
      for (const table of tables) {
        if (table.status === "blocked" || isPatioClosed(input.dateIso, table.floorName)) {
          throw reservationFieldProblem(
            "validation",
            "tableId",
            "table_unavailable",
            `Table ${table.label} is not available for reservations.`,
          );
        }
      }
      const totalSeats = tables.reduce((sum, table) => sum + table.seats, 0);
      if (totalSeats < input.partySize) {
        throw reservationFieldProblem(
          "validation",
          "tableId",
          "table_too_small",
          "The selected table does not seat this party.",
        );
      }
      if (tables.length === 1 && input.partySize <= 2) {
        const onlyTable = tables[0];
        if (!onlyTable || !isSingleTableEligible(onlyTable, input.partySize)) {
          throw reservationFieldProblem(
            "validation",
            "tableId",
            "table_not_eligible",
            "Parties of two must use a 2-top, high-top, or counter.",
          );
        }
      }
      if (tables.length > 1) {
        if (tables.length !== 2) {
          throw reservationFieldProblem(
            "validation",
            "tableIds",
            "invalid_combination",
            "A reservation can combine at most two tables.",
          );
        }
        const firstTable = tables[0];
        const secondTable = tables[1];
        if (!firstTable || !secondTable) {
          throw reservationFieldProblem(
            "validation",
            "tableIds",
            "invalid_combination",
            "A reservation can combine at most two tables.",
          );
        }
        const pairExists = context.joins.some(
          (join) =>
            (join.tableAId === firstTable.id && join.tableBId === secondTable.id) ||
            (join.tableAId === secondTable.id && join.tableBId === firstTable.id),
        );
        if (!pairExists) {
          throw reservationFieldProblem(
            "validation",
            "tableIds",
            "table_not_joinable",
            "The selected tables are not joinable.",
          );
        }
      }
      const conflict = tableHasConflict(
        context.reservations,
        unique,
        input.startAt,
        durationMin,
        input.excludeReservationId,
      );
      if (conflict && !input.override) {
        throw reservationFieldProblem(
          "conflict",
          "tableId",
          "table_conflict",
          "This table is already occupied at that time.",
        );
      }
      if (conflict && input.override && !input.canOverride) {
        throw reservationFieldProblem(
          "forbidden",
          "tableId",
          "override_forbidden",
          "Only a manager can override a reservation conflict.",
        );
      }
      if (pacingExceeded && !input.override) {
        throw reservationFieldProblem(
          "conflict",
          "startAt",
          "pacing_limit",
          "The requested time exceeds the venue pacing limit.",
        );
      }
      if (pacingExceeded && input.override && !input.canOverride) {
        throw reservationFieldProblem(
          "forbidden",
          "startAt",
          "override_forbidden",
          "Only a manager can override the pacing limit.",
        );
      }
      return { tableId: unique[0] ?? null, tableIds: unique };
    }

    if (availability && withinWindow) {
      const slot = availability.slots.find((entry) => entry.time === input.time);
      const firstOption = slot?.options[0];
      if (firstOption) {
        return {
          tableId: firstOption.tableIds[0] ?? null,
          tableIds: firstOption.tableIds,
        };
      }
      if (!input.override) {
        throw reservationFieldProblem(
          "conflict",
          "time",
          "slot_unavailable",
          "No table is available for this party at the requested time.",
        );
      }
      if (!input.canOverride) {
        throw reservationFieldProblem(
          "forbidden",
          "time",
          "override_forbidden",
          "Only a manager can override the booking limit.",
        );
      }
      return { tableId: null, tableIds: [] };
    }

    const direct = await this.pickDirectTableIds({
      tables: context.tables,
      joins: context.joins,
      reservations: context.reservations,
      dateIso: input.dateIso,
      partySize: input.partySize,
      startAt: input.startAt,
      durationMin,
      ...(input.excludeReservationId ? { excludeReservationId: input.excludeReservationId } : {}),
    });
    if (direct.length > 0) {
      return { tableId: direct[0] ?? null, tableIds: direct };
    }
    if (input.override) {
      if (!input.canOverride) {
        throw reservationFieldProblem(
          "forbidden",
          "tableId",
          "override_forbidden",
          "Only a manager can override a booking conflict.",
        );
      }
      return { tableId: null, tableIds: [] };
    }
    throw reservationFieldProblem(
      "conflict",
      "time",
      "slot_unavailable",
      "No table is available for this party at the requested time.",
    );
  }

  private async insertReservationAndNotify(
    client: PoolClient,
    input: {
      tenantId: string;
      venue: VenueRow;
      guest: GuestRow;
      partySize: number;
      startAt: Date;
      durationMin: number;
      status: string;
      source: ReservationSource;
      tableId: string | null;
      tableIds: string[];
      publicCode: string | null;
      manageTokenHash: string | null;
      approvedBy: string | null;
      approvalReason: string | null;
      overrideReason: string | null;
      depositRequired: boolean;
      serviceChargeBps: number;
      notes: string | null;
      confirmationLocale?: SupportedLocale;
      now: Date;
    },
  ): Promise<{ reservationId: string; notifications: SentNotification[] }> {
    const reservationId = newId("res");
    await client.query(
      `insert into reservation
         (id, tenant_id, venue_id, guest_id, party_size, start_at, duration_min, status, source,
          table_id, table_ids, public_code, manage_token_hash, approved_by, approval_reason,
          override_reason, deposit_required, service_charge_bps, notes)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14, $15, $16,
               $17, $18, $19)`,
      [
        reservationId,
        input.tenantId,
        input.venue.id,
        input.guest.id,
        input.partySize,
        input.startAt,
        input.durationMin,
        input.status,
        input.source,
        input.tableId,
        JSON.stringify(input.tableIds),
        input.publicCode,
        input.manageTokenHash,
        input.approvedBy,
        input.approvalReason,
        input.overrideReason,
        input.depositRequired,
        input.serviceChargeBps,
        input.notes,
      ],
    );
    const template: NotificationTemplate =
      input.status === "confirmed" ? "reservation_confirmation" : "reservation_pending";
    const notifications = await this.sendReservationMessage(client, {
      tenantId: input.tenantId,
      venue: input.venue,
      guest: input.guest,
      reservation: {
        id: reservationId,
        publicCode: input.publicCode,
        partySize: input.partySize,
        startAt: input.startAt,
      },
      template,
      ...(input.confirmationLocale ? { locale: input.confirmationLocale } : {}),
      now: input.now,
    });
    if (input.status === "confirmed" && notifications.length > 0) {
      await client.query(
        "update reservation set confirmation_sent_at = $2, updated_at = now() where id = $1",
        [reservationId, input.now],
      );
    }
    return { reservationId, notifications };
  }

  async getHostAvailability(
    actor: Actor,
    venueId: string,
    query: HostAvailabilityQuery,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "view_host_board", { readOnly: true }, meta, { venueId });
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const venue = await this.loadVenue(client, venueId);
      const now = await this.serverNow(client);
      const dateIso = query.date ?? localDateIso(now, venue.timezone);
      const service: ReservationService = query.service ?? "dinner";
      const context = await this.loadAvailabilityContext(client, venue, dateIso, now);
      const availability = computeReservationAvailability({
        dateIso,
        timeZone: venue.timezone,
        service,
        partySize: query.partySize,
        tables: context.tables,
        joins: context.joins,
        reservations: context.reservations,
        pacingRules: context.pacingRules,
      });
      return {
        venue: { id: venue.id, name: venue.name, timezone: venue.timezone },
        date: dateIso,
        partySize: query.partySize,
        ...availability,
      };
    });
  }

  async getReservationBook(
    actor: Actor,
    venueId: string,
    query: ReservationListQuery,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "view_host_board", { readOnly: true }, meta, { venueId });
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const venue = await this.loadVenue(client, venueId);
      const now = await this.serverNow(client);
      const dateIso = query.date ?? localDateIso(now, venue.timezone);
      const service: ReservationService = query.service ?? "dinner";
      const tableRows = await this.loadPublishedTables(client, venueId);
      const rowsResult = await client.query<ReservationListRow>(
        `${RESERVATION_SELECT}
         where r.venue_id = $1
           and (r.start_at at time zone $2)::date = $3::date
         order by r.start_at asc, r.id asc`,
        [venueId, venue.timezone, dateIso],
      );
      const tableLabels = await this.loadTableLabelMap(client, venueId);
      const tableSections = await this.loadTableSectionMap(client, venueId);
      const search = query.search?.trim().toLowerCase() ?? "";
      const reservations = rowsResult.rows
        .map((row) => this.mapReservationRow(row, venue, tableLabels, now))
        .filter((reservation) => {
          const row = reservation as {
            startAt: string;
            status: string;
            tableIds: string[];
            guest: { name: string | null; phone: string | null; email: string | null } | null;
            notes: string | null;
          };
          if (query.status && row.status !== query.status) {
            return false;
          }
          if (query.service) {
            const localService = serviceForLocalMinutes(
              localMinutesOfDay(new Date(row.startAt), venue.timezone),
            );
            if (localService !== query.service) {
              return false;
            }
          }
          if (query.section) {
            const sectionCode = row.tableIds
              .map((id) => tableSections.get(id))
              .find((code): code is string => Boolean(code));
            if (sectionCode !== query.section) {
              return false;
            }
          }
          if (search) {
            const guestName = row.guest?.name?.toLowerCase() ?? "";
            const guestContact =
              `${row.guest?.phone ?? ""} ${row.guest?.email ?? ""}`.toLowerCase();
            const notes = (row.notes ?? "").toLowerCase();
            if (
              !guestName.includes(search) &&
              !guestContact.includes(search) &&
              !notes.includes(search)
            ) {
              return false;
            }
          }
          return true;
        });
      const metrics = await this.computeMetrics(client, venueId, venue.timezone, dateIso, dateIso);
      return {
        venue: {
          id: venue.id,
          name: venue.name,
          slug: venue.slug,
          address: venue.address,
          timezone: venue.timezone,
        },
        serviceDate: dateIso,
        service,
        serviceWindow: serviceWindowForDate(dateIso, service),
        serverTime: now.toISOString(),
        reservations,
        tables: tableRows.map((table) => ({
          id: table.id,
          label: table.label,
          seats: table.seats,
          shape: table.shape,
          status: table.status,
          floorId: table.floor_id,
          floorName: table.floor_name,
          sectionId: table.section_id,
          sectionCode: table.section_code,
          sectionName: table.section_name,
          sectionColor: table.section_color,
          sectionSort: table.section_sort,
        })),
        metrics,
      };
    });
  }

  private async computeMetrics(
    client: PoolClient,
    venueId: string,
    timezone: string,
    fromDate: string,
    toDate: string,
  ): Promise<Record<string, unknown>> {
    const reservations = await client.query<{ status: string; party_size: number }>(
      `select status, party_size
       from reservation
       where venue_id = $1
         and (start_at at time zone $2)::date between $3::date and $4::date`,
      [venueId, timezone, fromDate, toDate],
    );
    const waitlist = await client.query<{
      status: string;
      actual_wait_min: number | null;
      created_at: Date;
      seated_at: Date | null;
    }>(
      `select status, actual_wait_min, created_at, seated_at
       from waitlist_entry
       where venue_id = $1
         and (
           (created_at at time zone $2)::date between $3::date and $4::date
           or (seated_at is not null and (seated_at at time zone $2)::date between $3::date and $4::date)
         )`,
      [venueId, timezone, fromDate, toDate],
    );
    const byStatus = (status: string): number =>
      reservations.rows.filter((row) => row.status === status).length;
    const seatedCount = byStatus("seated");
    const completedCount = byStatus("completed");
    const noShowCount = byStatus("no_show");
    const confirmedCount = byStatus("confirmed");
    const pendingCount = byStatus("pending");
    const cancelledCount = byStatus("cancelled");
    const expected = seatedCount + completedCount + noShowCount + confirmedCount;
    const noShowCoversLost = reservations.rows
      .filter((row) => row.status === "no_show")
      .reduce((sum, row) => sum + row.party_size, 0);
    const reservedCovers = reservations.rows
      .filter((row) => ["pending", "confirmed", "seated"].includes(row.status))
      .reduce((sum, row) => sum + row.party_size, 0);
    const waitlistTotal = waitlist.rows.length;
    const waitlistSeated = waitlist.rows.filter((row) => row.status === "seated").length;
    const waitSamples = waitlist.rows
      .filter((row) => row.status === "seated" && row.seated_at)
      .map((row) => {
        if (row.actual_wait_min !== null) {
          return row.actual_wait_min;
        }
        return Math.max(
          0,
          Math.floor(
            (new Date(row.seated_at as Date).getTime() - new Date(row.created_at).getTime()) /
              60_000,
          ),
        );
      });
    const avgWait =
      waitSamples.length > 0
        ? Math.round(waitSamples.reduce((sum, value) => sum + value, 0) / waitSamples.length)
        : 0;
    return {
      from: fromDate,
      to: toDate,
      timezone,
      reservationCount: reservations.rows.length,
      reservedCovers,
      seatedCount,
      completedCount,
      confirmedCount,
      pendingCount,
      cancelledCount,
      noShowCount,
      noShowCoversLost,
      noShowRate: computeRate(noShowCount, expected),
      waitlistTotal,
      waitlistSeated,
      waitlistConversionRate: computeRate(waitlistSeated, waitlistTotal),
      waitlistAvgActualWaitMin: avgWait,
    };
  }

  async getMetrics(
    actor: Actor,
    venueId: string,
    query: MetricsQuery,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "view_host_board", { readOnly: true }, meta, { venueId });
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const venue = await this.loadVenue(client, venueId);
      const now = await this.serverNow(client);
      const today = localDateIso(now, venue.timezone);
      const from = query.from ?? query.date ?? today;
      const to = query.to ?? query.date ?? from;
      if (from > to) {
        throw reservationFieldProblem(
          "validation",
          "from",
          "date_range",
          "The start date must be before or equal to the end date.",
        );
      }
      return this.computeMetrics(client, venueId, venue.timezone, from, to);
    });
  }

  async createReservation(
    actor: Actor,
    venueId: string,
    input: CreateReservationInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "create_edit_reservation", {}, meta, { venueId });
    if (input.override && !this.isManager(actor)) {
      throw reservationFieldProblem(
        "forbidden",
        "override",
        "override_forbidden",
        "Only a manager can override a booking conflict.",
      );
    }
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await client.query("select pg_advisory_xact_lock(hashtext($1)::bigint)", [
          `reservations:${venueId}`,
        ]);
        const venue = await this.loadVenue(client, venueId);
        const now = await this.serverNow(client);
        const start = await this.resolveInputStart(input, venue);
        const source: ReservationSource = input.source
          ? (normalizeReservationSource(input.source) ??
            (() => {
              throw reservationFieldProblem(
                "validation",
                "source",
                "invalid_source",
                "Reservation source must be web, phone, walk_in, google, or partner.",
              );
            })())
          : "phone";
        const { guest, duplicateGuest } = await this.resolveOrCreateGuest(
          client,
          actor.tenantId,
          input,
        );
        const needsApproval = input.partySize >= LARGE_PARTY_MIN;
        let status: "pending" | "confirmed";
        let approvedBy: string | null = null;
        let approvalReason: string | null = null;
        if (needsApproval) {
          if (this.isManager(actor)) {
            status = input.status === "pending" ? "pending" : "confirmed";
            if (status === "confirmed") {
              approvedBy = actor.userId;
              approvalReason = input.approvalReason ?? "manager_created";
            }
          } else {
            // Hosts can request a large-party booking, but a manager must approve it.
            status = "pending";
          }
        } else {
          status = input.status === "pending" ? "pending" : "confirmed";
        }
        const assignment = await this.resolveTableAssignment(client, {
          venue,
          partySize: input.partySize,
          startAt: start.startAt,
          dateIso: start.dateIso,
          time: start.time,
          localMinutes: start.localMinutes,
          requestedTableIds: input.tableIds ?? (input.tableId ? [input.tableId] : []),
          override: input.override === true,
          canOverride: this.isManager(actor),
          isPublic: false,
          now,
        });
        const durationMin = input.durationMin ?? turnTimeForParty(input.partySize);
        const inserted = await this.insertReservationAndNotify(client, {
          tenantId: actor.tenantId,
          venue,
          guest,
          partySize: input.partySize,
          startAt: start.startAt,
          durationMin,
          status,
          source,
          tableId: assignment.tableId,
          tableIds: assignment.tableIds,
          publicCode: null,
          manageTokenHash: null,
          approvedBy,
          approvalReason,
          overrideReason: input.override ? (input.overrideReason ?? null) : null,
          depositRequired: needsApproval,
          serviceChargeBps: needsApproval ? LARGE_PARTY_SERVICE_CHARGE_BPS : 0,
          notes: input.notes ?? null,
          now,
        });
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "reservation.created",
          entity: "reservation",
          entityId: inserted.reservationId,
          after: {
            reservationId: inserted.reservationId,
            guestId: guest.id,
            partySize: input.partySize,
            startAt: start.startAt.toISOString(),
            durationMin,
            status,
            source,
            tableId: assignment.tableId,
            tableIds: assignment.tableIds,
            override: input.override === true,
            overrideReason: input.overrideReason ?? null,
            approvalRequired: status === "pending" && needsApproval,
            approvedBy,
            depositRequired: needsApproval,
            serviceChargeBps: needsApproval ? LARGE_PARTY_SERVICE_CHARGE_BPS : 0,
            duplicateGuest: duplicateGuest
              ? { matchedBy: duplicateGuest.matchedBy, existingGuestId: duplicateGuest.guestId }
              : null,
          },
          meta,
        });
        const reservation = await this.loadReservationDto(
          client,
          venue,
          inserted.reservationId,
          now,
        );
        return {
          reservation,
          guest: this.guestPayload(guest),
          duplicateGuest,
          notifications: inserted.notifications,
          tableId: assignment.tableId,
        };
      },
    );
    this.publish(venueId, "reservation", result.tableId);
    this.invalidateAvailability(venueId);
    return {
      reservation: result.reservation,
      guest: result.guest,
      duplicateGuest: result.duplicateGuest,
      notifications: result.notifications,
    };
  }

  private async sendApprovalConfirmation(
    client: PoolClient,
    input: {
      tenantId: string;
      venue: VenueRow;
      guestId: string | null;
      reservation: {
        id: string;
        publicCode: string | null;
        partySize: number;
        startAt: Date | string;
      };
      now: Date;
    },
  ): Promise<SentNotification[]> {
    if (!input.guestId) {
      return [];
    }
    const guestResult = await client.query<GuestRow>(
      `select id, name, phone, email, locale, vip, no_show_count, visits
       from guest where id = $1`,
      [input.guestId],
    );
    const guest = guestResult.rows[0] ?? null;
    if (!guest) {
      return [];
    }
    const sent = await this.sendReservationMessage(client, {
      tenantId: input.tenantId,
      venue: input.venue,
      guest,
      reservation: input.reservation,
      template: "reservation_confirmation",
      now: input.now,
    });
    if (sent.length > 0) {
      await client.query(
        "update reservation set confirmation_sent_at = $2, updated_at = now() where id = $1",
        [input.reservation.id, input.now],
      );
    }
    return sent;
  }

  async updateReservation(
    actor: Actor,
    venueId: string,
    reservationId: string,
    input: UpdateReservationInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    if (input.status === "cancelled") {
      await this.policies.assert(actor, "cancel_reservation", {}, meta, { venueId });
    } else if (input.status === "confirmed") {
      await this.policies.assert(actor, "mark_no_show", {}, meta, { venueId });
    } else {
      await this.policies.assert(actor, "create_edit_reservation", {}, meta, { venueId });
    }
    if (input.override && !this.isManager(actor)) {
      throw reservationFieldProblem(
        "forbidden",
        "override",
        "override_forbidden",
        "Only a manager can override a booking conflict.",
      );
    }
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await client.query("select pg_advisory_xact_lock(hashtext($1)::bigint)", [
          `reservations:${venueId}`,
        ]);
        const venue = await this.loadVenue(client, venueId);
        const now = await this.serverNow(client);
        const existing = await this.lockReservation(client, venueId, reservationId);

        if (input.status === "cancelled") {
          if (!["pending", "confirmed"].includes(existing.status)) {
            throw reservationFieldProblem(
              "conflict",
              "status",
              "reservation_unavailable",
              `Reservation is ${existing.status} and cannot be cancelled.`,
            );
          }
          await client.query(
            `update reservation
             set status = 'cancelled', cancelled_at = $2, cancel_reason = $3, updated_at = now()
             where id = $1`,
            [reservationId, now, input.cancelReason ?? null],
          );
          const guestResult = existing.guest_id
            ? await client.query<GuestRow>(
                `select id, name, phone, email, locale, vip, no_show_count, visits
                 from guest where id = $1`,
                [existing.guest_id],
              )
            : null;
          const guest = guestResult?.rows[0] ?? null;
          const notifications = await this.sendReservationMessage(client, {
            tenantId: actor.tenantId,
            venue,
            guest,
            reservation: {
              id: reservationId,
              publicCode: existing.public_code,
              partySize: existing.party_size,
              startAt: existing.start_at,
            },
            template: "reservation_cancelled",
            now,
          });
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "reservation.cancelled",
            entity: "reservation",
            entityId: reservationId,
            before: { status: existing.status, startAt: new Date(existing.start_at).toISOString() },
            after: {
              status: "cancelled",
              cancelReason: input.cancelReason ?? null,
              cancelledAt: now.toISOString(),
              notifications: notifications.map((item) => item.id),
            },
            meta,
          });
          const reservation = await this.loadReservationDto(client, venue, reservationId, now);
          return {
            reservation,
            tableId: existing.table_id,
            notifications,
            action: "reservation.cancelled" as const,
          };
        }

        if (input.status === "confirmed" && existing.status === "no_show") {
          const noShowAt = existing.no_show_at ? new Date(existing.no_show_at) : null;
          if (!noShowAt || !canUndoNoShow(noShowAt, now)) {
            throw reservationFieldProblem(
              "conflict",
              "status",
              "undo_window_expired",
              "The 5-minute window to undo the no-show has expired.",
            );
          }
          await client.query(
            `update reservation
             set status = 'confirmed', no_show_at = null, updated_at = now()
             where id = $1`,
            [reservationId],
          );
          if (existing.guest_id) {
            await client.query(
              `update guest
               set no_show_count = greatest(0, no_show_count - 1), updated_at = now()
               where id = $1`,
              [existing.guest_id],
            );
          }
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "reservation.no_show_undone",
            entity: "reservation",
            entityId: reservationId,
            before: { status: "no_show", noShowAt: noShowAt.toISOString() },
            after: { status: "confirmed" },
            meta,
          });
          const reservation = await this.loadReservationDto(client, venue, reservationId, now);
          return {
            reservation,
            tableId: existing.table_id,
            notifications: [] as SentNotification[],
            action: "reservation" as const,
          };
        }

        if (existing.status === "pending" && input.status === "confirmed") {
          if (existing.party_size >= LARGE_PARTY_MIN && !this.isManager(actor)) {
            throw reservationFieldProblem(
              "forbidden",
              "status",
              "approval_required",
              "Parties of 8 or more require manager approval.",
            );
          }
          const approvalReason = input.approvalReason ?? "manager_approved";
          await client.query(
            `update reservation
             set status = 'confirmed', approved_by = $2, approval_reason = $3, updated_at = now()
             where id = $1`,
            [reservationId, actor.userId, approvalReason],
          );
          const notifications = await this.sendApprovalConfirmation(client, {
            tenantId: actor.tenantId,
            venue,
            guestId: existing.guest_id,
            reservation: {
              id: reservationId,
              publicCode: existing.public_code,
              partySize: existing.party_size,
              startAt: existing.start_at,
            },
            now,
          });
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "reservation.approved",
            entity: "reservation",
            entityId: reservationId,
            before: { status: "pending" },
            after: {
              status: "confirmed",
              approvedBy: actor.userId,
              approvalReason,
              serviceChargeBps: existing.service_charge_bps,
              depositRequired: existing.deposit_required,
              notifications: notifications.map((item) => item.id),
            },
            meta,
          });
          const reservation = await this.loadReservationDto(client, venue, reservationId, now);
          return {
            reservation,
            tableId: existing.table_id,
            notifications,
            action: "reservation" as const,
          };
        }

        if (input.status === "pending" && existing.status !== "pending") {
          throw reservationFieldProblem(
            "conflict",
            "status",
            "reservation_unavailable",
            "A confirmed reservation cannot be moved back to pending.",
          );
        }
        const timeOrDateChanged =
          input.startAt !== undefined || (input.date !== undefined && input.time !== undefined);
        const tableChanged = input.tableId !== undefined || input.tableIds !== undefined;
        const partyChanged = input.partySize !== undefined;
        const notesChanged = input.notes !== undefined;
        const durationChanged = input.durationMin !== undefined;
        if (
          !timeOrDateChanged &&
          !tableChanged &&
          !partyChanged &&
          !notesChanged &&
          !durationChanged
        ) {
          const reservation = await this.loadReservationDto(client, venue, reservationId, now);
          return {
            reservation,
            tableId: existing.table_id,
            notifications: [],
            action: null,
          };
        }
        if (
          ["cancelled", "completed", "no_show", "seated"].includes(existing.status) &&
          (timeOrDateChanged || tableChanged || partyChanged || durationChanged)
        ) {
          throw reservationFieldProblem(
            "conflict",
            "status",
            "reservation_unavailable",
            `Reservation is ${existing.status} and cannot be changed.`,
          );
        }
        const existingStart = new Date(existing.start_at);
        const start = timeOrDateChanged
          ? await this.resolveInputStart(input, venue)
          : {
              startAt: existingStart,
              dateIso: localDateIso(existingStart, venue.timezone),
              time: localTimeHHMM(existingStart, venue.timezone),
              localMinutes: localMinutesOfDay(existingStart, venue.timezone),
            };
        const newPartySize = input.partySize ?? existing.party_size;
        const newDuration =
          input.durationMin ??
          (partyChanged ? turnTimeForParty(newPartySize) : existing.duration_min);
        const currentTableIds = asTableIds(existing.table_ids);
        const fallbackTableIds =
          currentTableIds.length > 0
            ? currentTableIds
            : existing.table_id
              ? [existing.table_id]
              : [];
        const requestedTableIds =
          input.tableIds !== undefined
            ? input.tableIds
            : input.tableId !== undefined
              ? input.tableId
                ? [input.tableId]
                : []
              : fallbackTableIds;
        let approvedBy = existing.approved_by;
        let approvalReason = existing.approval_reason;
        let serviceChargeBps = existing.service_charge_bps;
        let depositRequired = existing.deposit_required;
        if (newPartySize >= LARGE_PARTY_MIN) {
          serviceChargeBps = LARGE_PARTY_SERVICE_CHARGE_BPS;
          depositRequired = true;
          if (!approvedBy) {
            if (this.isManager(actor)) {
              approvedBy = actor.userId;
              approvalReason = input.approvalReason ?? "manager_updated";
            } else if (existing.status !== "pending") {
              throw reservationFieldProblem(
                "forbidden",
                "partySize",
                "approval_required",
                "Parties of 8 or more require manager approval.",
              );
            }
          }
        } else {
          serviceChargeBps = 0;
          depositRequired = false;
          approvedBy = null;
          approvalReason = null;
        }
        const assignment = await this.resolveTableAssignment(client, {
          venue,
          partySize: newPartySize,
          startAt: start.startAt,
          dateIso: start.dateIso,
          time: start.time,
          localMinutes: start.localMinutes,
          requestedTableIds,
          override: input.override === true,
          canOverride: this.isManager(actor),
          isPublic: false,
          excludeReservationId: reservationId,
          now,
        });
        const overrideReason = input.override
          ? (input.overrideReason ?? null)
          : timeOrDateChanged || tableChanged
            ? null
            : existing.override_reason;
        const newNotes = notesChanged ? (input.notes ?? null) : existing.notes;
        await client.query(
          `update reservation
           set start_at = $2,
               duration_min = $3,
               party_size = $4,
               table_id = $5,
               table_ids = $6::jsonb,
               override_reason = $7,
               notes = $8,
               service_charge_bps = $9,
               deposit_required = $10,
               approved_by = $11,
               approval_reason = $12,
               updated_at = now()
           where id = $1`,
          [
            reservationId,
            start.startAt,
            newDuration,
            newPartySize,
            assignment.tableId,
            JSON.stringify(assignment.tableIds),
            overrideReason,
            newNotes,
            serviceChargeBps,
            depositRequired,
            approvedBy,
            approvalReason,
          ],
        );
        const moved = timeOrDateChanged || tableChanged || partyChanged;
        const action = moved ? ("reservation.moved" as const) : ("reservation" as const);
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: moved ? "reservation.moved" : "reservation.updated",
          entity: "reservation",
          entityId: reservationId,
          before: {
            status: existing.status,
            partySize: existing.party_size,
            startAt: existingStart.toISOString(),
            durationMin: existing.duration_min,
            tableId: existing.table_id,
            tableIds: fallbackTableIds,
            notes: existing.notes,
          },
          after: {
            status: existing.status,
            partySize: newPartySize,
            startAt: start.startAt.toISOString(),
            durationMin: newDuration,
            tableId: assignment.tableId,
            tableIds: assignment.tableIds,
            notes: newNotes,
            override: input.override === true,
            overrideReason,
            approvalReason,
            serviceChargeBps,
            depositRequired,
          },
          meta,
        });
        const reservation = await this.loadReservationDto(client, venue, reservationId, now);
        return {
          reservation,
          tableId: assignment.tableId ?? existing.table_id,
          notifications: [] as SentNotification[],
          action,
        };
      },
    );
    if (result.action) {
      this.publish(venueId, result.action, result.tableId);
    }
    this.invalidateAvailability(venueId);
    return {
      reservation: result.reservation,
      notifications: "notifications" in result ? result.notifications : [],
    };
  }

  async noShowReservation(
    actor: Actor,
    venueId: string,
    reservationId: string,
    input: NoShowReservationInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "mark_no_show", {}, meta, { venueId });
    if (input.override && !this.isManager(actor)) {
      throw reservationFieldProblem(
        "forbidden",
        "override",
        "override_forbidden",
        "Only a manager can override the no-show grace period.",
      );
    }
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await client.query("select pg_advisory_xact_lock(hashtext($1)::bigint)", [
          `reservations:${venueId}`,
        ]);
        const venue = await this.loadVenue(client, venueId);
        const now = await this.serverNow(client);
        const existing = await this.lockReservation(client, venueId, reservationId);
        if (existing.status !== "confirmed") {
          throw reservationFieldProblem(
            "conflict",
            "status",
            "reservation_unavailable",
            `Reservation is ${existing.status} and cannot be marked no-show.`,
          );
        }
        const startAt = new Date(existing.start_at);
        if (!canMarkNoShow(startAt, now, input.override === true)) {
          throw reservationFieldProblem(
            "conflict",
            "startAt",
            "grace_period",
            "The 15-minute grace period has not ended.",
          );
        }
        await client.query(
          `update reservation
           set status = 'no_show', no_show_at = $2, updated_at = now()
           where id = $1`,
          [reservationId, now],
        );
        if (existing.guest_id) {
          await client.query(
            "update guest set no_show_count = no_show_count + 1, updated_at = now() where id = $1",
            [existing.guest_id],
          );
        }
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "reservation.no_show",
          entity: "reservation",
          entityId: reservationId,
          before: {
            status: existing.status,
            startAt: startAt.toISOString(),
            partySize: existing.party_size,
          },
          after: {
            status: "no_show",
            noShowAt: now.toISOString(),
            override: input.override === true,
            reason: input.reason ?? null,
            guestId: existing.guest_id,
            tableId: existing.table_id,
          },
          meta,
        });
        const reservation = await this.loadReservationDto(client, venue, reservationId, now);
        return { reservation, tableId: existing.table_id };
      },
    );
    this.publish(venueId, "reservation.no_show", result.tableId);
    this.invalidateAvailability(venueId);
    return { reservation: result.reservation };
  }

  async seatReservation(
    actor: Actor,
    venueId: string,
    reservationId: string,
    input: SeatReservationInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "seat_transfer_merge_tables", {}, meta, { venueId });
    const pre = await this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const venue = await this.loadVenue(client, venueId);
      const now = await this.serverNow(client);
      const result = await client.query<{
        id: string;
        status: string;
        party_size: number;
        table_id: string | null;
        start_at: Date;
      }>(
        `select id, status, party_size, table_id, start_at
         from reservation
         where id = $1 and venue_id = $2`,
        [reservationId, venueId],
      );
      const row = result.rows[0];
      if (!row) {
        throw reservationFieldProblem(
          "not_found",
          "id",
          "reservation_not_found",
          "Reservation not found.",
        );
      }
      if (row.status !== "confirmed") {
        throw reservationFieldProblem(
          "conflict",
          "reservationId",
          "reservation_unavailable",
          `Reservation is ${row.status} and cannot be seated.`,
        );
      }
      let tableId = input.tableId ?? row.table_id ?? null;
      if (!tableId) {
        const startAt = new Date(row.start_at);
        const dateIso = localDateIso(startAt, venue.timezone);
        const time = localTimeHHMM(startAt, venue.timezone);
        const localMinutes = localMinutesOfDay(startAt, venue.timezone);
        const service = serviceForLocalMinutes(localMinutes) ?? "dinner";
        const context = await this.loadAvailabilityContext(client, venue, dateIso, now);
        const availability = computeReservationAvailability({
          dateIso,
          timeZone: venue.timezone,
          service,
          partySize: row.party_size,
          tables: context.tables,
          joins: context.joins,
          reservations: context.reservations,
          pacingRules: context.pacingRules,
          excludeReservationId: row.id,
        });
        const slot = availability.slots.find((entry) => entry.time === time);
        tableId = slot?.options[0]?.tableIds[0] ?? null;
        if (!tableId) {
          throw reservationFieldProblem(
            "conflict",
            "tableId",
            "no_table",
            "No table is available for this reservation.",
          );
        }
      }
      return {
        tableId,
        covers: input.covers ?? row.party_size,
        ...(input.serverId ? { serverId: input.serverId } : {}),
      };
    });
    const seating = await this.hostBoard.seatParty(
      actor,
      venueId,
      {
        tableId: pre.tableId,
        covers: pre.covers,
        reservationId,
        ...(pre.serverId ? { serverId: pre.serverId } : {}),
      },
      meta,
    );
    const reservation = await this.database.withAppContext(
      { tenantId: actor.tenantId },
      async (client) => {
        const venue = await this.loadVenue(client, venueId);
        return this.loadReservationDto(client, venue, reservationId);
      },
    );
    this.invalidateAvailability(venueId);
    return { reservation, seating };
  }

  async runReminders(
    actor: Actor,
    venueId: string,
    meta: RequestMeta,
  ): Promise<{ reminders: number; reservations: string[] }> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "edit_venue_settings", {}, meta, { venueId });
    return this.database.withAppContext({ tenantId: actor.tenantId }, (client) =>
      this.notifications.sendDueRemindersForVenue(client, {
        tenantId: actor.tenantId,
        venueId,
      }),
    );
  }

  private mapWaitlistRow(row: WaitlistRow, now: Date): Record<string, unknown> {
    const elapsedMin = waitlistElapsedMinutes(new Date(row.created_at), now);
    const overdue = row.status === "waiting" && elapsedMin > row.quoted_max;
    return {
      id: row.id,
      guestId: row.guest_id,
      guestName: row.guest_name,
      partySize: row.party_size,
      quotedMin: row.quoted_min,
      quotedMax: row.quoted_max,
      status: row.status,
      notes: row.notes,
      createdAt: new Date(row.created_at).toISOString(),
      seatedAt: toIso(row.seated_at),
      calledAt: toIso(row.called_at),
      actualWaitMin: row.actual_wait_min,
      elapsedMin,
      overdue,
      called: Boolean(row.called_at),
      locale: row.guest_locale ?? "fr-CA",
      phone: row.guest_phone,
      email: row.guest_email,
      vip: row.guest_vip === true,
      allergies: asAllergies(row.allergies),
      guest: row.guest_id
        ? {
            id: row.guest_id,
            name: row.guest_name,
            phone: row.guest_phone,
            email: row.guest_email,
            locale: row.guest_locale ?? "fr-CA",
            vip: row.guest_vip === true,
          }
        : null,
    };
  }

  private async loadWaitlistRow(
    client: PoolClient,
    venueId: string,
    entryId: string,
  ): Promise<WaitlistRow> {
    const result = await client.query<WaitlistRow>(
      `${WAITLIST_SELECT} where w.id = $1 and w.venue_id = $2`,
      [entryId, venueId],
    );
    const row = result.rows[0];
    if (!row) {
      throw reservationFieldProblem(
        "not_found",
        "id",
        "waitlist_not_found",
        "Waitlist entry not found.",
      );
    }
    return row;
  }

  private async getFreeTablesNow(
    client: PoolClient,
    venue: VenueRow,
    now: Date,
  ): Promise<Array<{ id: string; label: string; seats: number }>> {
    const dateIso = localDateIso(now, venue.timezone);
    const rows = await this.loadPublishedTables(client, venue.id);
    const reservations = await this.loadAvailabilityReservations(
      client,
      venue.id,
      dateIso,
      venue.timezone,
      now,
    );
    return rows
      .filter(
        (row) =>
          (row.status === "available" || row.status === "reserved") &&
          !isPatioClosed(dateIso, row.floor_name) &&
          !tableHasConflict(reservations, [row.id], now, 105),
      )
      .map((row) => ({ id: row.id, label: row.label, seats: row.seats }));
  }

  async listWaitlist(
    actor: Actor,
    venueId: string,
    query: WaitlistListQuery,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "view_host_board", { readOnly: true }, meta, { venueId });
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const venue = await this.loadVenue(client, venueId);
      const now = await this.serverNow(client);
      const status = query.status ?? "waiting";
      const rowsResult = await client.query<WaitlistRow>(
        `${WAITLIST_SELECT}
         where w.venue_id = $1 and w.status = $2
         order by w.created_at asc, w.party_size desc, w.id asc`,
        [venueId, status],
      );
      const entries = rowsResult.rows.map((row) => this.mapWaitlistRow(row, now));
      const waitingRows =
        status === "waiting"
          ? rowsResult.rows
          : (
              await client.query<WaitlistRow>(
                `${WAITLIST_SELECT}
                 where w.venue_id = $1 and w.status = 'waiting'
                 order by w.created_at asc, w.party_size desc, w.id asc`,
                [venueId],
              )
            ).rows;
      const freeTables = await this.getFreeTablesNow(client, venue, now);
      const suggestions = computeWaitlistSuggestions({
        entries: waitingRows.map((row) => ({
          id: row.id,
          partySize: row.party_size,
          createdAt: new Date(row.created_at),
          quotedMax: row.quoted_max,
        })),
        freeTables,
        now,
      });
      return {
        venue: { id: venue.id, name: venue.name, timezone: venue.timezone },
        serverTime: now.toISOString(),
        suggestions,
        entries,
      };
    });
  }

  async createWaitlistEntry(
    actor: Actor,
    venueId: string,
    input: WaitlistCreateInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "manage_waitlist", {}, meta, { venueId });
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const now = await this.serverNow(client);
        const { guest, duplicateGuest } = await this.resolveOrCreateGuest(
          client,
          actor.tenantId,
          input,
        );
        const samplesResult = await client.query<{ wait_min: number }>(
          `select coalesce(
                    actual_wait_min,
                    greatest(0, floor(extract(epoch from (seated_at - created_at)) / 60))
                  )::int as wait_min
           from waitlist_entry
           where venue_id = $1
             and status = 'seated'
             and seated_at is not null
             and seated_at >= now() - interval '6 weeks'
             and party_size between $2 and $3
           order by seated_at desc
           limit 50`,
          [venueId, Math.max(1, input.partySize - 1), input.partySize + 1],
        );
        const waitingAheadResult = await client.query<{ count: number }>(
          "select count(*)::int as count from waitlist_entry where venue_id = $1 and status = 'waiting'",
          [venueId],
        );
        const samples = samplesResult.rows.map((row) => Number(row.wait_min));
        let quotedMin: number;
        let quotedMax: number;
        if (input.quotedMin !== undefined || input.quotedMax !== undefined) {
          quotedMin = input.quotedMin ?? Math.max(5, (input.quotedMax ?? 20) - 10);
          quotedMax = input.quotedMax ?? quotedMin + 10;
          if (quotedMax <= quotedMin) {
            throw reservationFieldProblem(
              "validation",
              "quotedMax",
              "quote_range",
              "The wait quote must be a range with a max above min.",
            );
          }
        } else {
          const quote = computeWaitQuote({
            samples,
            partySize: input.partySize,
            waitingAhead: waitingAheadResult.rows[0]?.count ?? 0,
          });
          quotedMin = quote.quotedMin;
          quotedMax = quote.quotedMax;
        }
        const entryId = newId("wtl");
        await client.query(
          `insert into waitlist_entry
             (id, tenant_id, venue_id, guest_id, party_size, quoted_min, quoted_max, status, notes, created_at)
           values ($1, $2, $3, $4, $5, $6, $7, 'waiting', $8, $9)`,
          [
            entryId,
            actor.tenantId,
            venueId,
            guest.id,
            input.partySize,
            quotedMin,
            quotedMax,
            input.notes ?? null,
            now,
          ],
        );
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "waitlist.created",
          entity: "waitlist_entry",
          entityId: entryId,
          after: {
            entryId,
            guestId: guest.id,
            partySize: input.partySize,
            quotedMin,
            quotedMax,
            sampleCount: samples.length,
          },
          meta,
        });
        const row = await this.loadWaitlistRow(client, venueId, entryId);
        return { entry: this.mapWaitlistRow(row, now), duplicateGuest };
      },
    );
    this.publish(venueId, "waitlist", null);
    return result;
  }

  async seatWaitlistEntry(
    actor: Actor,
    venueId: string,
    entryId: string,
    input: {
      tableId?: string | undefined;
      serverId?: string | undefined;
      covers?: number | undefined;
    },
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "manage_waitlist", {}, meta, { venueId });
    await this.policies.assert(actor, "seat_transfer_merge_tables", {}, meta, { venueId });
    const pre = await this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const venue = await this.loadVenue(client, venueId);
      const now = await this.serverNow(client);
      const row = await this.loadWaitlistRow(client, venueId, entryId);
      if (row.status !== "waiting") {
        throw reservationFieldProblem(
          "conflict",
          "waitlistEntryId",
          "waitlist_unavailable",
          `Waitlist entry is ${row.status} and cannot be seated.`,
        );
      }
      let tableId = input.tableId ?? null;
      if (!tableId) {
        const freeTables = await this.getFreeTablesNow(client, venue, now);
        const suggestions = computeWaitlistSuggestions({
          entries: [
            {
              id: row.id,
              partySize: row.party_size,
              createdAt: new Date(row.created_at),
              quotedMax: row.quoted_max,
            },
          ],
          freeTables,
          now,
        });
        tableId = suggestions[0]?.tableId ?? null;
      }
      if (!tableId) {
        throw reservationFieldProblem(
          "conflict",
          "tableId",
          "no_table",
          "No free table is available for this party.",
        );
      }
      return {
        tableId,
        covers: input.covers ?? row.party_size,
        guestId: row.guest_id,
      };
    });
    const seating = await this.hostBoard.seatParty(
      actor,
      venueId,
      {
        tableId: pre.tableId,
        covers: pre.covers,
        waitlistEntryId: entryId,
        ...(pre.guestId ? { guestId: pre.guestId } : {}),
        ...(input.serverId ? { serverId: input.serverId } : {}),
      },
      meta,
    );
    const entry = await this.database.withAppContext(
      { tenantId: actor.tenantId },
      async (client) => {
        const now = await this.serverNow(client);
        const row = await this.loadWaitlistRow(client, venueId, entryId);
        return this.mapWaitlistRow(row, now);
      },
    );
    this.invalidateAvailability(venueId);
    return { entry, seating };
  }

  async callWaitlistEntry(
    actor: Actor,
    venueId: string,
    entryId: string,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "manage_waitlist", {}, meta, { venueId });
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const venue = await this.loadVenue(client, venueId);
        const now = await this.serverNow(client);
        const locked = await client.query<{ id: string }>(
          "select id from waitlist_entry where id = $1 and venue_id = $2 for update",
          [entryId, venueId],
        );
        if (locked.rows.length === 0) {
          throw reservationFieldProblem(
            "not_found",
            "id",
            "waitlist_not_found",
            "Waitlist entry not found.",
          );
        }
        const row = await this.loadWaitlistRow(client, venueId, entryId);
        if (row.status !== "waiting") {
          throw reservationFieldProblem(
            "conflict",
            "waitlistEntryId",
            "waitlist_unavailable",
            `Waitlist entry is ${row.status} and cannot be called.`,
          );
        }
        if (!row.guest_id) {
          throw reservationFieldProblem(
            "validation",
            "phone",
            "phone_required",
            "A phone number is required to send an SMS.",
          );
        }
        const guestResult = await client.query<GuestRow>(
          `select id, name, phone, email, locale, vip, no_show_count, visits
           from guest where id = $1`,
          [row.guest_id],
        );
        const guest = guestResult.rows[0] ?? null;
        if (!guest) {
          throw reservationFieldProblem(
            "validation",
            "guestId",
            "guest_not_found",
            "Guest not found.",
          );
        }
        if (!guest.phone?.trim()) {
          throw reservationFieldProblem(
            "validation",
            "phone",
            "phone_required",
            "A phone number is required to send an SMS.",
          );
        }
        const sent = await this.notifications.send(client, {
          tenantId: actor.tenantId,
          venue: {
            id: venue.id,
            name: venue.name,
            address: venue.address,
            timezone: venue.timezone,
          },
          guest: {
            id: guest.id,
            name: guest.name,
            email: guest.email,
            phone: guest.phone,
            locale: guest.locale,
          },
          reservation: {
            id: entryId,
            publicCode: null,
            partySize: row.party_size,
            startAt: now,
          },
          template: "waitlist_ready",
          channels: ["sms"],
          locale: guest.locale,
          now,
        });
        const notification = sent[0];
        if (!notification) {
          throw reservationFieldProblem(
            "conflict",
            "guestId",
            "consent_required",
            "SMS consent is required or has been withdrawn.",
          );
        }
        await client.query("update waitlist_entry set called_at = $2 where id = $1", [
          entryId,
          now,
        ]);
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "waitlist.called",
          entity: "waitlist_entry",
          entityId: entryId,
          after: {
            entryId,
            channel: "sms",
            locale: guest.locale,
            notificationId: notification.id,
            status: notification.status,
          },
          meta,
        });
        const updated = await this.loadWaitlistRow(client, venueId, entryId);
        return { entry: this.mapWaitlistRow(updated, now), notification };
      },
    );
    this.publish(venueId, "waitlist", null);
    return result;
  }

  private publicVenuePayload(venue: VenueRow): Record<string, unknown> {
    return {
      name: venue.name,
      slug: venue.slug,
      address: venue.address,
      timezone: venue.timezone,
      currency: venue.currency ?? "CAD",
    };
  }

  async getPublicVenueProfile(slug: string): Promise<Record<string, unknown>> {
    const venue = await this.loadVenueBySlug(slug);
    const now = new Date();
    return {
      venue: this.publicVenuePayload(venue),
      today: localDateIso(now, venue.timezone),
      serverTime: now.toISOString(),
    };
  }

  async getPublicAvailability(
    slug: string,
    query: PublicAvailabilityQuery,
  ): Promise<Record<string, unknown>> {
    const venue = await this.loadVenueBySlug(slug);
    const dateIso = query.date ?? localDateIso(new Date(), venue.timezone);
    const service: ReservationService = query.service ?? "dinner";
    const generation = this.availabilityGeneration.get(venue.id) ?? 0;
    const key = `${venue.id}|public|${dateIso}|${service}|${query.partySize}|${generation}`;
    const cached = this.availabilityCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
    const inFlight = this.availabilityInFlight.get(key);
    if (inFlight) {
      return inFlight;
    }
    const promise = this.database
      .withAppContext({ tenantId: venue.tenant_id }, async (client) => {
        const now = await this.serverNow(client);
        const context = await this.loadAvailabilityContext(client, venue, dateIso, now);
        const result = computeReservationAvailability({
          dateIso,
          timeZone: venue.timezone,
          service,
          partySize: query.partySize,
          tables: context.tables,
          joins: context.joins,
          reservations: context.reservations,
          pacingRules: context.pacingRules,
          notBefore: now,
        });
        return {
          venue: this.publicVenuePayload(venue),
          date: dateIso,
          service,
          partySize: query.partySize,
          closed: result.closed,
          turnMin: result.turnMin,
          window: result.window,
          allTimes: result.allTimes,
          unavailableTimes: result.unavailableTimes,
          slots: result.slots.map((slot) => ({
            time: slot.time,
            startAt: slot.startAt,
            options: slot.options.length,
            combination: slot.options.some((option) => option.combination),
          })),
          waitlistAvailable: result.slots.length === 0 || result.unavailableTimes.length > 0,
          serverTime: now.toISOString(),
        };
      })
      .then((value) => {
        if ((this.availabilityGeneration.get(venue.id) ?? 0) === generation) {
          const nowMs = Date.now();
          if (this.availabilityCache.size > 2_000) {
            for (const [cacheKey, entry] of this.availabilityCache) {
              if (entry.expiresAt <= nowMs) {
                this.availabilityCache.delete(cacheKey);
              }
            }
          }
          this.availabilityCache.set(key, { expiresAt: nowMs + 1_500, value });
        }
        return value;
      });
    this.availabilityInFlight.set(key, promise);
    try {
      return await promise;
    } finally {
      this.availabilityInFlight.delete(key);
    }
  }

  async createPublicReservation(
    slug: string,
    input: PublicCreateReservationInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    if (input.website && input.website.trim().length > 0) {
      throw reservationFieldProblem(
        "validation",
        "website",
        "bot_detected",
        "Automated booking requests are not accepted.",
      );
    }
    const venue = await this.loadVenueBySlug(slug);
    const result = await this.database.withAppContext(
      { tenantId: venue.tenant_id },
      async (client) => {
        await client.query("select pg_advisory_xact_lock(hashtext($1)::bigint)", [
          `reservations:${venue.id}`,
        ]);
        const txVenue = await this.loadVenue(client, venue.id);
        const now = await this.serverNow(client);
        const start = await this.resolveInputStart({ date: input.date, time: input.time }, txVenue);
        if (start.localMinutes % 15 !== 0) {
          throw reservationFieldProblem(
            "validation",
            "time",
            "outside_service_hours",
            "Choose an available 15-minute slot within service hours.",
          );
        }
        const service = serviceForLocalMinutes(start.localMinutes);
        const window = service ? serviceWindowForDate(start.dateIso, service) : null;
        if (!service || !window || start.localMinutes > window.lastSeatingMinute) {
          throw reservationFieldProblem(
            "validation",
            "time",
            "outside_service_hours",
            "The selected time is outside service hours.",
          );
        }
        if (start.startAt.getTime() < now.getTime()) {
          throw reservationFieldProblem(
            "validation",
            "time",
            "past_time",
            "Choose a time in the future.",
          );
        }
        const assignment = await this.resolveTableAssignment(client, {
          venue: txVenue,
          partySize: input.partySize,
          startAt: start.startAt,
          dateIso: start.dateIso,
          time: start.time,
          localMinutes: start.localMinutes,
          requestedTableIds: [],
          override: false,
          canOverride: false,
          isPublic: true,
          now,
        });
        const { guest, duplicateGuest } = await this.resolveOrCreateGuest(
          client,
          txVenue.tenant_id,
          {
            firstName: input.firstName,
            lastName: input.lastName,
            phone: input.phone,
            email: input.email,
            locale: input.locale,
          },
        );
        if (input.reminderConsent) {
          for (const channel of ["email", "sms"] as const) {
            await client.query(
              `insert into guest_consent (id, tenant_id, guest_id, channel, purpose, granted, source)
             values ($1, $2, $3, $4, 'transactional', true, 'public_booking')`,
              [newId("gcs"), txVenue.tenant_id, guest.id, channel],
            );
          }
        }
        if (input.marketingConsent) {
          for (const channel of ["email", "sms"] as const) {
            await client.query(
              `insert into guest_consent (id, tenant_id, guest_id, channel, purpose, granted, source)
             values ($1, $2, $3, $4, 'marketing', true, 'public_booking')`,
              [newId("gcs"), txVenue.tenant_id, guest.id, channel],
            );
          }
        }
        if (input.allergen?.trim()) {
          const allergen = input.allergen.trim();
          const existingAllergy = await client.query<{ id: string }>(
            "select id from guest_allergy where guest_id = $1 and lower(allergen) = lower($2) limit 1",
            [guest.id, allergen],
          );
          if (existingAllergy.rows.length === 0) {
            await client.query(
              `insert into guest_allergy (id, tenant_id, guest_id, allergen, severity)
             values ($1, $2, $3, $4, 'moderate')`,
              [newId("gal"), txVenue.tenant_id, guest.id, allergen],
            );
          }
          await client
            .query(
              `insert into guest_tag (id, tenant_id, guest_id, tag)
           values ($1, $2, $3, $4)
           on conflict (guest_id, tag) do nothing`,
              [newId("gtg"), txVenue.tenant_id, guest.id, "reservation_web"],
            )
            .catch(() => {
              // Tag uniqueness is optional metadata; guest allergy was stored.
            });
        }
        const publicCode = await this.uniquePublicCode(client, txVenue.id);
        const manageToken = randomBytes(24).toString("hex");
        const manageTokenHash = hashToken(manageToken);
        const needsApproval = input.partySize >= LARGE_PARTY_MIN;
        const status = needsApproval ? "pending" : "confirmed";
        const inserted = await this.insertReservationAndNotify(client, {
          tenantId: txVenue.tenant_id,
          venue: txVenue,
          guest,
          partySize: input.partySize,
          startAt: start.startAt,
          durationMin: turnTimeForParty(input.partySize),
          status,
          source: "web",
          tableId: assignment.tableId,
          tableIds: assignment.tableIds,
          publicCode,
          manageTokenHash,
          approvedBy: null,
          approvalReason: null,
          overrideReason: null,
          depositRequired: needsApproval,
          serviceChargeBps: needsApproval ? LARGE_PARTY_SERVICE_CHARGE_BPS : 0,
          notes: input.notes ?? null,
          confirmationLocale: input.locale,
          now,
        });
        await appendAudit(client, {
          tenantId: txVenue.tenant_id,
          venueId: txVenue.id,
          actorId: null,
          action: "reservation.created",
          entity: "reservation",
          entityId: inserted.reservationId,
          after: {
            reservationId: inserted.reservationId,
            guestId: guest.id,
            partySize: input.partySize,
            startAt: start.startAt.toISOString(),
            durationMin: turnTimeForParty(input.partySize),
            status,
            source: "web",
            tableId: assignment.tableId,
            tableIds: assignment.tableIds,
            publicCode,
            approvalRequired: status === "pending",
            depositRequired: needsApproval,
            serviceChargeBps: needsApproval ? LARGE_PARTY_SERVICE_CHARGE_BPS : 0,
            locale: input.locale,
            duplicateGuest: duplicateGuest
              ? { matchedBy: duplicateGuest.matchedBy, existingGuestId: duplicateGuest.guestId }
              : null,
          },
          meta,
        });
        const reservation = await this.loadReservationDto(
          client,
          txVenue,
          inserted.reservationId,
          now,
        );
        return {
          reservation,
          guest: this.guestPayload(guest),
          duplicateGuest,
          notifications: inserted.notifications,
          tableId: assignment.tableId,
          manageUrl: `/book/${txVenue.slug ?? slug}/manage/${publicCode}?token=${manageToken}`,
        };
      },
    );
    this.publish(venue.id, "reservation", result.tableId);
    this.invalidateAvailability(venue.id);
    return {
      reservation: result.reservation,
      guest: result.guest,
      duplicateGuest: result.duplicateGuest,
      notifications: result.notifications,
      manageUrl: result.manageUrl,
    };
  }

  async getPublicReservation(
    slug: string,
    code: string,
    token: string,
  ): Promise<Record<string, unknown>> {
    const venue = await this.loadVenueBySlug(slug);
    const tokenHash = hashToken(token);
    return this.database.withAppContext({ tenantId: venue.tenant_id }, async (client) => {
      const result = await client.query<{ id: string }>(
        `select id from reservation
         where venue_id = $1 and public_code = $2 and manage_token_hash = $3`,
        [venue.id, code, tokenHash],
      );
      const row = result.rows[0];
      if (!row) {
        throw new ProblemException("not_found", { detail: "Reservation not found." });
      }
      const now = await this.serverNow(client);
      return {
        reservation: await this.loadReservationDto(client, venue, row.id, now),
        venue: this.publicVenuePayload(venue),
      };
    });
  }

  async cancelPublicReservation(
    slug: string,
    code: string,
    token: string,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    const venue = await this.loadVenueBySlug(slug);
    const tokenHash = hashToken(token);
    const result = await this.database.withAppContext(
      { tenantId: venue.tenant_id },
      async (client) => {
        await client.query("select pg_advisory_xact_lock(hashtext($1)::bigint)", [
          `reservations:${venue.id}`,
        ]);
        const txVenue = await this.loadVenue(client, venue.id);
        const now = await this.serverNow(client);
        const found = await client.query<ReservationLockRow>(
          `select ${RESERVATION_LOCK_COLUMNS}
         from reservation
         where venue_id = $1 and public_code = $2 and manage_token_hash = $3
         for update`,
          [txVenue.id, code, tokenHash],
        );
        const existing = found.rows[0];
        if (!existing) {
          throw new ProblemException("not_found", { detail: "Reservation not found." });
        }
        if (!["pending", "confirmed"].includes(existing.status)) {
          throw reservationFieldProblem(
            "conflict",
            "status",
            "reservation_unavailable",
            `Reservation is ${existing.status} and cannot be cancelled.`,
          );
        }
        await client.query(
          `update reservation
         set status = 'cancelled', cancelled_at = $2, cancel_reason = 'guest_online', updated_at = now()
         where id = $1`,
          [existing.id, now],
        );
        const guestResult = existing.guest_id
          ? await client.query<GuestRow>(
              `select id, name, phone, email, locale, vip, no_show_count, visits
             from guest where id = $1`,
              [existing.guest_id],
            )
          : null;
        const notifications = await this.sendReservationMessage(client, {
          tenantId: txVenue.tenant_id,
          venue: txVenue,
          guest: guestResult?.rows[0] ?? null,
          reservation: {
            id: existing.id,
            publicCode: existing.public_code,
            partySize: existing.party_size,
            startAt: existing.start_at,
          },
          template: "reservation_cancelled",
          now,
        });
        await appendAudit(client, {
          tenantId: txVenue.tenant_id,
          venueId: txVenue.id,
          actorId: null,
          action: "reservation.cancelled",
          entity: "reservation",
          entityId: existing.id,
          before: { status: existing.status, startAt: new Date(existing.start_at).toISOString() },
          after: {
            status: "cancelled",
            by: "guest",
            cancelReason: "guest_online",
            cancelledAt: now.toISOString(),
            notifications: notifications.map((item) => item.id),
          },
          meta,
        });
        return {
          reservation: await this.loadReservationDto(client, txVenue, existing.id, now),
          notifications,
          tableId: existing.table_id,
        };
      },
    );
    this.publish(venue.id, "reservation.cancelled", result.tableId);
    this.invalidateAvailability(venue.id);
    return { reservation: result.reservation, notifications: result.notifications };
  }
}
