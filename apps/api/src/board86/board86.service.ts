import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  create86PropagationPlan,
  hasPermission,
  ITEM_86_PROPAGATION_CHANNELS,
  type Item86PropagationChannel,
  type Item86PropagationStatus,
  type Item86Reason,
  type Item86Scope,
  isBarMenuItem,
} from "@vif/domain";
import type { PoolClient } from "pg";
import { appendAudit } from "../audit/audit.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { DatabaseService } from "../database/database.service.js";
import { ProblemException } from "../problem.js";
import { RealtimeService } from "../realtime/realtime.service.js";
import type { Mark86Input, Restore86Input } from "./board86.js";
import { PosSandboxService } from "./pos-sandbox.service.js";

interface VenueRow {
  id: string;
  name: string;
  timezone: string;
  currency: string;
  server_now: Date;
}

interface LiveItemRow {
  id: string;
  menu_id: string;
  menu_name: string;
  category_id: string;
  category_name: string;
  category_name_en: string | null;
  name_fr: string;
  name_en: string;
  price_cents: number;
  available: boolean;
  station_id: string | null;
  station_name: string | null;
  metadata: Record<string, unknown> | null;
  sort_order: number;
  category_sort: number;
}

interface IngredientRow {
  id: string;
  key: string;
  name_fr: string;
  name_en: string;
  sort_order: number;
}

interface Item86Row {
  id: string;
  batch_id: string | null;
  scope: string;
  ingredient_key: string | null;
  menu_item_id: string;
  reason: string;
  note: string | null;
  started_at: Date;
  source: string;
  actor_id: string | null;
  actor_name: string | null;
}

interface PropagationRow {
  batch_id: string;
  channel: string;
  action: string;
  status: string;
  attempts: number;
  last_error: string | null;
  external_ref: string | null;
  acknowledged_at: Date | null;
  updated_at: Date;
}

interface TargetItemRow {
  id: string;
  name_fr: string;
  name_en: string;
  category_name: string;
  category_name_en: string | null;
  station_name: string | null;
  metadata: Record<string, unknown> | null;
}

interface RestoreRow {
  id: string;
  batch_id: string | null;
  scope: string;
  ingredient_key: string | null;
  menu_item_id: string;
  reason: string;
  note: string | null;
  started_at: Date;
  ended_at: Date | null;
  menu_item_name_fr: string;
  menu_item_name_en: string;
  category_name: string;
  category_name_en: string | null;
  station_name: string | null;
  metadata: Record<string, unknown> | null;
}

export interface Board86ChannelDto {
  channel: Item86PropagationChannel;
  status: Item86PropagationStatus;
  v1: boolean;
  attempts: number;
  lastError: string | null;
  externalRef: string | null;
  acknowledgedAt: string | null;
  updatedAt: string | null;
}

export interface Board86ActiveEntryDto {
  id: string;
  batchId: string;
  scope: Item86Scope;
  ingredientKey: string | null;
  ingredientNameFr: string | null;
  ingredientNameEn: string | null;
  menuItemIds: string[];
  items: Array<{
    id: string;
    nameFr: string;
    nameEn: string;
    categoryName: string;
    stationName: string | null;
    isBar: boolean;
  }>;
  reason: string;
  note: string | null;
  startedAt: string;
  actor: { id: string; name: string } | null;
  source: string;
  channels: Board86ChannelDto[];
}

export interface Board86ItemDto {
  id: string;
  menuId: string;
  menuName: string;
  categoryId: string;
  categoryName: string;
  categoryNameEn: string | null;
  nameFr: string;
  nameEn: string;
  priceCents: number;
  stationId: string | null;
  stationName: string | null;
  kind: string;
  isBar: boolean;
  menuAvailable: boolean;
  state: "available" | "sold_out";
  ingredientKeys: string[];
  active86: {
    batchId: string;
    scope: Item86Scope;
    ingredientKey: string | null;
    reason: string;
    note: string | null;
    startedAt: string;
  } | null;
}

export interface Board86IngredientDto {
  id: string;
  key: string;
  nameFr: string;
  nameEn: string;
  itemIds: string[];
  barOnly: boolean;
  dependentItems: Array<{
    id: string;
    nameFr: string;
    nameEn: string;
    categoryName: string;
    menuName: string;
    stationName: string | null;
    priceCents: number;
  }>;
}

export interface Board86SnapshotDto {
  venue: {
    id: string;
    name: string;
    timezone: string;
    currency: string;
  };
  serverTime: string;
  generatedAt: string;
  channels: Item86PropagationChannel[];
  items: Board86ItemDto[];
  ingredients: Board86IngredientDto[];
  active: Board86ActiveEntryDto[];
  summary: {
    totalItems: number;
    availableItems: number;
    soldOutItems: number;
    activeBatches: number;
    failedChannels: number;
    pendingChannels: number;
  };
}

type MarkOutcome =
  | { kind: "forbidden"; barItem: boolean; scope: Item86Scope; target: string }
  | { kind: "duplicate"; batchId: string }
  | {
      kind: "created";
      batchId: string;
      itemIds: string[];
      scope: Item86Scope;
      ingredientKey: string | null;
      reason: Item86Reason;
      note: string | null;
      source: string;
    };

