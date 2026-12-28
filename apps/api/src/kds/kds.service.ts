import { Inject, Injectable } from "@nestjs/common";
import {
  canonicalAllergen,
  canonicalAllergens,
  canonicalKdsStation,
  KDS_CRITICAL_MINUTES,
  KDS_WARNING_MINUTES,
  summarizeKdsTickets,
} from "@vif/domain";
import type { PoolClient } from "pg";
import { appendAudit } from "../audit/audit.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { DatabaseService } from "../database/database.service.js";
import { ProblemException } from "../problem.js";
import { RealtimeService } from "../realtime/realtime.service.js";
import type { KdsCourseReadyInput } from "./kds.js";

interface KdsTicketRow {
  id: string;
  order_id: string;
  station: string;
  course: string;
  status: string;
  fired_at: Date;
  bumped_at: Date | null;
  table_session_id: string;
  table_id: string;
  table_label: string;
  section_name: string | null;
  covers: number;
  guest_name: string | null;
  server_name: string | null;
  guest_allergies: unknown;
}

interface KdsTicketItemRow {
  id: string;
  ticket_id: string;
  order_item_id: string;
  status: string;
  ticket_notes: string | null;
  menu_item_id: string;
  qty: number;
  seat: number | null;
  course: string;
  order_notes: string | null;
  name_fr: string;
  name_en: string;
  item_allergens: unknown;
  modifiers: unknown;
}

interface KdsModifierJson {
  nameFr?: unknown;
  nameEn?: unknown;
  allergens?: unknown;
}

interface KdsStationRow {
  id: string;
  name: string;
}

interface KdsTicketMutationRow {
  id: string;
  order_id: string;
  station: string;
  course: string;
  status: string;
  fired_at: Date;
  bumped_at: Date | null;
  table_id: string;
  table_label: string;
}

interface KdsOrderItemForAuditRow {
  order_item_id: string;
  menu_item_id: string;
  qty: number;
  name_fr: string;
  name_en: string;
}

export interface KdsGuestAllergenDto {
  allergen: string;
  severity: "mild" | "moderate" | "severe";
}

export interface KdsTicketItemModifierDto {
  nameFr: string;
  nameEn: string;
}

export interface KdsTicketItemDto {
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
  modifiers: KdsTicketItemModifierDto[];
}

export interface KdsTicketDto {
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
  guestAllergens: KdsGuestAllergenDto[];
  items: KdsTicketItemDto[];
}

export interface KdsAllDayDto {
  items: Array<{
    menuItemId: string;
    nameFr: string;
    nameEn: string;
    qty: number;
  }>;
  totalQty: number;
  activeTickets: number;
  lateTickets: number;
  criticalTickets: number;
}

export interface KdsItem86Dto {
  menuItemId: string;
  nameFr: string;
  nameEn: string;
  scope: "item" | "ingredient";
  ingredientKey: string | null;
  reason: string;
  startedAt: string;
}

export interface KdsSnapshotDto {
  serverTime: string;
  warningMinutes: number;
  criticalMinutes: number;
  tickets: KdsTicketDto[];
  bumped: KdsTicketDto[];
  stations: Array<{ id: string; name: string }>;
  allDay: KdsAllDayDto;
  items86: KdsItem86Dto[];
}

interface TicketPublishEvent {
  type: "order.item.bumped" | "order.item.fired";
  ticketId: string;
  orderId: string;
  orderItemId: string;
  menuItemId: string;
  station: string;
  stationId: string | null;
  course: string;
  tableId: string;
  tableLabel: string;
  at: string;
  recalled?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === "string");
}

function parseSeverity(value: unknown): "mild" | "moderate" | "severe" {
  const token = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (token === "severe" || token === "grave") {
    return "severe";
  }
  if (token === "moderate" || token === "moyenne") {
    return "moderate";
  }
  if (token === "mild" || token === "legere" || token === "légère") {
    return "mild";
  }
  return "mild";
}

const SEVERITY_RANK: Record<"mild" | "moderate" | "severe", number> = {
  mild: 1,
  moderate: 2,
  severe: 3,
};

