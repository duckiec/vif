import type { SupportedLocale } from "@vif/domain";

/** Deterministic Maison Orme seed RNG (docs/maison-orme.md §6.3). */
export const MAISON_ORME_RNG_SEED = "MAISON-ORME-2026";
export const MAISON_ORME_TIME_ZONE = "America/Toronto";

export type RowValue = string | number | boolean | Date | null;
export type SeedRow = RowValue[];

export function hashString(value: string): number {
  let hash = 2166136261 >>> 0;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export class SeededRandom {
  private readonly nextValue: () => number;

  constructor(seedText: string) {
    this.nextValue = mulberry32(hashString(seedText));
  }

  next(): number {
    return this.nextValue();
  }

  int(min: number, maxInclusive: number): number {
    return min + Math.floor(this.next() * (maxInclusive - min + 1));
  }

  pick<T>(values: ReadonlyArray<T>): T {
    if (values.length === 0) {
      throw new Error("Cannot pick from an empty list");
    }
    return values[Math.floor(this.next() * values.length)] as T;
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  shuffle<T>(values: ReadonlyArray<T>): T[] {
    const copy = [...values];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(this.next() * (index + 1));
      const current = copy[index] as T;
      copy[index] = copy[swapIndex] as T;
      copy[swapIndex] = current;
    }
    return copy;
  }
}

// ---------------------------------------------------------------------------
// Timezone helpers: all seed timestamps are generated in America/Toronto and
// stored as UTC instants (DST-safe, including the 2027-03-14 transition).
// ---------------------------------------------------------------------------

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function zonedParts(date: Date, timeZone: string = MAISON_ORME_TIME_ZONE): ZonedParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = formatter.formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour") % 24,
    minute: read("minute"),
    second: read("second"),
  };
}

function offsetMs(date: Date, timeZone: string): number {
  const parts = zonedParts(date, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return asUtc - date.getTime();
}

export function zonedLocalToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string = MAISON_ORME_TIME_ZONE,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const firstOffset = offsetMs(new Date(guess), timeZone);
  let utc = guess - firstOffset;
  const secondOffset = offsetMs(new Date(utc), timeZone);
  if (secondOffset !== firstOffset) {
    utc = guess - secondOffset;
  }
  return new Date(utc);
}

export interface CalendarDate {
  year: number;
  month: number;
  day: number;
  /** ISO calendar date in venue local timezone (YYYY-MM-DD). */
  iso: string;
}

export function parseIsoDate(iso: string): CalendarDate {
  const [year, month, day] = iso.split("-").map(Number) as [number, number, number];
  return { year, month, day, iso };
}

