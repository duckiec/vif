import type {
  AllergenMatrix,
  MenuCategory,
  MenuChannel,
  MenuDaypart,
  MenuItem,
  MenuModifierGroup,
  MenuTaxClass,
  MenuTree,
  MenuValidationIssue,
  PublicMenuCategory,
  PublicMenuItem,
} from "./types";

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

export const ALLERGEN_LABEL_KEYS: Record<string, string> = {
  peanut: "guests.allergenPeanut",
  tree_nuts: "guests.allergenTreeNuts",
  milk: "guests.allergenMilk",
  eggs: "guests.allergenEggs",
  fish: "guests.allergenFish",
  crustaceans: "guests.allergenCrustaceans",
  molluscs: "guests.allergenMolluscs",
  soy: "guests.allergenSoy",
  wheat: "guests.allergenWheat",
  sesame: "guests.allergenSesame",
  mustard: "guests.allergenMustard",
  sulphites: "guests.allergenSulphites",
  celery: "guests.allergenCelery",
  lupin: "guests.allergenLupin",
};

export const DIETARY_LABEL_KEYS: Record<string, string> = {
  vegetarian: "menu.dietVegetarian",
  vegan: "menu.dietVegan",
  gluten_free: "menu.dietGlutenFree",
  dairy_free: "menu.dietDairyFree",
  spicy: "menu.dietSpicy",
};

export const TAX_CLASS_LABEL_KEYS: Record<string, string> = {
  prepared_food: "menu.taxPreparedFood",
  beverage: "menu.taxBeverage",
  alcohol: "menu.taxAlcohol",
  retail: "menu.taxRetail",
};

export const MENU_TAX_CLASSES: ReadonlyArray<{
  value: MenuTaxClass;
  key: string;
}> = [
  { value: "prepared_food", key: "taxPreparedFood" },
  { value: "beverage", key: "taxBeverage" },
  { value: "alcohol", key: "taxAlcohol" },
  { value: "retail", key: "taxRetail" },
];

export const MENU_DAYPARTS: ReadonlyArray<{ value: MenuDaypart; key: string }> = [
  { value: "brunch", key: "daypartBrunch" },
  { value: "lunch", key: "daypartLunch" },
  { value: "dinner", key: "daypartDinner" },
  { value: "late_night", key: "daypartLateNight" },
];

export const MENU_CHANNELS: ReadonlyArray<{ value: MenuChannel; key: string }> = [
  { value: "dine_in", key: "channelDineIn" },
  { value: "qr", key: "channelQr" },
  { value: "takeout", key: "channelTakeout" },
  { value: "delivery", key: "channelDelivery" },
];

export const MENU_DIETARY_TAGS: ReadonlyArray<{ value: string; key: string }> = [
  { value: "vegetarian", key: "dietVegetarian" },
  { value: "vegan", key: "dietVegan" },
  { value: "gluten_free", key: "dietGlutenFree" },
  { value: "dairy_free", key: "dietDairyFree" },
  { value: "spicy", key: "dietSpicy" },
];

export function formatAmountInput(cents: number): string {
  return (Math.max(0, cents) / 100).toFixed(2);
}

export function parseAmountToCents(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(normalized)) {
    return null;
  }
  const [whole, fraction = ""] = normalized.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents >= 0 ? cents : null;
}

export function formatMenuPrice(cents: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "CAD",
  })
    .format(cents / 100)
    .replace(/[\u00a0\u202f]/g, " ");
}

export function localizedName(
  entry: { nameFr?: string; nameEn?: string; name?: string },
  locale: string,
): string {
  if (locale === "en-CA") {
    if (entry.name !== undefined) {
      return entry.nameEn?.trim() || entry.name;
    }
    return entry.nameEn?.trim() || entry.nameFr || "";
  }
  return entry.nameFr?.trim() || entry.name || entry.nameEn || "";
}

export function localizedCategoryName(
  category: Pick<MenuCategory, "name" | "nameEn"> | Pick<PublicMenuCategory, "name" | "nameEn">,
  locale: string,
): string {
  if (locale === "en-CA") {
    return category.nameEn?.trim() || category.name;
  }
  return category.name;
}

export function localizedItemName(
  item: Pick<MenuItem, "nameFr" | "nameEn"> | Pick<PublicMenuItem, "nameFr" | "nameEn">,
  locale: string,
): string {
  if (locale === "en-CA") {
    return item.nameEn.trim() || item.nameFr;
  }
  return item.nameFr.trim() || item.nameEn;
}

