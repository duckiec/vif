import { describe, expect, it } from "vitest";
import {
  allergenConflict,
  allergenMatrixCsv,
  buildAllergenMatrix,
  contributionMarginCents,
  foodCostBps,
  MENU_MAX_IMAGE_BYTES,
  type MenuValidationItem,
  normalizeDietaryTags,
  normalizeMenuAllergens,
  PRIORITY_ALLERGENS,
  resolveMenuItemPriceCents,
  validateMenuForPublish,
  validateModifierSelection,
} from "./menu.js";

interface MutableValidationMenu {
  categories: Array<{
    id: string;
    name: string;
    nameEn: string | null;
    items: MenuValidationItem[];
  }>;
}

function validMenu(): MutableValidationMenu {
  return {
    categories: [
      {
        id: "cat_1",
        name: "Plats principaux",
        nameEn: "Mains",
        items: [
          {
            id: "itm_1",
            categoryId: "cat_1",
            nameFr: "Saumon grillé",
            nameEn: "Grilled salmon",
            priceCents: 3400,
            costCents: 1100,
            taxClass: "prepared_food",
            stationId: "stn_grill",
            allergens: ["fish"],
            modifierGroups: [
              {
                id: "mgr_1",
                nameFr: "Cuisson",
                nameEn: "Doneness",
                min: 1,
                max: 2,
                required: true,
                options: [
                  { id: "mop_1", nameFr: "Mi-cuit", nameEn: "Medium rare", priceDeltaCents: 0 },
                  { id: "mop_2", nameFr: "Bien cuit", nameEn: "Well done", priceDeltaCents: 0 },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

describe("menu and allergen domain", () => {
  it("normalizes the 14 priority allergens plus varies and custom entries", () => {
    expect(PRIORITY_ALLERGENS).toHaveLength(14);
    expect(
      normalizeMenuAllergens([
        " Milk ",
        "milk",
        "varies",
        "Sésame",
        "custom spice",
        "custom spice",
      ]),
    ).toEqual(["milk", "varies", "Sésame", "custom spice"]);
    expect(normalizeDietaryTags(["Vegan", " gluten_free ", "vegan"])).toEqual([
      "vegan",
      "gluten_free",
    ]);
  });

  it("resolves channel prices in integer cents and computes contribution margin/food cost", () => {
    expect(resolveMenuItemPriceCents({ priceCents: 2400, channelPrices: { qr: 2600 } }, "qr")).toBe(
      2600,
    );
    expect(
      resolveMenuItemPriceCents({ priceCents: 2400, channelPrices: { qr: 2600 } }, "dine_in"),
    ).toBe(2400);
    expect(resolveMenuItemPriceCents({ priceCents: 2400 }, "qr")).toBe(2400);
    expect(contributionMarginCents(3400, 1100)).toBe(2300);
    expect(foodCostBps(3400, 1100)).toBe(3235);
    expect(foodCostBps(0, 100)).toBe(0);
  });

  it("enforces modifier required/min/max selections and allergen conflicts", () => {
    const group = { min: 1, max: 2, required: true };
    expect(validateModifierSelection(group, 0)).toEqual({
      valid: false,
      code: "selection_required",
    });
    expect(validateModifierSelection(group, 1).valid).toBe(true);
    expect(validateModifierSelection(group, 2).valid).toBe(true);
    expect(validateModifierSelection(group, 3)).toEqual({
      valid: false,
      code: "selection_too_many",
    });
    expect(validateModifierSelection({ min: 0, max: null, required: false }, 0).valid).toBe(true);
    expect(allergenConflict(["milk", "wheat"], ["wheat", "crustaceans"])).toEqual(["wheat"]);
    expect(allergenConflict(["varies"], ["milk"])).toEqual([]);
  });

  it("validates publish requirements with field paths for names, price, tax class, station, images, and modifiers", () => {
    expect(validateMenuForPublish(validMenu())).toEqual([]);
    const invalid = validMenu();
    const invalidCategory = invalid.categories[0];
    const invalidItem = invalidCategory?.items[0];
    expect(invalidCategory).toBeDefined();
    expect(invalidItem).toBeDefined();
    if (!invalidCategory || !invalidItem) {
      return;
    }
    invalidCategory.items[0] = {
      ...invalidItem,
      nameFr: " ",
      nameEn: "",
      priceCents: 0,
      taxClass: "",
      stationId: null,
      image: {
        url: "https://example.test/item.jpg",
        bytes: MENU_MAX_IMAGE_BYTES + 1,
        width: 16,
        height: 9,
      },
      modifierGroups: [
        {
          id: "mgr_1",
          nameFr: "",
          nameEn: "Required",
          min: 1,
          max: 0,
          required: true,
          options: [],
        },
      ],
    };
    const issues = validateMenuForPublish(invalid);
    const codes = issues.map((issue) => issue.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        "item_name_fr_required",
        "item_name_en_required",
        "item_price_positive",
        "item_tax_class_required",
        "item_station_required",
        "item_image_too_large",
        "item_image_aspect_ratio",
        "modifier_name_fr_required",
        "modifier_max_below_min",
        "modifier_options_below_min",
      ]),
    );
    expect(issues.some((issue) => issue.field === "items[itm_1].nameEn")).toBe(true);
    expect(issues.some((issue) => issue.field === "items[itm_1].stationId")).toBe(true);
    expect(
      validateMenuForPublish({
        categories: [{ id: "cat_1", name: "Vide", nameEn: "Empty", items: [] }],
      }).map((issue) => issue.code),
    ).toContain("menu_no_items");
  });

  it("builds a 14-column allergen matrix and exports it as CSV with varies/custom/missing data", () => {
    const matrix = buildAllergenMatrix([
      {
        id: "itm_1",
        nameFr: "Saumon grillé",
        nameEn: "Grilled salmon",
        categoryNameFr: "Plats principaux",
        categoryNameEn: "Mains",
        allergens: ["fish"],
      },
      {
        id: "itm_2",
        nameFr: "Soupe du jour",
        nameEn: "Soup of the day",
        categoryNameFr: "Entrées",
        categoryNameEn: "Starters",
        allergens: ["varies"],
      },
      {
        id: "itm_3",
        nameFr: "Plat mystère",
        nameEn: "Mystery dish",
        allergens: [],
      },
      {
        id: "itm_4",
        nameFr: "Archivé",
        nameEn: "Archived",
        allergens: ["milk"],
        archived: true,
      },
    ]);
    expect(matrix.allergens).toEqual(PRIORITY_ALLERGENS);
    expect(matrix.rows).toHaveLength(3);
    expect(matrix.variesCount).toBe(1);
    expect(matrix.missingDataIds).toEqual(["itm_3"]);
    expect(matrix.rows[0]?.marks.fish).toBe(true);
    expect(matrix.rows[1]?.varies).toBe(true);
    const csv = allergenMatrixCsv(matrix).split("\n");
    expect(csv[0]).toBe(
      [
        "item_id",
        "item_fr",
        "item_en",
        "category_fr",
        "category_en",
        ...PRIORITY_ALLERGENS,
        "varies",
        "custom_allergens",
        "allergen_data",
      ].join(","),
    );
    expect(csv).toHaveLength(4);
    const fishRow = csv[1]?.split(",") ?? [];
    expect(fishRow[5 + PRIORITY_ALLERGENS.indexOf("fish")]).toBe("x");
    const variesRow = csv[2]?.split(",") ?? [];
    expect(variesRow[5 + PRIORITY_ALLERGENS.length]).toBe("x");
    expect(variesRow.at(-1)).toBe("yes");
    expect(allergenMatrixCsv(matrix)).toContain("Soupe du jour");
  });
});
