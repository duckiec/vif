import { formatCsv } from "./guests.js";

/**
 * Pure menu and allergen rules shared by the API, web menu builder, QR menu,
 * and tests (`pnpm test -- menu`). Prices and costs are always integer cents;
 * allergens use Canada's 14 priority allergens plus `varies` and custom entries.
 */

export const PRIORITY_ALLERGENS = [
  "peanut",
  "tree_nuts",
  "milk",
  "eggs",
  "fish",
  "crustaceans",
  "molluscs",
  "soy",
  "wheat",
  "sesame",
  "mustard",
  "sulphites",
  "celery",
  "lupin",
] as const;

export type PriorityAllergen = (typeof PRIORITY_ALLERGENS)[number];

export const MENU_TAX_CLASSES = ["prepared_food", "beverage", "alcohol", "retail"] as const;
export type MenuTaxClass = (typeof MENU_TAX_CLASSES)[number];

export const MENU_DAYPARTS = ["brunch", "lunch", "dinner", "late_night"] as const;
export type MenuDaypart = (typeof MENU_DAYPARTS)[number];

export const MENU_CHANNELS = ["dine_in", "qr", "takeout", "delivery"] as const;
export type MenuChannel = (typeof MENU_CHANNELS)[number];

export const MENU_DIETARY_TAGS = [
  "vegetarian",
  "vegan",
  "gluten_free",
  "dairy_free",
  "spicy",
] as const;
export type MenuDietaryTag = (typeof MENU_DIETARY_TAGS)[number];

export const MENU_MAX_IMAGE_BYTES = 200 * 1024;

export interface MenuImageInput {
  url: string;
  altFr?: string | undefined;
  altEn?: string | undefined;
  bytes?: number | undefined;
  width?: number | undefined;
  height?: number | undefined;
}

export interface MenuValidationIssue {
  field: string;
  code: string;
  message: string;
  itemId?: string;
  categoryId?: string;
}

export interface MenuValidationModifierOption {
  id?: string;
  nameFr: string;
  nameEn: string;
  priceDeltaCents: number;
}

export interface MenuValidationModifierGroup {
  id?: string;
  nameFr: string;
  nameEn: string;
  min: number;
  max: number | null;
  required: boolean;
  options: ReadonlyArray<MenuValidationModifierOption>;
}

export interface MenuValidationItem {
  id: string;
  categoryId?: string;
  nameFr: string;
  nameEn: string;
  descriptionFr?: string;
  descriptionEn?: string;
  priceCents: number;
  costCents?: number;
  taxClass: string;
  stationId: string | null;
  allergens?: ReadonlyArray<string>;
  dayparts?: ReadonlyArray<string>;
  channels?: ReadonlyArray<string>;
  channelPrices?: Record<string, number>;
  image?: MenuImageInput | null;
  archived?: boolean;
  modifierGroups?: ReadonlyArray<MenuValidationModifierGroup>;
}

export interface MenuValidationCategory {
  id?: string;
  name: string;
  nameEn: string | null;
  items: ReadonlyArray<MenuValidationItem>;
}

export interface MenuValidationInput {
  categories: ReadonlyArray<MenuValidationCategory>;
}

function isPriorityAllergen(value: string): value is PriorityAllergen {
  return (PRIORITY_ALLERGENS as ReadonlyArray<string>).includes(value);
}

export function normalizeAllergenToken(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return "";
  }
  const lower = trimmed.toLowerCase();
  if (lower === "varies" || isPriorityAllergen(lower)) {
    return lower;
  }
  return trimmed;
}

export function normalizeMenuAllergens(values: ReadonlyArray<string>): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const token = normalizeAllergenToken(value);
    if (!token) {
      continue;
    }
    const key = token.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(token);
  }
  return result;
}

export function normalizeDietaryTags(values: ReadonlyArray<string>): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const token = value.trim().toLowerCase();
    if (!token || seen.has(token)) {
      continue;
    }
    seen.add(token);
    result.push(token);
  }
  return result;
}

export function resolveMenuItemPriceCents(
  item: { priceCents: number; channelPrices?: Record<string, number> | null },
  channel?: string | null,
): number {
  if (channel) {
    const override = item.channelPrices?.[channel];
    if (typeof override === "number" && Number.isFinite(override) && override >= 0) {
      return Math.round(override);
    }
  }
  return item.priceCents;
}

export function contributionMarginCents(priceCents: number, costCents: number): number {
  return priceCents - costCents;
}

/** Food cost in basis points of menu price (e.g. 3333 = 33.33%). */
export function foodCostBps(priceCents: number, costCents: number): number {
  if (priceCents <= 0) {
    return 0;
  }
  return Math.round((costCents / priceCents) * 10_000);
}

