import {
  BOARD86_HUB_CHANNEL,
  BOARD86_HUB_EVENT,
  ITEM_86_PROPAGATION_CHANNELS,
  type Item86PropagationChannel,
  type Item86PropagationStatus,
  type Item86Reason,
  normalizeItem86Reason,
  propagationTone,
} from "@vif/domain/board86";
import type {
  Board86AccessMode,
  Board86ActiveEntry,
  Board86Filter,
  Board86HubMessage,
  Board86Ingredient,
  Board86Item,
  Board86OfflineOp,
  Board86Snapshot,
  Mark86Payload,
} from "./types";

export { BOARD86_HUB_CHANNEL, BOARD86_HUB_EVENT };

/** Keys returned here are relative to the `board` next-intl namespace. */
export const BOARD86_REASON_LABEL_KEYS: Record<Item86Reason, string> = {
  ingredient_missing: "reasonIngredientMissing",
  stock_out: "reasonStockOut",
  quality: "reasonQuality",
  other: "reasonOther",
};

export const BOARD86_CHANNEL_LABEL_KEYS: Record<Item86PropagationChannel, string> = {
  kitchen: "channelKitchen",
  ordering: "channelOrdering",
  qr: "channelQr",
  pos: "channelPos",
  delivery: "channelDelivery",
};

export const BOARD86_CHANNEL_STATUS_KEYS: Record<Item86PropagationStatus, string> = {
  pending: "channelPending",
  done: "channelDone",
  failed: "channelFailed",
};

export function reasonLabelKey(reason: string): string {
  return BOARD86_REASON_LABEL_KEYS[normalizeItem86Reason(reason)];
}

export function channelLabelKey(channel: Item86PropagationChannel): string {
  return BOARD86_CHANNEL_LABEL_KEYS[channel];
}

export function channelStatusKey(status: Item86PropagationStatus): string {
  return BOARD86_CHANNEL_STATUS_KEYS[status];
}

export function channelTone(status: Item86PropagationStatus): "amber" | "moss" | "red" {
  return propagationTone(status);
}

const STATION_LABEL_KEYS: Record<string, string> = {
  chaud: "stationChaud",
  grill: "stationGrill",
  "garde-manger": "stationCold",
  patisserie: "stationPastry",
  bar: "stationBar",
  pass: "stationPass",
};

export function stationLabelKey(stationName: string | null | undefined): string | null {
  if (!stationName) {
    return null;
  }
  const normalized = normalizeBoardSearch(stationName);
  return STATION_LABEL_KEYS[normalized] ?? null;
}

/** Only the four reason presets are offered by the 86 sheet. */
export const BOARD86_REASON_ORDER = [
  "ingredient_missing",
  "stock_out",
  "quality",
  "other",
] as const;

export const BOARD86_DEFAULT_REASON: Item86Reason = "stock_out";

export function boardAccessModeFromRoles(roles: ReadonlyArray<string>): Board86AccessMode {
  if (
    roles.some(
      (role) =>
        role === "owner" || role === "manager" || role === "kitchen_manager" || role === "kitchen",
    )
  ) {
    return "full";
  }
  if (roles.includes("bartender")) {
    return "bar";
  }
  return "none";
}

export function canManageItem(
  accessMode: Board86AccessMode,
  item: Pick<Board86Item, "isBar">,
): boolean {
  if (accessMode === "full") {
    return true;
  }
  if (accessMode === "bar") {
    return item.isBar;
  }
  return false;
}

