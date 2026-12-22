import { MENU_CHANNELS, MENU_DAYPARTS, MENU_TAX_CLASSES } from "@vif/domain";
import { z } from "zod";

const entityId = z.string().trim().min(1).max(64);
const localeField = z.enum(["fr-CA", "en-CA"]);
const priceCents = z.number().int().min(0).max(100_000_000);
const text = (max: number) => z.string().trim().max(max);

export const menuImageSchema = z
  .object({
    url: z.string().trim().max(2000),
    altFr: text(240).optional(),
    altEn: text(240).optional(),
    bytes: z.number().int().min(0).max(5_000_000).optional(),
    width: z.number().int().min(1).max(10_000).optional(),
    height: z.number().int().min(1).max(10_000).optional(),
  })
  .strict();

export const menuChannelPricesSchema = z
  .object({
    dine_in: priceCents.optional(),
    qr: priceCents.optional(),
    takeout: priceCents.optional(),
    delivery: priceCents.optional(),
  })
  .strict()
  .transform((value) => {
    const prices: Record<string, number> = {};
    for (const [channel, cents] of Object.entries(value)) {
      if (typeof cents === "number") {
        prices[channel] = cents;
      }
    }
    return prices;
  });

export const menuModifierOptionSchema = z
  .object({
    id: entityId.optional(),
    nameFr: text(160).default(""),
    nameEn: text(160).default(""),
    priceDeltaCents: priceCents.default(0),
    allergens: z.array(z.string().trim().min(1).max(80)).max(40).default([]),
    sortOrder: z.number().int().min(0).max(9999).optional(),
  })
  .strict();

export const menuModifierGroupSchema = z
  .object({
    id: entityId.optional(),
    nameFr: text(160).default(""),
    nameEn: text(160).default(""),
    min: z.number().int().min(0).max(99).default(0),
    max: z.number().int().min(0).max(99).nullable().optional(),
    required: z.boolean().default(false),
    sortOrder: z.number().int().min(0).max(9999).optional(),
    options: z.array(menuModifierOptionSchema).max(50).default([]),
  })
  .strict();

const itemKind = z.enum(["food", "cocktail", "wine", "beer_na", "other"]);
const taxClassInput = z.union([z.literal(""), z.enum(MENU_TAX_CLASSES)]);

export const menuTreeItemSchema = z
  .object({
    id: entityId.optional(),
    categoryId: entityId.optional(),
    nameFr: text(160).default(""),
    nameEn: text(160).default(""),
    descriptionFr: text(1000).default(""),
    descriptionEn: text(1000).default(""),
    priceCents: priceCents.default(0),
    costCents: priceCents.default(0),
    taxClass: taxClassInput.default("prepared_food"),
    allergens: z.array(z.string().trim().min(1).max(80)).max(40).default([]),
    dietary: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
    available: z.boolean().default(true),
    stationId: entityId.nullable().optional(),
    dayparts: z.array(z.enum(MENU_DAYPARTS)).max(10).default([]),
    channels: z.array(z.enum(MENU_CHANNELS)).max(10).default([]),
    channelPrices: menuChannelPricesSchema.optional(),
    image: menuImageSchema.nullable().optional(),
    archived: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
    kind: itemKind.optional(),
    modifierGroups: z.array(menuModifierGroupSchema).max(30).default([]),
  })
  .strict();

export const menuTreeCategorySchema = z
  .object({
    id: entityId.optional(),
    name: text(120).default(""),
    nameEn: text(120).nullable().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
    items: z.array(menuTreeItemSchema).max(300).default([]),
  })
  .strict();

export const menuTreeSaveSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    categories: z.array(menuTreeCategorySchema).max(60),
  })
  .strict();

export const menuCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    locale: localeField.optional(),
    copyFromMenuId: entityId.optional(),
  })
  .strict();

export const menuCategoryCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    nameEn: text(120).nullable().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
  })
  .strict();

export const menuCategoryUpdateSchema = z
  .object({
    name: text(120).optional(),
    nameEn: text(120).nullable().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
  })
  .strict()
  .refine((input) => Object.keys(input).length > 0, {
    message: "At least one field must be provided.",
  });

const itemUpdateShape = {
  categoryId: entityId.optional(),
  nameFr: text(160).optional(),
  nameEn: text(160).optional(),
  descriptionFr: text(1000).optional(),
  descriptionEn: text(1000).optional(),
  priceCents: priceCents.optional(),
  costCents: priceCents.optional(),
  taxClass: taxClassInput.optional(),
  allergens: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  dietary: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  available: z.boolean().optional(),
  stationId: entityId.nullable().optional(),
  dayparts: z.array(z.enum(MENU_DAYPARTS)).max(10).optional(),
  channels: z.array(z.enum(MENU_CHANNELS)).max(10).optional(),
  channelPrices: menuChannelPricesSchema.optional(),
  image: menuImageSchema.nullable().optional(),
  archived: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  kind: itemKind.optional(),
};

