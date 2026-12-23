import { describe, expect, it } from "vitest";
import {
  canonicalAllergen,
  canonicalAllergens,
  defaultCourseForMenuItem,
  modifierPriceDeltaCents,
  orderingAllergenConflicts,
  orderLineAllergens,
  orderLineUnitPriceCents,
  requiresManagerApproval,
  stableStringify,
  validateOrderingModifiers,
} from "./ordering.js";

describe("ordering domain rules", () => {
  const groups = [
    { id: "grp_cuisson", min: 1, max: 1, required: true },
    { id: "grp_ajouts", min: 0, max: 2, required: false },
  ];
  const options = [
    { id: "opt_saignant", groupId: "grp_cuisson", priceDeltaCents: 0 },
    { id: "opt_bacon", groupId: "grp_ajouts", priceDeltaCents: 300, allergens: ["sulphites"] },
    { id: "opt_cheddar", groupId: "grp_ajouts", priceDeltaCents: 200, allergens: ["milk"] },
    { id: "opt_oeuf", groupId: "grp_ajouts", priceDeltaCents: 200, allergens: ["eggs"] },
  ];

  it("enforces required, min, and max modifier group rules", () => {
    expect(validateOrderingModifiers(groups, options, []).issues).toEqual([
      { groupId: "grp_cuisson", code: "selection_required" },
    ]);
    expect(validateOrderingModifiers(groups, options, ["opt_saignant"]).valid).toBe(true);
    expect(
      validateOrderingModifiers(groups, options, [
        "opt_saignant",
        "opt_bacon",
        "opt_cheddar",
        "opt_oeuf",
      ]),
    ).toEqual({
      valid: false,
      issues: [{ groupId: "grp_ajouts", code: "selection_too_many" }],
    });
    expect(
      validateOrderingModifiers(groups, options, ["opt_saignant", "opt_unknown"]).issues,
    ).toEqual([{ groupId: "", code: "option_unknown" }]);
    expect(validateOrderingModifiers(groups, options, ["opt_saignant", "opt_saignant"])).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("snapshots modifier price deltas and unions allergens per line", () => {
    expect(modifierPriceDeltaCents(options, ["opt_bacon", "opt_cheddar"])).toBe(500);
    expect(orderLineUnitPriceCents(1800, options, ["opt_oeuf"])).toBe(2000);
    expect(orderLineAllergens(["wheat", "milk"], options, ["opt_bacon", "opt_cheddar"])).toEqual([
      "wheat",
      "milk",
      "sulphites",
    ]);
  });

  it("defaults courses from metadata, kind, tax class, and category", () => {
    expect(defaultCourseForMenuItem({ metadata: { course: "dessert" } })).toBe("dessert");
    expect(defaultCourseForMenuItem({ kind: "cocktail" })).toBe("drink");
    expect(defaultCourseForMenuItem({ taxClass: "beverage" })).toBe("drink");
    expect(defaultCourseForMenuItem({ categoryName: "Pour commencer" })).toBe("starter");
    expect(defaultCourseForMenuItem({ categoryName: "Desserts" })).toBe("dessert");
    expect(defaultCourseForMenuItem({ categoryName: "Plats principaux" })).toBe("main");
  });

  it("canonicalizes French and English allergen aliases and detects conflicts", () => {
    expect(canonicalAllergen("crustacés")).toBe("crustaceans");
    expect(canonicalAllergen("Crustacés")).toBe("crustaceans");
    expect(canonicalAllergen("sulfites")).toBe("sulphites");
    expect(canonicalAllergens(["lait", "milk", "œufs"])).toEqual(["milk", "eggs"]);

    const conflicts = orderingAllergenConflicts(
      ["wheat", "milk", "wheat"],
      [
        { allergen: "crustacés", severity: "severe" },
        { allergen: "milk", severity: "mild" },
        { allergen: "gluten", severity: "moderate" },
      ],
    );
    expect(conflicts).toEqual([
      { allergen: "wheat", severity: "moderate", guestId: null, guestName: null },
      { allergen: "milk", severity: "mild", guestId: null, guestName: null },
    ]);
    expect(requiresManagerApproval(conflicts)).toBe(false);
    expect(
      requiresManagerApproval(
        orderingAllergenConflicts(["wheat"], [{ allergen: "wheat", severity: "severe" }]),
      ),
    ).toBe(true);
    expect(orderingAllergenConflicts(["wheat"], [{ allergen: "soy", severity: "severe" }])).toEqual(
      [],
    );
  });

  it("stableStringify sorts object keys for idempotency hashes", () => {
    expect(stableStringify({ b: 1, a: { d: 2, c: [3, { f: 4, e: 5 }] } })).toBe(
      '{"a":{"c":[3,{"e":5,"f":4}],"d":2},"b":1}',
    );
  });
});
