import type { MessageKey } from "@vif/i18n";
import { canonicalAllergen, normalizeSeverity } from "../../features/ordering/model";
import type { OrderCourse } from "../../features/ordering/types";

export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string;

const ALLERGEN_KEYS: Record<string, MessageKey> = {
  peanut: "ordering.allergenPeanut",
  tree_nuts: "ordering.allergenTreeNuts",
  milk: "ordering.allergenMilk",
  eggs: "ordering.allergenEggs",
  fish: "ordering.allergenFish",
  crustaceans: "ordering.allergenCrustaceans",
  molluscs: "ordering.allergenMolluscs",
  soy: "ordering.allergenSoy",
  wheat: "ordering.allergenWheat",
  sesame: "ordering.allergenSesame",
  mustard: "ordering.allergenMustard",
  sulphites: "ordering.allergenSulphites",
  celery: "ordering.allergenCelery",
  lupin: "ordering.allergenLupin",
  varies: "ordering.allergenVaries",
};

const COURSE_KEYS: Record<OrderCourse, MessageKey> = {
  starter: "ordering.courseStarter",
  main: "ordering.courseMain",
  dessert: "ordering.courseDessert",
  drink: "ordering.courseDrink",
};

export function allergenLabel(code: string, t: Translate): string {
  const canonical = canonicalAllergen(code);
  const key = ALLERGEN_KEYS[canonical];
  return key ? t(key) : code;
}

export function allergenSummary(codes: ReadonlyArray<string>, t: Translate): string {
  if (codes.length === 0) {
    return t("ordering.noAllergens");
  }
  return codes.map((code) => allergenLabel(code, t)).join(", ");
}

export function severityLabel(severity: string, t: Translate): string {
  const normalized = normalizeSeverity(severity);
  if (normalized === "mild") {
    return t("ordering.severityMild");
  }
  if (normalized === "severe") {
    return t("ordering.severitySevere");
  }
  return t("ordering.severityModerate");
}

export function courseLabel(course: OrderCourse, t: Translate): string {
  return t(COURSE_KEYS[course]);
}

export function modifierGroupHint(
  group: { min: number; max: number | null; required: boolean },
  t: Translate,
): string {
  const min = group.required ? Math.max(1, group.min) : Math.max(0, group.min);
  if (min > 0) {
    if (group.max === null) {
      return t("ordering.modifierRequiredMin", { min });
    }
    if (min === 1 && group.max === 1) {
      return t("ordering.modifierRequiredSingle");
    }
    if (min === group.max) {
      return t("ordering.modifierRequiredExact", { count: min });
    }
    return t("ordering.modifierRequiredRange", { min, max: group.max });
  }
  if (group.max !== null) {
    return t("ordering.modifierOptionalMax", { max: group.max });
  }
  return t("ordering.modifierOptional");
}
