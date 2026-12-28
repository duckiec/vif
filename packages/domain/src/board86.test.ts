import { describe, expect, it } from "vitest";
import {
  affectedItemIdsFor86,
  create86PropagationPlan,
  dependentItemIds,
  hasRetryablePropagation,
  isBarMenuItem,
  isItem86Reason,
  isPropagationComplete,
  nextPropagationStatusFromPos,
  normalizeItem86Reason,
  propagationTone,
} from "./board86.js";

describe("86 board rules", () => {
  it("accepts only the four preset reasons and normalizes legacy labels", () => {
    expect(isItem86Reason("stock_out")).toBe(true);
    expect(isItem86Reason("Rupture")).toBe(false);
    expect(normalizeItem86Reason("Ingrédient manquant")).toBe("ingredient_missing");
    expect(normalizeItem86Reason("Rupture d'approvisionnement")).toBe("stock_out");
    expect(normalizeItem86Reason("Épuisé")).toBe("stock_out");
    expect(normalizeItem86Reason("Problème de qualité")).toBe("quality");
    expect(normalizeItem86Reason("Autre")).toBe("other");
    expect(normalizeItem86Reason("Vente terminée")).toBe("other");
    expect(normalizeItem86Reason("  ")).toBe("other");
  });

  it("classifies bar items from station, kind, category, or category name", () => {
    expect(isBarMenuItem({ stationName: "bar" })).toBe(true);
    expect(isBarMenuItem({ kind: "cocktail", stationName: "chaud" })).toBe(true);
    expect(isBarMenuItem({ kind: "wine" })).toBe(true);
    expect(isBarMenuItem({ kind: "beer_na" })).toBe(true);
    expect(isBarMenuItem({ kind: "food", categoryName: "Boissons" })).toBe(true);
    expect(isBarMenuItem({ kind: "food", categoryNameEn: "Wine" })).toBe(true);
    expect(isBarMenuItem({ kind: "food", stationName: "grill", categoryName: "Plats" })).toBe(
      false,
    );
    expect(isBarMenuItem({})).toBe(false);
  });

  it("expands ingredient-level 86 to every dependent item", () => {
    const items = [
      { id: "itm_boeuf", ingredientKeys: ["boeuf_braise", "carotte"] },
      { id: "itm_pates", ingredientKeys: ["boeuf_braise"] },
      { id: "itm_saumon", ingredientKeys: ["saumon"] },
    ];
    expect(dependentItemIds("boeuf_braise", items)).toEqual(["itm_boeuf", "itm_pates"]);
    expect(dependentItemIds("", items)).toEqual([]);
    expect(
      affectedItemIdsFor86({ scope: "ingredient", ingredientKey: "boeuf_braise" }, items),
    ).toEqual(["itm_boeuf", "itm_pates"]);
    expect(affectedItemIdsFor86({ scope: "item", menuItemId: "itm_saumon" }, items)).toEqual([
      "itm_saumon",
    ]);
    expect(affectedItemIdsFor86({ scope: "item", menuItemId: "missing" }, items)).toEqual([]);
    expect(affectedItemIdsFor86({ scope: "item" }, items)).toEqual([]);
    expect(affectedItemIdsFor86({ scope: "ingredient", ingredientKey: "unknown" }, items)).toEqual(
      [],
    );
  });

  it("plans propagation with Vif channels immediate, POS pending, and delivery V1", () => {
    const plan = create86PropagationPlan();
    expect(plan.map((entry) => entry.channel)).toEqual([
      "kitchen",
      "ordering",
      "qr",
      "pos",
      "delivery",
    ]);
    expect(plan.find((entry) => entry.channel === "pos")).toMatchObject({ status: "pending" });
    expect(plan.find((entry) => entry.channel === "delivery")).toMatchObject({
      status: "done",
      v1: true,
    });
    expect(
      plan.filter((entry) => entry.channel !== "pos").every((entry) => entry.status === "done"),
    ).toBe(true);
    expect(isPropagationComplete(plan)).toBe(false);
    expect(hasRetryablePropagation(plan)).toBe(true);
  });

  it("maps POS acknowledgement and failure to channel statuses and tones", () => {
    expect(nextPropagationStatusFromPos(true)).toBe("done");
    expect(nextPropagationStatusFromPos(false)).toBe("failed");
    expect(propagationTone("pending")).toBe("amber");
    expect(propagationTone("done")).toBe("moss");
    expect(propagationTone("failed")).toBe("red");
    const complete = create86PropagationPlan().map((entry) =>
      entry.channel === "pos" ? { ...entry, status: "done" as const } : entry,
    );
    expect(isPropagationComplete(complete)).toBe(true);
    expect(hasRetryablePropagation(complete)).toBe(false);
  });
});
