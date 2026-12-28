import { describe, expect, it } from "vitest";
import {
  applyHubOverlayOps,
  applyOfflineOps,
  boardAccessModeFromRoles,
  canManageItem,
  channelLabelKey,
  channelStatusKey,
  channelTone,
  createOffline86RequestId,
  filterBoardItems,
  groupBoardItems,
  hubMessageFromEntry,
  parseHub86Message,
  parseStoredBoardOps,
  reasonLabelKey,
  stationLabelKey,
} from "./model";
import type { Board86OfflineOp, Board86Snapshot } from "./types";

function makeSnapshot(): Board86Snapshot {
  return {
    venue: { id: "ven_1", name: "Maison Orme", timezone: "America/Toronto", currency: "CAD" },
    serverTime: "2027-03-26T23:50:00.000Z",
    generatedAt: "2027-03-26T23:50:00.000Z",
    channels: ["kitchen", "ordering", "qr", "pos", "delivery"],
    items: [
      {
        id: "itm_boeuf",
        menuId: "menu_diner",
        menuName: "Dîner",
        categoryId: "cat_plats",
        categoryName: "Plats principaux",
        categoryNameEn: "Mains",
        nameFr: "Bouf braisé",
        nameEn: "Braised beef",
        priceCents: 3600,
        stationId: "stn_grill",
        stationName: "grill",
        kind: "food",
        isBar: false,
        menuAvailable: true,
        state: "available",
        ingredientKeys: ["boeuf_braise"],
        active86: null,
      },
      {
        id: "itm_pates",
        menuId: "menu_diner",
        menuName: "Dîner",
        categoryId: "cat_plats",
        categoryName: "Plats principaux",
        categoryNameEn: "Mains",
        nameFr: "Pâtes fraîches",
        nameEn: "Fresh pasta",
        priceCents: 2700,
        stationId: "stn_chaud",
        stationName: "chaud",
        kind: "food",
        isBar: false,
        menuAvailable: true,
        state: "available",
        ingredientKeys: ["boeuf_braise"],
        active86: null,
      },
      {
        id: "itm_cocktail",
        menuId: "menu_boissons",
        menuName: "Boissons",
        categoryId: "cat_cocktails",
        categoryName: "Cocktails",
        categoryNameEn: "Cocktails",
        nameFr: "Orme Spritz",
        nameEn: "Orme Spritz",
        priceCents: 1600,
        stationId: "stn_bar",
        stationName: "bar",
        kind: "cocktail",
        isBar: true,
        menuAvailable: true,
        state: "available",
        ingredientKeys: [],
        active86: null,
      },
    ],
    ingredients: [
      {
        id: "ing_boeuf",
        key: "boeuf_braise",
        nameFr: "Bœuf braisé",
        nameEn: "Braised beef",
        itemIds: ["itm_boeuf", "itm_pates"],
        barOnly: false,
        dependentItems: [
          {
            id: "itm_boeuf",
            nameFr: "Bouf braisé",
            nameEn: "Braised beef",
            categoryName: "Plats principaux",
            menuName: "Dîner",
            stationName: "grill",
            priceCents: 3600,
          },
          {
            id: "itm_pates",
            nameFr: "Pâtes fraîches",
            nameEn: "Fresh pasta",
            categoryName: "Plats principaux",
            menuName: "Dîner",
            stationName: "chaud",
            priceCents: 2700,
          },
        ],
      },
    ],
    active: [],
    summary: {
      totalItems: 3,
      availableItems: 3,
      soldOutItems: 0,
      activeBatches: 0,
      failedChannels: 0,
      pendingChannels: 0,
    },
  };
}