export function allergenConflict(
  itemAllergens: ReadonlyArray<string>,
  guestAllergens: ReadonlyArray<string>,
): string[] {
  const guest = new Set(
    normalizeMenuAllergens(guestAllergens)
      .filter((entry) => entry !== "varies")
      .map((entry) => entry.toLowerCase()),
  );
  return normalizeMenuAllergens(itemAllergens).filter(
    (entry) => entry !== "varies" && guest.has(entry.toLowerCase()),
  );
}

export interface ModifierSelectionCheck {
  valid: boolean;
  code: "selection_required" | "selection_too_few" | "selection_too_many" | null;
}

/** Enforces min/required/max when adding an item (AT-MENU-05). */
export function validateModifierSelection(
  group: { min: number; max: number | null; required: boolean },
  selectedCount: number,
): ModifierSelectionCheck {
  const minimum = group.required ? Math.max(1, group.min) : Math.max(0, group.min);
  if (selectedCount < minimum) {
    return {
      valid: false,
      code: minimum === 1 && selectedCount === 0 ? "selection_required" : "selection_too_few",
    };
  }
  if (group.max !== null && selectedCount > group.max) {
    return { valid: false, code: "selection_too_many" };
  }
  return { valid: true, code: null };
}

export function validateModifierGroupForPublish(
  group: MenuValidationModifierGroup,
  itemId: string,
  index: number,
): MenuValidationIssue[] {
  const issues: MenuValidationIssue[] = [];
  const groupId = group.id ?? String(index);
  const baseField = `items[${itemId}].modifierGroups[${groupId}]`;
  if (!group.nameFr.trim()) {
    issues.push({
      field: `${baseField}.nameFr`,
      code: "modifier_name_fr_required",
      message: "Modifier group needs a French name.",
      itemId,
    });
  }
  if (!group.nameEn.trim()) {
    issues.push({
      field: `${baseField}.nameEn`,
      code: "modifier_name_en_required",
      message: "Modifier group needs an English name.",
      itemId,
    });
  }
  if (!Number.isInteger(group.min) || group.min < 0) {
    issues.push({
      field: `${baseField}.min`,
      code: "modifier_min_invalid",
      message: "Minimum selections must be zero or greater.",
      itemId,
    });
  }
  if (group.max !== null && (!Number.isInteger(group.max) || group.max < 0)) {
    issues.push({
      field: `${baseField}.max`,
      code: "modifier_max_invalid",
      message: "Maximum selections must be zero or greater.",
      itemId,
    });
  }
  if (group.max !== null && group.max < group.min) {
    issues.push({
      field: `${baseField}.max`,
      code: "modifier_max_below_min",
      message: "Maximum selections cannot be lower than minimum selections.",
      itemId,
    });
  }
  if (group.required && group.min < 1) {
    issues.push({
      field: `${baseField}.min`,
      code: "modifier_required_min",
      message: "A required modifier group needs a minimum of at least one.",
      itemId,
    });
  }
  if (group.options.length < Math.max(0, group.min)) {
    issues.push({
      field: `${baseField}.options`,
      code: "modifier_options_below_min",
      message: "The group has fewer options than its minimum selection.",
      itemId,
    });
  }
  group.options.forEach((option, optionIndex) => {
    const optionId = option.id ?? String(optionIndex);
    const optionField = `${baseField}.options[${optionId}]`;
    if (!option.nameFr.trim()) {
      issues.push({
        field: `${optionField}.nameFr`,
        code: "modifier_option_name_fr_required",
        message: "Modifier option needs a French name.",
        itemId,
      });
    }
    if (!option.nameEn.trim()) {
      issues.push({
        field: `${optionField}.nameEn`,
        code: "modifier_option_name_en_required",
        message: "Modifier option needs an English name.",
        itemId,
      });
    }
    if (!Number.isInteger(option.priceDeltaCents) || option.priceDeltaCents < 0) {
      issues.push({
        field: `${optionField}.priceDeltaCents`,
        code: "modifier_option_price_invalid",
        message: "Modifier price delta must be zero or greater.",
        itemId,
      });
    }
  });
  return issues;
}

