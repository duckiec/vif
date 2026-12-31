import { Inject, Injectable } from "@nestjs/common";
import {
  availableSeatsFromFloors,
  buildCoversByHour,
  buildSalesMix,
  buildServiceInsights,
  buildTurnDistribution,
  buildWaitlistFunnel,
  computeAverageTurnMinutes,
  computeCheckAverageCents,
  computeDeltaPct,
  computeDeltaValue,
  computeRateOrNull,
  computeRevPashCents,
  formatCsv,
  previousComparableDateIso,
  type ReportService,
  type ReportWindow,
  reportWindow,
  SERVICE_DAY_BOUNDARY_HOUR,
  type ServiceInsight,
  serviceDateForInstant,
  serviceDayBounds,
  type TurnBucketId,
  windowHours,
} from "@vif/domain";
import type { PoolClient } from "pg";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { DatabaseService } from "../database/database.service.js";
import { ProblemException } from "../problem.js";
import type {
  ReportCsvResult,
  ReportCsvSection,
  ReportKpiMetric,
  ReportSummaryQuery,
} from "./reports.js";

export type DashboardDataState = "final" | "in_progress" | "pre_service" | "no_data" | "closed_day";

export interface DashboardKpiFigure {
  value: number | null;
  previous: number | null;
  deltaPct: number | null;
  deltaValue: number | null;
}

export interface DashboardSummary {
  venue: { id: string; name: string; timezone: string; currency: string };
  date: string;
  dateDefaulted: boolean;
  today: string;
  boundaryHour: number;
  generatedAt: string;
  service: ReportService;
  compare: "previous" | "none";
  dataState: DashboardDataState;
  isClosedDay: boolean;
  hoursOpen: number;
  latestServiceDate: string | null;
  comparison: { date: string | null; hasData: boolean };
  kpis: {
    covers: DashboardKpiFigure;
    checkAverage: DashboardKpiFigure;
    turnTime: DashboardKpiFigure;
    revPash: DashboardKpiFigure;
    netSalesCents: number;
    netSalesPreviousCents: number | null;
    netSalesDeltaPct: number | null;
    subtotalCents: number;
    discountsCents: number;
    gstCents: number;
    qstCents: number;
    taxCents: number;
    tipsCents: number;
    serviceChargeCents: number;
    totalCents: number;
    hoursOpen: number;
    availableSeats: number;
    seatHours: number;
    sessionsCount: number;
    openSessionsCount: number;
    checksCount: number;
  };
  charts: {
    coversByHour: ReturnType<typeof buildCoversByHour>;
    turnDistribution: ReturnType<typeof buildTurnDistribution>;
    salesMix: ReturnType<typeof buildSalesMix>;
    waitlistFunnel: ReturnType<typeof buildWaitlistFunnel>;
  };
  reservations: {
    total: number;
    reservedCovers: number;
    completed: number;
    confirmed: number;
    pending: number;
    seated: number;
    cancelled: number;
    noShow: number;
    noShowCoversLost: number;
    expected: number;
    noShowRate: number | null;
  };
  waitlist: {
    total: number;
    waiting: number;
    called: number;
    seated: number;
    conversionRate: number | null;
    avgActualWaitMin: number;
  };
  insights: ServiceInsight[];
}

interface VenueRow {
  id: string;
  name: string;
  slug: string | null;
  timezone: string;
  currency: string;
}

interface SessionAggregateRow {
  closed_sessions: number;
  covers: number;
  turn_seconds: number;
  open_sessions: number;
}

interface CoreMetrics {
  closedSessions: number;
  covers: number;
  turnSeconds: number;
  openSessions: number;
  netSalesCents: number;
  checksCount: number;
  subtotalCents: number;
  discountsCents: number;
  gstCents: number;
  qstCents: number;
  taxCents: number;
  tipsCents: number;
  serviceChargeCents: number;
  totalCents: number;
  availableSeats: number;
}

interface ReservationAggregateRow {
  status: string;
  count: number;
  covers: number;
}

