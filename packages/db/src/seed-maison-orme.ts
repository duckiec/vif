import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { allocateSplit, calculateCheckTotals } from "./repositories/checks.js";
import type { SeedBatch } from "./seed.js";
import {
  addDaysIso,
  buildVenueConfig,
  type CalendarDate,
  GUEST_FIRST_NAMES_FR,
  GUEST_LAST_NAMES,
  generateWineLabels,
  localDateKey,
  localDateTime,
  MAISON_ORME_RNG_SEED,
  NAMED_GUESTS,
  parseIsoDate,
  SeededRandom,
  type SeedRow,
  type VenueConfig,
  weekday,
} from "./seed-maison-orme-data.js";

export const MAISON_ORME_SEED_KEY = "maison-orme.dataset";
const TENANT_ORME = "ten_orme";
const TENANT_DEMO = "ten_demo";
const VENUE_ORME = "ven_maison_orme";
const VENUE_TRAINING = "ven_maison_orme_training";
const HISTORY_START = "2027-02-08";
const HISTORY_DAYS = 42;
const LIVE_DATE = "2027-03-26";
const KDS_RETENTION_START = "2027-02-20";

const USERS = {
  elise: "usr_elise_bouchard",
  marcAntoine: "usr_marc_antoine_roy",
  nadia: "usr_nadia_cherif",
  camille: "usr_camille_tremblay",
  julien: "usr_julien_fortin",
  sophie: "usr_sophie_lavoie",
  marcus: "usr_marcus_bell",
  lea: "usr_lea_morin",
  emile: "usr_emile_cote",
  anais: "usr_anais_tremblay",
  william: "usr_william_pare",
  jade: "usr_jade_liu",
  olivier: "usr_olivier_masse",
} as const;

const SERVERS = [
  USERS.julien,
  USERS.sophie,
  USERS.marcus,
  USERS.lea,
  USERS.emile,
  USERS.anais,
  USERS.william,
  USERS.jade,
  USERS.olivier,
] as const;

const CHEFS = [USERS.marcAntoine, USERS.nadia, USERS.marcAntoine, USERS.nadia] as const;

// Column lists shared with seed-maison-orme-data row builders.
const FLOOR_COLUMNS = [
  "id",
  "tenant_id",
  "venue_id",
  "name",
  "width",
  "height",
  "version",
  "status",
  "published_at",
];
const SECTION_COLUMNS = [
  "id",
  "tenant_id",
  "venue_id",
  "floor_id",
  "code",
  "name",
  "color",
  "sort_order",
];
const TABLE_COLUMNS = [
  "id",
  "tenant_id",
  "venue_id",
  "floor_id",
  "section_id",
  "label",
  "seats",
  "shape",
  "x",
  "y",
  "w",
  "h",
  "rotation",
  "joinable",
  "accessible",
  "status",
  "notes",
];
const TABLE_JOIN_COLUMNS = ["id", "tenant_id", "venue_id", "table_a_id", "table_b_id", "direction"];
const STATION_COLUMNS = ["id", "tenant_id", "venue_id", "name", "printer_id", "sort_order"];
const MENU_COLUMNS = [
  "id",
  "tenant_id",
  "venue_id",
  "name",
  "locale",
  "version",
  "status",
  "published_at",
];
const CATEGORY_COLUMNS = [
  "id",
  "tenant_id",
  "venue_id",
  "menu_id",
  "name",
  "name_en",
  "sort_order",
];
const MENU_ITEM_COLUMNS = [
  "id",
  "tenant_id",
  "venue_id",
  "category_id",
  "name_fr",
  "name_en",
  "description_fr",
  "description_en",
  "price_cents",
  "cost_cents",
  "tax_class",
  "allergens",
  "dietary",
  "available",
  "station_id",
  "metadata",
  "sort_order",
];
const MODIFIER_GROUP_COLUMNS = [
  "id",
  "tenant_id",
  "venue_id",
  "menu_item_id",
  "name_fr",
  "name_en",
  "min",
  "max",
  "required",
  "sort_order",
];
const MODIFIER_OPTION_COLUMNS = [
  "id",
  "tenant_id",
  "venue_id",
  "group_id",
  "name_fr",
  "name_en",
  "price_delta_cents",
  "allergens",
  "sort_order",
];
const INGREDIENT_COLUMNS = [
  "id",
  "tenant_id",
  "venue_id",
  "key",
  "name_fr",
  "name_en",
  "sort_order",
];
const MENU_ITEM_INGREDIENT_COLUMNS = [
  "id",
  "tenant_id",
  "venue_id",
  "menu_item_id",
  "ingredient_id",
];

async function insertRows(
  client: PoolClient,
  tableName: string,
  columns: ReadonlyArray<string>,
  rows: ReadonlyArray<SeedRow>,
): Promise<void> {
  if (rows.length === 0) {
    return;
  }
  const maxParamsPerStatement = 30_000;
  const chunkSize = Math.max(
    1,
    Math.min(rows.length, Math.floor(maxParamsPerStatement / columns.length)),
  );
  for (let start = 0; start < rows.length; start += chunkSize) {
    const chunk = rows.slice(start, start + chunkSize);
    const values: unknown[] = [];
    const tuples: string[] = [];
    for (const row of chunk) {
      const placeholders = row.map((value) => {
        values.push(value);
        return `$${values.length}`;
      });
      tuples.push(`(${placeholders.join(", ")})`);
    }
    const columnSql = columns.map((column) => `"${column}"`).join(", ");
    await client.query(
      `insert into "${tableName}" (${columnSql}) values ${tuples.join(", ")} on conflict do nothing`,
      values,
    );
  }
}

function pickWeighted<T extends { pickWeight: number }>(
  rng: SeededRandom,
  values: ReadonlyArray<T>,
): T {
  let total = 0;
  for (const value of values) {
    total += value.pickWeight;
  }
  let cursor = rng.next() * total;
  for (const value of values) {
    cursor -= value.pickWeight;
    if (cursor <= 0) {
      return value;
    }
  }
  return values[values.length - 1] as T;
}

function weightedChoice<T>(rng: SeededRandom, entries: ReadonlyArray<readonly [T, number]>): T {
  let total = 0;
  for (const [, weight] of entries) {
    total += weight;
  }
  let cursor = rng.next() * total;
  for (const [value, weight] of entries) {
    cursor -= weight;
    if (cursor <= 0) {
      return value;
    }
  }
  return entries[entries.length - 1]?.[0] as T;
}

