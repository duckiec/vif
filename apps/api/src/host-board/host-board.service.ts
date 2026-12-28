import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  createOrderWithCheck,
  openTableSession,
  recalculateCheckTotals,
  SessionAlreadyOpenError,
} from "@vif/db";
import { computeWaitlistSuggestions, stableStringify, tableHasConflict } from "@vif/domain";
import type { PoolClient } from "pg";
import { appendAudit } from "../audit/audit.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { DatabaseService } from "../database/database.service.js";
import { FloorsService } from "../floors/floors.service.js";
import { ProblemException } from "../problem.js";
import {
  type BlockTableInput,
  type BlockTableResult,
  DEFAULT_TURN_MIN,
  type HostBoardAllergy,
  type HostBoardFloor,
  type HostBoardFloorSection,
  type HostBoardPacing,
  type HostBoardReservation,
  type HostBoardSectionBalance,
  type HostBoardServer,
  type HostBoardSession,
  type HostBoardSnapshot,
  type HostBoardTable,
  type HostBoardWaitlistEntry,
  initialsForName,
  isTableState,
  LIVE_TABLE_STATES,
  type MergeTablesInput,
  type MergeTablesResult,
  NON_SEATABLE_DB_STATES,
  SEATABLE_DB_STATES,
  type SeatPartyInput,
  type SeatPartyResult,
  type TableState,
  type TransferTableInput,
  type TransferTableResult,
  timerSnapshot,
} from "./host-board.js";
import { type HostBoardEventAction, HostBoardEventsService } from "./host-board-events.service.js";

interface VenueRow {
  id: string;
  name: string;
  timezone: string;
}

interface ServerMembershipRow {
  id: string;
  name: string;
}

interface SectionAssignmentRow {
  section_id: string;
  user_id: string;
  user_name: string;
}

interface ReservationRow {
  id: string;
  guest_id: string | null;
  guest_name: string | null;
  vip: boolean | null;
  party_size: number;
  start_at: Date;
  duration_min: number;
  status: string;
  source: string;
  table_id: string | null;
  table_label: string | null;
  table_ids: unknown;
  public_code: string | null;
  override_reason: string | null;
  notes: string | null;
  seated_at: Date | null;
  allergies: HostBoardAllergy[] | null;
}

interface WaitlistRow {
  id: string;
  guest_id: string | null;
  guest_name: string | null;
  vip: boolean | null;
  party_size: number;
  quoted_min: number;
  quoted_max: number;
  status: string;
  notes: string | null;
  created_at: Date;
  seated_at: Date | null;
  allergies: HostBoardAllergy[] | null;
}

interface SessionQueryRow {
  id: string;
  table_id: string;
  guest_id: string | null;
  covers: number;
  server_id: string | null;
  status: string;
  opened_at: Date;
  server_name: string | null;
  guest_name: string | null;
  order_id: string | null;
  check_id: string | null;
  check_total_cents: number | null;
}

interface BlockReasonRow {
  table_id: string;
  reason: string;
}

interface MetaQueryRow {
  server_now: Date;
  service_date: string;
  opens_at: Date;
  closes_at: Date;
}

interface TableRow {
  id: string;
  label: string;
  seats: number;
  section_id: string;
  floor_id: string;
  status: string;
}

interface SessionRow {
  id: string;
  table_id: string;
  guest_id: string | null;
  covers: number;
  server_id: string | null;
  status: string;
  opened_at: Date;
}

interface OrderRow {
  id: string;
  table_session_id: string;
  server_id: string | null;
  status: string;
}

interface CheckRow {
  id: string;
  order_id: string;
  status: string;
  total_cents: number;
}