const TURN_BUCKET_LABELS: Record<TurnBucketId, { fr: string; en: string }> = {
  lt90: { fr: "Moins de 90 min", en: "Under 90 min" },
  "90_119": { fr: "90–119 min", en: "90–119 min" },
  "120_149": { fr: "120–149 min", en: "120–149 min" },
  "150_plus": { fr: "150 min et plus", en: "150 min and over" },
};

const WAITLIST_STAGE_LABELS: Record<"added" | "called" | "seated", { fr: string; en: string }> = {
  added: { fr: "Ajoutées", en: "Added" },
  called: { fr: "Appelées ou installées", en: "Called or seated" },
  seated: { fr: "Installées", en: "Seated" },
};

function emptyFigure(): DashboardKpiFigure {
  return { value: null, previous: null, deltaPct: null, deltaValue: null };
}

function toFigure(current: number | null, previous: number | null): DashboardKpiFigure {
  return {
    value: current,
    previous,
    deltaPct: computeDeltaPct(current, previous),
    deltaValue: computeDeltaValue(current, previous),
  };
}

function emptyReservations(): DashboardSummary["reservations"] {
  return {
    total: 0,
    reservedCovers: 0,
    completed: 0,
    confirmed: 0,
    pending: 0,
    seated: 0,
    cancelled: 0,
    noShow: 0,
    noShowCoversLost: 0,
    expected: 0,
    noShowRate: null,
  };
}

function emptyWaitlist(): DashboardSummary["waitlist"] {
  return {
    total: 0,
    waiting: 0,
    called: 0,
    seated: 0,
    conversionRate: null,
    avgActualWaitMin: 0,
  };
}

function money(cents: number | null): string {
  return cents === null ? "" : (cents / 100).toFixed(2);
}

function fixed1(value: number | null): string {
  return value === null ? "" : value.toFixed(1);
}

function percent(rate: number | null): string {
  return rate === null ? "" : (rate * 100).toFixed(1);
}

function integer(value: number | null): string {
  return value === null ? "" : String(Math.round(value));
}

/**
 * Manager dashboard v1 (STEP-013): one SQL-backed read of a single service day
 * in the venue timezone with its 04:00 boundary, the previous comparable
 * service (same weekday one week earlier), deterministic insights, and CSV
 * exports for the summary and every chart card.
 */
