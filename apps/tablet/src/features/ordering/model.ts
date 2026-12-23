import type {
  AllergenAcknowledgement,
  AllergenSeverity,
  MenuFilter,
  OrderCourse,
  OrderingAllergenConflict,
  OrderingCartLine,
  OrderingLineIssue,
  OrderingMenuItem,
  OrderingModifierGroup,
  OrderingModifierOption,
  OrderingModifierSnapshot,
  OrderingQueuedSend,
  OrderingSendPayload,
  OrderingSendPayloadItem,
  OrderingSnapshot,
  OrderingTable,
} from "./types";

/**
 * Pure server-ordering model (DESIGN.md 9.7): seat/course defaults, modifier
 * min/max/required validation, allergen intersections with guest allergies,
 * local cart snapshots, 86 substitute suggestions, menu search/filtering, and
 * the offline send queue. No React Native imports so Node can unit-test it
 * (`pnpm --filter tablet test -- ordering`).
 */

export const ORDER_COURSES: ReadonlyArray<OrderCourse> = ["starter", "main", "dessert", "drink"];
export const MAX_RECENTS = 8;
export const MAX_LINE_QTY = 20;
export const MAX_NOTES_LENGTH = 120;
export const OFFLINE_UNDO_WINDOW_MS = 5_000;

const SEVERITY_RANK: Record<AllergenSeverity, number> = {
  mild: 1,
  moderate: 2,
  severe: 3,
};