type RestoreOutcome =
  | { kind: "forbidden"; barItem: boolean; batchId: string }
  | { kind: "duplicate"; batchId: string }
  | {
      kind: "restored";
      batchId: string;
      itemIds: string[];
      scope: Item86Scope;
      ingredientKey: string | null;
      restoreNote: string | null;
    };

type RetryOutcome =
  | { kind: "forbidden"; barItem: boolean; batchId: string }
  | { kind: "noop"; batchId: string }
  | {
      kind: "retry";
      batchId: string;
      action: "mark" | "restore";
      itemIds: string[];
      scope: Item86Scope;
      ingredientKey: string | null;
      reason: string;
    };

interface ChannelSyncInput {
  tenantId: string;
  actorId: string;
  venueId: string;
  batchId: string;
  action: "mark" | "restore";
  scope: Item86Scope;
  ingredientKey: string | null;
  reason: string;
  itemIds: ReadonlyArray<string>;
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

function metadataKind(metadata: Record<string, unknown> | null): string {
  return metadata && typeof metadata.kind === "string" ? metadata.kind : "food";
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function asScope(value: string): Item86Scope {
  return value === "ingredient" ? "ingredient" : "item";
}

function validationProblem(field: string, code: string, message: string): ProblemException {
  return new ProblemException("validation", {
    detail: message,
    errors: [{ field, code, message }],
  });
}

function conflictProblem(field: string, code: string, message: string): ProblemException {
  return new ProblemException("conflict", {
    detail: message,
    errors: [{ field, code, message }],
  });
}

function channelStatus(value: string): Item86PropagationStatus {
  return value === "done" || value === "failed" ? value : "pending";
}

function channelFromRow(row: PropagationRow): Board86ChannelDto {
  const channel = row.channel as Item86PropagationChannel;
  return {
    channel,
    status: channelStatus(row.status),
    v1: channel === "delivery",
    attempts: row.attempts,
    lastError: row.last_error,
    externalRef: row.external_ref,
    acknowledgedAt: toIso(row.acknowledged_at),
    updatedAt: toIso(row.updated_at),
  };
}

function fallbackChannels(startedAtIso: string): Board86ChannelDto[] {
  return create86PropagationPlan().map((entry) => ({
    channel: entry.channel,
    status: entry.channel === "pos" ? "done" : entry.status,
    v1: entry.channel === "delivery",
    attempts: 0,
    lastError: null,
    externalRef: null,
    acknowledgedAt: startedAtIso,
    updatedAt: startedAtIso,
  }));
}

function orderChannels(
  rows: ReadonlyArray<PropagationRow>,
  startedAtIso: string,
): Board86ChannelDto[] {
  const byChannel = new Map<string, PropagationRow>();
  for (const row of rows) {
    byChannel.set(row.channel, row);
  }
  return ITEM_86_PROPAGATION_CHANNELS.map((channel) => {
    const row = byChannel.get(channel);
    if (row) {
      return channelFromRow(row);
    }
    const fallback = fallbackChannels(startedAtIso).find((entry) => entry.channel === channel);
    return (
      fallback ?? {
        channel,
        status: "done",
        v1: channel === "delivery",
        attempts: 0,
        lastError: null,
        externalRef: null,
        acknowledgedAt: startedAtIso,
        updatedAt: startedAtIso,
      }
    );
  });
}

@Injectable()
export class Board86Service {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
    @Inject(PosSandboxService) private readonly posSandbox: PosSandboxService,
  ) {}

  private async assertAccess(actor: Actor, venueId: string, meta: RequestMeta): Promise<void> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
  }

  private async assertActorCanAttemptMark(
    actor: Actor,
    venueId: string,
    meta: RequestMeta,
    details: Record<string, unknown>,
  ): Promise<void> {
    if (hasPermission(actor.roles, "mark_restore_86", { barItem: true })) {
      return;
    }
    await this.policies.assert(actor, "mark_restore_86", { barItem: false }, meta, {
      venueId,
      ...details,
    });
  }

