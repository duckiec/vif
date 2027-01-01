import { Inject, Injectable } from "@nestjs/common";
import { recalculateCheckTotals } from "@vif/db";
import {
  addDaysIso,
  hasPermission,
  localDateIso,
  parseVenueLocalDateTime,
  TRAINING_DEMO_OPEN_TABLES,
  TRAINING_DEMO_RESERVATION_TIMES,
  TRAINING_ONBOARDING_BUDGET_MINUTES,
  trainingOnboardingMinutes,
  trainingStepsForRoles,
} from "@vif/domain";
import type { PoolClient } from "pg";
import { appendAudit } from "../audit/audit.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { DatabaseService } from "../database/database.service.js";
import { ProblemException } from "../problem.js";
import type {
  TrainingDemoSummaryDto,
  TrainingResetResultDto,
  TrainingStatusDto,
} from "./training.js";
import { isVenueTraining } from "./training-mode.js";

interface VenueRow {
  id: string;
  tenant_id: string;
  name: string;
  timezone: string;
}

interface TableRow {
  id: string;
  label: string;
  seats: number;
  section_name: string | null;
}

interface MenuItemRow {
  id: string;
  name_fr: string;
  name_en: string;
  price_cents: number;
  station_name: string | null;
  category_name: string;
  menu_name: string;
}

interface GuestRow {
  id: string;
  name: string;
}

interface MemberRow {
  user_id: string;
  role: string;
}

const DEMO_TABLE_SPECS: ReadonlyArray<{
  label: string;
  covers: number;
  status: "seated" | "bill";
  minutesOpen: number;
  itemCount: number;
  barOnly?: boolean;
}> = [
  { label: "D04", covers: 4, status: "seated", minutesOpen: 52, itemCount: 2 },
  { label: "D07", covers: 2, status: "seated", minutesOpen: 18, itemCount: 2 },
  { label: "D13", covers: 6, status: "seated", minutesOpen: 71, itemCount: 3 },
  { label: "PAT02", covers: 4, status: "bill", minutesOpen: 96, itemCount: 2 },
  { label: "B01", covers: 2, status: "seated", minutesOpen: 12, itemCount: 2, barOnly: true },
];

const DEMO_WAITLIST: ReadonlyArray<{
  partySize: number;
  quotedMin: number;
  quotedMax: number;
  status: "waiting" | "called";
  minutesAgo: number;
}> = [
  { partySize: 2, quotedMin: 20, quotedMax: 35, status: "waiting", minutesAgo: 10 },
  { partySize: 4, quotedMin: 30, quotedMax: 45, status: "waiting", minutesAgo: 6 },
  { partySize: 2, quotedMin: 15, quotedMax: 25, status: "called", minutesAgo: 18 },
];

function courseForCategory(categoryName: string, menuName: string): string {
  const raw = `${categoryName} ${menuName}`.toLowerCase();
  if (
    raw.includes("boisson") ||
    raw.includes("cocktail") ||
    raw.includes("vin") ||
    raw.includes("bière") ||
    raw.includes("biere") ||
    raw.includes("beer") ||
    raw.includes("wine") ||
    raw.includes("drink")
  ) {
    return "drink";
  }
  if (
    raw.includes("entrée") ||
    raw.includes("entree") ||
    raw.includes("commencer") ||
    raw.includes("starter")
  ) {
    return "starter";
  }
  if (raw.includes("dessert")) {
    return "dessert";
  }
  return "main";
}