function parseGuestAllergens(value: unknown): KdsGuestAllergenDto[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const byAllergen = new Map<string, KdsGuestAllergenDto>();
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.allergen !== "string") {
      continue;
    }
    const allergen = canonicalAllergen(entry.allergen);
    if (!allergen) {
      continue;
    }
    const severity = parseSeverity(entry.severity);
    const existing = byAllergen.get(allergen);
    if (!existing || SEVERITY_RANK[severity] > SEVERITY_RANK[existing.severity]) {
      byAllergen.set(allergen, { allergen, severity });
    }
  }
  return [...byAllergen.values()].sort((a, b) =>
    a.allergen < b.allergen ? -1 : a.allergen > b.allergen ? 1 : 0,
  );
}

function parseModifiers(value: unknown): {
  modifiers: KdsTicketItemModifierDto[];
  allergenTokens: string[];
} {
  if (!Array.isArray(value)) {
    return { modifiers: [], allergenTokens: [] };
  }
  const modifiers: KdsTicketItemModifierDto[] = [];
  const allergenTokens: string[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) {
      continue;
    }
    const raw = entry as KdsModifierJson;
    if (typeof raw.nameFr !== "string" || typeof raw.nameEn !== "string") {
      continue;
    }
    modifiers.push({ nameFr: raw.nameFr, nameEn: raw.nameEn });
    allergenTokens.push(...asStringArray(raw.allergens));
  }
  return { modifiers, allergenTokens };
}

function ticketNotFound(): ProblemException {
  return new ProblemException("not_found", { detail: "KDS ticket not found." });
}

function ticketConflict(code: string, detail: string): ProblemException {
  return new ProblemException("conflict", {
    detail,
    errors: [{ field: "ticketId", code, message: detail }],
  });
}

