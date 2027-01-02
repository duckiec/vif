import { createPool, loadRootEnv, resolveDatabaseConfig } from "../packages/db/dist/index.js";
import {
  evaluatePilotGate,
  evaluatePilotReconciliation,
  evaluatePilotScorecard,
  PILOT_EVIDENCE_KIND,
  PILOT_REHEARSAL_FEEDBACK,
  PILOT_REHEARSAL_SERVICES,
  PILOT_REHEARSAL_SIGNOFF,
  PILOT_SCORECARD_METRICS,
} from "../packages/domain/dist/pilot.js";

/**
 * STEP-035..STEP-039 pilot rehearsal evidence (`pnpm test:pilot`).
 *
 * Replays the three deterministic Maison Orme shadow service dates from the
 * seed (Tue 2027-03-16, Fri 2027-03-19, Sat 2027-03-20) and proves:
 * - Vif check totals = approved payments = certified POS fiscal documents
 *   within $0.01 per service;
 * - zero active ops alerts (rehearsal P0/P1 clean);
 * - scorecard metric evaluation works against the documented baseline/targets;
 * - Gate A rehearsal checks pass with rehearsal-only sign-off.
 *
 * This is REHEARSAL evidence from fictional seed data, not real shadow-service
 * execution. Real Gate A/B/C sign-offs remain pending at Maison Orme.
 */

const VENUE_ID = "ven_maison_orme";
const TENANT_ID = "ten_orme";
const SERVICE_DATES = PILOT_REHEARSAL_SERVICES.map((service) => service.date);
const failures = [];

function check(condition, message) {
  if (!condition) {
    failures.push(message);
  }
}

