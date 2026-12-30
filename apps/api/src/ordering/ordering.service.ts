import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { createOrderWithCheck, recalculateCheckTotals } from "@vif/db";
import {
  type AllergenConflict,
  canonicalAllergens,
  defaultCourseForMenuItem,
  normalizeSelectedOptionIds,
  type OrderCourse,
  type OrderingGuestAllergy,
  orderingAllergenConflicts,
  orderLineAllergens,
  orderLineUnitPriceCents,
  requiresManagerApproval,
  resolveKdsStation,
  stableStringify,
  validateOrderingModifiers,
} from "@vif/domain";
import type { PoolClient } from "pg";
import { appendAudit } from "../audit/audit.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { DatabaseService } from "../database/database.service.js";
import { LightspeedService } from "../integrations/lightspeed.service.js";
import { ProblemException, type ProblemFieldError } from "../problem.js";
import { RealtimeService } from "../realtime/realtime.service.js";
import type { SendOrderInput, SendOrderItemInput } from "./ordering.js";

interface VenueRow {
  id: string;
  name: string;
  timezone: string;
  currency: string;
  server_now: Date;
}

interface SessionListRow {
  id: string;
  table_id: string;
  table_label: string;
  section_name: string | null;
  covers: number;
  guest_id: string | null;
  guest_name: string | null;
  server_id: string | null;
  server_name: string | null;
  opened_at: Date;
  order_id: string | null;
  check_id: string | null;
  check_total_cents: number | null;
  allergies: unknown;
}

interface MenuRow {
  id: string;
  name: string;
  locale: string;
  version: number;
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
  tax_class: string;
  allergens: unknown;
  dietary: unknown;
  available: boolean;
  station_id: string | null;
  metadata: Record<string, unknown> | null;
  sort_order: number;
  deleted_at: Date | null;
  category_name: string | null;
  category_name_en: string | null;
  station_name: string | null;
}

interface ModifierRow {
  group_id: string;
  menu_item_id: string;
  group_name_fr: string;
  group_name_en: string;
  min: number;
  max: number | null;
  required: boolean;
  group_sort_order: number;
  option_id: string | null;
  option_name_fr: string | null;
  option_name_en: string | null;
  price_delta_cents: number | null;
  option_allergens: unknown;
  option_sort_order: number | null;
}

interface StationRow {
  id: string;
  name: string;
}

interface Item86Row {
  menu_item_id: string;
  reason: string;
}

interface OrderingAllergy {
  allergen: string;
  severity: string;
}

export interface OrderingModifierOptionDto {
  id: string;
  nameFr: string;
  nameEn: string;
  priceDeltaCents: number;
  allergens: string[];
  sortOrder: number;
}

export interface OrderingModifierGroupDto {
  id: string;
  nameFr: string;
  nameEn: string;
  min: number;
  max: number | null;
  required: boolean;
  sortOrder: number;
  options: OrderingModifierOptionDto[];
}

export interface OrderingItemDto {
  id: string;
  categoryId: string;
  nameFr: string;
  nameEn: string;
  descriptionFr: string;
  descriptionEn: string;
  priceCents: number;
  taxClass: string;
  allergens: string[];
  dietary: string[];
  available: boolean;
  is86: boolean;
  kind: string;
  defaultCourse: OrderCourse;
  stationId: string | null;
  stationName: string | null;
  sortOrder: number;
  modifierGroups: OrderingModifierGroupDto[];
}

export interface OrderingCategoryDto {
  id: string;
  menuId: string;
  menuName: string;
  name: string;
  nameEn: string | null;
  sortOrder: number;
  items: OrderingItemDto[];
}

export interface OrderingTableDto {
  sessionId: string;
  tableId: string;
  tableLabel: string;
  sectionName: string | null;
  covers: number;
  guestId: string | null;
  guestName: string | null;
  serverId: string | null;
  serverName: string | null;
  openedAt: string;
  orderId: string | null;
  checkId: string | null;
  checkTotalCents: number;
  allergies: OrderingAllergy[];
}

export interface OrderingSnapshot {
  venue: { id: string; name: string; timezone: string; currency: string };
  serverTime: string;
  tables: OrderingTableDto[];
  menu: {
    menus: Array<{ id: string; name: string; locale: string; version: number }>;
    categories: OrderingCategoryDto[];
  };
  items86: string[];
  stations: Array<{ id: string; name: string }>;
}

interface SendSessionRow {
  id: string;
  table_id: string;
  table_label: string;
  table_status: string;
  guest_id: string | null;
  guest_name: string | null;
  covers: number;
  server_id: string | null;
  status: string;
}

interface SendOrderRow {
  id: string;
  status: string;
  server_id: string | null;
}

interface SendCheckRow {
  id: string;
  status: string;
}

interface ExistingSendRow {
  id: string;
  order_id: string;
  table_session_id: string;
  request_hash: string;
}

interface ApprovalRow {
  id: string;
  purpose: string;
  approved_by: string | null;
  metadata: Record<string, unknown> | null;
  consumed_at: Date | null;
  active: boolean;
}

interface SendItemRow {
  id: string;
  menu_item_id: string;
  seat: number | null;
  course: string;
  qty: number;
  status: string;
  notes: string | null;
  price_cents: number;
  name_fr: string;
  name_en: string;
  station_id: string | null;
  station_name: string | null;
  modifiers: unknown;
  item_allergens: unknown;
  modifier_allergens: unknown;
}

interface SendHeaderRow {
  send_id: string;
  order_id: string;
  table_session_id: string;
  table_id: string;
  table_label: string;
  check_id: string | null;
  subtotal_cents: number | null;
  discount_cents: number | null;
  gst_cents: number | null;
  qst_cents: number | null;
  tax_cents: number | null;
  service_charge_cents: number | null;
  total_cents: number | null;
}

interface SendTotalsDto {
  subtotalCents: number;
  discountCents: number;
  gstCents: number;
  qstCents: number;
  taxCents: number;
  serviceChargeCents: number;
  totalCents: number;
}

interface SendModifierDto {
  optionId: string;
  priceDeltaCents: number;
}

interface SendItemDto {
  id: string;
  menuItemId: string;
  nameFr: string;
  nameEn: string;
  seat: number | null;
  course: OrderCourse;
  qty: number;
  status: string;
  notes: string | null;
  priceCents: number;
  unitPriceCents: number;
  stationId: string | null;
  stationName: string | null;
  modifiers: SendModifierDto[];
  modifierOptionIds: string[];
  allergens: string[];
}

