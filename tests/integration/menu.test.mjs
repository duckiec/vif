import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, loadRootEnv } from "../../apps/api/dist/index.js";
import { MenuEventsService } from "../../apps/api/dist/menus/menu-events.service.js";
import {
  createDb,
  createPool,
  defaultSeedBatches,
  resolveDatabaseConfig,
  runMigrations,
  runSeedBatches,
} from "../../packages/db/dist/index.js";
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

const ST_GRIL = "stn_menu_grill";
const ST_BAR = "stn_menu_bar";
const ST_CHAUD = "stn_menu_chaud";
const FLOOR_ID = "flr_menu_test";
const SECTION_ID = "sec_menu_test";
const TABLE_ID = "tbl_menu_test";

async function setupMenuFixture() {
  await pool.query(
    `insert into station (id, tenant_id, venue_id, name, sort_order)
     values
       ($1, $4, $5, 'grill', 1),
       ($2, $4, $5, 'bar', 2),
       ($3, $4, $5, 'chaud', 3)`,
    [ST_GRIL, ST_BAR, ST_CHAUD, TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into floor (id, tenant_id, venue_id, name, width, height, version, status, published_at)
     values ($1, $2, $3, 'Salle menu', 1200, 800, 1, 'published', now())`,
    [FLOOR_ID, TENANT_A, VENUE_A1],
  );
  await pool.query(
    `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
     values ($1, $2, $3, $4, 'A', 'Façade', 'amber', 1)`,
    [SECTION_ID, TENANT_A, VENUE_A1, FLOOR_ID],
  );
  await pool.query(
    `insert into "table"
       (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h,
        joinable, accessible, status)
     values ($1, $2, $3, $4, $5, 'D01', 4, 'square', 60, 60, 112, 80, false, false, 'available')`,
    [TABLE_ID, TENANT_A, VENUE_A1, FLOOR_ID, SECTION_ID],
  );
}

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

async function loginToken(email, password) {
  const response = await call("POST", "/v1/auth/login", { payload: { email, password } });
  expect(response.statusCode, response.body).toBe(200);
  return response.json().token;
}

async function rows(sql, values = []) {
  return (await pool.query(sql, values)).rows;
}

const menusUrl = `/v1/venues/${VENUE_A1}/menus`;

async function createDraft(token, name) {
  const response = await call("POST", menusUrl, { token, payload: { name } });
  expect(response.statusCode, response.body).toBe(201);
  return response.json();
}

function toTreeItem(item, overrides = {}) {
  const result = {
    ...(item.id ? { id: item.id } : {}),
    nameFr: item.nameFr ?? "",
    nameEn: item.nameEn ?? "",
    descriptionFr: item.descriptionFr ?? "",
    descriptionEn: item.descriptionEn ?? "",
    priceCents: item.priceCents ?? 0,
    costCents: item.costCents ?? 0,
    taxClass: item.taxClass ?? "prepared_food",
    allergens: item.allergens ?? [],
    dietary: item.dietary ?? [],
    available: item.available ?? true,
    stationId: item.stationId ?? null,
    dayparts: item.dayparts ?? [],
    channels: item.channels ?? [],
    channelPrices: item.channelPrices ?? {},
    image: item.image ?? null,
    archived: item.archived ?? false,
    sortOrder: item.sortOrder,
    kind: item.kind ?? "food",
    modifierGroups: (item.modifierGroups ?? []).map((group) => ({
      ...(group.id ? { id: group.id } : {}),
      nameFr: group.nameFr,
      nameEn: group.nameEn,
      min: group.min,
      max: group.max,
      required: group.required,
      sortOrder: group.sortOrder,
      options: group.options.map((option) => ({
        ...(option.id ? { id: option.id } : {}),
        nameFr: option.nameFr,
        nameEn: option.nameEn,
        priceDeltaCents: option.priceDeltaCents,
        allergens: option.allergens ?? [],
        sortOrder: option.sortOrder,
      })),
    })),
    ...overrides,
  };
  if (result.image === null) {
    delete result.image;
  }
  if (result.channelPrices && Object.keys(result.channelPrices).length === 0) {
    delete result.channelPrices;
  }
  return result;
}

function toTreePayload(tree, categories) {
  return {
    name: tree.name,
    categories: categories.map((category, categoryIndex) => ({
      ...(category.id ? { id: category.id } : {}),
      name: category.name,
      ...(category.nameEn !== undefined ? { nameEn: category.nameEn } : {}),
      sortOrder: category.sortOrder ?? categoryIndex + 1,
      items: category.items.map((item) => toTreeItem(item)),
    })),
  };
}

beforeAll(async () => {
  await runMigrations(appDb);
  await runSeedBatches({ db: appDb, pool }, defaultSeedBatches);
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

beforeEach(async () => {
  await installFixtures(pool);
  await setupMenuFixture();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("menu builder and allergens API (STEP-012, requires `pnpm dev:infra`)", () => {
  it("enforces auth, venue access, and edit_publish_menu RBAC; creates/lists menus and detects duplicate names", async () => {
    const anonymous = await call("GET", menusUrl);
    expect(anonymous.statusCode).toBe(401);

    const ownerA = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const hostA = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const ownerB = await loginToken(EMAILS.ownerB, PASSWORDS.ownerB);

    const publicList = await call("GET", menusUrl, { token: hostA });
    expect(publicList.statusCode, publicList.body).toBe(200);
    expect(publicList.json()).toMatchObject({
      venue: { id: VENUE_A1, name: "Test Venue A1", slug: "test-venue-a1" },
      menus: [],
    });
    const hostDrafts = await call("GET", `${menusUrl}?includeDrafts=1`, { token: hostA });
    expect(hostDrafts.statusCode, hostDrafts.body).toBe(403);

    const created = await createDraft(ownerA, "Dîner test");
    expect(created).toMatchObject({
      name: "Dîner test",
      locale: "fr-CA",
      version: 1,
      status: "draft",
      categories: [],
      summary: { categories: 0, items: 0, archivedItems: 0, foodItems: 0 },
    });
    expect(created.validation.ready).toBe(false);

    const duplicate = await call("POST", menusUrl, {
      token: ownerA,
      payload: { name: "Dîner test" },
    });
    expect(duplicate.statusCode, duplicate.body).toBe(409);
    expect(duplicate.json()).toMatchObject({
      code: "conflict",
      errors: [expect.objectContaining({ field: "name", code: "menu_name_exists" })],
    });

    const publishedOnly = await call("GET", menusUrl, { token: hostA });
    expect(publishedOnly.statusCode, publishedOnly.body).toBe(200);
    expect(publishedOnly.json().menus).toEqual([]);
    const allDrafts = await call("GET", `${menusUrl}?includeDrafts=1`, { token: ownerA });
    expect(allDrafts.statusCode, allDrafts.body).toBe(200);
    expect(allDrafts.json().menus.map((menu) => menu.id)).toEqual([created.id]);

    const hostReadDraft = await call("GET", `${menusUrl}/${created.id}`, { token: hostA });
    expect(hostReadDraft.statusCode, hostReadDraft.body).toBe(403);
    const hostCreate = await call("POST", menusUrl, {
      token: hostA,
      payload: { name: "Refusé" },
    });
    expect(hostCreate.statusCode, hostCreate.body).toBe(403);
    const hostPut = await call("PUT", `${menusUrl}/${created.id}`, {
      token: hostA,
      payload: { categories: [] },
    });
    expect(hostPut.statusCode, hostPut.body).toBe(403);
    const hostPublish = await call("POST", `${menusUrl}/${created.id}/publish`, { token: hostA });
    expect(hostPublish.statusCode, hostPublish.body).toBe(403);

    expect((await call("GET", menusUrl, { token: ownerB })).statusCode).toBe(403);
    expect((await call("GET", `/v1/venues/${VENUE_B1}/menus`, { token: ownerA })).statusCode).toBe(
      403,
    );
    const tenantBList = await call("GET", `/v1/venues/${VENUE_B1}/menus`, { token: ownerB });
    expect(tenantBList.statusCode, tenantBList.body).toBe(200);
    expect(tenantBList.json().menus).toEqual([]);
  });

  it("supports category/item/modifier CRUD, validation rules, tree save persistence, and archive-not-delete history", async () => {
    const ownerA = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const menu = await createDraft(ownerA, "Carte CRUD");

    const catResponse = await call("POST", `${menusUrl}/${menu.id}/categories`, {
      token: ownerA,
      payload: { name: "Entrées", nameEn: "Starters", sortOrder: 1 },
    });
    expect(catResponse.statusCode, catResponse.body).toBe(201);
    const category = catResponse.json().category;
    expect(category).toMatchObject({ name: "Entrées", name_en: "Starters", sort_order: 1 });

    const renamed = await call("PATCH", `${menusUrl}/${menu.id}/categories/${category.id}`, {
      token: ownerA,
      payload: { nameEn: "Appetizers" },
    });
    expect(renamed.statusCode, renamed.body).toBe(200);
    expect(renamed.json().category.name_en).toBe("Appetizers");

    const tempCat = await call("POST", `${menusUrl}/${menu.id}/categories`, {
      token: ownerA,
      payload: { name: "Temporaire" },
    });
    const deletedCat = await call(
      "DELETE",
      `${menusUrl}/${menu.id}/categories/${tempCat.json().category.id}`,
      { token: ownerA },
    );
    expect(deletedCat.statusCode, deletedCat.body).toBe(200);
    expect(deletedCat.json()).toMatchObject({ deleted: true });

    const itemResponse = await call("POST", `${menusUrl}/${menu.id}/items`, {
      token: ownerA,
      payload: {
        categoryId: category.id,
        nameFr: "Tartare de bœuf",
        nameEn: "Beef tartare",
        descriptionFr: "Câpres et jaune d’œuf.",
        descriptionEn: "Capers and egg yolk.",
        priceCents: 2100,
        costCents: 500,
        taxClass: "prepared_food",
        allergens: [" eggs ", "mustard", "eggs"],
        dietary: ["gluten_free"],
        stationId: ST_GRIL,
        dayparts: ["dinner"],
        channels: ["dine_in", "qr"],
        channelPrices: { qr: 2300 },
        image: {
          url: "https://example.test/tartare.jpg",
          altFr: "Tartare",
          altEn: "Tartare",
          bytes: 120_000,
          width: 400,
          height: 300,
        },
      },
    });
    expect(itemResponse.statusCode, itemResponse.body).toBe(201);
    const item = itemResponse.json().item;
    expect(item).toMatchObject({
      id: expect.stringMatching(/^itm_/),
      nameFr: "Tartare de bœuf",
      nameEn: "Beef tartare",
      priceCents: 2100,
      costCents: 500,
      taxClass: "prepared_food",
      allergens: ["eggs", "mustard"],
      dietary: ["gluten_free"],
      stationId: ST_GRIL,
      stationName: "grill",
      dayparts: ["dinner"],
      channels: ["dine_in", "qr"],
      channelPrices: { qr: 2300 },
      kind: "food",
      archived: false,
      marginCents: 1600,
      foodCostBps: 2381,
    });
    expect(item.image).toMatchObject({ url: "https://example.test/tartare.jpg", bytes: 120_000 });

    const patched = await call("PATCH", `${menusUrl}/${menu.id}/items/${item.id}`, {
      token: ownerA,
      payload: {
        nameFr: "Tartare de bœuf classique",
        priceCents: 2200,
        channels: ["qr"],
        image: null,
      },
    });
    expect(patched.statusCode, patched.body).toBe(200);
    expect(patched.json().item).toMatchObject({
      nameFr: "Tartare de bœuf classique",
      priceCents: 2200,
      costCents: 500,
      channels: ["qr"],
      channelPrices: { qr: 2300 },
      image: null,
      marginCents: 1700,
    });

    const groupResponse = await call(
      "POST",
      `${menusUrl}/${menu.id}/items/${item.id}/modifier-groups`,
      {
        token: ownerA,
        payload: {
          nameFr: "Cuisson",
          nameEn: "Doneness",
          min: 1,
          max: 2,
          required: true,
        },
      },
    );
    expect(groupResponse.statusCode, groupResponse.body).toBe(201);
    const group = groupResponse.json().modifierGroup;
    expect(group).toMatchObject({ nameFr: "Cuisson", min: 1, max: 2, required: true });

    const invalidGroup = await call(
      "POST",
      `${menusUrl}/${menu.id}/items/${item.id}/modifier-groups`,
      {
        token: ownerA,
        payload: { nameFr: "Invalide", nameEn: "Invalid", min: 3, max: 2, required: true },
      },
    );
    expect(invalidGroup.statusCode, invalidGroup.body).toBe(422);
    expect(invalidGroup.json().errors[0]).toMatchObject({
      field: "modifierGroup.max",
      code: "modifier_max_below_min",
    });

    const optionIds = [];
    for (const [index, option] of [
      { nameFr: "Saignant", nameEn: "Rare", priceDeltaCents: 0 },
      { nameFr: "Mi-saignant", nameEn: "Medium rare", priceDeltaCents: 0 },
      { nameFr: "Bien cuit", nameEn: "Well done", priceDeltaCents: 0 },
    ].entries()) {
      const optionResponse = await call(
        "POST",
        `${menusUrl}/${menu.id}/modifier-groups/${group.id}/options`,
        {
          token: ownerA,
          payload: { ...option, allergens: index === 2 ? ["milk"] : [] },
        },
      );
      expect(optionResponse.statusCode, optionResponse.body).toBe(201);
      optionIds.push(optionResponse.json().modifierOption.id);
    }

    const requiredMin = await call("PATCH", `${menusUrl}/${menu.id}/modifier-groups/${group.id}`, {
      token: ownerA,
      payload: { required: true, min: 0 },
    });
    expect(requiredMin.statusCode, requiredMin.body).toBe(422);
    expect(requiredMin.json().errors[0]).toMatchObject({
      field: "modifierGroup.min",
      code: "modifier_required_min",
    });

    const firstDelete = await call(
      "DELETE",
      `${menusUrl}/${menu.id}/modifier-options/${optionIds[0]}`,
      { token: ownerA },
    );
    expect(firstDelete.statusCode, firstDelete.body).toBe(200);
    const secondDelete = await call(
      "DELETE",
      `${menusUrl}/${menu.id}/modifier-options/${optionIds[1]}`,
      { token: ownerA },
    );
    expect(secondDelete.statusCode, secondDelete.body).toBe(200);
    const belowMin = await call(
      "DELETE",
      `${menusUrl}/${menu.id}/modifier-options/${optionIds[2]}`,
      { token: ownerA },
    );
    expect(belowMin.statusCode, belowMin.body).toBe(422);
    expect(belowMin.json().errors[0]).toMatchObject({
      field: "options",
      code: "modifier_options_below_min",
    });

    const nonEmptyCategory = await call(
      "DELETE",
      `${menusUrl}/${menu.id}/categories/${category.id}`,
      { token: ownerA },
    );
    expect(nonEmptyCategory.statusCode, nonEmptyCategory.body).toBe(409);
    expect(nonEmptyCategory.json().errors[0].code).toBe("category_not_empty");

    // GET + PUT full tree save: preserve existing IDs, generate new IDs, and reload draft.
    const treeResponse = await call("GET", `${menusUrl}/${menu.id}`, { token: ownerA });
    expect(treeResponse.statusCode, treeResponse.body).toBe(200);
    const tree = treeResponse.json();
    expect(tree.summary).toMatchObject({ categories: 1, items: 1, archivedItems: 0, foodItems: 1 });
    expect(tree.validation.ready).toBe(true);
    const payload = toTreePayload(tree, [
      {
        ...tree.categories[0],
        items: tree.categories[0].items,
      },
      {
        name: "Desserts",
        nameEn: "Desserts",
        sortOrder: 2,
        items: [
          {
            nameFr: "Gâteau au chocolat",
            nameEn: "Chocolate cake",
            descriptionFr: "Chocolat noir.",
            descriptionEn: "Dark chocolate.",
            priceCents: 1300,
            costCents: 400,
            taxClass: "prepared_food",
            allergens: ["wheat", "milk", "eggs"],
            dietary: [],
            stationId: ST_CHAUD,
            dayparts: ["dinner"],
            channels: ["dine_in", "qr"],
            kind: "food",
            modifierGroups: [],
          },
        ],
      },
    ]);
    const saved = await call("PUT", `${menusUrl}/${menu.id}`, { token: ownerA, payload });
    expect(saved.statusCode, saved.body).toBe(200);
    const savedTree = saved.json();
    expect(savedTree.summary).toMatchObject({ categories: 2, items: 2, archivedItems: 0 });
    expect(savedTree.categories[0].items[0].id).toBe(item.id);
    const cake = savedTree.categories[1].items[0];
    expect(cake.id).toMatch(/^itm_/);
    expect(cake).toMatchObject({
      nameFr: "Gâteau au chocolat",
      priceCents: 1300,
      costCents: 400,
      stationName: "chaud",
    });

    const reload = await call("GET", `${menusUrl}/${menu.id}`, { token: ownerA });
    expect(reload.statusCode, reload.body).toBe(200);
    expect(reload.json().categories[1].items[0]).toMatchObject({
      id: cake.id,
      nameFr: "Gâteau au chocolat",
      priceCents: 1300,
    });

    // AT-MENU-04: an item referenced by an order is archived, never hard-deleted, and history renders.
    await pool.query(
      `insert into table_session
         (id, tenant_id, venue_id, table_id, covers, status, opened_at, closed_at)
       values ('tss_menu_hist', $1, $2, $3, 2, 'closed', now(), now())`,
      [TENANT_A, VENUE_A1, TABLE_ID],
    );
    await pool.query(
      `insert into "order"
         (id, tenant_id, venue_id, table_session_id, status, channel, opened_at, closed_at)
       values ('ord_menu_hist', $1, $2, 'tss_menu_hist', 'closed', 'dine_in', now(), now())`,
      [TENANT_A, VENUE_A1],
    );
    await pool.query(
      `insert into order_item
         (id, tenant_id, venue_id, order_id, menu_item_id, seat, course, qty, status, price_cents)
       values ('oit_menu_hist', $1, $2, 'ord_menu_hist', $3, 1, 'main', 1, 'bumped', 2200)`,
      [TENANT_A, VENUE_A1, item.id],
    );
    const archived = await call("DELETE", `${menusUrl}/${menu.id}/items/${item.id}`, {
      token: ownerA,
    });
    expect(archived.statusCode, archived.body).toBe(200);
    expect(archived.json()).toMatchObject({
      archived: true,
      item: { id: item.id, archived: true },
    });
    const [itemRow] = await rows(
      "select id, name_fr, price_cents, deleted_at from menu_item where id = $1",
      [item.id],
    );
    expect(itemRow).toMatchObject({ id: item.id, name_fr: "Tartare de bœuf classique" });
    expect(itemRow.deleted_at).not.toBeNull();
    const history = await rows(
      `select oi.price_cents, mi.name_fr
       from order_item oi join menu_item mi on mi.id = oi.menu_item_id
       where oi.id = 'oit_menu_hist'`,
    );
    expect(history[0]).toMatchObject({ price_cents: 2200, name_fr: "Tartare de bœuf classique" });
    const audit = await rows(
      "select after from audit_event where action = 'menu.item_archived' and entity_id = $1",
      [menu.id],
    );
    expect(audit).toHaveLength(1);
    expect(audit[0].after).toMatchObject({
      itemId: item.id,
      archived: true,
      orderReferences: 1,
      hardDeleted: false,
    });
  });

  it("AT-MENU-01 blocks publish with field-linked FR/EN, price, tax class, and station errors", async () => {
    const ownerA = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const menu = await createDraft(ownerA, "Dîner v2 invalide");
    const invalidPayload = {
      categories: [
        {
          name: "Entrées",
          nameEn: "",
          sortOrder: 1,
          items: [
            {
              nameFr: "",
              nameEn: "",
              descriptionFr: "",
              descriptionEn: "",
              priceCents: 0,
              costCents: 500,
              taxClass: "",
              allergens: ["milk"],
              dietary: [],
              stationId: null,
              modifierGroups: [],
            },
          ],
        },
      ],
    };
    const saved = await call("PUT", `${menusUrl}/${menu.id}`, {
      token: ownerA,
      payload: invalidPayload,
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const invalidTree = saved.json();
    const invalidItem = invalidTree.categories[0].items[0];
    expect(invalidTree.validation.ready).toBe(false);

    const publish = await call("POST", `${menusUrl}/${menu.id}/publish`, { token: ownerA });
    expect(publish.statusCode, publish.body).toBe(422);
    const body = publish.json();
    expect(body.code).toBe("validation");
    const pairs = body.errors.map((entry) => `${entry.field}:${entry.code}`);
    expect(
      body.errors.some(
        (entry) =>
          entry.field.startsWith("categories[") &&
          entry.field.endsWith("].nameEn") &&
          entry.code === "category_name_en_required",
      ),
    ).toBe(true);
    expect(pairs).toEqual(
      expect.arrayContaining([
        `items[${invalidItem.id}].nameFr:item_name_fr_required`,
        `items[${invalidItem.id}].nameEn:item_name_en_required`,
        `items[${invalidItem.id}].priceCents:item_price_positive`,
        `items[${invalidItem.id}].taxClass:item_tax_class_required`,
        `items[${invalidItem.id}].stationId:item_station_required`,
      ]),
    );
    const [row] = await rows("select status, published_at from menu where id = $1", [menu.id]);
    expect(row).toEqual({ status: "draft", published_at: null });
  });

  it("AT-MENU-02/03/12 publishes immutable versions, emits menu.published + sync_outbox, clones v2 drafts, and preserves sent-order prices", async () => {
    const ownerA = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const menu = await createDraft(ownerA, "Dîner publié");
    const validPayload = {
      categories: [
        {
          name: "Plats principaux",
          nameEn: "Mains",
          sortOrder: 1,
          items: [
            {
              nameFr: "Saumon grillé",
              nameEn: "Grilled salmon",
              descriptionFr: "Légumes de saison.",
              descriptionEn: "Seasonal vegetables.",
              priceCents: 3400,
              costCents: 1100,
              taxClass: "prepared_food",
              allergens: ["fish"],
              dietary: ["gluten_free"],
              stationId: ST_GRIL,
              dayparts: ["dinner"],
              channels: ["dine_in", "qr"],
              kind: "food",
              modifierGroups: [
                {
                  nameFr: "Cuisson",
                  nameEn: "Doneness",
                  min: 1,
                  max: 2,
                  required: true,
                  options: [
                    { nameFr: "Mi-cuit", nameEn: "Medium rare", priceDeltaCents: 0, allergens: [] },
                    { nameFr: "Bien cuit", nameEn: "Well done", priceDeltaCents: 0, allergens: [] },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const saved = await call("PUT", `${menusUrl}/${menu.id}`, {
      token: ownerA,
      payload: validPayload,
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const draftTree = saved.json();
    const v1Item = draftTree.categories[0].items[0];

    const eventsService = app.get(MenuEventsService);
    const received = [];
    const unsubscribe = eventsService.subscribe(VENUE_A1, (event) => received.push(event));
    const publish = await call("POST", `${menusUrl}/${menu.id}/publish`, { token: ownerA });
    unsubscribe();
    expect(publish.statusCode, publish.body).toBe(200);
    const v1 = publish.json();
    expect(v1).toMatchObject({
      id: menu.id,
      version: 1,
      status: "published",
      validation: { ready: true },
    });
    expect(v1.publishedAt).toEqual(expect.any(String));
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      type: "menu.published",
      venueId: VENUE_A1,
      menuId: menu.id,
      name: "Dîner publié",
      version: 1,
    });

    const publishedAudit = await rows(
      "select actor_id, before, after from audit_event where action = 'menu.published' and entity_id = $1",
      [menu.id],
    );
    expect(publishedAudit).toHaveLength(1);
    expect(publishedAudit[0]).toMatchObject({
      actor_id: USER_IDS.ownerA,
      before: { status: "draft", version: 1 },
      after: expect.objectContaining({
        menuId: menu.id,
        status: "published",
        version: 1,
        categories: 1,
        items: 1,
        foodItems: 1,
      }),
    });
    const outbox = await rows(
      "select event_type, aggregate_id, payload, status from sync_outbox where venue_id = $1 and event_type = 'menu.published'",
      [VENUE_A1],
    );
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({
      event_type: "menu.published",
      aggregate_id: menu.id,
      status: "pending",
      payload: expect.objectContaining({ type: "menu.published", menuId: menu.id, version: 1 }),
    });

    // Published versions are immutable and cannot be mutated, edited, deleted, or published twice.
    expect(
      (
        await call("PUT", `${menusUrl}/${menu.id}`, {
          token: ownerA,
          payload: validPayload,
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await call("PATCH", `${menusUrl}/${menu.id}/items/${v1Item.id}`, {
          token: ownerA,
          payload: { priceCents: 3600 },
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (await call("DELETE", `${menusUrl}/${menu.id}/items/${v1Item.id}`, { token: ownerA }))
        .statusCode,
    ).toBe(409);
    const republish = await call("POST", `${menusUrl}/${menu.id}/publish`, { token: ownerA });
    expect(republish.statusCode, republish.body).toBe(409);
    expect(republish.json().code).toBe("conflict");

    // Sent order keeps original v1 price when v2 changes the price and publishes.
    await pool.query(
      `insert into table_session
         (id, tenant_id, venue_id, table_id, covers, status, opened_at, closed_at)
       values ('tss_menu_price', $1, $2, $3, 2, 'closed', now(), now())`,
      [TENANT_A, VENUE_A1, TABLE_ID],
    );
    await pool.query(
      `insert into "order"
         (id, tenant_id, venue_id, table_session_id, status, channel, opened_at, closed_at)
       values ('ord_menu_price', $1, $2, 'tss_menu_price', 'closed', 'dine_in', now(), now())`,
      [TENANT_A, VENUE_A1],
    );
    await pool.query(
      `insert into order_item
         (id, tenant_id, venue_id, order_id, menu_item_id, seat, course, qty, status, price_cents)
       values ('oit_menu_price', $1, $2, 'ord_menu_price', $3, 1, 'main', 1, 'sent', 3400)`,
      [TENANT_A, VENUE_A1, v1Item.id],
    );

    const draftResponse = await call("POST", `${menusUrl}/${menu.id}/draft`, { token: ownerA });
    expect(draftResponse.statusCode, draftResponse.body).toBe(200);
    const draftV2 = draftResponse.json();
    expect(draftV2).toMatchObject({
      id: expect.not.stringMatching(menu.id),
      name: "Dîner publié",
      version: 2,
      status: "draft",
    });
    expect(draftV2.categories[0].items[0].id).not.toBe(v1Item.id);
    const v2ItemId = draftV2.categories[0].items[0].id;
    const v2Payload = toTreePayload(draftV2, [
      {
        ...draftV2.categories[0],
        items: draftV2.categories[0].items.map((item) =>
          item.id === v2ItemId
            ? toTreeItem(item, {
                priceCents: 3600,
                costCents: 1200,
              })
            : toTreeItem(item),
        ),
      },
    ]);
    const savedV2 = await call("PUT", `${menusUrl}/${draftV2.id}`, {
      token: ownerA,
      payload: v2Payload,
    });
    expect(savedV2.statusCode, savedV2.body).toBe(200);
    expect(savedV2.json().categories[0].items[0].priceCents).toBe(3600);
    const publishV2 = await call("POST", `${menusUrl}/${draftV2.id}/publish`, { token: ownerA });
    expect(publishV2.statusCode, publishV2.body).toBe(200);
    expect(publishV2.json()).toMatchObject({
      id: draftV2.id,
      version: 2,
      status: "published",
    });
    const publishedList = await call("GET", menusUrl, { token: ownerA });
    expect(publishedList.statusCode, publishedList.body).toBe(200);
    const menuSummaries = publishedList
      .json()
      .menus.filter((entry) => entry.name === "Dîner publié");
    expect(menuSummaries).toHaveLength(1);
    expect(menuSummaries[0]).toMatchObject({ id: draftV2.id, version: 2, status: "published" });

    const [oldOrderItem] = await rows(
      "select price_cents, menu_item_id from order_item where id = 'oit_menu_price'",
    );
    expect(oldOrderItem).toEqual({ price_cents: 3400, menu_item_id: v1Item.id });
    const [v1ItemRow] = await rows("select price_cents from menu_item where id = $1", [v1Item.id]);
    expect(v1ItemRow.price_cents).toBe(3400);
    const publicMenu = await call("GET", "/v1/public/venues/test-venue-a1/menu?locale=fr-CA");
    expect(publicMenu.statusCode, publicMenu.body).toBe(200);
    const publicV2 = publicMenu.json().menus.find((entry) => entry.name === "Dîner publié");
    expect(publicV2.categories[0].items[0]).toMatchObject({
      nameFr: "Saumon grillé",
      priceCents: 3600,
    });
    const auditV2 = await rows(
      "select after from audit_event where action = 'menu.published' and entity_id = $1",
      [draftV2.id],
    );
    expect(auditV2).toHaveLength(1);
    expect(auditV2[0].after).toMatchObject({ version: 2, status: "published" });
  });

  it("AT-MENU-07/08/09/10 serves public QR data with channel prices, 86 sold-out overlay, archived hidden items, and allergen sheet JSON/CSV", async () => {
    const ownerA = await loginToken(EMAILS.ownerA, PASSWORDS.ownerA);
    const hostA = await loginToken(EMAILS.hostA, PASSWORDS.hostA);
    const menu = await createDraft(ownerA, "Carte QR");
    const payload = {
      categories: [
        {
          name: "Entrées",
          nameEn: "Starters",
          sortOrder: 1,
          items: [
            {
              nameFr: "Tartare de bœuf",
              nameEn: "Beef tartare",
              descriptionFr: "Câpres et jaune d’œuf.",
              descriptionEn: "Capers and egg yolk.",
              priceCents: 2100,
              costCents: 500,
              taxClass: "prepared_food",
              allergens: ["eggs", "mustard"],
              dietary: ["gluten_free"],
              stationId: ST_GRIL,
              dayparts: ["dinner"],
              channels: ["dine_in", "qr"],
              channelPrices: { qr: 2300 },
              kind: "food",
              modifierGroups: [],
            },
            {
              nameFr: "Soupe du jour",
              nameEn: "Soup of the day",
              descriptionFr: "Selon le marché.",
              descriptionEn: "Market selection.",
              priceCents: 1200,
              costCents: 350,
              taxClass: "prepared_food",
              allergens: ["varies"],
              dietary: [],
              stationId: ST_CHAUD,
              dayparts: ["dinner"],
              channels: ["dine_in", "qr"],
              kind: "food",
              modifierGroups: [],
            },
            {
              nameFr: "Plat mystère",
              nameEn: "Mystery dish",
              descriptionFr: "Sans allergène déclaré.",
              descriptionEn: "No allergen declared.",
              priceCents: 1800,
              costCents: 450,
              taxClass: "prepared_food",
              allergens: [],
              dietary: [],
              stationId: ST_CHAUD,
              dayparts: ["dinner"],
              channels: ["dine_in"],
              kind: "food",
              modifierGroups: [],
            },
          ],
        },
      ],
    };
    const saved = await call("PUT", `${menusUrl}/${menu.id}`, { token: ownerA, payload });
    expect(saved.statusCode, saved.body).toBe(200);
    const tree = saved.json();
    const [tartare, soup, mystery] = tree.categories[0].items;
    const publish = await call("POST", `${menusUrl}/${menu.id}/publish`, { token: ownerA });
    expect(publish.statusCode, publish.body).toBe(200);

    const publicQr = await call(
      "GET",
      "/v1/public/venues/test-venue-a1/menu?locale=fr-CA&channel=qr&daypart=dinner",
    );
    expect(publicQr.statusCode, publicQr.body).toBe(200);
    const qrBody = publicQr.json();
    expect(qrBody).toMatchObject({
      venue: { id: VENUE_A1, name: "Test Venue A1", slug: "test-venue-a1" },
      locale: "fr-CA",
      channel: "qr",
    });
    const qrMenu = qrBody.menus.find((entry) => entry.name === "Carte QR");
    expect(qrMenu.categories).toHaveLength(1);
    const qrItems = qrMenu.categories[0].items;
    expect(qrItems.map((entry) => entry.id)).toEqual([tartare.id, soup.id]);
    expect(qrItems[0]).toMatchObject({
      nameFr: "Tartare de bœuf",
      nameEn: "Beef tartare",
      priceCents: 2300,
      basePriceCents: 2100,
      available: true,
      soldOut: false,
      allergens: ["eggs", "mustard"],
    });
    expect(qrItems[1]).toMatchObject({ allergens: ["varies"] });

    // 86 overlay: active item_86 marks the item sold out in QR without changing the menu.
    await pool.query(
      `insert into item_86 (id, tenant_id, venue_id, menu_item_id, reason, actor_id)
       values ('i86_menu_test', $1, $2, $3, 'Rupture', $4)`,
      [TENANT_A, VENUE_A1, tartare.id, USER_IDS.hostA],
    );
    const soldOutResponse = await call(
      "GET",
      "/v1/public/venues/test-venue-a1/menu?channel=qr&daypart=dinner",
    );
    const soldOutItem = soldOutResponse
      .json()
      .menus[0].categories[0].items.find((entry) => entry.id === tartare.id);
    expect(soldOutItem).toMatchObject({ available: false, soldOut: true, priceCents: 2300 });
    await pool.query("update item_86 set ended_at = now() where id = 'i86_menu_test'");

    const dineIn = await call(
      "GET",
      "/v1/public/venues/test-venue-a1/menu?channel=dine_in&daypart=dinner",
    );
    const dineInItem = dineIn
      .json()
      .menus[0].categories[0].items.find((entry) => entry.id === tartare.id);
    expect(dineInItem).toMatchObject({ priceCents: 2100, available: true });

    // Allergen matrix and printable CSV include all 14 columns, varies and missing-data tracking.
    expect(qrBody.allergenMatrix.allergens).toHaveLength(14);
    expect(qrBody.allergenMatrix.variesCount).toBe(1);
    expect(qrBody.allergenMatrix.missingDataIds).toEqual([mystery.id]);
    const matrix = await call("GET", `${menusUrl}/allergen-sheet`, { token: hostA });
    expect(matrix.statusCode, matrix.body).toBe(200);
    const matrixBody = matrix.json();
    expect(matrixBody.matrix.allergens).toHaveLength(14);
    expect(matrixBody.matrix.rows).toHaveLength(3);
    expect(matrixBody.matrix.variesCount).toBe(1);
    expect(matrixBody.matrix.missingDataIds).toEqual([mystery.id]);

    const csv = await call("GET", `${menusUrl}/allergen-sheet?format=csv`, { token: hostA });
    expect(csv.statusCode, csv.body).toBe(200);
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.headers["content-disposition"]).toContain("vif-allergens-");
    const lines = csv.body.split("\n");
    expect(lines[0]).toContain("item_fr,item_en,category_fr,category_en");
    expect(lines[0]).toContain(
      "peanut,tree_nuts,milk,eggs,fish,crustaceans,molluscs,soy,wheat,sesame,mustard,sulphites,celery,lupin",
    );
    expect(lines[0]).toContain("varies,custom_allergens,allergen_data");
    const header = lines[0].split(",");
    const tartareRow = lines.find((line) => line.includes("Tartare de bœuf")).split(",");
    const soupRow = lines.find((line) => line.includes("Soupe du jour")).split(",");
    expect(tartareRow[header.indexOf("eggs")]).toBe("x");
    expect(tartareRow[header.indexOf("mustard")]).toBe("x");
    expect(tartareRow[header.indexOf("milk")]).toBe("");
    expect(soupRow[header.indexOf("varies")]).toBe("x");
    expect(soupRow.at(-1)).toBe("yes");

    const notFound = await call("GET", "/v1/public/venues/unknown-venue/menu");
    expect(notFound.statusCode).toBe(404);
    const anonymousSheet = await call("GET", `${menusUrl}/allergen-sheet`);
    expect(anonymousSheet.statusCode).toBe(401);
  });

  it("AT-MENU-07/11 renders the seeded Maison Orme QR menu with 40 food items, 2 varies, 80 wines, 5 glass defaults, and sulphites", async () => {
    const response = await call("GET", "/v1/public/venues/maison-orme/menu?locale=fr-CA");
    expect(response.statusCode, response.body).toBe(200);
    const body = response.json();
    expect(body.venue).toMatchObject({ name: "Maison Orme", slug: "maison-orme" });
    expect(body.menus.map((menu) => menu.name).sort()).toEqual(["Boissons", "Brunch", "Dîner"]);
    const dinner = body.menus.find((menu) => menu.name === "Dîner");
    const salmon = dinner.categories
      .flatMap((category) => category.items)
      .find((item) => item.nameFr === "Saumon grillé");
    expect(salmon).toMatchObject({
      nameFr: "Saumon grillé",
      nameEn: "Grilled salmon",
      priceCents: 3400,
      allergens: ["fish"],
    });
    const drinks = body.menus.find((menu) => menu.name === "Boissons");
    const wineCategory = drinks.categories.find((category) => category.name === "Vin");
    expect(wineCategory.items).toHaveLength(80);
    expect(wineCategory.items.filter((item) => item.metadata.glassDefault === true)).toHaveLength(
      5,
    );
    expect(wineCategory.items.filter((item) => item.metadata.byGlass === true)).toHaveLength(32);
    expect(wineCategory.items.every((item) => item.allergens.includes("sulphites"))).toBe(true);
    expect(wineCategory.items.every((item) => item.metadata.glassCostCents === undefined)).toBe(
      true,
    );

    expect(body.allergenMatrix.allergens).toHaveLength(14);
    expect(body.allergenMatrix.rows).toHaveLength(40);
    expect(body.allergenMatrix.variesCount).toBe(2);
    const variesNames = body.allergenMatrix.rows
      .filter((row) => row.varies)
      .map((row) => row.nameFr)
      .sort();
    expect(variesNames).toEqual(["Sorbet du jour", "Soupe du jour"]);
  });
});