export function addDaysIso(iso: string, days: number): string {
  const { year, month, day } = parseIsoDate(iso);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** 0 = Sunday, 1 = Monday, ... 6 = Saturday. */
export function weekday(iso: string): number {
  return new Date(`${iso}T00:00:00.000Z`).getUTCDay();
}

export function localDateTime(
  iso: string,
  hour: number,
  minute: number,
  timeZone: string = MAISON_ORME_TIME_ZONE,
): Date {
  const { year, month, day } = parseIsoDate(iso);
  return zonedLocalToUtc(year, month, day, hour, minute, timeZone);
}

export function localDateKey(date: Date): string {
  const parts = zonedParts(date);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Floor plan data (docs/maison-orme.md §2 / §9.2)
// ---------------------------------------------------------------------------

export type StationKey = "bar" | "garde-manger" | "chaud" | "grill" | "patisserie" | "pass";

export const STATION_DEFINITIONS: ReadonlyArray<{
  key: StationKey;
  idSuffix: string;
  name: string;
  printerId: string;
  sortOrder: number;
}> = [
  {
    key: "garde-manger",
    idSuffix: "garde-manger",
    name: "garde-manger",
    printerId: "printer-cold",
    sortOrder: 1,
  },
  { key: "chaud", idSuffix: "chaud", name: "chaud", printerId: "printer-hot", sortOrder: 2 },
  { key: "grill", idSuffix: "grill", name: "grill", printerId: "printer-grill", sortOrder: 3 },
  {
    key: "patisserie",
    idSuffix: "patisserie",
    name: "pâtisserie",
    printerId: "printer-pastry",
    sortOrder: 4,
  },
  { key: "bar", idSuffix: "bar", name: "bar", printerId: "printer-bar", sortOrder: 5 },
  { key: "pass", idSuffix: "pass", name: "pass", printerId: "printer-pass", sortOrder: 6 },
];

interface TableDef {
  key: string;
  label: string;
  seats: number;
  shape: string;
  x: number;
  y: number;
  w: number;
  h: number;
  joinable: boolean;
  accessible: boolean;
  notes: string | null;
}

const SALLE_TABLES: ReadonlyArray<TableDef> = [
  {
    key: "D01",
    label: "D01",
    seats: 2,
    shape: "round",
    x: 70,
    y: 90,
    w: 96,
    h: 72,
    joinable: false,
    accessible: false,
    notes: "Fenêtre",
  },
  {
    key: "D02",
    label: "D02",
    seats: 2,
    shape: "square",
    x: 60,
    y: 220,
    w: 96,
    h: 72,
    joinable: true,
    accessible: false,
    notes: "Banquette",
  },
  {
    key: "D03",
    label: "D03",
    seats: 2,
    shape: "square",
    x: 170,
    y: 220,
    w: 96,
    h: 72,
    joinable: true,
    accessible: false,
    notes: "Banquette",
  },
  {
    key: "D04",
    label: "D04",
    seats: 4,
    shape: "square",
    x: 330,
    y: 210,
    w: 128,
    h: 96,
    joinable: false,
    accessible: true,
    notes: "Fenêtre; accessible",
  },
  {
    key: "D05",
    label: "D05",
    seats: 4,
    shape: "square",
    x: 520,
    y: 210,
    w: 128,
    h: 96,
    joinable: false,
    accessible: true,
    notes: "Centre; accessible",
  },
  {
    key: "D06",
    label: "D06",
    seats: 2,
    shape: "round",
    x: 240,
    y: 80,
    w: 96,
    h: 72,
    joinable: false,
    accessible: false,
    notes: "Près de la porte",
  },
  {
    key: "D07",
    label: "D07",
    seats: 4,
    shape: "square",
    x: 60,
    y: 340,
    w: 128,
    h: 96,
    joinable: true,
    accessible: false,
    notes: "Banquette",
  },
  {
    key: "D08",
    label: "D08",
    seats: 4,
    shape: "square",
    x: 200,
    y: 340,
    w: 128,
    h: 96,
    joinable: true,
    accessible: false,
    notes: "Banquette",
  },
  {
    key: "D09",
    label: "D09",
    seats: 4,
    shape: "square",
    x: 60,
    y: 480,
    w: 128,
    h: 96,
    joinable: false,
    accessible: false,
    notes: "Arrière gauche",
  },
  {
    key: "D10",
    label: "D10",
    seats: 4,
    shape: "square",
    x: 360,
    y: 380,
    w: 128,
    h: 96,
    joinable: true,
    accessible: false,
    notes: "Arrière",
  },
  {
    key: "D11",
    label: "D11",
    seats: 4,
    shape: "square",
    x: 500,
    y: 380,
    w: 128,
    h: 96,
    joinable: true,
    accessible: false,
    notes: "Arrière",
  },
  {
    key: "D12",
    label: "D12",
    seats: 4,
    shape: "round",
    x: 300,
    y: 540,
    w: 110,
    h: 110,
    joinable: false,
    accessible: false,
    notes: "Coin arrière (zone sans Wi-Fi)",
  },
  {
    key: "D13",
    label: "D13",
    seats: 6,
    shape: "rect",
    x: 660,
    y: 360,
    w: 160,
    h: 96,
    joinable: false,
    accessible: false,
    notes: "Arrière",
  },
  {
    key: "D14",
    label: "D14",
    seats: 6,
    shape: "rect",
    x: 850,
    y: 360,
    w: 160,
    h: 96,
    joinable: false,
    accessible: false,
    notes: "Arrière",
  },
  {
    key: "D15",
    label: "D15",
    seats: 4,
    shape: "square",
    x: 660,
    y: 520,
    w: 128,
    h: 96,
    joinable: false,
    accessible: false,
    notes: "Près de la cuisine",
  },
  {
    key: "D16",
    label: "D16",
    seats: 8,
    shape: "rect",
    x: 850,
    y: 520,
    w: 176,
    h: 110,
    joinable: false,
    accessible: false,
    notes: "Grande table; approbation gérant 8+",
  },
];

const BAR_TABLES: ReadonlyArray<TableDef> = [
  {
    key: "B01",
    label: "B01",
    seats: 4,
    shape: "high-top",
    x: 90,
    y: 120,
    w: 110,
    h: 110,
    joinable: false,
    accessible: false,
    notes: "Fenêtre",
  },
  {
    key: "B02",
    label: "B02",
    seats: 4,
    shape: "high-top",
    x: 250,
    y: 120,
    w: 110,
    h: 110,
    joinable: false,
    accessible: false,
    notes: "Fenêtre",
  },
  {
    key: "B03",
    label: "B03",
    seats: 4,
    shape: "high-top",
    x: 90,
    y: 280,
    w: 110,
    h: 110,
    joinable: false,
    accessible: false,
    notes: "Près du bar",
  },
  {
    key: "B04",
    label: "B04",
    seats: 4,
    shape: "high-top",
    x: 250,
    y: 280,
    w: 110,
    h: 110,
    joinable: false,
    accessible: false,
    notes: "Près du bar",
  },
  {
    key: "B00",
    label: "Comptoir",
    seats: 8,
    shape: "bar",
    x: 460,
    y: 100,
    w: 260,
    h: 64,
    joinable: false,
    accessible: false,
    notes: "8 tabourets; walk-ins; comptoir",
  },
];

const PRIVE_TABLES: ReadonlyArray<TableDef> = [
  {
    key: "P01",
    label: "P01",
    seats: 8,
    shape: "rect",
    x: 160,
    y: 180,
    w: 240,
    h: 120,
    joinable: true,
    accessible: false,
    notes: "Salle privée",
  },
  {
    key: "P02",
    label: "P02",
    seats: 4,
    shape: "square",
    x: 460,
    y: 190,
    w: 130,
    h: 100,
    joinable: true,
    accessible: false,
    notes: "Salle privée",
  },
];

const TERRASSE_TABLES: ReadonlyArray<TableDef> = [
  {
    key: "PAT01",
    label: "PAT01",
    seats: 4,
    shape: "square",
    x: 100,
    y: 100,
    w: 96,
    h: 96,
    joinable: true,
    accessible: false,
    notes: "Côté rue",
  },
  {
    key: "PAT02",
    label: "PAT02",
    seats: 4,
    shape: "square",
    x: 240,
    y: 100,
    w: 96,
    h: 96,
    joinable: true,
    accessible: false,
    notes: "Côté rue",
  },
  {
    key: "PAT03",
    label: "PAT03",
    seats: 4,
    shape: "square",
    x: 380,
    y: 100,
    w: 96,
    h: 96,
    joinable: false,
    accessible: false,
    notes: "Côté plantation",
  },
  {
    key: "PAT04",
    label: "PAT04",
    seats: 4,
    shape: "square",
    x: 100,
    y: 280,
    w: 96,
    h: 96,
    joinable: false,
    accessible: false,
    notes: "Côté plantation",
  },
  {
    key: "PAT05",
    label: "PAT05",
    seats: 4,
    shape: "square",
    x: 240,
    y: 280,
    w: 96,
    h: 96,
    joinable: true,
    accessible: false,
    notes: "Cour arrière",
  },
  {
    key: "PAT06",
    label: "PAT06",
    seats: 4,
    shape: "square",
    x: 380,
    y: 280,
    w: 96,
    h: 96,
    joinable: true,
    accessible: false,
    notes: "Cour arrière",
  },
];

interface FloorDef {
  key: string;
  name: string;
  sections: ReadonlyArray<{ code: string; name: string; color: string }>;
  tables: ReadonlyArray<TableDef>;
  joins: ReadonlyArray<{ a: string; b: string }>;
}

const PUBLISHED_FLOORS: ReadonlyArray<FloorDef> = [
  {
    key: "salle",
    name: "Salle",
    sections: [
      { code: "A", name: "Façade", color: "amber" },
      { code: "B", name: "Arrière", color: "indigo" },
    ],
    tables: SALLE_TABLES,
    joins: [
      { a: "D02", b: "D03" },
      { a: "D07", b: "D08" },
      { a: "D10", b: "D11" },
    ],
  },
  {
    key: "bar",
    name: "Bar",
    sections: [{ code: "C", name: "Bar", color: "violet" }],
    tables: BAR_TABLES,
    joins: [],
  },
  {
    key: "prive",
    name: "Privé",
    sections: [{ code: "D", name: "Privé / volant", color: "stone" }],
    tables: PRIVE_TABLES,
    joins: [{ a: "P01", b: "P02" }],
  },
  {
    key: "terrasse",
    name: "Terrasse",
    sections: [{ code: "C", name: "Terrasse (saisonnier)", color: "moss" }],
    tables: TERRASSE_TABLES,
    joins: [
      { a: "PAT01", b: "PAT02" },
      { a: "PAT05", b: "PAT06" },
    ],
  },
];

export interface FloorTableSeed {
  id: string;
  label: string;
  seats: number;
  floorName: string;
  sectionCode: string;
  joinable: boolean;
}

export interface VenueConfig {
  floors: SeedRow[];
  sections: SeedRow[];
  tables: SeedRow[];
  tableJoins: SeedRow[];
  stations: SeedRow[];
  menus: SeedRow[];
  categories: SeedRow[];
  menuItems: SeedRow[];
  modifierGroups: SeedRow[];
  modifierOptions: SeedRow[];
  ingredients: SeedRow[];
  menuItemIngredients: SeedRow[];
  stationIds: Record<StationKey, string>;
  sectionIdByFloorCode: Record<string, string>;
  publishedTables: FloorTableSeed[];
  orderingItems: OrderingItem[];
}

export interface OrderingItem {
  id: string;
  nameFr: string;
  priceCents: number;
  costCents: number;
  course: string;
  stationName: string;
  pickWeight: number;
  modifierGroups: ReadonlyArray<{
    id: string;
    options: ReadonlyArray<{ id: string; priceDeltaCents: number }>;
  }>;
}

function floorPlanRows(
  prefix: string,
  tenantId: string,
  venueId: string,
): {
  floors: SeedRow[];
  sections: SeedRow[];
  tables: SeedRow[];
  tableJoins: SeedRow[];
  sectionIdByFloorCode: Record<string, string>;
  publishedTables: FloorTableSeed[];
} {
  const floors: SeedRow[] = [];
  const sections: SeedRow[] = [];
  const tables: SeedRow[] = [];
  const tableJoins: SeedRow[] = [];
  const sectionIdByFloorCode: Record<string, string> = {};
  const publishedTables: FloorTableSeed[] = [];
  const publishedAt = new Date("2027-01-10T15:00:00.000Z");

  const addFloorTables = (
    floorId: string,
    floorKey: string,
    variant: string,
    sectionsForFloor: ReadonlyArray<{ code: string; name: string; color: string }>,
    tableDefs: ReadonlyArray<TableDef>,
    joins: ReadonlyArray<{ a: string; b: string }>,
    includeInPublished: boolean,
    overrides: Record<string, { x?: number }> = {},
  ): void => {
    const sectionIds = new Map<string, string>();
    sectionsForFloor.forEach((sectionDef, index) => {
      const sectionId = `sec_${prefix}_${floorKey}_${variant}_${sectionDef.code}`;
      sectionIds.set(sectionDef.code, sectionId);
      sections.push([
        sectionId,
        tenantId,
        venueId,
        floorId,
        sectionDef.code,
        sectionDef.name,
        sectionDef.color,
        index + 1,
      ]);
      if (includeInPublished && variant === "v1") {
        sectionIdByFloorCode[`${floorKey}:${sectionDef.code}`] = sectionId;
      }
    });
    const tableIdByKey = new Map<string, string>();
    const tableSectionCodeByKey = new Map<string, string>();
    for (const tableDef of tableDefs) {
      const sectionCode =
        floorKey === "bar"
          ? "C"
          : floorKey === "prive"
            ? "D"
            : floorKey === "salle"
              ? Number(tableDef.key.slice(1)) <= 8
                ? "A"
                : "B"
              : "C";
      const sectionId = sectionIds.get(sectionCode) ?? (sectionIds.values().next().value as string);
      const override = overrides[tableDef.key];
      const x = override?.x ?? tableDef.x;
      const tableId = `tbl_${prefix}_${variant}_${tableDef.key}`;
      tableIdByKey.set(tableDef.key, tableId);
      tableSectionCodeByKey.set(tableDef.key, sectionCode);
      tables.push([
        tableId,
        tenantId,
        venueId,
        floorId,
        sectionId,
        tableDef.label,
        tableDef.seats,
        tableDef.shape,
        x,
        tableDef.y,
        tableDef.w,
        tableDef.h,
        0,
        tableDef.joinable,
        tableDef.accessible,
        "available",
        tableDef.notes,
      ]);
      if (includeInPublished) {
        publishedTables.push({
          id: tableId,
          label: tableDef.label,
          seats: tableDef.seats,
          floorName:
            floorKey === "salle"
              ? "Salle"
              : floorKey === "bar"
                ? "Bar"
                : floorKey === "prive"
                  ? "Privé"
                  : "Terrasse",
          sectionCode,
          joinable: tableDef.joinable,
        });
      }
    }
    for (const join of joins) {
      const tableAId = tableIdByKey.get(join.a);
      const tableBId = tableIdByKey.get(join.b);
      if (tableAId && tableBId) {
        tableJoins.push([
          `tjoin_${prefix}_${variant}_${join.a}_${join.b}`,
          tenantId,
          venueId,
          tableAId,
          tableBId,
          "horizontal",
        ]);
      }
    }
  };

  for (const floorDef of PUBLISHED_FLOORS) {
    const floorId = `flr_${prefix}_${floorDef.key}_v1`;
    floors.push([
      floorId,
      tenantId,
      venueId,
      floorDef.name,
      1200,
      800,
      1,
      "published",
      publishedAt,
    ]);
    addFloorTables(
      floorId,
      floorDef.key,
      "v1",
      floorDef.sections,
      floorDef.tables,
      floorDef.joins,
      true,
    );
  }

  // Salle v2 draft: D16 moved 40 px right (editor/test fixture).
  const draftFloorId = `flr_${prefix}_salle_v2_draft`;
  floors.push([draftFloorId, tenantId, venueId, "Salle", 1200, 800, 2, "draft", null]);
  addFloorTables(
    draftFloorId,
    "salle",
    "salle_v2_draft",
    PUBLISHED_FLOORS[0]?.sections ?? [],
    SALLE_TABLES,
    PUBLISHED_FLOORS[0]?.joins ?? [],
    false,
    { D16: { x: 890 } },
  );

  return { floors, sections, tables, tableJoins, sectionIdByFloorCode, publishedTables };
}

// ---------------------------------------------------------------------------
// Menu definitions (docs/maison-orme.md §3 / §9.3)
// ---------------------------------------------------------------------------

interface FoodDef {
  key: string;
  menu: "diner" | "brunch" | "boissons";
  category: string;
  nameFr: string;
  nameEn: string;
  priceCents: number;
  costCents: number;
  allergens: string[];
  station: StationKey;
  dietary?: string[];
  course: "starter" | "main" | "dessert";
  pickWeight: number;
}

const FOOD_ITEMS: ReadonlyArray<FoodDef> = [
  {
    key: "huitres",
    menu: "diner",
    category: "entrees",
    nameFr: "Huîtres de l'Île (6)",
    nameEn: "Island oysters (6)",
    priceCents: 2400,
    costCents: 700,
    allergens: ["molluscs"],
    station: "garde-manger",
    dietary: ["gluten_free"],
    course: "starter",
    pickWeight: 2,
  },
  {
    key: "tartare",
    menu: "diner",
    category: "entrees",
    nameFr: "Tartare de bœuf",
    nameEn: "Beef tartare",
    priceCents: 2100,
    costCents: 500,
    allergens: ["eggs", "mustard"],
    station: "garde-manger",
    course: "starter",
    pickWeight: 2,
  },
  {
    key: "betterave",
    menu: "diner",
    category: "entrees",
    nameFr: "Betterave et chèvre",
    nameEn: "Beet and goat cheese",
    priceCents: 1700,
    costCents: 500,
    allergens: ["milk"],
    station: "garde-manger",
    dietary: ["vegetarian", "gluten_free"],
    course: "starter",
    pickWeight: 2,
  },
  {
    key: "croquettes",
    menu: "diner",
    category: "entrees",
    nameFr: "Croquettes de morue",
    nameEn: "Cod croquettes",
    priceCents: 1600,
    costCents: 450,
    allergens: ["fish", "wheat", "eggs"],
    station: "chaud",
    course: "starter",
    pickWeight: 2,
  },
  {
    key: "soupe",
    menu: "diner",
    category: "entrees",
    nameFr: "Soupe du jour",
    nameEn: "Soup of the day",
    priceCents: 1200,
    costCents: 400,
    allergens: ["varies"],
    station: "chaud",
    course: "starter",
    pickWeight: 2,
  },
  {
    key: "salade_saison",
    menu: "diner",
    category: "entrees",
    nameFr: "Salade de saison",
    nameEn: "Seasonal salad",
    priceCents: 1500,
    costCents: 420,
    allergens: ["sulphites"],
    station: "garde-manger",
    dietary: ["vegan", "gluten_free"],
    course: "starter",
    pickWeight: 2,
  },
  {
    key: "pain",
    menu: "diner",
    category: "entrees",
    nameFr: "Pain au levain et beurre de culture",
    nameEn: "Sourdough and cultured butter",
    priceCents: 800,
    costCents: 150,
    allergens: ["wheat", "milk"],
    station: "garde-manger",
    dietary: ["vegetarian"],
    course: "starter",
    pickWeight: 2,
  },
  {
    key: "terrine",
    menu: "diner",
    category: "entrees",
    nameFr: "Terrine de campagne",
    nameEn: "Country terrine",
    priceCents: 1600,
    costCents: 420,
    allergens: ["wheat", "sulphites"],
    station: "garde-manger",
    course: "starter",
    pickWeight: 2,
  },
  {
    key: "saumon",
    menu: "diner",
    category: "plats",
    nameFr: "Saumon grillé",
    nameEn: "Grilled salmon",
    priceCents: 3400,
    costCents: 1100,
    allergens: ["fish"],
    station: "grill",
    dietary: ["gluten_free"],
    course: "main",
    pickWeight: 20,
  },
  {
    key: "poulet",
    menu: "diner",
    category: "plats",
    nameFr: "Poulet rôti",
    nameEn: "Roast chicken",
    priceCents: 3200,
    costCents: 900,
    allergens: ["milk"],
    station: "grill",
    course: "main",
    pickWeight: 16,
  },
  {
    key: "boeuf",
    menu: "diner",
    category: "plats",
    nameFr: "Bœuf braisé",
    nameEn: "Braised beef",
    priceCents: 3600,
    costCents: 1300,
    allergens: ["celery", "sulphites"],
    station: "grill",
    course: "main",
    pickWeight: 12,
  },
  {
    key: "burger",
    menu: "diner",
    category: "plats",
    nameFr: "Burger Maison Orme",
    nameEn: "Maison Orme burger",
    priceCents: 2400,
    costCents: 650,
    allergens: ["wheat", "eggs", "milk", "sesame"],
    station: "grill",
    course: "main",
    pickWeight: 18,
  },
  {
    key: "risotto",
    menu: "diner",
    category: "plats",
    nameFr: "Risotto aux champignons",
    nameEn: "Mushroom risotto",
    priceCents: 2800,
    costCents: 700,
    allergens: ["milk"],
    station: "chaud",
    dietary: ["vegetarian", "gluten_free"],
    course: "main",
    pickWeight: 9,
  },
  {
    key: "pates",
    menu: "diner",
    category: "plats",
    nameFr: "Pâtes fraîches",
    nameEn: "Fresh pasta",
    priceCents: 2700,
    costCents: 600,
    allergens: ["wheat", "eggs", "milk"],
    station: "chaud",
    dietary: ["vegetarian"],
    course: "main",
    pickWeight: 8,
  },
  {
    key: "canard",
    menu: "diner",
    category: "plats",
    nameFr: "Canard confit",
    nameEn: "Duck confit",
    priceCents: 3500,
    costCents: 1150,
    allergens: ["sulphites"],
    station: "grill",
    course: "main",
    pickWeight: 7,
  },
  {
    key: "truite",
    menu: "diner",
    category: "plats",
    nameFr: "Truite meunière",
    nameEn: "Trout meunière",
    priceCents: 3300,
    costCents: 1050,
    allergens: ["fish", "wheat", "milk"],
    station: "grill",
    course: "main",
    pickWeight: 4,
  },
  {
    key: "agneau",
    menu: "diner",
    category: "plats",
    nameFr: "Épaule d'agneau",
    nameEn: "Lamb shoulder",
    priceCents: 3800,
    costCents: 1400,
    allergens: [],
    station: "grill",
    dietary: ["gluten_free"],
    course: "main",
    pickWeight: 3,
  },
  {
    key: "curry",
    menu: "diner",
    category: "plats",
    nameFr: "Curry de légumes",
    nameEn: "Vegetable curry",
    priceCents: 2600,
    costCents: 600,
    allergens: ["mustard", "sulphites"],
    station: "chaud",
    dietary: ["vegan", "gluten_free"],
    course: "main",
    pickWeight: 3,
  },
  {
    key: "boudin",
    menu: "diner",
    category: "plats",
    nameFr: "Boudin noir",
    nameEn: "Blood sausage",
    priceCents: 2900,
    costCents: 850,
    allergens: ["wheat", "eggs", "milk"],
    station: "grill",
    course: "main",
    pickWeight: 1,
  },
  {
    key: "flan",
    menu: "diner",
    category: "plats",
    nameFr: "Flétan du Groenland",
    nameEn: "Greenland halibut",
    priceCents: 3900,
    costCents: 1500,
    allergens: ["fish"],
    station: "grill",
    dietary: ["gluten_free"],
    course: "main",
    pickWeight: 1,
  },
  {
    key: "tarte_sucre",
    menu: "diner",
    category: "desserts",
    nameFr: "Tarte au sucre",
    nameEn: "Sugar pie",
    priceCents: 1200,
    costCents: 450,
    allergens: ["wheat", "milk", "eggs"],
    station: "patisserie",
    dietary: ["vegetarian"],
    course: "dessert",
    pickWeight: 0.6,
  },
  {
    key: "creme_brulee",
    menu: "diner",
    category: "desserts",
    nameFr: "Crème brûlée",
    nameEn: "Crème brûlée",
    priceCents: 1100,
    costCents: 320,
    allergens: ["milk", "eggs"],
    station: "patisserie",
    dietary: ["vegetarian", "gluten_free"],
    course: "dessert",
    pickWeight: 2.7,
  },
  {
    key: "gateau_chocolat",
    menu: "diner",
    category: "desserts",
    nameFr: "Gâteau au chocolat",
    nameEn: "Chocolate cake",
    priceCents: 1300,
    costCents: 400,
    allergens: ["wheat", "eggs", "milk", "sulphites"],
    station: "patisserie",
    dietary: ["vegetarian"],
    course: "dessert",
    pickWeight: 2.2,
  },
  {
    key: "sorbet",
    menu: "diner",
    category: "desserts",
    nameFr: "Sorbet du jour",
    nameEn: "Sorbet of the day",
    priceCents: 900,
    costCents: 200,
    allergens: ["varies"],
    station: "patisserie",
    dietary: ["vegan", "gluten_free"],
    course: "dessert",
    pickWeight: 1.2,
  },
  {
    key: "pudding",
    menu: "diner",
    category: "desserts",
    nameFr: "Pudding chômeur",
    nameEn: "Pudding chômeur",
    priceCents: 1200,
    costCents: 380,
    allergens: ["wheat", "milk", "eggs"],
    station: "patisserie",
    dietary: ["vegetarian"],
    course: "dessert",
    pickWeight: 1.9,
  },
  {
    key: "fromages",
    menu: "diner",
    category: "desserts",
    nameFr: "Assiette de fromages",
    nameEn: "Cheese plate",
    priceCents: 1600,
    costCents: 650,
    allergens: ["milk"],
    station: "patisserie",
    dietary: ["vegetarian", "gluten_free"],
    course: "dessert",
    pickWeight: 1.4,
  },
  {
    key: "oeufs_benedictine",
    menu: "brunch",
    category: "brunch",
    nameFr: "Œufs bénédictine",
    nameEn: "Eggs Benedict",
    priceCents: 1900,
    costCents: 550,
    allergens: ["eggs", "wheat", "milk", "sulphites"],
    station: "chaud",
    dietary: ["vegetarian"],
    course: "main",
    pickWeight: 2,
  },
  {
    key: "pancakes",
    menu: "brunch",
    category: "brunch",
    nameFr: "Pancakes au babeurre",
    nameEn: "Buttermilk pancakes",
    priceCents: 1600,
    costCents: 400,
    allergens: ["wheat", "eggs", "milk"],
    station: "chaud",
    dietary: ["vegetarian"],
    course: "main",
    pickWeight: 1.6,
  },
  {
    key: "roties_avocat",
    menu: "brunch",
    category: "brunch",
    nameFr: "Rôties à l'avocat",
    nameEn: "Avocado toast",
    priceCents: 1700,
    costCents: 500,
    allergens: ["wheat", "sesame"],
    station: "chaud",
    dietary: ["vegan"],
    course: "main",
    pickWeight: 1.2,
  },
  {
    key: "omelette",
    menu: "brunch",
    category: "brunch",
    nameFr: "Omelette du marché",
    nameEn: "Market omelette",
    priceCents: 1800,
    costCents: 520,
    allergens: ["eggs", "milk"],
    station: "chaud",
    dietary: ["vegetarian", "gluten_free"],
    course: "main",
    pickWeight: 2.2,
  },
  {
    key: "pain_perdu",
    menu: "brunch",
    category: "brunch",
    nameFr: "Pain perdu",
    nameEn: "French toast",
    priceCents: 1700,
    costCents: 450,
    allergens: ["wheat", "eggs", "milk"],
    station: "chaud",
    dietary: ["vegetarian"],
    course: "main",
    pickWeight: 1.6,
  },
  {
    key: "assiette_brunch",
    menu: "brunch",
    category: "brunch",
    nameFr: "Assiette brunch",
    nameEn: "Brunch plate",
    priceCents: 2200,
    costCents: 700,
    allergens: ["eggs", "wheat", "milk", "sulphites"],
    station: "chaud",
    course: "main",
    pickWeight: 1.4,
  },
  {
    key: "frites",
    menu: "boissons",
    category: "snacks",
    nameFr: "Frites maison",
    nameEn: "House fries",
    priceCents: 900,
    costCents: 200,
    allergens: ["sulphites"],
    station: "chaud",
    dietary: ["vegan", "gluten_free"],
    course: "main",
    pickWeight: 1.2,
  },
  {
    key: "olives",
    menu: "boissons",
    category: "snacks",
    nameFr: "Olives marinées",
    nameEn: "Marinated olives",
    priceCents: 600,
    costCents: 150,
    allergens: ["sulphites"],
    station: "garde-manger",
    dietary: ["vegan", "gluten_free"],
    course: "main",
    pickWeight: 1.2,
  },
  {
    key: "amandes",
    menu: "boissons",
    category: "snacks",
    nameFr: "Amandes fumées",
    nameEn: "Smoked almonds",
    priceCents: 700,
    costCents: 200,
    allergens: ["tree_nuts"],
    station: "garde-manger",
    dietary: ["vegan", "gluten_free"],
    course: "main",
    pickWeight: 1.2,
  },
  {
    key: "croustilles",
    menu: "boissons",
    category: "snacks",
    nameFr: "Croustilles de betterave",
    nameEn: "Beet chips",
    priceCents: 800,
    costCents: 220,
    allergens: [],
    station: "garde-manger",
    dietary: ["vegan", "gluten_free"],
    course: "main",
    pickWeight: 1.2,
  },
  {
    key: "charcuterie",
    menu: "boissons",
    category: "snacks",
    nameFr: "Planche de charcuteries",
    nameEn: "Charcuterie board",
    priceCents: 2400,
    costCents: 800,
    allergens: ["sulphites", "mustard", "milk"],
    station: "garde-manger",
    course: "main",
    pickWeight: 1.2,
  },
  {
    key: "plateau_fromages",
    menu: "boissons",
    category: "snacks",
    nameFr: "Planche de fromages",
    nameEn: "Cheese board",
    priceCents: 2200,
    costCents: 850,
    allergens: ["milk"],
    station: "garde-manger",
    dietary: ["vegetarian", "gluten_free"],
    course: "main",
    pickWeight: 1.2,
  },
  {
    key: "cesar",
    menu: "boissons",
    category: "snacks",
    nameFr: "Salade César",
    nameEn: "Caesar salad",
    priceCents: 1800,
    costCents: 480,
    allergens: ["fish", "eggs", "milk", "wheat"],
    station: "garde-manger",
    course: "main",
    pickWeight: 1.2,
  },
  {
    key: "rillettes",
    menu: "boissons",
    category: "snacks",
    nameFr: "Rillettes de canard",
    nameEn: "Duck rillettes",
    priceCents: 1500,
    costCents: 420,
    allergens: ["wheat", "sulphites"],
    station: "garde-manger",
    course: "main",
    pickWeight: 1.2,
  },
];

// ---------------------------------------------------------------------------
// Ingredient catalog + recipe dependencies (STEP-018 ingredient-level 86)
// ---------------------------------------------------------------------------

export interface IngredientDef {
  key: string;
  nameFr: string;
  nameEn: string;
}

export const INGREDIENT_DEFINITIONS: ReadonlyArray<IngredientDef> = [
  { key: "boeuf_braise", nameFr: "Bœuf braisé", nameEn: "Braised beef" },
  { key: "boeuf", nameFr: "Bœuf", nameEn: "Beef" },
  { key: "fromage", nameFr: "Fromage", nameEn: "Cheese" },
  { key: "creme", nameFr: "Crème", nameEn: "Cream" },
  { key: "oeuf", nameFr: "Œuf", nameEn: "Egg" },
  { key: "farine", nameFr: "Farine", nameEn: "Flour" },
  { key: "pomme_de_terre", nameFr: "Pommes de terre", nameEn: "Potatoes" },
  { key: "saumon", nameFr: "Saumon", nameEn: "Salmon" },
  { key: "poulet", nameFr: "Poulet", nameEn: "Chicken" },
  { key: "canard", nameFr: "Canard", nameEn: "Duck" },
  { key: "agneau", nameFr: "Agneau", nameEn: "Lamb" },
  { key: "poisson", nameFr: "Poisson blanc", nameEn: "White fish" },
  { key: "fruits_de_mer", nameFr: "Fruits de mer", nameEn: "Seafood" },
  { key: "porc", nameFr: "Porc", nameEn: "Pork" },
  { key: "chocolat", nameFr: "Chocolat", nameEn: "Chocolate" },
  { key: "vanille", nameFr: "Vanille", nameEn: "Vanilla" },
  { key: "sucre", nameFr: "Sucre", nameEn: "Sugar" },
  { key: "sirop_erable", nameFr: "Sirop d'érable", nameEn: "Maple syrup" },
  { key: "pain", nameFr: "Pain", nameEn: "Bread" },
  { key: "champignon", nameFr: "Champignons", nameEn: "Mushrooms" },
  { key: "tomate", nameFr: "Tomate", nameEn: "Tomato" },
  { key: "laitue", nameFr: "Laitue", nameEn: "Lettuce" },
  { key: "avocat", nameFr: "Avocat", nameEn: "Avocado" },
  { key: "betterave", nameFr: "Betterave", nameEn: "Beet" },
  { key: "legumes", nameFr: "Légumes", nameEn: "Vegetables" },
  { key: "fruits", nameFr: "Fruits", nameEn: "Fruit" },
  { key: "riz", nameFr: "Riz", nameEn: "Rice" },
  { key: "moutarde", nameFr: "Moutarde", nameEn: "Mustard" },
  { key: "epices", nameFr: "Épices", nameEn: "Spices" },
  { key: "olives", nameFr: "Olives", nameEn: "Olives" },
  { key: "amandes", nameFr: "Amandes", nameEn: "Almonds" },
];

/** Recipe dependency map keyed by food item key (seed config item keys). */
export const RECIPES_BY_ITEM: Readonly<Record<string, ReadonlyArray<string>>> = {
  huitres: ["fruits_de_mer"],
  tartare: ["boeuf", "oeuf", "moutarde"],
  betterave: ["betterave", "fromage"],
  croquettes: ["poisson", "pomme_de_terre", "oeuf", "farine"],
  soupe: ["legumes"],
  salade_saison: ["laitue", "legumes"],
  pain: ["pain"],
  terrine: ["porc", "pain", "moutarde"],
  saumon: ["saumon", "legumes"],
  poulet: ["poulet", "creme"],
  boeuf: ["boeuf_braise", "legumes"],
  burger: ["boeuf", "pain", "fromage", "oeuf", "laitue", "tomate"],
  risotto: ["riz", "champignon", "fromage", "creme"],
  pates: ["boeuf_braise", "farine", "oeuf", "creme", "fromage"],
  canard: ["canard"],
  truite: ["poisson", "farine", "creme"],
  agneau: ["agneau", "legumes"],
  curry: ["legumes", "epices", "riz"],
  boudin: ["porc", "oeuf", "creme"],
  flan: ["poisson", "creme"],
  tarte_sucre: ["farine", "sucre", "oeuf", "creme"],
  creme_brulee: ["creme", "oeuf", "vanille", "sucre"],
  gateau_chocolat: ["chocolat", "farine", "oeuf", "sucre", "creme"],
  sorbet: ["fruits", "sucre"],
  pudding: ["pain", "creme", "sucre", "sirop_erable"],
  fromages: ["fromage"],
  oeufs_benedictine: ["oeuf", "pain", "porc", "creme"],
  pancakes: ["farine", "oeuf", "creme", "sirop_erable"],
  roties_avocat: ["pain", "avocat", "oeuf"],
  omelette: ["oeuf", "fromage", "legumes"],
  pain_perdu: ["pain", "oeuf", "creme", "sirop_erable"],
  assiette_brunch: ["oeuf", "pain", "porc", "legumes"],
  frites: ["pomme_de_terre"],
  olives: ["olives"],
  amandes: ["amandes"],
  croustilles: ["betterave"],
  charcuterie: ["porc", "pain"],
  plateau_fromages: ["fromage"],
  cesar: ["laitue", "fromage", "pain", "oeuf", "poisson"],
  rillettes: ["canard", "pain"],
};

interface DrinkDef {
  key: string;
  nameFr: string;
  nameEn: string;
  priceCents: number;
  costCents: number;
}

const COCKTAILS: ReadonlyArray<DrinkDef> = [
  {
    key: "cocktail_orme_spritz",
    nameFr: "Orme Spritz",
    nameEn: "Orme Spritz",
    priceCents: 1600,
    costCents: 420,
  },
  {
    key: "cocktail_vieux_carre",
    nameFr: "Vieux Carré",
    nameEn: "Vieux Carré",
    priceCents: 1700,
    costCents: 510,
  },
  {
    key: "cocktail_negroni",
    nameFr: "Negroni de la Maison",
    nameEn: "House Negroni",
    priceCents: 1600,
    costCents: 450,
  },
  {
    key: "cocktail_erable",
    nameFr: "Érable vieilli",
    nameEn: "Aged Maple",
    priceCents: 1800,
    costCents: 540,
  },
  {
    key: "cocktail_pisco_sour",
    nameFr: "Pisco Sour",
    nameEn: "Pisco Sour",
    priceCents: 1500,
    costCents: 400,
  },
  {
    key: "cocktail_espresso_martini",
    nameFr: "Espresso Martini",
    nameEn: "Espresso Martini",
    priceCents: 1600,
    costCents: 430,
  },
  {
    key: "cocktail_gin_tonic",
    nameFr: "Gin Tonic du Plateau",
    nameEn: "Plateau Gin & Tonic",
    priceCents: 1500,
    costCents: 360,
  },
  {
    key: "cocktail_limonade_sureau",
    nameFr: "Limonade au sureau",
    nameEn: "Elderflower Lemonade",
    priceCents: 800,
    costCents: 140,
  },
  {
    key: "cocktail_bloody_caesar",
    nameFr: "Bloody Caesar",
    nameEn: "Bloody Caesar",
    priceCents: 1500,
    costCents: 420,
  },
  {
    key: "cocktail_spritz_sans_alcool",
    nameFr: "Spritz sans alcool",
    nameEn: "Zero-proof Spritz",
    priceCents: 900,
    costCents: 160,
  },
];

const BEERS_AND_NA: ReadonlyArray<DrinkDef> = [
  {
    key: "biere_boreale_rousse",
    nameFr: "Boréale rousse (pinte)",
    nameEn: "Boréale amber (pint)",
    priceCents: 900,
    costCents: 280,
  },
  {
    key: "biere_micro_rotation",
    nameFr: "Microbrasserie locale (rotation)",
    nameEn: "Local craft (rotating)",
    priceCents: 1000,
    costCents: 320,
  },
  {
    key: "cidre_glace",
    nameFr: "Cidre de glace (2 oz)",
    nameEn: "Ice cider (2 oz)",
    priceCents: 900,
    costCents: 260,
  },
  {
    key: "cidre_petillant",
    nameFr: "Cidre pétillant",
    nameEn: "Sparkling cider",
    priceCents: 1100,
    costCents: 340,
  },
  {
    key: "biere_lager_importee",
    nameFr: "Lager importée",
    nameEn: "Imported lager",
    priceCents: 800,
    costCents: 220,
  },
  {
    key: "kombucha_locale",
    nameFr: "Kombucha locale",
    nameEn: "Local kombucha",
    priceCents: 700,
    costCents: 200,
  },
  {
    key: "eau_petillante",
    nameFr: "Eau pétillante",
    nameEn: "Sparkling water",
    priceCents: 500,
    costCents: 80,
  },
  {
    key: "cafe_filtre",
    nameFr: "Café filtre",
    nameEn: "Filter coffee",
    priceCents: 400,
    costCents: 60,
  },
];

interface ModifierOptionDef {
  key: string;
  nameFr: string;
  nameEn: string;
  priceDeltaCents: number;
  allergens?: string[];
}

interface ModifierGroupDef {
  key: string;
  nameFr: string;
  nameEn: string;
  min: number;
  max: number | null;
  required: boolean;
  options: ReadonlyArray<ModifierOptionDef>;
}

const MODIFIER_GROUPS_BY_ITEM: Record<string, ReadonlyArray<ModifierGroupDef>> = {
  burger: [
    {
      key: "cuisson",
      nameFr: "Cuisson",
      nameEn: "Doneness",
      min: 1,
      max: 1,
      required: true,
      options: [
        { key: "saignant", nameFr: "Saignant", nameEn: "Rare", priceDeltaCents: 0 },
        { key: "a_point", nameFr: "À point", nameEn: "Medium", priceDeltaCents: 0 },
        { key: "bien_cuit", nameFr: "Bien cuit", nameEn: "Well done", priceDeltaCents: 0 },
      ],
    },
    {
      key: "ajouts",
      nameFr: "Ajouts",
      nameEn: "Add-ons",
      min: 0,
      max: 2,
      required: false,
      options: [
        {
          key: "bacon",
          nameFr: "Bacon",
          nameEn: "Bacon",
          priceDeltaCents: 300,
          allergens: ["sulphites"],
        },
        {
          key: "cheddar",
          nameFr: "Cheddar vieilli",
          nameEn: "Aged cheddar",
          priceDeltaCents: 200,
          allergens: ["milk"],
        },
        { key: "oeuf", nameFr: "Œuf", nameEn: "Egg", priceDeltaCents: 200, allergens: ["eggs"] },
        { key: "champignons", nameFr: "Champignons", nameEn: "Mushrooms", priceDeltaCents: 200 },
      ],
    },
    {
      key: "retraits",
      nameFr: "Retraits",
      nameEn: "Removals",
      min: 0,
      max: 4,
      required: false,
      options: [
        { key: "sans_oignon", nameFr: "Sans oignon", nameEn: "No onion", priceDeltaCents: 0 },
        {
          key: "sans_cornichon",
          nameFr: "Sans cornichon",
          nameEn: "No pickle",
          priceDeltaCents: 0,
        },
        { key: "sans_sauce", nameFr: "Sans sauce", nameEn: "No sauce", priceDeltaCents: 0 },
      ],
    },
  ],
  pates: [
    {
      key: "sauce",
      nameFr: "Sauce",
      nameEn: "Sauce",
      min: 1,
      max: 1,
      required: true,
      options: [
        {
          key: "beurre_sauge",
          nameFr: "Beurre et sauge",
          nameEn: "Butter and sage",
          priceDeltaCents: 0,
          allergens: ["milk"],
        },
        {
          key: "tomate_basilic",
          nameFr: "Tomate et basilic",
          nameEn: "Tomato and basil",
          priceDeltaCents: 0,
        },
        {
          key: "creme_parmesan",
          nameFr: "Crème et parmesan",
          nameEn: "Cream and parmesan",
          priceDeltaCents: 200,
          allergens: ["milk"],
        },
      ],
    },
    {
      key: "proteine",
      nameFr: "Protéine",
      nameEn: "Protein",
      min: 0,
      max: 1,
      required: false,
      options: [
        { key: "poulet", nameFr: "Poulet", nameEn: "Chicken", priceDeltaCents: 500 },
        {
          key: "crevettes",
          nameFr: "Crevettes",
          nameEn: "Shrimp",
          priceDeltaCents: 800,
          allergens: ["crustaceans"],
        },
      ],
    },
  ],
  saumon: [
    {
      key: "cuisson",
      nameFr: "Cuisson",
      nameEn: "Doneness",
      min: 1,
      max: 1,
      required: true,
      options: [
        { key: "mi_cuit", nameFr: "Mi-cuit", nameEn: "Medium rare", priceDeltaCents: 0 },
        { key: "a_point", nameFr: "À point", nameEn: "Medium", priceDeltaCents: 0 },
        { key: "bien_cuit", nameFr: "Bien cuit", nameEn: "Well done", priceDeltaCents: 0 },
      ],
    },
    {
      key: "note",
      nameFr: "Note",
      nameEn: "Note",
      min: 0,
      max: null,
      required: false,
      options: [
        {
          key: "texte_libre",
          nameFr: "Texte libre (120 caractères)",
          nameEn: "Free text (120 characters)",
          priceDeltaCents: 0,
        },
      ],
    },
  ],
  boeuf: [
    {
      key: "cuisson",
      nameFr: "Cuisson",
      nameEn: "Doneness",
      min: 1,
      max: 1,
      required: true,
      options: [
        { key: "bleu", nameFr: "Bleu", nameEn: "Blue", priceDeltaCents: 0 },
        { key: "saignant", nameFr: "Saignant", nameEn: "Rare", priceDeltaCents: 0 },
        { key: "a_point", nameFr: "À point", nameEn: "Medium", priceDeltaCents: 0 },
        { key: "bien_cuit", nameFr: "Bien cuit", nameEn: "Well done", priceDeltaCents: 0 },
      ],
    },
  ],
  cesar: [
    {
      key: "proteine",
      nameFr: "Protéine",
      nameEn: "Protein",
      min: 0,
      max: 1,
      required: false,
      options: [
        { key: "poulet", nameFr: "Poulet", nameEn: "Chicken", priceDeltaCents: 500 },
        {
          key: "saumon",
          nameFr: "Saumon",
          nameEn: "Salmon",
          priceDeltaCents: 800,
          allergens: ["fish"],
        },
      ],
    },
  ],
  cafe_filtre: [
    {
      key: "lait",
      nameFr: "Lait",
      nameEn: "Milk",
      min: 0,
      max: 1,
      required: false,
      options: [
        { key: "aucun", nameFr: "Aucun", nameEn: "None", priceDeltaCents: 0 },
        { key: "lait", nameFr: "Lait", nameEn: "Milk", priceDeltaCents: 0, allergens: ["milk"] },
        { key: "creme", nameFr: "Crème", nameEn: "Cream", priceDeltaCents: 0, allergens: ["milk"] },
        {
          key: "avoine",
          nameFr: "Avoine",
          nameEn: "Oat",
          priceDeltaCents: 75,
          allergens: ["wheat"],
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// 80-label wine list generation (docs/maison-orme.md §3.5)
// ---------------------------------------------------------------------------

export interface WineLabel {
  key: string;
  nameFr: string;
  nameEn: string;
  producer: string;
  vintage: number;
  region: string;
  appellation: string;
  type: "red" | "white" | "sparkling" | "rosé" | "orange";
  byGlass: boolean;
  glassDefault: boolean;
  glassPriceCents: number | null;
  bottlePriceCents: number;
  glassCostCents: number | null;
  bottleCostCents: number;
  natural: boolean;
  tastingNoteFr: string;
  tastingNoteEn: string;
}

const WINE_TYPE_COUNTS: Record<WineLabel["type"], number> = {
  red: 38,
  white: 26,
  sparkling: 10,
  rosé: 4,
  orange: 2,
};

const WINE_REGION_COUNTS: ReadonlyArray<[string, number]> = [
  ["Québec", 8],
  ["France", 28],
  ["Italie", 14],
  ["Espagne", 6],
  ["Canada (ON/BC)", 6],
];

const REGION_APPELLATIONS: Record<string, Record<WineLabel["type"], string[]>> = {
  Québec: {
    red: ["Pinot Noir du Bic", "Maréchal Foch", "Frontenac"],
    white: ["Seyval Blanc", "Vidal", "Chardonnay"],
    sparkling: ["Mousseux du Québec"],
    rosé: ["Rosé des Îles"],
    orange: ["Orange du Bic"],
  },
  France: {
    red: ["Bourgogne Pinot Noir", "Côtes du Rhône", "Pic Saint-Loup", "Chinon", "Médoc"],
    white: ["Chablis", "Sancerre", "Muscadet", "Alsace Riesling", "Chardonnay"],
    sparkling: ["Crémant de Bourgogne", "Champagne Brut", "Vouvray Pétillant"],
    rosé: ["Côtes de Provence", "Tavel"],
    orange: ["Vin de macération du Languedoc"],
  },
  Italie: {
    red: ["Chianti Classico", "Barolo", "Montepulciano", "Nero d'Avola"],
    white: ["Pinot Grigio", "Vermentino", "Gavi", "Friulano"],
    sparkling: ["Prosecco", "Franciacorta"],
    rosé: ["Cerasuolo d'Abruzzo"],
    orange: ["Ramato del Friuli"],
  },
  Espagne: {
    red: ["Rioja Reserva", "Ribera del Duero", "Priorat"],
    white: ["Albariño", "Verdejo"],
    sparkling: ["Cava Brut"],
    rosé: ["Rosado de Navarra"],
    orange: ["Orange de Catalunya"],
  },
  "Canada (ON/BC)": {
    red: ["Pinot Noir de Niagara", "Merlot de la Okanagan"],
    white: ["Chardonnay de Niagara", "Riesling de la Okanagan"],
    sparkling: ["Mousseux de la Okanagan"],
    rosé: ["Rosé de Niagara"],
    orange: ["Skin-contact de l'Ontario"],
  },
};

const PRODUCERS = [
  "Maison Lenoir",
  "Domaine des Roches",
  "Clos du Vieux Pont",
  "Domaine Faivre",
  "Mas des Lavandes",
  "Vignoble du Bic",
  "Domaine de l'Orme",
  "Cave des Trois Rivières",
  "Tenuta Collina",
  "Bodega Sierra Alta",
  "Niagara Bench Cellars",
  "Okanagan Ridge",
];

const WINE_NAMES: Record<WineLabel["type"], string[]> = {
  red: ["Cuvée Rouge", "Vieilles Vignes", "Réserve", "Les Galets", "Coteaux", "Tradition"],
  white: ["Cuvée Blanche", "Les Charmes", "Clos Blanc", "Vieilles Vignes", "Réserve", "Brise"],
  sparkling: ["Brut", "Blanc de Blancs", "Rosé Brut", "Pétillant Nature", "Cuvée Prestige"],
  rosé: ["Rosé d'Été", "Soleil", "Saignée", "Les Terrasses"],
  orange: ["Macération", "Peau de Raisin", "Ambre", "Infusion"],
};

const TASTING_NOTES_FR = [
  "Fruits rouges frais, tanins souples, finale épicée.",
  "Agrumes et fleurs blanches, belle tension minérale.",
  "Bouquet de pêche et de miel, bouche ronde et vive.",
  "Notes de cerise noire et de poivre, structure élégante.",
  "Croquant et salin, idéal avec les fruits de mer.",
  "Soie et épices douces, longue finale boisée.",
  "Bulles fines, pomme fraîche et brioche légère.",
  "Éclat de framboise, acidité vive et finale nette.",
];

const TASTING_NOTES_EN = [
  "Fresh red fruit, supple tannins, spicy finish.",
  "Citrus and white flowers, bright mineral tension.",
  "Peach and honey bouquet, round and lively palate.",
  "Black cherry and pepper notes, elegant structure.",
  "Crunchy and saline, ideal with seafood.",
  "Silk and soft spice, long oaky finish.",
  "Fine bubbles, fresh apple and light brioche.",
  "Bright raspberry, lively acidity and clean finish.",
];

export function generateWineLabels(
  rng: SeededRandom = new SeededRandom(`${MAISON_ORME_RNG_SEED}:wines`),
): WineLabel[] {
  const types: WineLabel["type"][] = [];
  for (const [type, count] of Object.entries(WINE_TYPE_COUNTS) as Array<
    [WineLabel["type"], number]
  >) {
    for (let index = 0; index < count; index += 1) {
      types.push(type);
    }
  }

  const regions: string[] = [];
  for (const [region, count] of WINE_REGION_COUNTS) {
    for (let index = 0; index < count; index += 1) {
      regions.push(region);
    }
  }
  // 62 explicit regional labels + 18 natural/low-intervention labels spread across regions.
  const extraRegions = ["France", "Italie", "Québec", "Espagne", "Canada (ON/BC)"];
  for (let index = 0; index < 18; index += 1) {
    regions.push(extraRegions[index % extraRegions.length] as string);
  }

  const fixedDefaults: ReadonlyArray<WineLabel> = [
    {
      key: "vin_01",
      nameFr: "Crémant de Bourgogne Brut",
      nameEn: "Crémant de Bourgogne Brut",
      producer: "Maison Lenoir",
      vintage: 2021,
      region: "France",
      appellation: "Crémant de Bourgogne",
      type: "sparkling",
      byGlass: true,
      glassDefault: true,
      glassPriceCents: 1400,
      bottlePriceCents: 6200,
      glassCostCents: 422,
      bottleCostCents: 2108,
      natural: false,
      tastingNoteFr: "Bulles fines, pomme fraîche et brioche légère.",
      tastingNoteEn: "Fine bubbles, fresh apple and light brioche.",
    },
    {
      key: "vin_02",
      nameFr: "Chablis",
      nameEn: "Chablis",
      producer: "Domaine des Roches",
      vintage: 2022,
      region: "France",
      appellation: "Chablis",
      type: "white",
      byGlass: true,
      glassDefault: true,
      glassPriceCents: 1800,
      bottlePriceCents: 7800,
      glassCostCents: 515,
      bottleCostCents: 2574,
      natural: false,
      tastingNoteFr: "Agrumes et fleurs blanches, belle tension minérale.",
      tastingNoteEn: "Citrus and white flowers, bright mineral tension.",
    },
    {
      key: "vin_03",
      nameFr: "Sancerre du Vieux Pont",
      nameEn: "Sancerre du Vieux Pont",
      producer: "Clos du Vieux Pont",
      vintage: 2023,
      region: "France",
      appellation: "Sancerre",
      type: "white",
      byGlass: true,
      glassDefault: true,
      glassPriceCents: 1700,
      bottlePriceCents: 7200,
      glassCostCents: 480,
      bottleCostCents: 2400,
      natural: false,
      tastingNoteFr: "Sauvignon vif, citron et herbe coupée, finale saline.",
      tastingNoteEn: "Crisp sauvignon, lemon and cut grass, saline finish.",
    },
    {
      key: "vin_04",
      nameFr: "Bourgogne Pinot Noir",
      nameEn: "Burgundy Pinot Noir",
      producer: "Domaine Faivre",
      vintage: 2021,
      region: "France",
      appellation: "Bourgogne Pinot Noir",
      type: "red",
      byGlass: true,
      glassDefault: true,
      glassPriceCents: 1600,
      bottlePriceCents: 6800,
      glassCostCents: 476,
      bottleCostCents: 2380,
      natural: false,
      tastingNoteFr: "Fruits rouges frais, tanins souples, finale épicée.",
      tastingNoteEn: "Fresh red fruit, supple tannins, spicy finish.",
    },
    {
      key: "vin_05",
      nameFr: "Pic Saint-Loup du Mas",
      nameEn: "Pic Saint-Loup du Mas",
      producer: "Mas des Lavandes",
      vintage: 2020,
      region: "France",
      appellation: "Pic Saint-Loup",
      type: "red",
      byGlass: true,
      glassDefault: true,
      glassPriceCents: 1300,
      bottlePriceCents: 5400,
      glassCostCents: 400,
      bottleCostCents: 1998,
      natural: false,
      tastingNoteFr: "Notes de cerise noire et de poivre, structure élégante.",
      tastingNoteEn: "Black cherry and pepper notes, elegant structure.",
    },
  ];

  const remainingTypes = rng.shuffle(types);
  // Remove the five fixed default types from the remaining pool.
  const usedFixedTypes: Record<string, number> = {};
  for (const fixed of fixedDefaults) {
    usedFixedTypes[fixed.type] = (usedFixedTypes[fixed.type] ?? 0) + 1;
  }
  for (const fixedType of Object.keys(usedFixedTypes)) {
    const count = usedFixedTypes[fixedType] ?? 0;
    for (let index = 0; index < count; index += 1) {
      const position = remainingTypes.indexOf(fixedType as WineLabel["type"]);
      if (position >= 0) {
        remainingTypes.splice(position, 1);
      }
    }
  }
  // Remove the 5 France allocations already used by defaults.
  const remainingRegions = rng.shuffle(regions);
  for (let index = 0; index < fixedDefaults.length; index += 1) {
    const position = remainingRegions.indexOf("France");
    if (position >= 0) {
      remainingRegions.splice(position, 1);
    }
  }

  const labels: WineLabel[] = [...fixedDefaults];
  for (let index = 0; index < 75; index += 1) {
    const type = remainingTypes[index] as WineLabel["type"];
    const region = remainingRegions[index] ?? "France";
    const appellations = REGION_APPELLATIONS[region]?.[type] ?? ["Vin de table"];
    const appellation = rng.pick(appellations);
    const producer = rng.pick(PRODUCERS);
    const cuvee = rng.pick(WINE_NAMES[type]);
    const vintage = rng.int(2018, 2024);
    const byGlass = index < 27; // 5 defaults + 27 = 32 by-the-glass
    const natural = index >= 57; // last 18 labels are natural / low-intervention
    const bottlePriceCents = rng.int(48, 180) * 100;
    const bottleCostRatio = 0.28 + rng.next() * 0.1;
    const bottleCostCents = Math.round(bottlePriceCents * bottleCostRatio);
    const glassPriceCents = byGlass ? rng.int(11, 22) * 100 : null;
    const glassCostCents = byGlass ? Math.round(bottleCostCents / 5) : null;
    const noteIndex = rng.int(0, TASTING_NOTES_FR.length - 1);
    const suffix = natural ? " Nature" : "";
    labels.push({
      key: `vin_${String(index + 6).padStart(2, "0")}`,
      nameFr: `${cuvee}${suffix} — ${appellation}`,
      nameEn: `${cuvee}${suffix} — ${appellation}`,
      producer,
      vintage,
      region,
      appellation,
      type,
      byGlass,
      glassDefault: false,
      glassPriceCents,
      bottlePriceCents,
      glassCostCents,
      bottleCostCents,
      natural,
      tastingNoteFr: (TASTING_NOTES_FR[noteIndex] ?? TASTING_NOTES_FR[0]) as string,
      tastingNoteEn: (TASTING_NOTES_EN[noteIndex] ?? TASTING_NOTES_EN[0]) as string,
    });
  }
  return labels;
}

// ---------------------------------------------------------------------------
// Venue config builder shared by live and training venues
// ---------------------------------------------------------------------------

export function buildVenueConfig(
  prefix: string,
  tenantId: string,
  venueId: string,
  wineLabels: ReadonlyArray<WineLabel>,
): VenueConfig {
  const floorPlan = floorPlanRows(prefix, tenantId, venueId);

  const stations: SeedRow[] = [];
  const stationIds = {} as Record<StationKey, string>;
  for (const station of STATION_DEFINITIONS) {
    const stationId = `stn_${prefix}_${station.idSuffix}`;
    stationIds[station.key] = stationId;
    stations.push([
      stationId,
      tenantId,
      venueId,
      station.name,
      station.printerId,
      station.sortOrder,
    ]);
  }

  const menus: SeedRow[] = [];
  const categories: SeedRow[] = [];
  const menuItems: SeedRow[] = [];
  const modifierGroups: SeedRow[] = [];
  const modifierOptions: SeedRow[] = [];
  const orderingItems: OrderingItem[] = [];
  const publishedDate = new Date("2027-01-15T15:11:00.000Z");

  const menuIds = {
    dinerV1: `menu_${prefix}_diner_v1`,
    dinerV2: `menu_${prefix}_diner_v2_draft`,
    brunchV1: `menu_${prefix}_brunch_v1`,
    boissonsV1: `menu_${prefix}_boissons_v1`,
  };
  menus.push([menuIds.dinerV1, tenantId, venueId, "Dîner", "fr-CA", 1, "published", publishedDate]);
  menus.push([menuIds.dinerV2, tenantId, venueId, "Dîner", "fr-CA", 2, "draft", null]);
  menus.push([
    menuIds.brunchV1,
    tenantId,
    venueId,
    "Brunch",
    "fr-CA",
    1,
    "published",
    publishedDate,
  ]);
  menus.push([
    menuIds.boissonsV1,
    tenantId,
    venueId,
    "Boissons",
    "fr-CA",
    1,
    "published",
    publishedDate,
  ]);

  const categoryIds = new Map<string, string>();
  const addCategory = (
    menuKey: string,
    menuId: string,
    key: string,
    name: string,
    nameEn: string,
    sortOrder: number,
  ): string => {
    const categoryId = `cat_${prefix}_${menuKey}_${key}`;
    categoryIds.set(`${menuKey}:${key}`, categoryId);
    categories.push([categoryId, tenantId, venueId, menuId, name, nameEn, sortOrder]);
    return categoryId;
  };
  addCategory("diner_v1", menuIds.dinerV1, "entrees", "Pour commencer", "To start", 1);
  addCategory("diner_v1", menuIds.dinerV1, "plats", "Plats principaux", "Mains", 2);
  addCategory("diner_v1", menuIds.dinerV1, "desserts", "Desserts", "Desserts", 3);
  addCategory("diner_v2_draft", menuIds.dinerV2, "entrees", "Pour commencer", "To start", 1);
  addCategory("diner_v2_draft", menuIds.dinerV2, "plats", "Plats principaux", "Mains", 2);
  addCategory("diner_v2_draft", menuIds.dinerV2, "desserts", "Desserts", "Desserts", 3);
  addCategory("brunch_v1", menuIds.brunchV1, "brunch", "Brunch", "Brunch", 1);
  addCategory("boissons_v1", menuIds.boissonsV1, "cocktails", "Cocktails", "Cocktails", 1);
  addCategory("boissons_v1", menuIds.boissonsV1, "vin", "Vin", "Wine", 2);
  addCategory(
    "boissons_v1",
    menuIds.boissonsV1,
    "bieres",
    "Bière et sans alcool",
    "Beer & non-alcoholic",
    3,
  );
  addCategory("boissons_v1", menuIds.boissonsV1, "snacks", "Bar snacks", "Bar snacks", 4);

  const modifierGroupIdsByItem = new Map<
    string,
    Array<{ id: string; options: Array<{ id: string; priceDeltaCents: number }> }>
  >();

  const addModifierGroups = (menuKey: string, itemKey: string, itemId: string): void => {
    const defs = MODIFIER_GROUPS_BY_ITEM[itemKey];
    if (!defs) {
      return;
    }
    const groupsForItem: Array<{
      id: string;
      options: Array<{ id: string; priceDeltaCents: number }>;
    }> = [];
    for (const groupDef of defs) {
      const groupId = `mgr_${prefix}_${menuKey}_${itemKey}_${groupDef.key}`;
      modifierGroups.push([
        groupId,
        tenantId,
        venueId,
        itemId,
        groupDef.nameFr,
        groupDef.nameEn,
        groupDef.min,
        groupDef.max,
        groupDef.required,
        defs.indexOf(groupDef) + 1,
      ]);
      const options: Array<{ id: string; priceDeltaCents: number }> = [];
      groupDef.options.forEach((optionDef, optionIndex) => {
        const optionId = `mop_${prefix}_${menuKey}_${itemKey}_${groupDef.key}_${optionDef.key}`;
        modifierOptions.push([
          optionId,
          tenantId,
          venueId,
          groupId,
          optionDef.nameFr,
          optionDef.nameEn,
          optionDef.priceDeltaCents,
          JSON.stringify(optionDef.allergens ?? []),
          optionIndex + 1,
        ]);
        options.push({ id: optionId, priceDeltaCents: optionDef.priceDeltaCents });
      });
      groupsForItem.push({ id: groupId, options });
    }
    modifierGroupIdsByItem.set(itemId, groupsForItem);
  };

  const itemIdsByKeyAndMenu = new Map<string, string>();
  const addFoodItems = (
    menuKey: string,
    filter: (item: FoodDef) => boolean,
    options: { priceOverrides?: Record<string, number>; publishedOrdering?: boolean } = {},
  ): void => {
    let sortOrder = 0;
    for (const item of FOOD_ITEMS.filter(filter)) {
      sortOrder += 1;
      const categoryKey =
        menuKey === "diner_v2_draft"
          ? item.category === "entrees"
            ? "entrees"
            : item.category === "plats"
              ? "plats"
              : "desserts"
          : item.category;
      const categoryId = categoryIds.get(`${menuKey}:${categoryKey}`);
      if (!categoryId) {
        throw new Error(`Missing category ${menuKey}:${categoryKey}`);
      }
      const itemId = `itm_${prefix}_${menuKey}_${item.key}`;
      const priceCents = options.priceOverrides?.[item.key] ?? item.priceCents;
      itemIdsByKeyAndMenu.set(`${menuKey}:${item.key}`, itemId);
      menuItems.push([
        itemId,
        tenantId,
        venueId,
        categoryId,
        item.nameFr,
        item.nameEn,
        `Préparé sur place — ${item.nameFr}.`,
        `Made in house — ${item.nameEn}.`,
        priceCents,
        item.costCents,
        "prepared_food",
        JSON.stringify(item.allergens),
        JSON.stringify(item.dietary ?? []),
        true,
        stationIds[item.station],
        JSON.stringify({ kind: "food", food: true, station: item.station }),
        sortOrder,
      ]);
      addModifierGroups(menuKey, item.key, itemId);
      if (options.publishedOrdering) {
        orderingItems.push({
          id: itemId,
          nameFr: item.nameFr,
          priceCents,
          costCents: item.costCents,
          course: item.course,
          stationName: item.station,
          pickWeight: item.pickWeight,
          modifierGroups: modifierGroupIdsByItem.get(itemId) ?? [],
        });
      }
    }
  };

  addFoodItems("diner_v1", (item) => item.menu === "diner", {
    publishedOrdering: true,
  });
  addFoodItems("diner_v2_draft", (item) => item.menu === "diner", {
    priceOverrides: { saumon: 3600 },
  });
  addFoodItems("brunch_v1", (item) => item.menu === "brunch", {
    publishedOrdering: true,
  });

  const boissonsCategoryIds = {
    cocktails: categoryIds.get("boissons_v1:cocktails") as string,
    vin: categoryIds.get("boissons_v1:vin") as string,
    bieres: categoryIds.get("boissons_v1:bieres") as string,
    snacks: categoryIds.get("boissons_v1:snacks") as string,
  };

  let cocktailSort = 0;
  for (const cocktail of COCKTAILS) {
    cocktailSort += 1;
    const itemId = `itm_${prefix}_boissons_v1_${cocktail.key}`;
    itemIdsByKeyAndMenu.set(`boissons_v1:${cocktail.key}`, itemId);
    menuItems.push([
      itemId,
      tenantId,
      venueId,
      boissonsCategoryIds.cocktails,
      cocktail.nameFr,
      cocktail.nameEn,
      `${cocktail.nameFr} préparé au bar.`,
      `${cocktail.nameEn} prepared at the bar.`,
      cocktail.priceCents,
      cocktail.costCents,
      "beverage",
      JSON.stringify([]),
      JSON.stringify([]),
      true,
      stationIds.bar,
      JSON.stringify({ kind: "cocktail" }),
      cocktailSort,
    ]);
    orderingItems.push({
      id: itemId,
      nameFr: cocktail.nameFr,
      priceCents: cocktail.priceCents,
      costCents: cocktail.costCents,
      course: "drink",
      stationName: "bar",
      pickWeight: 2,
      modifierGroups: [],
    });
  }

  let wineSort = 0;
  for (const wine of wineLabels) {
    const itemId = `itm_${prefix}_boissons_v1_${wine.key}`;
    itemIdsByKeyAndMenu.set(`boissons_v1:${wine.key}`, itemId);
    const menuPriceCents =
      wine.byGlass && wine.glassPriceCents ? wine.glassPriceCents : wine.bottlePriceCents;
    const metadata = {
      kind: "wine",
      producer: wine.producer,
      vintage: wine.vintage,
      region: wine.region,
      appellation: wine.appellation,
      type: wine.type,
      byGlass: wine.byGlass,
      glassDefault: wine.glassDefault,
      glassPriceCents: wine.glassPriceCents,
      bottlePriceCents: wine.bottlePriceCents,
      glassCostCents: wine.glassCostCents,
      bottleCostCents: wine.bottleCostCents,
      natural: wine.natural,
      tastingNoteFr: wine.tastingNoteFr,
      tastingNoteEn: wine.tastingNoteEn,
    };
    menuItems.push([
      itemId,
      tenantId,
      venueId,
      boissonsCategoryIds.vin,
      wine.nameFr,
      wine.nameEn,
      wine.tastingNoteFr,
      wine.tastingNoteEn,
      menuPriceCents,
      wine.bottleCostCents,
      "beverage",
      JSON.stringify(["sulphites"]),
      JSON.stringify([]),
      true,
      stationIds.bar,
      JSON.stringify(metadata),
      wineSort,
    ]);
    orderingItems.push({
      id: itemId,
      nameFr: wine.nameFr,
      priceCents:
        wine.byGlass && wine.glassPriceCents ? wine.glassPriceCents : wine.bottlePriceCents,
      costCents: wine.byGlass && wine.glassCostCents ? wine.glassCostCents : wine.bottleCostCents,
      course: "drink",
      stationName: "bar",
      pickWeight: wine.byGlass ? 0.7 : 0.3,
      modifierGroups: [],
    });
    wineSort += 1;
  }

  let beerSort = 0;
  for (const beer of BEERS_AND_NA) {
    beerSort += 1;
    const itemId = `itm_${prefix}_boissons_v1_${beer.key}`;
    itemIdsByKeyAndMenu.set(`boissons_v1:${beer.key}`, itemId);
    menuItems.push([
      itemId,
      tenantId,
      venueId,
      boissonsCategoryIds.bieres,
      beer.nameFr,
      beer.nameEn,
      `${beer.nameFr} servi au bar.`,
      `${beer.nameEn} served at the bar.`,
      beer.priceCents,
      beer.costCents,
      "beverage",
      JSON.stringify([]),
      JSON.stringify([]),
      true,
      stationIds.bar,
      JSON.stringify({ kind: "beer_na" }),
      beerSort,
    ]);
    addModifierGroups("boissons_v1", beer.key, itemId);
    orderingItems.push({
      id: itemId,
      nameFr: beer.nameFr,
      priceCents: beer.priceCents,
      costCents: beer.costCents,
      course: "drink",
      stationName: "bar",
      pickWeight: 1.2,
      modifierGroups: modifierGroupIdsByItem.get(itemId) ?? [],
    });
  }

  addFoodItems("boissons_v1", (item) => item.menu === "boissons", {
    publishedOrdering: true,
  });

  // Ingredient catalog + recipe dependencies for ingredient-level 86.
  const ingredients: SeedRow[] = INGREDIENT_DEFINITIONS.map((definition, index) => [
    `ing_${prefix}_${definition.key}`,
    tenantId,
    venueId,
    definition.key,
    definition.nameFr,
    definition.nameEn,
    index + 1,
  ]);
  const ingredientIdByKey = new Map(
    INGREDIENT_DEFINITIONS.map((definition) => [definition.key, `ing_${prefix}_${definition.key}`]),
  );
  const menuItemIngredients: SeedRow[] = [];
  for (const [combo, itemId] of itemIdsByKeyAndMenu) {
    const itemKey = combo.split(":")[1] ?? "";
    const recipe = RECIPES_BY_ITEM[itemKey];
    if (!recipe) {
      continue;
    }
    for (const ingredientKey of recipe) {
      const ingredientId = ingredientIdByKey.get(ingredientKey);
      if (!ingredientId) {
        throw new Error(`Recipe for ${itemKey} references unknown ingredient ${ingredientKey}`);
      }
      menuItemIngredients.push([
        `mii_${prefix}_${combo.replace(":", "_")}_${ingredientKey}`,
        tenantId,
        venueId,
        itemId,
        ingredientId,
      ]);
    }
  }

  // Rebuild orderingItems in a stable order: brunch/dinner/boissons food items were
  // pushed before drinks; sort by weight-independent insertion order is fine.

  return {
    floors: floorPlan.floors,
    sections: floorPlan.sections,
    tables: floorPlan.tables,
    tableJoins: floorPlan.tableJoins,
    stations,
    menus,
    categories,
    menuItems,
    modifierGroups,
    modifierOptions,
    ingredients,
    menuItemIngredients,
    stationIds,
    sectionIdByFloorCode: floorPlan.sectionIdByFloorCode,
    publishedTables: floorPlan.publishedTables,
    orderingItems,
  };
}

// ---------------------------------------------------------------------------
// Named recurring guests (docs/maison-orme.md §9.4)
// ---------------------------------------------------------------------------

export interface NamedGuestDef {
  key: string;
  name: string;
  locale: SupportedLocale;
  vip: boolean;
  visits: number;
  notes: string;
  phone: string;
  email: string;
  allergens: ReadonlyArray<{ allergen: string; severity: string }>;
  tags: ReadonlyArray<string>;
}

export const NAMED_GUESTS: ReadonlyArray<NamedGuestDef> = [
  {
    key: "bertrand",
    name: "Camille & Luc Bertrand",
    locale: "fr-CA",
    vip: true,
    visits: 14,
    notes: "Préfère D05/D04; anniversaire en avril; allergie crustacés sévère.",
    phone: "+15145550101",
    email: "camille.bertrand@courriel.example",
    allergens: [{ allergen: "crustaceans", severity: "severe" }],
    tags: ["vip", "anniversaire", "prefere-d05"],
  },
  {
    key: "priya_sharma",
    name: "Priya Sharma",
    locale: "en-CA",
    vip: false,
    visits: 3,
    notes: "Végétarienne; adore la terrasse.",
    phone: "+15145550102",
    email: "priya.sharma@courriel.example",
    allergens: [],
    tags: ["vegetarien", "terrasse"],
  },
  {
    key: "david_sarah_kim",
    name: "David & Sarah Kim",
    locale: "en-CA",
    vip: false,
    visits: 1,
    notes: "Première visite via le web.",
    phone: "+15145550103",
    email: "david.kim@courriel.example",
    allergens: [],
    tags: ["web"],
  },
  {
    key: "famille_bouchard",
    name: "Famille Bouchard",
    locale: "fr-CA",
    vip: false,
    visits: 8,
    notes: "Table de 8; service 18 %; préfère D16; allergie crustacés légère.",
    phone: "+15145550104",
    email: "famille.bouchard@courriel.example",
    allergens: [{ allergen: "crustaceans", severity: "mild" }],
    tags: ["8-top", "service-18"],
  },
  {
    key: "sophie_marc_lavoie",
    name: "Sophie & Marc Lavoie",
    locale: "fr-CA",
    vip: true,
    visits: 9,
    notes: "Anniversaire; aime les tables près de la fenêtre.",
    phone: "+15145550105",
    email: "sophie.lavoie@courriel.example",
    allergens: [],
    tags: ["vip", "anniversaire"],
  },
  {
    key: "jean_francois_roy",
    name: "Jean-François Roy",
    locale: "fr-CA",
    vip: false,
    visits: 5,
    notes: "Préfère le service de 17 h 15.",
    phone: "+15145550106",
    email: "jf.roy@courriel.example",
    allergens: [],
    tags: ["habitué"],
  },
  {
    key: "ana_pereira",
    name: "Ana Pereira",
    locale: "fr-CA",
    vip: false,
    visits: 2,
    notes: "",
    phone: "+15145550107",
    email: "ana.pereira@courriel.example",
    allergens: [{ allergen: "wheat", severity: "moderate" }],
    tags: [],
  },
  {
    key: "marc_andre_tremblay",
    name: "Marc-André Tremblay",
    locale: "fr-CA",
    vip: false,
    visits: 4,
    notes: "",
    phone: "+15145550108",
    email: "ma.tremblay@courriel.example",
    allergens: [],
    tags: [],
  },
  {
    key: "emily_tom_wilson",
    name: "Emily & Tom Wilson",
    locale: "en-CA",
    vip: false,
    visits: 2,
    notes: "English-speaking guests; prefer D06.",
    phone: "+15145550109",
    email: "emily.wilson@courriel.example",
    allergens: [],
    tags: ["english"],
  },
  {
    key: "nadia_karim_benali",
    name: "Nadia & Karim Benali",
    locale: "fr-CA",
    vip: false,
    visits: 3,
    notes: "Chaise haute requise.",
    phone: "+15145550110",
    email: "nadia.benali@courriel.example",
    allergens: [],
    tags: ["famille"],
  },
  {
    key: "etienne_gagnon",
    name: "Étienne Gagnon",
    locale: "fr-CA",
    vip: false,
    visits: 1,
    notes: "",
    phone: "+15145550111",
    email: "etienne.gagnon@courriel.example",
    allergens: [],
    tags: [],
  },
  {
    key: "marie_eve_paul_cote",
    name: "Marie-Ève & Paul Côté",
    locale: "fr-CA",
    vip: true,
    visits: 6,
    notes: "Clients fidèles du brunch.",
    phone: "+15145550112",
    email: "marie-eve.cote@courriel.example",
    allergens: [{ allergen: "milk", severity: "moderate" }],
    tags: ["vip", "brunch"],
  },
];

export const GUEST_FIRST_NAMES_FR = [
  "Alex",
  "Kim",
  "Sam",
  "Jess",
  "Jordan",
  "Pat",
  "Lucie",
  "Étienne",
  "Roberto",
  "Sophie",
  "Camille",
  "Julien",
  "Marie",
  "Paul",
  "Élise",
  "Marc",
  "Nadia",
  "Karim",
  "Léa",
  "Émile",
  "Anaïs",
  "Olivier",
  "Jade",
  "William",
  "Chloé",
  "Antoine",
  "Florence",
  "Gabriel",
  "Maude",
  "Simon",
  "Audrey",
  "Vincent",
  "Geneviève",
  "Philippe",
  "Catherine",
  "Mathieu",
  "Isabelle",
  "David",
  "Sarah",
  "James",
];

export const GUEST_LAST_NAMES = [
  "Tremblay",
  "Roy",
  "Gagnon",
  "Bouchard",
  "Côté",
  "Morin",
  "Lavoie",
  "Fortin",
  "Gagné",
  "Ouellet",
  "Pelletier",
  "Bélanger",
  "Lévesque",
  "Bergeron",
  "Leblanc",
  "Gauthier",
  "Girard",
  "Simard",
  "Boucher",
  "Caron",
  "Martel",
  "Lefebvre",
  "Bouchard",
  "Nadeau",
  "Giroux",
  "Smith",
  "Johnson",
  "Brown",
  "Wilson",
  "Taylor",
];