const ALLERGEN_ALIASES: Record<string, string> = {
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

export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .replaceAll("œ", "oe")
    .replaceAll("æ", "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function canonicalAllergen(value: string): string {
  const normalized = normalizeSearchText(value);
  if (!normalized) {
    return "";
  }
  const alias = ALLERGEN_ALIASES[normalized];
  if (alias) {
    return alias;
  }
  const trimmed = value.trim().toLowerCase();
  return trimmed || normalized;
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

export function normalizeSeverity(value: string | null | undefined): AllergenSeverity {
  const normalized = (value ?? "").trim().toLowerCase();
  if (normalized === "mild" || normalized === "severe") {
    return normalized;
  }
  return "moderate";
}

export function randomLocalId(prefix: string): string {
  const cryptoObj = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  const raw =
    cryptoObj?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${raw.replaceAll("-", "").slice(0, 18)}`;
}

export function createIdempotencyKey(): string {
  const cryptoObj = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  const raw =
    cryptoObj?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}-${Math.random().toString(36).slice(2, 8)}`;
  return `ord_${raw.replaceAll("-", "").slice(0, 32)}`;
}

export function elapsedSecondsSince(openedAt: string, nowMs: number): number {
  const openedMs = Date.parse(openedAt);
  if (!Number.isFinite(openedMs)) {
    return 0;
  }
  return Math.max(0, Math.floor((nowMs - openedMs) / 1000));
}

/** Compact timer for the ordering header ("0m", "42m", "1h05"). */
export function formatElapsedCompact(seconds: number): string {
  const totalMinutes = Math.floor(Math.max(0, seconds) / 60);
  if (totalMinutes < 60) {
    return `${totalMinutes}m`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h${String(minutes).padStart(2, "0")}`;
}

export function localizedName(fr: string, en: string | null | undefined, locale: string): string {
  if (locale === "en-CA" && en && en.trim().length > 0) {
    return en;
  }
  return fr;
}

export function menuItemById(snapshot: OrderingSnapshot, itemId: string): OrderingMenuItem | null {
  for (const category of snapshot.menu.categories) {
    const found = category.items.find((item) => item.id === itemId);
    if (found) {
      return found;
    }
  }
  return null;
}

export function allMenuItems(snapshot: OrderingSnapshot): OrderingMenuItem[] {
  return snapshot.menu.categories.flatMap((category) => category.items);
}

export function isMenuItemSoldOut(
  item: Pick<OrderingMenuItem, "id" | "is86" | "available">,
  items86: ReadonlySet<string>,
): boolean {
  return items86.has(item.id) || item.is86 || !item.available;
}

export function isMenuItem86(
  item: Pick<OrderingMenuItem, "id" | "is86">,
  items86: ReadonlySet<string>,
): boolean {
  return items86.has(item.id) || item.is86;
}

// ---------------------------------------------------------------------------
// Modifier selection rules (min/max/required)
// ---------------------------------------------------------------------------

export interface ModifierGroupSelectionState {
  count: number;
  min: number;
  max: number | null;
  issue: "required" | "min" | "max" | null;
}

export interface ModifierSelectionValidation {
  valid: boolean;
  groups: Record<string, ModifierGroupSelectionState>;
}

export function effectiveGroupMin(group: Pick<OrderingModifierGroup, "min" | "required">): number {
  return group.required ? Math.max(1, group.min) : Math.max(0, group.min);
}

export function selectedCountInGroup(
  group: Pick<OrderingModifierGroup, "id" | "options">,
  selectedOptionIds: ReadonlyArray<string>,
): number {
  const groupOptions = new Set(group.options.map((option) => option.id));
  const seen = new Set<string>();
  let count = 0;
  for (const optionId of selectedOptionIds) {
    if (groupOptions.has(optionId) && !seen.has(optionId)) {
      seen.add(optionId);
      count += 1;
    }
  }
  return count;
}

export function validateModifierSelectionForItem(
  item: Pick<OrderingMenuItem, "modifierGroups">,
  selectedOptionIds: ReadonlyArray<string>,
): ModifierSelectionValidation {
  const knownOptions = new Set(
    item.modifierGroups.flatMap((group) => group.options.map((option) => option.id)),
  );
  const validIds = new Set(selectedOptionIds.filter((id) => knownOptions.has(id)));
  const groups: Record<string, ModifierGroupSelectionState> = {};
  let valid = selectedOptionIds.every((id) => knownOptions.has(id));

  for (const group of item.modifierGroups) {
    const count = group.options.reduce(
      (sum, option) => (validIds.has(option.id) ? sum + 1 : sum),
      0,
    );
    const min = effectiveGroupMin(group);
    let issue: ModifierGroupSelectionState["issue"] = null;
    if (count < min) {
      issue = count === 0 && min === 1 && group.required ? "required" : "min";
    } else if (group.max !== null && count > group.max) {
      issue = "max";
    }
    if (issue) {
      valid = false;
    }
    groups[group.id] = { count, min, max: group.max, issue };
  }
  return { valid, groups };
}

/** Applies one tap on an option row, enforcing radio groups and max selections. */
export function toggleModifierOption(
  item: Pick<OrderingMenuItem, "modifierGroups">,
  selectedOptionIds: ReadonlyArray<string>,
  groupId: string,
  optionId: string,
): string[] {
  const group = item.modifierGroups.find((candidate) => candidate.id === groupId);
  if (!group?.options.some((option) => option.id === optionId)) {
    return [...selectedOptionIds];
  }
  const groupOptionIds = new Set(group.options.map((option) => option.id));
  const current = [...new Set(selectedOptionIds)];
  const count = selectedCountInGroup(group, current);
  const min = effectiveGroupMin(group);

  if (group.max === 1) {
    if (current.includes(optionId)) {
      if (count - 1 < min) {
        return current;
      }
      return current.filter((id) => id !== optionId);
    }
    return [...current.filter((id) => !groupOptionIds.has(id)), optionId];
  }

  if (current.includes(optionId)) {
    if (count - 1 < min) {
      return current;
    }
    return current.filter((id) => id !== optionId);
  }
  if (group.max !== null && count >= group.max) {
    return current;
  }
  return [...current, optionId];
}

// ---------------------------------------------------------------------------
// Cart lines and totals
// ---------------------------------------------------------------------------

export interface BuildCartLineInput {
  id?: string;
  item: OrderingMenuItem;
  selectedOptionIds: ReadonlyArray<string>;
  seat: number | null;
  course: OrderCourse;
  qty: number;
  notes?: string;
  held?: boolean;
  allergenAcknowledgement?: AllergenAcknowledgement | null;
}

export function normalizeNotes(value: string | undefined): string {
  return (value ?? "").trim().slice(0, MAX_NOTES_LENGTH);
}

export function normalizeQty(value: number): number {
  if (!Number.isFinite(value)) {
    return 1;
  }
  return Math.min(MAX_LINE_QTY, Math.max(1, Math.round(value)));
}

export function normalizeSeat(value: number | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (!Number.isFinite(value)) {
    return null;
  }
  const seat = Math.round(value);
  return seat >= 1 ? seat : null;
}

export function modifiersForSelection(
  item: Pick<OrderingMenuItem, "modifierGroups">,
  selectedOptionIds: ReadonlyArray<string>,
): OrderingModifierSnapshot[] {
  const byId = new Map<string, { group: OrderingModifierGroup; option: OrderingModifierOption }>();
  for (const group of item.modifierGroups) {
    for (const option of group.options) {
      byId.set(option.id, { group, option });
    }
  }
  const seen = new Set<string>();
  const result: OrderingModifierSnapshot[] = [];
  for (const optionId of selectedOptionIds) {
    if (seen.has(optionId)) {
      continue;
    }
    const found = byId.get(optionId);
    if (!found) {
      continue;
    }
    seen.add(optionId);
    result.push({
      optionId,
      groupId: found.group.id,
      groupNameFr: found.group.nameFr,
      groupNameEn: found.group.nameEn,
      nameFr: found.option.nameFr,
      nameEn: found.option.nameEn,
      priceDeltaCents: found.option.priceDeltaCents,
      allergens: canonicalAllergens(found.option.allergens),
    });
  }
  return result;
}

export function allergensForSelection(
  item: Pick<OrderingMenuItem, "allergens" | "modifierGroups">,
  selectedOptionIds: ReadonlyArray<string>,
): string[] {
  const modifiers = modifiersForSelection(item, selectedOptionIds);
  return canonicalAllergens([
    ...item.allergens,
    ...modifiers.flatMap((modifier) => modifier.allergens),
  ]);
}

export function buildCartLine(input: BuildCartLineInput): OrderingCartLine {
  const modifiers = modifiersForSelection(input.item, input.selectedOptionIds);
  const modifierDelta = modifiers.reduce((sum, modifier) => sum + modifier.priceDeltaCents, 0);
  return {
    id: input.id ?? randomLocalId("line"),
    menuItemId: input.item.id,
    nameFr: input.item.nameFr,
    nameEn: input.item.nameEn,
    categoryId: input.item.categoryId,
    stationId: input.item.stationId,
    stationName: input.item.stationName,
    seat: normalizeSeat(input.seat),
    course: input.course,
    qty: normalizeQty(input.qty),
    notes: normalizeNotes(input.notes),
    modifiers,
    modifierOptionIds: modifiers.map((modifier) => modifier.optionId),
    basePriceCents: input.item.priceCents,
    unitPriceCents: input.item.priceCents + modifierDelta,
    allergens: canonicalAllergens([
      ...input.item.allergens,
      ...modifiers.flatMap((modifier) => modifier.allergens),
    ]),
    held: input.held === true,
    allergenAcknowledgement: input.allergenAcknowledgement ?? null,
  };
}

export function addCartLine(
  lines: ReadonlyArray<OrderingCartLine>,
  line: OrderingCartLine,
): OrderingCartLine[] {
  return [...lines, line];
}

export function replaceCartLine(
  lines: ReadonlyArray<OrderingCartLine>,
  lineId: string,
  nextLine: OrderingCartLine,
): OrderingCartLine[] {
  return lines.map((line) => (line.id === lineId ? nextLine : line));
}

export function patchCartLine(
  lines: ReadonlyArray<OrderingCartLine>,
  lineId: string,
  patch: Partial<Pick<OrderingCartLine, "qty" | "notes" | "held" | "seat" | "course">>,
): OrderingCartLine[] {
  return lines.map((line) => {
    if (line.id !== lineId) {
      return line;
    }
    return {
      ...line,
      ...(patch.qty !== undefined ? { qty: normalizeQty(patch.qty) } : {}),
      ...(patch.notes !== undefined ? { notes: normalizeNotes(patch.notes) } : {}),
      ...(patch.held !== undefined ? { held: patch.held } : {}),
      ...(patch.seat !== undefined ? { seat: normalizeSeat(patch.seat) } : {}),
      ...(patch.course !== undefined ? { course: patch.course } : {}),
    };
  });
}

export function removeCartLine(
  lines: ReadonlyArray<OrderingCartLine>,
  lineId: string,
): OrderingCartLine[] {
  return lines.filter((line) => line.id !== lineId);
}

export interface CartSummary {
  lineCount: number;
  itemCount: number;
  subtotalCents: number;
  heldCount: number;
  sendableCount: number;
}

export function cartSummary(lines: ReadonlyArray<OrderingCartLine>): CartSummary {
  return lines.reduce<CartSummary>(
    (summary, line) => ({
      lineCount: summary.lineCount + 1,
      itemCount: summary.itemCount + line.qty,
      subtotalCents: summary.subtotalCents + line.unitPriceCents * line.qty,
      heldCount: summary.heldCount + (line.held ? 1 : 0),
      sendableCount: summary.sendableCount + (line.held ? 0 : line.qty),
    }),
    { lineCount: 0, itemCount: 0, subtotalCents: 0, heldCount: 0, sendableCount: 0 },
  );
}

export function cartLinesPayloadTotal(lines: ReadonlyArray<OrderingCartLine>): number {
  return lines.reduce((sum, line) => sum + line.unitPriceCents * line.qty, 0);
}

/** Groups cart lines by course, then seat (shared `null` last). */
export function groupCartLines(lines: ReadonlyArray<OrderingCartLine>): Array<{
  course: OrderCourse;
  seats: Array<{ seat: number | null; lines: OrderingCartLine[] }>;
}> {
  const groups: Array<{
    course: OrderCourse;
    seats: Array<{ seat: number | null; lines: OrderingCartLine[] }>;
  }> = [];
  for (const course of ORDER_COURSES) {
    const courseLines = lines.filter((line) => line.course === course);
    if (courseLines.length === 0) {
      continue;
    }
    const seatMap = new Map<number | null, OrderingCartLine[]>();
    for (const line of courseLines) {
      const seat = line.seat;
      const list = seatMap.get(seat) ?? [];
      list.push(line);
      seatMap.set(seat, list);
    }
    const seats = [...seatMap.entries()]
      .sort(([left], [right]) => {
        if (left === null) {
          return 1;
        }
        if (right === null) {
          return -1;
        }
        return left - right;
      })
      .map(([seat, seatLines]) => ({ seat, lines: seatLines }));
    groups.push({ course, seats });
  }
  return groups;
}

// ---------------------------------------------------------------------------
// Allergen intersections and acknowledgements
// ---------------------------------------------------------------------------

export function allergenConflictsForAllergens(
  allergens: ReadonlyArray<string>,
  table: Pick<OrderingTable, "guestId" | "guestName" | "allergies"> | null | undefined,
): OrderingAllergenConflict[] {
  if (!table || table.allergies.length === 0) {
    return [];
  }
  const itemTokens = new Set(
    canonicalAllergens(allergens).filter((allergen) => allergen !== "varies"),
  );
  if (itemTokens.size === 0) {
    return [];
  }
  const conflicts: OrderingAllergenConflict[] = [];
  for (const allergy of table.allergies) {
    const allergen = canonicalAllergen(allergy.allergen);
    if (!allergen || allergen === "varies" || !itemTokens.has(allergen)) {
      continue;
    }
    conflicts.push({
      allergen,
      severity: normalizeSeverity(allergy.severity),
      guestId: table.guestId,
      guestName: table.guestName,
    });
  }
  return conflicts.sort((left, right) => {
    const rank = SEVERITY_RANK[right.severity] - SEVERITY_RANK[left.severity];
    return rank !== 0 ? rank : left.allergen.localeCompare(right.allergen);
  });
}

export function lineAllergenConflicts(
  line: Pick<OrderingCartLine, "allergens">,
  table: Pick<OrderingTable, "guestId" | "guestName" | "allergies"> | null | undefined,
): OrderingAllergenConflict[] {
  return allergenConflictsForAllergens(line.allergens, table);
}

export interface LineAllergenStatus {
  conflicts: OrderingAllergenConflict[];
  needsConfirmation: boolean;
  needsManagerApproval: boolean;
  acknowledged: boolean;
  satisfied: boolean;
}

export function lineAllergenStatus(
  line: Pick<OrderingCartLine, "allergens" | "allergenAcknowledgement">,
  table: Pick<OrderingTable, "guestId" | "guestName" | "allergies"> | null | undefined,
): LineAllergenStatus {
  const conflicts = lineAllergenConflicts(line, table);
  if (conflicts.length === 0) {
    return {
      conflicts: [],
      needsConfirmation: false,
      needsManagerApproval: false,
      acknowledged: true,
      satisfied: true,
    };
  }
  const needsManagerApproval = conflicts.some((conflict) => conflict.severity === "severe");
  const ack = line.allergenAcknowledgement;
  const acknowledgedAllergens = new Set(canonicalAllergens(ack?.acknowledgedAllergens ?? []));
  const acknowledged = conflicts.every((conflict) => acknowledgedAllergens.has(conflict.allergen));
  const approved = !needsManagerApproval || Boolean(ack?.approvalId);
  return {
    conflicts,
    needsConfirmation: true,
    needsManagerApproval,
    acknowledged,
    satisfied: acknowledged && approved,
  };
}

export function buildAllergenAcknowledgement(input: {
  conflicts: ReadonlyArray<OrderingAllergenConflict>;
  approvalId?: string | null;
  approverName?: string | null;
  confirmedAt?: string;
}): AllergenAcknowledgement {
  return {
    acknowledgedAllergens: canonicalAllergens(input.conflicts.map((conflict) => conflict.allergen)),
    approvalId: input.approvalId ?? null,
    approverName: input.approverName ?? null,
    confirmedAt: input.confirmedAt ?? new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Line validity, send payload, substitutes
// ---------------------------------------------------------------------------

export function lineIssue(
  line: OrderingCartLine,
  snapshot: OrderingSnapshot,
  table: Pick<OrderingTable, "guestId" | "guestName" | "allergies"> | null | undefined,
): OrderingLineIssue | null {
  const item = menuItemById(snapshot, line.menuItemId);
  const items86 = new Set(snapshot.items86);
  if (!item) {
    return { lineId: line.id, code: "item_missing", conflicts: [] };
  }
  if (isMenuItem86(item, items86)) {
    return { lineId: line.id, code: "item_86", conflicts: [] };
  }
  if (!item.available) {
    return { lineId: line.id, code: "item_unavailable", conflicts: [] };
  }
  const status = lineAllergenStatus(line, table);
  if (status.satisfied) {
    return null;
  }
  if (!status.acknowledged) {
    return {
      lineId: line.id,
      code: "allergen_confirmation_required",
      conflicts: status.conflicts,
    };
  }
  return {
    lineId: line.id,
    code: "manager_approval_required",
    conflicts: status.conflicts,
  };
}

export function cartLineIssues(
  lines: ReadonlyArray<OrderingCartLine>,
  snapshot: OrderingSnapshot,
  table: Pick<OrderingTable, "guestId" | "guestName" | "allergies"> | null | undefined,
): Map<string, OrderingLineIssue> {
  const issues = new Map<string, OrderingLineIssue>();
  for (const line of lines) {
    const issue = lineIssue(line, snapshot, table);
    if (issue) {
      issues.set(line.id, issue);
    }
  }
  return issues;
}

export function canSendCart(
  lines: ReadonlyArray<OrderingCartLine>,
  issues: ReadonlyMap<string, OrderingLineIssue>,
): boolean {
  if (lines.length === 0 || lines.every((line) => line.held)) {
    return false;
  }
  return issues.size === 0;
}

export function buildSendPayload(
  sessionId: string,
  lines: ReadonlyArray<OrderingCartLine>,
  table: Pick<OrderingTable, "guestId" | "guestName" | "allergies">,
): OrderingSendPayload {
  const items: OrderingSendPayloadItem[] = [];
  for (const line of lines) {
    if (line.held) {
      continue;
    }
    const conflicts = lineAllergenConflicts(line, table);
    const needsManagerApproval = conflicts.some((conflict) => conflict.severity === "severe");
    const item: OrderingSendPayloadItem = {
      menuItemId: line.menuItemId,
      seat: line.seat,
      course: line.course,
      qty: line.qty,
      modifierOptionIds: [...line.modifierOptionIds],
      allergenAcknowledged: conflicts.length > 0 && line.allergenAcknowledgement !== null,
    };
    const notes = line.notes.trim();
    if (notes.length > 0) {
      item.notes = notes;
    }
    if (needsManagerApproval && line.allergenAcknowledgement?.approvalId) {
      item.approvalId = line.allergenAcknowledgement.approvalId;
    }
    items.push(item);
  }
  return { tableSessionId: sessionId, items };
}

export function substitutesForItem(
  item: Pick<OrderingMenuItem, "id" | "categoryId">,
  snapshot: OrderingSnapshot,
  table?: Pick<OrderingTable, "guestId" | "guestName" | "allergies"> | null,
): OrderingMenuItem[] {
  const items86 = new Set(snapshot.items86);
  const candidates = allMenuItems(snapshot).filter(
    (candidate) =>
      candidate.id !== item.id &&
      candidate.categoryId === item.categoryId &&
      !isMenuItemSoldOut(candidate, items86),
  );
  if (candidates.length === 0) {
    return [];
  }
  if (!table || table.allergies.length === 0) {
    return candidates.slice(0, 3);
  }
  const safe = candidates.filter(
    (candidate) => allergenConflictsForAllergens(candidate.allergens, table).length === 0,
  );
  return (safe.length > 0 ? safe : candidates).slice(0, 3);
}

// ---------------------------------------------------------------------------
// Menu search, categories, favorites, recents
// ---------------------------------------------------------------------------

export function toggleFavorite(favorites: ReadonlyArray<string>, itemId: string): string[] {
  return favorites.includes(itemId)
    ? favorites.filter((id) => id !== itemId)
    : [...favorites, itemId];
}

export function recordRecent(recents: ReadonlyArray<string>, itemId: string): string[] {
  return [itemId, ...recents.filter((id) => id !== itemId)].slice(0, MAX_RECENTS);
}

export function recordRecents(
  recents: ReadonlyArray<string>,
  itemIds: ReadonlyArray<string>,
): string[] {
  let next = [...recents];
  for (const itemId of itemIds) {
    next = [itemId, ...next.filter((id) => id !== itemId)];
  }
  return next.slice(0, MAX_RECENTS);
}

function matchesQuery(item: OrderingMenuItem, normalizedQuery: string): boolean {
  if (!normalizedQuery) {
    return true;
  }
  const haystack = normalizeSearchText(
    `${item.nameFr} ${item.nameEn} ${item.descriptionFr} ${item.descriptionEn}`,
  );
  return haystack.includes(normalizedQuery);
}

export function filteredMenuItems(
  snapshot: OrderingSnapshot,
  filter: MenuFilter,
  query: string,
  favorites: ReadonlyArray<string>,
  recents: ReadonlyArray<string>,
): OrderingMenuItem[] {
  const items = allMenuItems(snapshot);
  const favoriteSet = new Set(favorites);
  const recentOrder = new Map(recents.map((id, index) => [id, index]));
  let selected: OrderingMenuItem[];
  if (filter.kind === "favorites") {
    selected = items.filter((item) => favoriteSet.has(item.id));
  } else if (filter.kind === "recents") {
    selected = items
      .filter((item) => recentOrder.has(item.id))
      .sort((left, right) => (recentOrder.get(left.id) ?? 0) - (recentOrder.get(right.id) ?? 0));
  } else if (filter.kind === "category") {
    selected = items.filter((item) => item.categoryId === filter.categoryId);
  } else {
    selected = items;
  }
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) {
    return selected;
  }
  return selected.filter((item) => matchesQuery(item, normalizedQuery));
}

export function categoryChipLabel(
  category: Pick<OrderingSnapshot["menu"]["categories"][number], "name" | "nameEn">,
  locale: string,
): string {
  return localizedName(category.name, category.nameEn, locale);
}

export function sortModifierGroups(
  groups: ReadonlyArray<OrderingModifierGroup>,
): OrderingModifierGroup[] {
  return [...groups].sort((left, right) => {
    const leftRequired = effectiveGroupMin(left) > 0 ? 0 : 1;
    const rightRequired = effectiveGroupMin(right) > 0 ? 0 : 1;
    if (leftRequired !== rightRequired) {
      return leftRequired - rightRequired;
    }
    if (left.sortOrder !== right.sortOrder) {
      return left.sortOrder - right.sortOrder;
    }
    return left.id.localeCompare(right.id);
  });
}

// ---------------------------------------------------------------------------
// Offline queue
// ---------------------------------------------------------------------------

export function createQueuedSend(input: {
  idempotencyKey: string;
  sessionId: string;
  tableLabel: string;
  lines: ReadonlyArray<OrderingCartLine>;
  createdAt?: string;
  lastError?: string | null;
}): OrderingQueuedSend {
  return {
    idempotencyKey: input.idempotencyKey,
    sessionId: input.sessionId,
    tableLabel: input.tableLabel,
    createdAt: input.createdAt ?? new Date().toISOString(),
    lines: input.lines.map((line) => ({
      ...line,
      modifiers: line.modifiers.map((modifier) => ({ ...modifier })),
      modifierOptionIds: [...line.modifierOptionIds],
      allergens: [...line.allergens],
      allergenAcknowledgement: line.allergenAcknowledgement
        ? {
            ...line.allergenAcknowledgement,
            acknowledgedAllergens: [...line.allergenAcknowledgement.acknowledgedAllergens],
          }
        : null,
    })),
    attempts: 0,
    lastError: input.lastError ?? null,
  };
}

export function enqueueQueuedSend(
  queue: ReadonlyArray<OrderingQueuedSend>,
  entry: OrderingQueuedSend,
): OrderingQueuedSend[] {
  if (queue.some((candidate) => candidate.idempotencyKey === entry.idempotencyKey)) {
    return [...queue];
  }
  return [...queue, entry];
}

export function removeQueuedSend(
  queue: ReadonlyArray<OrderingQueuedSend>,
  idempotencyKey: string,
): OrderingQueuedSend[] {
  return queue.filter((entry) => entry.idempotencyKey !== idempotencyKey);
}

export function updateQueuedSend(
  queue: ReadonlyArray<OrderingQueuedSend>,
  idempotencyKey: string,
  patch: Partial<Pick<OrderingQueuedSend, "attempts" | "lastError">>,
): OrderingQueuedSend[] {
  return queue.map((entry) =>
    entry.idempotencyKey === idempotencyKey
      ? {
          ...entry,
          ...(patch.attempts !== undefined ? { attempts: patch.attempts } : {}),
          ...(patch.lastError !== undefined ? { lastError: patch.lastError } : {}),
        }
      : entry,
  );
}

export function queuedEntriesForSession(
  queue: ReadonlyArray<OrderingQueuedSend>,
  sessionId: string | null,
): OrderingQueuedSend[] {
  if (!sessionId) {
    return [];
  }
  return queue.filter((entry) => entry.sessionId === sessionId);
}

export function queuedPendingSummary(queue: ReadonlyArray<OrderingQueuedSend>): {
  sendCount: number;
  itemCount: number;
  subtotalCents: number;
} {
  let sendCount = 0;
  let itemCount = 0;
  let subtotalCents = 0;
  for (const entry of queue) {
    sendCount += 1;
    const summary = cartSummary(entry.lines);
    itemCount += summary.itemCount;
    subtotalCents += summary.subtotalCents;
  }
  return { sendCount, itemCount, subtotalCents };
}

// ---------------------------------------------------------------------------
// Storage parsing (corrupted or legacy payloads never crash the screen)
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCourse(value: unknown): value is OrderCourse {
  return typeof value === "string" && (ORDER_COURSES as ReadonlyArray<string>).includes(value);
}

function isStoredModifier(value: unknown): value is OrderingModifierSnapshot {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.optionId === "string" &&
    typeof value.groupId === "string" &&
    typeof value.groupNameFr === "string" &&
    typeof value.groupNameEn === "string" &&
    typeof value.nameFr === "string" &&
    typeof value.nameEn === "string" &&
    typeof value.priceDeltaCents === "number" &&
    Array.isArray(value.allergens)
  );
}

function isStoredLine(value: unknown): value is OrderingCartLine {
  if (!isRecord(value)) {
    return false;
  }
  const acknowledgementOk =
    value.allergenAcknowledgement === null ||
    (isRecord(value.allergenAcknowledgement) &&
      Array.isArray(value.allergenAcknowledgement.acknowledgedAllergens));
  return (
    typeof value.id === "string" &&
    typeof value.menuItemId === "string" &&
    typeof value.nameFr === "string" &&
    typeof value.nameEn === "string" &&
    typeof value.categoryId === "string" &&
    (value.stationId === null || typeof value.stationId === "string") &&
    (value.stationName === null || typeof value.stationName === "string") &&
    (value.seat === null || typeof value.seat === "number") &&
    isCourse(value.course) &&
    typeof value.qty === "number" &&
    typeof value.notes === "string" &&
    Array.isArray(value.modifiers) &&
    value.modifiers.every(isStoredModifier) &&
    Array.isArray(value.modifierOptionIds) &&
    typeof value.basePriceCents === "number" &&
    typeof value.unitPriceCents === "number" &&
    Array.isArray(value.allergens) &&
    typeof value.held === "boolean" &&
    acknowledgementOk
  );
}

function parseJsonArray(raw: string | null): unknown[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseStoredLine(raw: unknown): OrderingCartLine | null {
  if (!isStoredLine(raw)) {
    return null;
  }
  const ack = raw.allergenAcknowledgement;
  return {
    id: raw.id,
    menuItemId: raw.menuItemId,
    nameFr: raw.nameFr,
    nameEn: raw.nameEn,
    categoryId: raw.categoryId,
    stationId: raw.stationId,
    stationName: raw.stationName,
    seat: normalizeSeat(raw.seat),
    course: raw.course,
    qty: normalizeQty(raw.qty),
    notes: normalizeNotes(raw.notes),
    modifiers: raw.modifiers.map((modifier) => ({
      optionId: modifier.optionId,
      groupId: modifier.groupId,
      groupNameFr: modifier.groupNameFr,
      groupNameEn: modifier.groupNameEn,
      nameFr: modifier.nameFr,
      nameEn: modifier.nameEn,
      priceDeltaCents: modifier.priceDeltaCents,
      allergens: canonicalAllergens(
        modifier.allergens.filter((entry): entry is string => typeof entry === "string"),
      ),
    })),
    modifierOptionIds: raw.modifierOptionIds.filter(
      (entry): entry is string => typeof entry === "string",
    ),
    basePriceCents: raw.basePriceCents,
    unitPriceCents: raw.unitPriceCents,
    allergens: canonicalAllergens(
      raw.allergens.filter((entry): entry is string => typeof entry === "string"),
    ),
    held: raw.held,
    allergenAcknowledgement:
      ack && isRecord(ack)
        ? {
            acknowledgedAllergens: canonicalAllergens(
              (ack.acknowledgedAllergens as unknown[]).filter(
                (entry): entry is string => typeof entry === "string",
              ),
            ),
            approvalId: typeof ack.approvalId === "string" ? ack.approvalId : null,
            approverName: typeof ack.approverName === "string" ? ack.approverName : null,
            confirmedAt:
              typeof ack.confirmedAt === "string" ? ack.confirmedAt : new Date().toISOString(),
          }
        : null,
  };
}

export function parseStoredCart(raw: string | null): OrderingCartLine[] {
  const lines: OrderingCartLine[] = [];
  for (const entry of parseJsonArray(raw)) {
    const line = parseStoredLine(entry);
    if (line) {
      lines.push(line);
    }
  }
  return lines;
}

export function parseStoredQueue(raw: string | null): OrderingQueuedSend[] {
  const queue: OrderingQueuedSend[] = [];
  for (const entry of parseJsonArray(raw)) {
    if (!isRecord(entry)) {
      continue;
    }
    if (
      typeof entry.idempotencyKey !== "string" ||
      typeof entry.sessionId !== "string" ||
      typeof entry.tableLabel !== "string" ||
      typeof entry.createdAt !== "string" ||
      !Array.isArray(entry.lines)
    ) {
      continue;
    }
    const lines = entry.lines
      .map((line) => parseStoredLine(line))
      .filter((line): line is OrderingCartLine => line !== null);
    if (lines.length === 0) {
      continue;
    }
    queue.push({
      idempotencyKey: entry.idempotencyKey,
      sessionId: entry.sessionId,
      tableLabel: entry.tableLabel,
      createdAt: entry.createdAt,
      lines,
      attempts: typeof entry.attempts === "number" ? Math.max(0, Math.round(entry.attempts)) : 0,
      lastError: typeof entry.lastError === "string" ? entry.lastError : null,
    });
  }
  return queue;
}

export function parseStoredIdList(raw: string | null, max = 100): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of parseJsonArray(raw)) {
    if (typeof entry !== "string" || seen.has(entry)) {
      continue;
    }
    seen.add(entry);
    result.push(entry);
    if (result.length >= max) {
      break;
    }
  }
  return result;
}