export function localizedItemDescription(
  item:
    | Pick<MenuItem, "descriptionFr" | "descriptionEn">
    | Pick<PublicMenuItem, "descriptionFr" | "descriptionEn">,
  locale: string,
): string {
  if (locale === "en-CA") {
    return item.descriptionEn.trim() || item.descriptionFr;
  }
  return item.descriptionFr.trim() || item.descriptionEn;
}

export function findMenuItem(tree: MenuTree, itemId: string | null): MenuItem | null {
  if (!itemId) {
    return null;
  }
  for (const category of tree.categories) {
    const found = category.items.find((item) => item.id === itemId);
    if (found) {
      return found;
    }
  }
  return null;
}

export function findCategoryForItem(tree: MenuTree, itemId: string | null): MenuCategory | null {
  if (!itemId) {
    return null;
  }
  return (
    tree.categories.find((category) => category.items.some((item) => item.id === itemId)) ?? null
  );
}

export function summarizeMenuTree(tree: Pick<MenuTree, "categories">): MenuTree["summary"] {
  let items = 0;
  let archivedItems = 0;
  let foodItems = 0;
  for (const category of tree.categories) {
    for (const item of category.items) {
      if (item.archived) {
        archivedItems += 1;
        continue;
      }
      items += 1;
      if (item.kind === "food" || item.taxClass === "prepared_food") {
        foodItems += 1;
      }
    }
  }
  return { categories: tree.categories.length, items, archivedItems, foodItems };
}

function modifierGroupIssues(
  group: MenuModifierGroup,
  itemId: string,
  index: number,
): MenuValidationIssue[] {
  const issues: MenuValidationIssue[] = [];
  const groupId = group.id || String(index);
  const base = `items[${itemId}].modifierGroups[${groupId}]`;
  if (!group.nameFr.trim()) {
    issues.push({
      field: `${base}.nameFr`,
      code: "modifier_name_fr_required",
      message: "Modifier group needs a French name.",
      itemId,
    });
  }
  if (!group.nameEn.trim()) {
    issues.push({
      field: `${base}.nameEn`,
      code: "modifier_name_en_required",
      message: "Modifier group needs an English name.",
      itemId,
    });
  }
  if (!Number.isInteger(group.min) || group.min < 0) {
    issues.push({
      field: `${base}.min`,
      code: "modifier_min_invalid",
      message: "Minimum selections must be zero or greater.",
      itemId,
    });
  }
  if (group.max !== null && (!Number.isInteger(group.max) || group.max < 0)) {
    issues.push({
      field: `${base}.max`,
      code: "modifier_max_invalid",
      message: "Maximum selections must be zero or greater.",
      itemId,
    });
  }
  if (group.max !== null && group.max < group.min) {
    issues.push({
      field: `${base}.max`,
      code: "modifier_max_below_min",
      message: "Maximum selections cannot be lower than minimum selections.",
      itemId,
    });
  }
  if (group.required && group.min < 1) {
    issues.push({
      field: `${base}.min`,
      code: "modifier_required_min",
      message: "A required modifier group needs a minimum of at least one.",
      itemId,
    });
  }
  if (group.options.length < Math.max(0, group.min)) {
    issues.push({
      field: `${base}.options`,
      code: "modifier_options_below_min",
      message: "The group has fewer options than its minimum selection.",
      itemId,
    });
  }
  group.options.forEach((option, optionIndex) => {
    const optionId = option.id || String(optionIndex);
    const optionBase = `${base}.options[${optionId}]`;
    if (!option.nameFr.trim()) {
      issues.push({
        field: `${optionBase}.nameFr`,
        code: "modifier_option_name_fr_required",
        message: "Modifier option needs a French name.",
        itemId,
      });
    }
    if (!option.nameEn.trim()) {
      issues.push({
        field: `${optionBase}.nameEn`,
        code: "modifier_option_name_en_required",
        message: "Modifier option needs an English name.",
        itemId,
      });
    }
    if (!Number.isInteger(option.priceDeltaCents) || option.priceDeltaCents < 0) {
      issues.push({
        field: `${optionBase}.priceDeltaCents`,
        code: "modifier_option_price_invalid",
        message: "Modifier price delta must be zero or greater.",
        itemId,
      });
    }
  });
  return issues;
}

