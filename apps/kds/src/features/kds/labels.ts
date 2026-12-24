import type { MessageKey } from "@vif/i18n";

const STATION_LABEL_KEYS: Record<string, MessageKey> = {
  all: "kds.stationAll",
  "garde-manger": "kds.stationCold",
  chaud: "kds.stationHot",
  grill: "kds.stationGrill",
  patisserie: "kds.stationPastry",
  bar: "kds.stationBar",
  pass: "kds.stationPass",
};

const COURSE_LABEL_KEYS: Record<string, MessageKey> = {
  all: "kds.courseAll",
  starter: "kds.courseStarter",
  main: "kds.courseMain",
  dessert: "kds.courseDessert",
  drink: "kds.courseDrink",
};

const ALLERGEN_LABEL_KEYS: Record<string, MessageKey> = {
  peanut: "kds.allergenPeanut",
  peanuts: "kds.allergenPeanut",
  tree_nuts: "kds.allergenTreeNuts",
  milk: "kds.allergenMilk",
  eggs: "kds.allergenEggs",
  fish: "kds.allergenFish",
  crustaceans: "kds.allergenCrustaceans",
  shellfish: "kds.allergenCrustaceans",
  molluscs: "kds.allergenMolluscs",
  soy: "kds.allergenSoy",
  wheat: "kds.allergenWheat",
  sesame: "kds.allergenSesame",
  mustard: "kds.allergenMustard",
  sulphites: "kds.allergenSulphites",
  celery: "kds.allergenCelery",
  lupin: "kds.allergenLupin",
  varies: "kds.allergenVaries",
};

const SEVERITY_LABEL_KEYS: Record<string, MessageKey> = {
  mild: "kds.severityMild",
  moderate: "kds.severityModerate",
  severe: "kds.severitySevere",
};

export function stationLabelKey(station: string): MessageKey | null {
  return STATION_LABEL_KEYS[station] ?? null;
}

export function courseLabelKey(course: string): MessageKey | null {
  return COURSE_LABEL_KEYS[course] ?? null;
}

export function allergenLabelKey(allergen: string): MessageKey | null {
  return ALLERGEN_LABEL_KEYS[allergen] ?? null;
}

export function severityLabelKey(severity: string): MessageKey {
  return SEVERITY_LABEL_KEYS[severity] ?? "kds.severityMild";
}