@Injectable()
export class TrainingService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
  ) {}

  async getStatus(actor: Actor, venueId: string, meta: RequestMeta): Promise<TrainingStatusDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    const now = new Date();
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const venue = await this.loadVenue(client, venueId);
        const isTraining = await isVenueTraining(client, venueId);
        const venueRoles = actor.venues.find((entry) => entry.id === venueId)?.roles ?? actor.roles;
        const steps = trainingStepsForRoles(venueRoles).map((step) => ({
          id: step.id,
          surface: step.surface,
          minutes: step.minutes,
        }));
        const demo = isTraining
          ? await this.buildDemoSummary(client, venueId, venue.timezone, now)
          : null;
        return {
          venueId,
          venueName: venue.name,
          timezone: venue.timezone,
          isTraining,
          canReset: isTraining && hasPermission(actor.roles, "reset_training_venue"),
          steps,
          totalMinutes: trainingOnboardingMinutes(trainingStepsForRoles(venueRoles)),
          budgetMinutes: TRAINING_ONBOARDING_BUDGET_MINUTES,
          demo,
          serverTime: now.toISOString(),
        };
      },
    );
  }

  async reset(
    actor: Actor,
    venueId: string,
    meta: RequestMeta,
    now: Date = new Date(),
  ): Promise<TrainingResetResultDto> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "reset_training_venue", {}, meta, { venueId });
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const venue = await this.loadVenue(client, venueId);
        const isTraining = await isVenueTraining(client, venueId);
        if (!isTraining) {
          throw new ProblemException("conflict", {
            detail: "Only a training venue can be reset. Live venue data was not touched.",
            errors: [
              {
                field: "venueId",
                code: "not_training_venue",
                message: "This venue is not in training mode.",
              },
            ],
          });
        }
        await client.query("select pg_advisory_xact_lock(hashtext($1))", [
          `training_reset:${venueId}`,
        ]);
        const summary = await this.resetDemo(client, {
          tenantId: actor.tenantId,
          venueId,
          timezone: venue.timezone,
          actorId: actor.userId,
          now,
        });
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "training.reset",
          entity: "venue",
          entityId: venueId,
          after: { ...summary, serviceDate: localDateIso(now, venue.timezone) },
          meta,
        });
        const venueRoles = actor.venues.find((entry) => entry.id === venueId)?.roles ?? actor.roles;
        const steps = trainingStepsForRoles(venueRoles).map((step) => ({
          id: step.id,
          surface: step.surface,
          minutes: step.minutes,
        }));
        const demo = await this.buildDemoSummary(client, venueId, venue.timezone, now);
        return {
          venueId,
          venueName: venue.name,
          timezone: venue.timezone,
          isTraining: true,
          canReset: hasPermission(actor.roles, "reset_training_venue"),
          steps,
          totalMinutes: trainingOnboardingMinutes(trainingStepsForRoles(venueRoles)),
          budgetMinutes: TRAINING_ONBOARDING_BUDGET_MINUTES,
          demo,
          serverTime: now.toISOString(),
          resetAt: now.toISOString(),
          serviceDate: localDateIso(now, venue.timezone),
          summary,
        };
      },
    );
  }

  private async loadVenue(client: PoolClient, venueId: string): Promise<VenueRow> {
    const result = await client.query<VenueRow>(
      "select id, tenant_id, name, timezone from venue where id = $1",
      [venueId],
    );
    const venue = result.rows[0];
    if (!venue) {
      throw new ProblemException("not_found", { detail: "Venue not found." });
    }
    return venue;
  }

  private async buildDemoSummary(
    client: PoolClient,
    venueId: string,
    timezone: string,
    now: Date,
  ): Promise<TrainingDemoSummaryDto> {
    const serviceDate = localDateIso(now, timezone);
    const dayStart = parseVenueLocalDateTime(serviceDate, "00:00", timezone);
    const dayEnd = parseVenueLocalDateTime(addDaysIso(serviceDate, 1), "00:00", timezone);
    const reservations = await client.query<{ count: number }>(
      `select count(*)::int as count from reservation
       where venue_id = $1 and status in ('confirmed', 'pending', 'seated')
         and ($2::timestamptz is null or start_at >= $2) and ($3::timestamptz is null or start_at < $3)`,
      [venueId, dayStart, dayEnd],
    );
    const waitlist = await client.query<{
      total: number;
      waiting: number;
    }>(
      `select count(*)::int as total,
              count(*) filter (where status = 'waiting')::int as waiting
       from waitlist_entry where venue_id = $1 and status in ('waiting', 'called')`,
      [venueId],
    );
    const sessions = await client.query<{ label: string }>(
      `select t.label from table_session ts
       join "table" t on t.id = ts.table_id
       where ts.venue_id = $1 and ts.status = 'open'
       order by t.label asc`,
      [venueId],
    );
    const counts = await client.query<{
      open_checks: number;
      order_items: number;
      kds_tickets: number;
      tables: number;
      menu_items: number;
    }>(
      `select
         (select count(*)::int from "check" where venue_id = $1 and status = 'open') as open_checks,
         (select count(*)::int from order_item oi join "order" o on o.id = oi.order_id
           where o.venue_id = $1 and o.status = 'open') as order_items,
         (select count(*)::int from kds_ticket where venue_id = $1 and status = 'fired') as kds_tickets,
         (select count(*)::int from "table" where venue_id = $1) as tables,
         (select count(*)::int from menu_item mi
           join category c on c.id = mi.category_id
           join menu m on m.id = c.menu_id
           where mi.venue_id = $1 and m.status = 'published' and mi.deleted_at is null) as menu_items`,
      [venueId],
    );
    const row = counts.rows[0];
    return {
      serviceDate,
      reservations: reservations.rows[0]?.count ?? 0,
      waitlistWaiting: waitlist.rows[0]?.waiting ?? 0,
      waitlistTotal: waitlist.rows[0]?.total ?? 0,
      openSessions: sessions.rows.length,
      openTables: sessions.rows.map((entry) => entry.label),
      openChecks: row?.open_checks ?? 0,
      orderItems: row?.order_items ?? 0,
      kdsTickets: row?.kds_tickets ?? 0,
      tables: row?.tables ?? 0,
      menuItems: row?.menu_items ?? 0,
    };
  }

  private async resetDemo(
    client: PoolClient,
    input: { tenantId: string; venueId: string; timezone: string; actorId: string; now: Date },
  ): Promise<{
    reservations: number;
    waitlist: number;
    openSessions: number;
    openTables: string[];
    openChecks: number;
    orderItems: number;
    kdsTickets: number;
  }> {
    const { tenantId, venueId, timezone, actorId, now } = input;
    // Append-only records (audit_event, notification_delivery_event,
    // fiscal_document, daily_close) are intentionally retained: they are
    // immutable history, and reset only replaces mutable demo state.
    const deleteOrder = [
      "notification_suppression",
      "notification",
      "approval",
      "payment_refund",
      "payment_settlement",
      "payment_intent",
      "payment_terminal",
      "kds_ticket_item",
      "kds_ticket",
      "check_split",
      "void_log",
      "discount",
      "payment",
      "order_item_modifier",
      "order_item",
      "order_send",
      "check",
      "order",
      "table_state_event",
      "table_session",
      "reservation",
      "waitlist_entry",
      "item_86_propagation",
      "item_86",
      "guest_export",
      "external_order",
      "integration_job",
      "integration_entity_map",
      "integration_sales_reconciliation",
      "integration_oauth_token",
      "integration_connection",
      "sync_outbox",
      "sync_conflict",
      "realtime_event",
    ];
    for (const table of deleteOrder) {
      await client.query(`delete from "${table}" where venue_id = $1`, [venueId]);
    }
    await client.query(
      `update "table" set status = 'available', updated_at = $2 where venue_id = $1`,
      [venueId, now],
    );
    // Training payments use the Moneris sandbox contract fake only; no live
    // terminal or card data is ever involved.
    await client.query(
      `insert into integration_connection
         (id, tenant_id, venue_id, provider, status, credentials_ref, last_sync_at, created_at, updated_at)
       values ('int_tr_demo_moneris', $1, $2, 'moneris', 'connected',
               'vault://local-sandbox/moneris', $3, $3, $3)`,
      [tenantId, venueId, now],
    );
    await client.query(
      `insert into payment_terminal
         (id, tenant_id, venue_id, provider, terminal_id, label, status, health, sandbox_outcome,
          last_health_check_at, last_seen_at, metadata, created_at, updated_at)
       values ('ptm_tr_demo_1', $1, $2, 'moneris', 'training-1', 'Terminal formation', 'paired',
               'healthy', 'approved', $3, $3, '{}'::jsonb, $3, $3)`,
      [tenantId, venueId, now],
    );

    const tableRows = await client.query<TableRow>(
      `select t.id, t.label, t.seats, s.name as section_name
       from "table" t
       join floor f on f.id = t.floor_id
       left join section s on s.id = t.section_id
       where t.venue_id = $1 and f.status = 'published'
       order by t.label asc`,
      [venueId],
    );
    const tables = tableRows.rows;
    const tableByLabel = new Map(tables.map((table) => [table.label, table]));
    const menuRows = await client.query<MenuItemRow>(
      `select mi.id, mi.name_fr, mi.name_en, mi.price_cents, st.name as station_name,
              c.name as category_name, m.name as menu_name
       from menu_item mi
       join category c on c.id = mi.category_id
       join menu m on m.id = c.menu_id
       left join station st on st.id = mi.station_id
       where mi.venue_id = $1 and m.status = 'published' and mi.deleted_at is null
         and mi.available = true
       order by m.name asc, c.sort_order asc, mi.sort_order asc, mi.id asc`,
      [venueId],
    );
    const allItems = menuRows.rows;
    const dinnerItems = allItems.filter((item) => item.menu_name === "Dîner");
    const foodPool = dinnerItems.length > 0 ? dinnerItems : allItems;
    const barPool = allItems.filter(
      (item) =>
        item.menu_name === "Boissons" ||
        item.station_name === "bar" ||
        item.category_name.toLowerCase().includes("boisson"),
    );
    const guestRows = await client.query<GuestRow>(
      `select id, name from guest
       where tenant_id = $1 and deleted_at is null and anonymized_at is null
       order by id asc limit 12`,
      [tenantId],
    );
    let guests = guestRows.rows;
    if (guests.length === 0) {
      await client.query(
        `insert into guest (id, tenant_id, name, locale)
         values ('gst_tr_demo_guest', $1, 'Invité Formation', 'fr-CA')
         on conflict (id) do nothing`,
        [tenantId],
      );
      guests = [{ id: "gst_tr_demo_guest", name: "Invité Formation" }];
    }
    const memberRows = await client.query<MemberRow>(
      `select distinct m.user_id, m.role
       from membership m
       where m.tenant_id = $1 and (m.venue_id = $2 or m.venue_id is null)
       order by m.user_id asc`,
      [tenantId, venueId],
    );
    const serverIds = [
      ...memberRows.rows.filter((row) => row.role === "server").map((row) => row.user_id),
      ...memberRows.rows.map((row) => row.user_id),
    ];
    const staffFor = (index: number): string | null => serverIds[index] ?? actorId ?? null;

    const serviceDate = localDateIso(now, timezone);
    const availableReservationTables = tables.filter(
      (table) =>
        !TRAINING_DEMO_OPEN_TABLES.includes(
          table.label as (typeof TRAINING_DEMO_OPEN_TABLES)[number],
        ),
    );
    const reservationTimes = TRAINING_DEMO_RESERVATION_TIMES;
    let reservations = 0;
    for (let index = 0; index < reservationTimes.length; index += 1) {
      const at = parseVenueLocalDateTime(serviceDate, reservationTimes[index] as string, timezone);
      if (!at) {
        continue;
      }
      const guest = guests[index % guests.length];
      const table =
        availableReservationTables[index % Math.max(1, availableReservationTables.length)];
      const status = index === reservationTimes.length - 1 ? "pending" : "confirmed";
      await client.query(
        `insert into reservation
           (id, tenant_id, venue_id, guest_id, party_size, start_at, duration_min, status, source,
            table_id, table_ids, public_code, approved_by, approval_reason, service_charge_bps, notes,
            confirmation_sent_at, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, 105, $7, 'phone', $8, $9::jsonb, $10, $11, $12, 0, $13, $14, $14, $14)`,
        [
          `res_tr_demo_${index + 1}`,
          tenantId,
          venueId,
          guest?.id ?? null,
          [2, 4, 6, 2][index] ?? 2,
          at,
          status,
          table?.id ?? null,
          JSON.stringify(table ? [table.id] : []),
          `VIF-TR${String(index + 1).padStart(2, "0")}`,
          actorId,
          status === "pending" ? "Grande table à confirmer" : null,
          status === "pending" ? "Table de démonstration" : null,
          now,
        ],
      );
      reservations += 1;
    }

    let waitlist = 0;
    for (let index = 0; index < DEMO_WAITLIST.length; index += 1) {
      const entry = DEMO_WAITLIST[index];
      if (!entry) {
        continue;
      }
      const guest = guests[(index + 4) % guests.length];
      const createdAt = new Date(now.getTime() - entry.minutesAgo * 60_000);
      await client.query(
        `insert into waitlist_entry
           (id, tenant_id, venue_id, guest_id, party_size, quoted_min, quoted_max, status, notes,
            actual_wait_min, called_at, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, null, $10, $11)`,
        [
          `wait_tr_demo_${index + 1}`,
          tenantId,
          venueId,
          guest?.id ?? null,
          entry.partySize,
          entry.quotedMin,
          entry.quotedMax,
          entry.status,
          "Liste d'attente de démonstration",
          entry.status === "called" ? new Date(now.getTime() - 4 * 60_000) : null,
          createdAt,
        ],
      );
      waitlist += 1;
    }

    let openSessions = 0;
    let openChecks = 0;
    let orderItems = 0;
    let kdsTickets = 0;
    const openTables: string[] = [];
    let itemSequence = 0;
    let ticketSequence = 0;
    let kdsItemSequence = 0;

    for (const spec of DEMO_TABLE_SPECS) {
      const table = tableByLabel.get(spec.label);
      if (!table) {
        continue;
      }
      const pool = spec.barOnly && barPool.length > 0 ? barPool : foodPool;
      if (pool.length === 0) {
        continue;
      }
      const openedAt = new Date(now.getTime() - spec.minutesOpen * 60_000);
      const sessionId = `tses_tr_demo_${spec.label}`;
      const orderId = `ord_tr_demo_${spec.label}`;
      const checkId = `chk_tr_demo_${spec.label}`;
      const guest = guests[(openTables.length + 1) % guests.length];
      const serverId = staffFor(openTables.length);
      await client.query(
        `insert into table_session
           (id, tenant_id, venue_id, table_id, guest_id, covers, server_id, status, opened_at, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, 'open', $8, $8)`,
        [
          sessionId,
          tenantId,
          venueId,
          table.id,
          guest?.id ?? null,
          spec.covers,
          serverId,
          openedAt,
        ],
      );
      await client.query(`update "table" set status = $2, updated_at = $3 where id = $1`, [
        table.id,
        spec.status,
        now,
      ]);
      await client.query(
        `insert into table_state_event
           (id, tenant_id, venue_id, table_id, session_id, from_state, to_state, actor_id, occurred_at)
         values ($1, $2, $3, $4, $5, 'available', 'seated', $6, $7)`,
        [`tse_tr_demo_${spec.label}_o`, tenantId, venueId, table.id, sessionId, actorId, openedAt],
      );
      if (spec.status === "bill") {
        await client.query(
          `insert into table_state_event
             (id, tenant_id, venue_id, table_id, session_id, from_state, to_state, actor_id, occurred_at)
           values ($1, $2, $3, $4, $5, 'seated', 'bill', $6, $7)`,
          [`tse_tr_demo_${spec.label}_b`, tenantId, venueId, table.id, sessionId, actorId, now],
        );
      }
      await client.query(
        `insert into "order"
           (id, tenant_id, venue_id, table_session_id, server_id, status, channel, opened_at)
         values ($1, $2, $3, $4, $5, 'open', 'dine_in', $6)`,
        [orderId, tenantId, venueId, sessionId, serverId, openedAt],
      );
      await client.query(
        `insert into "check"
           (id, tenant_id, venue_id, order_id, status, created_at, updated_at)
         values ($1, $2, $3, $4, 'open', $5, $5)`,
        [checkId, tenantId, venueId, orderId, openedAt],
      );
      const chosen = [];
      for (let index = 0; index < spec.itemCount; index += 1) {
        chosen.push(pool[(itemSequence + index) % pool.length] as MenuItemRow);
      }
      itemSequence += spec.itemCount;
      const kdsGroups = new Map<
        string,
        { station: string; course: string; itemIds: string[]; notes: Array<string | null> }
      >();
      for (let index = 0; index < chosen.length; index += 1) {
        const item = chosen[index] as MenuItemRow;
        const orderItemId = `oit_tr_demo_${spec.label}_${index + 1}`;
        const course = courseForCategory(item.category_name, item.menu_name);
        const seat = index === chosen.length - 1 && spec.covers > 1 ? 2 : 1;
        await client.query(
          `insert into order_item
             (id, tenant_id, venue_id, order_id, menu_item_id, seat, course, qty, status, notes,
              price_cents, created_at)
           values ($1, $2, $3, $4, $5, $6, $7, 1, 'sent', $8, $9, $10)`,
          [
            orderItemId,
            tenantId,
            venueId,
            orderId,
            item.id,
            seat,
            course,
            null,
            item.price_cents,
            new Date(openedAt.getTime() + (index + 1) * 60_000),
          ],
        );
        orderItems += 1;
        const station = item.station_name ?? "pass";
        const key = `${station}|${course}`;
        const group = kdsGroups.get(key) ?? { station, course, itemIds: [], notes: [] };
        group.itemIds.push(orderItemId);
        group.notes.push(null);
        kdsGroups.set(key, group);
      }
      await recalculateCheckTotals(client, checkId);
      openChecks += 1;
      for (const group of kdsGroups.values()) {
        ticketSequence += 1;
        const ticketId = `kds_tr_demo_${spec.label}_${ticketSequence}`;
        const firedAt = new Date(openedAt.getTime() + 2 * 60_000);
        await client.query(
          `insert into kds_ticket
             (id, tenant_id, venue_id, order_id, station, course, status, fired_at)
           values ($1, $2, $3, $4, $5, $6, 'fired', $7)`,
          [ticketId, tenantId, venueId, orderId, group.station, group.course, firedAt],
        );
        kdsTickets += 1;
        for (let index = 0; index < group.itemIds.length; index += 1) {
          kdsItemSequence += 1;
          await client.query(
            `insert into kds_ticket_item
               (id, tenant_id, venue_id, ticket_id, order_item_id, status, notes)
             values ($1, $2, $3, $4, $5, 'fired', $6)`,
            [
              `kdi_tr_demo_${kdsItemSequence}`,
              tenantId,
              venueId,
              ticketId,
              group.itemIds[index],
              group.notes[index] ?? null,
            ],
          );
        }
      }
      openSessions += 1;
      openTables.push(spec.label);
    }

    return {
      reservations,
      waitlist,
      openSessions,
      openTables,
      openChecks,
      orderItems,
      kdsTickets,
    };
  }
}