/** Local mirror of `validateMenuForPublish` from `@vif/domain` for inline editor feedback. */
export function validateMenuTree(tree: Pick<MenuTree, "categories">): MenuValidationIssue[] {
  const issues: MenuValidationIssue[] = [];
  const seenCategoryNames = new Map<string, string>();
  let activeItems = 0;
  tree.categories.forEach((category) => {
    const categoryId = category.id;
    const base = `categories[${categoryId}]`;
    if (!category.name.trim()) {
      issues.push({
        field: `${base}.name`,
        code: "category_name_fr_required",
        message: "Category needs a French name.",
        categoryId,
      });
    }
    if (!category.nameEn?.trim()) {
      issues.push({
        field: `${base}.nameEn`,
        code: "category_name_en_required",
        message: "Category needs an English name.",
        categoryId,
      });
    }
    const normalizedName = category.name.trim().toLowerCase();
    if (normalizedName) {
      const existing = seenCategoryNames.get(normalizedName);
      if (existing && existing !== categoryId) {
        issues.push({
          field: `${base}.name`,
          code: "duplicate_category_name",
          message: `Category name "${category.name.trim()}" is duplicated.`,
          categoryId,
        });
      } else {
        seenCategoryNames.set(normalizedName, categoryId);
      }
    }
    for (const item of category.items) {
      if (item.archived) {
        continue;
      }
      activeItems += 1;
      const itemBase = `items[${item.id}]`;
      if (!item.nameFr.trim()) {
        issues.push({
          field: `${itemBase}.nameFr`,
          code: "item_name_fr_required",
          message: "Item needs a French name.",
          itemId: item.id,
        });
      }
      if (!item.nameEn.trim()) {
        issues.push({
          field: `${itemBase}.nameEn`,
          code: "item_name_en_required",
          message: "Item needs an English name.",
          itemId: item.id,
        });
      }
      if (!Number.isInteger(item.priceCents) || item.priceCents <= 0) {
        issues.push({
          field: `${itemBase}.priceCents`,
          code: "item_price_positive",
          message: "Item price must be greater than zero.",
          itemId: item.id,
        });
      }
      if (!Number.isInteger(item.costCents) || item.costCents < 0) {
        issues.push({
          field: `${itemBase}.costCents`,
          code: "item_cost_non_negative",
          message: "Item cost cannot be negative.",
          itemId: item.id,
        });
      }
      if (
        !(MENU_TAX_CLASSES as ReadonlyArray<{ value: string }>).some(
          (entry) => entry.value === item.taxClass,
        )
      ) {
        issues.push({
          field: `${itemBase}.taxClass`,
          code: "item_tax_class_required",
          message: "Item needs a valid tax class.",
          itemId: item.id,
        });
      }
      if (!item.stationId?.trim()) {
        issues.push({
          field: `${itemBase}.stationId`,
          code: "item_station_required",
          message: "Item needs a station.",
          itemId: item.id,
        });
      }
      for (const [channel, cents] of Object.entries(item.channelPrices ?? {})) {
        if (
          !(MENU_CHANNELS as ReadonlyArray<{ value: string }>).some(
            (entry) => entry.value === channel,
          )
        ) {
          issues.push({
            field: `${itemBase}.channelPrices.${channel}`,
            code: "item_channel_invalid",
            message: `Unknown menu channel "${channel}".`,
            itemId: item.id,
          });
        } else if (!Number.isInteger(cents) || cents < 0) {
          issues.push({
            field: `${itemBase}.channelPrices.${channel}`,
            code: "item_channel_price_invalid",
            message: "Channel price must be zero or greater.",
            itemId: item.id,
          });
        }
      }
      if (item.image) {
        if (!item.image.url.trim()) {
          issues.push({
            field: `${itemBase}.image.url`,
            code: "item_image_url_required",
            message: "Item image needs a URL.",
            itemId: item.id,
          });
        }
        if (
          item.image.bytes !== undefined &&
          (!Number.isInteger(item.image.bytes) ||
            item.image.bytes < 0 ||
            item.image.bytes > 200 * 1024)
        ) {
          issues.push({
            field: `${itemBase}.image.bytes`,
            code: "item_image_too_large",
            message: "Menu images must be 200 KB or smaller.",
            itemId: item.id,
          });
        }
        if (
          item.image.width !== undefined &&
          item.image.height !== undefined &&
          item.image.width > 0 &&
          item.image.height > 0 &&
          Math.abs(item.image.width / item.image.height - 4 / 3) > 0.03
        ) {
          issues.push({
            field: `${itemBase}.image`,
            code: "item_image_aspect_ratio",
            message: "Menu images should use a 4:3 aspect ratio.",
            itemId: item.id,
          });
        }
      }
      item.modifierGroups.forEach((group, index) => {
        issues.push(...modifierGroupIssues(group, item.id, index));
      });
    }
  });
  if (tree.categories.length === 0) {
    issues.push({
      field: "categories",
      code: "menu_no_categories",
      message: "A menu needs at least one category before publishing.",
    });
  }
  if (activeItems === 0) {
    issues.push({
      field: "items",
      code: "menu_no_items",
      message: "A menu needs at least one active item before publishing.",
    });
  }
  return issues;
}