@Injectable()
export class ReportsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
  ) {}

  async getSummary(
    actor: Actor,
    venueId: string,
    query: ReportSummaryQuery,
    meta: RequestMeta,
  ): Promise<DashboardSummary | ReportCsvResult> {
    await this.assertRead(actor, venueId, meta);
    if (query.format === "csv") {
      await this.policies.assert(actor, "export_reports", {}, meta, { venueId });
    }
    const now = new Date();
    const summary = await this.database.withAppContext({ tenantId: actor.tenantId }, (client) =>
      this.buildSummary(client, venueId, query, now),
    );
    if (query.format === "csv") {
      return this.buildCsv(summary, query.section, query.metric);
    }
    return summary;
  }

  private async assertRead(actor: Actor, venueId: string, meta: RequestMeta): Promise<void> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "view_reports", { readOnly: true }, meta, { venueId });
  }

  private async loadVenue(client: PoolClient, venueId: string): Promise<VenueRow> {
    const result = await client.query<VenueRow>(
      `select id, name, slug, timezone, currency from venue where id = $1`,
      [venueId],
    );
    const venue = result.rows[0];
    if (!venue) {
      throw new ProblemException("not_found", { detail: "Venue not found." });
    }
    return venue;
  }

  private async loadLatestServiceDate(
    client: PoolClient,
    venueId: string,
    timezone: string,
  ): Promise<string | null> {
    const result = await client.query<{ opened_at: Date }>(
      `select opened_at
       from table_session
       where venue_id = $1 and status = 'closed' and closed_at is not null
       order by opened_at desc
       limit 1`,
      [venueId],
    );
    const latest = result.rows[0];
    return latest ? serviceDateForInstant(new Date(latest.opened_at), timezone) : null;
  }

  /**
   * Default date when the caller did not pass one: today's service day when it
   * already has any signal (session, reservation, or waitlist entry), else the
   * latest service day with closed sessions, else today.
   */
  private async resolveDate(
    client: PoolClient,
    venueId: string,
    timezone: string,
    today: string,
    requested: string | undefined,
  ): Promise<{ date: string; defaulted: boolean }> {
    if (requested) {
      return { date: requested, defaulted: false };
    }
    const bounds = serviceDayBounds(today, timezone);
    if (bounds) {
      const signal = await client.query<{ has_signal: boolean }>(
        `select (
           exists(select 1 from table_session
                  where venue_id = $1 and opened_at >= $2 and opened_at < $3)
           or exists(select 1 from reservation
                     where venue_id = $1 and start_at >= $2 and start_at < $3)
           or exists(select 1 from waitlist_entry
                     where venue_id = $1 and created_at >= $2 and created_at < $3)
         ) as has_signal`,
        [venueId, bounds.start, bounds.end],
      );
      if (signal.rows[0]?.has_signal) {
        return { date: today, defaulted: true };
      }
    }
    const latest = await this.loadLatestServiceDate(client, venueId, timezone);
    return { date: latest ?? today, defaulted: true };
  }

  private async loadCore(
    client: PoolClient,
    venueId: string,
    date: string,
    window: ReportWindow,
  ): Promise<CoreMetrics> {
    // One pg client runs queries sequentially: never Promise.all on a single transaction client.
    const sessions = await client.query<SessionAggregateRow>(
      `select count(*) filter (where status = 'closed' and closed_at is not null)::int as closed_sessions,
              coalesce(sum(case when status = 'closed' and closed_at is not null then covers else 0 end), 0)::int as covers,
              coalesce(sum(case when status = 'closed' and closed_at is not null then extract(epoch from (closed_at - opened_at)) else 0 end), 0)::float8 as turn_seconds,
              count(*) filter (where status = 'open')::int as open_sessions
       from table_session
       where venue_id = $1 and opened_at >= $2 and opened_at < $3`,
      [venueId, window.start, window.end],
    );
    const sales = await client.query<{
      net_cents: number;
      checks: number;
      subtotal_cents: number;
      discount_cents: number;
      gst_cents: number;
      qst_cents: number;
      tax_cents: number;
      tip_cents: number;
      service_charge_cents: number;
      total_cents: number;
    }>(
      `select coalesce(sum((c.subtotal_cents - c.discount_cents)::float8), 0)::float8 as net_cents,
              count(*)::int as checks,
              coalesce(sum(c.subtotal_cents), 0)::float8 as subtotal_cents,
              coalesce(sum(c.discount_cents), 0)::float8 as discount_cents,
              coalesce(sum(c.gst_cents), 0)::float8 as gst_cents,
              coalesce(sum(c.qst_cents), 0)::float8 as qst_cents,
              coalesce(sum(c.tax_cents), 0)::float8 as tax_cents,
              coalesce(sum(c.tip_cents), 0)::float8 as tip_cents,
              coalesce(sum(c.service_charge_cents), 0)::float8 as service_charge_cents,
              coalesce(sum(c.total_cents), 0)::float8 as total_cents
       from table_session s
       join "order" o on o.table_session_id = s.id
       join "check" c on c.order_id = o.id
       where s.venue_id = $1 and s.status = 'closed' and c.status = 'closed'
         and s.opened_at >= $2 and s.opened_at < $3`,
      [venueId, window.start, window.end],
    );
    const floors = await client.query<{ name: string; seats: number }>(
      `select f.name, coalesce(sum(t.seats), 0)::int as seats
       from (
         select distinct on (name) id, name
         from floor
         where venue_id = $1 and status = 'published'
         order by name, version desc
       ) f
       join "table" t on t.floor_id = f.id
       group by f.name`,
      [venueId],
    );
    const sessionRow = sessions.rows[0];
    const salesRow = sales.rows[0];
    return {
      closedSessions: Number(sessionRow?.closed_sessions ?? 0),
      covers: Number(sessionRow?.covers ?? 0),
      turnSeconds: Number(sessionRow?.turn_seconds ?? 0),
      openSessions: Number(sessionRow?.open_sessions ?? 0),
      netSalesCents: Math.round(Number(salesRow?.net_cents ?? 0)),
      checksCount: Number(salesRow?.checks ?? 0),
      subtotalCents: Math.round(Number(salesRow?.subtotal_cents ?? 0)),
      discountsCents: Math.round(Number(salesRow?.discount_cents ?? 0)),
      gstCents: Math.round(Number(salesRow?.gst_cents ?? 0)),
      qstCents: Math.round(Number(salesRow?.qst_cents ?? 0)),
      taxCents: Math.round(Number(salesRow?.tax_cents ?? 0)),
      tipsCents: Math.round(Number(salesRow?.tip_cents ?? 0)),
      serviceChargeCents: Math.round(Number(salesRow?.service_charge_cents ?? 0)),
      totalCents: Math.round(Number(salesRow?.total_cents ?? 0)),
      availableSeats: availableSeatsFromFloors(
        floors.rows.map((row) => ({ name: row.name, seats: Number(row.seats) })),
        date,
      ),
    };
  }

  private async loadReservations(
    client: PoolClient,
    venueId: string,
    start: Date,
    end: Date,
  ): Promise<DashboardSummary["reservations"]> {
    const result = await client.query<ReservationAggregateRow>(
      `select status, count(*)::int as count, coalesce(sum(party_size), 0)::int as covers
       from reservation
       where venue_id = $1 and start_at >= $2 and start_at < $3
       group by status`,
      [venueId, start, end],
    );
    const count = (status: string): number =>
      Number(result.rows.find((row) => row.status === status)?.count ?? 0);
    const covers = (status: string): number =>
      Number(result.rows.find((row) => row.status === status)?.covers ?? 0);
    const completed = count("completed");
    const confirmed = count("confirmed");
    const pending = count("pending");
    const seated = count("seated");
    const noShow = count("no_show");
    const cancelled = count("cancelled");
    const expected = completed + seated + noShow + confirmed;
    const total = result.rows.reduce((sum, row) => sum + Number(row.count), 0);
    return {
      total,
      reservedCovers: covers("pending") + covers("confirmed") + covers("seated"),
      completed,
      confirmed,
      pending,
      seated,
      cancelled,
      noShow,
      noShowCoversLost: covers("no_show"),
      expected,
      noShowRate: computeRateOrNull(noShow, expected),
    };
  }

  private async loadWaitlist(
    client: PoolClient,
    venueId: string,
    start: Date,
    end: Date,
  ): Promise<DashboardSummary["waitlist"]> {
    const result = await client.query<{
      total: number;
      waiting: number;
      called: number;
      seated: number;
      avg_wait: number | null;
    }>(
      `select count(*)::int as total,
              count(*) filter (where status = 'waiting')::int as waiting,
              count(*) filter (where status = 'seated' or called_at is not null)::int as called,
              count(*) filter (where status = 'seated')::int as seated,
              (round(avg(
                case when status = 'seated' and seated_at is not null
                  then coalesce(actual_wait_min::numeric, extract(epoch from (seated_at - created_at)) / 60)
                end
              )))::int as avg_wait
       from waitlist_entry
       where venue_id = $1 and created_at >= $2 and created_at < $3`,
      [venueId, start, end],
    );
    const row = result.rows[0];
    const total = Number(row?.total ?? 0);
    const seated = Number(row?.seated ?? 0);
    return {
      total,
      waiting: Number(row?.waiting ?? 0),
      called: Number(row?.called ?? 0),
      seated,
      conversionRate: computeRateOrNull(seated, total),
      avgActualWaitMin: Number(row?.avg_wait ?? 0),
    };
  }

  private async loadCharts(
    client: PoolClient,
    venueId: string,
    timezone: string,
    window: ReportWindow,
    waitlist: DashboardSummary["waitlist"],
  ): Promise<DashboardSummary["charts"]> {
    const hourly = await client.query<{ hour: number; sessions: number; covers: number }>(
      `select extract(hour from (opened_at at time zone $4))::int as hour,
              count(*)::int as sessions,
              coalesce(sum(covers), 0)::int as covers
       from table_session
       where venue_id = $1 and status = 'closed' and closed_at is not null
         and opened_at >= $2 and opened_at < $3
       group by 1
       order by 1`,
      [venueId, window.start, window.end, timezone],
    );
    const durations = await client.query<{ minutes: number }>(
      `select ((extract(epoch from (closed_at - opened_at))) / 60)::float8 as minutes
       from table_session
       where venue_id = $1 and status = 'closed' and closed_at is not null
         and opened_at >= $2 and opened_at < $3`,
      [venueId, window.start, window.end],
    );
    const mix = await client.query<{
      categoryId: string;
      nameFr: string;
      nameEn: string;
      itemsSold: number;
      grossRevenueCents: number;
    }>(
      `select mi.category_id as "categoryId",
              cat.name as "nameFr",
              coalesce(nullif(cat.name_en, ''), cat.name) as "nameEn",
              coalesce(sum(oi.qty), 0)::int as "itemsSold",
              coalesce(sum((oi.qty::float8) * (oi.price_cents + coalesce(mods.delta_cents, 0))), 0)::float8 as "grossRevenueCents"
       from table_session s
       join "order" o on o.table_session_id = s.id
       join order_item oi on oi.order_id = o.id
       join menu_item mi on mi.id = oi.menu_item_id
       join category cat on cat.id = mi.category_id
       left join (
         select order_item_id, sum(price_delta_cents)::int as delta_cents
         from order_item_modifier
         group by order_item_id
       ) mods on mods.order_item_id = oi.id
       where s.venue_id = $1 and s.status = 'closed'
         and s.opened_at >= $2 and s.opened_at < $3
         and oi.status <> 'voided'
       group by mi.category_id, cat.name, cat.name_en`,
      [venueId, window.start, window.end],
    );
    return {
      coversByHour: buildCoversByHour(
        hourly.rows.map((row) => ({
          hour: Number(row.hour),
          covers: Number(row.covers),
          sessions: Number(row.sessions),
        })),
        windowHours(window),
      ),
      turnDistribution: buildTurnDistribution(durations.rows.map((row) => Number(row.minutes))),
      salesMix: buildSalesMix(
        mix.rows.map((row) => ({
          categoryId: row.categoryId,
          nameFr: row.nameFr,
          nameEn: row.nameEn,
          itemsSold: Number(row.itemsSold),
          grossRevenueCents: Math.round(Number(row.grossRevenueCents)),
        })),
      ),
      waitlistFunnel: buildWaitlistFunnel({
        total: waitlist.total,
        called: waitlist.called,
        seated: waitlist.seated,
      }),
    };
  }

  private async buildSummary(
    client: PoolClient,
    venueId: string,
    query: ReportSummaryQuery,
    now: Date,
  ): Promise<DashboardSummary> {
    const venue = await this.loadVenue(client, venueId);
    const timezone = venue.timezone;
    const today = serviceDateForInstant(now, timezone);
    const { date, defaulted } = await this.resolveDate(
      client,
      venueId,
      timezone,
      today,
      query.date,
    );
    const window = reportWindow(date, timezone, query.service);
    const latestServiceDate = await this.loadLatestServiceDate(client, venueId, timezone);
    const base = {
      venue: {
        id: venue.id,
        name: venue.name,
        timezone,
        currency: venue.currency,
      },
      date,
      dateDefaulted: defaulted,
      today,
      boundaryHour: SERVICE_DAY_BOUNDARY_HOUR,
      generatedAt: now.toISOString(),
      service: query.service,
      compare: query.compare,
      latestServiceDate,
    } satisfies Partial<DashboardSummary>;

    if (!window) {
      return {
        ...base,
        dataState: "closed_day",
        isClosedDay: true,
        hoursOpen: 0,
        comparison: { date: null, hasData: false },
        kpis: emptyKpis(),
        charts: emptyCharts(),
        reservations: emptyReservations(),
        waitlist: emptyWaitlist(),
        insights: [],
      };
    }

    const core = await this.loadCore(client, venueId, date, window);
    const isClosedDay =
      window.windows.length === 0 && core.closedSessions === 0 && core.openSessions === 0;
    if (isClosedDay) {
      return {
        ...base,
        dataState: "closed_day",
        isClosedDay: true,
        hoursOpen: 0,
        comparison: { date: null, hasData: false },
        kpis: emptyKpis(),
        charts: emptyCharts(),
        reservations: emptyReservations(),
        waitlist: emptyWaitlist(),
        insights: [],
      };
    }

    const reservations = await this.loadReservations(client, venueId, window.start, window.end);
    const waitlist = await this.loadWaitlist(client, venueId, window.start, window.end);

    const hasServiceData = core.closedSessions > 0 || core.openSessions > 0;
    if (!hasServiceData) {
      const dataState: DashboardDataState = date >= today ? "pre_service" : "no_data";
      return {
        ...base,
        dataState,
        isClosedDay: false,
        hoursOpen: window.hoursOpen,
        comparison: { date: null, hasData: false },
        kpis: emptyKpis(),
        charts: emptyCharts(),
        reservations,
        waitlist,
        insights: [],
      };
    }

    const comparePrevious = query.compare === "previous";
    const previousDate = previousComparableDateIso(date);
    let previous: CoreMetrics | null = null;
    let previousWindow: ReportWindow | null = null;
    let comparison: DashboardSummary["comparison"] = { date: null, hasData: false };
    if (comparePrevious) {
      previousWindow = reportWindow(previousDate, timezone, query.service);
      if (previousWindow) {
        const previousCore = await this.loadCore(client, venueId, previousDate, previousWindow);
        comparison = { date: previousDate, hasData: previousCore.closedSessions > 0 };
        if (previousCore.closedSessions > 0) {
          previous = previousCore;
        }
      }
    }

    const netSalesCents = core.netSalesCents;
    const checkAverage = computeCheckAverageCents(netSalesCents, core.covers);
    const turnMinutes = computeAverageTurnMinutes(core.turnSeconds, core.closedSessions);
    const revPash = computeRevPashCents(netSalesCents, core.availableSeats, window.hoursOpen);

    const previousNet = previous ? previous.netSalesCents : null;
    const previousCheckAverage =
      previous && previousNet !== null
        ? computeCheckAverageCents(previousNet, previous.covers)
        : null;
    const previousTurn = previous
      ? computeAverageTurnMinutes(previous.turnSeconds, previous.closedSessions)
      : null;
    const previousRevPash =
      previous && previousNet !== null && previousWindow
        ? computeRevPashCents(previousNet, previous.availableSeats, previousWindow.hoursOpen)
        : null;

    const charts = await this.loadCharts(client, venueId, timezone, window, waitlist);
    const topSeries = charts.salesMix.series.find((series) => !series.isOther) ?? null;
    const insights = buildServiceInsights({
      comparison,
      turnMinutes,
      previousTurnMinutes: previousTurn,
      reservationExpected: reservations.expected,
      noShowCount: reservations.noShow,
      noShowRate: reservations.noShowRate,
      waitlistTotal: waitlist.total,
      waitlistSeated: waitlist.seated,
      waitlistConversionRate: waitlist.conversionRate,
      topSalesCategory: topSeries
        ? {
            nameFr: topSeries.nameFr,
            nameEn: topSeries.nameEn,
            share: topSeries.share,
            grossRevenueCents: topSeries.grossRevenueCents,
          }
        : null,
      coversByHour: charts.coversByHour.map((row) => ({ hour: row.hour, covers: row.covers })),
      coversTotal: core.covers,
    });

    const dataState: DashboardDataState = core.openSessions > 0 ? "in_progress" : "final";
    return {
      ...base,
      dataState,
      isClosedDay: false,
      hoursOpen: window.hoursOpen,
      comparison,
      kpis: {
        covers: toFigure(core.covers, previous?.covers ?? null),
        checkAverage: toFigure(checkAverage, previousCheckAverage),
        turnTime: toFigure(turnMinutes, previousTurn),
        revPash: toFigure(revPash, previousRevPash),
        netSalesCents,
        netSalesPreviousCents: previousNet,
        netSalesDeltaPct: computeDeltaPct(netSalesCents, previousNet),
        subtotalCents: core.subtotalCents,
        discountsCents: core.discountsCents,
        gstCents: core.gstCents,
        qstCents: core.qstCents,
        taxCents: core.taxCents,
        tipsCents: core.tipsCents,
        serviceChargeCents: core.serviceChargeCents,
        totalCents: core.totalCents,
        hoursOpen: window.hoursOpen,
        availableSeats: core.availableSeats,
        seatHours: core.availableSeats * window.hoursOpen,
        sessionsCount: core.closedSessions,
        openSessionsCount: core.openSessions,
        checksCount: core.checksCount,
      },
      charts,
      reservations,
      waitlist,
      insights,
    };
  }

  private buildCsv(
    summary: DashboardSummary,
    section: ReportCsvSection,
    metric: ReportKpiMetric | undefined,
  ): ReportCsvResult {
    const filename = `vif-dashboard-${summary.venue.id}-${summary.date}-${summary.service}-${section}.csv`;
    const kpis = summary.kpis;
    const comparisonDate =
      summary.comparison.hasData && summary.comparison.date ? summary.comparison.date : "";
    const kpiColumns = [
      "metric",
      "label_fr",
      "label_en",
      "value",
      "unit",
      "previous_value",
      "delta_value",
      "delta_pct",
      "comparison_date",
    ];
    const kpiRow = (
      id: ReportKpiMetric,
      labelFr: string,
      labelEn: string,
      figure: DashboardKpiFigure,
      unit: string,
      format: (value: number | null) => string,
    ): Record<string, unknown> => ({
      metric: id,
      label_fr: labelFr,
      label_en: labelEn,
      value: format(figure.value),
      unit,
      previous_value: format(figure.previous),
      delta_value: format(figure.deltaValue),
      delta_pct: fixed1(figure.deltaPct),
      comparison_date: comparisonDate,
    });
    const kpiRows: Array<Record<string, unknown>> = [
      kpiRow("covers", "Couverts", "Covers", kpis.covers, "count", integer),
      kpiRow("check_average", "Addition moyenne", "Check average", kpis.checkAverage, "CAD", money),
      kpiRow("turn_time", "Temps de table", "Turn time", kpis.turnTime, "min", fixed1),
      kpiRow("revpash", "RevPASH", "RevPASH", kpis.revPash, "CAD/seat-hour", money),
      {
        metric: "net_sales",
        label_fr: "Ventes nettes",
        label_en: "Net sales",
        value: money(kpis.netSalesCents),
        unit: "CAD",
        previous_value: money(kpis.netSalesPreviousCents),
        delta_value:
          kpis.netSalesPreviousCents === null
            ? ""
            : money(kpis.netSalesCents - kpis.netSalesPreviousCents),
        delta_pct: fixed1(kpis.netSalesDeltaPct),
        comparison_date: comparisonDate,
      },
      {
        metric: "available_seats",
        label_fr: "Places disponibles",
        label_en: "Available seats",
        value: integer(kpis.availableSeats),
        unit: "seats",
        previous_value: "",
        delta_value: "",
        delta_pct: "",
        comparison_date: "",
      },
      {
        metric: "hours_open",
        label_fr: "Heures d'ouverture",
        label_en: "Hours open",
        value: fixed1(kpis.hoursOpen),
        unit: "hours",
        previous_value: "",
        delta_value: "",
        delta_pct: "",
        comparison_date: "",
      },
      {
        metric: "no_show_rate",
        label_fr: "Taux de non-présentation",
        label_en: "No-show rate",
        value: percent(summary.reservations.noShowRate),
        unit: "percent",
        previous_value: "",
        delta_value: "",
        delta_pct: "",
        comparison_date: "",
      },
      {
        metric: "waitlist_conversion",
        label_fr: "Conversion de la file d'attente",
        label_en: "Waitlist conversion",
        value: percent(summary.waitlist.conversionRate),
        unit: "percent",
        previous_value: "",
        delta_value: "",
        delta_pct: "",
        comparison_date: "",
      },
    ];

    if (section === "kpis") {
      const rows = metric ? kpiRows.filter((row) => row.metric === metric) : kpiRows;
      return { format: "csv", filename, content: formatCsv(kpiColumns, rows) };
    }
    if (section === "covers") {
      return {
        format: "csv",
        filename,
        content: formatCsv(
          ["hour", "covers", "sessions", "share_percent"],
          summary.charts.coversByHour.map((row) => ({
            hour: `${String(row.hour).padStart(2, "0")}:00`,
            covers: row.covers,
            sessions: row.sessions,
            share_percent: (row.share * 100).toFixed(1),
          })),
        ),
      };
    }
    if (section === "turns") {
      return {
        format: "csv",
        filename,
        content: formatCsv(
          [
            "bucket",
            "label_fr",
            "label_en",
            "min_minutes",
            "max_minutes",
            "sessions",
            "share_percent",
          ],
          summary.charts.turnDistribution.map((row) => ({
            bucket: row.bucket,
            label_fr: TURN_BUCKET_LABELS[row.bucket].fr,
            label_en: TURN_BUCKET_LABELS[row.bucket].en,
            min_minutes: row.minMinutes,
            max_minutes: row.maxMinutes === null ? "" : row.maxMinutes,
            sessions: row.sessions,
            share_percent: (row.share * 100).toFixed(1),
          })),
        ),
      };
    }
    if (section === "sales-mix") {
      return {
        format: "csv",
        filename,
        content: formatCsv(
          [
            "category_id",
            "category_fr",
            "category_en",
            "items_sold",
            "gross_revenue",
            "share_percent",
          ],
          summary.charts.salesMix.series.map((series) => ({
            category_id: series.categoryId ?? "",
            category_fr: series.isOther ? "Autres" : series.nameFr,
            category_en: series.isOther ? "Other" : series.nameEn,
            items_sold: series.itemsSold,
            gross_revenue: money(series.grossRevenueCents),
            share_percent: (series.share * 100).toFixed(1),
          })),
        ),
      };
    }
    return {
      format: "csv",
      filename,
      content: formatCsv(
        ["stage", "label_fr", "label_en", "count", "share_percent"],
        summary.charts.waitlistFunnel.map((stage) => ({
          stage: stage.stage,
          label_fr: WAITLIST_STAGE_LABELS[stage.stage].fr,
          label_en: WAITLIST_STAGE_LABELS[stage.stage].en,
          count: stage.count,
          share_percent: (stage.share * 100).toFixed(1),
        })),
      ),
    };
  }
}

function emptyKpis(): DashboardSummary["kpis"] {
  return {
    covers: emptyFigure(),
    checkAverage: emptyFigure(),
    turnTime: emptyFigure(),
    revPash: emptyFigure(),
    netSalesCents: 0,
    netSalesPreviousCents: null,
    netSalesDeltaPct: null,
    subtotalCents: 0,
    discountsCents: 0,
    gstCents: 0,
    qstCents: 0,
    taxCents: 0,
    tipsCents: 0,
    serviceChargeCents: 0,
    totalCents: 0,
    hoursOpen: 0,
    availableSeats: 0,
    seatHours: 0,
    sessionsCount: 0,
    openSessionsCount: 0,
    checksCount: 0,
  };
}

function emptyCharts(): DashboardSummary["charts"] {
  return {
    coversByHour: [],
    turnDistribution: [],
    salesMix: { series: [], totalGrossCents: 0, totalItemsSold: 0 },
    waitlistFunnel: [],
  };
}