function pickServiceTable(
  rng: SeededRandom,
  tables: ReadonlyArray<{ id: string; label: string; seats: number; floorName: string }>,
  partySize: number,
  options: { allowPatio?: boolean } = {},
): { id: string; label: string; seats: number; floorName: string } {
  const eligible = tables.filter(
    (table) =>
      table.seats >= partySize &&
      (options.allowPatio || table.floorName !== "Terrasse") &&
      table.label !== "Comptoir",
  );
  const pool = eligible.length > 0 ? eligible : tables;
  return rng.pick(pool);
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

interface GuestSeedRecord {
  id: string;
  name: string;
  phone: string;
  email: string;
  locale: "fr-CA" | "en-CA";
  vip: boolean;
  visits: number;
  notes: string;
  allergens: Array<{ allergen: string; severity: string }>;
  tags: string[];
}

interface ServiceDate {
  type: "dinner" | "brunch" | "private";
  date: CalendarDate;
  covers: number;
}

function buildServiceDates(): ServiceDate[] {
  const services: ServiceDate[] = [];
  const dinnerCoversByWeekday: Record<number, number> = {
    2: 135, // Tuesday
    3: 145, // Wednesday
    4: 165, // Thursday
    5: 215, // Friday
    6: 215, // Saturday
    0: 155, // Sunday
  };
  for (let offset = 0; offset < HISTORY_DAYS; offset += 1) {
    const iso = addDaysIso(HISTORY_START, offset);
    const dow = weekday(iso);
    if (dow === 1) {
      continue;
    }
    const covers = dinnerCoversByWeekday[dow];
    if (covers !== undefined) {
      services.push({ type: "dinner", date: parseIsoDate(iso), covers });
    }
    if (dow === 6 || dow === 0) {
      services.push({ type: "brunch", date: parseIsoDate(iso), covers: 110 });
    }
  }
  // 60 private-event covers = 6 events x 10 covers on Thursday evenings.
  for (let week = 0; week < 6; week += 1) {
    const iso = addDaysIso(HISTORY_START, week * 7 + 3);
    services.push({ type: "private", date: parseIsoDate(iso), covers: 10 });
  }
  return services;
}

function serviceStartLocal(service: ServiceDate, rng: SeededRandom): Date {
  if (service.type === "private") {
    return localDateTime(service.date.iso, 18, 0);
  }
  if (service.type === "brunch") {
    const minutes = 10 * 60 + Math.floor(rng.int(0, 14)) * 15;
    return localDateTime(service.date.iso, Math.floor(minutes / 60), minutes % 60);
  }
  const minutes = 17 * 60 + Math.floor(rng.int(0, 16)) * 15;
  return localDateTime(service.date.iso, Math.floor(minutes / 60), minutes % 60);
}

async function insertConfigRows(client: PoolClient, config: VenueConfig): Promise<void> {
  await insertRows(client, "floor", FLOOR_COLUMNS, config.floors);
  await insertRows(client, "section", SECTION_COLUMNS, config.sections);
  await insertRows(client, "table", TABLE_COLUMNS, config.tables);
  await insertRows(client, "table_join", TABLE_JOIN_COLUMNS, config.tableJoins);
  await insertRows(client, "station", STATION_COLUMNS, config.stations);
  await insertRows(client, "menu", MENU_COLUMNS, config.menus);
  await insertRows(client, "category", CATEGORY_COLUMNS, config.categories);
  await insertRows(client, "menu_item", MENU_ITEM_COLUMNS, config.menuItems);
  await insertRows(client, "modifier_group", MODIFIER_GROUP_COLUMNS, config.modifierGroups);
  await insertRows(client, "modifier_option", MODIFIER_OPTION_COLUMNS, config.modifierOptions);
  await insertRows(client, "ingredient", INGREDIENT_COLUMNS, config.ingredients);
  await insertRows(
    client,
    "menu_item_ingredient",
    MENU_ITEM_INGREDIENT_COLUMNS,
    config.menuItemIngredients,
  );
}

function createGuests(rng: SeededRandom): {
  guests: GuestSeedRecord[];
  guestRows: SeedRow[];
  allergyRows: SeedRow[];
  tagRows: SeedRow[];
  consentRows: SeedRow[];
  guestIdByName: Map<string, string>;
} {
  const guests: GuestSeedRecord[] = [];
  const usedNames = new Set<string>();
  for (const named of NAMED_GUESTS) {
    usedNames.add(named.name);
    guests.push({
      id: `gst_mo_${named.key}`,
      name: named.name,
      phone: named.phone,
      email: named.email,
      locale: named.locale,
      vip: named.vip,
      visits: named.visits,
      notes: named.notes,
      allergens: named.allergens.map((entry) => ({ ...entry })),
      tags: [...named.tags],
    });
  }

  // 1,188 generated guests with unique names/phones/emails.
  let generatedIndex = 0;
  let combination = 0;
  while (guests.length < 1200 && combination < 2400) {
    const first = GUEST_FIRST_NAMES_FR[combination % GUEST_FIRST_NAMES_FR.length] as string;
    const last = GUEST_LAST_NAMES[
      Math.floor(combination / GUEST_FIRST_NAMES_FR.length) % GUEST_LAST_NAMES.length
    ] as string;
    combination += 1;
    let name = `${first} ${last}`;
    if (usedNames.has(name)) {
      name = `${first} ${last} ${generatedIndex + 2}`;
    }
    if (usedNames.has(name)) {
      continue;
    }
    usedNames.add(name);
    generatedIndex += 1;
    const phoneSuffix = String(2000 + generatedIndex).padStart(4, "0");
    guests.push({
      id: `gst_mo_${String(generatedIndex).padStart(4, "0")}`,
      name,
      phone: `+1514555${phoneSuffix}`,
      email: `guest${generatedIndex}@courriel.example`,
      locale: generatedIndex % 10 < 7 ? "fr-CA" : "en-CA",
      vip: false,
      visits: 1,
      notes: "",
      allergens: [],
      tags: [],
    });
  }

  // 80 VIPs total: 3 named VIPs + 77 generated.
  const generatedVipIndices = rng
    .shuffle(Array.from({ length: 1188 }, (_, index) => 12 + index))
    .slice(0, 77);
  for (const gi of generatedVipIndices) {
    const guest = guests[gi] as GuestSeedRecord;
    guest.vip = true;
    guest.tags.push("vip");
  }

  // 540 repeat guests total: 10 named repeat guests + 530 generated repeat guests.
  const generatedRepeatIndices = rng
    .shuffle(Array.from({ length: 1188 }, (_, index) => 12 + index))
    .filter((gi) => !generatedVipIndices.includes(gi))
    .slice(0, 530);
  for (const gi of generatedRepeatIndices) {
    const guest = guests[gi] as GuestSeedRecord;
    guest.visits = rng.int(2, 18);
    guest.tags.push("habitué");
  }
  for (const vipIndex of generatedVipIndices) {
    const guest = guests[vipIndex] as GuestSeedRecord;
    // Keep VIPs first in guestTag insertion below; visits stay 1 unless repeat.
    if (!generatedRepeatIndices.includes(vipIndex)) {
      guest.visits = 1;
    }
  }

  // 240 guests with allergies: crustaceans 35, wheat 60, milk 66? — docs totals:
  // shellfish 35, gluten/wheat 60, dairy 45, nuts 32?, egg 25, soy 15, other 30.
  const allergyDistribution: Array<[allergen: string, count: number]> = [
    ["crustaceans", 35],
    ["wheat", 60],
    ["milk", 45],
    ["tree_nuts", 30],
    ["eggs", 25],
    ["soy", 15],
    ["other", 30],
  ];
  const namedAllergies = new Map<string, { allergen: string; severity: string }>();
  for (const guest of guests.slice(0, NAMED_GUESTS.length)) {
    const firstAllergy = guest.allergens[0];
    if (firstAllergy) {
      namedAllergies.set(guest.id, firstAllergy);
    }
  }
  const remainingDistribution = new Map(allergyDistribution);
  for (const entry of namedAllergies.values()) {
    remainingDistribution.set(
      entry.allergen,
      Math.max(0, (remainingDistribution.get(entry.allergen) ?? 0) - 1),
    );
  }
  const allergyTargets: string[] = [];
  for (const [allergen, count] of remainingDistribution) {
    for (let index = 0; index < count; index += 1) {
      allergyTargets.push(allergen);
    }
  }
  const allergyGuestIndices = rng
    .shuffle(Array.from({ length: 1188 }, (_, index) => 12 + index))
    .slice(0, allergyTargets.length);
  const severities = ["mild", "moderate", "severe"] as const;
  for (let index = 0; index < allergyGuestIndices.length; index += 1) {
    const guest = guests[allergyGuestIndices[index] as number] as GuestSeedRecord;
    guest.allergens.push({
      allergen: allergyTargets[index] as string,
      severity: rng.pick(severities),
    });
  }

  const guestRows: SeedRow[] = guests.map((guest) => [
    guest.id,
    TENANT_ORME,
    guest.name,
    guest.phone,
    guest.email,
    guest.locale,
    guest.vip,
    0, // no_show_count is reconciled after reservations are inserted
    guest.visits,
    guest.notes.length > 0 ? guest.notes : null,
  ]);

  const allergyRows: SeedRow[] = [];
  let allergySeq = 0;
  for (const guest of guests) {
    for (const allergy of guest.allergens) {
      allergySeq += 1;
      allergyRows.push([
        `gal_mo_${String(allergySeq).padStart(4, "0")}`,
        TENANT_ORME,
        guest.id,
        allergy.allergen,
        allergy.severity,
        null,
      ]);
    }
  }

  const tagRows: SeedRow[] = [];
  let tagSeq = 0;
  for (const guest of guests) {
    const tags = [...new Set(guest.tags)];
    for (const tag of tags) {
      tagSeq += 1;
      tagRows.push([`gtg_mo_${String(tagSeq).padStart(4, "0")}`, TENANT_ORME, guest.id, tag]);
    }
  }

  const consentIndices = rng
    .shuffle(Array.from({ length: 1200 }, (_, index) => index))
    .slice(0, 72);
  const consentRows: SeedRow[] = [];
  let consentSeq = 0;
  for (let index = 0; index < 60; index += 1) {
    const guest = guests[consentIndices[index] as number] as GuestSeedRecord;
    consentSeq += 1;
    consentRows.push([
      `gcs_mo_${String(consentSeq).padStart(4, "0")}`,
      TENANT_ORME,
      guest.id,
      index < 40 ? "email" : "sms",
      "marketing",
      true,
      "import",
    ]);
  }
  for (let index = 60; index < 72; index += 1) {
    const guest = guests[consentIndices[index] as number] as GuestSeedRecord;
    consentSeq += 1;
    consentRows.push([
      `gcs_mo_${String(consentSeq).padStart(4, "0")}`,
      TENANT_ORME,
      guest.id,
      "email",
      "marketing",
      false,
      "import",
    ]);
  }

  const guestIdByName = new Map(guests.map((guest) => [guest.name, guest.id]));
  return { guests, guestRows, allergyRows, tagRows, consentRows, guestIdByName };
}

interface ReservedTables {
  all: ReadonlyArray<{ id: string; label: string; seats: number; floorName: string }>;
  byLabel: Map<string, string>;
}

function tableLookup(config: VenueConfig): ReservedTables {
  const all = config.publishedTables.map((table) => ({
    id: table.id,
    label: table.label,
    seats: table.seats,
    floorName: table.floorName,
  }));
  return { all, byLabel: new Map(all.map((table) => [table.label, table.id])) };
}

export interface MaisonOrmeSeedSummary {
  floors: number;
  tables: number;
  menuItems: number;
  guests: number;
  reservations: number;
  waitlist: number;
  sessions: number;
  orders: number;
  checks: number;
  orderItems: number;
  splitChecks: number;
  checkSplits: number;
  payments: number;
  fiscalDocuments: number;
  voidLogs: number;
  comps: number;
  discounts: number;
  kdsTickets: number;
  events86: number;
  auditEvents: number;
  covers: number;
  netSalesCents: number;
}

/**
 * Generates and inserts the deterministic Maison Orme dataset
 * (docs/maison-orme.md §§6, 9). Runs in one transaction via the owner pool;
 * all inserts are deterministic and `ON CONFLICT DO NOTHING` so re-applying a
 * deleted seed batch is safe.
 */
export async function seedMaisonOrmeDataset(pool: Pool): Promise<MaisonOrmeSeedSummary> {
  const client = await pool.connect();
  try {
    await client.query("begin");

    const ormeVenue = await client.query<{ id: string }>("select id from venue where id = $1", [
      VENUE_ORME,
    ]);
    if (ormeVenue.rows.length === 0) {
      throw new Error(
        "Seed order error: auth.fixtures must create ven_maison_orme before maison-orme.dataset.",
      );
    }

    const wineLabels = generateWineLabels();
    const live = buildVenueConfig("mo", TENANT_ORME, VENUE_ORME, wineLabels);
    const training = buildVenueConfig("tr", TENANT_ORME, VENUE_TRAINING, wineLabels);

    // Legal entities
    await insertRows(
      client,
      "legal_entity",
      ["id", "tenant_id", "name", "gst_number", "qst_number"],
      [
        ["leg_orme", TENANT_ORME, "Groupe Orme inc.", null, null],
        ["leg_demo", TENANT_DEMO, "Bistro Test inc.", null, null],
      ],
    );

    // Venue configs (live + training clone)
    await insertConfigRows(client, live);
    await insertConfigRows(client, training);

    const tables = tableLookup(live);
    const orderingPool = live.orderingItems;
    const liveItemId = (menuKey: string, key: string): string => `itm_mo_${menuKey}_${key}`;

    // Guests + allergies/tags/consents
    const guestRng = new SeededRandom(`${MAISON_ORME_RNG_SEED}:guests`);
    const { guests, guestRows, allergyRows, tagRows, consentRows, guestIdByName } =
      createGuests(guestRng);
    await insertRows(
      client,
      "guest",
      [
        "id",
        "tenant_id",
        "name",
        "phone",
        "email",
        "locale",
        "vip",
        "no_show_count",
        "visits",
        "notes",
      ],
      guestRows,
    );
    await insertRows(
      client,
      "guest_allergy",
      ["id", "tenant_id", "guest_id", "allergen", "severity", "notes"],
      allergyRows,
    );
    await insertRows(client, "guest_tag", ["id", "tenant_id", "guest_id", "tag"], tagRows);
    await insertRows(
      client,
      "guest_consent",
      ["id", "tenant_id", "guest_id", "channel", "purpose", "granted", "source"],
      consentRows,
    );

    const guestIds = guests.map((guest) => guest.id);

    // -----------------------------------------------------------------------
    // Services, sessions, orders, checks, items, payments, KDS, fiscal docs
    // -----------------------------------------------------------------------
    const services = buildServiceDates();
    const totalCovers = services.reduce((sum, service) => sum + service.covers, 0);
    if (totalCovers !== 7560) {
      throw new Error(`Expected 7560 covers, got ${totalCovers}`);
    }

    const sessionRng = new SeededRandom(`${MAISON_ORME_RNG_SEED}:sessions`);
    const ordersRng = new SeededRandom(`${MAISON_ORME_RNG_SEED}:orders`);

    interface SessionSeed {
      id: string;
      tableId: string;
      covers: number;
      serverId: string;
      openedAt: Date;
      closedAt: Date;
      service: ServiceDate;
    }
    const sessions: SessionSeed[] = [];
    const partyPattern = [2, 2, 4, 2, 3, 2, 2, 4, 2, 3, 2, 5, 2, 3, 2, 6, 2, 4, 2, 3];
    for (const service of services) {
      if (service.type === "private") {
        const openedAt = localDateTime(service.date.iso, 18, 0);
        sessions.push({
          id: `tses_mo_${String(sessions.length + 1).padStart(5, "0")}`,
          tableId: tables.byLabel.get("P01") as string,
          covers: service.covers,
          serverId: USERS.anais,
          openedAt,
          closedAt: new Date(openedAt.getTime() + 130 * 60_000),
          service,
        });
        continue;
      }
      let remaining = service.covers;
      const partySizes: number[] = [];
      while (remaining > 8) {
        const size = sessionRng.pick(partyPattern);
        partySizes.push(size);
        remaining -= size;
      }
      if (remaining === 1) {
        if (partySizes.length === 0) {
          partySizes.push(2);
          remaining = 0;
        } else {
          partySizes[partySizes.length - 1] = (partySizes[partySizes.length - 1] as number) + 1;
          remaining = 0;
        }
      } else if (remaining >= 2) {
        partySizes.push(remaining);
      }
      for (const covers of partySizes) {
        const table = pickServiceTable(sessionRng, tables.all, covers);
        const openedAt = serviceStartLocal(service, sessionRng);
        const durationMin = covers <= 2 ? 80 : covers <= 4 ? 105 : 130;
        const closedAt = new Date(openedAt.getTime() + durationMin * 60_000);
        sessions.push({
          id: `tses_mo_${String(sessions.length + 1).padStart(5, "0")}`,
          tableId: table.id,
          covers,
          serverId: sessionRng.pick(SERVERS),
          openedAt,
          closedAt,
          service,
        });
      }
    }
    const totalChecks = sessions.reduce((sum, session) => sum + session.covers, 0);
    if (totalChecks !== 7560) {
      throw new Error(`Expected 7560 checks, got ${totalChecks}`);
    }

    const sessionRows: SeedRow[] = [];
    const stateEventRows: SeedRow[] = [];
    for (const session of sessions) {
      const guestId = sessionRng.chance(0.6) ? sessionRng.pick(guestIds) : null;
      sessionRows.push([
        session.id,
        TENANT_ORME,
        VENUE_ORME,
        session.tableId,
        guestId,
        session.covers,
        session.serverId,
        "closed",
        session.openedAt,
        session.closedAt,
      ]);
      stateEventRows.push([
        `tse_mo_${session.id.slice(-5)}_o`,
        TENANT_ORME,
        VENUE_ORME,
        session.tableId,
        session.id,
        "available",
        "seated",
        USERS.camille,
        null,
        session.openedAt,
      ]);
      stateEventRows.push([
        `tse_mo_${session.id.slice(-5)}_c`,
        TENANT_ORME,
        VENUE_ORME,
        session.tableId,
        session.id,
        "seated",
        "dirty",
        session.serverId,
        null,
        session.closedAt,
      ]);
    }
    await insertRows(
      client,
      "table_session",
      [
        "id",
        "tenant_id",
        "venue_id",
        "table_id",
        "guest_id",
        "covers",
        "server_id",
        "status",
        "opened_at",
        "closed_at",
      ],
      sessionRows,
    );
    await insertRows(
      client,
      "table_state_event",
      [
        "id",
        "tenant_id",
        "venue_id",
        "table_id",
        "session_id",
        "from_state",
        "to_state",
        "actor_id",
        "reason",
        "occurred_at",
      ],
      stateEventRows,
    );

    // Item counts per check: 2 or 3 items, totaling exactly 18,000 items over 7,560 checks.
    const itemCountsBase = [
      ...Array.from({ length: 2880 }, () => 3),
      ...Array.from({ length: 4680 }, () => 2),
    ];
    const itemCounts = ordersRng.shuffle(itemCountsBase);
    const checksWithThreeItems = itemCounts
      .map((count, index) => (count === 3 ? index : -1))
      .filter((index) => index >= 0);
    const voidCheckSet = new Set(ordersRng.shuffle(checksWithThreeItems).slice(0, 247));
    const voidPositionByCheck = new Map<number, number>();
    for (const checkIndex of voidCheckSet) {
      voidPositionByCheck.set(checkIndex, ordersRng.int(0, 2));
    }
    const nonVoidCheckIndices = ordersRng
      .shuffle(Array.from({ length: 7560 }, (_, index) => index))
      .filter((index) => !voidCheckSet.has(index));
    const compCheckSet = new Set(nonVoidCheckIndices.slice(0, 95));
    const discountCheckSet = new Set(nonVoidCheckIndices.slice(95, 133));
    const splitCheckSet = new Set(
      ordersRng.shuffle(Array.from({ length: 7560 }, (_, index) => index)).slice(0, 1100),
    );

    const orderRows: SeedRow[] = [];
    const checkRows: SeedRow[] = [];
    const orderItemRows: SeedRow[] = [];
    const orderItemModifierRows: SeedRow[] = [];
    const paymentRows: SeedRow[] = [];
    const splitRows: SeedRow[] = [];
    const discountRows: SeedRow[] = [];
    const voidLogRows: SeedRow[] = [];
    const fiscalRows: SeedRow[] = [];
    const kdsTicketRows: SeedRow[] = [];
    const kdsTicketItemRows: SeedRow[] = [];

    const voidReasons = ["Erreur de saisie", "Client a changé d'avis", "Plat froid ou en retard"];
    const compReasons = ["Geste commercial", "Plat froid", "Anniversaire", "Erreur de cuisine"];
    const discountReasons = ["Rabais employé", "Promotion", "Carte de fidélité"];
    let checkSeq = 0;
    let itemSeq = 0;
    let modifierSeq = 0;
    let splitSeq = 0;
    let voidSeq = 0;
    let discountSeq = 0;
    let ticketSeq = 0;
    let ticketItemSeq = 0;
    let netSalesCents = 0;
    let splitChecksCount = 0;
    let compsCount = 0;
    let discountsCount = 0;
    let fiscalCount = 0;

    for (const session of sessions) {
      for (let localCheckIndex = 0; localCheckIndex < session.covers; localCheckIndex += 1) {
        const checkIndex = checkSeq;
        const seq = String(checkIndex + 1).padStart(6, "0");
        const orderId = `ord_mo_${seq}`;
        const checkId = `chk_mo_${seq}`;
        const openedAt = new Date(session.openedAt.getTime() + ordersRng.int(0, 2) * 60_000);
        const closedAt = session.closedAt;
        const itemCount = itemCounts[checkIndex] ?? 2;
        const voidPosition = voidPositionByCheck.get(checkIndex);

        let subtotalCents = 0;
        const checkItemsForKds: Array<{
          id: string;
          stationName: string;
          course: string;
        }> = [];

        for (let position = 0; position < itemCount; position += 1) {
          const menuItem = pickWeighted(ordersRng, orderingPool);
          itemSeq += 1;
          const orderItemId = `oit_mo_${String(itemSeq).padStart(7, "0")}`;
          const isVoid = voidPosition === position;
          let modifierDelta = 0;
          const modifierGroupCount = menuItem.modifierGroups.length;
          if (!isVoid && modifierGroupCount > 0 && ordersRng.chance(0.12)) {
            const group = ordersRng.pick(menuItem.modifierGroups);
            const option = ordersRng.pick(group.options);
            modifierSeq += 1;
            modifierDelta = option.priceDeltaCents;
            orderItemModifierRows.push([
              `oim_mo_${String(modifierSeq).padStart(6, "0")}`,
              TENANT_ORME,
              VENUE_ORME,
              orderItemId,
              option.id,
              option.priceDeltaCents,
            ]);
          }
          orderItemRows.push([
            orderItemId,
            TENANT_ORME,
            VENUE_ORME,
            orderId,
            menuItem.id,
            localCheckIndex + 1,
            menuItem.course,
            1,
            isVoid ? "voided" : "bumped",
            null,
            menuItem.priceCents,
            openedAt,
          ]);
          if (isVoid) {
            voidSeq += 1;
            voidLogRows.push([
              `vdl_mo_${String(voidSeq).padStart(5, "0")}`,
              TENANT_ORME,
              VENUE_ORME,
              orderItemId,
              ordersRng.pick(voidReasons),
              ordersRng.pick(SERVERS),
              null,
              closedAt,
            ]);
          } else {
            subtotalCents += menuItem.priceCents + modifierDelta;
            checkItemsForKds.push({
              id: orderItemId,
              stationName: menuItem.stationName,
              course: menuItem.course,
            });
          }
        }
        checkSeq += 1;

        let discountCents = 0;
        let discountType: "comp" | "discount" | null = null;
        if (compCheckSet.has(checkIndex)) {
          discountType = "comp";
          compsCount += 1;
        } else if (discountCheckSet.has(checkIndex)) {
          discountType = "discount";
          discountsCount += 1;
        }
        if (discountType) {
          discountSeq += 1;
          discountCents =
            discountType === "comp"
              ? Math.max(500, Math.min(subtotalCents, Math.round((subtotalCents * 0.15) / 50) * 50))
              : Math.max(200, Math.min(subtotalCents, Math.round(subtotalCents * 0.1)));
          discountRows.push([
            `dsc_mo_${String(discountSeq).padStart(5, "0")}`,
            TENANT_ORME,
            VENUE_ORME,
            checkId,
            discountType,
            discountCents,
            ordersRng.pick(discountType === "comp" ? compReasons : discountReasons),
            USERS.elise,
            closedAt,
          ]);
        }
        const serviceChargeCents =
          session.covers >= 8 ? Math.round((subtotalCents - discountCents) * 0.18) : 0;
        const totals = calculateCheckTotals({
          subtotalCents,
          discountCents,
          serviceChargeCents,
        });
        netSalesCents += totals.subtotalCents - totals.discountCents;
        const tipRate = Math.min(
          0.25,
          Math.max(
            0,
            0.175 + (ordersRng.next() + ordersRng.next() + ordersRng.next() - 1.5) * 0.03,
          ),
        );
        const tipCents = Math.round((totals.subtotalCents - totals.discountCents) * tipRate);

        orderRows.push([
          orderId,
          TENANT_ORME,
          VENUE_ORME,
          session.id,
          session.serverId,
          "closed",
          "dine_in",
          openedAt,
          closedAt,
        ]);
        checkRows.push([
          checkId,
          TENANT_ORME,
          VENUE_ORME,
          orderId,
          "closed",
          totals.subtotalCents,
          totals.discountCents,
          totals.gstCents,
          totals.qstCents,
          totals.taxCents,
          totals.serviceChargeCents,
          tipCents,
          totals.totalCents,
          openedAt,
          closedAt,
        ]);

        const cardPayment = ordersRng.chance(0.82);
        paymentRows.push([
          `pay_mo_${seq}`,
          TENANT_ORME,
          VENUE_ORME,
          checkId,
          cardPayment ? "moneris" : "cash",
          cardPayment ? `moneris_sbx_${seq}` : null,
          totals.totalCents,
          tipCents,
          "approved",
          closedAt,
        ]);

        if (splitCheckSet.has(checkIndex)) {
          splitChecksCount += 1;
          const ways = ordersRng.int(2, 8);
          const amounts = allocateSplit(totals.totalCents, ways);
          for (let wayIndex = 0; wayIndex < ways; wayIndex += 1) {
            splitSeq += 1;
            splitRows.push([
              `spl_mo_${String(splitSeq).padStart(6, "0")}`,
              TENANT_ORME,
              VENUE_ORME,
              checkId,
              wayIndex + 1,
              amounts[wayIndex] as number,
              "paid",
              closedAt,
            ]);
          }
        }

        fiscalCount += 1;
        fiscalRows.push([
          `fis_mo_${seq}`,
          TENANT_ORME,
          VENUE_ORME,
          "lightspeed",
          "invoice",
          `ls_sbx_${seq}`,
          null,
          sha256Hex(`${checkId}:${orderId}:${totals.totalCents}:${closedAt.toISOString()}`),
          totals.totalCents,
          closedAt,
        ]);

        // KDS tickets are retained only for the last 30 days of the seed window.
        if (localDateKey(openedAt) >= KDS_RETENTION_START) {
          const groups = new Map<
            string,
            Array<{ id: string; stationName: string; course: string }>
          >();
          for (const item of checkItemsForKds) {
            const groupKey = `${item.stationName}|${item.course}`;
            const existing = groups.get(groupKey);
            if (existing) {
              existing.push(item);
            } else {
              groups.set(groupKey, [item]);
            }
          }
          for (const groupItems of groups.values()) {
            const first = groupItems[0] as { stationName: string; course: string };
            ticketSeq += 1;
            const ticketId = `kds_mo_${String(ticketSeq).padStart(6, "0")}`;
            const firedAt = new Date(openedAt.getTime() + 30_000);
            const bumpedAt = new Date(firedAt.getTime() + ordersRng.int(2, 12) * 60_000);
            kdsTicketRows.push([
              ticketId,
              TENANT_ORME,
              VENUE_ORME,
              orderId,
              first.stationName,
              first.course,
              "bumped",
              firedAt,
              bumpedAt,
            ]);
            for (const item of groupItems) {
              ticketItemSeq += 1;
              kdsTicketItemRows.push([
                `kdi_mo_${String(ticketItemSeq).padStart(7, "0")}`,
                TENANT_ORME,
                VENUE_ORME,
                ticketId,
                item.id,
                "bumped",
                null,
              ]);
            }
          }
        }
      }
    }

    if (checkSeq !== 7560 || itemSeq !== 18_000) {
      throw new Error(`Seed count mismatch: checks=${checkSeq}, items=${itemSeq}`);
    }

    await insertRows(
      client,
      "order",
      [
        "id",
        "tenant_id",
        "venue_id",
        "table_session_id",
        "server_id",
        "status",
        "channel",
        "opened_at",
        "closed_at",
      ],
      orderRows,
    );
    await insertRows(
      client,
      "check",
      [
        "id",
        "tenant_id",
        "venue_id",
        "order_id",
        "status",
        "subtotal_cents",
        "discount_cents",
        "gst_cents",
        "qst_cents",
        "tax_cents",
        "service_charge_cents",
        "tip_cents",
        "total_cents",
        "created_at",
        "closed_at",
      ],
      checkRows,
    );
    await insertRows(
      client,
      "order_item",
      [
        "id",
        "tenant_id",
        "venue_id",
        "order_id",
        "menu_item_id",
        "seat",
        "course",
        "qty",
        "status",
        "notes",
        "price_cents",
        "created_at",
      ],
      orderItemRows,
    );
    await insertRows(
      client,
      "order_item_modifier",
      ["id", "tenant_id", "venue_id", "order_item_id", "modifier_option_id", "price_delta_cents"],
      orderItemModifierRows,
    );
    await insertRows(
      client,
      "payment",
      [
        "id",
        "tenant_id",
        "venue_id",
        "check_id",
        "provider",
        "provider_ref",
        "amount_cents",
        "tip_cents",
        "status",
        "created_at",
      ],
      paymentRows,
    );
    await insertRows(
      client,
      "check_split",
      ["id", "tenant_id", "venue_id", "check_id", "seat", "amount_cents", "status", "created_at"],
      splitRows,
    );
    await insertRows(
      client,
      "discount",
      [
        "id",
        "tenant_id",
        "venue_id",
        "check_id",
        "type",
        "amount_cents",
        "reason",
        "approved_by",
        "created_at",
      ],
      discountRows,
    );
    await insertRows(
      client,
      "void_log",
      [
        "id",
        "tenant_id",
        "venue_id",
        "order_item_id",
        "reason",
        "actor_id",
        "approved_by",
        "created_at",
      ],
      voidLogRows,
    );
    await insertRows(
      client,
      "fiscal_document",
      [
        "id",
        "tenant_id",
        "venue_id",
        "provider",
        "document_type",
        "external_id",
        "original_document_id",
        "payload_hash",
        "amount_cents",
        "created_at",
      ],
      fiscalRows,
    );
    await insertRows(
      client,
      "kds_ticket",
      [
        "id",
        "tenant_id",
        "venue_id",
        "order_id",
        "station",
        "course",
        "status",
        "fired_at",
        "bumped_at",
      ],
      kdsTicketRows,
    );
    await insertRows(
      client,
      "kds_ticket_item",
      ["id", "tenant_id", "venue_id", "ticket_id", "order_item_id", "status", "notes"],
      kdsTicketItemRows,
    );

    // -----------------------------------------------------------------------
    // Reservations (2,100 history + 38 today / 142 covers on 2027-03-26)
    // -----------------------------------------------------------------------
    const reservationRng = new SeededRandom(`${MAISON_ORME_RNG_SEED}:reservations`);
    const reservationPartySizes: number[] = [];
    for (const [size, count] of [
      [2, 882],
      [3, 420],
      [4, 420],
      [5, 126],
      [6, 126],
      [7, 63],
      [8, 63],
    ] as const) {
      for (let index = 0; index < count; index += 1) {
        reservationPartySizes.push(size);
      }
    }
    const shuffledPartySizes = reservationRng.shuffle(reservationPartySizes);
    const reservationStatusOrder = reservationRng.shuffle(
      Array.from({ length: 2100 }, (_, index) => index),
    );
    const statusByReservation = new Map<number, string>();
    reservationStatusOrder.forEach((reservationIndex, position) => {
      statusByReservation.set(
        reservationIndex,
        position < 252 ? "no_show" : position < 252 + 68 ? "cancelled" : "completed",
      );
    });

    // Guest pool seeded with named guests' visit counts plus random guests.
    const guestPool: string[] = [];
    for (let index = 0; index < NAMED_GUESTS.length; index += 1) {
      const named = NAMED_GUESTS[index] as (typeof NAMED_GUESTS)[number];
      const guestId = `gst_mo_${named.key}`;
      for (let visit = 0; visit < named.visits; visit += 1) {
        guestPool.push(guestId);
      }
    }
    while (guestPool.length < 2100) {
      guestPool.push(reservationRng.pick(guestIds));
    }
    const reservationGuests = reservationRng.shuffle(guestPool).slice(0, 2100);

    const reservationRows: SeedRow[] = [];
    const serviceDates = services.filter((service) => service.type !== "private");
    const serviceWeights: Array<readonly [ServiceDate, number]> = serviceDates.map((service) => [
      service,
      service.covers,
    ]);
    const sources: Array<readonly [string, number]> = [
      ["phone", 46],
      ["web", 17],
      ["instagram", 15],
      ["google", 14],
      ["walk_in", 8],
    ];
    const reservationNotes = [
      "",
      "",
      "",
      "Anniversaire",
      "VIP; près de la fenêtre",
      "Chaise haute",
      "Terrasse demandée",
      "Une allergie au gluten",
      "Dernier service",
    ];
    for (let index = 0; index < 2100; index += 1) {
      const service = weightedChoice(reservationRng, serviceWeights);
      const partySize = shuffledPartySizes[index] as number;
      const status = statusByReservation.get(index) ?? "completed";
      const dateIso = service.date.iso;
      let hour: number;
      let minute: number;
      if (service.type === "brunch") {
        const totalMinutes = 10 * 60 + reservationRng.int(0, 14) * 15;
        hour = Math.floor(totalMinutes / 60);
        minute = totalMinutes % 60;
      } else {
        const dow = weekday(dateIso);
        const lastSeating = dow === 5 || dow === 6 ? 21 * 60 + 45 : 21 * 60 + 15;
        const slot = 17 * 60 + reservationRng.int(0, Math.floor((lastSeating - 17 * 60) / 15)) * 15;
        hour = Math.floor(slot / 60);
        minute = slot % 60;
      }
      const startAt = localDateTime(dateIso, hour, minute);
      const durationMin = partySize <= 2 ? 80 : partySize <= 4 ? 105 : 130;
      const source = weightedChoice(reservationRng, sources);
      const table = pickServiceTable(reservationRng, tables.all, partySize, {
        allowPatio:
          service.type === "brunch" ||
          (service.date.iso >= "2027-05-01" && service.date.iso <= "2027-10-15"),
      });
      const leadDays = reservationRng.int(0, 14);
      const createdAt = new Date(startAt.getTime() - leadDays * 24 * 60 * 60 * 1000);
      const seatedAt =
        status === "completed"
          ? new Date(startAt.getTime() + reservationRng.int(-5, 15) * 60_000)
          : null;
      reservationRows.push([
        `res_mo_${String(index + 1).padStart(5, "0")}`,
        TENANT_ORME,
        VENUE_ORME,
        reservationGuests[index] ?? reservationRng.pick(guestIds),
        partySize,
        startAt,
        durationMin,
        status,
        source,
        table.id,
        reservationRng.chance(0.25) ? reservationRng.pick(reservationNotes) : null,
        seatedAt,
        createdAt,
      ]);
    }

    // Today's book (Friday 2027-03-26): 142 covers across 38 reservations.
    const todaySample: Array<{
      time: [number, number];
      party: number;
      table: string;
      source: string;
      notes: string | null;
      guestId: string;
    }> = [
      {
        time: [17, 0],
        party: 2,
        table: "D01",
        source: "web",
        notes: "Anniversaire",
        guestId: guestIdByName.get("Sophie & Marc Lavoie") as string,
      },
      {
        time: [17, 15],
        party: 4,
        table: "D04",
        source: "phone",
        notes: null,
        guestId: guestIdByName.get("Jean-François Roy") as string,
      },
      {
        time: [17, 30],
        party: 6,
        table: "D13",
        source: "phone",
        notes: "Une allergie au gluten",
        guestId: guestIdByName.get("Ana Pereira") as string,
      },
      {
        time: [17, 45],
        party: 2,
        table: "D02",
        source: "web",
        notes: "Première visite",
        guestId: guestIdByName.get("David & Sarah Kim") as string,
      },
      {
        time: [18, 0],
        party: 8,
        table: "D16",
        source: "phone",
        notes: "Approuvé par le gérant; service 18 %; allergie crustacés",
        guestId: guestIdByName.get("Famille Bouchard") as string,
      },
      {
        time: [18, 0],
        party: 4,
        table: "D07",
        source: "web",
        notes: null,
        guestId: guestIdByName.get("Marc-André Tremblay") as string,
      },
      {
        time: [18, 15],
        party: 2,
        table: "D05",
        source: "phone",
        notes: "VIP; préfère près de la fenêtre",
        guestId: guestIdByName.get("Camille & Luc Bertrand") as string,
      },
      {
        time: [18, 30],
        party: 4,
        table: "D10",
        source: "google",
        notes: null,
        guestId: reservationRng.pick(guestIds),
      },
      {
        time: [18, 45],
        party: 4,
        table: "PAT02",
        source: "web",
        notes: "Terrasse demandée",
        guestId: guestIdByName.get("Priya Sharma") as string,
      },
      {
        time: [19, 0],
        party: 4,
        table: "D05",
        source: "web",
        notes: null,
        guestId: reservationRng.pick(guestIds),
      },
      {
        time: [19, 15],
        party: 2,
        table: "D06",
        source: "web",
        notes: "English",
        guestId: guestIdByName.get("Emily & Tom Wilson") as string,
      },
      {
        time: [19, 30],
        party: 4,
        table: "D14",
        source: "phone",
        notes: "Chaise haute",
        guestId: guestIdByName.get("Nadia & Karim Benali") as string,
      },
      {
        time: [20, 0],
        party: 4,
        table: "D08",
        source: "web",
        notes: null,
        guestId: guestIdByName.get("Étienne Gagnon") as string,
      },
      {
        time: [20, 15],
        party: 2,
        table: "D03",
        source: "web",
        notes: null,
        guestId: reservationRng.pick(guestIds),
      },
      {
        time: [20, 45],
        party: 4,
        table: "D12",
        source: "phone",
        notes: null,
        guestId: reservationRng.pick(guestIds),
      },
      {
        time: [21, 15],
        party: 4,
        table: "D11",
        source: "web",
        notes: "Dernier service",
        guestId: reservationRng.pick(guestIds),
      },
      {
        time: [21, 45],
        party: 2,
        table: "D01",
        source: "web",
        notes: "Dernier service (ven)",
        guestId: reservationRng.pick(guestIds),
      },
    ];
    const todayAdditionalParties = [
      ...Array.from({ length: 6 }, () => 2),
      ...Array.from({ length: 11 }, () => 4),
      ...Array.from({ length: 4 }, () => 6),
    ];
    const todayPartySizes = [...todaySample.map((row) => row.party), ...todayAdditionalParties];
    const todayTablesFor = (party: number): string => {
      const matching = tables.all.filter(
        (table) => table.seats >= party && (table.seats === 2 ? party <= 2 : true),
      );
      return reservationRng.pick(matching).id;
    };
    const todayReservations: Array<{
      id: string;
      guestId: string;
      party: number;
      startAt: Date;
      tableId: string;
      source: string;
      notes: string | null;
      status: string;
    }> = [];
    todaySample.forEach((sample, index) => {
      todayReservations.push({
        id: `res_mo_today_${String(index + 1).padStart(2, "0")}`,
        guestId: sample.guestId,
        party: sample.party,
        startAt: localDateTime(LIVE_DATE, sample.time[0], sample.time[1]),
        tableId: tables.byLabel.get(sample.table) as string,
        source: sample.source,
        notes: sample.notes,
        status: "confirmed",
      });
    });
    const slotStartMinutes = 17 * 60;
    for (let index = 0; index < todayAdditionalParties.length; index += 1) {
      const party = todayAdditionalParties[index] as number;
      const slotIndex = index * 2;
      const minutes = slotStartMinutes + Math.floor(slotIndex / 2) * 15;
      const hour = Math.min(22, Math.floor(minutes / 60));
      const minute = minutes % 60;
      const guestId = reservationRng.pick(guestIds);
      todayReservations.push({
        id: `res_mo_today_${String(todaySample.length + index + 1).padStart(2, "0")}`,
        guestId,
        party,
        startAt: localDateTime(LIVE_DATE, hour, minute),
        tableId: todayTablesFor(party),
        source: weightedChoice(reservationRng, sources),
        notes: null,
        status: index < 5 ? "seated" : "confirmed",
      });
    }
    const todayCovers = todayPartySizes.reduce((sum, value) => sum + value, 0);
    if (todayReservations.length !== 38 || todayCovers !== 142) {
      throw new Error(
        `Today's book mismatch: rows=${todayReservations.length}, covers=${todayCovers}`,
      );
    }
    for (const reservation of todayReservations) {
      const createdAt = new Date(reservation.startAt.getTime() - 3 * 24 * 60 * 60 * 1000);
      reservationRows.push([
        reservation.id,
        TENANT_ORME,
        VENUE_ORME,
        reservation.guestId,
        reservation.party,
        reservation.startAt,
        reservation.party <= 2 ? 80 : reservation.party <= 4 ? 105 : 130,
        reservation.status,
        reservation.source,
        reservation.tableId,
        reservation.notes,
        reservation.status === "seated" ? reservation.startAt : null,
        createdAt,
      ]);
    }
    await insertRows(
      client,
      "reservation",
      [
        "id",
        "tenant_id",
        "venue_id",
        "guest_id",
        "party_size",
        "start_at",
        "duration_min",
        "status",
        "source",
        "table_id",
        "notes",
        "seated_at",
        "created_at",
      ],
      reservationRows,
    );

    // -----------------------------------------------------------------------
    // Waitlist (1,260 history with 18% conversion + 6 live parties at 19:10)
    // -----------------------------------------------------------------------
    const waitlistRng = new SeededRandom(`${MAISON_ORME_RNG_SEED}:waitlist`);
    const waitlistRows: SeedRow[] = [];
    const waitlistStatusOrder = waitlistRng.shuffle(
      Array.from({ length: 1260 }, (_, index) => index),
    );
    const waitlistStatusByIndex = new Map<number, string>();
    waitlistStatusOrder.forEach((entryIndex, position) => {
      waitlistStatusByIndex.set(
        entryIndex,
        position < 227 ? "seated" : position < 227 + 900 ? "left" : "removed",
      );
    });
    const waitlistParties = [2, 2, 2, 3, 3, 4, 4, 5, 6];
    for (let index = 0; index < 1260; index += 1) {
      const service = weightedChoice(waitlistRng, serviceWeights);
      const partySize = waitlistRng.pick(waitlistParties);
      const baseMinutes = service.type === "brunch" ? 10 * 60 + 30 : 17 * 60 + 30;
      const span = service.type === "brunch" ? 180 : 240;
      const minuteOffset = waitlistRng.int(0, Math.floor(span / 15)) * 15;
      const localMinutes = baseMinutes + minuteOffset;
      const createdAt = localDateTime(
        service.date.iso,
        Math.floor(localMinutes / 60),
        localMinutes % 60,
      );
      const quotedMin = 10 + partySize * 4 + waitlistRng.int(0, 2) * 5;
      const quotedMax = quotedMin + waitlistRng.int(1, 2) * 5;
      const status = waitlistStatusByIndex.get(index) ?? "left";
      const midpoint = (quotedMin + quotedMax) / 2;
      const actualWait = Math.max(5, Math.min(60, Math.round(midpoint + waitlistRng.int(-8, 8))));
      const seatedAt =
        status === "seated" ? new Date(createdAt.getTime() + actualWait * 60_000) : null;
      waitlistRows.push([
        `wtl_mo_${String(index + 1).padStart(5, "0")}`,
        TENANT_ORME,
        VENUE_ORME,
        waitlistRng.pick(guestIds),
        partySize,
        quotedMin,
        quotedMax,
        status,
        null,
        createdAt,
        seatedAt,
      ]);
    }
    const liveWaitlist = [
      { time: [18, 42], party: 3, quoted: [20, 30] },
      { time: [18, 55], party: 2, quoted: [15, 25] },
      { time: [19, 2], party: 4, quoted: [25, 35] },
      { time: [19, 5], party: 2, quoted: [20, 30] },
      { time: [19, 6], party: 5, quoted: [35, 45] },
      { time: [19, 8], party: 2, quoted: [20, 30] },
    ];
    liveWaitlist.forEach((entry, index) => {
      waitlistRows.push([
        `wtl_mo_live_${index + 1}`,
        TENANT_ORME,
        VENUE_ORME,
        guestIds[12 + index] as string,
        entry.party,
        entry.quoted[0] as number,
        entry.quoted[1] as number,
        "waiting",
        null,
        localDateTime(LIVE_DATE, entry.time[0] as number, entry.time[1] as number),
        null,
      ]);
    });
    await insertRows(
      client,
      "waitlist_entry",
      [
        "id",
        "tenant_id",
        "venue_id",
        "guest_id",
        "party_size",
        "quoted_min",
        "quoted_max",
        "status",
        "notes",
        "created_at",
        "seated_at",
      ],
      waitlistRows,
    );

    // Reconcile guest no_show_count with reservation history.
    await client.query(
      `update guest g
       set no_show_count = coalesce((
         select count(*) from reservation r where r.guest_id = g.id and r.status = 'no_show'
       ), 0)
       where g.tenant_id = $1`,
      [TENANT_ORME],
    );

    // -----------------------------------------------------------------------
    // 86 events: 144 historical (4 per dinner service)
    // -----------------------------------------------------------------------
    const eventRng = new SeededRandom(`${MAISON_ORME_RNG_SEED}:events`);
    const dinnerServices = services.filter((service) => service.type === "dinner");
    const typical86Items = [
      liveItemId("diner_v1", "huitres"),
      liveItemId("diner_v1", "boeuf"),
      liveItemId("diner_v1", "tarte_sucre"),
      liveItemId("diner_v1", "flan"),
    ];
    const event86Rows: SeedRow[] = [];
    let event86Seq = 0;
    for (const service of dinnerServices) {
      for (let index = 0; index < 4; index += 1) {
        event86Seq += 1;
        const baseMinutes = [18 * 60 + 40, 19 * 60 + 50, 20 * 60 + 30, 21 * 60][index] ?? 19 * 60;
        const startedMinutes = baseMinutes + eventRng.int(-10, 15);
        const startedAt = localDateTime(
          service.date.iso,
          Math.floor(startedMinutes / 60),
          startedMinutes % 60,
        );
        const endedAt = new Date(startedAt.getTime() + eventRng.int(35, 95) * 60_000);
        event86Rows.push([
          `iev_mo_${String(event86Seq).padStart(4, "0")}`,
          TENANT_ORME,
          VENUE_ORME,
          typical86Items[index] ?? (liveItemId("diner_v1", "huitres") as string),
          eventRng.pick([
            "Rupture d'approvisionnement",
            "Épuisé",
            "Vente terminée",
            "Problème de qualité",
          ]),
          startedAt,
          endedAt,
          eventRng.pick(CHEFS),
        ]);
      }
    }
    if (event86Rows.length !== 144) {
      throw new Error(`Expected 144 item_86 rows, got ${event86Rows.length}`);
    }
    await insertRows(
      client,
      "item_86",
      [
        "id",
        "tenant_id",
        "venue_id",
        "menu_item_id",
        "reason",
        "started_at",
        "ended_at",
        "actor_id",
      ],
      event86Rows,
    );

    // -----------------------------------------------------------------------
    // Shifts and section assignments for Friday 2027-03-26 dinner
    // -----------------------------------------------------------------------
    const shiftId = "sht_mo_20270326_dinner";
    await insertRows(
      client,
      "shift",
      ["id", "tenant_id", "venue_id", "name", "starts_at", "ends_at"],
      [
        [
          shiftId,
          TENANT_ORME,
          VENUE_ORME,
          "Service du soir",
          localDateTime(LIVE_DATE, 16, 45),
          localDateTime(LIVE_DATE, 23, 30),
        ],
      ],
    );
    const sectionId = (floorKey: string, code: string): string =>
      live.sectionIdByFloorCode[`${floorKey}:${code}`] as string;
    const sectionDefs = [
      { key: "salle:A", users: [USERS.julien, USERS.sophie] },
      { key: "salle:B", users: [USERS.marcus, USERS.lea] },
      { key: "bar:C", users: [USERS.emile, USERS.william, USERS.jade] },
      { key: "prive:D", users: [USERS.anais] },
      { key: "terrasse:C", users: [USERS.olivier] },
    ];
    const sectionAssignmentRows: SeedRow[] = [];
    let assignmentSeq = 0;
    for (const entry of sectionDefs) {
      const [floorKey, code] = entry.key.split(":") as [string, string];
      for (const userId of entry.users) {
        assignmentSeq += 1;
        sectionAssignmentRows.push([
          `sas_mo_${String(assignmentSeq).padStart(3, "0")}`,
          TENANT_ORME,
          VENUE_ORME,
          shiftId,
          sectionId(floorKey, code),
          userId,
        ]);
      }
    }
    await insertRows(
      client,
      "section_assignment",
      ["id", "tenant_id", "venue_id", "shift_id", "section_id", "user_id"],
      sectionAssignmentRows,
    );

    // -----------------------------------------------------------------------
    // Integrations, notifications, and seeded audit coverage
    // -----------------------------------------------------------------------
    const lastSyncAt = new Date("2027-03-21T03:00:00.000Z");
    await insertRows(
      client,
      "integration_connection",
      ["id", "tenant_id", "venue_id", "provider", "status", "credentials_ref", "last_sync_at"],
      [
        [
          "int_mo_lightspeed",
          TENANT_ORME,
          VENUE_ORME,
          "lightspeed",
          "connected",
          "vault://local-sandbox/lightspeed",
          lastSyncAt,
        ],
        [
          "int_mo_moneris",
          TENANT_ORME,
          VENUE_ORME,
          "moneris",
          "connected",
          "vault://local-sandbox/moneris",
          lastSyncAt,
        ],
        [
          "int_mo_quickbooks",
          TENANT_ORME,
          VENUE_ORME,
          "quickbooks",
          "connected",
          "vault://local-sandbox/quickbooks",
          lastSyncAt,
        ],
      ],
    );

    const notificationRows: SeedRow[] = [];
    for (let index = 0; index < 20; index += 1) {
      const isSms = index % 3 === 0;
      const guestId = guestIds[(index * 17) % guestIds.length] as string;
      const createdAt = new Date(
        localDateTime(LIVE_DATE, 9 + (index % 6), (index * 7) % 60).getTime() -
          2 * 24 * 60 * 60 * 1000,
      );
      notificationRows.push([
        `ntf_mo_${String(index + 1).padStart(4, "0")}`,
        TENANT_ORME,
        VENUE_ORME,
        guestId,
        isSms ? "sms" : "email",
        index % 2 === 0 ? "reservation_confirmation" : "reservation_reminder",
        "delivered",
        isSms ? `twilio_sbx_${index + 1}` : `postmark_sbx_${index + 1}`,
        JSON.stringify({ locale: "fr-CA", reservationDate: LIVE_DATE }),
        createdAt,
        createdAt,
      ]);
    }
    await insertRows(
      client,
      "notification",
      [
        "id",
        "tenant_id",
        "venue_id",
        "guest_id",
        "channel",
        "template",
        "status",
        "provider_ref",
        "payload",
        "sent_at",
        "created_at",
      ],
      notificationRows,
    );

    const auditRows: SeedRow[] = [];
    let auditSeq = 0;
    const addAudit = (
      action: string,
      entity: string,
      entityId: string | null,
      actorId: string,
      before: Record<string, unknown> | null,
      after: Record<string, unknown> | null,
      createdAt: Date,
    ): void => {
      auditSeq += 1;
      auditRows.push([
        `aud_seed_mo_${String(auditSeq).padStart(4, "0")}`,
        TENANT_ORME,
        VENUE_ORME,
        actorId,
        action,
        entity,
        entityId,
        before === null ? null : JSON.stringify(before),
        after === null ? null : JSON.stringify(after),
        "127.0.0.1",
        "seed",
        `seed-trace-${auditSeq}`,
        createdAt,
      ]);
    };
    for (const floorDef of ["Salle", "Bar", "Privé", "Terrasse"]) {
      addAudit(
        "floor.published",
        "floor",
        `flr_mo_${floorDef.toLowerCase()}`,
        USERS.elise,
        null,
        { name: floorDef, version: 1 },
        new Date("2027-01-10T15:00:00.000Z"),
      );
    }
    addAudit(
      "menu.price_changed",
      "menu_item",
      liveItemId("diner_v2_draft", "saumon"),
      USERS.elise,
      { priceCents: 3400, version: 1 },
      { priceCents: 3600, version: 2, status: "draft" },
      new Date("2027-01-15T16:00:00.000Z"),
    );
    addAudit(
      "settings.updated",
      "venue",
      VENUE_ORME,
      USERS.elise,
      { taxProfile: { gstRate: 5, qstRate: 9.975 } },
      {
        taxProfile: {
          gstRate: 5,
          qstRate: 9.975,
          tipsPreTax: true,
          serviceChargePartySize: 8,
          serviceChargeRate: 18,
        },
      },
      new Date("2027-01-12T14:00:00.000Z"),
    );
    addAudit(
      "role.changed",
      "membership",
      "mem_marcus_bell_ven_maison_orme",
      USERS.elise,
      { role: "server" },
      { role: "server", sections: ["B"], lead: true },
      new Date("2027-01-20T16:30:00.000Z"),
    );
    for (let index = 0; index < 20; index += 1) {
      addAudit(
        "item.86ed",
        "menu_item",
        typical86Items[index % 4] ?? null,
        USERS.marcAntoine,
        null,
        { reason: "Épuisé" },
        new Date(localDateTime(addDaysIso(HISTORY_START, index), 19, 0)),
      );
    }
    for (let index = 0; index < 10; index += 1) {
      addAudit(
        "check.comp",
        "check",
        `chk_mo_${String(100 + index).padStart(6, "0")}`,
        USERS.elise,
        null,
        { reason: "Geste commercial", approvedBy: USERS.elise },
        new Date(localDateTime(addDaysIso(HISTORY_START, index + 7), 20, 0)),
      );
    }
    for (let index = 0; index < 10; index += 1) {
      addAudit(
        "order.item.voided",
        "order_item",
        `oit_mo_${String(100 + index).padStart(7, "0")}`,
        USERS.julien,
        null,
        { reason: "Erreur de saisie" },
        new Date(localDateTime(addDaysIso(HISTORY_START, index + 14), 19, 30)),
      );
    }
    await insertRows(
      client,
      "audit_event",
      [
        "id",
        "tenant_id",
        "venue_id",
        "actor_id",
        "action",
        "entity",
        "entity_id",
        "before",
        "after",
        "ip",
        "device",
        "trace_id",
        "created_at",
      ],
      auditRows,
    );

    await client.query("commit");

    return {
      floors: live.floors.length + training.floors.length,
      tables: live.tables.length + training.tables.length,
      menuItems: live.menuItems.length + training.menuItems.length,
      guests: guests.length,
      reservations: reservationRows.length,
      waitlist: waitlistRows.length,
      sessions: sessions.length,
      orders: orderRows.length,
      checks: checkRows.length,
      orderItems: orderItemRows.length,
      splitChecks: splitChecksCount,
      checkSplits: splitRows.length,
      payments: paymentRows.length,
      fiscalDocuments: fiscalCount,
      voidLogs: voidLogRows.length,
      comps: compsCount,
      discounts: discountsCount,
      kdsTickets: kdsTicketRows.length,
      events86: event86Rows.length,
      auditEvents: auditRows.length,
      covers: totalCovers,
      netSalesCents,
    };
  } catch (error) {
    try {
      await client.query("rollback");
    } catch {
      // preserve original error
    }
    throw error;
  } finally {
    client.release();
  }
}

export const maisonOrmeBatch: SeedBatch = {
  key: MAISON_ORME_SEED_KEY,
  version: 3,
  checksum: "step-018-maison-orme-v3",
  description:
    "Deterministic Maison Orme dataset (floors, menus, guests, 6 weeks of service); v3 adds ingredients and recipe dependencies for ingredient-level 86",
  async run({ pool }) {
    const summary = await seedMaisonOrmeDataset(pool);
    return {
      details: { source: "packages/db/src/seed-maison-orme.ts", step: "STEP-007", ...summary },
    };
  },
};
