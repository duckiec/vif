import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  allergenMatrixCsv,
  buildAllergenMatrix,
  contributionMarginCents,
  foodCostBps,
  type MenuImageInput,
  type MenuValidationInput,
  normalizeDietaryTags,
  normalizeMenuAllergens,
  resolveMenuItemPriceCents,
  validateMenuForPublish,
} from "@vif/domain";
import type { PoolClient } from "pg";
import { appendAudit } from "../audit/audit.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { DatabaseService } from "../database/database.service.js";
import { LightspeedService } from "../integrations/lightspeed.service.js";
import { ProblemException } from "../problem.js";
import { MenuEventsService, type MenuPublishedEvent } from "./menu-events.service.js";
import {
  type MenuAllergenSheetQuery,
  type MenuCategoryCreateInput,
  type MenuCategoryUpdateInput,
  type MenuCreateInput,
  type MenuItemCreateInput,
  type MenuItemUpdateInput,
  type MenuModifierGroupCreateInput,
  type MenuModifierGroupInput,
  type MenuModifierGroupUpdateInput,
  type MenuModifierOptionCreateInput,
  type MenuModifierOptionUpdateInput,
  type MenuTreeSaveInput,
  type PublicMenuQuery,
} from "./menus.js";

interface VenueRow {
  id: string;
  tenant_id: string;
  name: string;
  slug: string | null;
  address: string | null;
  timezone: string;
  currency: string;
}

interface MenuRow {
  id: string;
  tenant_id: string;
  venue_id: string;
  name: string;
  locale: string;
  version: number;
  status: string;
  published_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface CategoryRow {
  id: string;
  menu_id: string;
  name: string;
  name_en: string | null;
  sort_order: number;
}

interface ItemRow {
  id: string;
  category_id: string;
  name_fr: string;
  name_en: string;
  description_fr: string;
  description_en: string;
  price_cents: number;
  cost_cents: number;
  tax_class: string;
  allergens: unknown;
  dietary: unknown;
  available: boolean;
  station_id: string | null;
  metadata: Record<string, unknown> | null;
  sort_order: number;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
}

interface ModifierGroupRow {
  id: string;
  menu_item_id: string;
  name_fr: string;
  name_en: string;
  min: number;
  max: number | null;
  required: boolean;
  sort_order: number;
}

interface ModifierOptionRow {
  id: string;
  group_id: string;
  name_fr: string;
  name_en: string;
  price_delta_cents: number;
  allergens: unknown;
  sort_order: number;
}

interface StationRow {
  id: string;
  name: string;
  sort_order: number;
}

interface SerializedOption {
  id: string;
  nameFr: string;
  nameEn: string;
  priceDeltaCents: number;
  allergens: string[];
  sortOrder: number;
}

interface SerializedGroup {
  id: string;
  nameFr: string;
  nameEn: string;
  min: number;
  max: number | null;
  required: boolean;
  sortOrder: number;
  options: SerializedOption[];
}

interface SerializedItem {
  id: string;
  categoryId: string;
  nameFr: string;
  nameEn: string;
  descriptionFr: string;
  descriptionEn: string;
  priceCents: number;
  costCents: number;
  taxClass: string;
  allergens: string[];
  dietary: string[];
  available: boolean;
  stationId: string | null;
  stationName: string | null;
  dayparts: string[];
  channels: string[];
  channelPrices: Record<string, number>;
  image: MenuImageInput | null;
  kind: string;
  archived: boolean;
  deletedAt: string | null;
  sortOrder: number;
  metadata: Record<string, unknown>;
  marginCents: number;
  foodCostBps: number;
  modifierGroups: SerializedGroup[];
}

interface SerializedCategory {
  id: string;
  menuId: string;
  name: string;
  nameEn: string | null;
  sortOrder: number;
  items: SerializedItem[];
}

export interface MenuTree {
  id: string;
  venueId: string;
  name: string;
  locale: string;
  version: number;
  status: string;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  categories: SerializedCategory[];
  stations: Array<{ id: string; name: string; sortOrder: number }>;
  summary: {
    categories: number;
    items: number;
    archivedItems: number;
    foodItems: number;
  };
  validation: {
    ready: boolean;
    issues: Array<{
      field: string;
      code: string;
      message: string;
      itemId?: string;
      categoryId?: string;
    }>;
  };
}

interface MenuSummary {
  id: string;
  venueId: string;
  name: string;
  locale: string;
  version: number;
  status: string;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  categories: number;
  items: number;
  archivedItems: number;
}

const MENU_COLUMNS =
  "id, tenant_id, venue_id, name, locale, version, status, published_at, created_at, updated_at";
const ITEM_COLUMNS = `id, category_id, name_fr, name_en, description_fr, description_en, price_cents,
  cost_cents, tax_class, allergens, dietary, available, station_id, metadata, sort_order,
  created_at, updated_at, deleted_at`;

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === "string");
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function throwFieldProblem(
  code: "validation" | "conflict" | "not_found",
  field: string,
  fieldCode: string,
  detail: string,
): never {
  throw new ProblemException(code, {
    detail,
    errors: [{ field, code: fieldCode, message: detail }],
  });
}

function readItemExtras(metadata: Record<string, unknown>): {
  dayparts: string[];
  channels: string[];
  channelPrices: Record<string, number>;
  image: MenuImageInput | null;
  kind: string;
} {
  const dayparts = asStringArray(metadata.dayparts);
  const channels = asStringArray(metadata.channels);
  const channelPrices: Record<string, number> = {};
  if (
    typeof metadata.channelPrices === "object" &&
    metadata.channelPrices !== null &&
    !Array.isArray(metadata.channelPrices)
  ) {
    for (const [channel, value] of Object.entries(
      metadata.channelPrices as Record<string, unknown>,
    )) {
      if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
        channelPrices[channel] = Math.round(value);
      }
    }
  }
  let image: MenuImageInput | null = null;
  if (
    typeof metadata.image === "object" &&
    metadata.image !== null &&
    !Array.isArray(metadata.image)
  ) {
    const raw = metadata.image as Record<string, unknown>;
    if (typeof raw.url === "string") {
      image = {
        url: raw.url,
        ...(typeof raw.altFr === "string" ? { altFr: raw.altFr } : {}),
        ...(typeof raw.altEn === "string" ? { altEn: raw.altEn } : {}),
        ...(typeof raw.bytes === "number" ? { bytes: raw.bytes } : {}),
        ...(typeof raw.width === "number" ? { width: raw.width } : {}),
        ...(typeof raw.height === "number" ? { height: raw.height } : {}),
      };
    }
  }
  return {
    dayparts,
    channels,
    channelPrices,
    image,
    kind: typeof metadata.kind === "string" ? metadata.kind : "food",
  };
}

function writeItemMetadata(
  existing: Record<string, unknown> | null | undefined,
  input: {
    kind?: string;
    dayparts?: ReadonlyArray<string>;
    channels?: ReadonlyArray<string>;
    channelPrices?: Record<string, number>;
    image?: MenuImageInput | null;
  },
  defaults: { kind?: string } = {},
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...(existing ?? {}) };
  if (input.kind !== undefined) {
    next.kind = input.kind;
    if (input.kind === "food") {
      next.food = true;
    }
  } else if (!next.kind) {
    next.kind = defaults.kind ?? "food";
    if (next.kind === "food") {
      next.food = true;
    }
  }
  if (input.dayparts !== undefined) {
    if (input.dayparts.length > 0) {
      next.dayparts = [...input.dayparts];
    } else {
      delete next.dayparts;
    }
  }
  if (input.channels !== undefined) {
    if (input.channels.length > 0) {
      next.channels = [...input.channels];
    } else {
      delete next.channels;
    }
  }
  if (input.channelPrices !== undefined) {
    const cleaned: Record<string, number> = {};
    for (const [channel, value] of Object.entries(input.channelPrices)) {
      if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
        cleaned[channel] = value;
      }
    }
    if (Object.keys(cleaned).length > 0) {
      next.channelPrices = cleaned;
    } else {
      delete next.channelPrices;
    }
  }
  if (input.image !== undefined) {
    if (input.image) {
      const cleanedImage: Record<string, unknown> = { url: input.image.url.trim() };
      if (input.image.altFr?.trim()) {
        cleanedImage.altFr = input.image.altFr.trim();
      }
      if (input.image.altEn?.trim()) {
        cleanedImage.altEn = input.image.altEn.trim();
      }
      if (input.image.bytes !== undefined) {
        cleanedImage.bytes = input.image.bytes;
      }
      if (input.image.width !== undefined) {
        cleanedImage.width = input.image.width;
      }
      if (input.image.height !== undefined) {
        cleanedImage.height = input.image.height;
      }
      next.image = cleanedImage;
    } else {
      delete next.image;
    }
  }
  return next;
}

function modifierGroupRuleIssues(
  group: { min: number; max?: number | null; required: boolean },
  fieldBase: string,
  itemId?: string,
): Array<{ field: string; code: string; message: string; itemId?: string }> {
  const issues: Array<{ field: string; code: string; message: string; itemId?: string }> = [];
  const max = group.max ?? null;
  if (group.required && group.min < 1) {
    issues.push({
      field: `${fieldBase}.min`,
      code: "modifier_required_min",
      message: "A required modifier group needs a minimum of at least one.",
      ...(itemId ? { itemId } : {}),
    });
  }
  if (max !== null && max < group.min) {
    issues.push({
      field: `${fieldBase}.max`,
      code: "modifier_max_below_min",
      message: "Maximum selections cannot be lower than minimum selections.",
      ...(itemId ? { itemId } : {}),
    });
  }
  return issues;
}

function requireNonNull<T>(value: T | undefined | null, detail: string): T {
  if (value === undefined || value === null) {
    throw new Error(detail);
  }
  return value;
}

