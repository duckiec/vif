import { z } from "zod";
import { normalizeAllergenKey, normalizeSeverity } from "./guests.js";
import { normalizeAllergenToken, validateModifierSelection } from "./menu.js";

/**
 * Pure ordering rules shared by the API send pipeline and tests
 * (`pnpm test -- ordering`): courses, modifier validation, allergen
 * intersections, price snapshots with modifiers, and canonical request
 * hashing for idempotent sends. The tablet carries a matching pure model in
 * `apps/tablet/src/features/ordering/model.ts` (no Node-only imports).
 */

export const ORDER_COURSES = ["starter", "main", "dessert", "drink"] as const;
export type OrderCourse = (typeof ORDER_COURSES)[number];
export const orderCourseSchema = z.enum(ORDER_COURSES);

export function isOrderCourse(value: unknown): value is OrderCourse {
  return typeof value === "string" && (ORDER_COURSES as ReadonlyArray<string>).includes(value);
}

export const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  arachide: "peanut",
  arachides: "peanut",
  tree_nuts: "tree_nuts",
  "tree nuts": "tree_nuts",
  "tree nut": "tree_nuts",
  noix: "tree_nuts",
  nuts: "tree_nuts",
  milk: "milk",
  lait: "milk",
  dairy: "milk",
  lactose: "milk",
  eggs: "eggs",
  egg: "eggs",
  oeuf: "eggs",
  oeufs: "eggs",
  fish: "fish",
  poisson: "fish",
  poissons: "fish",
  crustaceans: "crustaceans",
  crustacean: "crustaceans",
  crustaces: "crustaceans",
  crustace: "crustaceans",
  molluscs: "molluscs",
  mollusks: "molluscs",
  mollusques: "molluscs",
  mollusque: "molluscs",
  soy: "soy",
  soya: "soy",
  soja: "soy",
  wheat: "wheat",
  ble: "wheat",
  gluten: "wheat",
  sesame: "sesame",
  sesames: "sesame",
  mustard: "mustard",
  moutarde: "mustard",
  sulphites: "sulphites",
  sulfites: "sulphites",
  sulphite: "sulphites",
  sulfite: "sulphites",
  celery: "celery",
  celeri: "celery",
  lupin: "lupin",
  lupins: "lupin",
  varies: "varies",
  varie: "varies",
};

/** Canonical allergen token (aliases in FR/EN collapse to Canada's 14 + varies). */
export function canonicalAllergen(value: string): string {
  const normalized = normalizeAllergenKey(value);
  if (!normalized) {
    return "";
  }
  const alias = ALLERGEN_ALIASES[normalized];
  if (alias) {
    return alias;
  }
  return normalizeAllergenToken(value).trim().toLowerCase();
}

export function canonicalAllergens(values: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const token = canonicalAllergen(value);
    if (!token || seen.has(token)) {
      continue;
    }
    seen.add(token);
    result.push(token);
  }
  return result;
}

export interface OrderingGuestAllergy {
  allergen: string;
  severity: string;
  guestId?: string | null;
  guestName?: string | null;
}

export interface AllergenConflict {
  allergen: string;
  severity: "mild" | "moderate" | "severe";
  guestId: string | null;
  guestName: string | null;
}

const SEVERITY_RANK: Record<string, number> = { mild: 1, moderate: 2, severe: 3 };

/** Intersects canonical item/modifier allergens with guest allergies. */
export function orderingAllergenConflicts(
  itemAllergens: ReadonlyArray<string>,
  guestAllergies: ReadonlyArray<OrderingGuestAllergy>,
): AllergenConflict[] {
  const itemTokens = new Set(
    canonicalAllergens(itemAllergens).filter((allergen) => allergen !== "varies"),
  );
  if (itemTokens.size === 0) {
    return [];
  }
  const conflicts: AllergenConflict[] = [];
  for (const guestAllergy of guestAllergies) {
    const allergen = canonicalAllergen(guestAllergy.allergen);
    if (!allergen || allergen === "varies" || !itemTokens.has(allergen)) {
      continue;
    }
    conflicts.push({
      allergen,
      severity: normalizeSeverity(guestAllergy.severity),
      guestId: guestAllergy.guestId ?? null,
      guestName: guestAllergy.guestName ?? null,
    });
  }
  return conflicts.sort((left, right) => {
    const rank = (SEVERITY_RANK[right.severity] ?? 0) - (SEVERITY_RANK[left.severity] ?? 0);
    return rank !== 0 ? rank : left.allergen.localeCompare(right.allergen);
  });
}

export function requiresManagerApproval(
  conflicts: ReadonlyArray<Pick<AllergenConflict, "severity">>,
): boolean {
  return conflicts.some((conflict) => conflict.severity === "severe");
}

export interface CourseDefaultInput {
  metadata?: Record<string, unknown> | null;
  taxClass?: string | null;
  kind?: string | null;
  categoryName?: string | null;
}