export const menuItemCreateSchema = z
  .object({
    categoryId: entityId,
    nameFr: text(160).default(""),
    nameEn: text(160).default(""),
    descriptionFr: text(1000).default(""),
    descriptionEn: text(1000).default(""),
    priceCents: priceCents.default(0),
    costCents: priceCents.default(0),
    taxClass: taxClassInput.default("prepared_food"),
    allergens: z.array(z.string().trim().min(1).max(80)).max(40).default([]),
    dietary: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
    available: z.boolean().default(true),
    stationId: entityId.nullable().optional(),
    dayparts: z.array(z.enum(MENU_DAYPARTS)).max(10).default([]),
    channels: z.array(z.enum(MENU_CHANNELS)).max(10).default([]),
    channelPrices: menuChannelPricesSchema.optional(),
    image: menuImageSchema.nullable().optional(),
    archived: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
    kind: itemKind.optional(),
    modifierGroups: z.array(menuModifierGroupSchema).max(30).default([]),
  })
  .strict();

export const menuItemUpdateSchema = z
  .object(itemUpdateShape)
  .strict()
  .refine((input) => Object.keys(input).length > 0, {
    message: "At least one field must be provided.",
  });

export const menuModifierGroupCreateSchema = z
  .object({
    nameFr: text(160).default(""),
    nameEn: text(160).default(""),
    min: z.number().int().min(0).max(99).default(0),
    max: z.number().int().min(0).max(99).nullable().optional(),
    required: z.boolean().default(false),
    sortOrder: z.number().int().min(0).max(9999).optional(),
  })
  .strict();

export const menuModifierGroupUpdateSchema = z
  .object({
    nameFr: text(160).optional(),
    nameEn: text(160).optional(),
    min: z.number().int().min(0).max(99).optional(),
    max: z.number().int().min(0).max(99).nullable().optional(),
    required: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
  })
  .strict()
  .refine((input) => Object.keys(input).length > 0, {
    message: "At least one field must be provided.",
  });

export const menuModifierOptionCreateSchema = z
  .object({
    nameFr: text(160).default(""),
    nameEn: text(160).default(""),
    priceDeltaCents: priceCents.default(0),
    allergens: z.array(z.string().trim().min(1).max(80)).max(40).default([]),
    sortOrder: z.number().int().min(0).max(9999).optional(),
  })
  .strict();

export const menuModifierOptionUpdateSchema = z
  .object({
    nameFr: text(160).optional(),
    nameEn: text(160).optional(),
    priceDeltaCents: priceCents.optional(),
    allergens: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
  })
  .strict()
  .refine((input) => Object.keys(input).length > 0, {
    message: "At least one field must be provided.",
  });

export const menuAllergenSheetQuerySchema = z
  .object({
    format: z.enum(["json", "csv"]).default("json"),
    menuId: entityId.optional(),
  })
  .strict();

export const publicMenuQuerySchema = z
  .object({
    locale: localeField.optional(),
    channel: z.enum(MENU_CHANNELS).optional(),
    daypart: z.enum(MENU_DAYPARTS).optional(),
    menu: z.string().trim().max(80).optional(),
  })
  .strict();

export type MenuTreeSaveInput = z.infer<typeof menuTreeSaveSchema>;
export type MenuTreeItemInput = z.infer<typeof menuTreeItemSchema>;
export type MenuTreeCategoryInput = z.infer<typeof menuTreeCategorySchema>;
export type MenuModifierGroupInput = z.infer<typeof menuModifierGroupSchema>;
export type MenuModifierOptionInput = z.infer<typeof menuModifierOptionSchema>;
export type MenuCreateInput = z.infer<typeof menuCreateSchema>;
export type MenuCategoryCreateInput = z.infer<typeof menuCategoryCreateSchema>;
export type MenuCategoryUpdateInput = z.infer<typeof menuCategoryUpdateSchema>;
export type MenuItemCreateInput = z.infer<typeof menuItemCreateSchema>;
export type MenuItemUpdateInput = z.infer<typeof menuItemUpdateSchema>;
export type MenuModifierGroupCreateInput = z.infer<typeof menuModifierGroupCreateSchema>;
export type MenuModifierGroupUpdateInput = z.infer<typeof menuModifierGroupUpdateSchema>;
export type MenuModifierOptionCreateInput = z.infer<typeof menuModifierOptionCreateSchema>;
export type MenuModifierOptionUpdateInput = z.infer<typeof menuModifierOptionUpdateSchema>;
export type MenuAllergenSheetQuery = z.infer<typeof menuAllergenSheetQuerySchema>;
export type PublicMenuQuery = z.infer<typeof publicMenuQuerySchema>;