@Injectable()
export class MenusService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
    @Inject(MenuEventsService) private readonly events: MenuEventsService,
    @Inject(LightspeedService) private readonly lightspeed: LightspeedService,
  ) {}

  private async loadVenue(client: PoolClient, venueId: string): Promise<VenueRow> {
    const result = await client.query<VenueRow>(
      "select id, tenant_id, name, slug, address, timezone, currency from venue where id = $1",
      [venueId],
    );
    const venue = result.rows[0];
    if (!venue) {
      throwFieldProblem("not_found", "venueId", "venue_not_found", "Venue not found.");
    }
    return venue;
  }

  private async loadVenueBySlug(slug: string): Promise<VenueRow> {
    const rows = await this.database.query<VenueRow>(
      "select id, tenant_id, name, slug, address, timezone, currency from venue where slug = $1 limit 1",
      [slug],
    );
    const venue = rows[0];
    if (!venue) {
      throwFieldProblem("not_found", "slug", "venue_not_found", "Venue not found.");
    }
    return venue;
  }

  private venuePayload(venue: VenueRow): Record<string, unknown> {
    return {
      id: venue.id,
      name: venue.name,
      slug: venue.slug,
      address: venue.address,
      timezone: venue.timezone,
      currency: venue.currency,
    };
  }

  private async assertRead(actor: Actor, venueId: string, meta: RequestMeta): Promise<void> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "view_menu", { readOnly: true }, meta, { venueId });
  }

  private async assertEdit(actor: Actor, venueId: string, meta: RequestMeta): Promise<void> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "edit_publish_menu", {}, meta, { venueId });
  }

  private async requireMenu(
    client: PoolClient,
    venueId: string,
    menuId: string,
    forUpdate = false,
  ): Promise<MenuRow> {
    const result = await client.query<MenuRow>(
      `select ${MENU_COLUMNS} from menu where id = $1 and venue_id = $2 ${forUpdate ? "for update" : ""}`,
      [menuId, venueId],
    );
    const row = result.rows[0];
    if (!row) {
      throwFieldProblem("not_found", "id", "menu_not_found", "Menu not found.");
    }
    return row;
  }

  private async requireDraftMenu(
    client: PoolClient,
    venueId: string,
    menuId: string,
  ): Promise<MenuRow> {
    const menu = await this.requireMenu(client, venueId, menuId, true);
    if (menu.status !== "draft") {
      throwFieldProblem(
        "conflict",
        "id",
        "menu_immutable",
        "Published menu versions are immutable. Create a draft version first.",
      );
    }
    return menu;
  }

  private async latestPublishedRows(client: PoolClient, venueId: string): Promise<MenuRow[]> {
    const result = await client.query<MenuRow>(
      `select ${MENU_COLUMNS.split(", ")
        .map((column) => `m.${column}`)
        .join(", ")}
       from menu m
       where m.venue_id = $1 and m.status = 'published'
         and m.version = (
           select max(m2.version) from menu m2
           where m2.venue_id = m.venue_id and m2.name = m.name and m2.locale = m.locale
             and m2.status = 'published'
         )
       order by m.name asc, m.locale asc`,
      [venueId],
    );
    return result.rows;
  }

  private async listMenuSummaries(
    client: PoolClient,
    venueId: string,
    includeDrafts: boolean,
  ): Promise<MenuSummary[]> {
    const where = includeDrafts
      ? "m.venue_id = $1"
      : `m.venue_id = $1 and m.status = 'published' and m.version = (
           select max(m2.version) from menu m2
           where m2.venue_id = m.venue_id and m2.name = m.name and m2.locale = m.locale
             and m2.status = 'published'
         )`;
    const order = includeDrafts
      ? "m.name asc, m.locale asc, m.version desc"
      : "m.name asc, m.locale asc";
    const result = await client.query<
      MenuRow & { category_count: number; item_count: number; archived_count: number }
    >(
      `select m.id, m.tenant_id, m.venue_id, m.name, m.locale, m.version, m.status,
              m.published_at, m.created_at, m.updated_at,
              (select count(*)::int from category c where c.menu_id = m.id) as category_count,
              (select count(*)::int from menu_item mi
               join category c on c.id = mi.category_id
               where c.menu_id = m.id and mi.deleted_at is null) as item_count,
              (select count(*)::int from menu_item mi
               join category c on c.id = mi.category_id
               where c.menu_id = m.id and mi.deleted_at is not null) as archived_count
       from menu m
       where ${where}
       order by ${order}`,
      [venueId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      venueId: row.venue_id,
      name: row.name,
      locale: row.locale,
      version: row.version,
      status: row.status,
      publishedAt: toIso(row.published_at),
      createdAt: toIso(row.created_at) as string,
      updatedAt: toIso(row.updated_at) as string,
      categories: row.category_count,
      items: row.item_count,
      archivedItems: row.archived_count,
    }));
  }

  async listMenus(
    actor: Actor,
    venueId: string,
    includeDrafts: boolean,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertRead(actor, venueId, meta);
    if (includeDrafts) {
      await this.policies.assert(actor, "edit_publish_menu", {}, meta, { venueId });
    }
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const venue = await this.loadVenue(client, venueId);
      const menus = await this.listMenuSummaries(client, venueId, includeDrafts);
      return { venue: this.venuePayload(venue), menus };
    });
  }

  private async loadMenuTree(
    client: PoolClient,
    venueId: string,
    menu: MenuRow,
  ): Promise<MenuTree> {
    const categoryResult = await client.query<CategoryRow>(
      `select id, menu_id, name, name_en, sort_order
       from category where menu_id = $1 order by sort_order asc, id asc`,
      [menu.id],
    );
    const categories = categoryResult.rows;
    const categoryIds = categories.map((category) => category.id);
    const itemResult =
      categoryIds.length > 0
        ? await client.query<ItemRow>(
            `select ${ITEM_COLUMNS} from menu_item
             where category_id = any($1::text[])
             order by sort_order asc, created_at asc, id asc`,
            [categoryIds],
          )
        : { rows: [] as ItemRow[] };
    const items = itemResult.rows;
    const itemIds = items.map((item) => item.id);
    const groupResult =
      itemIds.length > 0
        ? await client.query<ModifierGroupRow>(
            `select id, menu_item_id, name_fr, name_en, min, max, required, sort_order
             from modifier_group where menu_item_id = any($1::text[])
             order by sort_order asc, created_at asc, id asc`,
            [itemIds],
          )
        : { rows: [] as ModifierGroupRow[] };
    const groups = groupResult.rows;
    const groupIds = groups.map((group) => group.id);
    const optionResult =
      groupIds.length > 0
        ? await client.query<ModifierOptionRow>(
            `select id, group_id, name_fr, name_en, price_delta_cents, allergens, sort_order
             from modifier_option where group_id = any($1::text[])
             order by sort_order asc, created_at asc, id asc`,
            [groupIds],
          )
        : { rows: [] as ModifierOptionRow[] };
    const options = optionResult.rows;
    const stationResult = await client.query<StationRow>(
      "select id, name, sort_order from station where venue_id = $1 order by sort_order asc, name asc",
      [venueId],
    );
    const stations = stationResult.rows;
    const stationNames = new Map(stations.map((station) => [station.id, station.name]));

    const optionsByGroup = new Map<string, SerializedOption[]>();
    for (const option of options) {
      const list = optionsByGroup.get(option.group_id) ?? [];
      list.push({
        id: option.id,
        nameFr: option.name_fr,
        nameEn: option.name_en,
        priceDeltaCents: option.price_delta_cents,
        allergens: asStringArray(option.allergens),
        sortOrder: option.sort_order,
      });
      optionsByGroup.set(option.group_id, list);
    }
    const groupsByItem = new Map<string, SerializedGroup[]>();
    for (const group of groups) {
      const list = groupsByItem.get(group.menu_item_id) ?? [];
      list.push({
        id: group.id,
        nameFr: group.name_fr,
        nameEn: group.name_en,
        min: group.min,
        max: group.max,
        required: group.required,
        sortOrder: group.sort_order,
        options: optionsByGroup.get(group.id) ?? [],
      });
      groupsByItem.set(group.menu_item_id, list);
    }
    const itemsByCategory = new Map<string, SerializedItem[]>();
    for (const item of items) {
      const metadata = item.metadata ?? {};
      const extras = readItemExtras(metadata);
      const serialized: SerializedItem = {
        id: item.id,
        categoryId: item.category_id,
        nameFr: item.name_fr,
        nameEn: item.name_en,
        descriptionFr: item.description_fr,
        descriptionEn: item.description_en,
        priceCents: item.price_cents,
        costCents: item.cost_cents,
        taxClass: item.tax_class,
        allergens: asStringArray(item.allergens),
        dietary: asStringArray(item.dietary),
        available: item.available,
        stationId: item.station_id,
        stationName: item.station_id ? (stationNames.get(item.station_id) ?? null) : null,
        dayparts: extras.dayparts,
        channels: extras.channels,
        channelPrices: extras.channelPrices,
        image: extras.image,
        kind: extras.kind,
        archived: item.deleted_at !== null,
        deletedAt: toIso(item.deleted_at),
        sortOrder: item.sort_order,
        metadata,
        marginCents: contributionMarginCents(item.price_cents, item.cost_cents),
        foodCostBps: foodCostBps(item.price_cents, item.cost_cents),
        modifierGroups: groupsByItem.get(item.id) ?? [],
      };
      const list = itemsByCategory.get(item.category_id) ?? [];
      list.push(serialized);
      itemsByCategory.set(item.category_id, list);
    }
    const serializedCategories: SerializedCategory[] = categories.map((category) => ({
      id: category.id,
      menuId: category.menu_id,
      name: category.name,
      nameEn: category.name_en,
      sortOrder: category.sort_order,
      items: itemsByCategory.get(category.id) ?? [],
    }));

    const validationInput: MenuValidationInput = {
      categories: serializedCategories.map((category) => ({
        id: category.id,
        name: category.name,
        nameEn: category.nameEn,
        items: category.items.map((item) => ({
          id: item.id,
          categoryId: item.categoryId,
          nameFr: item.nameFr,
          nameEn: item.nameEn,
          descriptionFr: item.descriptionFr,
          descriptionEn: item.descriptionEn,
          priceCents: item.priceCents,
          costCents: item.costCents,
          taxClass: item.taxClass,
          stationId: item.stationId,
          allergens: item.allergens,
          dayparts: item.dayparts,
          channels: item.channels,
          channelPrices: item.channelPrices,
          image: item.image,
          archived: item.archived,
          modifierGroups: item.modifierGroups,
        })),
      })),
    };
    const validationIssues = validateMenuForPublish(validationInput);
    const activeItems = serializedCategories.flatMap((category) =>
      category.items.filter((item) => !item.archived),
    );
    const archivedItems = serializedCategories.flatMap((category) =>
      category.items.filter((item) => item.archived),
    );
    return {
      id: menu.id,
      venueId: menu.venue_id,
      name: menu.name,
      locale: menu.locale,
      version: menu.version,
      status: menu.status,
      publishedAt: toIso(menu.published_at),
      createdAt: toIso(menu.created_at) as string,
      updatedAt: toIso(menu.updated_at) as string,
      categories: serializedCategories,
      stations: stations.map((station) => ({
        id: station.id,
        name: station.name,
        sortOrder: station.sort_order,
      })),
      summary: {
        categories: serializedCategories.length,
        items: activeItems.length,
        archivedItems: archivedItems.length,
        foodItems: activeItems.filter(
          (item) => item.kind === "food" || item.taxClass === "prepared_food",
        ).length,
      },
      validation: {
        ready: validationIssues.length === 0,
        issues: validationIssues,
      },
    };
  }

  async getMenu(
    actor: Actor,
    venueId: string,
    menuId: string,
    meta: RequestMeta,
  ): Promise<MenuTree> {
    await this.assertRead(actor, venueId, meta);
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const menu = await this.requireMenu(client, venueId, menuId);
      if (menu.status === "draft") {
        await this.policies.assert(actor, "edit_publish_menu", {}, meta, { venueId });
      }
      return this.loadMenuTree(client, venueId, menu);
    });
  }

  private async verifyStations(
    client: PoolClient,
    venueId: string,
    stationIds: ReadonlyArray<string | null | undefined>,
  ): Promise<Set<string>> {
    const allowed = await client.query<{ id: string }>(
      "select id from station where venue_id = $1",
      [venueId],
    );
    const allowedIds = new Set(allowed.rows.map((row) => row.id));
    for (const stationId of stationIds) {
      if (stationId && !allowedIds.has(stationId)) {
        throwFieldProblem(
          "validation",
          "stationId",
          "invalid_station",
          "The selected station does not belong to this venue.",
        );
      }
    }
    return allowedIds;
  }

  private async insertCategory(
    client: PoolClient,
    input: {
      tenantId: string;
      venueId: string;
      menuId: string;
      id?: string;
      name: string;
      nameEn: string | null;
      sortOrder: number;
    },
  ): Promise<CategoryRow> {
    const id = input.id ?? newId("cat");
    const result = await client.query<CategoryRow>(
      `insert into category (id, tenant_id, venue_id, menu_id, name, name_en, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning id, menu_id, name, name_en, sort_order`,
      [id, input.tenantId, input.venueId, input.menuId, input.name, input.nameEn, input.sortOrder],
    );
    return requireNonNull(result.rows[0], "Category insert returned no row.");
  }

  private async insertItemRow(
    client: PoolClient,
    input: {
      tenantId: string;
      venueId: string;
      categoryId: string;
      id?: string;
      nameFr: string;
      nameEn: string;
      descriptionFr: string;
      descriptionEn: string;
      priceCents: number;
      costCents: number;
      taxClass: string;
      allergens: ReadonlyArray<string>;
      dietary: ReadonlyArray<string>;
      available: boolean;
      stationId: string | null;
      metadata: Record<string, unknown>;
      sortOrder: number;
      deletedAt: Date | null;
    },
  ): Promise<ItemRow> {
    const id = input.id ?? newId("itm");
    const result = await client.query<ItemRow>(
      `insert into menu_item
         (id, tenant_id, venue_id, category_id, name_fr, name_en, description_fr, description_en,
          price_cents, cost_cents, tax_class, allergens, dietary, available, station_id, metadata,
          sort_order, deleted_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13::jsonb, $14, $15,
               $16::jsonb, $17, $18)
       returning ${ITEM_COLUMNS}`,
      [
        id,
        input.tenantId,
        input.venueId,
        input.categoryId,
        input.nameFr,
        input.nameEn,
        input.descriptionFr,
        input.descriptionEn,
        input.priceCents,
        input.costCents,
        input.taxClass,
        JSON.stringify(normalizeMenuAllergens(input.allergens)),
        JSON.stringify(normalizeDietaryTags(input.dietary)),
        input.available,
        input.stationId,
        JSON.stringify(input.metadata),
        input.sortOrder,
        input.deletedAt,
      ],
    );
    return requireNonNull(result.rows[0], "Menu item insert returned no row.");
  }

  private async insertModifierGroup(
    client: PoolClient,
    input: {
      tenantId: string;
      venueId: string;
      menuItemId: string;
      id?: string;
      nameFr: string;
      nameEn: string;
      min: number;
      max: number | null;
      required: boolean;
      sortOrder: number;
    },
  ): Promise<ModifierGroupRow> {
    const id = input.id ?? newId("mgr");
    const result = await client.query<ModifierGroupRow>(
      `insert into modifier_group
         (id, tenant_id, venue_id, menu_item_id, name_fr, name_en, min, max, required, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       returning id, menu_item_id, name_fr, name_en, min, max, required, sort_order`,
      [
        id,
        input.tenantId,
        input.venueId,
        input.menuItemId,
        input.nameFr,
        input.nameEn,
        input.min,
        input.max,
        input.required,
        input.sortOrder,
      ],
    );
    return requireNonNull(result.rows[0], "Modifier group insert returned no row.");
  }

  private async insertModifierOption(
    client: PoolClient,
    input: {
      tenantId: string;
      venueId: string;
      groupId: string;
      id?: string;
      nameFr: string;
      nameEn: string;
      priceDeltaCents: number;
      allergens: ReadonlyArray<string>;
      sortOrder: number;
    },
  ): Promise<ModifierOptionRow> {
    const id = input.id ?? newId("mop");
    const result = await client.query<ModifierOptionRow>(
      `insert into modifier_option
         (id, tenant_id, venue_id, group_id, name_fr, name_en, price_delta_cents, allergens, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
       returning id, group_id, name_fr, name_en, price_delta_cents, allergens, sort_order`,
      [
        id,
        input.tenantId,
        input.venueId,
        input.groupId,
        input.nameFr,
        input.nameEn,
        input.priceDeltaCents,
        JSON.stringify(normalizeMenuAllergens(input.allergens)),
        input.sortOrder,
      ],
    );
    return requireNonNull(result.rows[0], "Modifier option insert returned no row.");
  }

  private async cloneMenuContents(
    client: PoolClient,
    params: {
      tenantId: string;
      venueId: string;
      sourceMenuId: string;
      targetMenuId: string;
    },
  ): Promise<{ categories: number; items: number }> {
    const categories = await client.query<CategoryRow>(
      `select id, menu_id, name, name_en, sort_order from category
       where menu_id = $1 order by sort_order asc, id asc`,
      [params.sourceMenuId],
    );
    let itemCount = 0;
    for (const category of categories.rows) {
      const targetCategory = await this.insertCategory(client, {
        tenantId: params.tenantId,
        venueId: params.venueId,
        menuId: params.targetMenuId,
        name: category.name,
        nameEn: category.name_en,
        sortOrder: category.sort_order,
      });
      const items = await client.query<ItemRow>(
        `select ${ITEM_COLUMNS} from menu_item where category_id = $1 order by sort_order asc, created_at asc, id asc`,
        [category.id],
      );
      for (const item of items.rows) {
        itemCount += 1;
        const targetItem = await this.insertItemRow(client, {
          tenantId: params.tenantId,
          venueId: params.venueId,
          categoryId: targetCategory.id,
          nameFr: item.name_fr,
          nameEn: item.name_en,
          descriptionFr: item.description_fr,
          descriptionEn: item.description_en,
          priceCents: item.price_cents,
          costCents: item.cost_cents,
          taxClass: item.tax_class,
          allergens: asStringArray(item.allergens),
          dietary: asStringArray(item.dietary),
          available: item.available,
          stationId: item.station_id,
          metadata: item.metadata ?? {},
          sortOrder: item.sort_order,
          deletedAt: item.deleted_at,
        });
        const groups = await client.query<ModifierGroupRow>(
          `select id, menu_item_id, name_fr, name_en, min, max, required, sort_order
           from modifier_group where menu_item_id = $1 order by sort_order asc, id asc`,
          [item.id],
        );
        for (const group of groups.rows) {
          const targetGroup = await this.insertModifierGroup(client, {
            tenantId: params.tenantId,
            venueId: params.venueId,
            menuItemId: targetItem.id,
            nameFr: group.name_fr,
            nameEn: group.name_en,
            min: group.min,
            max: group.max,
            required: group.required,
            sortOrder: group.sort_order,
          });
          const options = await client.query<ModifierOptionRow>(
            `select id, group_id, name_fr, name_en, price_delta_cents, allergens, sort_order
             from modifier_option where group_id = $1 order by sort_order asc, id asc`,
            [group.id],
          );
          for (const option of options.rows) {
            await this.insertModifierOption(client, {
              tenantId: params.tenantId,
              venueId: params.venueId,
              groupId: targetGroup.id,
              nameFr: option.name_fr,
              nameEn: option.name_en,
              priceDeltaCents: option.price_delta_cents,
              allergens: asStringArray(option.allergens),
              sortOrder: option.sort_order,
            });
          }
        }
      }
    }
    return { categories: categories.rows.length, items: itemCount };
  }

  async createMenu(
    actor: Actor,
    venueId: string,
    input: MenuCreateInput,
    meta: RequestMeta,
  ): Promise<MenuTree> {
    await this.assertEdit(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const locale = input.locale ?? "fr-CA";
        const existing = await client.query<{ id: string }>(
          "select id from menu where venue_id = $1 and name = $2 and locale = $3 limit 1",
          [venueId, input.name, locale],
        );
        if (existing.rows.length > 0) {
          throwFieldProblem(
            "conflict",
            "name",
            "menu_name_exists",
            "A menu with this name already exists for this venue.",
          );
        }
        const menuId = newId("menu");
        const inserted = await client.query<MenuRow>(
          `insert into menu (id, tenant_id, venue_id, name, locale, version, status)
           values ($1, $2, $3, $4, $5, 1, 'draft')
           returning ${MENU_COLUMNS}`,
          [menuId, actor.tenantId, venueId, input.name, locale],
        );
        let menu = requireNonNull(inserted.rows[0], "Menu insert returned no row.");
        if (input.copyFromMenuId) {
          const source = await this.requireMenu(client, venueId, input.copyFromMenuId);
          await this.cloneMenuContents(client, {
            tenantId: actor.tenantId,
            venueId,
            sourceMenuId: source.id,
            targetMenuId: menuId,
          });
        }
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "menu.created",
          entity: "menu",
          entityId: menuId,
          after: {
            menuId,
            name: menu.name,
            locale: menu.locale,
            version: menu.version,
            status: menu.status,
            copiedFrom: input.copyFromMenuId ?? null,
          },
          meta,
        });
        menu = await this.requireMenu(client, venueId, menuId);
        return this.loadMenuTree(client, venueId, menu);
      },
    );
  }

  async createMenuDraft(
    actor: Actor,
    venueId: string,
    menuId: string,
    meta: RequestMeta,
  ): Promise<MenuTree> {
    await this.assertEdit(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const source = await this.requireMenu(client, venueId, menuId, true);
        if (source.status === "draft") {
          return this.loadMenuTree(client, venueId, source);
        }
        if (source.status !== "published") {
          throwFieldProblem(
            "conflict",
            "id",
            "menu_not_publishable",
            "This menu cannot be edited into a draft.",
          );
        }
        const existingDraft = await client.query<MenuRow>(
          `select ${MENU_COLUMNS} from menu
           where venue_id = $1 and name = $2 and locale = $3 and status = 'draft'
           order by version desc limit 1`,
          [venueId, source.name, source.locale],
        );
        if (existingDraft.rows[0]) {
          return this.loadMenuTree(client, venueId, existingDraft.rows[0]);
        }
        const maxVersion = await client.query<{ max_version: number }>(
          `select coalesce(max(version), 0)::int as max_version
           from menu where venue_id = $1 and name = $2 and locale = $3`,
          [venueId, source.name, source.locale],
        );
        const nextVersion = (maxVersion.rows[0]?.max_version ?? 0) + 1;
        const draftId = newId("menu");
        const inserted = await client.query<MenuRow>(
          `insert into menu (id, tenant_id, venue_id, name, locale, version, status)
           values ($1, $2, $3, $4, $5, $6, 'draft')
           returning ${MENU_COLUMNS}`,
          [draftId, actor.tenantId, venueId, source.name, source.locale, nextVersion],
        );
        await this.cloneMenuContents(client, {
          tenantId: actor.tenantId,
          venueId,
          sourceMenuId: source.id,
          targetMenuId: draftId,
        });
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "menu.draft_created",
          entity: "menu",
          entityId: draftId,
          before: { sourceMenuId: source.id, version: source.version, status: source.status },
          after: { menuId: draftId, name: source.name, version: nextVersion, status: "draft" },
          meta,
        });
        return this.loadMenuTree(
          client,
          venueId,
          requireNonNull(inserted.rows[0], "Draft menu insert returned no row."),
        );
      },
    );
  }

  private async validateTreeSaveInput(
    input: MenuTreeSaveInput,
    existing: {
      categoryIds: Set<string>;
      itemIds: Set<string>;
      groupIds: Set<string>;
      optionIds: Set<string>;
    },
    venueStationIds: Set<string>,
  ): Promise<void> {
    const errors: Array<{ field: string; code: string; message: string }> = [];
    const seenCategoryIds = new Set<string>();
    const seenItemIds = new Set<string>();
    const seenGroupIds = new Set<string>();
    const seenOptionIds = new Set<string>();
    const categoryNames = new Set<string>();
    const usedCategoryIds = new Set<string>();
    const usedItemIds = new Set<string>();
    const usedGroupIds = new Set<string>();
    const usedOptionIds = new Set<string>();

    const registerId = (
      id: string | undefined,
      existingIds: Set<string>,
      seen: Set<string>,
      used: Set<string>,
      field: string,
    ): void => {
      if (!id) {
        return;
      }
      if (!existingIds.has(id)) {
        errors.push({
          field,
          code: "unknown_id",
          message: "The supplied id does not belong to this menu draft.",
        });
      }
      if (seen.has(id)) {
        errors.push({
          field,
          code: "duplicate_id",
          message: "The same id is used more than once in the menu tree.",
        });
      }
      seen.add(id);
      used.add(id);
    };

    input.categories.forEach((category, categoryIndex) => {
      registerId(
        category.id,
        existing.categoryIds,
        seenCategoryIds,
        usedCategoryIds,
        `categories[${category.id ?? categoryIndex}].id`,
      );
      const name = category.name.trim().toLowerCase();
      if (name) {
        if (categoryNames.has(name)) {
          errors.push({
            field: `categories[${category.id ?? categoryIndex}].name`,
            code: "duplicate_category_name",
            message: `Category name "${category.name.trim()}" is duplicated.`,
          });
        }
        categoryNames.add(name);
      }
      category.items.forEach((item, itemIndex) => {
        const itemKey = item.id ?? `new-${categoryIndex}-${itemIndex}`;
        registerId(item.id, existing.itemIds, seenItemIds, usedItemIds, `items[${itemKey}].id`);
        if (item.stationId && !venueStationIds.has(item.stationId)) {
          errors.push({
            field: `items[${itemKey}].stationId`,
            code: "invalid_station",
            message: "The selected station does not belong to this venue.",
          });
        }
        item.modifierGroups.forEach((group, groupIndex) => {
          const groupKey = group.id ?? `new-${itemKey}-${groupIndex}`;
          registerId(
            group.id,
            existing.groupIds,
            seenGroupIds,
            usedGroupIds,
            `items[${itemKey}].modifierGroups[${groupKey}].id`,
          );
          errors.push(
            ...modifierGroupRuleIssues(
              { min: group.min, max: group.max ?? null, required: group.required },
              `items[${itemKey}].modifierGroups[${groupKey}]`,
              item.id,
            ),
          );
          group.options.forEach((option, optionIndex) => {
            const optionKey = option.id ?? `new-${groupKey}-${optionIndex}`;
            registerId(
              option.id,
              existing.optionIds,
              seenOptionIds,
              usedOptionIds,
              `items[${itemKey}].modifierGroups[${groupKey}].options[${optionKey}].id`,
            );
          });
        });
      });
    });
    if (errors.length > 0) {
      throw new ProblemException("validation", {
        detail: "The menu draft contains validation errors.",
        errors,
      });
    }
  }

  async saveMenuDraft(
    actor: Actor,
    venueId: string,
    menuId: string,
    input: MenuTreeSaveInput,
    meta: RequestMeta,
  ): Promise<MenuTree> {
    await this.assertEdit(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const menu = await this.requireDraftMenu(client, venueId, menuId);
        if (input.name !== undefined && input.name !== menu.name) {
          const conflict = await client.query<{ id: string }>(
            `select id from menu where venue_id = $1 and name = $2 and locale = $3
             and version = $4 and id <> $5 limit 1`,
            [venueId, input.name, menu.locale, menu.version, menuId],
          );
          if (conflict.rows.length > 0) {
            throwFieldProblem(
              "conflict",
              "name",
              "menu_name_exists",
              "A menu with this name already exists for this version and locale.",
            );
          }
        }
        const existingCategories = await client.query<{ id: string }>(
          "select id from category where menu_id = $1",
          [menuId],
        );
        const existingItems = await client.query<{
          id: string;
          metadata: Record<string, unknown> | null;
          deleted_at: Date | null;
        }>(
          `select mi.id, mi.metadata, mi.deleted_at
           from menu_item mi join category c on c.id = mi.category_id
           where c.menu_id = $1`,
          [menuId],
        );
        const existingGroups = await client.query<{ id: string }>(
          `select mg.id from modifier_group mg
           join menu_item mi on mi.id = mg.menu_item_id
           join category c on c.id = mi.category_id
           where c.menu_id = $1`,
          [menuId],
        );
        const existingOptions = await client.query<{ id: string }>(
          `select mo.id from modifier_option mo
           join modifier_group mg on mg.id = mo.group_id
           join menu_item mi on mi.id = mg.menu_item_id
           join category c on c.id = mi.category_id
           where c.menu_id = $1`,
          [menuId],
        );
        const stationRows = await client.query<{ id: string }>(
          "select id from station where venue_id = $1",
          [venueId],
        );
        const stations = new Set(stationRows.rows.map((row) => row.id));
        await this.validateTreeSaveInput(
          input,
          {
            categoryIds: new Set(existingCategories.rows.map((row) => row.id)),
            itemIds: new Set(existingItems.rows.map((row) => row.id)),
            groupIds: new Set(existingGroups.rows.map((row) => row.id)),
            optionIds: new Set(existingOptions.rows.map((row) => row.id)),
          },
          stations,
        );
        const existingItemMeta = new Map(
          existingItems.rows.map((row) => [row.id, row.metadata ?? {}] as const),
        );
        const existingDeletedAt = new Map(
          existingItems.rows.map((row) => [row.id, row.deleted_at] as const),
        );

        await client.query("delete from category where menu_id = $1", [menuId]);
        let categoryCount = 0;
        let itemCount = 0;
        for (const [categoryIndex, categoryInput] of input.categories.entries()) {
          const category = await this.insertCategory(client, {
            tenantId: actor.tenantId,
            venueId,
            menuId,
            ...(categoryInput.id ? { id: categoryInput.id } : {}),
            name: categoryInput.name.trim(),
            nameEn: categoryInput.nameEn?.trim() ? categoryInput.nameEn.trim() : null,
            sortOrder: categoryInput.sortOrder ?? categoryIndex + 1,
          });
          categoryCount += 1;
          for (const [itemIndex, itemInput] of categoryInput.items.entries()) {
            const metadata = writeItemMetadata(
              itemInput.id ? existingItemMeta.get(itemInput.id) : undefined,
              {
                ...(itemInput.kind !== undefined ? { kind: itemInput.kind } : {}),
                dayparts: itemInput.dayparts,
                channels: itemInput.channels,
                ...(itemInput.channelPrices !== undefined
                  ? { channelPrices: itemInput.channelPrices }
                  : {}),
                ...(itemInput.image !== undefined ? { image: itemInput.image } : {}),
              },
              { kind: "food" },
            );
            const archived = itemInput.archived === true;
            const deletedAt = archived
              ? itemInput.id
                ? (existingDeletedAt.get(itemInput.id) ?? new Date())
                : new Date()
              : itemInput.archived === false
                ? null
                : itemInput.id
                  ? (existingDeletedAt.get(itemInput.id) ?? null)
                  : null;
            const item = await this.insertItemRow(client, {
              tenantId: actor.tenantId,
              venueId,
              categoryId: category.id,
              ...(itemInput.id ? { id: itemInput.id } : {}),
              nameFr: itemInput.nameFr.trim(),
              nameEn: itemInput.nameEn.trim(),
              descriptionFr: itemInput.descriptionFr,
              descriptionEn: itemInput.descriptionEn,
              priceCents: itemInput.priceCents,
              costCents: itemInput.costCents,
              taxClass: itemInput.taxClass,
              allergens: itemInput.allergens,
              dietary: itemInput.dietary,
              available: itemInput.available,
              stationId: itemInput.stationId ?? null,
              metadata,
              sortOrder: itemInput.sortOrder ?? itemIndex + 1,
              deletedAt,
            });
            itemCount += 1;
            for (const [groupIndex, groupInput] of itemInput.modifierGroups.entries()) {
              const group = await this.insertModifierGroup(client, {
                tenantId: actor.tenantId,
                venueId,
                menuItemId: item.id,
                ...(groupInput.id ? { id: groupInput.id } : {}),
                nameFr: groupInput.nameFr.trim(),
                nameEn: groupInput.nameEn.trim(),
                min: groupInput.min,
                max: groupInput.max ?? null,
                required: groupInput.required,
                sortOrder: groupInput.sortOrder ?? groupIndex + 1,
              });
              for (const [optionIndex, optionInput] of groupInput.options.entries()) {
                await this.insertModifierOption(client, {
                  tenantId: actor.tenantId,
                  venueId,
                  groupId: group.id,
                  ...(optionInput.id ? { id: optionInput.id } : {}),
                  nameFr: optionInput.nameFr.trim(),
                  nameEn: optionInput.nameEn.trim(),
                  priceDeltaCents: optionInput.priceDeltaCents,
                  allergens: optionInput.allergens,
                  sortOrder: optionInput.sortOrder ?? optionIndex + 1,
                });
              }
            }
          }
        }
        if (input.name !== undefined) {
          await client.query("update menu set name = $2, updated_at = now() where id = $1", [
            menuId,
            input.name,
          ]);
        } else {
          await client.query("update menu set updated_at = now() where id = $1", [menuId]);
        }
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "menu.draft_saved",
          entity: "menu",
          entityId: menuId,
          after: {
            menuId,
            version: menu.version,
            categories: categoryCount,
            items: itemCount,
            totalItems: input.categories.reduce((sum, category) => sum + category.items.length, 0),
          },
          meta,
        });
        const updated = await this.requireMenu(client, venueId, menuId);
        return this.loadMenuTree(client, venueId, updated);
      },
    );
  }

  private async requireCategoryInMenu(
    client: PoolClient,
    venueId: string,
    menuId: string,
    categoryId: string,
  ): Promise<CategoryRow> {
    const result = await client.query<CategoryRow>(
      `select c.id, c.menu_id, c.name, c.name_en, c.sort_order
       from category c join menu m on m.id = c.menu_id
       where c.id = $1 and c.menu_id = $2 and m.venue_id = $3`,
      [categoryId, menuId, venueId],
    );
    const category = result.rows[0];
    if (!category) {
      throwFieldProblem("not_found", "categoryId", "category_not_found", "Category not found.");
    }
    return category;
  }

  private async requireItemInMenu(
    client: PoolClient,
    venueId: string,
    menuId: string,
    itemId: string,
  ): Promise<ItemRow & { menu_id: string }> {
    const result = await client.query<ItemRow & { menu_id: string }>(
      `select mi.id, mi.category_id, mi.name_fr, mi.name_en, mi.description_fr,
              mi.description_en, mi.price_cents, mi.cost_cents, mi.tax_class, mi.allergens,
              mi.dietary, mi.available, mi.station_id, mi.metadata, mi.sort_order,
              mi.created_at, mi.updated_at, mi.deleted_at, c.menu_id
       from menu_item mi
       join category c on c.id = mi.category_id
       join menu m on m.id = c.menu_id
       where mi.id = $1 and c.menu_id = $2 and m.venue_id = $3`,
      [itemId, menuId, venueId],
    );
    const item = result.rows[0];
    if (!item) {
      throwFieldProblem("not_found", "itemId", "item_not_found", "Menu item not found.");
    }
    return item;
  }

  private async requireGroupInMenu(
    client: PoolClient,
    venueId: string,
    menuId: string,
    groupId: string,
  ): Promise<ModifierGroupRow & { menu_id: string }> {
    const result = await client.query<ModifierGroupRow & { menu_id: string }>(
      `select mg.id, mg.menu_item_id, mg.name_fr, mg.name_en, mg.min, mg.max,
              mg.required, mg.sort_order, c.menu_id
       from modifier_group mg
       join menu_item mi on mi.id = mg.menu_item_id
       join category c on c.id = mi.category_id
       join menu m on m.id = c.menu_id
       where mg.id = $1 and c.menu_id = $2 and m.venue_id = $3`,
      [groupId, menuId, venueId],
    );
    const group = result.rows[0];
    if (!group) {
      throwFieldProblem(
        "not_found",
        "groupId",
        "modifier_group_not_found",
        "Modifier group not found.",
      );
    }
    return group;
  }

  private async requireOptionInMenu(
    client: PoolClient,
    venueId: string,
    menuId: string,
    optionId: string,
  ): Promise<ModifierOptionRow & { menu_id: string }> {
    const result = await client.query<ModifierOptionRow & { menu_id: string }>(
      `select mo.id, mo.group_id, mo.name_fr, mo.name_en, mo.price_delta_cents,
              mo.allergens, mo.sort_order, c.menu_id
       from modifier_option mo
       join modifier_group mg on mg.id = mo.group_id
       join menu_item mi on mi.id = mg.menu_item_id
       join category c on c.id = mi.category_id
       join menu m on m.id = c.menu_id
       where mo.id = $1 and c.menu_id = $2 and m.venue_id = $3`,
      [optionId, menuId, venueId],
    );
    const option = result.rows[0];
    if (!option) {
      throwFieldProblem(
        "not_found",
        "optionId",
        "modifier_option_not_found",
        "Modifier option not found.",
      );
    }
    return option;
  }

  private findSerializedItem(tree: MenuTree, itemId: string): SerializedItem {
    for (const category of tree.categories) {
      const item = category.items.find((entry) => entry.id === itemId);
      if (item) {
        return item;
      }
    }
    throw new Error(`Menu item ${itemId} missing from loaded tree.`);
  }

  private findSerializedGroup(tree: MenuTree, groupId: string): SerializedGroup {
    for (const category of tree.categories) {
      for (const item of category.items) {
        const group = item.modifierGroups.find((entry) => entry.id === groupId);
        if (group) {
          return group;
        }
      }
    }
    throw new Error(`Modifier group ${groupId} missing from loaded tree.`);
  }

  private findSerializedOption(tree: MenuTree, optionId: string): SerializedOption {
    for (const category of tree.categories) {
      for (const item of category.items) {
        for (const group of item.modifierGroups) {
          const option = group.options.find((entry) => entry.id === optionId);
          if (option) {
            return option;
          }
        }
      }
    }
    throw new Error(`Modifier option ${optionId} missing from loaded tree.`);
  }

  async createCategory(
    actor: Actor,
    venueId: string,
    menuId: string,
    input: MenuCategoryCreateInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertEdit(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        await this.requireDraftMenu(client, venueId, menuId);
        const duplicate = await client.query<{ id: string }>(
          "select id from category where menu_id = $1 and lower(name) = lower($2) limit 1",
          [menuId, input.name],
        );
        if (duplicate.rows.length > 0) {
          throwFieldProblem(
            "conflict",
            "name",
            "duplicate_category_name",
            "A category with this name already exists in the menu.",
          );
        }
        const maxSort = await client.query<{ max_sort: number }>(
          "select coalesce(max(sort_order), 0)::int as max_sort from category where menu_id = $1",
          [menuId],
        );
        const category = await this.insertCategory(client, {
          tenantId: actor.tenantId,
          venueId,
          menuId,
          name: input.name,
          nameEn: input.nameEn?.trim() ? input.nameEn.trim() : null,
          sortOrder: input.sortOrder ?? (maxSort.rows[0]?.max_sort ?? 0) + 1,
        });
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "menu.category_created",
          entity: "menu",
          entityId: menuId,
          after: { categoryId: category.id, name: category.name },
          meta,
        });
        return { category };
      },
    );
  }

  async updateCategory(
    actor: Actor,
    venueId: string,
    menuId: string,
    categoryId: string,
    input: MenuCategoryUpdateInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertEdit(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        await this.requireDraftMenu(client, venueId, menuId);
        const existing = await this.requireCategoryInMenu(client, venueId, menuId, categoryId);
        const nextName = input.name !== undefined ? input.name : existing.name;
        const duplicate = await client.query<{ id: string }>(
          "select id from category where menu_id = $1 and lower(name) = lower($2) and id <> $3 limit 1",
          [menuId, nextName, categoryId],
        );
        if (duplicate.rows.length > 0) {
          throwFieldProblem(
            "conflict",
            "name",
            "duplicate_category_name",
            "A category with this name already exists in the menu.",
          );
        }
        const nextNameEn =
          input.nameEn !== undefined
            ? input.nameEn?.trim()
              ? input.nameEn.trim()
              : null
            : existing.name_en;
        const nextSort = input.sortOrder ?? existing.sort_order;
        const result = await client.query<CategoryRow>(
          `update category set name = $2, name_en = $3, sort_order = $4
           where id = $1 returning id, menu_id, name, name_en, sort_order`,
          [categoryId, nextName, nextNameEn, nextSort],
        );
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "menu.category_updated",
          entity: "menu",
          entityId: menuId,
          before: {
            categoryId,
            name: existing.name,
            nameEn: existing.name_en,
            sortOrder: existing.sort_order,
          },
          after: {
            categoryId,
            name: nextName,
            nameEn: nextNameEn,
            sortOrder: nextSort,
          },
          meta,
        });
        return { category: requireNonNull(result.rows[0], "Category update returned no row.") };
      },
    );
  }

  async deleteCategory(
    actor: Actor,
    venueId: string,
    menuId: string,
    categoryId: string,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertEdit(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        await this.requireDraftMenu(client, venueId, menuId);
        const existing = await this.requireCategoryInMenu(client, venueId, menuId, categoryId);
        const itemCount = await client.query<{ count: number }>(
          "select count(*)::int as count from menu_item where category_id = $1",
          [categoryId],
        );
        if ((itemCount.rows[0]?.count ?? 0) > 0) {
          throwFieldProblem(
            "conflict",
            "categoryId",
            "category_not_empty",
            "Archive or move the category's items before deleting it.",
          );
        }
        await client.query("delete from category where id = $1", [categoryId]);
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "menu.category_deleted",
          entity: "menu",
          entityId: menuId,
          before: { categoryId, name: existing.name },
          after: { deleted: true, categoryId },
          meta,
        });
        return { deleted: true, id: categoryId };
      },
    );
  }

  private async insertModifierGroupsForItem(
    client: PoolClient,
    params: {
      tenantId: string;
      venueId: string;
      menuItemId: string;
      groups: ReadonlyArray<MenuModifierGroupInput>;
    },
  ): Promise<void> {
    const errors: Array<{ field: string; code: string; message: string }> = [];
    params.groups.forEach((group, index) => {
      errors.push(
        ...modifierGroupRuleIssues(
          { min: group.min, max: group.max ?? null, required: group.required },
          `modifierGroups[${group.id ?? index}]`,
        ),
      );
    });
    if (errors.length > 0) {
      throw new ProblemException("validation", {
        detail: "The modifier groups contain validation errors.",
        errors,
      });
    }
    for (const [groupIndex, groupInput] of params.groups.entries()) {
      const group = await this.insertModifierGroup(client, {
        tenantId: params.tenantId,
        venueId: params.venueId,
        menuItemId: params.menuItemId,
        ...(groupInput.id ? { id: groupInput.id } : {}),
        nameFr: groupInput.nameFr.trim(),
        nameEn: groupInput.nameEn.trim(),
        min: groupInput.min,
        max: groupInput.max ?? null,
        required: groupInput.required,
        sortOrder: groupInput.sortOrder ?? groupIndex + 1,
      });
      for (const [optionIndex, optionInput] of groupInput.options.entries()) {
        await this.insertModifierOption(client, {
          tenantId: params.tenantId,
          venueId: params.venueId,
          groupId: group.id,
          ...(optionInput.id ? { id: optionInput.id } : {}),
          nameFr: optionInput.nameFr.trim(),
          nameEn: optionInput.nameEn.trim(),
          priceDeltaCents: optionInput.priceDeltaCents,
          allergens: optionInput.allergens,
          sortOrder: optionInput.sortOrder ?? optionIndex + 1,
        });
      }
    }
  }

  async createItem(
    actor: Actor,
    venueId: string,
    menuId: string,
    input: MenuItemCreateInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertEdit(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const menu = await this.requireDraftMenu(client, venueId, menuId);
        const category = await this.requireCategoryInMenu(
          client,
          venueId,
          menuId,
          input.categoryId,
        );
        await this.verifyStations(client, venueId, [input.stationId]);
        const maxSort = await client.query<{ max_sort: number }>(
          "select coalesce(max(sort_order), 0)::int as max_sort from menu_item where category_id = $1",
          [category.id],
        );
        const metadata = writeItemMetadata(
          null,
          {
            ...(input.kind !== undefined ? { kind: input.kind } : {}),
            dayparts: input.dayparts,
            channels: input.channels,
            ...(input.channelPrices !== undefined ? { channelPrices: input.channelPrices } : {}),
            ...(input.image !== undefined ? { image: input.image } : {}),
          },
          { kind: "food" },
        );
        const item = await this.insertItemRow(client, {
          tenantId: actor.tenantId,
          venueId,
          categoryId: category.id,
          nameFr: input.nameFr.trim(),
          nameEn: input.nameEn.trim(),
          descriptionFr: input.descriptionFr,
          descriptionEn: input.descriptionEn,
          priceCents: input.priceCents,
          costCents: input.costCents,
          taxClass: input.taxClass,
          allergens: input.allergens,
          dietary: input.dietary,
          available: input.available,
          stationId: input.stationId ?? null,
          metadata,
          sortOrder: input.sortOrder ?? (maxSort.rows[0]?.max_sort ?? 0) + 1,
          deletedAt: input.archived ? new Date() : null,
        });
        await this.insertModifierGroupsForItem(client, {
          tenantId: actor.tenantId,
          venueId,
          menuItemId: item.id,
          groups: input.modifierGroups,
        });
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "menu.item_created",
          entity: "menu",
          entityId: menuId,
          after: {
            itemId: item.id,
            categoryId: category.id,
            nameFr: item.name_fr,
            nameEn: item.name_en,
            priceCents: item.price_cents,
            costCents: item.cost_cents,
          },
          meta,
        });
        const tree = await this.loadMenuTree(client, venueId, menu);
        return { item: this.findSerializedItem(tree, item.id) };
      },
    );
  }

  async updateItem(
    actor: Actor,
    venueId: string,
    menuId: string,
    itemId: string,
    input: MenuItemUpdateInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertEdit(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const menu = await this.requireDraftMenu(client, venueId, menuId);
        const existing = await this.requireItemInMenu(client, venueId, menuId, itemId);
        if (input.categoryId !== undefined) {
          await this.requireCategoryInMenu(client, venueId, menuId, input.categoryId);
        }
        if (input.stationId !== undefined) {
          await this.verifyStations(client, venueId, [input.stationId]);
        }
        const metadata = writeItemMetadata(
          existing.metadata ?? {},
          {
            ...(input.kind !== undefined ? { kind: input.kind } : {}),
            ...(input.dayparts !== undefined ? { dayparts: input.dayparts } : {}),
            ...(input.channels !== undefined ? { channels: input.channels } : {}),
            ...(input.channelPrices !== undefined ? { channelPrices: input.channelPrices } : {}),
            ...(input.image !== undefined ? { image: input.image } : {}),
          },
          { kind: "food" },
        );
        const nextDeletedAt =
          input.archived === true
            ? (existing.deleted_at ?? new Date())
            : input.archived === false
              ? null
              : existing.deleted_at;
        const nextTaxClass = input.taxClass ?? existing.tax_class;
        const nextAllergens =
          input.allergens !== undefined
            ? normalizeMenuAllergens(input.allergens)
            : asStringArray(existing.allergens);
        const nextDietary =
          input.dietary !== undefined
            ? normalizeDietaryTags(input.dietary)
            : asStringArray(existing.dietary);
        const result = await client.query<ItemRow>(
          `update menu_item set
             category_id = $2,
             name_fr = $3,
             name_en = $4,
             description_fr = $5,
             description_en = $6,
             price_cents = $7,
             cost_cents = $8,
             tax_class = $9,
             allergens = $10::jsonb,
             dietary = $11::jsonb,
             available = $12,
             station_id = $13,
             metadata = $14::jsonb,
             sort_order = $15,
             deleted_at = $16,
             updated_at = now()
           where id = $1
           returning ${ITEM_COLUMNS}`,
          [
            itemId,
            input.categoryId ?? existing.category_id,
            input.nameFr !== undefined ? input.nameFr.trim() : existing.name_fr,
            input.nameEn !== undefined ? input.nameEn.trim() : existing.name_en,
            input.descriptionFr ?? existing.description_fr,
            input.descriptionEn ?? existing.description_en,
            input.priceCents ?? existing.price_cents,
            input.costCents ?? existing.cost_cents,
            nextTaxClass,
            JSON.stringify(nextAllergens),
            JSON.stringify(nextDietary),
            input.available ?? existing.available,
            input.stationId !== undefined ? input.stationId : existing.station_id,
            JSON.stringify(metadata),
            input.sortOrder ?? existing.sort_order,
            nextDeletedAt,
          ],
        );
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "menu.item_updated",
          entity: "menu",
          entityId: menuId,
          before: {
            itemId,
            nameFr: existing.name_fr,
            nameEn: existing.name_en,
            priceCents: existing.price_cents,
            costCents: existing.cost_cents,
            taxClass: existing.tax_class,
            stationId: existing.station_id,
            archived: existing.deleted_at !== null,
          },
          after: {
            itemId,
            changedFields: Object.keys(input),
            nameFr: result.rows[0]?.name_fr,
            nameEn: result.rows[0]?.name_en,
            priceCents: result.rows[0]?.price_cents,
            costCents: result.rows[0]?.cost_cents,
            taxClass: result.rows[0]?.tax_class,
            stationId: result.rows[0]?.station_id,
            archived: nextDeletedAt !== null,
          },
          meta,
        });
        const tree = await this.loadMenuTree(client, venueId, menu);
        return { item: this.findSerializedItem(tree, itemId) };
      },
    );
  }

  async deleteItem(
    actor: Actor,
    venueId: string,
    menuId: string,
    itemId: string,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertEdit(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const menu = await this.requireDraftMenu(client, venueId, menuId);
        const existing = await this.requireItemInMenu(client, venueId, menuId, itemId);
        const references = await client.query<{ count: number }>(
          "select count(*)::int as count from order_item where menu_item_id = $1",
          [itemId],
        );
        if (!existing.deleted_at) {
          await client.query(
            `update menu_item
             set deleted_at = now(), available = false, updated_at = now()
             where id = $1`,
            [itemId],
          );
        }
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "menu.item_archived",
          entity: "menu",
          entityId: menuId,
          before: { itemId, archived: existing.deleted_at !== null, available: existing.available },
          after: {
            itemId,
            archived: true,
            orderReferences: references.rows[0]?.count ?? 0,
            hardDeleted: false,
          },
          meta,
        });
        const tree = await this.loadMenuTree(client, venueId, menu);
        return { item: this.findSerializedItem(tree, itemId), archived: true };
      },
    );
  }

  async createModifierGroup(
    actor: Actor,
    venueId: string,
    menuId: string,
    itemId: string,
    input: MenuModifierGroupCreateInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertEdit(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const menu = await this.requireDraftMenu(client, venueId, menuId);
        await this.requireItemInMenu(client, venueId, menuId, itemId);
        const ruleIssues = modifierGroupRuleIssues(
          { min: input.min, max: input.max ?? null, required: input.required },
          "modifierGroup",
        );
        if (ruleIssues.length > 0) {
          throw new ProblemException("validation", {
            detail: "The modifier group contains validation errors.",
            errors: ruleIssues,
          });
        }
        const maxSort = await client.query<{ max_sort: number }>(
          "select coalesce(max(sort_order), 0)::int as max_sort from modifier_group where menu_item_id = $1",
          [itemId],
        );
        const group = await this.insertModifierGroup(client, {
          tenantId: actor.tenantId,
          venueId,
          menuItemId: itemId,
          nameFr: input.nameFr.trim(),
          nameEn: input.nameEn.trim(),
          min: input.min,
          max: input.max ?? null,
          required: input.required,
          sortOrder: input.sortOrder ?? (maxSort.rows[0]?.max_sort ?? 0) + 1,
        });
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "menu.modifier_group_created",
          entity: "menu",
          entityId: menuId,
          after: {
            groupId: group.id,
            itemId,
            nameFr: group.name_fr,
            min: group.min,
            max: group.max,
          },
          meta,
        });
        const tree = await this.loadMenuTree(client, venueId, menu);
        return { modifierGroup: this.findSerializedGroup(tree, group.id) };
      },
    );
  }

  async updateModifierGroup(
    actor: Actor,
    venueId: string,
    menuId: string,
    groupId: string,
    input: MenuModifierGroupUpdateInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertEdit(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const menu = await this.requireDraftMenu(client, venueId, menuId);
        const existing = await this.requireGroupInMenu(client, venueId, menuId, groupId);
        const nextMin = input.min ?? existing.min;
        const nextMax = input.max !== undefined ? input.max : existing.max;
        const nextRequired = input.required ?? existing.required;
        const ruleIssues = modifierGroupRuleIssues(
          { min: nextMin, max: nextMax, required: nextRequired },
          "modifierGroup",
        );
        if (ruleIssues.length > 0) {
          throw new ProblemException("validation", {
            detail: "The modifier group contains validation errors.",
            errors: ruleIssues,
          });
        }
        const nextNameFr = input.nameFr !== undefined ? input.nameFr.trim() : existing.name_fr;
        const nextNameEn = input.nameEn !== undefined ? input.nameEn.trim() : existing.name_en;
        const nextSort = input.sortOrder ?? existing.sort_order;
        await client.query(
          `update modifier_group
           set name_fr = $2, name_en = $3, min = $4, max = $5, required = $6, sort_order = $7
           where id = $1`,
          [groupId, nextNameFr, nextNameEn, nextMin, nextMax, nextRequired, nextSort],
        );
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "menu.modifier_group_updated",
          entity: "menu",
          entityId: menuId,
          before: {
            groupId,
            nameFr: existing.name_fr,
            nameEn: existing.name_en,
            min: existing.min,
            max: existing.max,
            required: existing.required,
          },
          after: {
            groupId,
            nameFr: nextNameFr,
            nameEn: nextNameEn,
            min: nextMin,
            max: nextMax,
            required: nextRequired,
          },
          meta,
        });
        const tree = await this.loadMenuTree(client, venueId, menu);
        return { modifierGroup: this.findSerializedGroup(tree, groupId) };
      },
    );
  }

  async deleteModifierGroup(
    actor: Actor,
    venueId: string,
    menuId: string,
    groupId: string,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertEdit(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        await this.requireDraftMenu(client, venueId, menuId);
        const existing = await this.requireGroupInMenu(client, venueId, menuId, groupId);
        await client.query("delete from modifier_group where id = $1", [groupId]);
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "menu.modifier_group_deleted",
          entity: "menu",
          entityId: menuId,
          before: {
            groupId,
            itemId: existing.menu_item_id,
            nameFr: existing.name_fr,
            min: existing.min,
            max: existing.max,
          },
          after: { deleted: true, groupId },
          meta,
        });
        return { deleted: true, id: groupId };
      },
    );
  }

  async createModifierOption(
    actor: Actor,
    venueId: string,
    menuId: string,
    groupId: string,
    input: MenuModifierOptionCreateInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertEdit(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const menu = await this.requireDraftMenu(client, venueId, menuId);
        await this.requireGroupInMenu(client, venueId, menuId, groupId);
        const maxSort = await client.query<{ max_sort: number }>(
          "select coalesce(max(sort_order), 0)::int as max_sort from modifier_option where group_id = $1",
          [groupId],
        );
        const option = await this.insertModifierOption(client, {
          tenantId: actor.tenantId,
          venueId,
          groupId,
          nameFr: input.nameFr.trim(),
          nameEn: input.nameEn.trim(),
          priceDeltaCents: input.priceDeltaCents,
          allergens: input.allergens,
          sortOrder: input.sortOrder ?? (maxSort.rows[0]?.max_sort ?? 0) + 1,
        });
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "menu.modifier_option_created",
          entity: "menu",
          entityId: menuId,
          after: {
            optionId: option.id,
            groupId,
            nameFr: option.name_fr,
            priceDeltaCents: option.price_delta_cents,
          },
          meta,
        });
        const tree = await this.loadMenuTree(client, venueId, menu);
        return { modifierOption: this.findSerializedOption(tree, option.id) };
      },
    );
  }

  async updateModifierOption(
    actor: Actor,
    venueId: string,
    menuId: string,
    optionId: string,
    input: MenuModifierOptionUpdateInput,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertEdit(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        const menu = await this.requireDraftMenu(client, venueId, menuId);
        const existing = await this.requireOptionInMenu(client, venueId, menuId, optionId);
        const nextNameFr = input.nameFr !== undefined ? input.nameFr.trim() : existing.name_fr;
        const nextNameEn = input.nameEn !== undefined ? input.nameEn.trim() : existing.name_en;
        const nextDelta = input.priceDeltaCents ?? existing.price_delta_cents;
        const nextAllergens =
          input.allergens !== undefined
            ? normalizeMenuAllergens(input.allergens)
            : asStringArray(existing.allergens);
        const nextSort = input.sortOrder ?? existing.sort_order;
        await client.query(
          `update modifier_option
           set name_fr = $2, name_en = $3, price_delta_cents = $4, allergens = $5::jsonb,
               sort_order = $6
           where id = $1`,
          [optionId, nextNameFr, nextNameEn, nextDelta, JSON.stringify(nextAllergens), nextSort],
        );
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "menu.modifier_option_updated",
          entity: "menu",
          entityId: menuId,
          before: {
            optionId,
            nameFr: existing.name_fr,
            nameEn: existing.name_en,
            priceDeltaCents: existing.price_delta_cents,
            allergens: existing.allergens,
          },
          after: {
            optionId,
            nameFr: nextNameFr,
            nameEn: nextNameEn,
            priceDeltaCents: nextDelta,
            allergens: nextAllergens,
          },
          meta,
        });
        const tree = await this.loadMenuTree(client, venueId, menu);
        return { modifierOption: this.findSerializedOption(tree, optionId) };
      },
    );
  }

  async deleteModifierOption(
    actor: Actor,
    venueId: string,
    menuId: string,
    optionId: string,
    meta: RequestMeta,
  ): Promise<Record<string, unknown>> {
    await this.assertEdit(actor, venueId, meta);
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await this.loadVenue(client, venueId);
        await this.requireDraftMenu(client, venueId, menuId);
        const existing = await this.requireOptionInMenu(client, venueId, menuId, optionId);
        const group = await client.query<{ min: number; required: boolean; option_count: number }>(
          `select mg.min, mg.required,
                  (select count(*)::int from modifier_option mo where mo.group_id = mg.id) as option_count
           from modifier_group mg where mg.id = $1`,
          [existing.group_id],
        );
        const groupRow = group.rows[0];
        if (groupRow && groupRow.option_count - 1 < groupRow.min) {
          throwFieldProblem(
            "validation",
            "options",
            "modifier_options_below_min",
            "The group cannot have fewer options than its minimum selection.",
          );
        }
        await client.query("delete from modifier_option where id = $1", [optionId]);
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "menu.modifier_option_deleted",
          entity: "menu",
          entityId: menuId,
          before: {
            optionId,
            groupId: existing.group_id,
            nameFr: existing.name_fr,
            priceDeltaCents: existing.price_delta_cents,
          },
          after: { deleted: true, optionId },
          meta,
        });
        return { deleted: true, id: optionId };
      },
    );
  }

  async publishMenu(
    actor: Actor,
    venueId: string,
    menuId: string,
    meta: RequestMeta,
  ): Promise<MenuTree> {
    await this.assertEdit(actor, venueId, meta);
    const outcome = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const menu = await this.requireMenu(client, venueId, menuId, true);
        if (menu.status === "published") {
          throwFieldProblem(
            "conflict",
            "id",
            "menu_already_published",
            "This menu version is already published and immutable.",
          );
        }
        if (menu.status !== "draft") {
          throwFieldProblem(
            "conflict",
            "id",
            "menu_not_publishable",
            `Menu status "${menu.status}" cannot be published.`,
          );
        }
        const tree = await this.loadMenuTree(client, venueId, menu);
        const stationIds = new Set(tree.stations.map((station) => station.id));
        const validationInput: MenuValidationInput = {
          categories: tree.categories.map((category) => ({
            id: category.id,
            name: category.name,
            nameEn: category.nameEn,
            items: category.items.map((item) => ({
              id: item.id,
              categoryId: item.categoryId,
              nameFr: item.nameFr,
              nameEn: item.nameEn,
              descriptionFr: item.descriptionFr,
              descriptionEn: item.descriptionEn,
              priceCents: item.priceCents,
              costCents: item.costCents,
              taxClass: item.taxClass,
              stationId: item.stationId,
              allergens: item.allergens,
              dayparts: item.dayparts,
              channels: item.channels,
              channelPrices: item.channelPrices,
              image: item.image,
              archived: item.archived,
              modifierGroups: item.modifierGroups.map((group) => ({
                id: group.id,
                nameFr: group.nameFr,
                nameEn: group.nameEn,
                min: group.min,
                max: group.max,
                required: group.required,
                options: group.options.map((option) => ({
                  id: option.id,
                  nameFr: option.nameFr,
                  nameEn: option.nameEn,
                  priceDeltaCents: option.priceDeltaCents,
                })),
              })),
            })),
          })),
        };
        const issues = validateMenuForPublish(validationInput);
        for (const category of tree.categories) {
          for (const item of category.items) {
            if (!item.archived && item.stationId && !stationIds.has(item.stationId)) {
              issues.push({
                field: `items[${item.id}].stationId`,
                code: "item_station_not_found",
                message: "Item station does not exist at this venue.",
                itemId: item.id,
              });
            }
          }
        }
        if (issues.length > 0) {
          throw new ProblemException("validation", {
            detail: "The menu cannot be published until the highlighted fields are fixed.",
            errors: issues.map((issue) => ({
              field: issue.field,
              code: issue.code,
              message: issue.message,
            })),
          });
        }
        const published = await client.query<{ published_at: Date }>(
          `update menu set status = 'published', published_at = now(), updated_at = now()
           where id = $1 returning published_at`,
          [menuId],
        );
        const publishedAt = published.rows[0]?.published_at ?? new Date();
        const publishedIso = new Date(publishedAt).toISOString();
        const summary = tree.summary;
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "menu.published",
          entity: "menu",
          entityId: menuId,
          before: {
            menuId,
            name: menu.name,
            version: menu.version,
            status: "draft",
          },
          after: {
            menuId,
            name: menu.name,
            version: menu.version,
            status: "published",
            publishedAt: publishedIso,
            ...summary,
          },
          meta,
        });
        const event: MenuPublishedEvent = {
          type: "menu.published",
          venueId,
          menuId,
          name: menu.name,
          version: menu.version,
          publishedAt: publishedIso,
          summary,
        };
        const payload = {
          type: event.type,
          venueId,
          menuId,
          name: event.name,
          version: event.version,
          publishedAt: event.publishedAt,
          summary,
        };
        const payloadHash = createHash("sha256").update(JSON.stringify(payload)).digest("hex");
        await client.query(
          `insert into sync_outbox
             (id, tenant_id, venue_id, aggregate_type, aggregate_id, event_type, payload,
              payload_hash, idempotency_key, status)
           values ($1, $2, $3, 'menu', $4, 'menu.published', $5::jsonb, $6, $7, 'pending')`,
          [
            newId("sbo"),
            actor.tenantId,
            venueId,
            menuId,
            JSON.stringify(payload),
            payloadHash,
            `menu.published:${menuId}:${menu.version}`,
          ],
        );
        const refreshed = await this.requireMenu(client, venueId, menuId);
        const loadedTree = await this.loadMenuTree(client, venueId, refreshed);
        return { tree: loadedTree, event };
      },
    );
    this.events.publish(venueId, outcome.event);
    await this.lightspeed.onMenuPublished({
      tenantId: actor.tenantId,
      venueId,
      menuId: outcome.event.menuId,
      version: outcome.event.version,
      publishedAt: outcome.event.publishedAt,
      actorId: actor.userId,
      meta,
    });
    return outcome.tree;
  }

  async getAllergenSheet(
    actor: Actor,
    venueId: string,
    query: MenuAllergenSheetQuery,
    meta: RequestMeta,
  ): Promise<Record<string, unknown> | { format: "csv"; filename: string; content: string }> {
    await this.assertRead(actor, venueId, meta);
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId },
      async (client) => {
        const venue = await this.loadVenue(client, venueId);
        const items: Array<{
          id: string;
          nameFr: string;
          nameEn: string;
          categoryNameFr: string;
          categoryNameEn: string;
          allergens: string[];
          archived: boolean;
        }> = [];
        if (query.menuId) {
          const menu = await this.requireMenu(client, venueId, query.menuId);
          const tree = await this.loadMenuTree(client, venueId, menu);
          for (const category of tree.categories) {
            for (const item of category.items) {
              if (item.archived) {
                continue;
              }
              items.push({
                id: item.id,
                nameFr: item.nameFr,
                nameEn: item.nameEn,
                categoryNameFr: category.name,
                categoryNameEn: category.nameEn ?? category.name,
                allergens: item.allergens,
                archived: item.archived,
              });
            }
          }
        } else {
          const menus = await this.latestPublishedRows(client, venueId);
          for (const menu of menus) {
            const tree = await this.loadMenuTree(client, venueId, menu);
            for (const category of tree.categories) {
              for (const item of category.items) {
                if (item.archived) {
                  continue;
                }
                if (item.kind !== "food" && item.taxClass !== "prepared_food") {
                  continue;
                }
                items.push({
                  id: item.id,
                  nameFr: item.nameFr,
                  nameEn: item.nameEn,
                  categoryNameFr: category.name,
                  categoryNameEn: category.nameEn ?? category.name,
                  allergens: item.allergens,
                  archived: item.archived,
                });
              }
            }
          }
        }
        const matrix = buildAllergenMatrix(items);
        if (query.format === "csv") {
          return {
            format: "csv" as const,
            filename: `vif-allergens-${venue.id}.csv`,
            content: allergenMatrixCsv(matrix),
          };
        }
        return {
          venue: this.venuePayload(venue),
          generatedAt: new Date().toISOString(),
          menuId: query.menuId ?? null,
          matrix,
        };
      },
    );
    return result;
  }

  private publicMenuMetadata(metadata: Record<string, unknown>): Record<string, unknown> {
    const allowedKeys = [
      "kind",
      "producer",
      "vintage",
      "region",
      "appellation",
      "type",
      "byGlass",
      "glassDefault",
      "glassPriceCents",
      "bottlePriceCents",
      "natural",
      "tastingNoteFr",
      "tastingNoteEn",
    ];
    const result: Record<string, unknown> = {};
    for (const key of allowedKeys) {
      if (metadata[key] !== undefined) {
        result[key] = metadata[key];
      }
    }
    return result;
  }

  async getPublicMenu(slug: string, query: PublicMenuQuery): Promise<Record<string, unknown>> {
    const venue = await this.loadVenueBySlug(slug);
    return this.database.withAppContext({ tenantId: venue.tenant_id }, async (client) => {
      const txVenue = await this.loadVenue(client, venue.id);
      const menus = await this.latestPublishedRows(client, venue.id);
      const channel = query.channel ?? "qr";
      const menuFilter = query.menu ? query.menu.trim().toLowerCase() : null;
      const soldOutRows = await client.query<{ menu_item_id: string }>(
        "select distinct menu_item_id from item_86 where venue_id = $1 and ended_at is null",
        [venue.id],
      );
      const soldOutIds = new Set(soldOutRows.rows.map((row) => row.menu_item_id));
      const allergenSources: Array<{
        id: string;
        nameFr: string;
        nameEn: string;
        categoryNameFr: string;
        categoryNameEn: string;
        allergens: string[];
        archived: boolean;
      }> = [];
      const publicMenus: Array<Record<string, unknown>> = [];

      for (const menu of menus) {
        if (menuFilter && menu.name.trim().toLowerCase() !== menuFilter) {
          continue;
        }
        const tree = await this.loadMenuTree(client, venue.id, menu);
        const categories: Array<Record<string, unknown>> = [];
        for (const category of tree.categories) {
          const publicItems: Array<Record<string, unknown>> = [];
          for (const item of category.items) {
            if (item.archived || !item.available) {
              continue;
            }
            if (item.kind === "food" || item.taxClass === "prepared_food") {
              allergenSources.push({
                id: item.id,
                nameFr: item.nameFr,
                nameEn: item.nameEn,
                categoryNameFr: category.name,
                categoryNameEn: category.nameEn ?? category.name,
                allergens: item.allergens,
                archived: item.archived,
              });
            }
            if (item.channels.length > 0 && !item.channels.includes(channel)) {
              continue;
            }
            if (
              query.daypart &&
              item.dayparts.length > 0 &&
              !item.dayparts.includes(query.daypart)
            ) {
              continue;
            }
            const soldOut = soldOutIds.has(item.id);
            const priceCents = resolveMenuItemPriceCents(item, channel);
            publicItems.push({
              id: item.id,
              categoryId: item.categoryId,
              nameFr: item.nameFr,
              nameEn: item.nameEn,
              descriptionFr: item.descriptionFr,
              descriptionEn: item.descriptionEn,
              priceCents,
              basePriceCents: item.priceCents,
              available: !soldOut,
              soldOut,
              allergens: item.allergens,
              dietary: item.dietary,
              image: item.image,
              kind: item.kind,
              metadata: this.publicMenuMetadata(item.metadata),
              modifierGroups: item.modifierGroups.map((group) => ({
                id: group.id,
                nameFr: group.nameFr,
                nameEn: group.nameEn,
                min: group.min,
                max: group.max,
                required: group.required,
                options: group.options.map((option) => ({
                  id: option.id,
                  nameFr: option.nameFr,
                  nameEn: option.nameEn,
                  priceDeltaCents: option.priceDeltaCents,
                  allergens: option.allergens,
                })),
              })),
            });
          }
          if (publicItems.length > 0) {
            categories.push({
              id: category.id,
              name: category.name,
              nameEn: category.nameEn,
              sortOrder: category.sortOrder,
              items: publicItems,
            });
          }
        }
        publicMenus.push({
          id: tree.id,
          name: tree.name,
          locale: tree.locale,
          version: tree.version,
          publishedAt: tree.publishedAt,
          categories,
        });
      }

      const matrix = buildAllergenMatrix(allergenSources);
      return {
        venue: this.venuePayload(txVenue),
        generatedAt: new Date().toISOString(),
        locale: query.locale ?? "fr-CA",
        channel,
        menus: publicMenus,
        allergenMatrix: matrix,
      };
    });
  }
}