const DRINK_KINDS = new Set(["cocktail", "wine", "beer", "beer_na", "drink", "beverage"]);

/** Course inferred from item metadata, tax class, kind, then category name. */
export function defaultCourseForMenuItem(input: CourseDefaultInput): OrderCourse {
  const metadataCourse = input.metadata?.course;
  if (isOrderCourse(metadataCourse)) {
    return metadataCourse;
  }
  const rawKind =
    input.kind ?? (typeof input.metadata?.kind === "string" ? input.metadata.kind : null);
  const kind = rawKind?.trim().toLowerCase() ?? "";
  if (DRINK_KINDS.has(kind) || kind.startsWith("cocktail") || kind.startsWith("wine")) {
    return "drink";
  }
  if (input.taxClass === "beverage" || input.taxClass === "alcohol") {
    return "drink";
  }
  const category = normalizeAllergenKey(input.categoryName ?? "");
  if (category.includes("dessert") || category.includes("sucrerie")) {
    return "dessert";
  }
  if (
    category.includes("entree") ||
    category.includes("starter") ||
    category.includes("appetizer") ||
    category.includes("pour commencer") ||
    category.includes("amuse")
  ) {
    return "starter";
  }
  if (
    category.includes("boisson") ||
    category.includes("cocktail") ||
    category.includes("vin") ||
    category.includes("biere") ||
    category.includes("beer") ||
    category.includes("drink")
  ) {
    return "drink";
  }
  return "main";
}

export interface OrderingModifierGroup {
  id: string;
  min: number;
  max: number | null;
  required: boolean;
}

export interface OrderingModifierOption {
  id: string;
  groupId: string;
  priceDeltaCents: number;
  allergens?: ReadonlyArray<string>;
}

export type ModifierIssueCode =
  "selection_required" | "selection_too_few" | "selection_too_many" | "option_unknown";

export interface ModifierValidationIssue {
  groupId: string;
  code: ModifierIssueCode;
}

/** Deduplicates selected option ids while preserving selection order. */
export function normalizeSelectedOptionIds(ids: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    const trimmed = id.trim();
    if (!trimmed || seen.has(trimmed)) {
      continue;
    }
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

/**
 * Validates modifier selections against every group's required/min/max rule
 * (BR-O-03, AT-MENU-05) and rejects unknown option ids.
 */
export function validateOrderingModifiers(
  groups: ReadonlyArray<OrderingModifierGroup>,
  options: ReadonlyArray<OrderingModifierOption>,
  selectedOptionIds: ReadonlyArray<string>,
): { valid: boolean; issues: ModifierValidationIssue[] } {
  const selected = normalizeSelectedOptionIds(selectedOptionIds);
  const optionsById = new Map(options.map((option) => [option.id, option]));
  const issues: ModifierValidationIssue[] = [];
  const knownSelections = new Set<string>();

  for (const optionId of selected) {
    const option = optionsById.get(optionId);
    if (!option || !groups.some((group) => group.id === option.groupId)) {
      issues.push({ groupId: "", code: "option_unknown" });
      continue;
    }
    knownSelections.add(option.id);
  }

  for (const group of groups) {
    const groupOptionIds = new Set(
      options.filter((option) => option.groupId === group.id).map((option) => option.id),
    );
    let selectedInGroup = 0;
    for (const optionId of knownSelections) {
      if (groupOptionIds.has(optionId)) {
        selectedInGroup += 1;
      }
    }
    const check = validateModifierSelection(group, selectedInGroup);
    if (!check.valid && check.code) {
      issues.push({ groupId: group.id, code: check.code });
    }
  }

  return { valid: issues.length === 0, issues };
}

export function modifierPriceDeltaCents(
  options: ReadonlyArray<OrderingModifierOption>,
  selectedOptionIds: ReadonlyArray<string>,
): number {
  const selected = new Set(normalizeSelectedOptionIds(selectedOptionIds));
  let delta = 0;
  for (const option of options) {
    if (selected.has(option.id)) {
      delta += option.priceDeltaCents;
    }
  }
  return delta;
}

export function orderLineUnitPriceCents(
  basePriceCents: number,
  options: ReadonlyArray<OrderingModifierOption>,
  selectedOptionIds: ReadonlyArray<string>,
): number {
  return (
    Math.max(0, Math.round(basePriceCents)) + modifierPriceDeltaCents(options, selectedOptionIds)
  );
}

export function orderLineAllergens(
  baseAllergens: ReadonlyArray<string>,
  options: ReadonlyArray<OrderingModifierOption>,
  selectedOptionIds: ReadonlyArray<string>,
): string[] {
  const selected = new Set(normalizeSelectedOptionIds(selectedOptionIds));
  const combined: string[] = [...baseAllergens];
  for (const option of options) {
    if (selected.has(option.id) && option.allergens) {
      combined.push(...option.allergens);
    }
  }
  return canonicalAllergens(combined);
}

/** Deterministic JSON (sorted object keys) used for idempotency request hashes. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableStringify(entry)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(",")}}`;
}