interface CheckSummaryRow {
  id: string;
  total_cents: number;
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

function toIso(value: Date): string {
  return new Date(value).toISOString();
}

function asAllergies(value: unknown): HostBoardAllergy[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter(
      (entry): entry is { allergen: string; severity: string } =>
        typeof entry === "object" &&
        entry !== null &&
        "allergen" in entry &&
        "severity" in entry &&
        typeof entry.allergen === "string" &&
        typeof entry.severity === "string",
    )
    .map((entry) => ({ allergen: entry.allergen, severity: entry.severity }));
}

function serverFromRow(row: {
  user_id?: string;
  id?: string;
  name?: string;
  user_name?: string;
}): HostBoardServer {
  const id = row.id ?? row.user_id ?? "";
  const name = row.name ?? row.user_name ?? "";
  return { id, name, initials: initialsForName(name) };
}

function fieldProblem(
  code: "conflict" | "validation" | "not_found",
  field: string,
  fieldCode: string,
  detail: string,
): ProblemException {
  return new ProblemException(code, {
    detail,
    errors: [{ field, code: fieldCode, message: detail }],
  });
}

function pacingLevel(covers: number): "quiet" | "steady" | "peak" {
  if (covers <= 4) {
    return "quiet";
  }
  if (covers <= 8) {
    return "steady";
  }
  return "peak";
}

@Injectable()
export class HostBoardService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
    @Inject(FloorsService) private readonly floors: FloorsService,
    @Inject(HostBoardEventsService) private readonly events: HostBoardEventsService,
  ) {}

  private publish(
    venueId: string,
    action: HostBoardEventAction,
    tableId: string,
    occurredAt = new Date(),
  ): void {
    this.events.publish(venueId, {
      type: "host_board.updated",
      venueId,
      action,
      tableId,
      occurredAt: occurredAt.toISOString(),
    });
  }

  private async lockTable(
    client: PoolClient,
    venueId: string,
    tableId: string,
    field = "tableId",
  ): Promise<TableRow> {
    const result = await client.query<TableRow>(
      `select id, label, seats, section_id, floor_id, status
       from "table"
       where id = $1 and venue_id = $2
       for update`,
      [tableId, venueId],
    );
    const row = result.rows[0];
    if (!row) {
      throw fieldProblem("not_found", field, "table_not_found", "Table not found.");
    }
    return row;
  }

  private async findOpenSession(
    client: PoolClient,
    tableId: string,
    lock = true,
  ): Promise<SessionRow | null> {
    const result = await client.query<SessionRow>(
      `select id, table_id, guest_id, covers, server_id, status, opened_at
       from table_session
       where table_id = $1 and status = 'open'
       ${lock ? "for update" : ""}`,
      [tableId],
    );
    return result.rows[0] ?? null;
  }

  private async derivedTableState(client: PoolClient, table: TableRow): Promise<TableState> {
    const status = table.status;
    if (NON_SEATABLE_DB_STATES.has(status) && isTableState(status)) {
      return status;
    }
    if (status === "paid" || status === "reserved") {
      return status;
    }
    const reservation = await client.query<{ exists: boolean }>(
      `select exists(
         select 1 from reservation
         where table_id = $1 and status = 'confirmed'
       ) as exists`,
      [table.id],
    );
    if (reservation.rows[0]?.exists) {
      return "reserved";
    }
    return "available";
  }

  private async logStateEvent(
    client: PoolClient,
    input: {
      tenantId: string;
      venueId: string;
      tableId: string;
      sessionId: string | null;
      fromState: string;
      toState: string;
      actorId: string;
      reason?: string | null;
    },
  ): Promise<void> {
    await client.query(
      `insert into table_state_event
         (id, tenant_id, venue_id, table_id, session_id, from_state, to_state, actor_id, reason)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        newId("tse"),
        input.tenantId,
        input.venueId,
        input.tableId,
        input.sessionId,
        input.fromState,
        input.toState,
        input.actorId,
        input.reason ?? null,
      ],
    );
  }

  private async resolveServerId(
    client: PoolClient,
    actor: Actor,
    venueId: string,
    sectionId: string,
    requestedServerId: string | undefined,
  ): Promise<string | null> {
    if (requestedServerId) {
      const staff = await client.query<{ id: string }>(
        `select u.id
         from app_user u
         join membership m on m.user_id = u.id
         where u.id = $1
           and m.tenant_id = $2
           and (m.venue_id is null or m.venue_id = $3)
           and m.role in ('server', 'bartender')
         limit 1`,
        [requestedServerId, actor.tenantId, venueId],
      );
      if (staff.rows.length === 0) {
        throw fieldProblem(
          "validation",
          "serverId",
          "server_not_found",
          "The selected server is not available at this venue.",
        );
      }
      return requestedServerId;
    }

    const assigned = await client.query<{ id: string }>(
      `select u.id
       from section_assignment sa
       join shift sh on sh.id = sa.shift_id
       join app_user u on u.id = sa.user_id
       join membership m on m.user_id = u.id
       where sa.section_id = $1
         and sa.venue_id = $2
         and m.tenant_id = $3
         and (m.venue_id is null or m.venue_id = $2)
         and m.role in ('server', 'bartender')
       order by sh.starts_at desc, u.name asc
       limit 1`,
      [sectionId, venueId, actor.tenantId],
    );
    return assigned.rows[0]?.id ?? null;
  }

  private async resolveGuestId(
    client: PoolClient,
    guestId: string | null,
    fallbackGuestId: string | null,
  ): Promise<string | null> {
    const resolved = guestId ?? fallbackGuestId;
    if (!resolved) {
      return null;
    }
    const guest = await client.query<{ id: string }>(
      "select id from guest where id = $1 and deleted_at is null limit 1",
      [resolved],
    );
    if (guest.rows.length === 0) {
      throw fieldProblem("validation", "guestId", "guest_not_found", "Guest not found.");
    }
    return resolved;
  }

  async getHostBoard(
    actor: Actor,
    venueId: string,
    dateInput: string | undefined,
    meta: RequestMeta,
  ): Promise<HostBoardSnapshot> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "view_host_board", { readOnly: true }, meta, { venueId });
    const layouts = await this.floors.listFloors(actor, venueId, false, meta);

    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const venueResult = await client.query<VenueRow>(
        "select id, name, timezone from venue where id = $1",
        [venueId],
      );
      const venue = venueResult.rows[0];
      if (!venue) {
        throw new ProblemException("not_found", { detail: "Venue not found." });
      }

      const metaResult = await client.query<MetaQueryRow>(
        `select now() as server_now,
                coalesce($1::date, (now() at time zone $2)::date)::text as service_date,
                (coalesce($1::date, (now() at time zone $2)::date) + time '17:00') at time zone $2 as opens_at,
                (coalesce($1::date, (now() at time zone $2)::date) + time '22:00') at time zone $2 as closes_at`,
        [dateInput ?? null, venue.timezone],
      );
      const metaRow = metaResult.rows[0];
      if (!metaRow) {
        throw new ProblemException("internal", { detail: "Service clock could not be loaded." });
      }
      const serverNow = new Date(metaRow.server_now);
      const serviceDate = metaRow.service_date;
      const opensAt = new Date(metaRow.opens_at);
      const closesAt = new Date(metaRow.closes_at);

      const reservationResult = await client.query<ReservationRow>(
        `select r.id, r.guest_id, g.name as guest_name, g.vip, r.party_size, r.start_at,
                r.duration_min, r.status, r.source, r.table_id, t.label as table_label,
                r.table_ids, r.public_code, r.override_reason, r.notes, r.seated_at,
                coalesce((
                  select json_agg(json_build_object('allergen', ga.allergen, 'severity', ga.severity)
                                  order by ga.allergen)
                  from guest_allergy ga where ga.guest_id = r.guest_id
                ), '[]'::json) as allergies
         from reservation r
         left join guest g on g.id = r.guest_id
         left join "table" t on t.id = r.table_id
         where r.venue_id = $1
           and (r.start_at at time zone $2)::date = $3::date
           and r.status in ('confirmed', 'seated')
         order by r.start_at asc, g.name asc nulls last, r.id asc`,
        [venueId, venue.timezone, serviceDate],
      );
      const waitlistResult = await client.query<WaitlistRow>(
        `select w.id, w.guest_id, g.name as guest_name, g.vip, w.party_size, w.quoted_min,
                w.quoted_max, w.status, w.notes, w.created_at, w.seated_at,
                coalesce((
                  select json_agg(json_build_object('allergen', ga.allergen, 'severity', ga.severity)
                                  order by ga.allergen)
                  from guest_allergy ga where ga.guest_id = w.guest_id
                ), '[]'::json) as allergies
         from waitlist_entry w
         left join guest g on g.id = w.guest_id
         where w.venue_id = $1 and w.status = 'waiting'
         order by w.created_at asc, w.party_size desc, w.id asc`,
        [venueId],
      );
      const serverResult = await client.query<ServerMembershipRow>(
        `select distinct u.id, u.name
         from app_user u
         join membership m on m.user_id = u.id
         where m.tenant_id = $1
           and m.role in ('server', 'bartender')
           and (m.venue_id is null or m.venue_id = $2)
         order by u.name asc`,
        [actor.tenantId, venueId],
      );
      const assignmentResult = await client.query<SectionAssignmentRow>(
        `select sa.section_id, u.id as user_id, u.name as user_name
         from section_assignment sa
         join shift sh on sh.id = sa.shift_id
         join app_user u on u.id = sa.user_id
         where sa.venue_id = $1
           and (sh.starts_at at time zone $2)::date <= $3::date
           and (sh.ends_at at time zone $2)::date >= $3::date
         order by sh.starts_at desc, u.name asc`,
        [venueId, venue.timezone, serviceDate],
      );
      const sessionResult = await client.query<SessionQueryRow>(
        `select ts.id, ts.table_id, ts.guest_id, ts.covers, ts.server_id, ts.status, ts.opened_at,
                u.name as server_name, g.name as guest_name,
                o.id as order_id, c.id as check_id, c.total_cents as check_total_cents
         from table_session ts
         left join app_user u on u.id = ts.server_id
         left join guest g on g.id = ts.guest_id
         left join lateral (
           select o.id from "order" o
           where o.table_session_id = ts.id and o.status = 'open'
           order by o.opened_at asc, o.id asc
           limit 1
         ) o on true
         left join lateral (
           select c.id, c.total_cents from "check" c
           where c.order_id = o.id and c.status = 'open'
           order by c.created_at asc, c.id asc
           limit 1
         ) c on true
         where ts.venue_id = $1 and ts.status = 'open'
         order by ts.opened_at asc, ts.id asc`,
        [venueId],
      );
      const blockedResult = await client.query<BlockReasonRow>(
        `select distinct on (table_id) table_id, reason
         from table_state_event
         where venue_id = $1 and to_state = 'blocked' and reason is not null
         order by table_id, occurred_at desc, id desc`,
        [venueId],
      );

      const servers: HostBoardServer[] = serverResult.rows.map((row) => serverFromRow(row));
      const serversById = new Map(servers.map((server) => [server.id, server]));
      const assignmentsBySection = new Map<string, HostBoardServer[]>();
      for (const row of assignmentResult.rows) {
        let list = assignmentsBySection.get(row.section_id);
        if (!list) {
          list = [];
          assignmentsBySection.set(row.section_id, list);
        }
        if (!list.some((server) => server.id === row.user_id)) {
          list.push(
            serversById.get(row.user_id) ??
              serverFromRow({ user_id: row.user_id, user_name: row.user_name }),
          );
        }
      }

      const reservations: HostBoardReservation[] = reservationResult.rows.map((row) => ({
        id: row.id,
        guestId: row.guest_id,
        guestName: row.guest_name,
        partySize: row.party_size,
        startAt: toIso(row.start_at),
        durationMin: row.duration_min,
        status: row.status,
        source: row.source,
        tableId: row.table_id,
        tableLabel: row.table_label,
        tableIds:
          Array.isArray(row.table_ids) && row.table_ids.length > 0
            ? row.table_ids.filter((entry): entry is string => typeof entry === "string")
            : row.table_id
              ? [row.table_id]
              : [],
        publicCode: row.public_code,
        overrideReason: row.override_reason,
        overbooked: Boolean(row.override_reason),
        notes: row.notes,
        seatedAt: row.seated_at ? toIso(row.seated_at) : null,
        vip: row.vip === true,
        allergies: asAllergies(row.allergies),
      }));

      const waitlist: HostBoardWaitlistEntry[] = waitlistResult.rows.map((row) => ({
        id: row.id,
        guestId: row.guest_id,
        guestName: row.guest_name,
        partySize: row.party_size,
        quotedMin: row.quoted_min,
        quotedMax: row.quoted_max,
        status: row.status,
        notes: row.notes,
        createdAt: toIso(row.created_at),
        seatedAt: row.seated_at ? toIso(row.seated_at) : null,
        vip: row.vip === true,
        allergies: asAllergies(row.allergies),
      }));

      const sessionsByTable = new Map<string, SessionQueryRow>();
      for (const row of sessionResult.rows) {
        sessionsByTable.set(row.table_id, row);
      }
      const blockReasons = new Map<string, string>();
      for (const row of blockedResult.rows) {
        blockReasons.set(row.table_id, row.reason);
      }

      const seatedReservationsByTable = new Map<string, HostBoardReservation[]>();
      const confirmedReservationsByTable = new Map<string, HostBoardReservation[]>();
      for (const reservation of reservations) {
        if (!reservation.tableId) {
          continue;
        }
        const map =
          reservation.status === "seated"
            ? seatedReservationsByTable
            : confirmedReservationsByTable;
        const list = map.get(reservation.tableId) ?? [];
        list.push(reservation);
        map.set(reservation.tableId, list);
      }

      const pickReservation = (
        tableId: string,
        sessionRow: SessionQueryRow | undefined,
      ): HostBoardReservation | null => {
        if (sessionRow) {
          const seated = seatedReservationsByTable.get(tableId) ?? [];
          return (
            seated.find(
              (reservation) =>
                sessionRow.guest_id !== null && reservation.guestId === sessionRow.guest_id,
            ) ??
            seated[seated.length - 1] ??
            null
          );
        }
        const confirmed = confirmedReservationsByTable.get(tableId) ?? [];
        return confirmed[0] ?? null;
      };

      const floors: HostBoardFloor[] = layouts.map((layout) => {
        const layoutSections: HostBoardFloorSection[] = layout.sections.map((section) => ({
          id: section.id,
          code: section.code,
          name: section.name,
          color: section.color,
          sortOrder: section.sortOrder,
        }));
        const floorTables: HostBoardTable[] = layout.tables.map((table) => {
          const sessionRow = sessionsByTable.get(table.id);
          const reservation = pickReservation(table.id, sessionRow);
          const dbStatus = table.status;
          const effective = (() => {
            if (sessionRow) {
              return isTableState(dbStatus) && LIVE_TABLE_STATES.has(dbStatus)
                ? dbStatus
                : "seated";
            }
            if (NON_SEATABLE_DB_STATES.has(dbStatus) && isTableState(dbStatus)) {
              return dbStatus;
            }
            if (dbStatus === "paid" || dbStatus === "reserved") {
              return dbStatus;
            }
            if (reservation?.status === "confirmed") {
              return "reserved";
            }
            return "available";
          })() as TableState;
          const targetTurnMin =
            reservation?.status === "seated" ? reservation.durationMin : DEFAULT_TURN_MIN;
          const session: HostBoardSession | null = sessionRow
            ? {
                id: sessionRow.id,
                covers: sessionRow.covers,
                serverId: sessionRow.server_id,
                serverName: sessionRow.server_name,
                serverInitials: sessionRow.server_name
                  ? initialsForName(sessionRow.server_name)
                  : null,
                guestId: sessionRow.guest_id,
                guestName: sessionRow.guest_name ?? reservation?.guestName ?? null,
                openedAt: toIso(sessionRow.opened_at),
                status: sessionRow.status,
                targetTurnMin,
                orderId: sessionRow.order_id,
                checkId: sessionRow.check_id,
                checkTotalCents: Number(sessionRow.check_total_cents ?? 0),
              }
            : null;
          const timer = session
            ? timerSnapshot(new Date(session.openedAt), serverNow, targetTurnMin)
            : null;
          return {
            id: table.id,
            label: table.label,
            seats: table.seats,
            shape: table.shape,
            x: table.x,
            y: table.y,
            w: table.w,
            h: table.h,
            rotation: table.rotation,
            joinable: table.joinable,
            accessible: table.accessible,
            status: effective,
            dbStatus,
            sectionId: table.sectionId,
            floorId: layout.id,
            floorName: layout.name,
            notes: table.notes,
            session,
            reservation,
            timer,
            blockReason: effective === "blocked" ? (blockReasons.get(table.id) ?? null) : null,
          };
        });

        const sectionBalances: HostBoardSectionBalance[] = layoutSections.map((section) => {
          const sectionTables = floorTables.filter((table) => table.sectionId === section.id);
          const tableIds = new Set(sectionTables.map((table) => table.id));
          const reservedCovers = reservations
            .filter(
              (reservation) =>
                reservation.status === "confirmed" &&
                reservation.tableId !== null &&
                tableIds.has(reservation.tableId),
            )
            .reduce((sum, reservation) => sum + reservation.partySize, 0);
          return {
            id: section.id,
            code: section.code,
            name: section.name,
            color: section.color,
            sortOrder: section.sortOrder,
            floorId: layout.id,
            floorName: layout.name,
            servers: assignmentsBySection.get(section.id) ?? [],
            tables: sectionTables.length,
            seats: sectionTables.reduce((sum, table) => sum + table.seats, 0),
            openTables: sectionTables.filter((table) => table.session !== null).length,
            openCovers: sectionTables.reduce((sum, table) => sum + (table.session?.covers ?? 0), 0),
            reservedCovers,
            availableTables: sectionTables.filter(
              (table) => table.status === "available" || table.status === "reserved",
            ).length,
          };
        });

        return {
          id: layout.id,
          name: layout.name,
          width: layout.width,
          height: layout.height,
          version: layout.version,
          sections: layoutSections,
          sectionBalances,
          joins: layout.joins.map((join) => ({
            id: join.id,
            tableAId: join.tableAId,
            tableBId: join.tableBId,
            direction: join.direction,
          })),
          objects: layout.objects.map((object) => ({
            id: object.id,
            kind: object.kind,
            x: object.x,
            y: object.y,
            w: object.w,
            h: object.h,
            rotation: object.rotation,
            ...(object.label !== undefined ? { label: object.label } : {}),
            ...(object.color !== undefined ? { color: object.color } : {}),
            ...(object.sectionId !== undefined ? { sectionId: object.sectionId } : {}),
          })),
          tables: floorTables,
        };
      });

      const slotCount = Math.max(
        1,
        Math.round((closesAt.getTime() - opensAt.getTime()) / (15 * 60_000)),
      );
      const slotCovers = Array.from({ length: slotCount }, () => 0);
      const opensMs = opensAt.getTime();
      for (const reservation of reservations) {
        const index = Math.floor(
          (new Date(reservation.startAt).getTime() - opensMs) / (15 * 60_000),
        );
        if (index >= 0 && index < slotCount) {
          slotCovers[index] = (slotCovers[index] ?? 0) + reservation.partySize;
        }
      }
      const pacingSlots = slotCovers.map((covers, index) => ({
        startAt: new Date(opensMs + index * 15 * 60_000).toISOString(),
        covers,
        level: pacingLevel(covers),
      }));
      const peakCovers = slotCovers.reduce((max, covers) => Math.max(max, covers), 0);
      const pacing: HostBoardPacing = {
        level:
          reservations.length === 0 ? "none" : peakCovers === 0 ? "quiet" : pacingLevel(peakCovers),
        peakCovers,
        slots: pacingSlots,
      };

      const allTables = floors.flatMap((floor) => floor.tables);
      const openTables = allTables.filter((table) => table.session !== null);
      const activeReservations = reservations.map((reservation) => ({
        id: reservation.id,
        startAt: reservation.startAt,
        durationMin: reservation.durationMin,
        partySize: reservation.partySize,
        status: reservation.status,
        tableId: reservation.tableId,
        tableIds: reservation.tableIds,
      }));
      const freeTables = allTables.filter(
        (table) =>
          table.session === null &&
          (table.dbStatus === "available" || table.dbStatus === "reserved") &&
          !tableHasConflict(activeReservations, [table.id], serverNow, DEFAULT_TURN_MIN),
      );
      const waitlistSuggestions = computeWaitlistSuggestions({
        entries: waitlist.map((entry) => ({
          id: entry.id,
          partySize: entry.partySize,
          createdAt: new Date(entry.createdAt),
          quotedMax: entry.quotedMax,
        })),
        freeTables: freeTables.map((table) => ({
          id: table.id,
          label: table.label,
          seats: table.seats,
        })),
        now: serverNow,
      });

      return {
        venue: { id: venue.id, name: venue.name, timezone: venue.timezone },
        serviceDate,
        serverTime: toIso(serverNow),
        serviceWindow: { opensAt: toIso(opensAt), closesAt: toIso(closesAt) },
        floors,
        reservations,
        waitlist,
        servers,
        summary: {
          reservationCount: reservations.length,
          reservationCovers: reservations.reduce(
            (sum, reservation) => sum + reservation.partySize,
            0,
          ),
          waitlistCount: waitlist.length,
          waitlistCovers: waitlist.reduce((sum, entry) => sum + entry.partySize, 0),
          seatedTables: openTables.length,
          seatedCovers: openTables.reduce((sum, table) => sum + (table.session?.covers ?? 0), 0),
          availableTables: allTables.filter(
            (table) => table.status === "available" || table.status === "reserved",
          ).length,
          openChecksTotalCents: openTables.reduce(
            (sum, table) => sum + (table.session?.checkTotalCents ?? 0),
            0,
          ),
          turnMin: DEFAULT_TURN_MIN,
        },
        pacing,
        waitlistSuggestions,
      };
    });
  }

  async seatParty(
    actor: Actor,
    venueId: string,
    input: SeatPartyInput,
    meta: RequestMeta,
  ): Promise<SeatPartyResult> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "seat_transfer_merge_tables", {}, meta, { venueId });

    const requestId = input.clientRequestId?.trim() || null;
    let duplicateReplay = false;
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        if (requestId) {
          const replay = await client.query<{ response: SeatPartyResult | null }>(
            `select response from sync_outbox
             where venue_id = $1 and idempotency_key = $2 and status in ('synced', 'sent')
             limit 1`,
            [venueId, requestId],
          );
          if (replay.rows[0]?.response) {
            duplicateReplay = true;
            return replay.rows[0].response;
          }
        }
        const table = await this.lockTable(client, venueId, input.tableId);
        const existingSession = await this.findOpenSession(client, table.id);
        if (existingSession) {
          throw fieldProblem(
            "conflict",
            "tableId",
            "session_already_open",
            `Table ${table.label} already has an open session.`,
          );
        }
        if (!SEATABLE_DB_STATES.has(table.status)) {
          const state = table.status || "unavailable";
          throw fieldProblem(
            "conflict",
            "tableId",
            `table_${state}`,
            `Table ${table.label} is ${state} and cannot be seated.`,
          );
        }
        const fromState = await this.derivedTableState(client, table);

        let reservation: {
          id: string;
          guest_id: string | null;
          status: string;
          source: string;
        } | null = null;
        if (input.reservationId) {
          const reservationResult = await client.query<{
            id: string;
            guest_id: string | null;
            status: string;
            source: string;
          }>(
            `select id, guest_id, status, source
             from reservation
             where id = $1 and venue_id = $2
             for update`,
            [input.reservationId, venueId],
          );
          reservation = reservationResult.rows[0] ?? null;
          if (!reservation) {
            throw fieldProblem(
              "not_found",
              "reservationId",
              "reservation_not_found",
              "Reservation not found.",
            );
          }
          if (reservation.status !== "confirmed") {
            throw fieldProblem(
              "conflict",
              "reservationId",
              "reservation_unavailable",
              `Reservation is ${reservation.status} and cannot be seated.`,
            );
          }
        }

        let waitlistEntry: {
          id: string;
          guest_id: string | null;
          status: string;
          party_size: number;
        } | null = null;
        if (input.waitlistEntryId) {
          const waitlistResult = await client.query<{
            id: string;
            guest_id: string | null;
            status: string;
            party_size: number;
          }>(
            `select id, guest_id, status, party_size
             from waitlist_entry
             where id = $1 and venue_id = $2
             for update`,
            [input.waitlistEntryId, venueId],
          );
          waitlistEntry = waitlistResult.rows[0] ?? null;
          if (!waitlistEntry) {
            throw fieldProblem(
              "not_found",
              "waitlistEntryId",
              "waitlist_not_found",
              "Waitlist entry not found.",
            );
          }
          if (waitlistEntry.status !== "waiting") {
            throw fieldProblem(
              "conflict",
              "waitlistEntryId",
              "waitlist_unavailable",
              `Waitlist entry is ${waitlistEntry.status} and cannot be seated.`,
            );
          }
        }

        const guestId = await this.resolveGuestId(
          client,
          input.guestId ?? null,
          reservation?.guest_id ?? waitlistEntry?.guest_id ?? null,
        );
        const serverId = await this.resolveServerId(
          client,
          actor,
          venueId,
          table.section_id,
          input.serverId,
        );

        const sessionId = newId("tses");
        const orderId = newId("ord");
        const checkId = newId("chk");
        let session: Awaited<ReturnType<typeof openTableSession>>;
        try {
          session = await openTableSession(client, {
            id: sessionId,
            tenantId: actor.tenantId,
            venueId,
            tableId: table.id,
            covers: input.covers,
            guestId,
            serverId,
          });
        } catch (error) {
          if (error instanceof SessionAlreadyOpenError) {
            throw fieldProblem(
              "conflict",
              "tableId",
              "session_already_open",
              `Table ${table.label} already has an open session.`,
            );
          }
          throw error;
        }

        await createOrderWithCheck(client, {
          orderId,
          checkId,
          tenantId: actor.tenantId,
          venueId,
          tableSessionId: session.id,
          serverId,
        });

        await client.query(
          `update "table" set status = 'seated', updated_at = now() where id = $1`,
          [table.id],
        );

        if (reservation) {
          await client.query(
            `update reservation
             set status = 'seated', seated_at = now(), table_id = $2,
                 table_ids = jsonb_build_array($2::text), updated_at = now()
             where id = $1`,
            [reservation.id, table.id],
          );
        }
        let actualWaitMin: number | null = null;
        if (waitlistEntry) {
          const seatedWaitlist = await client.query<{ actual_wait_min: number }>(
            `update waitlist_entry
             set status = 'seated',
                 seated_at = now(),
                 actual_wait_min = greatest(0, floor(extract(epoch from (now() - created_at)) / 60))::int
             where id = $1
             returning actual_wait_min`,
            [waitlistEntry.id],
          );
          actualWaitMin = seatedWaitlist.rows[0]?.actual_wait_min ?? null;
        }

        await this.logStateEvent(client, {
          tenantId: actor.tenantId,
          venueId,
          tableId: table.id,
          sessionId: session.id,
          fromState,
          toState: "seated",
          actorId: actor.userId,
        });

        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "table.session.opened",
          entity: "table_session",
          entityId: session.id,
          before: { tableId: table.id, tableLabel: table.label, tableStatus: fromState },
          after: {
            tableId: table.id,
            tableLabel: table.label,
            sessionId: session.id,
            orderId,
            checkId,
            covers: input.covers,
            serverId,
            guestId,
            reservationId: reservation?.id ?? null,
            waitlistEntryId: waitlistEntry?.id ?? null,
            actualWaitMin,
          },
          meta,
        });

        if (reservation) {
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "reservation.seated",
            entity: "reservation",
            entityId: reservation.id,
            before: { status: reservation.status, source: reservation.source },
            after: {
              status: "seated",
              source: reservation.source,
              tableId: table.id,
              tableLabel: table.label,
              sessionId: session.id,
              orderId,
              checkId,
              covers: input.covers,
              guestId,
            },
            meta,
          });
        }
        if (waitlistEntry) {
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "waitlist.seated",
            entity: "waitlist_entry",
            entityId: waitlistEntry.id,
            before: { status: waitlistEntry.status },
            after: {
              status: "seated",
              tableId: table.id,
              tableLabel: table.label,
              sessionId: session.id,
              partySize: waitlistEntry.party_size,
              guestId: waitlistEntry.guest_id,
              actualWaitMin,
            },
            meta,
          });
        }

        const seated: SeatPartyResult = {
          tableId: table.id,
          sessionId: session.id,
          orderId,
          checkId,
          covers: input.covers,
          reservationId: reservation?.id ?? null,
          waitlistEntryId: waitlistEntry?.id ?? null,
          source: reservation?.source ?? null,
          actualWaitMin,
        };

        if (requestId) {
          const requestPayload: Record<string, unknown> = {
            tableId: input.tableId,
            covers: input.covers,
            ...(input.reservationId ? { reservationId: input.reservationId } : {}),
            ...(input.waitlistEntryId ? { waitlistEntryId: input.waitlistEntryId } : {}),
            ...(input.guestId ? { guestId: input.guestId } : {}),
            ...(input.serverId ? { serverId: input.serverId } : {}),
          };
          const payloadHash = createHash("sha256")
            .update(stableStringify(requestPayload))
            .digest("hex");
          await client.query(
            `insert into sync_outbox
               (id, tenant_id, venue_id, aggregate_type, aggregate_id, event_type, payload,
                payload_hash, idempotency_key, status, attempts, origin, device_id, response,
                next_attempt_at, synced_at, updated_at)
             values ($1, $2, $3, 'table', $4, 'table.seat', $5::jsonb, $6, $7, 'synced', 1,
                     'client', $8, $9::jsonb, now(), now(), now())
             on conflict (venue_id, idempotency_key) do update set
               status = 'synced',
               payload = excluded.payload,
               payload_hash = excluded.payload_hash,
               response = excluded.response,
               last_error = null,
               attempts = greatest(sync_outbox.attempts, 1),
               next_attempt_at = now(),
               dead_lettered_at = null,
               synced_at = now(),
               updated_at = now()`,
            [
              newId("sbo"),
              actor.tenantId,
              venueId,
              table.id,
              JSON.stringify(requestPayload),
              payloadHash,
              requestId,
              meta.device,
              JSON.stringify(seated),
            ],
          );
        }

        return seated;
      },
    );

    if (!duplicateReplay) {
      this.publish(venueId, "seat", result.tableId);
    }
    return result;
  }

  async transferTable(
    actor: Actor,
    venueId: string,
    input: TransferTableInput,
    meta: RequestMeta,
  ): Promise<TransferTableResult> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "seat_transfer_merge_tables", {}, meta, { venueId });
    if (input.fromTableId === input.toTableId) {
      throw fieldProblem(
        "validation",
        "toTableId",
        "same_table",
        "Choose two different tables for the transfer.",
      );
    }

    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const rows = await client.query<TableRow>(
          `select id, label, seats, section_id, floor_id, status
           from "table"
           where venue_id = $1 and id = any($2::text[])
           order by id
           for update`,
          [venueId, [input.fromTableId, input.toTableId]],
        );
        const fromTable = rows.rows.find((row) => row.id === input.fromTableId);
        const toTable = rows.rows.find((row) => row.id === input.toTableId);
        if (!fromTable) {
          throw fieldProblem("not_found", "fromTableId", "table_not_found", "Table not found.");
        }
        if (!toTable) {
          throw fieldProblem("not_found", "toTableId", "table_not_found", "Table not found.");
        }
        if (!SEATABLE_DB_STATES.has(toTable.status)) {
          const state = toTable.status || "unavailable";
          throw fieldProblem(
            "conflict",
            "toTableId",
            `table_${state}`,
            `Table ${toTable.label} is ${state} and cannot receive a transfer.`,
          );
        }
        if (await this.findOpenSession(client, toTable.id, false)) {
          throw fieldProblem(
            "conflict",
            "toTableId",
            "session_already_open",
            `Table ${toTable.label} already has an open session.`,
          );
        }
        const session = await this.findOpenSession(client, fromTable.id);
        if (!session) {
          throw fieldProblem(
            "conflict",
            "fromTableId",
            "session_not_open",
            `Table ${fromTable.label} has no open session to transfer.`,
          );
        }

        const toPreState = await this.derivedTableState(client, toTable);
        const fromState =
          isTableState(fromTable.status) && LIVE_TABLE_STATES.has(fromTable.status)
            ? fromTable.status
            : "seated";
        const checkResult = await client.query<CheckSummaryRow>(
          `select c.id, c.total_cents
           from "order" o
           join "check" c on c.order_id = o.id
           where o.table_session_id = $1 and c.status = 'open'
           order by c.created_at asc, c.id asc
           limit 1`,
          [session.id],
        );
        const check = checkResult.rows[0] ?? null;

        try {
          await client.query("update table_session set table_id = $2 where id = $1", [
            session.id,
            toTable.id,
          ]);
        } catch (error) {
          if (
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === "23505"
          ) {
            throw fieldProblem(
              "conflict",
              "toTableId",
              "session_already_open",
              `Table ${toTable.label} already has an open session.`,
            );
          }
          throw error;
        }

        await client.query(
          `update "table" set status = 'dirty', updated_at = now() where id = $1`,
          [fromTable.id],
        );
        await client.query(
          `update "table" set status = 'seated', updated_at = now() where id = $1`,
          [toTable.id],
        );
        await client.query(
          `update reservation
           set table_id = $2, updated_at = now()
           where venue_id = $3 and table_id = $1 and status = 'seated'`,
          [fromTable.id, toTable.id, venueId],
        );

        await this.logStateEvent(client, {
          tenantId: actor.tenantId,
          venueId,
          tableId: fromTable.id,
          sessionId: session.id,
          fromState,
          toState: "dirty",
          actorId: actor.userId,
          reason: `Transferred to ${toTable.label}`,
        });
        await this.logStateEvent(client, {
          tenantId: actor.tenantId,
          venueId,
          tableId: toTable.id,
          sessionId: session.id,
          fromState: toPreState,
          toState: "seated",
          actorId: actor.userId,
          reason: `Transferred from ${fromTable.label}`,
        });

        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "table.session.transferred",
          entity: "table_session",
          entityId: session.id,
          before: {
            sessionId: session.id,
            tableId: fromTable.id,
            tableLabel: fromTable.label,
            covers: session.covers,
            guestId: session.guest_id,
            checkId: check?.id ?? null,
            checkTotalCents: check?.total_cents ?? 0,
          },
          after: {
            sessionId: session.id,
            tableId: toTable.id,
            tableLabel: toTable.label,
            fromTableStatus: "dirty",
            toTableStatus: "seated",
            covers: session.covers,
            checkId: check?.id ?? null,
            checkTotalCents: check?.total_cents ?? 0,
          },
          meta,
        });

        return {
          sessionId: session.id,
          fromTableId: fromTable.id,
          toTableId: toTable.id,
          covers: session.covers,
          checkId: check?.id ?? null,
        } satisfies TransferTableResult;
      },
    );

    this.publish(venueId, "transfer", result.toTableId);
    return result;
  }

  async mergeTables(
    actor: Actor,
    venueId: string,
    input: MergeTablesInput,
    meta: RequestMeta,
  ): Promise<MergeTablesResult> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "seat_transfer_merge_tables", {}, meta, { venueId });
    if (input.sourceTableId === input.targetTableId) {
      throw fieldProblem(
        "validation",
        "targetTableId",
        "same_table",
        "Choose two different tables for the merge.",
      );
    }

    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const rows = await client.query<TableRow>(
          `select id, label, seats, section_id, floor_id, status
           from "table"
           where venue_id = $1 and id = any($2::text[])
           order by id
           for update`,
          [venueId, [input.sourceTableId, input.targetTableId]],
        );
        const sourceTable = rows.rows.find((row) => row.id === input.sourceTableId);
        const targetTable = rows.rows.find((row) => row.id === input.targetTableId);
        if (!sourceTable) {
          throw fieldProblem("not_found", "sourceTableId", "table_not_found", "Table not found.");
        }
        if (!targetTable) {
          throw fieldProblem("not_found", "targetTableId", "table_not_found", "Table not found.");
        }

        const sessionsResult = await client.query<SessionRow>(
          `select id, table_id, guest_id, covers, server_id, status, opened_at
           from table_session
           where table_id = any($1::text[]) and status = 'open'
           order by opened_at asc, id asc
           for update`,
          [[sourceTable.id, targetTable.id]],
        );
        const sourceSession = sessionsResult.rows.find((row) => row.table_id === sourceTable.id);
        const targetSession = sessionsResult.rows.find((row) => row.table_id === targetTable.id);
        if (!sourceSession) {
          throw fieldProblem(
            "conflict",
            "sourceTableId",
            "session_not_open",
            `Table ${sourceTable.label} has no open session to merge.`,
          );
        }
        if (!targetSession) {
          throw fieldProblem(
            "conflict",
            "targetTableId",
            "session_not_open",
            `Table ${targetTable.label} has no open session to merge into.`,
          );
        }

        const sessionIds = [sourceSession.id, targetSession.id];
        const ordersResult = await client.query<OrderRow>(
          `select id, table_session_id, server_id, status
           from "order"
           where table_session_id = any($1::text[])
           order by (status = 'open') desc, opened_at asc, id asc
           for update`,
          [sessionIds],
        );
        const orders = ordersResult.rows;
        const orderIds = orders.map((order) => order.id);
        const checksResult =
          orderIds.length > 0
            ? await client.query<CheckRow>(
                `select id, order_id, status, total_cents
                 from "check"
                 where order_id = any($1::text[])
                 order by created_at asc, id asc
                 for update`,
                [orderIds],
              )
            : { rows: [] as CheckRow[] };
        const checks = checksResult.rows;
        const checkIds = checks.map((check) => check.id);

        if (orders.some((order) => order.status !== "open")) {
          throw fieldProblem(
            "conflict",
            "sourceTableId",
            "merge_check_closed",
            "Cannot merge: a check in one of these sessions is already closed.",
          );
        }
        if (checks.some((check) => check.status !== "open")) {
          throw fieldProblem(
            "conflict",
            "sourceTableId",
            "merge_check_closed",
            "Cannot merge: a check in one of these sessions is already closed.",
          );
        }
        if (checkIds.length > 0) {
          const paymentResult = await client.query<{ id: string }>(
            "select id from payment where check_id = any($1::text[]) limit 1",
            [checkIds],
          );
          if (paymentResult.rows.length > 0) {
            throw fieldProblem(
              "conflict",
              "sourceTableId",
              "merge_payments_exist",
              "Cannot merge: a check already has a payment.",
            );
          }
          const splitResult = await client.query<{ id: string }>(
            "select id from check_split where check_id = any($1::text[]) limit 1",
            [checkIds],
          );
          if (splitResult.rows.length > 0) {
            throw fieldProblem(
              "conflict",
              "sourceTableId",
              "merge_check_split",
              "Cannot merge: a check has already been split.",
            );
          }
        }

        const targetOrder =
          orders.find(
            (order) => order.table_session_id === targetSession.id && order.status === "open",
          ) ?? null;
        const sourceOrder =
          orders.find(
            (order) => order.table_session_id === sourceSession.id && order.status === "open",
          ) ?? null;
        const primaryOrder = targetOrder ?? sourceOrder ?? orders[0] ?? null;
        let primaryCheck = primaryOrder
          ? (checks.find((check) => check.order_id === primaryOrder.id) ?? null)
          : null;

        let movedItems = 0;
        let movedOrders = 0;
        if (primaryOrder) {
          if (primaryOrder.table_session_id !== targetSession.id) {
            await client.query('update "order" set table_session_id = $2 where id = $1', [
              primaryOrder.id,
              targetSession.id,
            ]);
          }
          for (const order of orders) {
            if (order.id === primaryOrder.id) {
              continue;
            }
            const moved = await client.query(
              "update order_item set order_id = $2 where order_id = $1",
              [order.id, primaryOrder.id],
            );
            movedItems += moved.rowCount ?? 0;
            movedOrders += 1;
            const otherCheck = checks.find((check) => check.order_id === order.id) ?? null;
            if (otherCheck) {
              if (!primaryCheck) {
                await client.query('update "check" set order_id = $2 where id = $1', [
                  otherCheck.id,
                  primaryOrder.id,
                ]);
                primaryCheck = otherCheck;
              } else {
                await client.query("update discount set check_id = $2 where check_id = $1", [
                  otherCheck.id,
                  primaryCheck.id,
                ]);
                await client.query('delete from "check" where id = $1', [otherCheck.id]);
              }
            }
            await client.query('delete from "order" where id = $1', [order.id]);
          }
        }

        let checkTotalCents = 0;
        if (primaryCheck) {
          const recalculated = await recalculateCheckTotals(client, primaryCheck.id);
          checkTotalCents = recalculated.totalCents;
        }

        const covers = targetSession.covers + sourceSession.covers;
        await client.query(
          `update table_session
           set covers = $2, guest_id = $3, server_id = $4
           where id = $1`,
          [
            targetSession.id,
            covers,
            targetSession.guest_id ?? sourceSession.guest_id,
            targetSession.server_id ?? sourceSession.server_id,
          ],
        );
        await client.query(
          `update table_session
           set status = 'merged', closed_at = now()
           where id = $1`,
          [sourceSession.id],
        );
        await client.query(
          `update "table" set status = 'seated', updated_at = now() where id = $1`,
          [targetTable.id],
        );
        await client.query(
          `update "table" set status = 'dirty', updated_at = now() where id = $1`,
          [sourceTable.id],
        );
        await client.query(
          `update reservation
           set table_id = $2, updated_at = now()
           where venue_id = $3 and table_id = $1 and status = 'seated'`,
          [sourceTable.id, targetTable.id, venueId],
        );

        const sourceFromState =
          isTableState(sourceTable.status) && LIVE_TABLE_STATES.has(sourceTable.status)
            ? sourceTable.status
            : "seated";
        await this.logStateEvent(client, {
          tenantId: actor.tenantId,
          venueId,
          tableId: sourceTable.id,
          sessionId: sourceSession.id,
          fromState: sourceFromState,
          toState: "dirty",
          actorId: actor.userId,
          reason: `Merged into ${targetTable.label}`,
        });

        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "table.session.merged",
          entity: "table_session",
          entityId: targetSession.id,
          before: {
            sourceTableId: sourceTable.id,
            sourceTableLabel: sourceTable.label,
            sourceSessionId: sourceSession.id,
            sourceCovers: sourceSession.covers,
            targetTableId: targetTable.id,
            targetTableLabel: targetTable.label,
            targetSessionId: targetSession.id,
            targetCovers: targetSession.covers,
            checkIds,
          },
          after: {
            sessionId: targetSession.id,
            tableId: targetTable.id,
            tableLabel: targetTable.label,
            covers,
            checkId: primaryCheck?.id ?? null,
            checkTotalCents,
            movedItems,
            movedOrders,
            sourceSessionStatus: "merged",
            sourceTableStatus: "dirty",
          },
          meta,
        });

        return {
          sessionId: targetSession.id,
          sourceTableId: sourceTable.id,
          targetTableId: targetTable.id,
          covers,
          checkId: primaryCheck?.id ?? null,
          checkTotalCents,
        } satisfies MergeTablesResult;
      },
    );

    this.publish(venueId, "merge", result.targetTableId);
    return result;
  }

  async setTableBlocked(
    actor: Actor,
    venueId: string,
    input: BlockTableInput,
    meta: RequestMeta,
  ): Promise<BlockTableResult> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "seat_transfer_merge_tables", {}, meta, { venueId });

    let reason: string | null = null;
    if (input.blocked) {
      reason = input.reason.trim();
      if (reason.length < 3) {
        throw fieldProblem(
          "validation",
          "reason",
          "reason_required",
          "A block reason of at least 3 characters is required.",
        );
      }
    }

    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const table = await this.lockTable(client, venueId, input.tableId);
        if (input.blocked) {
          if (table.status === "blocked") {
            throw fieldProblem(
              "conflict",
              "tableId",
              "table_already_blocked",
              `Table ${table.label} is already blocked.`,
            );
          }
          if (await this.findOpenSession(client, table.id, false)) {
            throw fieldProblem(
              "conflict",
              "tableId",
              "table_has_open_session",
              `Table ${table.label} has an open session and cannot be blocked.`,
            );
          }
          const fromState = await this.derivedTableState(client, table);
          await client.query(
            `update "table" set status = 'blocked', updated_at = now() where id = $1`,
            [table.id],
          );
          await this.logStateEvent(client, {
            tenantId: actor.tenantId,
            venueId,
            tableId: table.id,
            sessionId: null,
            fromState,
            toState: "blocked",
            actorId: actor.userId,
            reason: reason as string,
          });
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "table.blocked",
            entity: "table",
            entityId: table.id,
            before: { tableId: table.id, tableLabel: table.label, status: fromState },
            after: {
              tableId: table.id,
              tableLabel: table.label,
              status: "blocked",
              reason,
            },
            meta,
          });
          return {
            tableId: table.id,
            blocked: true,
            status: "blocked",
            reason,
          } satisfies BlockTableResult;
        }

        if (table.status !== "blocked") {
          throw fieldProblem(
            "conflict",
            "tableId",
            "table_not_blocked",
            `Table ${table.label} is not blocked.`,
          );
        }
        const previousReason = await client.query<{ reason: string | null }>(
          `select reason
           from table_state_event
           where table_id = $1 and to_state = 'blocked'
           order by occurred_at desc, id desc
           limit 1`,
          [table.id],
        );
        await client.query(
          `update "table" set status = 'available', updated_at = now() where id = $1`,
          [table.id],
        );
        await this.logStateEvent(client, {
          tenantId: actor.tenantId,
          venueId,
          tableId: table.id,
          sessionId: null,
          fromState: "blocked",
          toState: "available",
          actorId: actor.userId,
          reason: input.reason ?? null,
        });
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "table.unblocked",
          entity: "table",
          entityId: table.id,
          before: {
            tableId: table.id,
            tableLabel: table.label,
            status: "blocked",
            reason: previousReason.rows[0]?.reason ?? null,
          },
          after: {
            tableId: table.id,
            tableLabel: table.label,
            status: "available",
            reason: input.reason ?? null,
          },
          meta,
        });
        return {
          tableId: table.id,
          blocked: false,
          status: "available",
          reason: input.reason ?? null,
        } satisfies BlockTableResult;
      },
    );

    this.publish(venueId, input.blocked ? "block" : "unblock", result.tableId);
    return result;
  }
}
