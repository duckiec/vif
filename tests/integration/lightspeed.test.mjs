import { createHmac } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, loadRootEnv } from "../../apps/api/dist/index.js";
import {
  createDb,
  createPool,
  resolveDatabaseConfig,
  runMigrations,
} from "../../packages/db/dist/index.js";
import { serviceDateForInstant } from "../../packages/domain/dist/index.js";
import {
  cleanupFixtures,
  EMAILS,
  installFixtures,
  PASSWORDS,
  TENANT_A,
  USER_IDS,
  VENUE_A1,
  VENUE_B1,
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
let app;

const WEBHOOK_SECRET =
  process.env.LIGHTSPEED_WEBHOOK_SECRET ?? "vif-local-only-lightspeed-webhook-secret";

const FLOOR = "flr_ls_salle";
const SECTION = "sec_ls_a";
const TABLE_1 = "tbl_ls_d01";
const TABLE_2 = "tbl_ls_d02";
const SESSION = "tses_ls_open";
const STATION = "stn_ls_chaud";
const MENU = "menu_ls_diner";
const CATEGORY = "cat_ls_plats";
const ITEM = {
  boeuf: "mit_ls_boeuf",
  salade: "mit_ls_salade",
  inconnu: "mit_ls_inconnu",
};
const GROUP = "mg_ls_cuisson";
const OPTION = {
  saignant: "mo_ls_saignant",
  bien: "mo_ls_bien_cuit",
};

async function rows(sql, values = []) {
  return (await pool.query(sql, values)).rows;
}

async function login(email, password) {
  const response = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    payload: { email, password },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json().token;
}

async function call(method, url, options = {}) {
  const headers = { ...(options.headers ?? {}) };
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  if (options.idempotencyKey) {
    headers["idempotency-key"] = options.idempotencyKey;
  }
  return app.inject({
    method,
    url,
    headers,
    ...(options.payload !== undefined ? { payload: options.payload } : {}),
  });
}

function integrationUrl(suffix = "") {
  return `/v1/venues/${VENUE_A1}/integrations/lightspeed${suffix}`;
}

async function connectManager(token, authorizationCode = "sandbox-connect-test") {
  const response = await call("POST", integrationUrl("/connect"), {
    token,
    payload: { authorizationCode },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json();
}

async function statusManager(token) {
  const response = await call("GET", integrationUrl("/status"), { token });
  expect(response.statusCode, response.body).toBe(200);
  return response.json();
}

async function sendOrder(token, items, key) {
  return call("POST", `/v1/venues/${VENUE_A1}/ordering/send`, {
    token,
    idempotencyKey: key,
    payload: {
      tableSessionId: SESSION,
      items: items.map((item) => ({
        seat: 1,
        course: "main",
        qty: 1,
        modifierOptionIds: [],
        ...item,
      })),
    },
  });
}

function signWebhook(rawBody, secret = WEBHOOK_SECRET) {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

async function setupLightspeedFixture() {
  const tenant = TENANT_A;
  const venue = VENUE_A1;
  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ($1, $2, $3, 'Salle', 1200, 800, 1, 'published', now())`,
    [FLOOR, tenant, venue],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ($1, $2, $3, $4, 'A', 'Façade', 'amber', 1)`,
    [SECTION, tenant, venue, FLOOR],
  );
  await pool.query(
    `insert into "table"
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h, status)
     values
       ($1, $3, $4, $5, $6, 'D01', 4, 'square', 60, 60, 96, 72, 'seated'),
       ($2, $3, $4, $5, $6, 'D02', 2, 'round', 220, 60, 64, 64, 'available')`,
    [TABLE_1, TABLE_2, tenant, venue, FLOOR, SECTION],
  );
  await pool.query(
    `insert into station (id, tenant_id, venue_id, name, sort_order)
     values ($1, $2, $3, 'chaud', 1)`,
    [STATION, tenant, venue],
  );
  await pool.query(
    `insert into menu (id, tenant_id, venue_id, name, locale, version, status)
     values ($1, $2, $3, 'Dîner', 'fr-CA', 1, 'draft')`,
    [MENU, tenant, venue],
  );
  await pool.query(
    `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
     values ($1, $2, $3, $4, 'Plats principaux', 'Mains', 1)`,
    [CATEGORY, tenant, venue, MENU],
  );
  const items = [
    [ITEM.boeuf, "Bouf braisé", "Braised beef", 3600, 1],
    [ITEM.salade, "Salade de saison", "Seasonal salad", 1500, 2],
    [ITEM.inconnu, "Plat secret", "Secret dish", 2200, 3],
  ];
  for (const [id, nameFr, nameEn, priceCents, sortOrder] of items) {
    await pool.query(
      `insert into menu_item
         (id, tenant_id, venue_id, category_id, name_fr, name_en, description_fr,
          description_en, price_cents, cost_cents, tax_class, allergens, dietary, available,
          station_id, metadata, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 500, 'prepared_food', '[]'::jsonb,
               '[]'::jsonb, true, $10, '{"kind":"food","food":true}'::jsonb, $11)`,
      [
        id,
        tenant,
        venue,
        CATEGORY,
        nameFr,
        nameEn,
        `${nameFr}.`,
        `${nameEn}.`,
        priceCents,
        STATION,
        sortOrder,
      ],
    );
  }
  await pool.query(
    `insert into modifier_group
       (id, tenant_id, venue_id, menu_item_id, name_fr, name_en, "min", "max", required, sort_order)
     values ($1, $2, $3, $4, 'Cuisson', 'Temperature', 1, 1, true, 1)`,
    [GROUP, tenant, venue, ITEM.boeuf],
  );
  await pool.query(
    `insert into modifier_option
       (id, tenant_id, venue_id, group_id, name_fr, name_en, price_delta_cents, allergens, sort_order)
     values
       ($1, $3, $4, $5, 'Saignant', 'Rare', 0, '[]'::jsonb, 1),
       ($2, $3, $4, $5, 'Bien cuit', 'Well done', 0, '[]'::jsonb, 2)`,
    [OPTION.saignant, OPTION.bien, tenant, venue, GROUP],
  );
  await pool.query(
    `insert into table_session
       (id, tenant_id, venue_id, table_id, covers, server_id, status, opened_at)
     values ($1, $2, $3, $4, 2, $5, 'open', now() - interval '5 minutes')`,
    [SESSION, tenant, venue, TABLE_1, USER_IDS.serverA],
  );
}

beforeAll(async () => {
  await runMigrations(appDb);
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

beforeEach(async () => {
  await installFixtures(pool);
  await setupLightspeedFixture();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("Lightspeed integration API (STEP-022, requires `pnpm dev:infra`)", () => {
  it("AT-INT-01 connects and disconnects OAuth with encrypted tokens, RBAC, tenant isolation, and audit", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    const owner = await login(EMAILS.ownerA, PASSWORDS.ownerA);
    const host = await login(EMAILS.hostA, PASSWORDS.hostA);
    const server = await login(EMAILS.serverA, PASSWORDS.serverA);
    const ownerB = await login(EMAILS.ownerB, PASSWORDS.ownerB);

    const hostStatus = await call("GET", integrationUrl("/status"), { token: host });
    expect(hostStatus.statusCode, hostStatus.body).toBe(403);
    const serverConnect = await call("POST", integrationUrl("/connect"), {
      token: server,
      payload: { authorizationCode: "sandbox-forbidden" },
    });
    expect(serverConnect.statusCode, serverConnect.body).toBe(403);
    const deniedConnect = await call("POST", integrationUrl("/connect"), {
      token: manager,
      payload: { authorizationCode: "denied" },
    });
    expect(deniedConnect.statusCode, deniedConnect.body).toBe(422);
    expect(deniedConnect.json().errors[0].code).toBe("access_denied");

    const connected = await connectManager(manager, "sandbox-connect-1");
    expect(connected).toMatchObject({
      venueId: VENUE_A1,
      provider: "lightspeed",
      mode: "sandbox",
      state: "connected",
      connected: true,
      reauthRequired: false,
    });
    expect(connected.connection).toMatchObject({
      status: "connected",
      credentialsConfigured: true,
    });
    expect(connected.connection.lastSyncAt).toEqual(expect.any(String));
    expect(connected.token).toMatchObject({ hasRefreshToken: true });
    expect(connected.token.expiresAt).toEqual(expect.any(String));

    const [connection] = await rows(
      `select id, status, credentials_ref, last_sync_at
       from integration_connection where venue_id = $1 and provider = 'lightspeed'`,
      [VENUE_A1],
    );
    expect(connection.status).toBe("connected");
    expect(connection.credentials_ref).toMatch(/^vault:\/\/encrypted\/tok_/);
    expect(connection.last_sync_at).not.toBeNull();
    const tokenRows = await rows(
      `select id, token_ciphertext, key_version, scopes, access_expires_at
       from integration_oauth_token where venue_id = $1 and provider = 'lightspeed'`,
      [VENUE_A1],
    );
    expect(tokenRows).toHaveLength(1);
    expect(tokenRows[0].key_version).toBe("v1");
    expect(tokenRows[0].token_ciphertext).toMatch(/^v1\./);
    expect(tokenRows[0].token_ciphertext).not.toContain("ls_sbx_at_");
    expect(tokenRows[0].token_ciphertext).not.toContain("ls_sbx_rt_");
    expect(tokenRows[0].scopes).toContain("orders");
    expect(tokenRows[0].access_expires_at).not.toBeNull();

    const connectAudits = await rows(
      `select actor_id, after from audit_event
       where venue_id = $1 and action = 'integration.lightspeed.connected'`,
      [VENUE_A1],
    );
    expect(connectAudits).toHaveLength(1);
    expect(connectAudits[0].actor_id).toBe(USER_IDS.managerA);
    expect(JSON.stringify(connectAudits[0].after)).not.toContain("ls_sbx_at_");
    expect(connectAudits[0].after).toMatchObject({
      provider: "lightspeed",
      status: "connected",
    });

    const ownerStatus = await call("GET", integrationUrl("/status"), { token: owner });
    expect(ownerStatus.statusCode, ownerStatus.body).toBe(200);
    const crossTenant = await call("GET", integrationUrl("/status"), { token: ownerB });
    expect(crossTenant.statusCode, crossTenant.body).toBe(403);
    const ownVenueB = await call("GET", `/v1/venues/${VENUE_B1}/integrations/lightspeed/status`, {
      token: ownerB,
    });
    expect(ownVenueB.statusCode, ownVenueB.body).toBe(200);
    expect(ownVenueB.json()).toMatchObject({ state: "disconnected", connected: false });

    const disconnected = await call("POST", integrationUrl("/disconnect"), { token: manager });
    expect(disconnected.statusCode, disconnected.body).toBe(200);
    expect(disconnected.json()).toMatchObject({
      state: "disconnected",
      connected: false,
      connection: { status: "disconnected", credentialsConfigured: false },
    });
    const afterDisconnect = await rows(
      `select status, credentials_ref from integration_connection
       where venue_id = $1 and provider = 'lightspeed'`,
      [VENUE_A1],
    );
    expect(afterDisconnect[0]).toEqual({ status: "disconnected", credentials_ref: null });
    const tokensAfter = await rows(
      "select id from integration_oauth_token where venue_id = $1 and provider = 'lightspeed'",
      [VENUE_A1],
    );
    expect(tokensAfter).toEqual([]);
    const disconnectAudit = await rows(
      `select actor_id from audit_event
       where venue_id = $1 and action = 'integration.lightspeed.disconnected'`,
      [VENUE_A1],
    );
    expect(disconnectAudit).toHaveLength(1);
    expect(disconnectAudit[0].actor_id).toBe(USER_IDS.managerA);

    const syncWhileDisconnected = await call("POST", integrationUrl("/sync"), {
      token: manager,
      payload: { scopes: ["tables"] },
    });
    expect(syncWhileDisconnected.statusCode, syncWhileDisconnected.body).toBe(409);
    expect(syncWhileDisconnected.json().errors[0].code).toBe("not_connected");

    const reconnected = await connectManager(manager, "sandbox-connect-2");
    expect(reconnected.state).toBe("connected");
    expect(reconnected.connection.credentialsConfigured).toBe(true);
  });

  it("auto-provisions an encrypted sandbox token for a seeded local-sandbox connection", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    await pool.query(
      `insert into integration_connection
         (id, tenant_id, venue_id, provider, status, credentials_ref)
       values ('int_ls_seeded', $1, $2, 'lightspeed', 'connected',
               'vault://local-sandbox/lightspeed')`,
      [TENANT_A, VENUE_A1],
    );
    const before = await statusManager(manager);
    expect(before.state).toBe("connected");

    const synced = await call("POST", integrationUrl("/sync"), {
      token: manager,
      payload: { scopes: ["tables"] },
    });
    expect(synced.statusCode, synced.body).toBe(200);
    const body = synced.json();
    expect(body.state).toBe("connected");
    expect(body.tableMapping).toEqual({ mappedTables: 2, totalTables: 2 });
    expect(body.mappings.table).toBe(2);
    expect(body.jobs[0]).toMatchObject({ jobType: "tables_sync", status: "succeeded" });
    const tokenRows = await rows(
      `select token_ciphertext from integration_oauth_token
       where venue_id = $1 and provider = 'lightspeed'`,
      [VENUE_A1],
    );
    expect(tokenRows).toHaveLength(1);
    expect(tokenRows[0].token_ciphertext).not.toContain("ls_sbx_at_");
    const [connection] = await rows(
      `select credentials_ref from integration_connection where id = 'int_ls_seeded'`,
    );
    expect(connection.credentials_ref).toMatch(/^vault:\/\/encrypted\/tok_/);
  });

  it("AT-INT-02 syncs published menus with mappings, modifiers, unmatched items, and audited manual resync", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    await connectManager(manager, "sandbox-menu");

    const publish = await call("POST", `/v1/venues/${VENUE_A1}/menus/${MENU}/publish`, {
      token: manager,
    });
    expect(publish.statusCode, publish.body).toBe(200);
    expect(publish.json().status).toBe("published");

    const afterPublish = await statusManager(manager);
    expect(afterPublish.lastMenuSync).toMatchObject({
      menuId: MENU,
      version: 1,
      status: "succeeded",
      totalCategories: 1,
      mappedCategories: 1,
      totalItems: 3,
      mappedItems: 2,
      totalModifierGroups: 1,
      mappedModifierGroups: 1,
      totalModifierOptions: 2,
      mappedModifierOptions: 2,
    });
    expect(afterPublish.lastMenuSync.unmatchedItems).toEqual([
      expect.objectContaining({
        itemId: ITEM.inconnu,
        nameFr: "Plat secret",
        reason: "no_lightspeed_match",
      }),
    ]);
    expect(afterPublish.mappings).toMatchObject({
      category: 1,
      menu_item: 2,
      modifier_group: 1,
      modifier_option: 2,
      table: 0,
    });
    expect(afterPublish.jobs[0]).toMatchObject({
      jobType: "menu_sync",
      status: "succeeded",
      externalRef: `menu:${MENU}:v1`,
    });

    const mappings = await rows(
      `select entity_type, local_id, external_id from integration_entity_map
       where venue_id = $1 and provider = 'lightspeed' order by entity_type, local_id`,
      [VENUE_A1],
    );
    const itemMappings = mappings.filter((row) => row.entity_type === "menu_item");
    expect(itemMappings).toHaveLength(2);
    expect(new Set(itemMappings.map((row) => row.external_id)).size).toBe(2);
    expect(mappings.some((row) => row.local_id === ITEM.inconnu)).toBe(false);
    expect(itemMappings.find((row) => row.local_id === ITEM.boeuf)?.external_id).toMatch(
      /^ls_sbx_item_/,
    );

    const audit = await rows(
      `select actor_id, after from audit_event
       where venue_id = $1 and action = 'integration.lightspeed.menu_synced'`,
      [VENUE_A1],
    );
    expect(audit).toHaveLength(1);
    expect(audit[0].actor_id).toBe(USER_IDS.managerA);
    expect(audit[0].after).toMatchObject({
      provider: "lightspeed",
      menuId: MENU,
      items: 2,
      totalItems: 3,
      unmatchedCount: 1,
      unmatchedItemIds: [ITEM.inconnu],
    });

    const manual = await call("POST", integrationUrl("/sync"), {
      token: manager,
      payload: { scopes: ["menu", "tables"], menuId: MENU },
    });
    expect(manual.statusCode, manual.body).toBe(200);
    const manualBody = manual.json();
    expect(manualBody.tableMapping).toEqual({ mappedTables: 2, totalTables: 2 });
    expect(
      manualBody.jobs.filter((job) => job.status === "succeeded").length,
    ).toBeGreaterThanOrEqual(2);
    const manualAudit = await rows(
      `select actor_id, after from audit_event
       where venue_id = $1 and action = 'integration.lightspeed.resynced'`,
      [VENUE_A1],
    );
    expect(manualAudit).toHaveLength(1);
    expect(manualAudit[0].actor_id).toBe(USER_IDS.managerA);
    expect(manualAudit[0].after).toMatchObject({
      provider: "lightspeed",
      scopes: ["menu", "tables"],
      menuId: MENU,
      manual: true,
    });
    const tableMappings = await rows(
      `select local_id, external_id, metadata from integration_entity_map
       where venue_id = $1 and entity_type = 'table' order by local_id`,
      [VENUE_A1],
    );
    expect(tableMappings).toHaveLength(2);
    expect(tableMappings[0].external_id).toMatch(/^ls_sbx_tbl_/);
    expect(tableMappings[0].metadata).toMatchObject({ seats: expect.any(Number) });
  });

  it("AT-INT-03 injects orders into a check, updates it on later sends, and is idempotent on retry (BR-I-04)", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    const server = await login(EMAILS.serverA, PASSWORDS.serverA);
    await connectManager(manager, "sandbox-orders");
    const tables = await call("POST", integrationUrl("/sync"), {
      token: manager,
      payload: { scopes: ["tables"] },
    });
    expect(tables.statusCode, tables.body).toBe(200);

    await statusManager(manager);
    const first = await sendOrder(server, [{ menuItemId: ITEM.salade }], "ls-order-key-0001");
    expect(first.statusCode, first.body).toBe(200);
    const firstBody = first.json();
    expect(firstBody.checkId).toEqual(expect.any(String));
    expect(firstBody.orderId).toEqual(expect.any(String));

    let status = await statusManager(manager);
    expect(
      status.jobs.some((job) => job.jobType === "order_inject" && job.status === "succeeded"),
    ).toBe(true);
    expect(status.mappings.check).toBe(1);
    expect(status.mappings.order).toBe(1);
    const checkMapping = await rows(
      `select local_id, external_id from integration_entity_map
       where venue_id = $1 and provider = 'lightspeed' and entity_type = 'check'`,
      [VENUE_A1],
    );
    expect(checkMapping).toHaveLength(1);
    expect(checkMapping[0].local_id).toBe(firstBody.checkId);
    expect(checkMapping[0].external_id).toMatch(/^ls_sbx_chk_/);
    const firstExternalId = checkMapping[0].external_id;
    const orderJobs = await rows(
      `select id, status, result, external_ref from integration_job
       where venue_id = $1 and provider = 'lightspeed' and job_type = 'order_inject'
       order by created_at asc, id asc`,
      [VENUE_A1],
    );
    expect(orderJobs).toHaveLength(1);
    expect(orderJobs[0].status).toBe("succeeded");
    expect(orderJobs[0].external_ref).toBe(firstExternalId);
    expect(orderJobs[0].result).toMatchObject({
      action: "created",
      idempotent: false,
      externalId: firstExternalId,
      status: "open",
      checkId: firstBody.checkId,
    });
    expect(orderJobs[0].result.totalCents).toBe(firstBody.totals.totalCents);
    const externalOrders = await rows(
      `select external_id, status from external_order
       where venue_id = $1 and provider = 'lightspeed'`,
      [VENUE_A1],
    );
    expect(externalOrders).toEqual([{ external_id: firstExternalId, status: "injected" }]);
    const injectedAudit = await rows(
      `select actor_id, after from audit_event
       where venue_id = $1 and action = 'integration.lightspeed.order_injected'`,
      [VENUE_A1],
    );
    expect(injectedAudit).toHaveLength(1);
    expect(injectedAudit[0].actor_id).toBe(USER_IDS.serverA);
    expect(injectedAudit[0].after).toMatchObject({
      externalId: firstExternalId,
      action: "created",
      checkId: firstBody.checkId,
    });

    const second = await sendOrder(
      server,
      [{ menuItemId: ITEM.boeuf, modifierOptionIds: [OPTION.saignant] }],
      "ls-order-key-0002",
    );
    expect(second.statusCode, second.body).toBe(200);
    const secondBody = second.json();
    expect(secondBody.orderId).toBe(firstBody.orderId);
    expect(secondBody.checkId).toBe(firstBody.checkId);
    expect(secondBody.totals.totalCents).toBeGreaterThan(firstBody.totals.totalCents);

    const jobsAfterSecond = await rows(
      `select id, status, result, external_ref from integration_job
       where venue_id = $1 and provider = 'lightspeed' and job_type = 'order_inject'
       order by created_at asc, id asc`,
      [VENUE_A1],
    );
    expect(jobsAfterSecond).toHaveLength(2);
    expect(jobsAfterSecond[1].status).toBe("succeeded");
    expect(jobsAfterSecond[1].external_ref).toBe(firstExternalId);
    expect(jobsAfterSecond[1].result).toMatchObject({
      action: "updated",
      idempotent: false,
      externalId: firstExternalId,
      totalCents: secondBody.totals.totalCents,
    });
    const mappingCount = await rows(
      `select count(*)::int as count from integration_entity_map
       where venue_id = $1 and provider = 'lightspeed' and entity_type = 'check'`,
      [VENUE_A1],
    );
    expect(mappingCount[0].count).toBe(1);
    const externalOrderCount = await rows(
      `select count(*)::int as count from external_order
       where venue_id = $1 and provider = 'lightspeed'`,
      [VENUE_A1],
    );
    expect(externalOrderCount[0].count).toBe(1);

    // Retrying the same injection job reuses the idempotency key and creates no duplicate.
    const retry = await call("POST", integrationUrl("/retry"), {
      token: manager,
      payload: { jobId: jobsAfterSecond[1].id },
    });
    expect(retry.statusCode, retry.body).toBe(200);
    const [retriedJob] = await rows(
      `select status, result, external_ref from integration_job where id = $1`,
      [jobsAfterSecond[1].id],
    );
    expect(retriedJob.status).toBe("succeeded");
    expect(retriedJob.result).toMatchObject({
      idempotent: true,
      action: "updated",
      externalId: firstExternalId,
    });
    expect(retriedJob.external_ref).toBe(firstExternalId);
    const afterRetryCounts = await rows(
      `select
         (select count(*)::int from integration_entity_map
          where venue_id = $1 and provider = 'lightspeed' and entity_type = 'check') as checks,
         (select count(*)::int from external_order
          where venue_id = $1 and provider = 'lightspeed') as external_orders`,
      [VENUE_A1],
    );
    expect(afterRetryCounts[0]).toEqual({ checks: 1, external_orders: 1 });

    // Sending the same Order Idempotency-Key again returns the original send without another job.
    const duplicate = await sendOrder(server, [{ menuItemId: ITEM.salade }], "ls-order-key-0001");
    expect(duplicate.statusCode, duplicate.body).toBe(200);
    expect(duplicate.json().duplicate).toBe(true);
    const jobsAfterDuplicate = await rows(
      `select count(*)::int as count from integration_job
       where venue_id = $1 and provider = 'lightspeed' and job_type = 'order_inject'`,
      [VENUE_A1],
    );
    expect(jobsAfterDuplicate[0].count).toBe(2);
    status = await statusManager(manager);
    expect(status.errors).toEqual([]);
  });

  it("AT-INT-04 rejects invalid webhook signatures with 401 + audit and processes valid webhooks once", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    await connectManager(manager, "sandbox-webhooks");

    const badBody = JSON.stringify({
      id: "evt_bad_1",
      type: "check.closed",
      venueId: VENUE_A1,
      data: { checkExternalId: "ls_sbx_chk_missing" },
    });
    const rejected = await call("POST", "/v1/webhooks/lightspeed", {
      payload: badBody,
      headers: {
        "content-type": "application/json",
        "x-lightspeed-signature": "deadbeef",
      },
    });
    expect(rejected.statusCode, rejected.body).toBe(401);
    const rejectedRows = await rows(
      `select after from audit_event
       where venue_id = $1 and action = 'integration.webhook.rejected'`,
      [VENUE_A1],
    );
    expect(rejectedRows).toHaveLength(1);
    expect(rejectedRows[0].after).toMatchObject({
      provider: "lightspeed",
      reason: "invalid_signature",
      eventId: "evt_bad_1",
      eventType: "check.closed",
    });
    const badExternal = await rows(
      `select id from external_order where venue_id = $1 and external_id = 'webhook:evt_bad_1'`,
      [VENUE_A1],
    );
    expect(badExternal).toEqual([]);

    const goodBody = JSON.stringify({
      id: "evt_ok_1",
      type: "check.closed",
      venueId: VENUE_A1,
      data: { checkExternalId: "ls_sbx_chk_1" },
    });
    const goodSignature = signWebhook(goodBody);
    const processed = await call("POST", "/v1/webhooks/lightspeed", {
      payload: goodBody,
      headers: {
        "content-type": "application/json",
        "x-lightspeed-signature": `sha256=${goodSignature}`,
      },
    });
    expect(processed.statusCode, processed.body).toBe(200);
    expect(processed.json()).toMatchObject({
      received: true,
      duplicate: false,
      eventId: "evt_ok_1",
      type: "check.closed",
    });
    const processedRows = await rows(
      `select after from audit_event
       where venue_id = $1 and action = 'integration.webhook.processed'`,
      [VENUE_A1],
    );
    expect(processedRows).toHaveLength(1);
    expect(processedRows[0].after).toMatchObject({
      eventId: "evt_ok_1",
      eventType: "check.closed",
      duplicate: false,
    });
    const stored = await rows(
      `select external_id, status, payload from external_order
       where venue_id = $1 and provider = 'lightspeed' and external_id = 'webhook:evt_ok_1'`,
      [VENUE_A1],
    );
    expect(stored).toHaveLength(1);
    expect(stored[0].status).toBe("processed");
    expect(stored[0].payload).toMatchObject({ kind: "webhook", eventId: "evt_ok_1" });

    const duplicate = await call("POST", "/v1/webhooks/lightspeed", {
      payload: goodBody,
      headers: {
        "content-type": "application/json",
        "x-lightspeed-signature": goodSignature,
      },
    });
    expect(duplicate.statusCode, duplicate.body).toBe(200);
    expect(duplicate.json()).toMatchObject({ received: true, duplicate: true });
    const processedAfterDuplicate = await rows(
      `select id from audit_event
       where venue_id = $1 and action = 'integration.webhook.processed'`,
      [VENUE_A1],
    );
    expect(processedAfterDuplicate).toHaveLength(1);
    const storedAfterDuplicate = await rows(
      `select count(*)::int as count from external_order
       where venue_id = $1 and provider = 'lightspeed' and external_id = 'webhook:evt_ok_1'`,
      [VENUE_A1],
    );
    expect(storedAfterDuplicate[0].count).toBe(1);
  });

  it("AT-INT-05 syncs check close status and reconciles sales within 1%, listing discrepancies", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    const server = await login(EMAILS.serverA, PASSWORDS.serverA);
    await connectManager(manager, "sandbox-sales");

    const sent = await sendOrder(
      server,
      [
        { menuItemId: ITEM.salade },
        { menuItemId: ITEM.boeuf, modifierOptionIds: [OPTION.saignant] },
      ],
      "ls-sales-order-0001",
    );
    expect(sent.statusCode, sent.body).toBe(200);
    const sentBody = sent.json();
    const checkId = sentBody.checkId;
    const totalCents = sentBody.totals.totalCents;
    expect(totalCents).toBeGreaterThan(0);

    await pool.query(
      `insert into payment
         (id, tenant_id, venue_id, check_id, provider, provider_ref, amount_cents, tip_cents, status)
       values ('pay_ls_1', $1, $2, $3, 'moneris', 'ls-ref-1', $4, 300, 'approved')`,
      [TENANT_A, VENUE_A1, checkId, totalCents],
    );
    const closed = await call("POST", `/v1/venues/${VENUE_A1}/checks/${checkId}/close`, {
      token: server,
    });
    expect(closed.statusCode, closed.body).toBe(200);
    expect(closed.json().status).toBe("closed");

    const afterClose = await statusManager(manager);
    expect(
      afterClose.jobs.some((job) => job.jobType === "check_sync" && job.status === "succeeded"),
    ).toBe(true);
    const checkMapping = await rows(
      `select external_id, metadata from integration_entity_map
       where venue_id = $1 and provider = 'lightspeed' and entity_type = 'check' and local_id = $2`,
      [VENUE_A1, checkId],
    );
    expect(checkMapping).toHaveLength(1);
    expect(checkMapping[0].external_id).toMatch(/^ls_sbx_chk_/);
    expect(checkMapping[0].metadata).toMatchObject({ status: "closed" });
    const checkSyncAudit = await rows(
      `select actor_id, after from audit_event
       where venue_id = $1 and action = 'integration.lightspeed.check_synced'`,
      [VENUE_A1],
    );
    expect(checkSyncAudit).toHaveLength(1);
    expect(checkSyncAudit[0].after).toMatchObject({
      status: "closed",
      paymentCount: 1,
      totalCents: totalCents + 300,
    });

    const businessDate = serviceDateForInstant(new Date(), "America/Toronto");
    const synced = await call("POST", integrationUrl("/sync"), {
      token: manager,
      payload: { scopes: ["sales"], date: businessDate },
    });
    expect(synced.statusCode, synced.body).toBe(200);
    const matched = synced.json().salesReconciliation;
    expect(matched).toMatchObject({
      businessDate,
      status: "matched",
      localTotalCents: totalCents + 300,
      remoteTotalCents: totalCents + 300,
      localTipsCents: 300,
      remoteTipsCents: 300,
      discrepancies: [],
    });
    expect(matched.varianceBps).toBeLessThanOrEqual(100);
    const reconcileAudit = await rows(
      `select after from audit_event
       where venue_id = $1 and action = 'integration.lightspeed.sales_reconciled'`,
      [VENUE_A1],
    );
    expect(reconcileAudit).toHaveLength(1);
    expect(reconcileAudit[0].after).toMatchObject({
      businessDate,
      status: "matched",
      discrepancyFields: [],
    });

    // Simulate a local-only adjustment that did not reach Lightspeed.
    await pool.query(
      `update "check"
       set subtotal_cents = subtotal_cents + 5000, total_cents = total_cents + 5000, updated_at = now()
       where id = $1`,
      [checkId],
    );
    const discrepancySync = await call("POST", integrationUrl("/sync"), {
      token: manager,
      payload: { scopes: ["sales"], date: businessDate },
    });
    expect(discrepancySync.statusCode, discrepancySync.body).toBe(200);
    const discrepancy = discrepancySync.json().salesReconciliation;
    expect(discrepancy.status).toBe("discrepancy");
    expect(discrepancy.localTotalCents).toBe(totalCents + 300 + 5000);
    expect(discrepancy.remoteTotalCents).toBe(totalCents + 300);
    expect(discrepancy.varianceBps).toBeGreaterThan(100);
    expect(discrepancy.discrepancies.map((entry) => entry.field)).toEqual(
      expect.arrayContaining(["netCents", "totalCents"]),
    );
    expect(discrepancy.discrepancies.find((entry) => entry.field === "totalCents")).toMatchObject({
      localCents: totalCents + 300 + 5000,
      remoteCents: totalCents + 300,
      toleranceBps: 100,
    });
    const persisted = await rows(
      `select status, variance_bps, discrepancies from integration_sales_reconciliation
       where venue_id = $1 and provider = 'lightspeed' and business_date = $2`,
      [VENUE_A1, businessDate],
    );
    expect(persisted).toHaveLength(1);
    expect(persisted[0].status).toBe("discrepancy");
    expect(persisted[0].variance_bps).toBeGreaterThan(100);
    expect(persisted[0].discrepancies.length).toBeGreaterThan(0);
    const reconcileAudits = await rows(
      `select id from audit_event
       where venue_id = $1 and action = 'integration.lightspeed.sales_reconciled'`,
      [VENUE_A1],
    );
    expect(reconcileAudits).toHaveLength(2);
  });

  it("AT-INT-06/BR-I-03 retries failed orders with exponential backoff, dead-letters, warns, and recovers without data loss", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    const server = await login(EMAILS.serverA, PASSWORDS.serverA);
    await connectManager(manager, "sandbox-outage");
    const [connection] = await rows(
      `select id, credentials_ref from integration_connection
       where venue_id = $1 and provider = 'lightspeed'`,
      [VENUE_A1],
    );
    const goodRef = connection.credentials_ref;
    await pool.query(
      `update integration_connection set credentials_ref = 'vault://local-sandbox/fail' where id = $1`,
      [connection.id],
    );

    const sent = await sendOrder(server, [{ menuItemId: ITEM.salade }], "ls-outage-order-1");
    expect(sent.statusCode, sent.body).toBe(200);
    const sentBody = sent.json();
    const [orderRow] = await rows(`select id from "order" where id = $1 and venue_id = $2`, [
      sentBody.orderId,
      VENUE_A1,
    ]);
    expect(orderRow).toBeTruthy();
    const [checkRow] = await rows(`select status from "check" where id = $1 and venue_id = $2`, [
      sentBody.checkId,
      VENUE_A1,
    ]);
    expect(checkRow.status).toBe("open");

    const [failedJob] = await rows(
      `select id, status, attempts, last_error, next_attempt_at, created_at
       from integration_job
       where venue_id = $1 and provider = 'lightspeed' and job_type = 'order_inject'
       order by created_at desc limit 1`,
      [VENUE_A1],
    );
    expect(failedJob.status).toBe("failed");
    expect(failedJob.attempts).toBe(1);
    expect(failedJob.last_error).toBe("lightspeed_unavailable");
    expect(new Date(failedJob.next_attempt_at).getTime()).toBeGreaterThan(
      new Date(failedJob.created_at).getTime(),
    );
    const warning = await statusManager(manager);
    expect(warning.state).toBe("warning");
    expect(warning.errors).toEqual([
      expect.objectContaining({
        id: failedJob.id,
        jobType: "order_inject",
        status: "failed",
        lastError: "lightspeed_unavailable",
      }),
    ]);
    expect(warning.lastError).toBe("lightspeed_unavailable");
    expect(warning.mappings.check).toBe(0);
    const noMappings = await rows(
      `select id from integration_entity_map where venue_id = $1 and entity_type in ('order','check')`,
      [VENUE_A1],
    );
    expect(noMappings).toEqual([]);

    // Drive retries to the dead-letter queue with exponential backoff bookkeeping.
    let previousDelay = 0;
    for (let attempt = 2; attempt <= 6; attempt += 1) {
      await pool.query(
        `update integration_job set next_attempt_at = now() - interval '1 second' where id = $1`,
        [failedJob.id],
      );
      const processed = await call("POST", integrationUrl("/sync"), {
        token: manager,
        payload: { scopes: ["jobs"] },
      });
      expect(processed.statusCode, processed.body).toBe(200);
      const [job] = await rows(
        `select id, status, attempts, last_error, next_attempt_at, created_at
         from integration_job where id = $1`,
        [failedJob.id],
      );
      expect(job.attempts).toBe(attempt);
      expect(job.last_error).toBe("lightspeed_unavailable");
      if (attempt < 6) {
        expect(job.status).toBe("failed");
        const delay = new Date(job.next_attempt_at).getTime() - Date.now();
        expect(delay).toBeGreaterThan(0);
        expect(delay).toBeGreaterThan(previousDelay);
        previousDelay = delay;
      } else {
        expect(job.status).toBe("dlq");
      }
    }
    const dlqAudit = await rows(
      `select entity_id, after from audit_event
       where venue_id = $1 and action = 'integration.lightspeed.job_dlq' and entity_id = $2`,
      [VENUE_A1, failedJob.id],
    );
    expect(dlqAudit).toHaveLength(1);
    expect(dlqAudit[0].after).toMatchObject({
      provider: "lightspeed",
      jobType: "order_inject",
      attempts: 6,
      maxAttempts: 6,
      status: "dlq",
      lastError: "lightspeed_unavailable",
    });
    const dlqStatus = await statusManager(manager);
    expect(dlqStatus.errors[0]).toMatchObject({ id: failedJob.id, status: "dlq" });

    // Lightspeed recovers; manual retry succeeds and no order data was lost.
    await pool.query(`update integration_connection set credentials_ref = $2 where id = $1`, [
      connection.id,
      goodRef,
    ]);
    const retried = await call("POST", integrationUrl("/retry"), {
      token: manager,
      payload: { jobId: failedJob.id },
    });
    expect(retried.statusCode, retried.body).toBe(200);
    const retriedBody = retried.json();
    expect(retriedBody.state).toBe("connected");
    expect(retriedBody.errors).toEqual([]);
    const [recoveredJob] = await rows(
      `select status, attempts, last_error, external_ref, result from integration_job where id = $1`,
      [failedJob.id],
    );
    expect(recoveredJob.status).toBe("succeeded");
    expect(recoveredJob.attempts).toBe(1);
    expect(recoveredJob.last_error).toBeNull();
    expect(recoveredJob.external_ref).toMatch(/^ls_sbx_chk_/);
    expect(recoveredJob.result).toMatchObject({
      action: "created",
      externalId: recoveredJob.external_ref,
      checkId: sentBody.checkId,
    });
    const recoveredMapping = await rows(
      `select external_id from integration_entity_map
       where venue_id = $1 and entity_type = 'check' and local_id = $2`,
      [VENUE_A1, sentBody.checkId],
    );
    expect(recoveredMapping).toEqual([{ external_id: recoveredJob.external_ref }]);
    const recoveredExternal = await rows(
      `select status from external_order
       where venue_id = $1 and provider = 'lightspeed' and external_id = $2`,
      [VENUE_A1, recoveredJob.external_ref],
    );
    expect(recoveredExternal).toEqual([{ status: "injected" }]);
    const retryAudit = await rows(
      `select actor_id, after from audit_event
       where venue_id = $1 and action = 'integration.lightspeed.retried'`,
      [VENUE_A1],
    );
    expect(retryAudit.length).toBeGreaterThanOrEqual(1);
    expect(retryAudit.some((row) => row.actor_id === USER_IDS.managerA)).toBe(true);
    const [stillThere] = await rows(
      `select c.status as check_status, o.status as order_status
       from "order" o join "check" c on c.order_id = o.id
       where o.id = $1`,
      [sentBody.orderId],
    );
    expect(stillThere).toEqual({ check_status: "open", order_status: "open" });
  });

  it("AT-INT-12/BR-I-01 refreshes expired tokens silently and marks revoked tokens reauth_required until reconnect", async () => {
    const manager = await login(EMAILS.managerA, PASSWORDS.managerA);
    await connectManager(manager, "sandbox-refresh");
    const [beforeToken] = await rows(
      `select id, token_ciphertext, refreshed_at from integration_oauth_token
       where venue_id = $1 and provider = 'lightspeed'`,
      [VENUE_A1],
    );
    await pool.query(
      `update integration_oauth_token
       set access_expires_at = now() - interval '1 minute', refreshed_at = null
       where id = $1`,
      [beforeToken.id],
    );

    const refreshedSync = await call("POST", integrationUrl("/sync"), {
      token: manager,
      payload: { scopes: ["tables"] },
    });
    expect(refreshedSync.statusCode, refreshedSync.body).toBe(200);
    const refreshedBody = refreshedSync.json();
    expect(refreshedBody.state).toBe("connected");
    expect(refreshedBody.token.refreshedAt).toEqual(expect.any(String));
    expect(
      refreshedBody.jobs.some((job) => job.jobType === "tables_sync" && job.status === "succeeded"),
    ).toBe(true);
    const [afterToken] = await rows(
      `select token_ciphertext, refreshed_at, access_expires_at
       from integration_oauth_token where id = $1`,
      [beforeToken.id],
    );
    expect(afterToken.token_ciphertext).not.toBe(beforeToken.token_ciphertext);
    expect(afterToken.token_ciphertext).not.toContain("ls_sbx_at_");
    expect(afterToken.refreshed_at).not.toBeNull();
    expect(new Date(afterToken.access_expires_at).getTime()).toBeGreaterThan(Date.now());
    const refreshAudit = await rows(
      `select actor_id, after from audit_event
       where venue_id = $1 and action = 'integration.lightspeed.token_refreshed'`,
      [VENUE_A1],
    );
    expect(refreshAudit).toHaveLength(1);
    expect(refreshAudit[0].actor_id).toBe(USER_IDS.managerA);
    expect(JSON.stringify(refreshAudit[0].after)).not.toContain("ls_sbx_at_");
    expect(JSON.stringify(refreshAudit[0].after)).not.toContain("ls_sbx_rt_");

    // Reconnect with a sandbox grant whose refresh token is revoked; force expiry.
    const revokedConnect = await connectManager(manager, "revoked-grant-1");
    expect(revokedConnect.state).toBe("connected");
    await pool.query(
      `update integration_oauth_token
       set access_expires_at = now() - interval '1 minute'
       where venue_id = $1 and provider = 'lightspeed'`,
      [VENUE_A1],
    );
    const reauthAttempt = await call("POST", integrationUrl("/sync"), {
      token: manager,
      payload: { scopes: ["tables"] },
    });
    expect(reauthAttempt.statusCode, reauthAttempt.body).toBe(200);
    const reauthBody = reauthAttempt.json();
    expect(reauthBody).toMatchObject({
      state: "reauth_required",
      connected: false,
      reauthRequired: true,
      lastError: "reauth_required",
    });
    expect(reauthBody.errors[0]).toMatchObject({
      jobType: "tables_sync",
      status: "failed",
      lastError: "reauth_required",
    });
    const [reauthConnection] = await rows(
      `select status from integration_connection where venue_id = $1 and provider = 'lightspeed'`,
      [VENUE_A1],
    );
    expect(reauthConnection.status).toBe("reauth_required");
    const [revokedToken] = await rows(
      `select revoked_at from integration_oauth_token
       where venue_id = $1 and provider = 'lightspeed'`,
      [VENUE_A1],
    );
    expect(revokedToken.revoked_at).not.toBeNull();
    const reauthAudit = await rows(
      `select id from audit_event
       where venue_id = $1 and action = 'integration.lightspeed.reauth_required'`,
      [VENUE_A1],
    );
    expect(reauthAudit.length).toBeGreaterThanOrEqual(1);

    const blockedSync = await call("POST", integrationUrl("/sync"), {
      token: manager,
      payload: { scopes: ["tables"] },
    });
    expect(blockedSync.statusCode, blockedSync.body).toBe(409);
    expect(blockedSync.json().errors[0].code).toBe("reauth_required");
    const blockedRetry = await call("POST", integrationUrl("/retry"), {
      token: manager,
      payload: {},
    });
    expect(blockedRetry.statusCode, blockedRetry.body).toBe(409);
    expect(blockedRetry.json().errors[0].code).toBe("reauth_required");

    const reconnect = await call("POST", integrationUrl("/connect"), {
      token: manager,
      payload: { authorizationCode: "sandbox-reauth" },
    });
    expect(reconnect.statusCode, reconnect.body).toBe(200);
    expect(reconnect.json()).toMatchObject({
      state: "warning",
      connected: true,
      reauthRequired: false,
    });
    const retry = await call("POST", integrationUrl("/retry"), {
      token: manager,
      payload: {},
    });
    expect(retry.statusCode, retry.body).toBe(200);
    expect(retry.json().state).toBe("connected");
    expect(retry.json().errors).toEqual([]);
  });
});
