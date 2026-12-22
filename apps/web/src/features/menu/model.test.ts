import { describe, expect, it } from "vitest";
import {
  buildMatrixFromTree,
  formatMenuPrice,
  localizedItemName,
  PRIORITY_ALLERGENS,
  parseAmountToCents,
  summarizeMenuTree,
  validateMenuTree,
} from "./model";
import type { MenuItem, MenuTree } from "./types";

function makeItem(overrides: Partial<MenuItem> = {}): MenuItem {
  return {
    id: "itm_test_1",
    categoryId: "cat_test_1",
    nameFr: "Saumon grillé",
    nameEn: "Grilled salmon",
    descriptionFr: "Légumes de saison.",
    descriptionEn: "Seasonal vegetables.",
    priceCents: 3400,
    costCents: 1100,
    taxClass: "prepared_food",
    allergens: ["fish"],
    dietary: ["gluten_free"],
    available: true,
    stationId: "stn_grill",
    stationName: "grill",
    dayparts: ["dinner"],
    channels: ["dine_in", "qr"],
    channelPrices: {},
    image: null,
    kind: "food",
    archived: false,
    deletedAt: null,
    sortOrder: 1,
    metadata: {},
    marginCents: 2300,
    foodCostBps: 3235,
    modifierGroups: [],
    ...overrides,
  };
}

function makeTree(items: MenuItem[]): MenuTree {
  return {
    id: "menu_test",
    venueId: "ven_test",
    name: "Dîner",
    locale: "fr-CA",
    version: 1,
    status: "draft",
    publishedAt: null,
    createdAt: "2026-12-21T00:00:00.000Z",
    updatedAt: "2026-12-21T00:00:00.000Z",
    categories: [
      {
        id: "cat_test_1",
        menuId: "menu_test",
        name: "Plats principaux",
        nameEn: "Mains",
        sortOrder: 1,
        items,
      },
    ],
    stations: [{ id: "stn_grill", name: "grill", sortOrder: 1 }],
    summary: summarizeMenuTree({ categories: [] }),
    validation: { ready: true, issues: [] },
  };
}

describe("menu builder model", () => {
  it("formats FR and EN prices with exact currency separators", () => {
    expect(formatMenuPrice(2400, "fr-CA")).toBe("24,00 $");
    expect(formatMenuPrice(2400, "en-CA")).toBe("$24.00");
    expect(formatMenuPrice(0, "fr-CA")).toBe("0,00 $");
  });

  it("parses decimal amounts to integer cents without float drift", () => {
    expect(parseAmountToCents("24")).toBe(2400);
    expect(parseAmountToCents("24,5")).toBe(2450);
    expect(parseAmountToCents("24.05")).toBe(2405);
    expect(parseAmountToCents("0.1")).toBe(10);
    expect(parseAmountToCents("abc")).toBeNull();
    expect(parseAmountToCents("-1")).toBeNull();
    expect(parseAmountToCents("12.345")).toBeNull();
  });

  it("mirrors publish validation with FR/EN names, price, tax class, and station", () => {
    const tree = makeTree([makeItem()]);
    expect(validateMenuTree(tree)).toEqual([]);

    const invalid = makeTree([
      makeItem({
        nameFr: "  ",
        nameEn: "",
        priceCents: 0,
        taxClass: "",
        stationId: null,
      }),
    ]);
    const issues = validateMenuTree(invalid);
    const codes = issues.map((issue) => `${issue.field}:${issue.code}`);
    expect(codes).toEqual(
      expect.arrayContaining([
        "items[itm_test_1].nameFr:item_name_fr_required",
        "items[itm_test_1].nameEn:item_name_en_required",
        "items[itm_test_1].priceCents:item_price_positive",
        "items[itm_test_1].taxClass:item_tax_class_required",
        "items[itm_test_1].stationId:item_station_required",
      ]),
    );
  });

  it("flags empty menus, missing category EN, duplicate categories, and archived items excluded", () => {
    const empty = makeTree([]);
    const emptyCodes = validateMenuTree(empty).map((issue) => issue.code);
    expect(emptyCodes).toContain("menu_no_items");

    const tree = makeTree([
      makeItem({ archived: true }),
      makeItem({ id: "itm_test_2", allergens: ["varies"], nameEn: "" }),
    ]);
    const firstCategory = tree.categories[0];
    expect(firstCategory).toBeDefined();
    if (firstCategory) {
      firstCategory.nameEn = "";
    }
    const issues = validateMenuTree(tree);
    expect(issues.some((issue) => issue.code === "category_name_en_required")).toBe(true);
    expect(issues.some((issue) => issue.code === "item_name_en_required")).toBe(true);
    expect(issues.some((issue) => issue.itemId === "itm_test_1")).toBe(false);
    expect(summarizeMenuTree(tree)).toMatchObject({
      categories: 1,
      items: 1,
      archivedItems: 1,
      foodItems: 1,
    });
  });

  it("builds a 14-allergen matrix with varies and missing-data tracking", () => {
    const tree = makeTree([
      makeItem(),
      makeItem({ id: "itm_test_2", allergens: ["varies"], nameFr: "Soupe du jour" }),
      makeItem({ id: "itm_test_3", allergens: [], nameFr: "Plat mystère" }),
    ]);
    const matrix = buildMatrixFromTree(tree);
    expect(matrix.allergens).toEqual([...PRIORITY_ALLERGENS]);
    expect(matrix.allergens).toHaveLength(14);
    expect(matrix.rows).toHaveLength(3);
    expect(matrix.rows[0]?.marks.fish).toBe(true);
    expect(matrix.variesCount).toBe(1);
    expect(matrix.missingDataIds).toEqual(["itm_test_3"]);
    const firstItem = tree.categories[0]?.items[0];
    expect(firstItem).toBeDefined();
    if (firstItem) {
      expect(localizedItemName(firstItem, "fr-CA")).toBe("Saumon grillé");
      expect(localizedItemName(firstItem, "en-CA")).toBe("Grilled salmon");
    }
  });
});