export function normalizeBoardSearch(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function filterBoardItems(
  snapshot: Board86Snapshot,
  filter: Board86Filter,
  query: string,
): Board86Item[] {
  const needle = normalizeBoardSearch(query);
  return snapshot.items.filter((item) => {
    if (filter === "available" && item.state !== "available") {
      return false;
    }
    if (filter === "sold_out" && item.state !== "sold_out") {
      return false;
    }
    if (!needle) {
      return true;
    }
    const haystack = normalizeBoardSearch(
      [
        item.nameFr,
        item.nameEn,
        item.categoryName,
        item.categoryNameEn ?? "",
        item.stationName ?? "",
        item.menuName,
        item.ingredientKeys.join(" "),
      ].join(" "),
    );
    return haystack.includes(needle);
  });
}

export interface Board86CategoryGroup {
  key: string;
  menuId: string;
  menuName: string;
  categoryId: string;
  categoryName: string;
  categoryNameEn: string | null;
  items: Board86Item[];
}

export function groupBoardItems(items: ReadonlyArray<Board86Item>): Board86CategoryGroup[] {
  const groups: Board86CategoryGroup[] = [];
  const byKey = new Map<string, Board86CategoryGroup>();
  for (const item of items) {
    const key = `${item.menuId}::${item.categoryId}`;
    let group = byKey.get(key);
    if (!group) {
      group = {
        key,
        menuId: item.menuId,
        menuName: item.menuName,
        categoryId: item.categoryId,
        categoryName: item.categoryName,
        categoryNameEn: item.categoryNameEn,
        items: [],
      };
      byKey.set(key, group);
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

export function localizedItemName(
  item: Pick<Board86Item, "nameFr" | "nameEn">,
  locale: string,
): string {
  return locale === "en-CA" ? item.nameEn : item.nameFr;
}

export function localizedCategoryName(
  group: Pick<Board86CategoryGroup, "categoryName" | "categoryNameEn">,
  locale: string,
): string {
  return locale === "en-CA" && group.categoryNameEn?.trim()
    ? group.categoryNameEn
    : group.categoryName;
}

export function localizedIngredientName(
  ingredient: Pick<Board86Ingredient, "nameFr" | "nameEn">,
  locale: string,
): string {
  return locale === "en-CA" ? ingredient.nameEn : ingredient.nameFr;
}

export function localizedActiveIngredientName(
  entry: Pick<Board86ActiveEntry, "ingredientNameFr" | "ingredientNameEn" | "ingredientKey">,
  locale: string,
): string {
  const localized =
    locale === "en-CA"
      ? (entry.ingredientNameEn ?? entry.ingredientNameFr)
      : (entry.ingredientNameFr ?? entry.ingredientNameEn);
  return localized ?? entry.ingredientKey ?? "";
}

// ---------------------------------------------------------------------------
// Offline queue + hub overlays
// ---------------------------------------------------------------------------

export const BOARD86_SNAPSHOT_CACHE_PREFIX = "vif.board86.cache.";
export const BOARD86_OUTBOX_PREFIX = "vif.board86.outbox.";

export function board86SnapshotCacheKey(venueId: string): string {
  return `${BOARD86_SNAPSHOT_CACHE_PREFIX}${venueId}`;
}

export function board86OutboxKey(venueId: string): string {
  return `${BOARD86_OUTBOX_PREFIX}${venueId}`;
}

export function createOffline86RequestId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `off86_${crypto.randomUUID().replaceAll("-", "")}`;
    }
  } catch {
    // Fall back to a time-based id below.
  }
  return `off86_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createOffline86OpId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `op86_${crypto.randomUUID().replaceAll("-", "")}`;
    }
  } catch {
    // Fall back to a time-based id below.
  }
  return `op86_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseStoredBoardSnapshot(raw: string | null): Board86Snapshot | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      !isRecord(parsed) ||
      !isRecord(parsed.venue) ||
      !Array.isArray(parsed.items) ||
      !Array.isArray(parsed.active) ||
      !Array.isArray(parsed.ingredients)
    ) {
      return null;
    }
    return parsed as unknown as Board86Snapshot;
  } catch {
    return null;
  }
}

export function parseStoredBoardOps(raw: string | null): Board86OfflineOp[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const ops: Board86OfflineOp[] = [];
    for (const entry of parsed) {
      if (!isRecord(entry) || typeof entry.id !== "string" || typeof entry.createdAt !== "string") {
        continue;
      }
      if (entry.kind === "mark") {
        if (
          typeof entry.clientRequestId !== "string" ||
          (entry.scope !== "item" && entry.scope !== "ingredient") ||
          typeof entry.reason !== "string"
        ) {
          continue;
        }
        const reason = entry.reason as Item86Reason;
        const note = typeof entry.note === "string" ? entry.note : null;
        if (entry.scope === "item" && typeof entry.menuItemId === "string") {
          ops.push({
            id: entry.id,
            kind: "mark",
            clientRequestId: entry.clientRequestId,
            scope: "item",
            menuItemId: entry.menuItemId,
            reason,
            note,
            createdAt: entry.createdAt,
          });
        } else if (entry.scope === "ingredient" && typeof entry.ingredientKey === "string") {
          ops.push({
            id: entry.id,
            kind: "mark",
            clientRequestId: entry.clientRequestId,
            scope: "ingredient",
            ingredientKey: entry.ingredientKey,
            reason,
            note,
            createdAt: entry.createdAt,
          });
        }
      } else if (entry.kind === "restore" && typeof entry.batchId === "string") {
        ops.push({
          id: entry.id,
          kind: "restore",
          batchId: entry.batchId,
          note: typeof entry.note === "string" ? entry.note : null,
          createdAt: entry.createdAt,
        });
      }
    }
    return ops;
  } catch {
    return [];
  }
}