export interface OrderingSendResult {
  sendId: string;
  orderId: string;
  tableSessionId: string;
  tableId: string;
  tableLabel: string;
  checkId: string | null;
  duplicate: boolean;
  eventId: string | null;
  items: SendItemDto[];
  totals: SendTotalsDto;
}

interface UndoSendHeaderRow {
  id: string;
  order_id: string;
  table_session_id: string;
  created_at: Date;
  actor_id: string | null;
  order_server_id: string | null;
  order_status: string;
  session_server_id: string | null;
  table_id: string;
  table_label: string;
  within_grace: boolean;
}

interface UndoSendItemRow {
  id: string;
  status: string;
  kds_advanced: boolean;
}

export interface UndoSendResult {
  sendId: string;
  orderId: string;
  tableSessionId: string;
  tableId: string;
  tableLabel: string;
  voidedItemIds: string[];
  eventIds: string[];
  totals: SendTotalsDto;
}

interface PreparedLine {
  input: SendOrderItemInput;
  index: number;
  item: ItemRow;
  modifiers: ModifierRow[];
  selectedOptionIds: string[];
  unitPriceCents: number;
  allergens: string[];
  notes: string | null;
  conflicts: AllergenConflict[];
  needsApproval: boolean;
  approvalId: string | null;
}

