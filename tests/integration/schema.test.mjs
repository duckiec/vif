import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  allocateSplit,
  CheckAlreadyClosedError,
  calculateCheckTotals,
  closeCheck,
  closeTableSession,
  createDb,
  createOrderWithCheck,
  createPool,
  getFloorLayout,
  listPublishedFloors,
  loadRootEnv,
  openTableSession,
  PaymentBalanceError,
  recalculateCheckTotals,
  recordPayment,
  resolveDatabaseConfig,
  runMigrations,
  SessionAlreadyOpenError,
  searchGuests,
  sumCheckPayments,
  withAppTransaction,
} from "../../packages/db/dist/index.js";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const db = createDb(pool);

const FIXTURE_TENANT = "tst_schema_tenant";
const FIXTURE_VENUE = "tst_schema_venue";

async function cleanupFixture() {
  await pool.query("delete from tenant where id = $1", [FIXTURE_TENANT]);
  await pool.query("delete from app_user where id like 'usr_tst_schema%'");
}

async function installFixture() {
  await cleanupFixture();
  await pool.query(
    `insert into tenant (id, name, plan, data_region) values ($1, 'Schema Test', 'pilot', 'ca-central-1')`,
    [FIXTURE_TENANT],
  );
  await pool.query(
    `insert into venue (id, tenant_id, name, timezone) values ($1, $2, 'Schema Venue', 'America/Toronto')`,
    [FIXTURE_VENUE, FIXTURE_TENANT],
  );
  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ('flr_schema_1', $1, $2, 'Salle', 1200, 800, 1, 'published', now())`,
    [FIXTURE_TENANT, FIXTURE_VENUE],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ('sec_schema_A', $1, $2, 'flr_schema_1', 'A', 'Façade', 'amber', 1)`,
    [FIXTURE_TENANT, FIXTURE_VENUE],
  );
  await pool.query(
    `insert into "table" (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h)
     values ('tbl_schema_1', $1, $2, 'flr_schema_1', 'sec_schema_A', 'T1', 4, 'square', 10, 10, 80, 80),
            ('tbl_schema_2', $1, $2, 'flr_schema_1', 'sec_schema_A', 'T2', 2, 'round', 120, 10, 64, 64)`,
    [FIXTURE_TENANT, FIXTURE_VENUE],
  );
  await pool.query(
    `insert into guest (id, tenant_id, name, phone, email) values ('gst_schema_1', $1, 'Test Guest', '+15145550000', 'guest@courriel.example')`,
    [FIXTURE_TENANT],
  );
  await pool.query(
    `insert into station (id, tenant_id, venue_id, name, sort_order) values ('stn_schema_chaud', $1, $2, 'chaud', 1)`,
    [FIXTURE_TENANT, FIXTURE_VENUE],
  );
  await pool.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status, published_at)
     values ('menu_schema_1', $1, $2, 'Dîner', 'fr-CA', 1, 'published', now())`,
    [FIXTURE_TENANT, FIXTURE_VENUE],
  );
  await pool.query(
    `insert into category (id, tenant_id, venue_id, menu_id, name, sort_order)
     values ('cat_schema_1', $1, $2, 'menu_schema_1', 'Plats', 1)`,
    [FIXTURE_TENANT, FIXTURE_VENUE],
  );
  await pool.query(
    `insert into menu_item (id, tenant_id, venue_id, category_id, name_fr, name_en, price_cents, cost_cents, station_id)
     values ('mit_schema_1', $1, $2, 'cat_schema_1', 'Plat test', 'Test dish', 2500, 500, 'stn_schema_chaud'),
            ('mit_schema_2', $1, $2, 'cat_schema_1', 'Entrée test', 'Test starter', 1500, 300, 'stn_schema_chaud')`,
    [FIXTURE_TENANT, FIXTURE_VENUE],
  );
}

beforeAll(async () => {
  await runMigrations(db);
});

beforeEach(async () => {
  await installFixture();
});

afterAll(async () => {
  await cleanupFixture();
  await pool.end();
});

describe("core schema, RLS, and repository invariants (STEP-007, requires `pnpm dev:infra`)", () => {
  it("AT-DB-01 creates every MVP entity with keys, foreign keys, indexes, and money/timestamp conventions", async () => {
    const expectedTables = [
      "tenant",
      "venue",
      "legal_entity",
      "app_user",
      "membership",
      "invite",
      "auth_session",
      "feature_flag",
      "floor",
      "section",
      "table",
      "table_join",
      "table_session",
      "table_state_event",
      "reservation",
      "waitlist_entry",
      "guest",
      "guest_consent",
      "guest_tag",
      "guest_allergy",
      "menu",
      "category",
      "menu_item",
      "modifier_group",
      "modifier_option",
      "order",
      "order_item",
      "order_item_modifier",
      "check",
      "check_split",
      "payment",
      "discount",
      "void_log",
      "kds_ticket",
      "kds_ticket_item",
      "station",
      "item_86",
      "shift",
      "section_assignment",
      "integration_connection",
      "external_order",
      "sync_outbox",
      "sync_conflict",
      "fiscal_document",
      "audit_event",
      "notification",
      "notification_delivery_event",
      "notification_suppression",
      "integration_oauth_token",
      "integration_entity_map",
      "integration_job",
      "integration_sales_reconciliation",
      "payment_terminal",
      "payment_intent",
      "payment_refund",
      "payment_settlement",
      "daily_close",
      "ops_hub_heartbeat",
      "ops_alert",
      "seed_state",
    ];
    const tables = await pool.query(
      "select table_name from information_schema.tables where table_schema = 'public'",
    );
    const tableNames = tables.rows.map((row) => row.table_name);
    for (const table of expectedTables) {
      expect(tableNames, `missing table ${table}`).toContain(table);
    }

    // Money columns are integer cents; no floating-point money columns anywhere.
    const cents = await pool.query(
      "select column_name, data_type from information_schema.columns where table_schema = 'public' and column_name like '%_cents'",
    );
    expect(cents.rows.length).toBeGreaterThanOrEqual(15);
    for (const column of cents.rows) {
      expect(column.data_type, `${column.column_name} must be integer cents`).toBe("integer");
    }
    const floats = await pool.query(
      "select table_name, column_name, data_type from information_schema.columns where table_schema = 'public' and data_type in ('real', 'double precision', 'numeric')",
    );
    expect(floats.rows).toEqual([]);

    // Timestamps are timestamptz (UTC instants).
    const timestamps = await pool.query(
      "select table_name, column_name, data_type from information_schema.columns where table_schema = 'public' and column_name in ('created_at','updated_at','opened_at','closed_at','applied_at','published_at','start_at','seated_at','occurred_at','sent_at','fired_at','bumped_at','started_at','ended_at','expires_at','revoked_at','locked_until','last_sync_at')",
    );
    expect(timestamps.rows.length).toBeGreaterThan(30);
    for (const column of timestamps.rows) {
      expect(column.data_type, `${column.table_name}.${column.column_name}`).toBe(
        "timestamp with time zone",
      );
    }

    // Every venue-scoped table carries both tenant_id and venue_id; every tenant table carries tenant_id.
    const venueTables = [
      "floor",
      "section",
      "table",
      "table_join",
      "table_session",
      "table_state_event",
      "reservation",
      "waitlist_entry",
      "station",
      "menu",
      "category",
      "menu_item",
      "modifier_group",
      "modifier_option",
      "order",
      "order_item",
      "order_item_modifier",
      "check",
      "check_split",
      "payment",
      "discount",
      "void_log",
      "kds_ticket",
      "kds_ticket_item",
      "item_86",
      "shift",
      "section_assignment",
      "integration_connection",
      "external_order",
      "sync_outbox",
      "sync_conflict",
      "fiscal_document",
      "notification",
      "notification_delivery_event",
      "notification_suppression",
      "integration_oauth_token",
      "integration_entity_map",
      "integration_job",
      "integration_sales_reconciliation",
      "payment_terminal",
      "payment_intent",
      "payment_refund",
      "payment_settlement",
      "ops_hub_heartbeat",
      "ops_alert",
    ];
    const columns = await pool.query(
      "select table_name, column_name from information_schema.columns where table_schema = 'public'",
    );
    const columnsByTable = new Map();
    for (const row of columns.rows) {
      const list = columnsByTable.get(row.table_name) ?? new Set();
      list.add(row.column_name);
      columnsByTable.set(row.table_name, list);
    }
    for (const table of venueTables) {
      expect(columnsByTable.get(table)?.has("tenant_id"), `${table}.tenant_id`).toBe(true);
      expect(columnsByTable.get(table)?.has("venue_id"), `${table}.venue_id`).toBe(true);
    }
    for (const table of [
      "guest",
      "guest_consent",
      "guest_tag",
      "guest_allergy",
      "membership",
      "invite",
      "audit_event",
      "auth_session",
      "feature_flag",
      "legal_entity",
    ]) {
      expect(columnsByTable.get(table)?.has("tenant_id"), `${table}.tenant_id`).toBe(true);
    }

    // Foreign keys exist on the core relationships.
    const fkTables = [
      "floor",
      "section",
      "table",
      "table_join",
      "table_session",
      "reservation",
      "waitlist_entry",
      "guest",
      "guest_consent",
      "guest_tag",
      "guest_allergy",
      "menu",
      "category",
      "menu_item",
      "modifier_group",
      "modifier_option",
      "order",
      "order_item",
      "order_item_modifier",
      "check",
      "check_split",
      "payment",
      "discount",
      "void_log",
      "kds_ticket",
      "kds_ticket_item",
      "station",
      "item_86",
      "shift",
      "section_assignment",
      "integration_connection",
      "external_order",
      "sync_outbox",
      "sync_conflict",
      "fiscal_document",
      "notification",
      "notification_delivery_event",
      "notification_suppression",
      "integration_oauth_token",
      "integration_entity_map",
      "integration_job",
      "integration_sales_reconciliation",
      "payment_terminal",
      "payment_intent",
      "payment_refund",
      "payment_settlement",
    ];
    for (const table of fkTables) {
      const fks = await pool.query(
        "select count(*)::int as count from information_schema.table_constraints where table_schema = 'public' and table_name = $1 and constraint_type = 'FOREIGN KEY'",
        [table],
      );
      expect(fks.rows[0].count, `${table} foreign keys`).toBeGreaterThan(0);
    }

    // Indexes and constraints, including the one-open-session partial unique index and check formula.
    const indexes = await pool.query(
      "select indexname, indexdef from pg_indexes where schemaname = 'public'",
    );
    const indexMap = new Map(indexes.rows.map((row) => [row.indexname, row.indexdef]));
    for (const index of [
      "table_floor_label_idx",
      "table_session_one_open_per_table_idx",
      "reservation_venue_start_idx",
      "menu_item_category_id_idx",
      "order_item_order_id_idx",
      "check_order_id_key",
      "payment_check_id_idx",
      "fiscal_document_provider_external_idx",
      "audit_event_tenant_created_idx",
    ]) {
      expect(indexMap.has(index), `missing index ${index}`).toBe(true);
    }
    expect(indexMap.get("table_session_one_open_per_table_idx")).toContain("WHERE");
    expect(indexMap.get("table_session_one_open_per_table_idx")).toContain("status = 'open'");

    const constraints = await pool.query(
      "select conname, contype from pg_constraint where connamespace = 'public'::regnamespace",
    );
    const constraintMap = new Map(constraints.rows.map((row) => [row.conname, row.contype]));
    expect(constraintMap.get("check_total_formula")).toBe("c");
    expect(constraintMap.get("check_tax_split")).toBe("c");
    expect(constraintMap.get("table_session_covers_positive")).toBe("c");
    expect(constraintMap.get("table_seats_positive")).toBe("c");
  });

  it("enables and forces RLS on every tenant table and keeps fiscal_document append-only", async () => {
    const tenantTables = await pool.query(
      `select distinct c.table_name, cls.relrowsecurity, cls.relforcerowsecurity
       from information_schema.columns c
       join pg_class cls on cls.relname = c.table_name
       join pg_namespace ns on ns.oid = cls.relnamespace and ns.nspname = 'public'
       where c.table_schema = 'public' and c.column_name = 'tenant_id'
       order by c.table_name`,
    );
    expect(tenantTables.rows.length).toBeGreaterThanOrEqual(44);
    for (const row of tenantTables.rows) {
      expect(row.relrowsecurity, `${row.table_name} ENABLE ROW LEVEL SECURITY`).toBe(true);
      expect(row.relforcerowsecurity, `${row.table_name} FORCE ROW LEVEL SECURITY`).toBe(true);
      const policies = await pool.query(
        `select policyname, qual from pg_policies where schemaname = 'public' and tablename = $1`,
        [row.table_name],
      );
      expect(policies.rows.length, `${row.table_name} policy`).toBeGreaterThan(0);
      expect(
        policies.rows.some((policy) => String(policy.qual ?? "").includes("app.tenant_id")),
        `${row.table_name} references app.tenant_id`,
      ).toBe(true);
      const privileges = await pool.query(
        `select has_table_privilege('vif_app', $1, 'SELECT') as can_select,
                has_table_privilege('vif_app', $1, 'INSERT') as can_insert,
                has_table_privilege('vif_app', $1, 'UPDATE') as can_update,
                has_table_privilege('vif_app', $1, 'DELETE') as can_delete`,
        [row.table_name],
      );
      expect(privileges.rows[0].can_select, `${row.table_name} SELECT`).toBe(true);
      expect(privileges.rows[0].can_insert, `${row.table_name} INSERT`).toBe(true);
      if (
        ["fiscal_document", "audit_event", "notification_delivery_event"].includes(row.table_name)
      ) {
        expect(privileges.rows[0].can_update, `${row.table_name} append-only update`).toBe(false);
        expect(privileges.rows[0].can_delete, `${row.table_name} append-only delete`).toBe(false);
      } else if (row.table_name === "realtime_event") {
        // Append-only event log with retention deletes, never updates.
        expect(privileges.rows[0].can_update, "realtime_event append-only update").toBe(false);
        expect(privileges.rows[0].can_delete, "realtime_event retention delete").toBe(true);
      } else if (row.table_name === "daily_close") {
        // Snapshot rows only transition closed -> reopened (trigger-guarded); never deleted.
        expect(privileges.rows[0].can_update, "daily_close reopen update").toBe(true);
        expect(privileges.rows[0].can_delete, "daily_close immutable delete").toBe(false);
      } else {
        expect(privileges.rows[0].can_update, `${row.table_name} UPDATE`).toBe(true);
        expect(privileges.rows[0].can_delete, `${row.table_name} DELETE`).toBe(true);
      }
    }

    // fiscal_document rows are immutable for the application role.
    await pool.query(
      `insert into fiscal_document (id, tenant_id, venue_id, provider, external_id, payload_hash, amount_cents)
       values ('fis_schema_1', $1, $2, 'lightspeed', 'ls_schema_1', 'hash', 1200)`,
      [FIXTURE_TENANT, FIXTURE_VENUE],
    );
    const visible = await withAppTransaction(
      pool,
      { tenantId: FIXTURE_TENANT },
      async (client) => (await client.query("select id, amount_cents from fiscal_document")).rows,
    );
    expect(visible).toEqual([{ id: "fis_schema_1", amount_cents: 1200 }]);
    await expect(
      withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, (client) =>
        client.query("update fiscal_document set amount_cents = 1 where id = 'fis_schema_1'"),
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, (client) =>
        client.query("delete from fiscal_document where id = 'fis_schema_1'"),
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("AT-FLOOR-08 enforces at most one open table session per table with a partial unique index", async () => {
    await withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, (client) =>
      openTableSession(client, {
        id: "tses_schema_1",
        tenantId: FIXTURE_TENANT,
        venueId: FIXTURE_VENUE,
        tableId: "tbl_schema_1",
        covers: 4,
      }),
    );
    // The repository maps the unique violation to SessionAlreadyOpenError.
    await expect(
      withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, (client) =>
        openTableSession(client, {
          id: "tses_schema_2",
          tenantId: FIXTURE_TENANT,
          venueId: FIXTURE_VENUE,
          tableId: "tbl_schema_1",
          covers: 2,
        }),
      ),
    ).rejects.toBeInstanceOf(SessionAlreadyOpenError);
    // The database itself rejects a duplicate open session (23505).
    await expect(
      withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, (client) =>
        client.query(
          `insert into table_session (id, tenant_id, venue_id, table_id, covers, status)
           values ('tses_schema_raw', $1, $2, 'tbl_schema_1', 2, 'open')`,
          [FIXTURE_TENANT, FIXTURE_VENUE],
        ),
      ),
    ).rejects.toMatchObject({ code: "23505" });
    // A second table can be opened concurrently; a closed session frees the first table.
    await withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, (client) =>
      openTableSession(client, {
        id: "tses_schema_3",
        tenantId: FIXTURE_TENANT,
        venueId: FIXTURE_VENUE,
        tableId: "tbl_schema_2",
        covers: 2,
      }),
    );
    const closed = await withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, (client) =>
      closeTableSession(client, "tses_schema_1"),
    );
    expect(closed?.status).toBe("closed");
    const tableRow = await pool.query("select status from \"table\" where id = 'tbl_schema_1'");
    expect(tableRow.rows[0].status).toBe("dirty");
    const reopened = await withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, (client) =>
      openTableSession(client, {
        id: "tses_schema_4",
        tenantId: FIXTURE_TENANT,
        venueId: FIXTURE_VENUE,
        tableId: "tbl_schema_1",
        covers: 3,
      }),
    );
    expect(reopened.status).toBe("open");
  });

  it("verifies check totals, DB constraints, payment-sum close invariant, and split math", async () => {
    // AT-ORD-10 math: 100,00 $ - 10% discount -> GST 4,50 $, QST 8,98 $, total 103,48 $.
    const totals = calculateCheckTotals({ subtotalCents: 10000, discountCents: 1000 });
    expect(totals).toEqual({
      subtotalCents: 10000,
      discountCents: 1000,
      gstCents: 450,
      qstCents: 898,
      taxCents: 1348,
      serviceChargeCents: 0,
      totalCents: 10348,
    });
    const split = allocateSplit(10348, 3);
    expect(split).toEqual([3450, 3449, 3449]);
    expect(split.reduce((sum, amount) => sum + amount, 0)).toBe(10348);
    expect(() => allocateSplit(-1, 2)).toThrow();
    expect(() => allocateSplit(100, 0)).toThrow();

    // Open a session + order + check; add items and a modifier/discount; recalc.
    await withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, async (client) => {
      await openTableSession(client, {
        id: "tses_schema_check",
        tenantId: FIXTURE_TENANT,
        venueId: FIXTURE_VENUE,
        tableId: "tbl_schema_1",
        covers: 2,
      });
      await createOrderWithCheck(client, {
        orderId: "ord_schema_check",
        checkId: "chk_schema_check",
        tenantId: FIXTURE_TENANT,
        venueId: FIXTURE_VENUE,
        tableSessionId: "tses_schema_check",
      });
      await client.query(
        `insert into order_item (id, tenant_id, venue_id, order_id, menu_item_id, seat, course, qty, status, price_cents)
         values ('oit_schema_1', $1, $2, 'ord_schema_check', 'mit_schema_1', 1, 'main', 1, 'sent', 2500),
                ('oit_schema_2', $1, $2, 'ord_schema_check', 'mit_schema_2', 2, 'starter', 1, 'sent', 1500),
                ('oit_schema_void', $1, $2, 'ord_schema_check', 'mit_schema_2', 2, 'starter', 1, 'voided', 1500)`,
        [FIXTURE_TENANT, FIXTURE_VENUE],
      );
      await client.query(
        `insert into discount (id, tenant_id, venue_id, check_id, type, amount_cents, reason)
         values ('dsc_schema_1', $1, $2, 'chk_schema_check', 'discount', 400, 'Test discount')`,
        [FIXTURE_TENANT, FIXTURE_VENUE],
      );
      const calculated = await recalculateCheckTotals(client, "chk_schema_check");
      // Subtotal 4000 - discount 400 = 3600; GST 180; QST 359; total 4139.
      expect(calculated).toMatchObject({
        subtotalCents: 4000,
        discountCents: 400,
        gstCents: 180,
        qstCents: 359,
        taxCents: 539,
        totalCents: 4139,
      });
    });

    // DB CHECK rejects a check whose total does not follow the formula.
    await expect(
      withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, (client) =>
        client.query(
          "update \"check\" set total_cents = total_cents + 1 where id = 'chk_schema_check'",
        ),
      ),
    ).rejects.toMatchObject({ code: "23514" });

    // Unbalanced close is rejected; adding the remaining payment makes close succeed.
    const unpaidError = await withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, (client) =>
      closeCheck(client, "chk_schema_check"),
    ).catch((error) => error);
    expect(unpaidError).toBeInstanceOf(PaymentBalanceError);
    expect(unpaidError).toMatchObject({
      code: "balance_outstanding",
      expectedCents: 4139,
      paidCents: 0,
    });

    await withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, async (client) => {
      await recordPayment(client, {
        id: "pay_schema_1",
        tenantId: FIXTURE_TENANT,
        venueId: FIXTURE_VENUE,
        checkId: "chk_schema_check",
        provider: "cash",
        amountCents: 1000,
        tipCents: 200,
      });
      expect(await sumCheckPayments(client, "chk_schema_check")).toBe(1000);
    });
    const partialError = await withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, (client) =>
      closeCheck(client, "chk_schema_check"),
    ).catch((error) => error);
    expect(partialError).toBeInstanceOf(PaymentBalanceError);
    expect(partialError).toMatchObject({ paidCents: 1000 });

    const closedCheck = await withAppTransaction(
      pool,
      { tenantId: FIXTURE_TENANT },
      async (client) => {
        await recordPayment(client, {
          id: "pay_schema_2",
          tenantId: FIXTURE_TENANT,
          venueId: FIXTURE_VENUE,
          checkId: "chk_schema_check",
          provider: "moneris",
          providerRef: "moneris_sbx_test",
          amountCents: 3139,
          tipCents: 300,
        });
        expect(await sumCheckPayments(client, "chk_schema_check")).toBe(4139);
        return closeCheck(client, "chk_schema_check");
      },
    );
    expect(closedCheck.status).toBe("closed");
    expect(closedCheck.closedAt).toBeInstanceOf(Date);
    expect(closedCheck.tipCents).toBe(500);

    const state = await pool.query(
      `select o.status as order_status, s.status as session_status, t.status as table_status,
              (select sum(amount_cents)::int from payment where check_id = 'chk_schema_check') as paid
       from "order" o
       join table_session s on s.id = o.table_session_id
       join "table" t on t.id = s.table_id
       where o.id = 'ord_schema_check'`,
    );
    expect(state.rows[0]).toEqual({
      order_status: "closed",
      session_status: "closed",
      table_status: "dirty",
      paid: 4139,
    });

    await expect(
      withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, (client) =>
        closeCheck(client, "chk_schema_check"),
      ),
    ).rejects.toBeInstanceOf(CheckAlreadyClosedError);
    await expect(
      withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, (client) =>
        recordPayment(client, {
          id: "pay_schema_3",
          tenantId: FIXTURE_TENANT,
          venueId: FIXTURE_VENUE,
          checkId: "chk_schema_check",
          provider: "cash",
          amountCents: 1,
        }),
      ),
    ).rejects.toBeInstanceOf(CheckAlreadyClosedError);

    // A second check for the same order violates check_order_id_key.
    await expect(
      withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, (client) =>
        client.query(
          `insert into "check" (id, tenant_id, venue_id, order_id, status) values ('chk_schema_dup', $1, $2, 'ord_schema_check', 'open')`,
          [FIXTURE_TENANT, FIXTURE_VENUE],
        ),
      ),
    ).rejects.toMatchObject({ code: "23505" });
  });

  it("serves published floor layouts and RLS-scoped guest search through the repository layer", async () => {
    const floors = await withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, (client) =>
      listPublishedFloors(client, FIXTURE_VENUE),
    );
    expect(floors).toHaveLength(1);
    expect(floors[0]).toMatchObject({ id: "flr_schema_1", name: "Salle", version: 1 });
    expect(floors[0].sections).toHaveLength(1);
    expect(floors[0].tables.map((table) => table.label).sort()).toEqual(["T1", "T2"]);
    const layout = await withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, (client) =>
      getFloorLayout(client, "flr_schema_1"),
    );
    expect(layout?.tables).toHaveLength(2);

    const guests = await withAppTransaction(pool, { tenantId: FIXTURE_TENANT }, (client) =>
      searchGuests(client, "test guest"),
    );
    expect(guests).toHaveLength(1);
    expect(guests[0]).toMatchObject({ id: "gst_schema_1", name: "Test Guest" });

    // Another tenant cannot see the fixture's floors or guests (RLS).
    const hiddenFloors = await withAppTransaction(pool, { tenantId: "ten_orme" }, (client) =>
      client.query("select id from floor where id = 'flr_schema_1'"),
    );
    expect(hiddenFloors.rows).toHaveLength(0);
    const hiddenGuests = await withAppTransaction(pool, { tenantId: "ten_orme" }, (client) =>
      client.query("select id from guest where id = 'gst_schema_1'"),
    );
    expect(hiddenGuests.rows).toHaveLength(0);
  });
});