describe("86 board model", () => {
  it("filters by state and accent-insensitive search, then groups by menu category", () => {
    const snapshot = makeSnapshot();
    const soldOut = applyOfflineOps(snapshot, [
      {
        id: "op1",
        kind: "mark",
        clientRequestId: "off86_item_boeuf",
        scope: "item",
        menuItemId: "itm_boeuf",
        reason: "stock_out",
        note: null,
        createdAt: "2027-03-26T23:55:00.000Z",
      },
    ]);
    expect(filterBoardItems(soldOut, "all", "").map((item) => item.id)).toEqual([
      "itm_boeuf",
      "itm_pates",
      "itm_cocktail",
    ]);
    expect(filterBoardItems(soldOut, "sold_out", "").map((item) => item.id)).toEqual(["itm_boeuf"]);
    expect(filterBoardItems(soldOut, "available", "pates")).toHaveLength(1);
    // Ingredient keys are searchable too: "pates" depends on boeuf_braise.
    expect(filterBoardItems(soldOut, "available", "boeuf").map((item) => item.id)).toEqual([
      "itm_pates",
    ]);
    expect(filterBoardItems(snapshot, "all", "epices").length).toBe(0);
    expect(filterBoardItems(snapshot, "all", "bar")).toHaveLength(1);

    const groups = groupBoardItems(filterBoardItems(snapshot, "all", ""));
    expect(groups.map((group) => `${group.menuName}/${group.categoryName}`)).toEqual([
      "Dîner/Plats principaux",
      "Boissons/Cocktails",
    ]);
  });

  it("maps roles to board access and enforces bar-only scope", () => {
    expect(boardAccessModeFromRoles(["owner"])).toBe("full");
    expect(boardAccessModeFromRoles(["chef"])).toBe("none");
    expect(boardAccessModeFromRoles(["kitchen"])).toBe("full");
    expect(boardAccessModeFromRoles(["bartender"])).toBe("bar");
    expect(boardAccessModeFromRoles(["server"])).toBe("none");
    expect(boardAccessModeFromRoles(["host", "accountant"])).toBe("none");

    expect(canManageItem("full", { isBar: false })).toBe(true);
    expect(canManageItem("bar", { isBar: true })).toBe(true);
    expect(canManageItem("bar", { isBar: false })).toBe(false);
    expect(canManageItem("none", { isBar: true })).toBe(false);
  });

  it("applies offline item and ingredient marks optimistically and restores them", () => {
    const snapshot = makeSnapshot();
    const markOps: Board86OfflineOp[] = [
      {
        id: "op1",
        kind: "mark",
        clientRequestId: "off86_ing_boeuf",
        scope: "ingredient",
        ingredientKey: "boeuf_braise",
        reason: "ingredient_missing",
        note: "Plus de bœuf",
        createdAt: "2027-03-26T23:55:00.000Z",
      },
    ];
    const afterMark = applyOfflineOps(snapshot, markOps);
    expect(afterMark.summary).toMatchObject({ soldOutItems: 2, activeBatches: 1 });
    expect(afterMark.items.find((item) => item.id === "itm_boeuf")?.state).toBe("sold_out");
    expect(afterMark.items.find((item) => item.id === "itm_pates")?.state).toBe("sold_out");
    expect(afterMark.items.find((item) => item.id === "itm_cocktail")?.state).toBe("available");
    expect(afterMark.active[0]).toMatchObject({
      batchId: "off86_ing_boeuf",
      scope: "ingredient",
      ingredientKey: "boeuf_braise",
      pendingSync: true,
      menuItemIds: ["itm_boeuf", "itm_pates"],
    });
    expect(afterMark.active[0]?.channels.find((c) => c.channel === "pos")?.status).toBe("pending");

    const afterRestore = applyOfflineOps(afterMark, [
      {
        id: "op2",
        kind: "restore",
        batchId: "off86_ing_boeuf",
        note: null,
        createdAt: "2027-03-26T23:58:00.000Z",
      },
    ]);
    expect(afterRestore.summary).toMatchObject({ soldOutItems: 0, activeBatches: 0 });
    expect(afterRestore.items.every((item) => item.state === "available")).toBe(true);
  });

  it("parses hub 86 messages and overlays them for hub-propagated changes", () => {
    expect(
      parseHub86Message({
        type: "mark",
        venueId: "ven_1",
        batchId: "off86_hub",
        scope: "item",
        ingredientKey: null,
        menuItemIds: ["itm_boeuf"],
        items: [
          {
            id: "itm_boeuf",
            nameFr: "Bouf braisé",
            nameEn: "Braised beef",
            categoryName: "Plats principaux",
            stationName: "grill",
            isBar: false,
          },
        ],
        reason: "stock_out",
        note: null,
        startedAt: "2027-03-26T23:56:00.000Z",
      }),
    ).toMatchObject({ type: "mark", batchId: "off86_hub", menuItemIds: ["itm_boeuf"] });
    expect(parseHub86Message("not-json")).toBeNull();
    expect(parseHub86Message({ type: "other" })).toBeNull();

    const message = parseHub86Message({
      type: "mark",
      venueId: "ven_1",
      batchId: "off86_hub",
      scope: "item",
      ingredientKey: null,
      menuItemIds: ["itm_boeuf"],
      items: [
        {
          id: "itm_boeuf",
          nameFr: "Bouf braisé",
          nameEn: "Braised beef",
          categoryName: "Plats principaux",
          stationName: "grill",
          isBar: false,
        },
      ],
      reason: "stock_out",
      startedAt: "2027-03-26T23:56:00.000Z",
    });
    expect(message).not.toBeNull();
    const withHub = applyHubOverlayOps(makeSnapshot(), message ? [message] : []);
    expect(withHub.items.find((item) => item.id === "itm_boeuf")?.state).toBe("sold_out");
    expect(withHub.active[0]?.source).toBe("hub");

    const activeEntry = withHub.active[0];
    if (!activeEntry) {
      throw new Error("Expected a hub-overlaid active entry");
    }
    const restoreMessage = hubMessageFromEntry(activeEntry, "restore", "ven_1");
    const restored = applyHubOverlayOps(withHub, [restoreMessage]);
    expect(restored.active).toHaveLength(0);
    expect(restored.items.find((item) => item.id === "itm_boeuf")?.state).toBe("available");
  });

  it("round-trips persisted offline ops and exposes localized key mappings", () => {
    const ops: Board86OfflineOp[] = [
      {
        id: "op1",
        kind: "mark",
        clientRequestId: "off86_item",
        scope: "item",
        menuItemId: "itm_boeuf",
        reason: "quality",
        note: "Froid",
        createdAt: "2027-03-26T23:55:00.000Z",
      },
      {
        id: "op2",
        kind: "restore",
        batchId: "b86_x",
        note: "Retour",
        createdAt: "2027-03-26T23:56:00.000Z",
      },
    ];
    expect(parseStoredBoardOps(JSON.stringify(ops))).toEqual(ops);
    expect(parseStoredBoardOps("{oops")).toEqual([]);
    expect(parseStoredBoardOps(JSON.stringify([{ id: "x", kind: "mark" }]))).toEqual([]);
    expect(createOffline86RequestId()).toMatch(/^off86_/);
    expect(reasonLabelKey("Rupture")).toBe("reasonStockOut");
    expect(reasonLabelKey("stock_out")).toBe("reasonStockOut");
    expect(reasonLabelKey("weird")).toBe("reasonOther");
    expect(channelLabelKey("pos")).toBe("channelPos");
    expect(channelStatusKey("failed")).toBe("channelFailed");
    expect(channelTone("failed")).toBe("red");
    expect(stationLabelKey("pâtisserie")).toBe("stationPastry");
    expect(stationLabelKey("unknown")).toBeNull();
  });
});