export function markPayloadFromOp(op: Extract<Board86OfflineOp, { kind: "mark" }>): Mark86Payload {
  if (op.scope === "item") {
    return {
      scope: "item",
      menuItemId: op.menuItemId,
      reason: op.reason,
      ...(op.note ? { note: op.note } : {}),
      clientRequestId: op.clientRequestId,
      source: "offline",
    };
  }
  return {
    scope: "ingredient",
    ingredientKey: op.ingredientKey,
    reason: op.reason,
    ...(op.note ? { note: op.note } : {}),
    clientRequestId: op.clientRequestId,
    source: "offline",
  };
}

function localPendingChannels(): Board86ActiveEntry["channels"] {
  const now = new Date().toISOString();
  return ITEM_86_PROPAGATION_CHANNELS.map((channel) => ({
    channel,
    status:
      channel === "pos" || channel === "kitchen" || channel === "ordering" || channel === "qr"
        ? channel === "pos"
          ? ("pending" as const)
          : ("done" as const)
        : ("done" as const),
    v1: channel === "delivery",
    attempts: 0,
    lastError: null,
    externalRef: null,
    acknowledgedAt: channel === "pos" ? null : now,
    updatedAt: now,
  }));
}

function recomputeSnapshot(snapshot: Board86Snapshot): Board86Snapshot {
  const activeByItem = new Map<string, Board86ActiveEntry>();
  for (const entry of snapshot.active) {
    for (const itemId of entry.menuItemIds) {
      if (!activeByItem.has(itemId)) {
        activeByItem.set(itemId, entry);
      }
    }
  }
  const items = snapshot.items.map((item) => {
    const entry = activeByItem.get(item.id);
    return {
      ...item,
      state: entry ? ("sold_out" as const) : ("available" as const),
      active86: entry
        ? {
            batchId: entry.batchId,
            scope: entry.scope,
            ingredientKey: entry.ingredientKey,
            reason: entry.reason,
            note: entry.note,
            startedAt: entry.startedAt,
          }
        : null,
    };
  });
  const soldOutItems = items.filter((item) => item.state === "sold_out").length;
  const failedChannels = snapshot.active.reduce(
    (sum, entry) => sum + entry.channels.filter((channel) => channel.status === "failed").length,
    0,
  );
  const pendingChannels = snapshot.active.reduce(
    (sum, entry) => sum + entry.channels.filter((channel) => channel.status === "pending").length,
    0,
  );
  return {
    ...snapshot,
    items,
    summary: {
      totalItems: items.length,
      availableItems: items.length - soldOutItems,
      soldOutItems,
      activeBatches: snapshot.active.length,
      failedChannels,
      pendingChannels,
    },
  };
}

function applyLocalMark(
  snapshot: Board86Snapshot,
  payload: {
    batchId: string;
    scope: "item" | "ingredient";
    menuItemId?: string;
    ingredientKey?: string;
    reason: string;
    note: string | null;
    startedAt: string;
    source: string;
    hubMessage?: Board86HubMessage;
  },
): Board86Snapshot {
  let itemIds: string[] = [];
  let ingredientNameFr: string | null = null;
  let ingredientNameEn: string | null = null;
  if (payload.scope === "item" && payload.menuItemId) {
    itemIds = [payload.menuItemId];
  } else if (payload.scope === "ingredient" && payload.ingredientKey) {
    const ingredient = snapshot.ingredients.find((entry) => entry.key === payload.ingredientKey);
    itemIds = ingredient?.itemIds ?? payload.hubMessage?.menuItemIds ?? [];
    ingredientNameFr = ingredient?.nameFr ?? payload.hubMessage?.ingredientNameFr ?? null;
    ingredientNameEn = ingredient?.nameEn ?? payload.hubMessage?.ingredientNameEn ?? null;
  }
  const items = itemIds.map((itemId) => {
    const live = snapshot.items.find((item) => item.id === itemId);
    const hub = payload.hubMessage?.items?.find((item) => item.id === itemId);
    return {
      id: itemId,
      nameFr: live?.nameFr ?? hub?.nameFr ?? itemId,
      nameEn: live?.nameEn ?? hub?.nameEn ?? itemId,
      categoryName: live?.categoryName ?? hub?.categoryName ?? "",
      stationName: live?.stationName ?? hub?.stationName ?? null,
      isBar: live?.isBar ?? hub?.isBar ?? false,
    };
  });
  const existing = snapshot.active.find((entry) => entry.batchId === payload.batchId);
  if (existing) {
    return snapshot;
  }
  const entry: Board86ActiveEntry = {
    id: payload.batchId,
    batchId: payload.batchId,
    scope: payload.scope,
    ingredientKey: payload.ingredientKey ?? null,
    ingredientNameFr,
    ingredientNameEn,
    menuItemIds: itemIds,
    items,
    reason: payload.reason,
    note: payload.note,
    startedAt: payload.startedAt,
    actor: null,
    source: payload.source,
    channels: localPendingChannels(),
    pendingSync: true,
  };
  return recomputeSnapshot({
    ...snapshot,
    active: [entry, ...snapshot.active],
  });
}