function money(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

let pool;

async function main() {
  loadRootEnv();
  pool = createPool(resolveDatabaseConfig());

  const venueRows = await pool.query("select id, name from venue where id = $1", [VENUE_ID]);
  if (venueRows.rowCount === 0) {
    throw new Error(
      `Seeded venue ${VENUE_ID} not found. Run pnpm db:reset:demo (or db:migrate + db:seed:demo) first.`,
    );
  }

  const checksByDate = await pool.query(
    `select
       to_char((c.closed_at at time zone 'America/Toronto') - interval '4 hours', 'YYYY-MM-DD') as business_date,
       count(*)::int as check_count,
       coalesce(sum(c.total_cents), 0)::int as total_cents
     from "check" c
     where c.venue_id = $1
       and c.status = 'closed'
       and to_char((c.closed_at at time zone 'America/Toronto') - interval '4 hours', 'YYYY-MM-DD') = any($2::text[])
     group by 1`,
    [VENUE_ID, SERVICE_DATES],
  );
  const paymentsByDate = await pool.query(
    `select business_date, count(*)::int as payment_count, coalesce(sum(amount_cents), 0)::int as total_cents
     from (
       select
         to_char((p.created_at at time zone 'America/Toronto') - interval '4 hours', 'YYYY-MM-DD') as business_date,
         p.amount_cents
       from payment p
       where p.venue_id = $1
         and p.status = 'approved'
         and to_char((p.created_at at time zone 'America/Toronto') - interval '4 hours', 'YYYY-MM-DD') = any($2::text[])
     ) payments
     group by 1`,
    [VENUE_ID, SERVICE_DATES],
  );
  const fiscalByDate = await pool.query(
    `select business_date, count(*)::int as fiscal_count, coalesce(sum(amount_cents), 0)::int as total_cents
     from (
       select
         to_char((f.created_at at time zone 'America/Toronto') - interval '4 hours', 'YYYY-MM-DD') as business_date,
         f.amount_cents
       from fiscal_document f
       where f.venue_id = $1
         and to_char((f.created_at at time zone 'America/Toronto') - interval '4 hours', 'YYYY-MM-DD') = any($2::text[])
     ) documents
     group by 1`,
    [VENUE_ID, SERVICE_DATES],
  );

  const checkMap = new Map(checksByDate.rows.map((row) => [row.business_date, row]));
  const paymentMap = new Map(paymentsByDate.rows.map((row) => [row.business_date, row]));
  const fiscalMap = new Map(fiscalByDate.rows.map((row) => [row.business_date, row]));

  const rehearsalServices = PILOT_REHEARSAL_SERVICES.map((service) => {
    const checks = checkMap.get(service.date);
    const payments = paymentMap.get(service.date);
    const fiscal = fiscalMap.get(service.date);
    const reconciliation = evaluatePilotReconciliation({
      businessDate: service.date,
      vifTotalCents: Number(checks?.total_cents ?? 0),
      paymentTotalCents: Number(payments?.total_cents ?? 0),
      fiscalTotalCents: Number(fiscal?.total_cents ?? 0),
      checkCount: Number(checks?.check_count ?? 0),
      paymentCount: Number(payments?.payment_count ?? 0),
      fiscalCount: Number(fiscal?.fiscal_count ?? 0),
    });
    check(
      Number(checks?.check_count ?? 0) > 0,
      `${service.code} ${service.date} has no closed checks in the seeded dataset`,
    );
    check(
      reconciliation.withinTolerance,
      `${service.code} ${service.date} variance exceeds $0.01 or counts differ (paymentVariance=${reconciliation.paymentVarianceCents}, fiscalVariance=${reconciliation.fiscalVarianceCents}, countsAligned=${reconciliation.countsAligned})`,
    );
    return {
      id: service.id,
      code: service.code,
      date: service.date,
      weekday: service.weekday,
      service: service.service,
      rehearsal: service.rehearsal,
      checkCount: reconciliation.checkCount ?? 0,
      paymentCount: reconciliation.paymentCount ?? 0,
      fiscalCount: reconciliation.fiscalCount ?? 0,
      vifTotalCents: reconciliation.vifTotalCents,
      paymentTotalCents: reconciliation.paymentTotalCents,
      fiscalTotalCents: reconciliation.fiscalTotalCents,
      paymentVarianceCents: reconciliation.paymentVarianceCents,
      fiscalVarianceCents: reconciliation.fiscalVarianceCents,
      maxVarianceCents: reconciliation.maxVarianceCents,
      withinTolerance: reconciliation.withinTolerance,
    };
  });

  const totals = rehearsalServices.reduce(
    (accumulator, service) => ({
      checkCount: accumulator.checkCount + service.checkCount,
      vifTotalCents: accumulator.vifTotalCents + service.vifTotalCents,
      paymentTotalCents: accumulator.paymentTotalCents + service.paymentTotalCents,
      fiscalTotalCents: accumulator.fiscalTotalCents + service.fiscalTotalCents,
      maxVarianceCents: Math.max(accumulator.maxVarianceCents, service.maxVarianceCents),
    }),
    {
      checkCount: 0,
      vifTotalCents: 0,
      paymentTotalCents: 0,
      fiscalTotalCents: 0,
      maxVarianceCents: 0,
    },
  );

  const alertsResult = await pool.query(
    `select
       count(*) filter (where severity = 'critical')::int as critical,
       count(*) filter (where severity = 'warning')::int as warning
     from ops_alert
     where venue_id = $1 and status = 'fired'`,
    [VENUE_ID],
  );
  const activeAlerts = {
    critical: Number(alertsResult.rows[0]?.critical ?? 0),
    warning: Number(alertsResult.rows[0]?.warning ?? 0),
    total: Number(alertsResult.rows[0]?.critical ?? 0) + Number(alertsResult.rows[0]?.warning ?? 0),
  };
  check(
    activeAlerts.total === 0,
    `rehearsal venue has ${activeAlerts.total} fired ops_alert row(s) (critical=${activeAlerts.critical}, warning=${activeAlerts.warning})`,
  );

  // Deterministic seed scorecard metrics (6-week Maison Orme baseline replay).
  const baseResult = await pool.query(
    `select
       (select coalesce(sum(c.subtotal_cents - c.discount_cents), 0)::int
          from "check" c where c.venue_id = $1 and c.status = 'closed') as net_sales_cents,
       (select count(*)::int from "check" c where c.venue_id = $1 and c.status = 'closed') as checks,
       (select coalesce(sum(s.covers), 0)::int from table_session s where s.venue_id = $1 and s.status = 'closed') as covers,
       (select count(distinct to_char((s.opened_at at time zone 'America/Toronto') - interval '4 hours', 'YYYY-MM-DD'))::int
          from table_session s where s.venue_id = $1 and s.status = 'closed') as service_days,
       (select coalesce(avg(extract(epoch from (s.closed_at - s.opened_at)) / 60.0), 0)::float8
          from table_session s where s.venue_id = $1 and s.status = 'closed') as avg_turn_minutes`,
    [VENUE_ID],
  );
  const base = baseResult.rows[0];

  const noShowResult = await pool.query(
    `select
       count(*) filter (where status = 'no_show')::int as no_shows,
       count(*) filter (where status in ('completed', 'no_show'))::int as expected
     from reservation where venue_id = $1`,
    [VENUE_ID],
  );
  const noShows = noShowResult.rows[0];
  const waitlistResult = await pool.query(
    `select
       count(*) filter (where status = 'seated')::int as seated,
       count(*) filter (where status <> 'waiting')::int as considered
     from waitlist_entry where venue_id = $1`,
    [VENUE_ID],
  );
  const waitlist = waitlistResult.rows[0];
  const reservationResult = await pool.query(
    `select
       count(*) filter (where source = 'web')::int as web,
       count(*)::int as total
     from reservation where venue_id = $1`,
    [VENUE_ID],
  );
  const reservation = reservationResult.rows[0];
  const guestResult = await pool.query(
    "select count(*)::int as guests from guest where tenant_id = $1",
    [TENANT_ID],
  );
  const guestCount = Number(guestResult.rows[0]?.guests ?? 0);

  const actuals = {
    coversPerNight:
      Number(base.service_days) > 0
        ? Math.round(Number(base.covers) / Number(base.service_days))
        : null,
    checkAverageCents:
      Number(base.covers) > 0
        ? Math.round(Number(base.net_sales_cents) / Number(base.covers))
        : null,
    turnTimeMinutes: Math.round(Number(base.avg_turn_minutes) * 10) / 10,
    noShowRate:
      Number(noShows.expected) > 0 ? Number(noShows.no_shows) / Number(noShows.expected) : null,
    waitlistConversion:
      Number(waitlist.considered) > 0
        ? Number(waitlist.seated) / Number(waitlist.considered)
        : null,
    onlineBookingShare:
      Number(reservation.total) > 0 ? Number(reservation.web) / Number(reservation.total) : null,
    guestProfiles: guestCount,
  };
  const scorecard = evaluatePilotScorecard(actuals);
  check(
    scorecard.length === PILOT_SCORECARD_METRICS.length,
    `scorecard expected ${PILOT_SCORECARD_METRICS.length} metrics, got ${scorecard.length}`,
  );

  const feedbackRoles = new Set(PILOT_REHEARSAL_FEEDBACK.map((entry) => entry.role));
  const serverFeedbackCount = PILOT_REHEARSAL_FEEDBACK.filter(
    (entry) => entry.role === "server",
  ).length;
  const feedbackReady =
    feedbackRoles.has("host") &&
    feedbackRoles.has("kitchen") &&
    feedbackRoles.has("owner") &&
    serverFeedbackCount >= 3 &&
    PILOT_REHEARSAL_FEEDBACK.every((entry) =>
      ["addressed", "accepted"].includes(entry.disposition),
    );
  check(
    feedbackReady,
    "rehearsal feedback must cover host, >=3 servers, kitchen, owner and be addressed/accepted",
  );

  const gateAEvidence = {
    shadow_services:
      rehearsalServices.length === 3 &&
      rehearsalServices.every((service) => service.checkCount > 0),
    reconciliation: rehearsalServices.every((service) => service.withinTolerance),
    incidents: activeAlerts.total === 0,
    feedback: feedbackReady,
    signoff:
      PILOT_REHEARSAL_SIGNOFF.status === "REHEARSAL_PASS" &&
      PILOT_REHEARSAL_SIGNOFF.realProductionSignOff === false,
  };
  const gateARehearsal = evaluatePilotGate("A", gateAEvidence);
  check(
    gateARehearsal.passed,
    `Gate A rehearsal missing evidence: ${gateARehearsal.missing.join(", ")}`,
  );

  if (failures.length > 0) {
    for (const failure of failures) {
      console.error(`[pilot:rehearsal] FAIL ${failure}`);
    }
    console.error(`[pilot:rehearsal] ${failures.length} failure(s).`);
    process.exitCode = 1;
    return;
  }

  console.log(
    JSON.stringify(
      {
        scenario: "pilot-rehearsal",
        evidenceKind: PILOT_EVIDENCE_KIND,
        realProductionSignOff: false,
        realGateAStatus: "PENDING_REAL_SHADOW_SERVICES",
        generatedAt: new Date().toISOString(),
        venue: { id: VENUE_ID, name: venueRows.rows[0].name },
        rehearsalServices,
        totals: {
          ...totals,
          vifTotal: money(totals.vifTotalCents),
          paymentTotal: money(totals.paymentTotalCents),
          fiscalTotal: money(totals.fiscalTotalCents),
          maxVariance: money(totals.maxVarianceCents),
        },
        activeAlerts,
        scorecardNote:
          "Seed baseline replay for tooling proof only, not live pilot outcomes. Metrics without seed instrumentation remain not_measured.",
        scorecard,
        gateARehearsal,
        rehearsalSignoff: PILOT_REHEARSAL_SIGNOFF,
        feedback: {
          entries: PILOT_REHEARSAL_FEEDBACK.length,
          roles: [...feedbackRoles],
          serverEntries: serverFeedbackCount,
        },
      },
      null,
      2,
    ),
  );
}

try {
  await main();
} catch (error) {
  console.error(`[pilot:rehearsal] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  if (pool) {
    await pool.end().catch(() => undefined);
  }
}
