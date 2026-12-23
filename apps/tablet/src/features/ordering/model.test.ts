import { describe, expect, it } from "vitest";
import {
  addCartLine,
  allergenConflictsForAllergens,
  allergensForSelection,
  buildAllergenAcknowledgement,
  buildCartLine,
  buildSendPayload,
  canSendCart,
  cartLineIssues,
  cartSummary,
  categoryChipLabel,
  createIdempotencyKey,
  createQueuedSend,
  elapsedSecondsSince,
  enqueueQueuedSend,
  filteredMenuItems,
  formatElapsedCompact,
  groupCartLines,
  lineAllergenStatus,
  lineIssue,
  localizedName,
  menuItemById,
  normalizeSearchText,
  parseStoredCart,
  parseStoredIdList,
  parseStoredQueue,
  patchCartLine,
  queuedEntriesForSession,
  queuedPendingSummary,
  recordRecent,
  recordRecents,
  removeCartLine,
  removeQueuedSend,
  sortModifierGroups,
  substitutesForItem,
  toggleFavorite,
  toggleModifierOption,
  updateQueuedSend,
  validateModifierSelectionForItem,
} from "./model";
import type { OrderingCartLine, OrderingMenuItem, OrderingSnapshot, OrderingTable } from "./types";

function makeBurger(): OrderingMenuItem {
  return {
    id: "itm_burger",
    categoryId: "cat_plats",
    nameFr: "Burger Orme",
    nameEn: "Orme burger",
    descriptionFr: "Bœuf, cheddar, cornichon",
    descriptionEn: "Beef, cheddar, pickle",
    priceCents: 2200,
    taxClass: "prepared_food",
    allergens: ["wheat", "milk"],
    dietary: [],
    available: true,
    is86: false,
    kind: "food",
    defaultCourse: "main",
    stationId: "stn_chaud",
    stationName: "chaud",
    sortOrder: 1,
    modifierGroups: [
      {
        id: "grp_cuisson",
        nameFr: "Cuisson",
        nameEn: "Doneness",
        min: 1,
        max: 1,
        required: true,
        sortOrder: 1,
        options: [
          {
            id: "opt_saignant",
            nameFr: "Saignant",
            nameEn: "Rare",
            priceDeltaCents: 0,
            allergens: [],
            sortOrder: 1,
          },
          {
            id: "opt_bien",
            nameFr: "Bien cuit",
            nameEn: "Well done",
            priceDeltaCents: 0,
            allergens: [],
            sortOrder: 2,
          },
        ],
      },
      {
        id: "grp_ajouts",
        nameFr: "Ajouts",
        nameEn: "Add-ons",
        min: 0,
        max: 2,
        required: false,
        sortOrder: 2,
        options: [
          {
            id: "opt_bacon",
            nameFr: "Bacon",
            nameEn: "Bacon",
            priceDeltaCents: 300,
            allergens: ["sulphites"],
            sortOrder: 1,
          },
          {
            id: "opt_cheddar",
            nameFr: "Cheddar vieilli",
            nameEn: "Aged cheddar",
            priceDeltaCents: 200,
            allergens: ["milk"],
            sortOrder: 2,
          },
          {
            id: "opt_oeuf",
            nameFr: "Œuf",
            nameEn: "Egg",
            priceDeltaCents: 200,
            allergens: ["eggs"],
            sortOrder: 3,
          },
        ],
      },
    ],
  };
}

function makeItem(overrides: Partial<OrderingMenuItem>): OrderingMenuItem {
  return {
    id: "itm_poulet",
    categoryId: "cat_plats",
    nameFr: "Poulet rôti",
    nameEn: "Roast chicken",
    descriptionFr: "Jus brun",
    descriptionEn: "Pan jus",
    priceCents: 2800,
    taxClass: "prepared_food",
    allergens: [],
    dietary: [],
    available: true,
    is86: false,
    kind: "food",
    defaultCourse: "main",
    stationId: "stn_chaud",
    stationName: "chaud",
    sortOrder: 2,
    modifierGroups: [],
    ...overrides,
  };
}