function applyLocalRestore(snapshot: Board86Snapshot, batchId: string): Board86Snapshot {
  if (!snapshot.active.some((entry) => entry.batchId === batchId)) {
    return snapshot;
  }
  return recomputeSnapshot({
    ...snapshot,
    active: snapshot.active.filter((entry) => entry.batchId !== batchId),
  });
}

/** Applies queued offline/hub operations to a server snapshot in order. */
export function applyOfflineOps(
  snapshot: Board86Snapshot,
  ops: ReadonlyArray<Board86OfflineOp>,
): Board86Snapshot {
  let next = snapshot;
  for (const op of ops) {
    if (op.kind === "mark") {
      next = applyLocalMark(next, {
        batchId: op.clientRequestId,
        scope: op.scope,
        ...(op.scope === "item"
          ? { menuItemId: op.menuItemId }
          : { ingredientKey: op.ingredientKey }),
        reason: op.reason,
        note: op.note,
        startedAt: op.createdAt,
        source: "offline",
      });
    } else {
      next = applyLocalRestore(next, op.batchId);
    }
  }
  return next;
}

export function applyHubOverlayOps(
  snapshot: Board86Snapshot,
  messages: ReadonlyArray<Board86HubMessage>,
): Board86Snapshot {
  let next = snapshot;
  for (const message of messages) {
    if (message.type === "restore") {
      next = applyLocalRestore(next, message.batchId);
      continue;
    }
    next = applyLocalMark(next, {
      batchId: message.batchId,
      scope: message.scope,
      ...(message.menuItemIds[0] ? { menuItemId: message.menuItemIds[0] } : {}),
      ...(message.ingredientKey ? { ingredientKey: message.ingredientKey } : {}),
      reason: message.reason ?? "other",
      note: message.note ?? null,
      startedAt: message.startedAt ?? new Date().toISOString(),
      source: "hub",
      hubMessage: message,
    });
  }
  return next;
}

export function parseHub86Message(raw: unknown): Board86HubMessage | null {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!isRecord(value)) {
    return null;
  }
  if (value.type !== "mark" && value.type !== "restore") {
    return null;
  }
  if (
    typeof value.venueId !== "string" ||
    typeof value.batchId !== "string" ||
    (value.scope !== "item" && value.scope !== "ingredient") ||
    !Array.isArray(value.menuItemIds)
  ) {
    return null;
  }
  const menuItemIds = value.menuItemIds.filter((id): id is string => typeof id === "string");
  return {
    type: value.type,
    venueId: value.venueId,
    batchId: value.batchId,
    scope: value.scope,
    ingredientKey: typeof value.ingredientKey === "string" ? value.ingredientKey : null,
    menuItemIds,
    ...(typeof value.ingredientNameFr === "string"
      ? { ingredientNameFr: value.ingredientNameFr }
      : {}),
    ...(typeof value.ingredientNameEn === "string"
      ? { ingredientNameEn: value.ingredientNameEn }
      : {}),
    ...(Array.isArray(value.items)
      ? {
          items: value.items.filter(isRecord).flatMap((item) =>
            typeof item.id === "string" &&
            typeof item.nameFr === "string" &&
            typeof item.nameEn === "string"
              ? [
                  {
                    id: item.id,
                    nameFr: item.nameFr,
                    nameEn: item.nameEn,
                    categoryName: typeof item.categoryName === "string" ? item.categoryName : "",
                    stationName: typeof item.stationName === "string" ? item.stationName : null,
                    isBar: item.isBar === true,
                  },
                ]
              : [],
          ),
        }
      : {}),
    ...(typeof value.reason === "string" ? { reason: value.reason } : {}),
    ...(typeof value.note === "string" ? { note: value.note } : { note: null }),
    ...(typeof value.startedAt === "string" ? { startedAt: value.startedAt } : {}),
  };
}

export function hubMessageFromEntry(
  entry: Board86ActiveEntry,
  type: "mark" | "restore",
  venueId: string,
): Board86HubMessage {
  return {
    type,
    venueId,
    batchId: entry.batchId,
    scope: entry.scope,
    ingredientKey: entry.ingredientKey,
    menuItemIds: entry.menuItemIds,
    ingredientNameFr: entry.ingredientNameFr,
    ingredientNameEn: entry.ingredientNameEn,
    items: entry.items,
    reason: entry.reason,
    note: entry.note,
    startedAt: entry.startedAt,
  };
}