export const VALIDATION_MESSAGE_KEYS: Record<string, string> = {
  item_name_fr_required: "validationNameFr",
  item_name_en_required: "validationNameEn",
  item_price_positive: "validationPrice",
  item_tax_class_required: "validationTax",
  item_station_required: "validationStation",
  category_name_fr_required: "validationCategoryFr",
  category_name_en_required: "validationCategoryEn",
  menu_no_categories: "categoryEmpty",
  menu_no_items: "itemsEmpty",
  modifier_max_below_min: "validationModifierMax",
  modifier_required_min: "validationModifierMin",
  modifier_options_below_min: "validationModifierOptions",
  modifier_name_fr_required: "validationNameFr",
  modifier_name_en_required: "validationNameEn",
  modifier_option_name_fr_required: "validationNameFr",
  modifier_option_name_en_required: "validationNameEn",
  modifier_option_price_invalid: "validationPrice",
};

export function validationMessageKey(code: string): string {
  return VALIDATION_MESSAGE_KEYS[code] ?? "unknownFieldError";
}

export function allergenKeyLabel(allergen: string, t: (key: string) => string): string {
  const key = ALLERGEN_LABEL_KEYS[allergen.trim().toLowerCase()];
  return key ? t(key) : allergen;
}

export function buildMatrixFromTree(tree: MenuTree): AllergenMatrix {
  const rows: AllergenMatrix["rows"] = [];
  for (const category of tree.categories) {
    for (const item of category.items) {
      if (item.archived) {
        continue;
      }
      const normalized = item.allergens.map((entry) => entry.trim()).filter(Boolean);
      const marks: Record<string, boolean> = {};
      for (const allergen of PRIORITY_ALLERGENS) {
        marks[allergen] = normalized.some((entry) => entry.toLowerCase() === allergen);
      }
      const varies = normalized.some((entry) => entry.toLowerCase() === "varies");
      const custom = normalized.filter((entry) => {
        const lower = entry.toLowerCase();
        return lower !== "varies" && !(PRIORITY_ALLERGENS as ReadonlyArray<string>).includes(lower);
      });
      rows.push({
        itemId: item.id,
        nameFr: item.nameFr,
        nameEn: item.nameEn,
        categoryNameFr: category.name,
        categoryNameEn: category.nameEn ?? "",
        marks,
        varies,
        custom,
        hasAllergenData: normalized.length > 0,
      });
    }
  }
  return {
    allergens: [...PRIORITY_ALLERGENS],
    rows,
    variesCount: rows.filter((row) => row.varies).length,
    missingDataIds: rows.filter((row) => !row.hasAllergenData).map((row) => row.itemId),
  };
}

export function menuDisplayName(name: string, locale: string): string {
  if (locale !== "en-CA") {
    return name;
  }
  const map: Record<string, string> = {
    Dîner: "Dinner",
    Boissons: "Drinks",
    Brunch: "Brunch",
  };
  return map[name] ?? name;
}

export function treeItemToSaveInput(item: MenuItem) {
  return {
    id: item.id,
    categoryId: item.categoryId,
    nameFr: item.nameFr,
    nameEn: item.nameEn,
    descriptionFr: item.descriptionFr,
    descriptionEn: item.descriptionEn,
    priceCents: item.priceCents,
    costCents: item.costCents,
    taxClass: item.taxClass,
    allergens: item.allergens,
    dietary: item.dietary,
    available: item.available,
    stationId: item.stationId,
    dayparts: item.dayparts,
    channels: item.channels,
    channelPrices: item.channelPrices,
    image: item.image,
    archived: item.archived,
    sortOrder: item.sortOrder,
    kind: item.kind,
    modifierGroups: item.modifierGroups.map((group) => ({
      id: group.id,
      nameFr: group.nameFr,
      nameEn: group.nameEn,
      min: group.min,
      max: group.max,
      required: group.required,
      sortOrder: group.sortOrder,
      options: group.options.map((option) => ({
        id: option.id,
        nameFr: option.nameFr,
        nameEn: option.nameEn,
        priceDeltaCents: option.priceDeltaCents,
        allergens: option.allergens,
        sortOrder: option.sortOrder,
      })),
    })),
  };
}

export function treeToSavePayload(tree: MenuTree) {
  return {
    name: tree.name,
    categories: tree.categories.map((category) => ({
      id: category.id,
      name: category.name,
      nameEn: category.nameEn,
      sortOrder: category.sortOrder,
      items: category.items.map(treeItemToSaveInput),
    })),
  };
}