const burger = makeBurger();
const poulet = makeItem({});
const salmon = makeItem({
  id: "itm_saumon",
  nameFr: "Saumon poêlé",
  nameEn: "Pan-seared salmon",
  priceCents: 3400,
  allergens: ["fish"],
  sortOrder: 3,
});
const fries = makeItem({
  id: "itm_frites",
  nameFr: "Frites maison",
  nameEn: "House fries",
  priceCents: 900,
  sortOrder: 4,
});
const tartare = makeItem({
  id: "itm_tartare",
  nameFr: "Tartare de bœuf",
  nameEn: "Beef tartare",
  priceCents: 2100,
  is86: true,
  sortOrder: 5,
});
const unavailable = makeItem({
  id: "itm_retire",
  nameFr: "Plat retiré",
  nameEn: "Removed dish",
  priceCents: 1900,
  available: false,
  sortOrder: 6,
});
const cocktail = makeItem({
  id: "itm_cocktail",
  categoryId: "cat_boissons",
  nameFr: "Cocktail du jour",
  nameEn: "Daily cocktail",
  priceCents: 1400,
  taxClass: "beverage",
  kind: "cocktail",
  defaultCourse: "drink",
  stationId: "stn_bar",
  stationName: "bar",
  sortOrder: 1,
});

function makeSnapshot(): OrderingSnapshot {
  return {
    venue: { id: "ven_1", name: "Maison Orme", timezone: "America/Toronto", currency: "CAD" },
    serverTime: "2027-03-26T23:42:00.000Z",
    tables: [],
    menu: {
      menus: [{ id: "menu_diner", name: "Dîner", locale: "fr-CA", version: 1 }],
      categories: [
        {
          id: "cat_plats",
          menuId: "menu_diner",
          menuName: "Dîner",
          name: "Plats principaux",
          nameEn: "Mains",
          sortOrder: 1,
          items: [burger, poulet, salmon, fries, tartare, unavailable],
        },
        {
          id: "cat_boissons",
          menuId: "menu_diner",
          menuName: "Dîner",
          name: "Boissons",
          nameEn: "Drinks",
          sortOrder: 2,
          items: [cocktail],
        },
      ],
    },
    items86: ["itm_tartare"],
    stations: [
      { id: "stn_chaud", name: "chaud" },
      { id: "stn_bar", name: "bar" },
    ],
  };
}

const tableWithAllergies: OrderingTable = {
  sessionId: "tses_1",
  tableId: "tbl_1",
  tableLabel: "D02",
  sectionName: "Façade",
  covers: 2,
  guestId: "gst_1",
  guestName: "Camille Tremblay",
  serverId: "usr_server",
  serverName: "Server A",
  openedAt: "2027-03-26T23:00:00.000Z",
  orderId: "ord_1",
  checkId: "chk_1",
  checkTotalCents: 0,
  allergies: [
    { allergen: "fish", severity: "severe" },
    { allergen: "lait", severity: "mild" },
  ],
};

const tableNoAllergies: OrderingTable = {
  ...tableWithAllergies,
  guestId: null,
  guestName: null,
  allergies: [],
};

function makeLine(overrides: Partial<OrderingCartLine> = {}): OrderingCartLine {
  return {
    ...buildCartLine({
      item: poulet,
      selectedOptionIds: [],
      seat: 1,
      course: "main",
      qty: 1,
    }),
    ...overrides,
  };
}