export function validateMenuItemForPublish(item: MenuValidationItem): MenuValidationIssue[] {
  if (item.archived) {
    return [];
  }
  const issues: MenuValidationIssue[] = [];
  const baseField = `items[${item.id}]`;
  if (!item.nameFr.trim()) {
    issues.push({
      field: `${baseField}.nameFr`,
      code: "item_name_fr_required",
      message: "Item needs a French name.",
      itemId: item.id,
    });
  }
  if (!item.nameEn.trim()) {
    issues.push({
      field: `${baseField}.nameEn`,
      code: "item_name_en_required",
      message: "Item needs an English name.",
      itemId: item.id,
    });
  }
  if (!Number.isInteger(item.priceCents) || item.priceCents <= 0) {
    issues.push({
      field: `${baseField}.priceCents`,
      code: "item_price_positive",
      message: "Item price must be greater than zero.",
      itemId: item.id,
    });
  }
  if (item.costCents !== undefined && (!Number.isInteger(item.costCents) || item.costCents < 0)) {
    issues.push({
      field: `${baseField}.costCents`,
      code: "item_cost_non_negative",
      message: "Item cost cannot be negative.",
      itemId: item.id,
    });
  }
  if (
    !item.taxClass.trim() ||
    !(MENU_TAX_CLASSES as ReadonlyArray<string>).includes(item.taxClass)
  ) {
    issues.push({
      field: `${baseField}.taxClass`,
      code: "item_tax_class_required",
      message: "Item needs a valid tax class.",
      itemId: item.id,
    });
  }
  if (!item.stationId?.trim()) {
    issues.push({
      field: `${baseField}.stationId`,
      code: "item_station_required",
      message: "Item needs a station.",
      itemId: item.id,
    });
  }
  for (const [channel, cents] of Object.entries(item.channelPrices ?? {})) {
    if (!(MENU_CHANNELS as ReadonlyArray<string>).includes(channel)) {
      issues.push({
        field: `${baseField}.channelPrices.${channel}`,
        code: "item_channel_invalid",
        message: `Unknown menu channel "${channel}".`,
        itemId: item.id,
      });
    } else if (!Number.isInteger(cents) || cents < 0) {
      issues.push({
        field: `${baseField}.channelPrices.${channel}`,
        code: "item_channel_price_invalid",
        message: "Channel price must be zero or greater.",
        itemId: item.id,
      });
    }
  }
  for (const daypart of item.dayparts ?? []) {
    if (!(MENU_DAYPARTS as ReadonlyArray<string>).includes(daypart)) {
      issues.push({
        field: `${baseField}.dayparts`,
        code: "item_daypart_invalid",
        message: `Unknown daypart "${daypart}".`,
        itemId: item.id,
      });
    }
  }
  for (const channel of item.channels ?? []) {
    if (!(MENU_CHANNELS as ReadonlyArray<string>).includes(channel)) {
      issues.push({
        field: `${baseField}.channels`,
        code: "item_channel_invalid",
        message: `Unknown menu channel "${channel}".`,
        itemId: item.id,
      });
    }
  }
  if (item.image) {
    if (!item.image.url.trim()) {
      issues.push({
        field: `${baseField}.image.url`,
        code: "item_image_url_required",
        message: "Item image needs a URL.",
        itemId: item.id,
      });
    }
    if (
      item.image.bytes !== undefined &&
      (!Number.isInteger(item.image.bytes) ||
        item.image.bytes < 0 ||
        item.image.bytes > MENU_MAX_IMAGE_BYTES)
    ) {
      issues.push({
        field: `${baseField}.image.bytes`,
        code: "item_image_too_large",
        message: "Menu images must be 200 KB or smaller.",
        itemId: item.id,
      });
    }
    if (
      item.image.width !== undefined &&
      item.image.height !== undefined &&
      item.image.width > 0 &&
      item.image.height > 0
    ) {
      const ratio = item.image.width / item.image.height;
      if (Math.abs(ratio - 4 / 3) > 0.03) {
        issues.push({
          field: `${baseField}.image`,
          code: "item_image_aspect_ratio",
          message: "Menu images should use a 4:3 aspect ratio.",
          itemId: item.id,
        });
      }
    }
  }
  (item.modifierGroups ?? []).forEach((group, index) => {
    issues.push(...validateModifierGroupForPublish(group, item.id, index));
  });
  return issues;
}

