import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDb,
  createPool,
  defaultSeedBatches,
  loadRootEnv,
  localDateTime,
  resolveDatabaseConfig,
  runMigrations,
  runSeedBatches,
  withAppTransaction,
} from "../../packages/db/dist/index.js";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const db = createDb(pool);
const context = { db, pool };

async function q(sql, params = []) {
  const result = await pool.query(sql, params);
  return result.rows;
}

async function count(sql, params = []) {
  const rows = await q(sql, params);
  const first = rows[0] ?? {};
  const value = first.count ?? Object.values(first)[0];
  return Number(value);
}

beforeAll(async () => {
  await runMigrations(db);
  await runSeedBatches(context, defaultSeedBatches);
});

afterAll(async () => {
  await pool.end();
});

describe("Maison Orme seed dataset (STEP-007, requires `pnpm dev:infra`)", () => {
  it("AT-FLOOR-01 seeds four published floors, sections A-D, 23 indoor seatable objects, and exact coordinates", async () => {
    const floors = await q(
      "select name, version, status, width, height from floor where venue_id = 'ven_maison_orme' order by status, name, version",
    );
    const published = floors.filter((floor) => floor.status === "published");
    expect(published.map((floor) => floor.name).sort()).toEqual([
      "Bar",
      "Privé",
      "Salle",
      "Terrasse",
    ]);
    expect(
      published.every(
        (floor) => floor.version === 1 && floor.width === 1200 && floor.height === 800,
      ),
    ).toBe(true);
    const draft = floors.find((floor) => floor.status === "draft");
    expect(draft).toMatchObject({ name: "Salle", version: 2, status: "draft" });

    const sectionCodes = await q(
      `select distinct s.code from section s join floor f on f.id = s.floor_id
       where f.venue_id = 'ven_maison_orme' and f.status = 'published' order by s.code`,
    );
    expect(sectionCodes.map((row) => row.code)).toEqual(["A", "B", "C", "D"]);

    // Every published room owns its own sections, and tables never point at
    // another room's section (Bar and Terrasse both use section code C).
    const crossFloorSections = await q(
      `select t.label, t.floor_id as table_floor, s.floor_id as section_floor
       from "table" t
       join section s on s.id = t.section_id
       join floor f on f.id = t.floor_id
       where f.venue_id = 'ven_maison_orme' and f.status = 'published'
         and s.floor_id <> t.floor_id`,
    );
    expect(crossFloorSections).toEqual([]);
    const roomSectionCounts = await q(
      `select f.name, count(s.id)::int as count
       from floor f left join section s on s.floor_id = f.id
       where f.venue_id = 'ven_maison_orme' and f.status = 'published'
       group by f.name order by f.name`,
    );
    expect(roomSectionCounts).toEqual([
      { name: "Bar", count: 1 },
      { name: "Privé", count: 1 },
      { name: "Salle", count: 2 },
      { name: "Terrasse", count: 1 },
    ]);

    const tables = await q(
      `select t.id, t.label, t.seats, t.shape, t.x, t.y, t.w, t.h, t.accessible, f.name as floor_name, f.status
       from "table" t join floor f on f.id = t.floor_id
       where f.venue_id = 'ven_maison_orme' and f.status = 'published'`,
    );
    expect(tables).toHaveLength(29);
    const indoor = tables.filter((table) => table.floor_name !== "Terrasse");
    expect(indoor).toHaveLength(23);
    const byLabel = Object.fromEntries(tables.map((table) => [table.label, table]));
    expect(byLabel.D01).toMatchObject({ x: 70, y: 90, w: 96, h: 72, seats: 2, shape: "round" });
    expect(byLabel.D04).toMatchObject({
      x: 330,
      y: 210,
      w: 128,
      h: 96,
      seats: 4,
      accessible: true,
    });
    expect(byLabel.D05).toMatchObject({ x: 520, y: 210, accessible: true });
    expect(byLabel.D16).toMatchObject({ x: 850, y: 520, w: 176, h: 110, seats: 8 });
    expect(byLabel.D13).toMatchObject({ x: 660, y: 360, w: 160, h: 96, seats: 6 });
    expect(byLabel.PAT01).toMatchObject({ x: 100, y: 100, w: 96, h: 96, seats: 4 });
    expect(byLabel.Comptoir).toMatchObject({ seats: 8, shape: "bar" });

    const draftD16 = await q(
      `select t.x from "table" t join floor f on f.id = t.floor_id
       where f.venue_id = 'ven_maison_orme' and f.status = 'draft' and f.version = 2 and t.label = 'D16'`,
    );
    expect(draftD16[0].x).toBe(890);

    const joins = await q(
      `select count(*)::int as count from table_join tj
       join "table" t on t.id = tj.table_a_id
       join floor f on f.id = t.floor_id
       where f.venue_id = 'ven_maison_orme' and f.status = 'published'`,
    );
    expect(joins[0].count).toBe(6);

    const stations = await q(
      "select name from station where venue_id = 'ven_maison_orme' order by name",
    );
    expect(stations.map((row) => row.name)).toEqual([
      "bar",
      "chaud",
      "garde-manger",
      "grill",
      "pass",
      "pâtisserie",
    ]);
    expect(
      await count("select count(*)::int as count from station where venue_id = 'ven_maison_orme'"),
    ).toBe(6);
  });

  it("AT-MENU-07 / AT-MENU-11 seeds published menus, 40 food items, modifier groups, and 80 wine labels", async () => {
    const menus = await q(
      "select id, name, version, status from menu where venue_id = 'ven_maison_orme' order by status, name, version",
    );
    const publishedMenus = menus.filter((menu) => menu.status === "published");
    expect(publishedMenus.map((menu) => menu.name).sort()).toEqual(["Boissons", "Brunch", "Dîner"]);
    const draft = menus.find((menu) => menu.status === "draft");
    expect(draft).toMatchObject({ name: "Dîner", version: 2 });

    const saumon = await q(
      `select m.status, mi.price_cents
       from menu_item mi
       join category c on c.id = mi.category_id
       join menu m on m.id = c.menu_id
       where m.venue_id = 'ven_maison_orme' and mi.name_fr = 'Saumon grillé'
       order by m.status, m.version`,
    );
    expect(saumon).toEqual([
      { status: "draft", price_cents: 3600 },
      { status: "published", price_cents: 3400 },
    ]);

    expect(
      await count(
        `select count(*)::int as count from menu_item mi
         join category c on c.id = mi.category_id join menu m on m.id = c.menu_id
         where m.venue_id = 'ven_maison_orme' and m.status = 'published'`,
      ),
    ).toBe(138);
    expect(
      await count(
        `select count(*)::int as count from menu_item mi
         join category c on c.id = mi.category_id join menu m on m.id = c.menu_id
         where m.venue_id = 'ven_maison_orme' and m.status = 'published' and (mi.metadata->>'food') = 'true'`,
      ),
    ).toBe(40);
    expect(
      await count(
        `select count(*)::int as count from menu_item mi
         join category c on c.id = mi.category_id join menu m on m.id = c.menu_id
         where m.venue_id = 'ven_maison_orme' and m.status = 'published' and (mi.metadata->>'kind') = 'cocktail'`,
      ),
    ).toBe(10);
    expect(
      await count(
        `select count(*)::int as count from menu_item mi
         join category c on c.id = mi.category_id join menu m on m.id = c.menu_id
         where m.venue_id = 'ven_maison_orme' and m.status = 'published' and (mi.metadata->>'kind') = 'wine'`,
      ),
    ).toBe(80);
    expect(
      await count(
        `select count(*)::int as count from menu_item mi
         join category c on c.id = mi.category_id join menu m on m.id = c.menu_id
         where m.venue_id = 'ven_maison_orme' and m.status = 'published' and (mi.metadata->>'kind') = 'beer_na'`,
      ),
    ).toBe(8);

    const varies = await q(
      `select mi.name_fr from menu_item mi
       join category c on c.id = mi.category_id join menu m on m.id = c.menu_id
       where m.venue_id = 'ven_maison_orme' and m.status = 'published'
         and mi.allergens ? 'varies' order by mi.name_fr`,
    );
    expect(varies.map((row) => row.name_fr)).toEqual(["Sorbet du jour", "Soupe du jour"]);
    expect(
      await count(
        `select count(*)::int as count from menu_item mi
         join category c on c.id = mi.category_id join menu m on m.id = c.menu_id
         where m.venue_id = 'ven_maison_orme' and m.status = 'published'
           and (mi.metadata->>'food') = 'true' and jsonb_typeof(mi.allergens) = 'array'`,
      ),
    ).toBe(40);

    expect(
      await count(
        `select count(*)::int as count from modifier_group mg
         join menu_item mi on mi.id = mg.menu_item_id
         join category c on c.id = mi.category_id join menu m on m.id = c.menu_id
         where m.venue_id = 'ven_maison_orme' and m.status = 'published'`,
      ),
    ).toBe(10);
    expect(
      await count(
        `select count(*)::int as count from modifier_option mo
         join modifier_group mg on mg.id = mo.group_id
         join menu_item mi on mi.id = mg.menu_item_id
         join category c on c.id = mi.category_id join menu m on m.id = c.menu_id
         where m.venue_id = 'ven_maison_orme' and m.status = 'published'`,
      ),
    ).toBe(29);

    const wines = await q(
      `select mi.metadata, mi.allergens from menu_item mi
       join category c on c.id = mi.category_id join menu m on m.id = c.menu_id
       where m.venue_id = 'ven_maison_orme' and m.status = 'published' and (mi.metadata->>'kind') = 'wine'`,
    );
    expect(wines).toHaveLength(80);
    expect(wines.filter((row) => row.metadata.byGlass === true)).toHaveLength(32);
    expect(wines.filter((row) => row.metadata.byGlass === false)).toHaveLength(48);
    const typeCounts = {};
    for (const row of wines) {
      typeCounts[row.metadata.type] = (typeCounts[row.metadata.type] ?? 0) + 1;
    }
    expect(typeCounts).toEqual({ red: 38, white: 26, sparkling: 10, rosé: 4, orange: 2 });
    expect(wines.filter((row) => row.metadata.glassDefault === true)).toHaveLength(5);
    for (const row of wines) {
      expect(row.allergens).toContain("sulphites");
      const bottle = row.metadata.bottlePriceCents;
      const cost = row.metadata.bottleCostCents;
      expect(bottle).toBeGreaterThanOrEqual(4800);
      expect(bottle).toBeLessThanOrEqual(18000);
      expect(cost / bottle).toBeGreaterThanOrEqual(0.279);
      expect(cost / bottle).toBeLessThanOrEqual(0.381);
      if (row.metadata.byGlass) {
        expect(row.metadata.glassPriceCents).toBeGreaterThanOrEqual(1100);
        expect(row.metadata.glassPriceCents).toBeLessThanOrEqual(2200);
        expect(row.metadata.glassCostCents).toBe(Math.round(cost / 5));
      } else {
        expect(row.metadata.glassPriceCents).toBeNull();
      }
    }

    // Training venue clones published configuration (4 floors, 3 menus, 138 items).
    expect(
      await count(
        "select count(*)::int as count from floor where venue_id = 'ven_maison_orme_training' and status = 'published'",
      ),
    ).toBe(4);
    expect(
      await count(
        "select count(*)::int as count from menu where venue_id = 'ven_maison_orme_training' and status = 'published'",
      ),
    ).toBe(3);
    expect(
      await count(
        `select count(*)::int as count from menu_item mi
         join category c on c.id = mi.category_id join menu m on m.id = c.menu_id
         where m.venue_id = 'ven_maison_orme_training' and m.status = 'published'`,
      ),
    ).toBe(138);
  });

  it("seeds guests, consent, reservations, waitlist, and the live-day book with documented rates", async () => {
    expect(
      await count("select count(*)::int as count from guest where tenant_id = 'ten_orme'"),
    ).toBe(1200);
    expect(
      await count("select count(*)::int as count from guest where tenant_id = 'ten_orme' and vip"),
    ).toBe(80);
    expect(
      await count(
        "select count(*)::int as count from guest where tenant_id = 'ten_orme' and visits > 1",
      ),
    ).toBe(540);
    expect(
      await count("select count(*)::int as count from guest_allergy where tenant_id = 'ten_orme'"),
    ).toBe(240);
    expect(
      await count(
        "select count(distinct guest_id)::int as count from guest_allergy where tenant_id = 'ten_orme'",
      ),
    ).toBe(240);
    const allergyCounts = await q(
      "select allergen, count(*)::int as count from guest_allergy where tenant_id = 'ten_orme' group by allergen order by allergen",
    );
    expect(Object.fromEntries(allergyCounts.map((row) => [row.allergen, row.count]))).toEqual({
      crustaceans: 35,
      eggs: 25,
      milk: 45,
      other: 30,
      soy: 15,
      tree_nuts: 30,
      wheat: 60,
    });

    const named = await q(
      `select g.name, g.visits, g.vip, g.notes, ga.allergen, ga.severity
       from guest g left join guest_allergy ga on ga.guest_id = g.id
       where g.id in ('gst_mo_bertrand', 'gst_mo_priya_sharma', 'gst_mo_david_sarah_kim', 'gst_mo_famille_bouchard')
       order by g.name`,
    );
    expect(named).toHaveLength(4);
    const bertrand = named.find((row) => row.name === "Camille & Luc Bertrand");
    expect(bertrand).toMatchObject({
      visits: 14,
      vip: true,
      allergen: "crustaceans",
      severity: "severe",
    });
    expect(bertrand.notes).toContain("avril");
    const priya = named.find((row) => row.name === "Priya Sharma");
    expect(priya).toMatchObject({ visits: 3, vip: false });
    expect(priya.notes.toLowerCase()).toContain("végétarienne");
    expect(named.find((row) => row.name === "David & Sarah Kim")).toMatchObject({ visits: 1 });
    expect(named.find((row) => row.name === "Famille Bouchard")).toMatchObject({
      allergen: "crustaceans",
      severity: "mild",
    });

    expect(
      await count(
        "select count(*)::int as count from guest_consent where tenant_id = 'ten_orme' and purpose = 'marketing' and granted = true and channel = 'email'",
      ),
    ).toBe(40);
    expect(
      await count(
        "select count(*)::int as count from guest_consent where tenant_id = 'ten_orme' and purpose = 'marketing' and granted = true and channel = 'sms'",
      ),
    ).toBe(20);
    expect(
      await count(
        "select count(*)::int as count from guest_consent where tenant_id = 'ten_orme' and purpose = 'marketing' and granted = false",
      ),
    ).toBe(12);

    const historyCutoff = localDateTime("2027-03-22", 0, 0);
    const liveDayStart = localDateTime("2027-03-26", 0, 0);
    const nextDayStart = localDateTime("2027-03-27", 0, 0);
    expect(
      await count(
        "select count(*)::int as count from reservation where venue_id = 'ven_maison_orme'",
      ),
    ).toBe(2138);
    expect(
      await count(
        "select count(*)::int as count from reservation where venue_id = 'ven_maison_orme' and start_at < $1",
        [historyCutoff],
      ),
    ).toBe(2100);
    expect(
      await count(
        "select count(*)::int as count from reservation where venue_id = 'ven_maison_orme' and status = 'no_show'",
      ),
    ).toBe(252);
    expect(
      await count(
        "select count(*)::int as count from reservation where venue_id = 'ven_maison_orme' and status = 'cancelled'",
      ),
    ).toBe(68);
    const today = await q(
      `select count(*)::int as reservations, sum(party_size)::int as covers
       from reservation where venue_id = 'ven_maison_orme' and start_at >= $1 and start_at < $2`,
      [liveDayStart, nextDayStart],
    );
    expect(today[0]).toEqual({ reservations: 38, covers: 142 });
    const bouchardBook = await q(
      `select r.party_size, t.label from reservation r
       join guest g on g.id = r.guest_id join "table" t on t.id = r.table_id
       where r.venue_id = 'ven_maison_orme' and r.start_at >= $1 and r.start_at < $2
         and g.name = 'Famille Bouchard'`,
      [liveDayStart, nextDayStart],
    );
    expect(bouchardBook).toEqual([{ party_size: 8, label: "D16" }]);

    expect(
      await count(
        "select count(*)::int as count from waitlist_entry where venue_id = 'ven_maison_orme' and id not like 'wtl_mo_live_%'",
      ),
    ).toBe(1260);
    expect(
      await count(
        "select count(*)::int as count from waitlist_entry where venue_id = 'ven_maison_orme' and status = 'seated'",
      ),
    ).toBe(227);
    const liveWaitlist = await q(
      `select party_size, quoted_min, quoted_max, status, created_at from waitlist_entry
       where venue_id = 'ven_maison_orme' and id like 'wtl_mo_live_%' order by created_at`,
    );
    expect(liveWaitlist).toHaveLength(6);
    expect(liveWaitlist.every((row) => row.status === "waiting")).toBe(true);
    expect(liveWaitlist.map((row) => row.party_size)).toEqual([3, 2, 4, 2, 5, 2]);
    expect(liveWaitlist.map((row) => [row.quoted_min, row.quoted_max])).toEqual([
      [20, 30],
      [15, 25],
      [25, 35],
      [20, 30],
      [35, 45],
      [20, 30],
    ]);
    expect(new Date(liveWaitlist[0].created_at).toISOString()).toBe("2027-03-26T22:42:00.000Z");
  });

  it("AT-REP-01/06/07 keeps order, check, payment, split, fiscal, KDS, 86, and audit data consistent", async () => {
    expect(
      await count(
        "select count(*)::int as count from table_session where venue_id = 'ven_maison_orme'",
      ),
    ).toBe(2523);
    expect(
      await count(
        "select sum(covers)::int as count from table_session where venue_id = 'ven_maison_orme'",
      ),
    ).toBe(7560);
    expect(
      await count(
        "select count(*)::int as count from \"order\" where venue_id = 'ven_maison_orme'",
      ),
    ).toBe(7560);
    expect(
      await count(
        "select count(*)::int as count from \"check\" where venue_id = 'ven_maison_orme'",
      ),
    ).toBe(7560);
    expect(
      await count(
        "select count(*)::int as count from \"check\" where venue_id = 'ven_maison_orme' and status = 'closed'",
      ),
    ).toBe(7560);
    expect(
      await count(
        "select count(*)::int as count from order_item where venue_id = 'ven_maison_orme'",
      ),
    ).toBe(18000);

    expect(
      await count(
        `select count(*)::int as count from "check"
         where total_cents <> subtotal_cents - discount_cents + tax_cents + service_charge_cents
            or tax_cents <> gst_cents + qst_cents or total_cents < 0`,
      ),
    ).toBe(0);
    expect(
      await count(
        `select count(*)::int as count from "check" c
         left join (select check_id, sum(amount_cents)::int as paid from payment group by check_id) p
           on p.check_id = c.id
         where coalesce(p.paid, 0) <> c.total_cents`,
      ),
    ).toBe(0);
    expect(
      await count("select count(*)::int as count from payment where venue_id = 'ven_maison_orme'"),
    ).toBe(7560);
    expect(
      await count(
        "select count(distinct check_id)::int as count from check_split where venue_id = 'ven_maison_orme'",
      ),
    ).toBe(1100);
    expect(
      await count(
        `select count(*)::int as count from (
           select cs.check_id, sum(cs.amount_cents)::int as split_sum
           from check_split cs group by cs.check_id
         ) s join "check" c on c.id = s.check_id where s.split_sum <> c.total_cents`,
      ),
    ).toBe(0);

    expect(
      await count(
        "select count(*)::int as count from fiscal_document where venue_id = 'ven_maison_orme'",
      ),
    ).toBe(7560);
    const fiscalTotals = await q(
      `select (select sum(amount_cents)::bigint from fiscal_document where venue_id = 'ven_maison_orme') as fiscal_sum,
              (select sum(total_cents)::bigint from "check" where venue_id = 'ven_maison_orme') as check_sum`,
    );
    expect(String(fiscalTotals[0].fiscal_sum)).toBe(String(fiscalTotals[0].check_sum));

    expect(
      await count("select count(*)::int as count from void_log where venue_id = 'ven_maison_orme'"),
    ).toBe(247);
    expect(
      await count(
        "select count(*)::int as count from discount where venue_id = 'ven_maison_orme' and type = 'comp'",
      ),
    ).toBe(95);
    expect(
      await count(
        "select count(*)::int as count from discount where venue_id = 'ven_maison_orme' and type = 'discount'",
      ),
    ).toBe(38);
    expect(
      await count(
        "select count(*)::int as count from (select id from void_log where venue_id = 'ven_maison_orme' union all select id from discount where venue_id = 'ven_maison_orme') x",
      ),
    ).toBe(380);

    expect(
      await count("select count(*)::int as count from item_86 where venue_id = 'ven_maison_orme'"),
    ).toBe(144);

    const kds = await q(
      `select count(*)::int as tickets,
              min(fired_at) as earliest,
              max(fired_at) as latest,
              count(*) filter (where status <> 'bumped')::int as not_bumped
       from kds_ticket where venue_id = 'ven_maison_orme'`,
    );
    expect(kds[0].tickets).toBeGreaterThan(1000);
    expect(kds[0].not_bumped).toBe(0);
    expect(new Date(kds[0].earliest).getTime()).toBeGreaterThanOrEqual(
      localDateTime("2027-02-20", 0, 0).getTime(),
    );
    expect(new Date(kds[0].latest).getTime()).toBeLessThan(
      localDateTime("2027-03-22", 0, 0).getTime(),
    );
    expect(
      await count(
        "select count(*)::int as count from kds_ticket_item where venue_id = 'ven_maison_orme'",
      ),
    ).toBeGreaterThan(1000);

    const auditActions = await q(
      "select distinct action from audit_event where tenant_id = 'ten_orme' and id like 'aud_seed_mo_%' order by action",
    );
    expect(auditActions.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        "check.comp",
        "floor.published",
        "item.86ed",
        "menu.price_changed",
        "order.item.voided",
        "role.changed",
        "settings.updated",
      ]),
    );
    const integrations = await q(
      "select provider, status from integration_connection where venue_id = 'ven_maison_orme' order by provider",
    );
    expect(integrations).toEqual([
      { provider: "lightspeed", status: "connected" },
      { provider: "moneris", status: "connected" },
      { provider: "quickbooks", status: "connected" },
    ]);
    expect(
      await count("select count(*)::int as count from shift where venue_id = 'ven_maison_orme'"),
    ).toBe(1);
    expect(
      await count(
        "select count(*)::int as count from section_assignment where venue_id = 'ven_maison_orme'",
      ),
    ).toBe(9);
    expect(
      await count(
        "select count(*)::int as count from notification where venue_id = 'ven_maison_orme'",
      ),
    ).toBe(20);

    // Training venue keeps cloned config but no operational history; other tenant has no config.
    expect(
      await count(
        "select count(*)::int as count from reservation where venue_id = 'ven_maison_orme_training'",
      ),
    ).toBe(0);
    expect(
      await count(
        "select count(*)::int as count from \"order\" where venue_id = 'ven_maison_orme_training'",
      ),
    ).toBe(0);
    expect(
      await count("select count(*)::int as count from floor where venue_id = 'ven_bistro_demo'"),
    ).toBe(0);
  });

  it("handles the DST transition and enforces RLS over the seeded dataset", async () => {
    // America/Toronto: EST (UTC-5) on Mar 13, EDT (UTC-4) on Mar 14 after spring-forward.
    expect(localDateTime("2027-03-13", 17, 0).toISOString()).toBe("2027-03-13T22:00:00.000Z");
    expect(localDateTime("2027-03-14", 17, 0).toISOString()).toBe("2027-03-14T21:00:00.000Z");

    const ormeView = await withAppTransaction(pool, { tenantId: "ten_orme" }, async (client) => {
      const tables = await client.query(
        "select count(*)::int as count from \"table\" where venue_id = 'ven_maison_orme'",
      );
      return tables.rows[0].count;
    });
    expect(ormeView).toBeGreaterThan(0);

    const crossTenant = await withAppTransaction(pool, { tenantId: "ten_demo" }, async (client) => {
      const tables = await client.query(
        "select count(*)::int as count from \"table\" where venue_id = 'ven_maison_orme'",
      );
      const orders = await client.query(
        "select count(*)::int as count from \"order\" where venue_id = 'ven_maison_orme'",
      );
      return { tables: tables.rows[0].count, orders: orders.rows[0].count };
    });
    expect(crossTenant).toEqual({ tables: 0, orders: 0 });
  });
});