  private async loadSnapshot(actor: Actor, venueId: string): Promise<Board86SnapshotDto> {
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      (client) => this.loadBoard(client, venueId),
    );
  }

  private async loadBoard(client: PoolClient, venueId: string): Promise<Board86SnapshotDto> {
    const venueResult = await client.query<VenueRow>(
      `select id, name, timezone, currency, now() as server_now
       from venue where id = $1`,
      [venueId],
    );
    const venue = venueResult.rows[0];
    if (!venue) {
      throw new ProblemException("not_found", { detail: "Venue not found." });
    }

    const itemResult = await client.query<LiveItemRow>(
      `select mi.id, m.id as menu_id, m.name as menu_name,
              c.id as category_id, c.name as category_name, c.name_en as category_name_en,
              c.sort_order as category_sort, mi.name_fr, mi.name_en, mi.price_cents,
              mi.available, mi.station_id, s.name as station_name, mi.metadata, mi.sort_order
       from menu_item mi
       join category c on c.id = mi.category_id
       join menu m on m.id = c.menu_id
       left join station s on s.id = mi.station_id
       where m.venue_id = $1 and mi.deleted_at is null and m.status = 'published'
         and m.version = (
           select max(m2.version) from menu m2
           where m2.venue_id = m.venue_id and m2.name = m.name
             and m2.locale = m.locale and m2.status = 'published'
         )
       order by m.name asc, c.sort_order asc, c.id asc, mi.sort_order asc,
                mi.created_at asc, mi.id asc`,
      [venueId],
    );
    const itemRows = itemResult.rows;

    const ingredientResult = await client.query<IngredientRow>(
      `select id, key, name_fr, name_en, sort_order
       from ingredient where venue_id = $1
       order by sort_order asc, name_fr asc, id asc`,
      [venueId],
    );
    const ingredientRows = ingredientResult.rows;
    const ingredientByKey = new Map(ingredientRows.map((row) => [row.key, row]));

    const linkResult = await client.query<{ menu_item_id: string; ingredient_key: string }>(
      `select mii.menu_item_id, i.key as ingredient_key
       from menu_item_ingredient mii
       join ingredient i on i.id = mii.ingredient_id
       where mii.venue_id = $1 and i.venue_id = $1
       order by i.sort_order asc, i.key asc`,
      [venueId],
    );
    const ingredientsByItem = new Map<string, string[]>();
    for (const row of linkResult.rows) {
      const list = ingredientsByItem.get(row.menu_item_id) ?? [];
      list.push(row.ingredient_key);
      ingredientsByItem.set(row.menu_item_id, list);
    }

    const activeResult = await client.query<Item86Row>(
      `select i.id, i.batch_id, i.scope, i.ingredient_key, i.menu_item_id, i.reason, i.note,
              i.started_at, i.source, i.actor_id, u.name as actor_name
       from item_86 i
       left join app_user u on u.id = i.actor_id
       where i.venue_id = $1 and i.ended_at is null
       order by i.started_at desc, i.id desc`,
      [venueId],
    );

    const batchRows = new Map<string, Item86Row[]>();
    for (const row of activeResult.rows) {
      const batchKey = row.batch_id ?? row.id;
      const list = batchRows.get(batchKey) ?? [];
      list.push(row);
      batchRows.set(batchKey, list);
    }

    const propagationByBatch = new Map<string, PropagationRow[]>();
    const batchIds = Array.from(batchRows.keys());
    if (batchIds.length > 0) {
      const propagationResult = await client.query<PropagationRow>(
        `select batch_id, channel, action, status, attempts, last_error, external_ref,
                acknowledged_at, updated_at
         from item_86_propagation
         where venue_id = $1 and action = 'mark' and batch_id = any($2::text[])
         order by batch_id asc, channel asc`,
        [venueId, batchIds],
      );
      for (const row of propagationResult.rows) {
        const list = propagationByBatch.get(row.batch_id) ?? [];
        list.push(row);
        propagationByBatch.set(row.batch_id, list);
      }
    }

    const itemById = new Map(itemRows.map((row) => [row.id, row]));
    const activeEntries: Board86ActiveEntryDto[] = [];
    for (const [batchId, rows] of batchRows) {
      const first = rows[0];
      if (!first) {
        continue;
      }
      const scope = asScope(first.scope);
      const ingredientKey = first.ingredient_key;
      const ingredient = ingredientKey ? ingredientByKey.get(ingredientKey) : undefined;
      const startedAtDate = rows.reduce(
        (earliest, row) =>
          new Date(row.started_at).getTime() < earliest.getTime()
            ? new Date(row.started_at)
            : earliest,
        new Date(first.started_at),
      );
      const startedAtIso = toIso(startedAtDate) as string;
      const menuItemIds: string[] = [];
      for (const row of rows) {
        if (!menuItemIds.includes(row.menu_item_id)) {
          menuItemIds.push(row.menu_item_id);
        }
      }
      const entryItems = menuItemIds.map((itemId) => {
        const item = itemById.get(itemId);
        return {
          id: itemId,
          nameFr: item?.name_fr ?? itemId,
          nameEn: item?.name_en ?? itemId,
          categoryName: item?.category_name ?? "",
          stationName: item?.station_name ?? null,
          isBar: item
            ? isBarMenuItem({
                kind: metadataKind(item.metadata),
                stationName: item.station_name,
                categoryName: item.category_name,
                categoryNameEn: item.category_name_en,
              })
            : false,
        };
      });
      const channels = orderChannels(propagationByBatch.get(batchId) ?? [], startedAtIso);
      activeEntries.push({
        id: batchId,
        batchId,
        scope,
        ingredientKey,
        ingredientNameFr: ingredient?.name_fr ?? null,
        ingredientNameEn: ingredient?.name_en ?? null,
        menuItemIds,
        items: entryItems,
        reason: first.reason,
        note: first.note,
        startedAt: startedAtIso,
        actor: first.actor_id ? { id: first.actor_id, name: first.actor_name ?? "" } : null,
        source: first.source,
        channels,
      });
    }
    activeEntries.sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));

    const activeByItem = new Map<string, Board86ActiveEntryDto>();
    for (const entry of activeEntries) {
      for (const itemId of entry.menuItemIds) {
        if (!activeByItem.has(itemId)) {
          activeByItem.set(itemId, entry);
        }
      }
    }

    const items: Board86ItemDto[] = itemRows.map((row) => {
      const kind = metadataKind(row.metadata);
      const active = activeByItem.get(row.id);
      return {
        id: row.id,
        menuId: row.menu_id,
        menuName: row.menu_name,
        categoryId: row.category_id,
        categoryName: row.category_name,
        categoryNameEn: row.category_name_en,
        nameFr: row.name_fr,
        nameEn: row.name_en,
        priceCents: row.price_cents,
        stationId: row.station_id,
        stationName: row.station_name,
        kind,
        isBar: isBarMenuItem({
          kind,
          stationName: row.station_name,
          categoryName: row.category_name,
          categoryNameEn: row.category_name_en,
        }),
        menuAvailable: row.available,
        state: active ? "sold_out" : "available",
        ingredientKeys: ingredientsByItem.get(row.id) ?? [],
        active86: active
          ? {
              batchId: active.batchId,
              scope: active.scope,
              ingredientKey: active.ingredientKey,
              reason: active.reason,
              note: active.note,
              startedAt: active.startedAt,
            }
          : null,
      };
    });

    const ingredients: Board86IngredientDto[] = [];
    for (const ingredient of ingredientRows) {
      const dependentItems = items
        .filter((item) => item.ingredientKeys.includes(ingredient.key))
        .map((item) => ({
          id: item.id,
          nameFr: item.nameFr,
          nameEn: item.nameEn,
          categoryName: item.categoryName,
          menuName: item.menuName,
          stationName: item.stationName,
          priceCents: item.priceCents,
        }));
      if (dependentItems.length === 0) {
        continue;
      }
      ingredients.push({
        id: ingredient.id,
        key: ingredient.key,
        nameFr: ingredient.name_fr,
        nameEn: ingredient.name_en,
        itemIds: dependentItems.map((item) => item.id),
        barOnly: dependentItems.every((item) => {
          const live = items.find((entry) => entry.id === item.id);
          return live?.isBar === true;
        }),
        dependentItems,
      });
    }

    const soldOutItems = items.filter((item) => item.state === "sold_out").length;
    const failedChannels = activeEntries.reduce(
      (sum, entry) => sum + entry.channels.filter((c) => c.status === "failed").length,
      0,
    );
    const pendingChannels = activeEntries.reduce(
      (sum, entry) => sum + entry.channels.filter((c) => c.status === "pending").length,
      0,
    );

    return {
      venue: {
        id: venue.id,
        name: venue.name,
        timezone: venue.timezone,
        currency: venue.currency,
      },
      serverTime: toIso(venue.server_now) as string,
      generatedAt: new Date().toISOString(),
      channels: [...ITEM_86_PROPAGATION_CHANNELS],
      items,
      ingredients,
      active: activeEntries,
      summary: {
        totalItems: items.length,
        availableItems: items.length - soldOutItems,
        soldOutItems,
        activeBatches: activeEntries.length,
        failedChannels,
        pendingChannels,
      },
    };
  }

  async getBoard(actor: Actor, venueId: string, meta: RequestMeta): Promise<Board86SnapshotDto> {
    await this.assertAccess(actor, venueId, meta);
    await this.policies.assert(actor, "view_menu", { readOnly: true }, meta, { venueId });
    return this.loadSnapshot(actor, venueId);
  }

  private async resolveMarkTarget(
    client: PoolClient,
    venueId: string,
    input: Mark86Input,
  ): Promise<{
    affectedItems: TargetItemRow[];
    ingredientKey: string | null;
    ingredientNameFr: string | null;
    ingredientNameEn: string | null;
    barItem: boolean;
  }> {
    if (input.scope === "item") {
      const result = await client.query<TargetItemRow & { deleted_at: Date | null }>(
        `select mi.id, mi.name_fr, mi.name_en, c.name as category_name,
                c.name_en as category_name_en, s.name as station_name, mi.metadata,
                mi.deleted_at
         from menu_item mi
         join category c on c.id = mi.category_id
         left join station s on s.id = mi.station_id
         where mi.id = $1 and mi.venue_id = $2`,
        [input.menuItemId, venueId],
      );
      const item = result.rows[0];
      if (!item || item.deleted_at !== null) {
        throw validationProblem("menuItemId", "item_not_found", "Menu item not found.");
      }
      const barItem = isBarMenuItem({
        kind: metadataKind(item.metadata),
        stationName: item.station_name,
        categoryName: item.category_name,
        categoryNameEn: item.category_name_en,
      });
      return {
        affectedItems: [item],
        ingredientKey: null,
        ingredientNameFr: null,
        ingredientNameEn: null,
        barItem,
      };
    }

    const ingredientResult = await client.query<IngredientRow>(
      `select id, key, name_fr, name_en, sort_order
       from ingredient where venue_id = $1 and key = $2`,
      [venueId, input.ingredientKey],
    );
    const ingredient = ingredientResult.rows[0];
    if (!ingredient) {
      throw validationProblem("ingredientKey", "ingredient_not_found", "Ingredient not found.");
    }
    const dependentResult = await client.query<TargetItemRow>(
      `select mi.id, mi.name_fr, mi.name_en, c.name as category_name,
              c.name_en as category_name_en, s.name as station_name, mi.metadata
       from menu_item_ingredient mii
       join ingredient ing on ing.id = mii.ingredient_id
       join menu_item mi on mi.id = mii.menu_item_id
       join category c on c.id = mi.category_id
       join menu m on m.id = c.menu_id
       left join station s on s.id = mi.station_id
       where mii.venue_id = $1 and ing.venue_id = $1 and ing.key = $2
         and mi.deleted_at is null and m.status = 'published'
         and m.version = (
           select max(m2.version) from menu m2
           where m2.venue_id = m.venue_id and m2.name = m.name
             and m2.locale = m.locale and m2.status = 'published'
         )
       order by mi.id asc`,
      [venueId, input.ingredientKey],
    );
    if (dependentResult.rows.length === 0) {
      throw validationProblem(
        "ingredientKey",
        "ingredient_no_dependents",
        "This ingredient is not used by any live menu item.",
      );
    }
    const barItem = dependentResult.rows.every((item) =>
      isBarMenuItem({
        kind: metadataKind(item.metadata),
        stationName: item.station_name,
        categoryName: item.category_name,
        categoryNameEn: item.category_name_en,
      }),
    );
    return {
      affectedItems: dependentResult.rows,
      ingredientKey: ingredient.key,
      ingredientNameFr: ingredient.name_fr,
      ingredientNameEn: ingredient.name_en,
      barItem,
    };
  }

  async mark86(
    actor: Actor,
    venueId: string,
    input: Mark86Input,
    meta: RequestMeta,
  ): Promise<Board86SnapshotDto> {
    await this.assertAccess(actor, venueId, meta);
    const targetDetails =
      input.scope === "item"
        ? { scope: input.scope, menuItemId: input.menuItemId }
        : { scope: input.scope, ingredientKey: input.ingredientKey };
    await this.assertActorCanAttemptMark(actor, venueId, meta, targetDetails);

    const outcome = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client): Promise<MarkOutcome> => {
        const target = await this.resolveMarkTarget(client, venueId, input);
        if (!hasPermission(actor.roles, "mark_restore_86", { barItem: target.barItem })) {
          return {
            kind: "forbidden",
            barItem: target.barItem,
            scope: input.scope,
            target: input.scope === "item" ? input.menuItemId : input.ingredientKey,
          };
        }

        const batchId = input.clientRequestId ?? newId("b86");
        await client.query("select pg_advisory_xact_lock(hashtext($1))", [
          `item86:${venueId}:${batchId}`,
        ]);
        const existing = await client.query<{ id: string }>(
          `select id from item_86
           where venue_id = $1 and (batch_id = $2 or id = $2)
           limit 1`,
          [venueId, batchId],
        );
        if (existing.rows[0]) {
          return { kind: "duplicate", batchId };
        }

        const affectedIds = target.affectedItems.map((item) => item.id);
        if (affectedIds.length === 0) {
          throw validationProblem(
            input.scope === "item" ? "menuItemId" : "ingredientKey",
            "item_not_found",
            "No menu items are affected by this 86.",
          );
        }

        if (input.scope === "item") {
          const active = await client.query(
            `select 1 from item_86
             where venue_id = $1 and menu_item_id = $2 and ended_at is null
             limit 1`,
            [venueId, input.menuItemId],
          );
          if (active.rows[0]) {
            throw conflictProblem("menuItemId", "already_86ed", "This item is already marked 86.");
          }
        } else {
          const active = await client.query(
            `select 1 from item_86
             where venue_id = $1 and scope = 'ingredient' and ingredient_key = $2
               and ended_at is null
             limit 1`,
            [venueId, input.ingredientKey],
          );
          if (active.rows[0]) {
            throw conflictProblem(
              "ingredientKey",
              "already_86ed",
              "This ingredient is already marked 86.",
            );
          }
        }

        const nowResult = await client.query<{ now: Date }>("select now() as now");
        const now = new Date(nowResult.rows[0]?.now ?? Date.now());
        const source = input.source ?? "cloud";
        const note = input.note?.trim() ? input.note.trim() : null;
        for (const itemId of affectedIds) {
          await client.query(
            `insert into item_86
               (id, tenant_id, venue_id, menu_item_id, reason, started_at, ended_at, actor_id,
                batch_id, scope, ingredient_key, note, source)
             values ($1, $2, $3, $4, $5, $6, null, $7, $8, $9, $10, $11, $12)`,
            [
              newId("i86"),
              actor.tenantId,
              venueId,
              itemId,
              input.reason,
              now,
              actor.userId,
              batchId,
              input.scope,
              target.ingredientKey,
              note,
              source,
            ],
          );
        }
        const plan = create86PropagationPlan();
        for (const entry of plan) {
          await client.query(
            `insert into item_86_propagation
               (id, tenant_id, venue_id, batch_id, channel, action, status, attempts,
                last_error, external_ref, acknowledged_at)
             values ($1, $2, $3, $4, $5, 'mark', $6, 0, null, null, $7)`,
            [
              newId("i86p"),
              actor.tenantId,
              venueId,
              batchId,
              entry.channel,
              entry.status,
              entry.status === "done" ? now : null,
            ],
          );
        }
        const affectedById = new Map(target.affectedItems.map((item) => [item.id, item]));
        const auditItems = affectedIds.map((itemId) => {
          const item = affectedById.get(itemId);
          return {
            id: itemId,
            nameFr: item?.name_fr ?? itemId,
            nameEn: item?.name_en ?? itemId,
          };
        });
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "item.86ed",
          entity: "item_86",
          entityId: batchId,
          before: null,
          after: {
            batchId,
            scope: input.scope,
            ingredientKey: target.ingredientKey,
            ingredientNameFr: target.ingredientNameFr,
            ingredientNameEn: target.ingredientNameEn,
            menuItemIds: affectedIds,
            items: auditItems,
            reason: input.reason,
            note,
            source,
            startedAt: now.toISOString(),
            channels: plan.map((entry) => ({
              channel: entry.channel,
              status: entry.status,
              ...(entry.v1 ? { v1: true } : {}),
            })),
          },
          meta,
        });
        const payload = {
          batchId,
          scope: input.scope,
          ingredientKey: target.ingredientKey,
          menuItemIds: affectedIds,
          reason: input.reason,
          note,
          source,
          startedAt: now.toISOString(),
        };
        const payloadHash = createHash("sha256").update(JSON.stringify(payload)).digest("hex");
        await client.query(
          `insert into sync_outbox
             (id, tenant_id, venue_id, aggregate_type, aggregate_id, event_type, payload,
              payload_hash, idempotency_key, status, attempts)
           values ($1, $2, $3, 'item_86', $4, 'item.86ed', $5::jsonb, $6, $7, 'pending', 0)`,
          [
            newId("sbo"),
            actor.tenantId,
            venueId,
            batchId,
            JSON.stringify(payload),
            payloadHash,
            `item.86ed:${batchId}`,
          ],
        );
        return {
          kind: "created",
          batchId,
          itemIds: affectedIds,
          scope: input.scope,
          ingredientKey: target.ingredientKey,
          reason: input.reason,
          note,
          source,
        };
      },
    );

    if (outcome.kind === "forbidden") {
      await this.policies.assert(actor, "mark_restore_86", { barItem: outcome.barItem }, meta, {
        venueId,
        scope: outcome.scope,
        target: outcome.target,
      });
      throw new ProblemException("forbidden", {
        detail: "Your role cannot mark or restore this item 86.",
      });
    }
    if (outcome.kind === "duplicate") {
      return this.loadSnapshot(actor, venueId);
    }

    const channels = await this.attemptChannelSync({
      tenantId: actor.tenantId,
      actorId: actor.userId,
      venueId,
      batchId: outcome.batchId,
      action: "mark",
      scope: outcome.scope,
      ingredientKey: outcome.ingredientKey,
      reason: outcome.reason,
      itemIds: outcome.itemIds,
    });
    const snapshot = await this.loadSnapshot(actor, venueId);
    await this.publishEvent(actor, venueId, meta, {
      type: "item.86ed",
      batchId: outcome.batchId,
      payload: {
        batchId: outcome.batchId,
        scope: outcome.scope,
        ingredientKey: outcome.ingredientKey,
        menuItemIds: outcome.itemIds,
        reason: outcome.reason,
        note: outcome.note,
        source: outcome.source,
        channels,
      },
    });
    return snapshot;
  }

  async restore86(
    actor: Actor,
    venueId: string,
    entryId: string,
    input: Restore86Input,
    meta: RequestMeta,
  ): Promise<Board86SnapshotDto> {
    await this.assertAccess(actor, venueId, meta);
    await this.assertActorCanAttemptMark(actor, venueId, meta, { batchId: entryId });
    const note = input.note?.trim() ? input.note.trim() : null;

    const outcome = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client): Promise<RestoreOutcome> => {
        const rowResult = await client.query<RestoreRow>(
          `select i.id, i.batch_id, i.scope, i.ingredient_key, i.menu_item_id, i.reason, i.note,
                  i.started_at, i.ended_at, mi.name_fr as menu_item_name_fr,
                  mi.name_en as menu_item_name_en, c.name as category_name,
                  c.name_en as category_name_en, s.name as station_name, mi.metadata
           from item_86 i
           join menu_item mi on mi.id = i.menu_item_id
           join category c on c.id = mi.category_id
           left join station s on s.id = mi.station_id
           where i.venue_id = $1 and (i.batch_id = $2 or i.id = $2)
           order by i.id asc
           for update of i`,
          [venueId, entryId],
        );
        const rows = rowResult.rows;
        if (rows.length === 0) {
          throw new ProblemException("not_found", { detail: "86 entry not found." });
        }
        const barItem = rows.every((row) =>
          isBarMenuItem({
            kind: metadataKind(row.metadata),
            stationName: row.station_name,
            categoryName: row.category_name,
            categoryNameEn: row.category_name_en,
          }),
        );
        if (!hasPermission(actor.roles, "mark_restore_86", { barItem })) {
          return {
            kind: "forbidden",
            barItem,
            batchId: rows[0]?.batch_id ?? rows[0]?.id ?? entryId,
          };
        }
        const activeRows = rows.filter((row) => row.ended_at === null);
        const batchId = activeRows[0]?.batch_id ?? rows[0]?.batch_id ?? rows[0]?.id ?? entryId;
        if (activeRows.length === 0) {
          return { kind: "duplicate", batchId };
        }

        const nowResult = await client.query<{ now: Date }>("select now() as now");
        const now = new Date(nowResult.rows[0]?.now ?? Date.now());
        const activeIds = activeRows.map((row) => row.id);
        await client.query(
          `update item_86
           set ended_at = $2, restore_note = $3, restored_by = $4
           where venue_id = $1 and id = any($5::text[]) and ended_at is null`,
          [venueId, now, note, actor.userId, activeIds],
        );

        const plan = create86PropagationPlan();
        for (const entry of plan) {
          await client.query(
            `insert into item_86_propagation
               (id, tenant_id, venue_id, batch_id, channel, action, status, attempts,
                last_error, external_ref, acknowledged_at)
             values ($1, $2, $3, $4, $5, 'restore', $6, 0, null, null, $7)
             on conflict (batch_id, action, channel) do nothing`,
            [
              newId("i86p"),
              actor.tenantId,
              venueId,
              batchId,
              entry.channel,
              entry.status,
              entry.status === "done" ? now : null,
            ],
          );
        }

        const itemIds = Array.from(new Set(rows.map((row) => row.menu_item_id)));
        const scope = asScope(rows[0]?.scope ?? "item");
        const ingredientKey = rows[0]?.ingredient_key ?? null;
        const reason = rows[0]?.reason ?? "other";
        const startedAt = rows[0]?.started_at ?? now;
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "item.restored",
          entity: "item_86",
          entityId: batchId,
          before: {
            active: true,
            batchId,
            scope,
            ingredientKey,
            menuItemIds: itemIds,
            reason,
            startedAt: toIso(startedAt),
          },
          after: {
            active: false,
            batchId,
            scope,
            ingredientKey,
            menuItemIds: itemIds,
            restoredAt: now.toISOString(),
            restoreNote: note,
            channels: plan.map((entry) => ({
              channel: entry.channel,
              status: entry.status,
              ...(entry.v1 ? { v1: true } : {}),
            })),
          },
          meta,
        });
        const payload = {
          batchId,
          scope,
          ingredientKey,
          menuItemIds: itemIds,
          restoreNote: note,
          restoredAt: now.toISOString(),
        };
        const payloadHash = createHash("sha256").update(JSON.stringify(payload)).digest("hex");
        await client.query(
          `insert into sync_outbox
             (id, tenant_id, venue_id, aggregate_type, aggregate_id, event_type, payload,
              payload_hash, idempotency_key, status, attempts)
           values ($1, $2, $3, 'item_86', $4, 'item.restored', $5::jsonb, $6, $7, 'pending', 0)
           on conflict (venue_id, idempotency_key) do nothing`,
          [
            newId("sbo"),
            actor.tenantId,
            venueId,
            batchId,
            JSON.stringify(payload),
            payloadHash,
            `item.restored:${batchId}`,
          ],
        );
        return {
          kind: "restored",
          batchId,
          itemIds,
          scope,
          ingredientKey,
          restoreNote: note,
        };
      },
    );

    if (outcome.kind === "forbidden") {
      await this.policies.assert(actor, "mark_restore_86", { barItem: outcome.barItem }, meta, {
        venueId,
        batchId: outcome.batchId,
      });
      throw new ProblemException("forbidden", {
        detail: "Your role cannot mark or restore this item 86.",
      });
    }
    if (outcome.kind === "duplicate") {
      return this.loadSnapshot(actor, venueId);
    }

    const channels = await this.attemptChannelSync({
      tenantId: actor.tenantId,
      actorId: actor.userId,
      venueId,
      batchId: outcome.batchId,
      action: "restore",
      scope: outcome.scope,
      ingredientKey: outcome.ingredientKey,
      reason: "restore",
      itemIds: outcome.itemIds,
    });
    const snapshot = await this.loadSnapshot(actor, venueId);
    await this.publishEvent(actor, venueId, meta, {
      type: "item.restored",
      batchId: outcome.batchId,
      payload: {
        batchId: outcome.batchId,
        scope: outcome.scope,
        ingredientKey: outcome.ingredientKey,
        menuItemIds: outcome.itemIds,
        restoreNote: outcome.restoreNote,
        channels,
      },
    });
    return snapshot;
  }

  async retry86(
    actor: Actor,
    venueId: string,
    entryId: string,
    meta: RequestMeta,
  ): Promise<Board86SnapshotDto> {
    await this.assertAccess(actor, venueId, meta);
    await this.assertActorCanAttemptMark(actor, venueId, meta, { batchId: entryId });

    const outcome = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client): Promise<RetryOutcome> => {
        const rowResult = await client.query<RestoreRow>(
          `select i.id, i.batch_id, i.scope, i.ingredient_key, i.menu_item_id, i.reason, i.note,
                  i.started_at, i.ended_at, mi.name_fr as menu_item_name_fr,
                  mi.name_en as menu_item_name_en, c.name as category_name,
                  c.name_en as category_name_en, s.name as station_name, mi.metadata
           from item_86 i
           join menu_item mi on mi.id = i.menu_item_id
           join category c on c.id = mi.category_id
           left join station s on s.id = mi.station_id
           where i.venue_id = $1 and (i.batch_id = $2 or i.id = $2)
           order by i.id asc`,
          [venueId, entryId],
        );
        const rows = rowResult.rows;
        if (rows.length === 0) {
          throw new ProblemException("not_found", { detail: "86 entry not found." });
        }
        const barItem = rows.every((row) =>
          isBarMenuItem({
            kind: metadataKind(row.metadata),
            stationName: row.station_name,
            categoryName: row.category_name,
            categoryNameEn: row.category_name_en,
          }),
        );
        const batchId = rows[0]?.batch_id ?? rows[0]?.id ?? entryId;
        if (!hasPermission(actor.roles, "mark_restore_86", { barItem })) {
          return { kind: "forbidden", barItem, batchId };
        }
        const action = rows.some((row) => row.ended_at === null) ? "mark" : "restore";
        const propagation = await client.query<{ status: string }>(
          `select status from item_86_propagation
           where venue_id = $1 and batch_id = $2 and action = $3`,
          [venueId, batchId, action],
        );
        if (
          propagation.rows.length === 0 ||
          propagation.rows.every((row) => row.status === "done")
        ) {
          return { kind: "noop", batchId };
        }
        return {
          kind: "retry",
          batchId,
          action,
          itemIds: Array.from(new Set(rows.map((row) => row.menu_item_id))),
          scope: asScope(rows[0]?.scope ?? "item"),
          ingredientKey: rows[0]?.ingredient_key ?? null,
          reason: rows[0]?.reason ?? "other",
        };
      },
    );

    if (outcome.kind === "forbidden") {
      await this.policies.assert(actor, "mark_restore_86", { barItem: outcome.barItem }, meta, {
        venueId,
        batchId: outcome.batchId,
      });
      throw new ProblemException("forbidden", {
        detail: "Your role cannot mark or restore this item 86.",
      });
    }
    if (outcome.kind === "noop") {
      return this.loadSnapshot(actor, venueId);
    }

    const channels = await this.attemptChannelSync({
      tenantId: actor.tenantId,
      actorId: actor.userId,
      venueId,
      batchId: outcome.batchId,
      action: outcome.action,
      scope: outcome.scope,
      ingredientKey: outcome.ingredientKey,
      reason: outcome.reason,
      itemIds: outcome.itemIds,
    });
    const snapshot = await this.loadSnapshot(actor, venueId);
    await this.publishEvent(actor, venueId, meta, {
      type: outcome.action === "mark" ? "item.86ed" : "item.restored",
      batchId: outcome.batchId,
      idempotencySuffix: `retry:${Date.now()}`,
      payload: {
        batchId: outcome.batchId,
        action: outcome.action,
        scope: outcome.scope,
        ingredientKey: outcome.ingredientKey,
        menuItemIds: outcome.itemIds,
        retried: true,
        channels,
      },
    });
    return snapshot;
  }

  private async attemptChannelSync(input: ChannelSyncInput): Promise<Board86ChannelDto[]> {
    const ack = await this.posSandbox.pushAvailability({
      tenantId: input.tenantId,
      venueId: input.venueId,
      batchId: input.batchId,
      action: input.action,
      scope: input.scope,
      ingredientKey: input.ingredientKey,
      itemIds: input.itemIds,
      reason: input.reason,
    });
    const status: Item86PropagationStatus = ack.ok ? "done" : "failed";
    const lastError = ack.ok ? null : ack.error;
    const externalRef = ack.ok ? ack.externalRef : null;
    const acknowledgedAt = ack.ok ? new Date(ack.acknowledgedAt) : null;
    const outboxKey = `${input.action === "mark" ? "item.86ed" : "item.restored"}:${input.batchId}`;
    return this.database.withAppContext(
      { tenantId: input.tenantId, userId: input.actorId },
      async (client) => {
        await client.query(
          `update item_86_propagation
           set status = $4, attempts = attempts + 1, last_error = $5, external_ref = $6,
               acknowledged_at = $7, updated_at = now()
           where venue_id = $1 and batch_id = $2 and action = $3 and channel = 'pos'`,
          [
            input.venueId,
            input.batchId,
            input.action,
            status,
            lastError,
            externalRef,
            acknowledgedAt,
          ],
        );
        await client.query(
          `update sync_outbox
           set status = $3, attempts = attempts + 1, last_error = $4, updated_at = now()
           where venue_id = $1 and idempotency_key = $2`,
          [input.venueId, outboxKey, ack.ok ? "sent" : "failed", lastError],
        );
        const channelRows = await client.query<PropagationRow>(
          `select batch_id, channel, action, status, attempts, last_error, external_ref,
                  acknowledged_at, updated_at
           from item_86_propagation
           where venue_id = $1 and batch_id = $2 and action = $3
           order by channel asc`,
          [input.venueId, input.batchId, input.action],
        );
        const fallbackAt = new Date().toISOString();
        return orderChannels(channelRows.rows, fallbackAt);
      },
    );
  }

  private async publishEvent(
    actor: Actor,
    venueId: string,
    meta: RequestMeta,
    event: {
      type: "item.86ed" | "item.restored";
      batchId: string;
      payload: Record<string, unknown>;
      idempotencySuffix?: string;
    },
  ): Promise<void> {
    try {
      await this.realtime.publish({
        type: event.type,
        tenantId: actor.tenantId,
        venueId,
        aggregateId: event.batchId,
        actorId: actor.userId,
        traceId: meta.traceId,
        idempotencyKey: `${event.type}:${event.batchId}${event.idempotencySuffix ? `:${event.idempotencySuffix}` : ""}`,
        payload: event.payload,
      });
    } catch {
      // Realtime fan-out is best-effort; audit + outbox remain authoritative.
    }
  }
}