const UUID_COMPACT_LENGTH = 16;

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll("-", "").slice(0, UUID_COMPACT_LENGTH)}`;
}

function toIso(value: Date | string): string {
  return new Date(value).toISOString();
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

function parseAllergies(value: unknown): OrderingAllergy[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: OrderingAllergy[] = [];
  for (const entry of value) {
    if (
      isRecord(entry) &&
      typeof entry.allergen === "string" &&
      typeof entry.severity === "string"
    ) {
      result.push({ allergen: entry.allergen, severity: entry.severity });
    }
  }
  return result;
}

function parseModifiers(value: unknown): SendModifierDto[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: SendModifierDto[] = [];
  for (const entry of value) {
    if (
      isRecord(entry) &&
      typeof entry.optionId === "string" &&
      typeof entry.priceDeltaCents === "number"
    ) {
      result.push({ optionId: entry.optionId, priceDeltaCents: entry.priceDeltaCents });
    }
  }
  return result;
}

function flattenAllergens(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: string[] = [];
  for (const entry of value) {
    if (Array.isArray(entry)) {
      result.push(...asStringArray(entry));
    } else if (typeof entry === "string") {
      result.push(entry);
    }
  }
  return result;
}

function validationProblem(
  detail: string,
  errors: ReadonlyArray<ProblemFieldError>,
): ProblemException {
  return new ProblemException("validation", { detail, errors });
}

function fieldProblem(
  code: "conflict" | "not_found" | "validation",
  field: string,
  fieldCode: string,
  detail: string,
): ProblemException {
  return new ProblemException(code, {
    detail,
    errors: [{ field, code: fieldCode, message: detail }],
  });
}

function requestHashFor(input: SendOrderInput): string {
  const normalized = {
    tableSessionId: input.tableSessionId,
    items: input.items.map((item) => ({
      menuItemId: item.menuItemId,
      seat: item.seat ?? null,
      course: item.course,
      qty: item.qty,
      notes: item.notes?.trim() ?? "",
      modifierOptionIds: normalizeSelectedOptionIds(item.modifierOptionIds),
      allergenAcknowledged: item.allergenAcknowledged === true,
      approvalId: item.approvalId ?? null,
    })),
  };
  return createHash("sha256").update(stableStringify(normalized)).digest("hex");
}

@Injectable()
export class OrderingService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
    @Inject(LightspeedService) private readonly lightspeed: LightspeedService,
  ) {}

  async getOrdering(actor: Actor, venueId: string, meta: RequestMeta): Promise<OrderingSnapshot> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "take_order_send_to_kitchen", { readOnly: true }, meta, {
      venueId,
    });

    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const venueResult = await client.query<VenueRow>(
          "select id, name, timezone, currency, now() as server_now from venue where id = $1",
          [venueId],
        );
        const venue = venueResult.rows[0];
        if (!venue) {
          throw new ProblemException("not_found", { detail: "Venue not found." });
        }

        const sessionResult = await client.query<SessionListRow>(
          `select ts.id, ts.table_id, t.label as table_label, s.name as section_name,
                  ts.covers, ts.guest_id, g.name as guest_name, ts.server_id,
                  u.name as server_name, ts.opened_at, o.id as order_id,
                  c.id as check_id, c.total_cents as check_total_cents,
                  coalesce((
                    select json_agg(json_build_object('allergen', ga.allergen, 'severity', ga.severity)
                                    order by ga.allergen)
                    from guest_allergy ga where ga.guest_id = ts.guest_id
                  ), '[]'::json) as allergies
           from table_session ts
           join "table" t on t.id = ts.table_id
           left join section s on s.id = t.section_id
           left join guest g on g.id = ts.guest_id
           left join app_user u on u.id = ts.server_id
           left join lateral (
             select o.id from "order" o
             where o.table_session_id = ts.id and o.status = 'open'
             order by o.opened_at asc, o.id asc
             limit 1
           ) o on true
           left join lateral (
             select c.id, c.total_cents from "check" c
             where c.order_id = o.id and c.status = 'open'
             order by c.created_at asc, c.id asc
             limit 1
           ) c on true
           where ts.venue_id = $1 and ts.status = 'open'
           order by t.label asc, ts.opened_at asc, ts.id asc`,
          [venueId],
        );

        const tables: OrderingTableDto[] = sessionResult.rows.map((row) => ({
          sessionId: row.id,
          tableId: row.table_id,
          tableLabel: row.table_label,
          sectionName: row.section_name,
          covers: row.covers,
          guestId: row.guest_id,
          guestName: row.guest_name,
          serverId: row.server_id,
          serverName: row.server_name,
          openedAt: toIso(row.opened_at),
          orderId: row.order_id,
          checkId: row.check_id,
          checkTotalCents: Number(row.check_total_cents ?? 0),
          allergies: parseAllergies(row.allergies),
        }));

        const stationResult = await client.query<StationRow>(
          "select id, name from station where venue_id = $1 order by sort_order asc, name asc",
          [venueId],
        );
        const stations = stationResult.rows;

        const menuResult = await client.query<MenuRow>(
          `select m.id, m.name, m.locale, m.version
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
        const menus = menuResult.rows;
        const menuIds = menus.map((menu) => menu.id);

        const categoryResult =
          menuIds.length > 0
            ? await client.query<CategoryRow>(
                `select id, menu_id, name, name_en, sort_order
                 from category where menu_id = any($1::text[])
                 order by sort_order asc, id asc`,
                [menuIds],
              )
            : { rows: [] as CategoryRow[] };
        const categories = categoryResult.rows;
        const categoryIds = categories.map((category) => category.id);

        const itemResult =
          categoryIds.length > 0
            ? await client.query<ItemRow>(
                `select mi.id, mi.category_id, mi.name_fr, mi.name_en, mi.description_fr,
                        mi.description_en, mi.price_cents, mi.tax_class, mi.allergens, mi.dietary,
                        mi.available, mi.station_id, mi.metadata, mi.sort_order, mi.deleted_at,
                        c.name as category_name, c.name_en as category_name_en,
                        s.name as station_name
                 from menu_item mi
                 join category c on c.id = mi.category_id
                 left join station s on s.id = mi.station_id
                 where mi.category_id = any($1::text[]) and mi.deleted_at is null
                 order by mi.sort_order asc, mi.created_at asc, mi.id asc`,
                [categoryIds],
              )
            : { rows: [] as ItemRow[] };
        const items = itemResult.rows;
        const itemIds = items.map((item) => item.id);

        const modifierResult =
          itemIds.length > 0
            ? await client.query<ModifierRow>(
                `select mg.id as group_id, mg.menu_item_id, mg.name_fr as group_name_fr,
                        mg.name_en as group_name_en, mg.min, mg.max, mg.required,
                        mg.sort_order as group_sort_order,
                        mo.id as option_id, mo.name_fr as option_name_fr,
                        mo.name_en as option_name_en, mo.price_delta_cents,
                        mo.allergens as option_allergens, mo.sort_order as option_sort_order
                 from modifier_group mg
                 left join modifier_option mo on mo.group_id = mg.id
                 where mg.menu_item_id = any($1::text[])
                 order by mg.sort_order asc, mg.created_at asc, mg.id asc,
                          mo.sort_order asc, mo.created_at asc, mo.id asc`,
                [itemIds],
              )
            : { rows: [] as ModifierRow[] };

        const item86Result = await client.query<Item86Row>(
          `select menu_item_id, reason from item_86
           where venue_id = $1 and ended_at is null
           order by started_at desc, id desc`,
          [venueId],
        );
        const items86 = item86Result.rows;
        const items86Set = new Set(items86.map((row) => row.menu_item_id));

        const groupsByItem = new Map<string, Map<string, OrderingModifierGroupDto>>();
        const groupOrderByItem = new Map<string, string[]>();
        for (const row of modifierResult.rows) {
          let groups = groupsByItem.get(row.menu_item_id);
          if (!groups) {
            groups = new Map();
            groupsByItem.set(row.menu_item_id, groups);
            groupOrderByItem.set(row.menu_item_id, []);
          }
          let group = groups.get(row.group_id);
          if (!group) {
            group = {
              id: row.group_id,
              nameFr: row.group_name_fr,
              nameEn: row.group_name_en,
              min: row.min,
              max: row.max,
              required: row.required,
              sortOrder: row.group_sort_order,
              options: [],
            };
            groups.set(row.group_id, group);
            groupOrderByItem.get(row.menu_item_id)?.push(row.group_id);
          }
          if (row.option_id && row.option_name_fr !== null && row.option_name_en !== null) {
            group.options.push({
              id: row.option_id,
              nameFr: row.option_name_fr,
              nameEn: row.option_name_en,
              priceDeltaCents: Number(row.price_delta_cents ?? 0),
              allergens: canonicalAllergens(asStringArray(row.option_allergens)),
              sortOrder: Number(row.option_sort_order ?? 0),
            });
          }
        }

        const serializedItems = new Map<string, OrderingItemDto>();
        for (const item of items) {
          const metadata = isRecord(item.metadata) ? item.metadata : {};
          const groupsMap = groupsByItem.get(item.id);
          const groupIds = groupOrderByItem.get(item.id) ?? [];
          const modifierGroups: OrderingModifierGroupDto[] = groupIds
            .map((groupId) => groupsMap?.get(groupId))
            .filter((group): group is OrderingModifierGroupDto => Boolean(group));
          const kind = typeof metadata.kind === "string" ? metadata.kind : "food";
          const dto: OrderingItemDto = {
            id: item.id,
            categoryId: item.category_id,
            nameFr: item.name_fr,
            nameEn: item.name_en,
            descriptionFr: item.description_fr,
            descriptionEn: item.description_en,
            priceCents: item.price_cents,
            taxClass: item.tax_class,
            allergens: canonicalAllergens(asStringArray(item.allergens)),
            dietary: asStringArray(item.dietary),
            available: item.available,
            is86: items86Set.has(item.id),
            kind,
            defaultCourse: defaultCourseForMenuItem({
              metadata,
              taxClass: item.tax_class,
              kind,
              categoryName: item.category_name,
            }),
            stationId: item.station_id,
            stationName: item.station_name,
            sortOrder: item.sort_order,
            modifierGroups,
          };
          serializedItems.set(item.id, dto);
        }

        const menuNameById = new Map(menus.map((menu) => [menu.id, menu.name]));
        const categoriesDto: OrderingCategoryDto[] = [];
        for (const category of categories) {
          const categoryItems = items
            .filter((item) => item.category_id === category.id)
            .map((item) => serializedItems.get(item.id))
            .filter((item): item is OrderingItemDto => Boolean(item));
          if (categoryItems.length === 0) {
            continue;
          }
          categoriesDto.push({
            id: category.id,
            menuId: category.menu_id,
            menuName: menuNameById.get(category.menu_id) ?? "",
            name: category.name,
            nameEn: category.name_en,
            sortOrder: category.sort_order,
            items: categoryItems,
          });
        }

        return {
          venue: {
            id: venue.id,
            name: venue.name,
            timezone: venue.timezone,
            currency: venue.currency,
          },
          serverTime: toIso(venue.server_now),
          tables,
          menu: {
            menus: menus.map((menu) => ({
              id: menu.id,
              name: menu.name,
              locale: menu.locale,
              version: menu.version,
            })),
            categories: categoriesDto,
          },
          items86: items86.map((row) => row.menu_item_id),
          stations: stations.map((station) => ({ id: station.id, name: station.name })),
        };
      },
    );
  }

  private async loadSendResult(
    client: PoolClient,
    sendId: string,
    duplicate: boolean,
  ): Promise<OrderingSendResult> {
    const headerResult = await client.query<SendHeaderRow>(
      `select os.id as send_id, os.order_id, os.table_session_id,
              t.id as table_id, t.label as table_label,
              c.id as check_id, c.subtotal_cents, c.discount_cents, c.gst_cents, c.qst_cents,
              c.tax_cents, c.service_charge_cents, c.total_cents
       from order_send os
       join "order" o on o.id = os.order_id
       join table_session ts on ts.id = os.table_session_id
       join "table" t on t.id = ts.table_id
       left join "check" c on c.order_id = o.id
       where os.id = $1
       limit 1`,
      [sendId],
    );
    const header = headerResult.rows[0];
    if (!header) {
      throw new ProblemException("not_found", { detail: "Order send not found." });
    }
    const itemResult = await client.query<SendItemRow>(
      `select oi.id, oi.menu_item_id, oi.seat, oi.course, oi.qty, oi.status, oi.notes,
              oi.price_cents, mi.name_fr, mi.name_en, mi.station_id, s.name as station_name,
              coalesce((
                select json_agg(json_build_object('optionId', oim.modifier_option_id,
                                                  'priceDeltaCents', oim.price_delta_cents)
                                order by oim.id)
                from order_item_modifier oim where oim.order_item_id = oi.id
              ), '[]'::json) as modifiers,
              mi.allergens as item_allergens,
              coalesce((
                select json_agg(mo.allergens)
                from order_item_modifier oim
                join modifier_option mo on mo.id = oim.modifier_option_id
                where oim.order_item_id = oi.id
              ), '[]'::json) as modifier_allergens
       from order_item oi
       join menu_item mi on mi.id = oi.menu_item_id
       left join station s on s.id = mi.station_id
       where oi.order_send_id = $1
       order by oi.created_at asc, oi.id asc`,
      [sendId],
    );

    const items: SendItemDto[] = itemResult.rows.map((row) => {
      const modifiers = parseModifiers(row.modifiers);
      const modifierDelta = modifiers.reduce((sum, entry) => sum + entry.priceDeltaCents, 0);
      return {
        id: row.id,
        menuItemId: row.menu_item_id,
        nameFr: row.name_fr,
        nameEn: row.name_en,
        seat: row.seat,
        course: row.course as OrderCourse,
        qty: row.qty,
        status: row.status,
        notes: row.notes,
        priceCents: row.price_cents,
        unitPriceCents: row.price_cents + modifierDelta,
        stationId: row.station_id,
        stationName: row.station_name,
        modifiers,
        modifierOptionIds: modifiers.map((modifier) => modifier.optionId),
        allergens: canonicalAllergens([
          ...asStringArray(row.item_allergens),
          ...flattenAllergens(row.modifier_allergens),
        ]),
      };
    });

    const totals: SendTotalsDto = {
      subtotalCents: Number(header.subtotal_cents ?? 0),
      discountCents: Number(header.discount_cents ?? 0),
      gstCents: Number(header.gst_cents ?? 0),
      qstCents: Number(header.qst_cents ?? 0),
      taxCents: Number(header.tax_cents ?? 0),
      serviceChargeCents: Number(header.service_charge_cents ?? 0),
      totalCents: Number(header.total_cents ?? 0),
    };

    return {
      sendId: header.send_id,
      orderId: header.order_id,
      tableSessionId: header.table_session_id,
      tableId: header.table_id,
      tableLabel: header.table_label,
      checkId: header.check_id,
      duplicate,
      eventId: null,
      items,
      totals,
    };
  }

  private async loadGuestAllergies(
    client: PoolClient,
    guestId: string | null,
  ): Promise<{ rows: OrderingAllergy[]; conflicts: OrderingGuestAllergy[] }> {
    if (!guestId) {
      return { rows: [], conflicts: [] };
    }
    const result = await client.query<{
      allergen: string;
      severity: string;
      guest_name: string | null;
    }>(
      `select ga.allergen, ga.severity, g.name as guest_name
       from guest_allergy ga
       left join guest g on g.id = ga.guest_id
       where ga.guest_id = $1
       order by ga.allergen asc`,
      [guestId],
    );
    const rows: OrderingAllergy[] = result.rows.map((row) => ({
      allergen: row.allergen,
      severity: row.severity,
    }));
    const conflicts: OrderingGuestAllergy[] = result.rows.map((row) => ({
      allergen: row.allergen,
      severity: row.severity,
      guestId,
      guestName: row.guest_name,
    }));
    return { rows, conflicts };
  }

  async sendOrder(
    actor: Actor,
    venueId: string,
    input: SendOrderInput,
    idempotencyKey: string,
    meta: RequestMeta,
  ): Promise<OrderingSendResult> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "take_order_send_to_kitchen", {}, meta, { venueId });
    const requestHash = requestHashFor(input);

    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const existingResult = await client.query<ExistingSendRow>(
          `select id, order_id, table_session_id, request_hash
           from order_send where venue_id = $1 and idempotency_key = $2
           limit 1`,
          [venueId, idempotencyKey],
        );
        const existing = existingResult.rows[0];
        if (existing) {
          if (existing.request_hash !== requestHash) {
            throw fieldProblem(
              "conflict",
              "Idempotency-Key",
              "idempotency_conflict",
              "Idempotency-Key was already used with a different request body.",
            );
          }
          return this.loadSendResult(client, existing.id, true);
        }

        const sessionResult = await client.query<SendSessionRow>(
          `select ts.id, ts.table_id, t.label as table_label, t.status as table_status,
                  ts.guest_id, g.name as guest_name, ts.covers, ts.server_id, ts.status
           from table_session ts
           join "table" t on t.id = ts.table_id
           left join guest g on g.id = ts.guest_id
           where ts.id = $1 and ts.venue_id = $2
           for update of ts`,
          [input.tableSessionId, venueId],
        );
        const session = sessionResult.rows[0];
        if (!session) {
          throw fieldProblem(
            "not_found",
            "tableSessionId",
            "session_not_found",
            "Table session not found.",
          );
        }
        if (session.status !== "open") {
          throw fieldProblem(
            "conflict",
            "tableSessionId",
            "session_not_open",
            "This table session is no longer open.",
          );
        }

        const guestAllergies = await this.loadGuestAllergies(client, session.guest_id);

        let orderRow: SendOrderRow | null = null;
        const orderResult = await client.query<SendOrderRow>(
          `select id, status, server_id from "order"
           where table_session_id = $1 and status = 'open'
           order by opened_at asc, id asc
           limit 1
           for update`,
          [session.id],
        );
        orderRow = orderResult.rows[0] ?? null;
        let checkId: string | null = null;
        if (!orderRow) {
          const orderId = newId("ord");
          checkId = newId("chk");
          await createOrderWithCheck(client, {
            orderId,
            checkId,
            tenantId: actor.tenantId,
            venueId,
            tableSessionId: session.id,
            serverId: session.server_id ?? actor.userId,
          });
          orderRow = {
            id: orderId,
            status: "open",
            server_id: session.server_id ?? actor.userId,
          };
        } else {
          const checkResult = await client.query<SendCheckRow>(
            `select id, status from "check" where order_id = $1 for update`,
            [orderRow.id],
          );
          const check = checkResult.rows[0];
          if (!check) {
            checkId = newId("chk");
            await client.query(
              `insert into "check" (id, tenant_id, venue_id, order_id, status)
               values ($1, $2, $3, $4, 'open')`,
              [checkId, actor.tenantId, venueId, orderRow.id],
            );
          } else if (check.status !== "open") {
            throw fieldProblem(
              "conflict",
              "tableSessionId",
              "check_closed",
              "The check for this order is already closed.",
            );
          } else {
            checkId = check.id;
          }
        }
        if (!checkId) {
          throw new ProblemException("internal", { detail: "Order check was not resolved." });
        }

        const menuItemIds = Array.from(new Set(input.items.map((item) => item.menuItemId)));
        const itemResult = await client.query<ItemRow>(
          `select mi.id, mi.category_id, mi.name_fr, mi.name_en, mi.description_fr,
                  mi.description_en, mi.price_cents, mi.tax_class, mi.allergens, mi.dietary,
                  mi.available, mi.station_id, mi.metadata, mi.sort_order, mi.deleted_at,
                  c.name as category_name, c.name_en as category_name_en,
                  s.name as station_name
           from menu_item mi
           join category c on c.id = mi.category_id
           left join station s on s.id = mi.station_id
           where mi.id = any($1::text[]) and mi.venue_id = $2`,
          [menuItemIds, venueId],
        );
        const itemsById = new Map(itemResult.rows.map((row) => [row.id, row]));

        const modifierResult = await client.query<ModifierRow>(
          `select mg.id as group_id, mg.menu_item_id, mg.name_fr as group_name_fr,
                  mg.name_en as group_name_en, mg.min, mg.max, mg.required,
                  mg.sort_order as group_sort_order,
                  mo.id as option_id, mo.name_fr as option_name_fr,
                  mo.name_en as option_name_en, mo.price_delta_cents,
                  mo.allergens as option_allergens, mo.sort_order as option_sort_order
           from modifier_group mg
           left join modifier_option mo on mo.group_id = mg.id
           where mg.menu_item_id = any($1::text[])
           order by mg.sort_order asc, mg.created_at asc, mg.id asc,
                    mo.sort_order asc, mo.created_at asc, mo.id asc`,
          [menuItemIds],
        );
        const modifierRowsByItem = new Map<string, ModifierRow[]>();
        for (const row of modifierResult.rows) {
          const list = modifierRowsByItem.get(row.menu_item_id) ?? [];
          list.push(row);
          modifierRowsByItem.set(row.menu_item_id, list);
        }

        const item86Result = await client.query<{ menu_item_id: string }>(
          `select distinct menu_item_id from item_86
           where venue_id = $1 and ended_at is null and menu_item_id = any($2::text[])`,
          [venueId, menuItemIds],
        );
        const item86Set = new Set(item86Result.rows.map((row) => row.menu_item_id));

        const soldOutErrors: ProblemFieldError[] = [];
        input.items.forEach((line, index) => {
          const item = itemsById.get(line.menuItemId);
          if (!item || item.deleted_at !== null) {
            soldOutErrors.push({
              field: `items[${index}].menuItemId`,
              code: "item_not_found",
              message: "Menu item not found.",
            });
            return;
          }
          if (item86Set.has(item.id) || !item.available) {
            soldOutErrors.push({
              field: `items[${index}].menuItemId`,
              code: item86Set.has(item.id) ? "item_86" : "item_unavailable",
              message: `${item.name_fr} is no longer available.`,
            });
          }
        });
        if (soldOutErrors.length > 0) {
          throw new ProblemException("conflict", {
            detail: "One or more items are unavailable and cannot be sent.",
            errors: soldOutErrors,
          });
        }

        const validationErrors: ProblemFieldError[] = [];
        const preparedLines: PreparedLine[] = [];

        input.items.forEach((line, index) => {
          const item = itemsById.get(line.menuItemId);
          if (!item) {
            return;
          }
          const rows = modifierRowsByItem.get(item.id) ?? [];
          const groups = new Map<
            string,
            { id: string; name: string; min: number; max: number | null; required: boolean }
          >();
          const options: Array<{
            id: string;
            groupId: string;
            priceDeltaCents: number;
            allergens: string[];
            name: string;
          }> = [];
          for (const row of rows) {
            if (!groups.has(row.group_id)) {
              groups.set(row.group_id, {
                id: row.group_id,
                name: row.group_name_fr,
                min: row.min,
                max: row.max,
                required: row.required,
              });
            }
            if (row.option_id && row.option_name_fr !== null) {
              options.push({
                id: row.option_id,
                groupId: row.group_id,
                priceDeltaCents: Number(row.price_delta_cents ?? 0),
                allergens: asStringArray(row.option_allergens),
                name: row.option_name_fr,
              });
            }
          }
          const selectedOptionIds = normalizeSelectedOptionIds(line.modifierOptionIds);
          const modifierCheck = validateOrderingModifiers(
            Array.from(groups.values()),
            options,
            selectedOptionIds,
          );
          if (!modifierCheck.valid) {
            for (const issue of modifierCheck.issues) {
              const group = groups.get(issue.groupId);
              const code =
                issue.code === "selection_required"
                  ? "modifier_required"
                  : issue.code === "selection_too_few"
                    ? "modifier_min"
                    : issue.code === "selection_too_many"
                      ? "modifier_max"
                      : "modifier_invalid";
              validationErrors.push({
                field: `items[${index}].modifierOptionIds`,
                code,
                message: group
                  ? `Modifier group "${group.name}" is not satisfied.`
                  : "A selected modifier does not belong to this item.",
              });
            }
          }
          const allergens = orderLineAllergens(
            asStringArray(item.allergens),
            options,
            selectedOptionIds,
          );
          const conflicts = orderingAllergenConflicts(allergens, guestAllergies.conflicts);
          const needsApproval = requiresManagerApproval(conflicts);
          if (conflicts.length > 0 && line.allergenAcknowledged !== true) {
            validationErrors.push({
              field: `items[${index}].allergenAcknowledged`,
              code: "allergen_confirmation_required",
              message: `${item.name_fr} matches a guest allergy and needs confirmation.`,
            });
          }
          if (conflicts.length > 0 && needsApproval && !line.approvalId) {
            validationErrors.push({
              field: `items[${index}].approvalId`,
              code: "manager_approval_required",
              message: "A manager approval PIN is required for a severe allergy override.",
            });
          }
          preparedLines.push({
            input: line,
            index,
            item,
            modifiers: rows,
            selectedOptionIds,
            unitPriceCents: orderLineUnitPriceCents(item.price_cents, options, selectedOptionIds),
            allergens,
            notes: line.notes?.trim() ? line.notes.trim() : null,
            conflicts,
            needsApproval,
            approvalId: line.approvalId ?? null,
          });
        });

        const approvalIds = Array.from(
          new Set(
            preparedLines
              .filter((line) => line.conflicts.length > 0 && line.needsApproval && line.approvalId)
              .map((line) => line.approvalId as string),
          ),
        );
        const approvalsById = new Map<string, ApprovalRow>();
        if (approvalIds.length > 0) {
          const approvalResult = await client.query<ApprovalRow>(
            `select id, purpose, approved_by, metadata, consumed_at,
                    (expires_at > now()) as active
             from approval
             where id = any($1::text[]) and venue_id = $2
             for update`,
            [approvalIds, venueId],
          );
          for (const row of approvalResult.rows) {
            approvalsById.set(row.id, row);
          }
        }
        const usedApprovals = new Set<string>();
        for (const line of preparedLines) {
          if (line.conflicts.length === 0 || !line.needsApproval || !line.approvalId) {
            continue;
          }
          const approval = approvalsById.get(line.approvalId);
          let invalid = false;
          if (
            approval?.purpose !== "allergen_override" ||
            approval.consumed_at !== null ||
            !approval.active ||
            !approval.approved_by
          ) {
            invalid = true;
          }
          if (usedApprovals.has(line.approvalId)) {
            invalid = true;
          }
          if (!invalid && approval?.metadata) {
            const metadata = approval.metadata;
            if (typeof metadata.menuItemId === "string" && metadata.menuItemId !== line.item.id) {
              invalid = true;
            }
            if (
              typeof metadata.guestId === "string" &&
              session.guest_id !== null &&
              metadata.guestId !== session.guest_id
            ) {
              invalid = true;
            }
            if (Array.isArray(metadata.allergens)) {
              const approvedAllergens = new Set(
                canonicalAllergens(asStringArray(metadata.allergens)),
              );
              for (const conflict of line.conflicts) {
                if (!approvedAllergens.has(conflict.allergen)) {
                  invalid = true;
                }
              }
            }
          }
          if (invalid) {
            validationErrors.push({
              field: `items[${line.index}].approvalId`,
              code: "manager_approval_required",
              message: "Manager approval is missing, expired, or already used.",
            });
          } else {
            usedApprovals.add(line.approvalId);
          }
        }

        if (validationErrors.length > 0) {
          throw validationProblem(
            "The order could not be sent. Review the flagged items.",
            validationErrors,
          );
        }

        const sendId = newId("snd");
        const insertSend = await client.query<{ id: string }>(
          `insert into order_send
             (id, tenant_id, venue_id, order_id, table_session_id, actor_id, idempotency_key,
              request_hash)
           values ($1, $2, $3, $4, $5, $6, $7, $8)
           on conflict (venue_id, idempotency_key) do nothing
           returning id`,
          [
            sendId,
            actor.tenantId,
            venueId,
            orderRow.id,
            session.id,
            actor.userId,
            idempotencyKey,
            requestHash,
          ],
        );
        if (!insertSend.rows[0]) {
          const raced = await client.query<ExistingSendRow>(
            `select id, order_id, table_session_id, request_hash
             from order_send where venue_id = $1 and idempotency_key = $2
             limit 1`,
            [venueId, idempotencyKey],
          );
          const racedSend = raced.rows[0];
          if (!racedSend || racedSend.request_hash !== requestHash) {
            throw fieldProblem(
              "conflict",
              "Idempotency-Key",
              "idempotency_conflict",
              "Idempotency-Key was already used with a different request body.",
            );
          }
          return this.loadSendResult(client, racedSend.id, true);
        }

        const insertedItems: Array<{
          orderItemId: string;
          station: string;
          stationId: string | null;
          course: OrderCourse;
          notes: string | null;
        }> = [];
        for (const line of preparedLines) {
          const orderItemId = newId("oit");
          await client.query(
            `insert into order_item
               (id, tenant_id, venue_id, order_id, order_send_id, menu_item_id, seat, course, qty,
                status, notes, price_cents)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'sent', $10, $11)`,
            [
              orderItemId,
              actor.tenantId,
              venueId,
              orderRow.id,
              sendId,
              line.item.id,
              line.input.seat ?? null,
              line.input.course,
              line.input.qty,
              line.notes,
              line.item.price_cents,
            ],
          );
          const optionRows = line.modifiers.filter(
            (row) => row.option_id && line.selectedOptionIds.includes(row.option_id),
          );
          for (const option of optionRows) {
            await client.query(
              `insert into order_item_modifier
                 (id, tenant_id, venue_id, order_item_id, modifier_option_id, price_delta_cents)
               values ($1, $2, $3, $4, $5, $6)`,
              [
                newId("oim"),
                actor.tenantId,
                venueId,
                orderItemId,
                option.option_id,
                Number(option.price_delta_cents ?? 0),
              ],
            );
          }
          const itemKind =
            line.item.metadata && typeof line.item.metadata.kind === "string"
              ? line.item.metadata.kind
              : null;
          insertedItems.push({
            orderItemId,
            station: resolveKdsStation({
              stationName: line.item.station_name,
              course: line.input.course,
              kind: itemKind,
            }),
            stationId: line.item.station_id,
            course: line.input.course,
            notes: line.notes,
          });
        }

        if (usedApprovals.size > 0) {
          const consumed = await client.query(
            `update approval set consumed_at = now()
             where id = any($1::text[]) and venue_id = $2 and consumed_at is null`,
            [Array.from(usedApprovals), venueId],
          );
          if ((consumed.rowCount ?? 0) !== usedApprovals.size) {
            throw new ProblemException("conflict", {
              detail: "A manager approval was already consumed. Ask the manager to approve again.",
            });
          }
        }

        const totals = await recalculateCheckTotals(client, checkId);

        const ticketGroups = new Map<
          string,
          { station: string; course: OrderCourse; itemIds: string[]; notes: Array<string | null> }
        >();
        for (const item of insertedItems) {
          const key = `${item.station}::${item.course}`;
          let group = ticketGroups.get(key);
          if (!group) {
            group = { station: item.station, course: item.course, itemIds: [], notes: [] };
            ticketGroups.set(key, group);
          }
          group.itemIds.push(item.orderItemId);
          group.notes.push(item.notes);
        }
        for (const group of ticketGroups.values()) {
          const existingTicket = await client.query<{ id: string }>(
            `select id from kds_ticket
             where order_id = $1 and station = $2 and course = $3 and status = 'fired'
             order by fired_at asc, id asc
             limit 1`,
            [orderRow.id, group.station, group.course],
          );
          let ticketId = existingTicket.rows[0]?.id;
          if (!ticketId) {
            ticketId = newId("kds");
            await client.query(
              `insert into kds_ticket
                 (id, tenant_id, venue_id, order_id, station, course, status)
               values ($1, $2, $3, $4, $5, $6, 'fired')`,
              [ticketId, actor.tenantId, venueId, orderRow.id, group.station, group.course],
            );
          }
          for (let index = 0; index < group.itemIds.length; index += 1) {
            await client.query(
              `insert into kds_ticket_item
                 (id, tenant_id, venue_id, ticket_id, order_item_id, status, notes)
               values ($1, $2, $3, $4, $5, 'fired', $6)`,
              [
                newId("kdi"),
                actor.tenantId,
                venueId,
                ticketId,
                group.itemIds[index],
                group.notes[index] ?? null,
              ],
            );
          }
        }

        if (session.table_status === "seated") {
          const updated = await client.query(
            `update "table" set status = 'ordering', updated_at = now()
             where id = $1 and status = 'seated'`,
            [session.table_id],
          );
          if ((updated.rowCount ?? 0) > 0) {
            await client.query(
              `insert into table_state_event
                 (id, tenant_id, venue_id, table_id, session_id, from_state, to_state, actor_id)
               values ($1, $2, $3, $4, $5, 'seated', 'ordering', $6)`,
              [newId("tse"), actor.tenantId, venueId, session.table_id, session.id, actor.userId],
            );
          }
        }

        const loaded = await this.loadSendResult(client, sendId, false);
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "order.sent",
          entity: "order",
          entityId: orderRow.id,
          before: {
            tableStatus: session.table_status,
            itemCount: 0,
          },
          after: {
            sendId,
            orderId: orderRow.id,
            tableSessionId: session.id,
            tableId: session.table_id,
            tableLabel: session.table_label,
            itemCount: loaded.items.length,
            totalQty: loaded.items.reduce((sum, item) => sum + item.qty, 0),
            subtotalCents: totals.subtotalCents,
            totalCents: totals.totalCents,
            items: loaded.items.map((item) => ({
              orderItemId: item.id,
              menuItemId: item.menuItemId,
              seat: item.seat,
              course: item.course,
              qty: item.qty,
              priceCents: item.priceCents,
              modifiers: item.modifiers,
              notes: item.notes,
              allergens: item.allergens,
            })),
            guestAllergies: guestAllergies.rows,
            allergenApprovalsUsed: Array.from(usedApprovals),
            idempotencyKey,
          },
          meta,
        });
        await client.query(
          `insert into sync_outbox
             (id, tenant_id, venue_id, aggregate_type, aggregate_id, event_type, payload,
              payload_hash, idempotency_key, status, attempts, max_attempts, origin, response,
              next_attempt_at, synced_at, updated_at)
           values ($1, $2, $3, 'order', $4, 'order.sent', $5::jsonb, $6, $7, 'synced', 1, 6,
                   'server', $8::jsonb, now(), now(), now())
           on conflict (venue_id, idempotency_key) do nothing`,
          [
            newId("sbo"),
            actor.tenantId,
            venueId,
            orderRow.id,
            JSON.stringify(input),
            requestHash,
            idempotencyKey,
            JSON.stringify(loaded),
          ],
        );
        return loaded;
      },
    );

    if (result.duplicate) {
      return result;
    }

    let eventId: string | null = null;
    try {
      const envelope = await this.realtime.publish({
        type: "order.sent",
        tenantId: actor.tenantId,
        venueId,
        aggregateId: result.orderId,
        actorId: actor.userId,
        traceId: meta.traceId,
        idempotencyKey: `order.sent:${result.sendId}`,
        payload: {
          sendId: result.sendId,
          orderId: result.orderId,
          checkId: result.checkId,
          tableSessionId: result.tableSessionId,
          tableId: result.tableId,
          tableLabel: result.tableLabel,
          sentAt: new Date().toISOString(),
          firedBy: { id: actor.userId, name: actor.name },
          items: result.items.map((item) => ({
            orderItemId: item.id,
            menuItemId: item.menuItemId,
            nameFr: item.nameFr,
            nameEn: item.nameEn,
            seat: item.seat,
            course: item.course,
            qty: item.qty,
            notes: item.notes,
            stationId: item.stationId,
            stationName: item.stationName ?? "pass",
            allergens: item.allergens,
            modifierOptionIds: item.modifierOptionIds,
          })),
          totals: result.totals,
        },
      });
      eventId = envelope.id;
    } catch {
      eventId = null;
    }
    await this.lightspeed.onOrderSent({
      tenantId: actor.tenantId,
      venueId,
      orderId: result.orderId,
      checkId: result.checkId,
      sendId: result.sendId,
      actorId: actor.userId,
      meta,
    });
    return { ...result, eventId };
  }

  async undoSend(
    actor: Actor,
    venueId: string,
    sendId: string,
    reasonInput: string | undefined,
    meta: RequestMeta,
  ): Promise<UndoSendResult> {
    await this.policies.assertVenueAccess(actor, venueId, meta);

    const outcome = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const headerResult = await client.query<UndoSendHeaderRow>(
          `select os.id, os.order_id, os.table_session_id, os.created_at, os.actor_id,
                  o.server_id as order_server_id, o.status as order_status,
                  ts.server_id as session_server_id, t.id as table_id, t.label as table_label,
                  (os.created_at >= now() - interval '15 seconds') as within_grace
           from order_send os
           join "order" o on o.id = os.order_id
           join table_session ts on ts.id = os.table_session_id
           join "table" t on t.id = ts.table_id
           where os.id = $1 and os.venue_id = $2
           for update of os`,
          [sendId, venueId],
        );
        const header = headerResult.rows[0];
        if (!header) {
          throw new ProblemException("not_found", { detail: "Order send not found." });
        }
        const ownsResource =
          header.actor_id === actor.userId ||
          header.order_server_id === actor.userId ||
          header.session_server_id === actor.userId;
        await this.policies.assert(actor, "void_item_before_fire", { ownsResource }, meta, {
          venueId,
          sendId,
        });
        if (!header.within_grace) {
          throw fieldProblem(
            "conflict",
            "sendId",
            "undo_expired",
            "The 5-second undo window for this send has expired.",
          );
        }
        const itemResult = await client.query<UndoSendItemRow>(
          `select oi.id, oi.status,
                  exists(
                    select 1 from kds_ticket_item kti
                    where kti.order_item_id = oi.id and kti.status <> 'fired'
                  ) as kds_advanced
           from order_item oi
           where oi.order_send_id = $1
           order by oi.id asc
           for update of oi`,
          [sendId],
        );
        const items = itemResult.rows;
        if (items.length === 0 || items.every((item) => item.status === "voided")) {
          throw fieldProblem(
            "conflict",
            "sendId",
            "undo_unavailable",
            "These items have already been voided.",
          );
        }
        if (items.some((item) => item.status !== "sent" || item.kds_advanced)) {
          throw fieldProblem(
            "conflict",
            "sendId",
            "item_already_fired",
            "These items have already been prepared and cannot be undone without manager approval.",
          );
        }
        const checkResult = await client.query<{ id: string; status: string }>(
          `select id, status from "check" where order_id = $1 for update`,
          [header.order_id],
        );
        const check = checkResult.rows[0];
        if (check?.status !== "open") {
          throw fieldProblem(
            "conflict",
            "sendId",
            "check_closed",
            "The check for this order is not open.",
          );
        }
        const reason = reasonInput?.trim() ? reasonInput.trim() : "Annulé avant préparation";
        const voidedItemIds = items.map((item) => item.id);
        await client.query(
          `update order_item set status = 'voided'
           where id = any($1::text[]) and status = 'sent'`,
          [voidedItemIds],
        );
        for (const itemId of voidedItemIds) {
          await client.query(
            `insert into void_log
               (id, tenant_id, venue_id, order_item_id, reason, actor_id)
             values ($1, $2, $3, $4, $5, $6)`,
            [newId("vdl"), actor.tenantId, venueId, itemId, reason, actor.userId],
          );
        }
        await client.query(
          `update kds_ticket_item set status = 'voided'
           where order_item_id = any($1::text[]) and status = 'fired'`,
          [voidedItemIds],
        );
        await client.query(
          `update kds_ticket kt set status = 'voided'
           where kt.order_id = $1 and kt.status = 'fired'
             and not exists (
               select 1 from kds_ticket_item kti
               where kti.ticket_id = kt.id and kti.status <> 'voided'
             )`,
          [header.order_id],
        );
        const recalculated = await recalculateCheckTotals(client, check.id);
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "order.send.undone",
          entity: "order",
          entityId: header.order_id,
          before: {
            sendId,
            itemStatuses: items.map((item) => ({ id: item.id, status: item.status })),
          },
          after: {
            sendId,
            orderId: header.order_id,
            tableSessionId: header.table_session_id,
            voidedItemIds,
            reason,
            subtotalCents: recalculated.subtotalCents,
            totalCents: recalculated.totalCents,
          },
          meta,
        });
        return {
          sendId,
          orderId: header.order_id,
          tableSessionId: header.table_session_id,
          tableId: header.table_id,
          tableLabel: header.table_label,
          voidedItemIds,
          totals: {
            subtotalCents: recalculated.subtotalCents,
            discountCents: recalculated.discountCents,
            gstCents: recalculated.gstCents,
            qstCents: recalculated.qstCents,
            taxCents: recalculated.taxCents,
            serviceChargeCents: recalculated.serviceChargeCents,
            totalCents: recalculated.totalCents,
          },
        };
      },
    );

    const eventIds: string[] = [];
    for (const orderItemId of outcome.voidedItemIds) {
      try {
        const envelope = await this.realtime.publish({
          type: "order.item.voided",
          tenantId: actor.tenantId,
          venueId,
          aggregateId: outcome.orderId,
          actorId: actor.userId,
          traceId: meta.traceId,
          idempotencyKey: `order.item.voided:${outcome.sendId}:${orderItemId}`,
          payload: {
            sendId: outcome.sendId,
            orderId: outcome.orderId,
            orderItemId,
            tableSessionId: outcome.tableSessionId,
            tableId: outcome.tableId,
            tableLabel: outcome.tableLabel,
            reason: "undo_send",
            totals: outcome.totals,
          },
        });
        eventIds.push(envelope.id);
      } catch {
        // Realtime fan-out is best-effort; the void is already committed and audited.
      }
    }
    return { ...outcome, eventIds };
  }
}