describe("ordering model", () => {
  it("localizes names and computes compact order timers", () => {
    expect(localizedName("Poulet rôti", "Roast chicken", "fr-CA")).toBe("Poulet rôti");
    expect(localizedName("Poulet rôti", "Roast chicken", "en-CA")).toBe("Roast chicken");
    expect(localizedName("Poulet rôti", null, "en-CA")).toBe("Poulet rôti");
    expect(
      elapsedSecondsSince("2027-03-26T23:12:00.000Z", Date.parse("2027-03-26T23:42:00.000Z")),
    ).toBe(30 * 60);
    expect(elapsedSecondsSince("bad", Date.now())).toBe(0);
    expect(formatElapsedCompact(0)).toBe("0m");
    expect(formatElapsedCompact(42 * 60 + 30)).toBe("42m");
    expect(formatElapsedCompact(65 * 60)).toBe("1h05");
  });

  it("validates modifier groups for required, min, and max rules and toggles options safely", () => {
    const required = validateModifierSelectionForItem(burger, []);
    expect(required.valid).toBe(false);
    expect(required.groups.grp_cuisson).toMatchObject({ count: 0, min: 1, issue: "required" });
    expect(required.groups.grp_ajouts).toMatchObject({ count: 0, issue: null });

    const tooMany = validateModifierSelectionForItem(burger, [
      "opt_saignant",
      "opt_bacon",
      "opt_cheddar",
      "opt_oeuf",
    ]);
    expect(tooMany.valid).toBe(false);
    expect(tooMany.groups.grp_ajouts).toMatchObject({ count: 3, max: 2, issue: "max" });

    const unknown = validateModifierSelectionForItem(burger, ["opt_saignant", "not_real"]);
    expect(unknown.valid).toBe(false);

    // Single-choice required group swaps options and never deselects to empty.
    let selected = toggleModifierOption(burger, [], "grp_cuisson", "opt_saignant");
    expect(selected).toEqual(["opt_saignant"]);
    selected = toggleModifierOption(burger, selected, "grp_cuisson", "opt_bien");
    expect(selected).toEqual(["opt_bien"]);
    expect(toggleModifierOption(burger, selected, "grp_cuisson", "opt_bien")).toEqual(["opt_bien"]);

    // Optional max-2 group toggles off and refuses a third selection.
    selected = toggleModifierOption(burger, selected, "grp_ajouts", "opt_bacon");
    selected = toggleModifierOption(burger, selected, "grp_ajouts", "opt_cheddar");
    expect(selected).toEqual(["opt_bien", "opt_bacon", "opt_cheddar"]);
    expect(toggleModifierOption(burger, selected, "grp_ajouts", "opt_oeuf")).toEqual(selected);
    expect(toggleModifierOption(burger, selected, "grp_ajouts", "opt_bacon")).toEqual([
      "opt_bien",
      "opt_cheddar",
    ]);

    const sorted = sortModifierGroups([...burger.modifierGroups].reverse());
    expect(sorted.map((group) => group.id)).toEqual(["grp_cuisson", "grp_ajouts"]);
  });

  it("snapshots cart line prices, modifier allergens, notes, and quantity", () => {
    const line = buildCartLine({
      id: "line_fixed",
      item: burger,
      selectedOptionIds: ["opt_saignant", "opt_bacon", "opt_cheddar", "opt_bacon"],
      seat: 2,
      course: "main",
      qty: 2,
      notes: `  ${"a".repeat(150)}  `,
    });
    expect(line).toMatchObject({
      id: "line_fixed",
      menuItemId: "itm_burger",
      seat: 2,
      course: "main",
      qty: 2,
      basePriceCents: 2200,
      unitPriceCents: 2700,
      held: false,
      allergenAcknowledgement: null,
    });
    expect(line.modifierOptionIds).toEqual(["opt_saignant", "opt_bacon", "opt_cheddar"]);
    expect(line.modifiers).toHaveLength(3);
    expect(line.modifiers[1]).toMatchObject({
      optionId: "opt_bacon",
      groupId: "grp_ajouts",
      groupNameFr: "Ajouts",
      groupNameEn: "Add-ons",
      priceDeltaCents: 300,
    });
    expect(line.notes).toHaveLength(120);
    expect(line.allergens).toEqual(["wheat", "milk", "sulphites"]);
    expect(allergensForSelection(burger, ["opt_oeuf"])).toEqual(["wheat", "milk", "eggs"]);
    expect(
      buildCartLine({ item: poulet, selectedOptionIds: [], seat: null, course: "main", qty: 99 })
        .qty,
    ).toBe(20);
  });

  it("keeps seat assignments when adding lines, toggles hold, edits, removes, and groups by course then seat", () => {
    const first = buildCartLine({
      id: "line_1",
      item: poulet,
      selectedOptionIds: [],
      seat: 1,
      course: "main",
      qty: 1,
    });
    const second = buildCartLine({
      id: "line_2",
      item: salmon,
      selectedOptionIds: [],
      seat: 2,
      course: "main",
      qty: 1,
    });
    const shared = buildCartLine({
      id: "line_3",
      item: fries,
      selectedOptionIds: [],
      seat: null,
      course: "starter",
      qty: 2,
    });
    let lines = addCartLine(addCartLine(addCartLine([], first), second), shared);
    expect(lines.map((line) => line.seat)).toEqual([1, 2, null]);
    expect(lines[0]?.seat).toBe(1);

    lines = patchCartLine(lines, "line_2", { held: true, qty: 3, notes: "Sans sel" });
    expect(lines[1]).toMatchObject({ seat: 2, held: true, qty: 3, notes: "Sans sel" });
    expect(lines[0]).toMatchObject({ seat: 1, held: false });

    const summary = cartSummary(lines);
    expect(summary).toMatchObject({
      lineCount: 3,
      itemCount: 6,
      subtotalCents: 2800 + 3400 * 3 + 900 * 2,
      heldCount: 1,
      sendableCount: 3,
    });
    const grouped = groupCartLines(lines);
    expect(grouped.map((group) => group.course)).toEqual(["starter", "main"]);
    expect(grouped[0]?.seats[0]?.seat).toBeNull();
    expect(grouped[1]?.seats.map((seat) => seat.seat)).toEqual([1, 2]);

    const removed = removeCartLine(lines, "line_1");
    expect(removed.map((line) => line.id)).toEqual(["line_2", "line_3"]);
  });

  it("matches guest allergies across FR/EN aliases and requires re-confirmation when an allergy is added mid-order", () => {
    const conflicts = allergenConflictsForAllergens(["fish", "milk"], tableWithAllergies);
    expect(conflicts).toEqual([
      { allergen: "fish", severity: "severe", guestId: "gst_1", guestName: "Camille Tremblay" },
      { allergen: "milk", severity: "mild", guestId: "gst_1", guestName: "Camille Tremblay" },
    ]);
    expect(allergenConflictsForAllergens(["fish"], tableNoAllergies)).toEqual([]);
    expect(normalizeSearchText("Crème brûlée")).toBe("creme brulee");

    const milkOnlyLine = makeLine({ allergens: ["milk"] });
    expect(lineAllergenStatus(milkOnlyLine, tableWithAllergies)).toMatchObject({
      needsConfirmation: true,
      needsManagerApproval: false,
      acknowledged: false,
      satisfied: false,
    });
    const mildAck = buildAllergenAcknowledgement({
      conflicts: lineAllergenStatus(milkOnlyLine, tableWithAllergies).conflicts,
      confirmedAt: "2027-03-26T23:05:00.000Z",
    });
    const acknowledgedMild = { ...milkOnlyLine, allergenAcknowledgement: mildAck };
    expect(lineAllergenStatus(acknowledgedMild, tableWithAllergies).satisfied).toBe(true);

    const severeLine = makeLine({ allergens: ["fish"] });
    const severeConflicts = lineAllergenStatus(severeLine, tableWithAllergies).conflicts;
    const severeAckNoPin = buildAllergenAcknowledgement({ conflicts: severeConflicts });
    expect(
      lineAllergenStatus(
        { ...severeLine, allergenAcknowledgement: severeAckNoPin },
        tableWithAllergies,
      ),
    ).toMatchObject({ needsManagerApproval: true, satisfied: false });

    // A new allergy added mid-order is not covered by the earlier partial acknowledgement.
    const fishAndMilk = makeLine({ allergens: ["fish", "milk"], allergenAcknowledgement: mildAck });
    const withNewAllergy = {
      ...tableWithAllergies,
      allergies: [...tableWithAllergies.allergies, { allergen: "sulphites", severity: "moderate" }],
    };
    expect(lineAllergenStatus(milkOnlyLine, withNewAllergy).acknowledged).toBe(false);
    expect(
      lineAllergenStatus(
        { ...fishAndMilk, allergens: ["fish", "milk", "sulphites"] },
        withNewAllergy,
      ),
    ).toMatchObject({ acknowledged: false, satisfied: false });
  });

  it("flags 86/unavailable items and allergen issues, blocks send when invalid, and builds payloads with approvals", () => {
    const snapshot = makeSnapshot();
    const tartareLine = makeLine({ menuItemId: "itm_tartare", allergens: [] });
    expect(lineIssue(tartareLine, snapshot, tableNoAllergies)?.code).toBe("item_86");

    const unavailableLine = makeLine({ menuItemId: "itm_retire", allergens: [] });
    expect(lineIssue(unavailableLine, snapshot, tableNoAllergies)?.code).toBe("item_unavailable");

    const missingLine = makeLine({ menuItemId: "itm_gone" });
    expect(lineIssue(missingLine, snapshot, tableNoAllergies)?.code).toBe("item_missing");

    const salmonLine = makeLine({ menuItemId: "itm_saumon", allergens: ["fish"] });
    expect(lineIssue(salmonLine, snapshot, tableWithAllergies)?.code).toBe(
      "allergen_confirmation_required",
    );
    const conflicts = lineAllergenStatus(salmonLine, tableWithAllergies).conflicts;
    const severeAck = buildAllergenAcknowledgement({ conflicts });
    expect(
      lineIssue({ ...salmonLine, allergenAcknowledgement: severeAck }, snapshot, tableWithAllergies)
        ?.code,
    ).toBe("manager_approval_required");
    const approvedAck = buildAllergenAcknowledgement({
      conflicts,
      approvalId: "apr_1",
      approverName: "Manager A",
    });
    const validSalmon = { ...salmonLine, allergenAcknowledgement: approvedAck };

    const chicken = makeLine({ id: "line_chicken", seat: 2 });
    const heldChicken = makeLine({ id: "line_held", held: true });
    const validLines = [chicken, heldChicken, validSalmon];
    const issues = cartLineIssues(validLines, snapshot, tableWithAllergies);
    expect(issues.size).toBe(0);
    expect(canSendCart(validLines, issues)).toBe(true);
    expect(canSendCart([], new Map())).toBe(false);
    expect(canSendCart([heldChicken], new Map())).toBe(false);
    expect(
      canSendCart(
        [...validLines, tartareLine],
        cartLineIssues([...validLines, tartareLine], snapshot, tableWithAllergies),
      ),
    ).toBe(false);

    const payload = buildSendPayload("tses_1", validLines, tableWithAllergies);
    expect(payload).toEqual({
      tableSessionId: "tses_1",
      items: [
        {
          menuItemId: "itm_poulet",
          seat: 2,
          course: "main",
          qty: 1,
          modifierOptionIds: [],
          allergenAcknowledged: false,
        },
        {
          menuItemId: "itm_saumon",
          seat: 1,
          course: "main",
          qty: 1,
          modifierOptionIds: [],
          allergenAcknowledged: true,
          approvalId: "apr_1",
        },
      ],
    });

    const mildTable: OrderingTable = {
      ...tableWithAllergies,
      allergies: [{ allergen: "milk", severity: "mild" }],
    };
    const milkLine = makeLine({ allergens: ["milk"] });
    const mildConflicts = lineAllergenStatus(milkLine, mildTable).conflicts;
    const mildAck = buildAllergenAcknowledgement({ conflicts: mildConflicts });
    const mildPayload = buildSendPayload(
      "tses_1",
      [{ ...milkLine, allergenAcknowledgement: mildAck }],
      mildTable,
    );
    expect(mildPayload.items[0]).toMatchObject({ allergenAcknowledged: true });
    expect(mildPayload.items[0]?.approvalId).toBeUndefined();
    expect(createIdempotencyKey()).toMatch(/^ord_[a-z0-9]{8,}$/);
  });

  it("searches accents-insensitively, filters favorites/recents/categories, and ranks safe substitutes", () => {
    const snapshot = makeSnapshot();
    const all = filteredMenuItems(snapshot, { kind: "all" }, "", [], []);
    expect(all).toHaveLength(7);
    expect(
      filteredMenuItems(snapshot, { kind: "all" }, "rôti", [], []).map((item) => item.id),
    ).toEqual(["itm_poulet"]);
    expect(
      filteredMenuItems(snapshot, { kind: "all" }, "CHEDDAR", [], []).map((item) => item.id),
    ).toEqual(["itm_burger"]);
    expect(
      filteredMenuItems(snapshot, { kind: "category", categoryId: "cat_boissons" }, "", [], []).map(
        (item) => item.id,
      ),
    ).toEqual(["itm_cocktail"]);
    expect(
      filteredMenuItems(snapshot, { kind: "favorites" }, "", ["itm_frites", "itm_poulet"], []).map(
        (item) => item.id,
      ),
    ).toEqual(["itm_poulet", "itm_frites"]);

    let favorites: string[] = [];
    favorites = toggleFavorite(favorites, "itm_poulet");
    favorites = toggleFavorite(favorites, "itm_frites");
    expect(favorites).toEqual(["itm_poulet", "itm_frites"]);
    favorites = toggleFavorite(favorites, "itm_poulet");
    expect(favorites).toEqual(["itm_frites"]);

    let recents: string[] = [];
    for (let index = 0; index < 10; index += 1) {
      recents = recordRecent(recents, `item_${index}`);
    }
    expect(recents).toHaveLength(8);
    expect(recents[0]).toBe("item_9");
    expect(recordRecent(recents, "item_7")[0]).toBe("item_7");
    expect(recordRecents(recents, ["itm_cocktail", "itm_poulet"])[0]).toBe("itm_poulet");
    expect(
      filteredMenuItems(snapshot, { kind: "recents" }, "", [], ["itm_cocktail", "itm_poulet"]).map(
        (item) => item.id,
      ),
    ).toEqual(["itm_cocktail", "itm_poulet"]);

    const item = menuItemById(snapshot, "itm_burger");
    expect(item?.nameFr).toBe("Burger Orme");
    const firstCategory = snapshot.menu.categories[0];
    expect(firstCategory ? categoryChipLabel(firstCategory, "en-CA") : null).toBe("Mains");

    // Tartare is 86 and unavailable item is not a candidate; salmon is unsafe for a fish allergy.
    const substitutes = substitutesForItem(burger, snapshot, tableWithAllergies);
    expect(substitutes.map((candidate) => candidate.id)).toEqual(["itm_poulet", "itm_frites"]);
    const allSubstitutes = substitutesForItem(burger, snapshot, null);
    expect(allSubstitutes.map((candidate) => candidate.id)).toEqual([
      "itm_poulet",
      "itm_saumon",
      "itm_frites",
    ]);
  });

  it("queues offline sends idempotently and persists/restores carts and queues safely", () => {
    const line = makeLine({ id: "line_offline" });
    const queued = createQueuedSend({
      idempotencyKey: "ord_key_12345678",
      sessionId: "tses_1",
      tableLabel: "D02",
      lines: [line],
      createdAt: "2027-03-26T23:30:00.000Z",
    });
    expect(queued).toMatchObject({
      idempotencyKey: "ord_key_12345678",
      attempts: 0,
      lastError: null,
    });
    let queue = enqueueQueuedSend([], queued);
    queue = enqueueQueuedSend(queue, queued);
    expect(queue).toHaveLength(1);
    queue = updateQueuedSend(queue, "ord_key_12345678", { attempts: 1, lastError: "network" });
    expect(queue[0]).toMatchObject({ attempts: 1, lastError: "network" });
    expect(queuedEntriesForSession(queue, "tses_1")).toHaveLength(1);
    expect(queuedEntriesForSession(queue, "tses_other")).toEqual([]);
    expect(queuedPendingSummary(queue)).toMatchObject({
      sendCount: 1,
      itemCount: 1,
      subtotalCents: 2800,
    });

    expect(parseStoredCart(JSON.stringify([line]))).toEqual([line]);
    expect(parseStoredQueue(JSON.stringify(queue))).toEqual(queue);
    expect(parseStoredCart("not json")).toEqual([]);
    expect(parseStoredCart(JSON.stringify([{ broken: true }, line]))).toEqual([line]);
    expect(parseStoredQueue(JSON.stringify([{ idempotencyKey: 1 }]))).toEqual([]);
    expect(parseStoredIdList(JSON.stringify(["a", "a", 2, "b"]))).toEqual(["a", "b"]);
    expect(parseStoredIdList(JSON.stringify(["a", "b", "c"]), 2)).toEqual(["a", "b"]);

    const cleared = removeQueuedSend(queue, "ord_key_12345678");
    expect(cleared).toEqual([]);
  });
});