export function validateMenuForPublish(menu: MenuValidationInput): MenuValidationIssue[] {
  const issues: MenuValidationIssue[] = [];
  const categoryIds = new Set<string>();
  const categoryNames = new Map<string, string>();
  let activeItemCount = 0;

  menu.categories.forEach((category, index) => {
    const categoryId = category.id ?? String(index);
    categoryIds.add(categoryId);
    const baseField = `categories[${categoryId}]`;
    if (!category.name.trim()) {
      issues.push({
        field: `${baseField}.name`,
        code: "category_name_fr_required",
        message: "Category needs a French name.",
        categoryId,
      });
    }
    if (!category.nameEn?.trim()) {
      issues.push({
        field: `${baseField}.nameEn`,
        code: "category_name_en_required",
        message: "Category needs an English name.",
        categoryId,
      });
    }
    const normalizedName = category.name.trim().toLowerCase();
    if (normalizedName) {
      const existing = categoryNames.get(normalizedName);
      if (existing && existing !== categoryId) {
        issues.push({
          field: `${baseField}.name`,
          code: "duplicate_category_name",
          message: `Category name "${category.name.trim()}" is duplicated.`,
          categoryId,
        });
      } else {
        categoryNames.set(normalizedName, categoryId);
      }
    }
    for (const item of category.items) {
      if (!item.archived) {
        activeItemCount += 1;
      }
      if (item.categoryId && !menu.categories.some((entry) => entry.id === item.categoryId)) {
        issues.push({
          field: `items[${item.id}].categoryId`,
          code: "item_category_required",
          message: "Item must belong to a category in this menu.",
          itemId: item.id,
        });
      }
      issues.push(...validateMenuItemForPublish(item));
    }
  });

  if (menu.categories.length === 0) {
    issues.push({
      field: "categories",
      code: "menu_no_categories",
      message: "A menu needs at least one category before publishing.",
    });
  }
  if (activeItemCount === 0) {
    issues.push({
      field: "items",
      code: "menu_no_items",
      message: "A menu needs at least one active item before publishing.",
    });
  }
  for (const categoryId of categoryIds) {
    if (!categoryId) {
      issues.push({
        field: "categories",
        code: "category_id_missing",
        message: "Category id is missing.",
      });
    }
  }
  return issues;
}

export interface AllergenMatrixSourceItem {
  id: string;
  nameFr: string;
  nameEn: string;
  categoryNameFr?: string | null;
  categoryNameEn?: string | null;
  allergens: ReadonlyArray<string>;
  archived?: boolean;
}

export interface AllergenMatrixRow {
  itemId: string;
  nameFr: string;
  nameEn: string;
  categoryNameFr: string;
  categoryNameEn: string;
  marks: Record<PriorityAllergen, boolean>;
  varies: boolean;
  custom: string[];
  hasAllergenData: boolean;
}

export interface AllergenMatrix {
  allergens: ReadonlyArray<PriorityAllergen>;
  rows: AllergenMatrixRow[];
  variesCount: number;
  missingDataIds: string[];
}

export function buildAllergenMatrix(
  items: ReadonlyArray<AllergenMatrixSourceItem>,
  options: { includeArchived?: boolean } = {},
): AllergenMatrix {
  const rows: AllergenMatrixRow[] = [];
  for (const item of items) {
    if (item.archived && !options.includeArchived) {
      continue;
    }
    const normalized = normalizeMenuAllergens(item.allergens);
    const marks = Object.fromEntries(
      PRIORITY_ALLERGENS.map((allergen) => [allergen, normalized.includes(allergen)]),
    ) as Record<PriorityAllergen, boolean>;
    const varies = normalized.includes("varies");
    const custom = normalized.filter((entry) => entry !== "varies" && !isPriorityAllergen(entry));
    rows.push({
      itemId: item.id,
      nameFr: item.nameFr,
      nameEn: item.nameEn,
      categoryNameFr: item.categoryNameFr ?? "",
      categoryNameEn: item.categoryNameEn ?? "",
      marks,
      varies,
      custom,
      hasAllergenData: normalized.length > 0,
    });
  }
  return {
    allergens: PRIORITY_ALLERGENS,
    rows,
    variesCount: rows.filter((row) => row.varies).length,
    missingDataIds: rows.filter((row) => !row.hasAllergenData).map((row) => row.itemId),
  };
}

export function allergenMatrixCsv(matrix: AllergenMatrix): string {
  const columns = [
    "item_id",
    "item_fr",
    "item_en",
    "category_fr",
    "category_en",
    ...PRIORITY_ALLERGENS,
    "varies",
    "custom_allergens",
    "allergen_data",
  ];
  const rows = matrix.rows.map((row) => {
    const record: Record<string, unknown> = {
      item_id: row.itemId,
      item_fr: row.nameFr,
      item_en: row.nameEn,
      category_fr: row.categoryNameFr,
      category_en: row.categoryNameEn,
      varies: row.varies ? "x" : "",
      custom_allergens: row.custom.join("; "),
      allergen_data: row.hasAllergenData ? "yes" : "no",
    };
    for (const allergen of PRIORITY_ALLERGENS) {
      record[allergen] = row.marks[allergen] ? "x" : "";
    }
    return record;
  });
  return formatCsv(columns, rows);
}