@Injectable()
export class KdsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
  ) {}

  private async assertAccess(actor: Actor, venueId: string, meta: RequestMeta): Promise<void> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
  }

  private async loadSnapshot(client: PoolClient, venueId: string): Promise<KdsSnapshotDto> {
    const nowResult = await client.query<{ now: Date }>("select now() as now");
    const now = new Date(nowResult.rows[0]?.now ?? Date.now());

    const stationResult = await client.query<KdsStationRow>(
      "select id, name from station where venue_id = $1 order by sort_order asc, name asc",
      [venueId],
    );
    const stationIdByName = new Map<string, string>();
    for (const station of stationResult.rows) {
      stationIdByName.set(station.name, station.id);
      const canonical = canonicalKdsStation(station.name);
      if (canonical) {
        stationIdByName.set(canonical, station.id);
      }
    }

    const ticketResult = await client.query<KdsTicketRow>(
      `select kt.id, kt.order_id, kt.station, kt.course, kt.status, kt.fired_at, kt.bumped_at,
              o.table_session_id, t.id as table_id, t.label as table_label,
              sec.name as section_name, ts.covers, g.name as guest_name,
              u.name as server_name,
              coalesce((
                select json_agg(json_build_object('allergen', ga.allergen, 'severity', ga.severity)
                                order by ga.allergen)
                from guest_allergy ga where ga.guest_id = ts.guest_id
              ), '[]'::json) as guest_allergies
       from kds_ticket kt
       join "order" o on o.id = kt.order_id
       join table_session ts on ts.id = o.table_session_id
       join "table" t on t.id = ts.table_id
       left join section sec on sec.id = t.section_id
       left join guest g on g.id = ts.guest_id
       left join app_user u on u.id = coalesce(ts.server_id, o.server_id)
       where kt.venue_id = $1
         and (
           kt.status = 'fired'
           or (kt.status = 'bumped' and kt.bumped_at is not null
               and kt.bumped_at >= now() - interval '30 minutes')
         )
       order by kt.fired_at desc, kt.id desc
       limit 200`,
      [venueId],
    );

    const ticketIds = ticketResult.rows.map((row) => row.id);
    const itemsByTicket = new Map<string, KdsTicketItemDto[]>();
    if (ticketIds.length > 0) {
      const itemResult = await client.query<KdsTicketItemRow>(
        `select kti.id, kti.ticket_id, kti.order_item_id, kti.status,
                kti.notes as ticket_notes, oi.menu_item_id, oi.qty, oi.seat, oi.course,
                oi.notes as order_notes, mi.name_fr, mi.name_en,
                mi.allergens as item_allergens,
                coalesce((
                  select json_agg(json_build_object(
                    'nameFr', mo.name_fr,
                    'nameEn', mo.name_en,
                    'allergens', mo.allergens
                  ) order by oim.id)
                  from order_item_modifier oim
                  join modifier_option mo on mo.id = oim.modifier_option_id
                  where oim.order_item_id = oi.id
                ), '[]'::json) as modifiers
         from kds_ticket_item kti
         join order_item oi on oi.id = kti.order_item_id
         join menu_item mi on mi.id = oi.menu_item_id
         where kti.ticket_id = any($1::text[])
         order by oi.created_at asc, kti.id asc`,
        [ticketIds],
      );
      for (const row of itemResult.rows) {
        const parsedModifiers = parseModifiers(row.modifiers);
        const item: KdsTicketItemDto = {
          id: row.id,
          orderItemId: row.order_item_id,
          menuItemId: row.menu_item_id,
          nameFr: row.name_fr,
          nameEn: row.name_en,
          qty: row.qty,
          seat: row.seat,
          course: row.course,
          status: row.status,
          notes: row.ticket_notes ?? row.order_notes,
          allergens: canonicalAllergens([
            ...asStringArray(row.item_allergens),
            ...parsedModifiers.allergenTokens,
          ]),
          modifiers: parsedModifiers.modifiers,
        };
        const list = itemsByTicket.get(row.ticket_id);
        if (list) {
          list.push(item);
        } else {
          itemsByTicket.set(row.ticket_id, [item]);
        }
      }
    }

    const nowIso = now.toISOString();
    const tickets: KdsTicketDto[] = [];
    const bumped: KdsTicketDto[] = [];
    for (const row of ticketResult.rows) {
      const station = canonicalKdsStation(row.station) ?? row.station;
      const dto: KdsTicketDto = {
        id: row.id,
        orderId: row.order_id,
        tableSessionId: row.table_session_id,
        tableId: row.table_id,
        tableLabel: row.table_label,
        sectionName: row.section_name,
        covers: row.covers,
        guestName: row.guest_name,
        serverName: row.server_name,
        station,
        stationId: stationIdByName.get(station) ?? null,
        course: row.course,
        status: row.status,
        firedAt: new Date(row.fired_at).toISOString(),
        bumpedAt: row.bumped_at ? new Date(row.bumped_at).toISOString() : null,
        guestAllergens: parseGuestAllergens(row.guest_allergies),
        items: itemsByTicket.get(row.id) ?? [],
      };
      if (row.status === "bumped") {
        bumped.push(dto);
      } else if (row.status === "fired") {
        tickets.push(dto);
      }
    }

    const summary = summarizeKdsTickets(
      tickets.map((ticket) => ({
        firedAt: ticket.firedAt,
        items: ticket.items.map((item) => ({
          menuItemId: item.menuItemId,
          nameFr: item.nameFr,
          nameEn: item.nameEn,
          qty: item.qty,
        })),
      })),
      now.getTime(),
    );

    const item86Result = await client.query<{
      menu_item_id: string;
      name_fr: string;
      name_en: string;
      scope: string;
      ingredient_key: string | null;
      reason: string;
      started_at: Date;
    }>(
      `select distinct on (i.menu_item_id)
              i.menu_item_id, mi.name_fr, mi.name_en, i.scope, i.ingredient_key, i.reason,
              i.started_at
       from item_86 i
       join menu_item mi on mi.id = i.menu_item_id
       where i.venue_id = $1 and i.ended_at is null
       order by i.menu_item_id, i.started_at desc, i.id desc`,
      [venueId],
    );
    const items86: KdsItem86Dto[] = item86Result.rows
      .map((row) => ({
        menuItemId: row.menu_item_id,
        nameFr: row.name_fr,
        nameEn: row.name_en,
        scope: row.scope === "ingredient" ? ("ingredient" as const) : ("item" as const),
        ingredientKey: row.ingredient_key,
        reason: row.reason,
        startedAt: new Date(row.started_at).toISOString(),
      }))
      .sort((a, b) => (a.nameFr < b.nameFr ? -1 : a.nameFr > b.nameFr ? 1 : 0));

    return {
      serverTime: nowIso,
      warningMinutes: KDS_WARNING_MINUTES,
      criticalMinutes: KDS_CRITICAL_MINUTES,
      tickets,
      bumped,
      stations: stationResult.rows.map((station) => ({
        id: station.id,
        name: station.name,
      })),
      allDay: {
        items: summary.items,
        totalQty: summary.totalQty,
        activeTickets: summary.activeTickets,
        lateTickets: summary.lateTickets,
        criticalTickets: summary.criticalTickets,
      },
      items86,
    };
  }

  private async loadMutationRow(
    client: PoolClient,
    venueId: string,
    ticketId: string,
  ): Promise<KdsTicketMutationRow> {
    const result = await client.query<KdsTicketMutationRow>(
      `select kt.id, kt.order_id, kt.station, kt.course, kt.status, kt.fired_at, kt.bumped_at,
              t.id as table_id, t.label as table_label
       from kds_ticket kt
       join "order" o on o.id = kt.order_id
       join table_session ts on ts.id = o.table_session_id
       join "table" t on t.id = ts.table_id
       where kt.id = $1 and kt.venue_id = $2
       for update of kt`,
      [ticketId, venueId],
    );
    const row = result.rows[0];
    if (!row) {
      throw ticketNotFound();
    }
    return row;
  }

  private async loadOrderItemNames(
    client: PoolClient,
    orderItemIds: ReadonlyArray<string>,
  ): Promise<Map<string, KdsOrderItemForAuditRow>> {
    if (orderItemIds.length === 0) {
      return new Map();
    }
    const result = await client.query<KdsOrderItemForAuditRow>(
      `select oi.id as order_item_id, oi.menu_item_id, oi.qty,
              mi.name_fr, mi.name_en
       from order_item oi
       join menu_item mi on mi.id = oi.menu_item_id
       where oi.id = any($1::text[])`,
      [orderItemIds],
    );
    return new Map(result.rows.map((row) => [row.order_item_id, row]));
  }

  private async stationIdsByName(
    client: PoolClient,
    venueId: string,
  ): Promise<Map<string, string>> {
    const result = await client.query<KdsStationRow>(
      "select id, name from station where venue_id = $1",
      [venueId],
    );
    const map = new Map<string, string>();
    for (const station of result.rows) {
      map.set(station.name, station.id);
      const canonical = canonicalKdsStation(station.name);
      if (canonical) {
        map.set(canonical, station.id);
      }
    }
    return map;
  }

  private async bumpLockedTicket(
    client: PoolClient,
    actor: Actor,
    venueId: string,
    ticket: KdsTicketMutationRow,
    stationIds: Map<string, string>,
    now: Date,
    meta: RequestMeta,
  ): Promise<TicketPublishEvent[]> {
    if (ticket.status !== "fired") {
      return [];
    }
    const station = canonicalKdsStation(ticket.station) ?? ticket.station;
    const stationId = stationIds.get(station) ?? null;
    const itemResult = await client.query<{ order_item_id: string }>(
      `select order_item_id from kds_ticket_item
       where ticket_id = $1 and status = 'fired'
       order by id asc
       for update`,
      [ticket.id],
    );
    const orderItemIds = itemResult.rows.map((row) => row.order_item_id);
    const itemNames = await this.loadOrderItemNames(client, orderItemIds);
    await client.query(`update kds_ticket set status = 'bumped', bumped_at = $2 where id = $1`, [
      ticket.id,
      now,
    ]);
    await client.query(
      `update kds_ticket_item set status = 'bumped'
       where ticket_id = $1 and status = 'fired'`,
      [ticket.id],
    );
    const at = now.toISOString();
    const events: TicketPublishEvent[] = [];
    for (const orderItemId of orderItemIds) {
      const info = itemNames.get(orderItemId);
      await appendAudit(client, {
        tenantId: actor.tenantId,
        venueId,
        actorId: actor.userId,
        action: "order.item.bumped",
        entity: "order_item",
        entityId: orderItemId,
        before: {
          ticketId: ticket.id,
          orderId: ticket.order_id,
          station,
          stationId,
          course: ticket.course,
          status: "fired",
          firedAt: new Date(ticket.fired_at).toISOString(),
        },
        after: {
          ticketId: ticket.id,
          orderId: ticket.order_id,
          orderItemId,
          menuItemId: info?.menu_item_id ?? null,
          nameFr: info?.name_fr ?? null,
          nameEn: info?.name_en ?? null,
          qty: info?.qty ?? null,
          station,
          stationId,
          course: ticket.course,
          tableId: ticket.table_id,
          tableLabel: ticket.table_label,
          status: "bumped",
          bumpedAt: at,
        },
        meta,
      });
      events.push({
        type: "order.item.bumped",
        ticketId: ticket.id,
        orderId: ticket.order_id,
        orderItemId,
        menuItemId: info?.menu_item_id ?? "",
        station,
        stationId,
        course: ticket.course,
        tableId: ticket.table_id,
        tableLabel: ticket.table_label,
        at,
      });
    }
    return events;
  }

  private async recallLockedTicket(
    client: PoolClient,
    actor: Actor,
    venueId: string,
    ticket: KdsTicketMutationRow,
    stationIds: Map<string, string>,
    now: Date,
    meta: RequestMeta,
  ): Promise<TicketPublishEvent[]> {
    if (ticket.status !== "bumped") {
      return [];
    }
    const station = canonicalKdsStation(ticket.station) ?? ticket.station;
    const stationId = stationIds.get(station) ?? null;
    const itemResult = await client.query<{ order_item_id: string }>(
      `select order_item_id from kds_ticket_item
       where ticket_id = $1 and status = 'bumped'
       order by id asc
       for update`,
      [ticket.id],
    );
    const orderItemIds = itemResult.rows.map((row) => row.order_item_id);
    const itemNames = await this.loadOrderItemNames(client, orderItemIds);
    await client.query(`update kds_ticket set status = 'fired', bumped_at = null where id = $1`, [
      ticket.id,
    ]);
    await client.query(
      `update kds_ticket_item set status = 'fired'
       where ticket_id = $1 and status = 'bumped'`,
      [ticket.id],
    );
    const at = now.toISOString();
    const events: TicketPublishEvent[] = [];
    for (const orderItemId of orderItemIds) {
      const info = itemNames.get(orderItemId);
      await appendAudit(client, {
        tenantId: actor.tenantId,
        venueId,
        actorId: actor.userId,
        action: "order.item.recalled",
        entity: "order_item",
        entityId: orderItemId,
        before: {
          ticketId: ticket.id,
          orderId: ticket.order_id,
          station,
          stationId,
          course: ticket.course,
          status: "bumped",
          bumpedAt: ticket.bumped_at ? new Date(ticket.bumped_at).toISOString() : null,
        },
        after: {
          ticketId: ticket.id,
          orderId: ticket.order_id,
          orderItemId,
          menuItemId: info?.menu_item_id ?? null,
          nameFr: info?.name_fr ?? null,
          nameEn: info?.name_en ?? null,
          qty: info?.qty ?? null,
          station,
          stationId,
          course: ticket.course,
          tableId: ticket.table_id,
          tableLabel: ticket.table_label,
          status: "fired",
          recalledAt: at,
          timerContinuesFrom: new Date(ticket.fired_at).toISOString(),
        },
        meta,
      });
      events.push({
        type: "order.item.fired",
        ticketId: ticket.id,
        orderId: ticket.order_id,
        orderItemId,
        menuItemId: info?.menu_item_id ?? "",
        station,
        stationId,
        course: ticket.course,
        tableId: ticket.table_id,
        tableLabel: ticket.table_label,
        at,
        recalled: true,
      });
    }
    return events;
  }

  private async publishEvents(
    actor: Actor,
    venueId: string,
    events: ReadonlyArray<TicketPublishEvent>,
    meta: RequestMeta,
  ): Promise<void> {
    for (const event of events) {
      try {
        const recalled = event.recalled === true;
        await this.realtime.publish({
          type: event.type,
          tenantId: actor.tenantId,
          venueId,
          aggregateId: event.orderItemId,
          actorId: actor.userId,
          traceId: meta.traceId,
          idempotencyKey: recalled
            ? `order.item.fired:recall:${event.ticketId}:${event.orderItemId}:${event.at}`
            : `order.item.bumped:${event.ticketId}:${event.orderItemId}:${event.at}`,
          payload: {
            ticketId: event.ticketId,
            orderId: event.orderId,
            orderItemId: event.orderItemId,
            menuItemId: event.menuItemId,
            station: event.station,
            stationId: event.stationId,
            course: event.course,
            tableId: event.tableId,
            tableLabel: event.tableLabel,
            ...(recalled ? { recalled: true } : {}),
          },
        });
      } catch {
        // Realtime fan-out is best-effort; the mutation is committed and audited.
      }
    }
  }

  private async dbNow(client: PoolClient): Promise<Date> {
    const result = await client.query<{ now: Date }>("select now() as now");
    return new Date(result.rows[0]?.now ?? Date.now());
  }

  private async loadSnapshotFor(actor: Actor, venueId: string): Promise<KdsSnapshotDto> {
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      (client) => this.loadSnapshot(client, venueId),
    );
  }

  async getTickets(actor: Actor, venueId: string, meta: RequestMeta): Promise<KdsSnapshotDto> {
    await this.assertAccess(actor, venueId, meta);
    await this.policies.assert(actor, "view_kds", {}, meta, { venueId });
    return this.loadSnapshotFor(actor, venueId);
  }

  async bumpTicket(
    actor: Actor,
    venueId: string,
    ticketId: string,
    meta: RequestMeta,
  ): Promise<KdsSnapshotDto> {
    await this.assertAccess(actor, venueId, meta);
    await this.policies.assert(actor, "bump_recall_kds", {}, meta, { venueId, ticketId });
    // Commit the mutation before reloading the snapshot so optimistic clients
    // never observe a read that raced the write transaction.
    const events = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const ticket = await this.loadMutationRow(client, venueId, ticketId);
        if (ticket.status === "bumped") {
          return [];
        }
        if (ticket.status !== "fired") {
          throw ticketConflict("ticket_not_fired", "This ticket is not active on the pass.");
        }
        const stationIds = await this.stationIdsByName(client, venueId);
        const now = await this.dbNow(client);
        return this.bumpLockedTicket(client, actor, venueId, ticket, stationIds, now, meta);
      },
    );
    await this.publishEvents(actor, venueId, events, meta);
    return this.loadSnapshotFor(actor, venueId);
  }

  async recallTicket(
    actor: Actor,
    venueId: string,
    ticketId: string,
    meta: RequestMeta,
  ): Promise<KdsSnapshotDto> {
    await this.assertAccess(actor, venueId, meta);
    await this.policies.assert(actor, "bump_recall_kds", {}, meta, { venueId, ticketId });
    const events = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const ticket = await this.loadMutationRow(client, venueId, ticketId);
        if (ticket.status === "fired") {
          return [];
        }
        if (ticket.status !== "bumped") {
          throw ticketConflict("ticket_not_bumped", "This ticket has not been bumped.");
        }
        const stationIds = await this.stationIdsByName(client, venueId);
        const now = await this.dbNow(client);
        return this.recallLockedTicket(client, actor, venueId, ticket, stationIds, now, meta);
      },
    );
    await this.publishEvents(actor, venueId, events, meta);
    return this.loadSnapshotFor(actor, venueId);
  }

  async bumpCourse(
    actor: Actor,
    venueId: string,
    input: KdsCourseReadyInput,
    meta: RequestMeta,
  ): Promise<KdsSnapshotDto> {
    await this.assertAccess(actor, venueId, meta);
    await this.policies.assert(actor, "bump_recall_kds", {}, meta, {
      venueId,
      orderId: input.orderId,
      course: input.course,
    });
    const events = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const orderResult = await client.query<{ id: string }>(
          `select id from "order" where id = $1 and venue_id = $2`,
          [input.orderId, venueId],
        );
        if (!orderResult.rows[0]) {
          throw new ProblemException("not_found", { detail: "Order not found." });
        }
        const ticketResult = await client.query<{ id: string }>(
          `select id from kds_ticket
           where order_id = $1 and course = $2 and venue_id = $3 and status = 'fired'
           order by fired_at asc, id asc
           for update`,
          [input.orderId, input.course, venueId],
        );
        if (ticketResult.rows.length === 0) {
          return [];
        }
        const stationIds = await this.stationIdsByName(client, venueId);
        const now = await this.dbNow(client);
        const bumped: TicketPublishEvent[] = [];
        for (const row of ticketResult.rows) {
          const ticket = await this.loadMutationRow(client, venueId, row.id);
          bumped.push(
            ...(await this.bumpLockedTicket(client, actor, venueId, ticket, stationIds, now, meta)),
          );
        }
        return bumped;
      },
    );
    await this.publishEvents(actor, venueId, events, meta);
    return this.loadSnapshotFor(actor, venueId);
  }
}
