import { performance } from "node:perf_hooks";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, loadRootEnv } from "../../apps/api/dist/index.js";
import {
  createDb,
  createPool,
  defaultSeedBatches,
  resolveDatabaseConfig,
  runMigrations,
  runSeedBatches,
} from "../../packages/db/dist/index.js";
import { hashPassword } from "../../packages/domain/dist/index.js";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
let app;
let token = "";
let hostToken = "";
let foreignToken = "";

const VENUE = "ven_maison_orme";
const FROM = "2027-02-08";
const TO = "2027-03-21";
const RANGE = `from=${FROM}&to=${TO}&service=all`;
const SECRET = "reports-test-password-2026!";

async function call(method, url, options = {}) {
  const headers = { ...(options.headers ?? {}) };
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  return app.inject({
    method,
    url,
    ...(options.payload !== undefined ? { payload: options.payload } : {}),
    headers,
  });
}

async function login(email, password) {
  const response = await call("POST", "/v1/auth/login", {
    payload: { email, password },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json().token;
}

async function getReport(report, query = RANGE, authToken = token) {
  const response = await call("GET", `/v1/venues/${VENUE}/reports/${report}?${query}`, {
    token: authToken,
  });
  expect(response.statusCode, `${report}: ${response.body}`).toBe(200);
  return response.json();
}

function kpiValue(doc, key) {
  const found = doc.kpis.find((entry) => entry.key === key);
  if (!found) {
    throw new Error(`Missing KPI ${key} in ${doc.report}`);
  }
  return found.value;
}

function section(doc, id) {
  const found = doc.sections.find((entry) => entry.id === id);
  if (!found) {
    throw new Error(`Missing section ${id} in ${doc.report}`);
  }
  return found.table;
}

async function createUser(id, email, tenantId, venueId, role) {
  const passwordHash = await hashPassword(SECRET);
  await pool.query("delete from app_user where id = $1", [id]);
  await pool.query(
    `insert into app_user (id, email, name, password_hash, locale)
     values ($1, $2, $3, $4, 'fr-CA')`,
    [id, email, `Report ${role}`, passwordHash],
  );
  await pool.query(
    `insert into membership (id, user_id, tenant_id, venue_id, role)
     values ($1, $2, $3, $4, $5)`,
    [`mem_${id}`, id, tenantId, venueId, role],
  );
}

beforeAll(async () => {
  await runMigrations(appDb);
  await runSeedBatches({ db: appDb, pool }, defaultSeedBatches);
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  await createUser(
    "usr_rep_owner_orme",
    "rep-owner@maison-orme.example",
    "ten_orme",
    null,
    "owner",
  );
  await createUser("usr_rep_host_orme", "rep-host@maison-orme.example", "ten_orme", VENUE, "host");
  await createUser("usr_rep_foreign", "rep-foreign@bistro-demo.example", "ten_demo", null, "owner");
  token = await login("rep-owner@maison-orme.example", SECRET);
  hostToken = await login("rep-host@maison-orme.example", SECRET);
  foreignToken = await login("rep-foreign@bistro-demo.example", SECRET);
});

afterAll(async () => {
  await pool.query("delete from app_user where id = any($1::text[])", [
    ["usr_rep_owner_orme", "usr_rep_host_orme", "usr_rep_foreign"],
  ]);
  if (app) {
    await app.close();
  }
  await pool.end();
});

describe("reports v2 API (STEP-025, requires `pnpm dev:infra`)", () => {
  it("enforces auth, RBAC, venue access, query validation, and report allow-list", async () => {
    const anonymous = await call("GET", `/v1/venues/${VENUE}/reports/sales?${RANGE}`);
    expect(anonymous.statusCode).toBe(401);

    const hostRead = await call("GET", `/v1/venues/${VENUE}/reports/sales?${RANGE}`, {
      token: hostToken,
    });
    expect(hostRead.statusCode, hostRead.body).toBe(200);
    const hostExport = await call("POST", `/v1/venues/${VENUE}/reports/sales/export`, {
      token: hostToken,
      payload: { from: FROM, to: TO, service: "all" },
    });
    expect(hostExport.statusCode, hostExport.body).toBe(403);
    expect(hostExport.json()).toMatchObject({ code: "forbidden" });

    const foreign = await call("GET", `/v1/venues/${VENUE}/reports/sales?${RANGE}`, {
      token: foreignToken,
    });
    expect(foreign.statusCode, foreign.body).toBe(403);

    const unknown = await call("GET", `/v1/venues/${VENUE}/reports/unknown?${RANGE}`, {
      token,
    });
    expect(unknown.statusCode).toBe(404);

    for (const query of [
      "from=2027-02-30&to=2027-03-01",
      "from=2027-03-21&to=2027-03-01",
      `from=2025-01-01&to=2027-03-01`,
      "from=2027-03-01&to=2027-03-02&service=supper",
      "from=2027-03-01&to=2027-03-02&extra=1",
    ]) {
      const invalid = await call("GET", `/v1/venues/${VENUE}/reports/sales?${query}`, {
        token,
      });
      expect(invalid.statusCode, query).toBe(422);
      expect(invalid.json().code).toBe("validation");
    }
  });

  it("AT-REP-01, AT-REP-10, and AT-REP-13 reconcile sales, tax, and DST service days to checks", async () => {
    const sales = await getReport("sales");
    expect(sales).toMatchObject({
      report: "sales",
      range: { from: FROM, to: TO, days: 42, defaulted: false },
      service: "all",
      boundaryHour: 4,
      smallSample: false,
      empty: false,
      venue: { id: VENUE, name: "Maison Orme", timezone: "America/Toronto", currency: "CAD" },
    });
    expect(sales.definition.fr).toContain("04:00");
    expect(sales.definition.en).toContain("04:00");
    expect(sales.kpis.length).toBeGreaterThanOrEqual(5);
    for (const entry of sales.kpis) {
      expect(entry.definition.fr.length).toBeGreaterThan(10);
      expect(entry.definition.en.length).toBeGreaterThan(10);
      expect(entry.formula?.fr.length ?? 0).toBeGreaterThan(2);
    }

    const checks = (
      await pool.query(
        `select (select coalesce(sum(covers),0)::int from table_session
                 where venue_id = $1 and status = 'closed'
                   and opened_at >= '2027-02-08 04:00:00-05'
                   and opened_at < '2027-03-22 04:00:00-04') as covers,
                count(c.id)::int as checks,
                coalesce(sum(c.subtotal_cents),0)::bigint as subtotal,
                coalesce(sum(c.discount_cents),0)::bigint as discounts,
                coalesce(sum(c.gst_cents),0)::bigint as gst,
                coalesce(sum(c.qst_cents),0)::bigint as qst,
                coalesce(sum(c.tax_cents),0)::bigint as tax,
                coalesce(sum(c.tip_cents),0)::bigint as tips,
                coalesce(sum(c.service_charge_cents),0)::bigint as service,
                coalesce(sum(c.total_cents),0)::bigint as total
         from table_session s
         join "order" o on o.table_session_id = s.id
         join "check" c on c.order_id = o.id
         where s.venue_id = $1 and s.status = 'closed' and c.status = 'closed'
           and s.opened_at >= '2027-02-08 04:00:00-05' and s.opened_at < '2027-03-22 04:00:00-04'`,
        [VENUE],
      )
    ).rows[0];
    const subtotal = Number(checks.subtotal);
    const discounts = Number(checks.discounts);
    const netSales = subtotal - discounts;
    const covers = Number(checks.covers);
    expect(kpiValue(sales, "covers")).toBe(covers);
    expect(kpiValue(sales, "netSales")).toBe(netSales);
    expect(kpiValue(sales, "checkAverage")).toBe(Math.round(netSales / covers));
    expect(kpiValue(sales, "tax")).toBe(Number(checks.tax));
    expect(kpiValue(sales, "tips")).toBe(Number(checks.tips));
    expect(kpiValue(sales, "discounts")).toBe(discounts);

    const daily = sales.charts[0].table;
    expect(daily.rows).toHaveLength(42);
    expect(daily.totals.net_sales).toBe(netSales);
    expect(daily.totals.tax).toBe(Number(checks.tax));
    expect(daily.totals.tips).toBe(Number(checks.tips));
    expect(daily.rows.reduce((sum, row) => sum + row.net_sales, 0)).toBe(netSales);

    const tax = await getReport("tax");
    expect(kpiValue(tax, "taxableBase")).toBe(netSales);
    expect(kpiValue(tax, "gst")).toBe(Number(checks.gst));
    expect(kpiValue(tax, "qst")).toBe(Number(checks.qst));
    expect(kpiValue(tax, "totalTax")).toBe(Number(checks.tax));
    expect(kpiValue(tax, "tips")).toBe(Number(checks.tips));
    expect(kpiValue(tax, "taxableBase")).not.toBe(netSales + Number(checks.tips));
    expect(section(tax, "tax-rates").rows.map((row) => row.rate_percent)).toEqual([5, 9.975]);
    expect(section(tax, "tax-rates").totals.collected).toBe(Number(checks.tax));

    // DST week: 2027-03-14 springs forward in America/Toronto; 04:00 boundaries keep 3 service days.
    const dst = await getReport("sales", "from=2027-03-13&to=2027-03-15&service=all");
    expect(dst.range).toMatchObject({ from: "2027-03-13", to: "2027-03-15", days: 3 });
    expect(dst.charts[0].table.rows.map((row) => row.date)).toEqual([
      "2027-03-13",
      "2027-03-14",
      "2027-03-15",
    ]);
    const dstChecks = (
      await pool.query(
        `select coalesce(sum(c.subtotal_cents - c.discount_cents),0)::bigint as net,
                (select coalesce(sum(covers),0)::int from table_session
                 where venue_id = $1 and status = 'closed'
                   and opened_at >= '2027-03-13 04:00:00-05'
                   and opened_at < '2027-03-16 04:00:00-04') as covers
         from table_session s
         join "order" o on o.table_session_id = s.id
         join "check" c on c.order_id = o.id
         where s.venue_id = $1 and s.status = 'closed' and c.status = 'closed'
           and s.opened_at >= '2027-03-13 04:00:00-05' and s.opened_at < '2027-03-16 04:00:00-04'`,
        [VENUE],
      )
    ).rows[0];
    expect(kpiValue(dst, "netSales")).toBe(Number(dstChecks.net));
    expect(kpiValue(dst, "covers")).toBe(Number(dstChecks.covers));
    const dstRev = await getReport("revpash", "from=2027-03-13&to=2027-03-15&service=all");
    expect(dstRev.charts[0].table.rows.map((row) => row.hours_open)).toEqual([9, 9, 0]);
    expect(dstRev.charts[0].table.rows.map((row) => row.available_seats)).toEqual([100, 100, 100]);
    expect(dstRev.charts[0].table.totals.hours_open).toBe(18);
    expect(dstRev.charts[0].table.totals.seat_hours).toBe(1800);
  });

  it("AT-REP-03 computes RevPASH over available seats and excludes the closed patio", async () => {
    const rev = await getReport("revpash");
    const row = rev.charts[0].table;
    expect(row.totals.hours_open).toBe(228);
    expect(row.totals.available_seats).toBe(100);
    expect(row.totals.seat_hours).toBe(22_800);
    expect(kpiValue(rev, "revPash")).toBe(Math.round(Number(kpiValue(rev, "netSales")) / 22_800));
    expect(kpiValue(rev, "availableSeats")).toBe(100);

    // In patio season (May 4), the 24 terrace seats are available even without sales.
    const may = await getReport("revpash", "from=2027-05-04&to=2027-05-04&service=all");
    expect(may.charts[0].table.rows[0]).toMatchObject({
      date: "2027-05-04",
      hours_open: 5,
      available_seats: 124,
      seat_hours: 620,
      net_sales: 0,
    });
  });

  it("AT-REP-04 and AT-REP-05 build the menu engineering matrix per category and suppress small-sample recommendations", async () => {
    const menu = await getReport("menu-engineering");
    expect(menu.smallSample).toBe(false);
    expect(menu.recommendations.length).toBeGreaterThan(0);
    const categories = menu.matrix.categories;
    const mains = categories.find((category) => category.nameFr === "Plats principaux");
    const desserts = categories.find((category) => category.nameFr === "Desserts");
    expect(mains).toBeTruthy();
    expect(desserts).toBeTruthy();
    const classification = (category, name) =>
      category.items.find((item) => item.nameFr === name)?.classification;
    expect(classification(mains, "Saumon grillé")).toBe("star");
    expect(classification(mains, "Poulet rôti")).toBe("star");
    expect(classification(mains, "Bœuf braisé")).toBe("star");
    expect(classification(mains, "Burger Maison Orme")).toBe("plowhorse");
    expect(classification(desserts, "Tarte au sucre")).toBe("dog");

    for (const category of categories) {
      expect(category.popularityThresholdShare).toBeCloseTo(0.7 / category.itemCount, 4);
      for (const item of category.items) {
        expect(item.cmCents).toBe(item.priceCents - item.costCents);
        expect(item.popularityShare).toBeCloseTo(item.qtySold / category.totalQty, 4);
        const highPopularity =
          item.qtySold >= 0.7 * (category.totalQty / category.itemCount) - 1e-9;
        const highMargin = item.cmCents >= category.avgCmCents - 1.5;
        if (highPopularity && highMargin) {
          expect(item.classification, `${item.nameFr} star`).toBe("star");
        } else if (highPopularity && !highMargin) {
          expect(item.classification, `${item.nameFr} plowhorse`).toBe("plowhorse");
        } else if (!highPopularity && highMargin) {
          expect(item.classification, `${item.nameFr} puzzle`).toBe("puzzle");
        } else {
          expect(item.classification, `${item.nameFr} dog`).toBe("dog");
        }
      }
    }
    expect(
      menu.recommendations.find((entry) => entry.nameFr === "Burger Maison Orme"),
    ).toMatchObject({ classification: "plowhorse", action: "reprice" });
    expect(menu.recommendations.find((entry) => entry.nameFr === "Tarte au sucre")).toMatchObject({
      classification: "dog",
      action: "remove",
    });

    const small = await getReport("menu-engineering", "from=2027-03-15&to=2027-03-21&service=all");
    expect(small.range.days).toBe(7);
    expect(small.smallSample).toBe(true);
    expect(small.recommendations).toEqual([]);
    expect(
      small.matrix.categories
        .flatMap((category) => category.items)
        .every((item) => item.recommendation === null),
    ).toBe(true);
    expect(small.matrix.categories.flatMap((category) => category.items).length).toBeGreaterThan(0);
  });

  it("AT-REP-02 reports turn times and party-size distribution", async () => {
    const turns = await getReport("turns");
    // Seed closed sessions: 80 min for 2-tops, 105 for 3-4, 130 for 5+; weighted actual average 95.2.
    expect(kpiValue(turns, "avgTurn")).toBeCloseTo(95.2, 1);
    expect(kpiValue(turns, "sessions")).toBe(2523);
    expect(kpiValue(turns, "covers")).toBe(7560);
    const byParty = turns.charts[0].table;
    const party = (size) => byParty.rows.find((row) => row.party_size === size);
    expect(party(2)).toMatchObject({ avg_turn_minutes: 80, covers: 2624 });
    expect(party(3)).toMatchObject({ avg_turn_minutes: 105 });
    expect(party(4)).toMatchObject({ avg_turn_minutes: 105 });
    expect(party(5)).toMatchObject({ avg_turn_minutes: 130 });
    expect(party(6)).toMatchObject({ avg_turn_minutes: 130 });
    expect(byParty.totals.sessions).toBe(2523);
    expect(byParty.totals.covers).toBe(7560);
    expect(section(turns, "turns-distribution").totals.sessions).toBe(2523);

    const dinner = await getReport("turns", "from=2027-03-16&to=2027-03-16&service=dinner");
    expect(dinner.empty).toBe(false);
    expect(kpiValue(dinner, "sessions")).toBeGreaterThan(0);
    const brunch = await getReport("turns", "from=2027-03-16&to=2027-03-16&service=brunch");
    expect(brunch.empty).toBe(true);
  });

  it("AT-REP-06 reports waitlist conversion and no-show rate", async () => {
    const waitlist = await getReport("waitlist");
    expect(kpiValue(waitlist, "noShowRate")).toBeCloseTo(0.124, 3);
    expect(Math.abs((kpiValue(waitlist, "noShowRate") ?? 0) * 100 - 12.0)).toBeLessThanOrEqual(0.5);
    expect(kpiValue(waitlist, "waitlistConversion")).toBeCloseTo(0.1802, 3);
    expect(
      Math.abs((kpiValue(waitlist, "waitlistConversion") ?? 0) * 100 - 18.0),
    ).toBeLessThanOrEqual(0.5);
    expect(kpiValue(waitlist, "expectedReservations")).toBe(2032);
    expect(kpiValue(waitlist, "noShows")).toBe(252);
    expect(kpiValue(waitlist, "waitlistTotal")).toBe(1260);
    expect(kpiValue(waitlist, "waitlistSeated")).toBe(227);
    const daily = section(waitlist, "waitlist-daily");
    expect(daily.rows).toHaveLength(42);
    expect(daily.totals.reservations).toBe(2100);
    expect(daily.totals.no_show_rate).toBeCloseTo(0.124, 3);
    expect(daily.totals.waitlist_conversion).toBeCloseTo(0.1802, 3);
    const funnel = waitlist.charts[0].table;
    expect(funnel.rows.map((row) => row.count)).toEqual([1260, 227, 227]);
  });

  it("AT-REP-07 totals voids, comps, and discounts by actor, reason, and approver", async () => {
    const voids = await getReport("voids");
    expect(kpiValue(voids, "totalRecords")).toBe(380);
    expect(kpiValue(voids, "voidRecords")).toBe(247);
    expect(kpiValue(voids, "compRecords")).toBe(95);
    expect(kpiValue(voids, "discountRecords")).toBe(38);
    for (const id of ["voids-by-actor", "voids-by-reason", "voids-by-approver", "voids-detail"]) {
      expect(section(voids, id).totals.events, id).toBe(380);
      expect(
        section(voids, id).rows.reduce((sum, row) => sum + row.events, 0),
        id,
      ).toBe(380);
    }
    expect(section(voids, "voids-by-actor").rows.some((row) => row.events === 247)).toBe(false);
    expect(section(voids, "voids-by-approver").rows).toHaveLength(2);
    expect(section(voids, "voids-detail").rows.length).toBeGreaterThan(10);

    const discounts = await getReport("discounts");
    expect(kpiValue(discounts, "totalRecords")).toBe(133);
    expect(kpiValue(discounts, "compRecords")).toBe(95);
    expect(kpiValue(discounts, "discountRecords")).toBe(38);
    expect(kpiValue(discounts, "discountAmount")).toBe(125_950);
    expect(section(discounts, "discounts-by-reason").totals.events).toBe(133);
  });

  it("computes 86 impact, sales mix, server performance, and tips from seeded data", async () => {
    const impact = await getReport("86-impact");
    expect(kpiValue(impact, "events86")).toBe(144);
    expect(kpiValue(impact, "items86")).toBe(4);
    expect(kpiValue(impact, "downtime")).toBeGreaterThan(0);
    expect(kpiValue(impact, "estimatedLostRevenue")).toBeGreaterThan(0);
    expect(kpiValue(impact, "estimatedLostMargin")).toBeGreaterThan(0);
    const impactTable = section(impact, "impact-86-items");
    expect(impactTable.rows).toHaveLength(4);
    expect(impactTable.totals.events).toBe(144);
    expect(impactTable.totals.estimated_lost_revenue).toBe(
      kpiValue(impact, "estimatedLostRevenue"),
    );
    expect(section(impact, "impact-86-reasons").totals.events).toBe(144);

    const mix = await getReport("sales-mix");
    expect(kpiValue(mix, "grossSales")).toBeGreaterThan(0);
    expect(kpiValue(mix, "itemsSold")).toBeGreaterThan(0);
    const mixTable = mix.charts[0].table;
    expect(mixTable.rows.length).toBeGreaterThan(0);
    expect(mixTable.totals.gross_revenue).toBe(kpiValue(mix, "grossSales"));
    expect(mixTable.totals.items_sold).toBe(kpiValue(mix, "itemsSold"));
    expect(mixTable.rows.length).toBeLessThanOrEqual(6);

    const server = await getReport("server-performance");
    const serverTable = section(server, "server-performance-table");
    expect(serverTable.rows.length).toBe(9);
    expect(serverTable.totals.sessions).toBe(2523);
    expect(serverTable.totals.covers).toBe(7560);
    expect(kpiValue(server, "netSales")).toBe(
      Number(kpiValue(await getReport("sales"), "netSales")),
    );
    expect(kpiValue(server, "tips")).toBe(Number(kpiValue(await getReport("sales"), "tips")));
    expect(serverTable.rows.find((row) => row.server.fr === "Anaïs Tremblay")).toBeTruthy();

    const tips = await getReport("tips");
    expect(kpiValue(tips, "tips")).toBe(8_985_361);
    expect(kpiValue(tips, "cashTips")).toBe(1_635_491);
    expect(kpiValue(tips, "cardTips")).toBe(7_349_870);
    expect(kpiValue(tips, "totalPayments")).toBe(7560);
    const tipsTable = tips.charts[0].table;
    expect(tipsTable.rows).toHaveLength(2);
    expect(tipsTable.totals.tips).toBe(8_985_361);
    expect(tipsTable.totals.payments).toBe(7560);
  });

  it("AT-REP-08 creates a 15-minute signed CSV export matching the screen and rejects tampering", async () => {
    const menu = await getReport("menu-engineering");
    const before = Date.now();
    const exportResponse = await call(
      "POST",
      `/v1/venues/${VENUE}/reports/menu-engineering/export`,
      {
        token,
        payload: { from: FROM, to: TO, service: "all" },
      },
    );
    expect(exportResponse.statusCode, exportResponse.body).toBe(200);
    const exported = exportResponse.json().export;
    expect(exported.report).toBe("menu-engineering");
    expect(exported.filename).toBe(`vif-report-${VENUE}-menu-engineering-${FROM}-${TO}-all.csv`);
    expect(exported.url).toBe(`/v1/reports/exports/${exported.token}`);
    expect(exported.expiresInSeconds).toBe(900);
    const expiresMs = Date.parse(exported.expiresAt);
    expect(expiresMs - before).toBeGreaterThan(890_000);
    expect(expiresMs - before).toBeLessThanOrEqual(900_500);

    const download = await call("GET", exported.url);
    expect(download.statusCode, download.body).toBe(200);
    expect(download.headers["content-type"]).toBe("text/csv; charset=utf-8");
    expect(download.headers["content-disposition"]).toBe(
      `attachment; filename="${exported.filename}"`,
    );
    expect(download.headers["cache-control"]).toBe("no-store");
    expect(download.headers["x-export-expires-at"]).toBe(exported.expiresAt);
    const lines = download.body.split("\n");
    expect(lines[0]).toBe(
      "category_fr,category_en,item_id,item_fr,item_en,class,cm,cm_percent,popularity,popularity_threshold,qty,revenue,margin",
    );
    for (const column of ["class", "cm", "popularity", "qty", "revenue"]) {
      expect(lines[0].split(",")).toContain(column);
    }
    const mainCategory = menu.matrix.categories.find(
      (category) => category.nameFr === "Plats principaux",
    );
    const salmon = mainCategory.items.find((item) => item.nameFr === "Saumon grillé");
    const csvSalmon = lines.find((line) => line.includes(",Saumon grillé,"));
    expect(csvSalmon).toBeTruthy();
    const headers = lines[0].split(",");
    const cells = csvSalmon.split(",");
    const record = Object.fromEntries(headers.map((header, index) => [header, cells[index]]));
    expect(record.class).toBe(salmon.classification);
    expect(Number(record.cm)).toBeCloseTo(salmon.cmCents / 100, 2);
    expect(Number(record.qty)).toBe(salmon.qtySold);
    expect(Number(record.revenue)).toBeCloseTo(salmon.revenueCents / 100, 2);
    expect(Number(record.popularity)).toBeCloseTo(salmon.popularityShare * 100, 1);
    const totalLine = lines.at(-1);
    expect(totalLine.startsWith("TOTAL,TOTAL,")).toBe(true);
    const totalCells = totalLine.split(",");
    expect(Number(totalCells[10])).toBe(kpiValue(menu, "itemsSold"));
    expect(Number(totalCells[11])).toBeCloseTo(kpiValue(menu, "grossSales") / 100, 2);
    expect(Number(totalCells[12])).toBeCloseTo(kpiValue(menu, "totalMargin") / 100, 2);

    // Every report can create an export token; the URL is signed and session-free.
    for (const report of [
      "sales",
      "revpash",
      "turns",
      "sales-mix",
      "voids",
      "discounts",
      "server-performance",
      "waitlist",
      "86-impact",
      "tax",
      "tips",
    ]) {
      const created = await call("POST", `/v1/venues/${VENUE}/reports/${report}/export`, {
        token,
        payload: { from: FROM, to: TO, service: "all" },
      });
      expect(created.statusCode, `${report}: ${created.body}`).toBe(200);
      const url = created.json().export.url;
      const file = await call("GET", url);
      expect(file.statusCode, `${report}: ${file.body}`).toBe(200);
      expect(file.headers["content-type"]).toBe("text/csv; charset=utf-8");
      expect(file.body.split("\n").length).toBeGreaterThan(1);
      expect(file.body.split("\n")[0].length).toBeGreaterThan(3);
    }

    const tampered = `${exported.token.slice(0, -2)}AA`;
    const rejected = await call("GET", `/v1/reports/exports/${tampered}`);
    expect(rejected.statusCode).toBe(404);
    const malformed = await call("GET", "/v1/reports/exports/not-a-token");
    expect(malformed.statusCode).toBe(404);
  });

  it("AT-REP-09 returns empty states and keeps report queries under 1 second p95 over six weeks", async () => {
    const emptySales = await getReport("sales", "from=2026-01-01&to=2026-01-07&service=all");
    expect(emptySales.empty).toBe(true);
    expect(emptySales.charts[0].table.rows).toHaveLength(7);
    expect(emptySales.charts[0].table.totals.net_sales).toBe(0);
    const emptyMenu = await getReport(
      "menu-engineering",
      "from=2026-01-01&to=2026-01-07&service=all",
    );
    expect(emptyMenu.empty).toBe(true);
    expect(emptyMenu.smallSample).toBe(true);
    expect(emptyMenu.recommendations).toEqual([]);
    expect(emptyMenu.matrix.categories).toEqual([]);

    const timings = [];
    for (let index = 0; index < 8; index += 1) {
      for (const report of ["sales", "menu-engineering", "server-performance", "86-impact"]) {
        const started = performance.now();
        const response = await call("GET", `/v1/venues/${VENUE}/reports/${report}?${RANGE}`, {
          token,
        });
        timings.push(performance.now() - started);
        expect(response.statusCode, `${report}: ${response.body}`).toBe(200);
      }
    }
    const sorted = [...timings].sort((a, b) => a - b);
    const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
    expect(p95, `p95=${p95}ms max=${Math.max(...timings)}ms`).toBeLessThan(1000);
  });
});
