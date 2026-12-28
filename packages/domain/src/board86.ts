/**
 * Pure 86 board rules shared by the API, manager web board, and tests
 * (`pnpm test -- 86`). Kept browser-safe (no Node imports) so the Next.js
 * client can import `@vif/domain/board86` directly.
 *
 * Business rules (PLAN.md §6.7): 86 requires a reason and an actor, propagates
 * to ordering, KDS, QR menu, POS, and delivery, never mutates already-sent
 * orders, and supports ingredient-level 86 across every dependent menu item.
 */

export const ITEM_86_SCOPES = ["item", "ingredient"] as const;
export type Item86Scope = (typeof ITEM_86_SCOPES)[number];

export const ITEM_86_REASONS = ["ingredient_missing", "stock_out", "quality", "other"] as const;
export type Item86Reason = (typeof ITEM_86_REASONS)[number];

/** Display order from DESIGN.md 9.11: Cuisine, Commandes, Menu QR, POS, Livraison (V1). */
export const ITEM_86_PROPAGATION_CHANNELS = [
  "kitchen",
  "ordering",
  "qr",
  "pos",
  "delivery",
] as const;
export type Item86PropagationChannel = (typeof ITEM_86_PROPAGATION_CHANNELS)[number];

export const ITEM_86_INTERNAL_CHANNELS: ReadonlyArray<Item86PropagationChannel> = [
  "kitchen",
  "ordering",
  "qr",
  "delivery",
];

export const ITEM_86_PROPAGATION_STATUSES = ["pending", "done", "failed"] as const;
export type Item86PropagationStatus = (typeof ITEM_86_PROPAGATION_STATUSES)[number];

/** Offline/hub bridge channel used by the browser board while the WAN is down. */
export const BOARD86_HUB_CHANNEL = "vif.hub.86";
export const BOARD86_HUB_EVENT = "vif-hub-86";

export interface Item86PropagationPlanEntry {
  channel: Item86PropagationChannel;
  status: Item86PropagationStatus;
  v1?: boolean;
}

export function isItem86Reason(value: unknown): value is Item86Reason {
  return typeof value === "string" && (ITEM_86_REASONS as ReadonlyArray<string>).includes(value);
}

export function isItem86Scope(value: unknown): value is Item86Scope {
  return typeof value === "string" && (ITEM_86_SCOPES as ReadonlyArray<string>).includes(value);
}

export function isItem86PropagationChannel(value: unknown): value is Item86PropagationChannel {
  return (
    typeof value === "string" &&
    (ITEM_86_PROPAGATION_CHANNELS as ReadonlyArray<string>).includes(value)
  );
}

/**
 * Normalizes preset tokens, legacy seeded labels, and free-text labels to the
 * four canonical reason presets. Unknown legacy text maps to `other`.
 */
export function normalizeItem86Reason(value: string): Item86Reason {
  const token = value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!token) {
    return "other";
  }
  if (isItem86Reason(token)) {
    return token;
  }
  if (
    token === "ingredient manquant" ||
    token === "ingredient missing" ||
    token.includes("ingredient") ||
    token === "manque ingredient"
  ) {
    return "ingredient_missing";
  }
  if (
    token === "rupture" ||
    token === "rupture d'approvisionnement" ||
    token === "rupture d approvisionnement" ||
    token === "epuise" ||
    token === "sold out" ||
    token === "out of stock" ||
    token.includes("rupture") ||
    token.includes("stock")
  ) {
    return "stock_out";
  }
  if (
    token === "qualite" ||
    token === "quality" ||
    token === "probleme de qualite" ||
    token.includes("qualit")
  ) {
    return "quality";
  }
  return "other";
}

export interface Board86ItemClassifyInput {
  kind?: string | null;
  stationName?: string | null;
  categoryName?: string | null;
  categoryNameEn?: string | null;
}

/**
 * Bar-category detection for the bartender RBAC cell (`mark_restore_86: bar`):
 * bar-station items, drinks by kind, and bar categories all count.
 */
export function isBarMenuItem(item: Board86ItemClassifyInput): boolean {
  const kind = (item.kind ?? "").trim().toLowerCase();
  if (kind === "cocktail" || kind === "wine" || kind === "beer_na") {
    return true;
  }
  const station = (item.stationName ?? "").trim().toLowerCase();
  if (station === "bar") {
    return true;
  }
  const haystack = `${item.categoryName ?? ""} ${item.categoryNameEn ?? ""}`.toLowerCase();
  return ["boisson", "drink", "cocktail", "vin", "wine", "biere", "beer", "bar snack"].some(
    (token) => haystack.includes(token),
  );
}

export interface IngredientDependencyItem {
  id: string;
  ingredientKeys?: ReadonlyArray<string> | null;
}

/** Returns every menu item whose recipe uses `ingredientKey`, preserving input order. */
export function dependentItemIds(
  ingredientKey: string,
  items: ReadonlyArray<IngredientDependencyItem>,
): string[] {
  const key = ingredientKey.trim();
  if (!key) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    if (seen.has(item.id)) {
      continue;
    }
    if ((item.ingredientKeys ?? []).includes(key)) {
      seen.add(item.id);
      result.push(item.id);
    }
  }
  return result;
}

export interface Item86ScopeTarget {
  scope: Item86Scope;
  menuItemId?: string | null;
  ingredientKey?: string | null;
}

/**
 * Expands a mark-86 target into affected menu item ids. Item scope targets the
 * single item; ingredient scope targets every dependent item in the catalog.
 */
export function affectedItemIdsFor86(
  target: Item86ScopeTarget,
  items: ReadonlyArray<IngredientDependencyItem>,
): string[] {
  if (target.scope === "item") {
    const id = target.menuItemId?.trim();
    if (!id) {
      return [];
    }
    return items.some((item) => item.id === id) ? [id] : [];
  }
  const key = target.ingredientKey?.trim();
  if (!key) {
    return [];
  }
  return dependentItemIds(key, items);
}

/**
 * Initial propagation plan when an 86 batch is created: Vif channels read the
 * active item_86 rows directly and therefore acknowledge immediately; POS is
 * queued for the sandbox hook; delivery is flagged V1.
 */
export function create86PropagationPlan(): Item86PropagationPlanEntry[] {
  return ITEM_86_PROPAGATION_CHANNELS.map((channel) => {
    if (channel === "pos") {
      return { channel, status: "pending" };
    }
    if (channel === "delivery") {
      return { channel, status: "done", v1: true };
    }
    return { channel, status: "done" };
  });
}

export function nextPropagationStatusFromPos(ok: boolean): Item86PropagationStatus {
  return ok ? "done" : "failed";
}

export function propagationTone(status: Item86PropagationStatus): "amber" | "moss" | "red" {
  if (status === "done") {
    return "moss";
  }
  if (status === "failed") {
    return "red";
  }
  return "amber";
}

export function hasRetryablePropagation(
  channels: ReadonlyArray<{ status: Item86PropagationStatus }>,
): boolean {
  return channels.some((entry) => entry.status === "failed" || entry.status === "pending");
}

/** All channels acknowledged -> propagation window is complete (< 2 min target). */
export function isPropagationComplete(
  channels: ReadonlyArray<{ status: Item86PropagationStatus }>,
): boolean {
  return channels.length > 0 && channels.every((entry) => entry.status === "done");
}
