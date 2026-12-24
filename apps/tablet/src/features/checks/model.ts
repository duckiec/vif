import type {
  CheckDetail,
  CheckItem,
  CheckSplitConfigInput,
  CheckTotals,
  SplitDraft,
  TabletSplitComputation,
  TabletSplitItem,
  TabletSplitMode,
  TabletSplitPlan,
  TabletSplitProblem,
  TabletSplitResult,
} from "./types";

/**
 * Pure tablet check math and split-draft helpers. Mirrors
 * `packages/domain/src/checks.ts` so split previews recompute locally in
 * under 100 ms (`pnpm test -- checks`). No React Native imports.
 */

export const SPLIT_MODES: ReadonlyArray<TabletSplitMode> = ["seat", "item", "amount", "equal"];
export const MIN_WAYS = 2;
export const MAX_WAYS = 20;

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export function allocateProportional(totalCents: number, weights: ReadonlyArray<number>): number[] {
  if (!isNonNegativeInteger(totalCents)) {
    throw new RangeError("totalCents must be a non-negative integer");
  }
  if (weights.length === 0) {
    throw new RangeError("weights must not be empty");
  }
  for (const weight of weights) {
    if (!Number.isFinite(weight) || weight < 0) {
      throw new RangeError("weights must be finite and non-negative");
    }
  }
  let effective = [...weights];
  let sum = effective.reduce((acc, weight) => acc + weight, 0);
  if (sum <= 0) {
    effective = weights.map(() => 1);
    sum = effective.length;
  }
  const floors = effective.map((weight) => Math.floor((totalCents * weight) / sum));
  let remainder = totalCents - floors.reduce((acc, share) => acc + share, 0);
  if (remainder > 0) {
    const eligible = effective
      .map((weight, index) => ({
        index,
        weight,
        fraction: (totalCents * weight) % sum,
      }))
      .filter((entry) => entry.weight > 0)
      .sort((left, right) => {
        if (right.fraction !== left.fraction) {
          return right.fraction - left.fraction;
        }
        return left.index - right.index;
      });
    const order = eligible.length > 0 ? eligible : effective.map((_, index) => ({ index }));
    let cursor = 0;
    while (remainder > 0 && order.length > 0) {
      const target = order[cursor % order.length];
      if (target) {
        floors[target.index] = (floors[target.index] ?? 0) + 1;
      }
      remainder -= 1;
      cursor += 1;
    }
  }
  return floors;
}

export function allocateEqual(totalCents: number, ways: number): number[] {
  if (!isNonNegativeInteger(totalCents) || !Number.isInteger(ways) || ways < 1) {
    throw new RangeError("totalCents and ways must be valid integers");
  }
  return allocateProportional(
    totalCents,
    Array.from({ length: ways }, () => 1),
  );
}

export interface TabletSplitConfig {
  mode: TabletSplitMode;
  seats?: ReadonlyArray<number>;
  sharedWeights?: Record<string, number>;
  seatOverrides?: Record<string, number | null>;
  itemGroups?: ReadonlyArray<ReadonlyArray<string>>;
  amountsCents?: ReadonlyArray<number>;
  ways?: number;
}

export function activeCheckItems(detail: Pick<CheckDetail, "items">): CheckItem[] {
  return detail.items.filter((item) => item.status !== "voided");
}

export function splitItemsFromDetail(detail: Pick<CheckDetail, "items">): TabletSplitItem[] {
  return detail.items.map((item) => ({
    id: item.id,
    seat: item.seat,
    qty: item.qty,
    status: item.status,
    unitPriceCents: item.unitPriceCents,
    shared: item.seat === null,
  }));
}

export function totalsSnapshot(detail: Pick<CheckDetail, "totals">) {
  return {
    subtotalCents: detail.totals.subtotalCents,
    discountCents: detail.totals.discountCents,
    gstCents: detail.totals.gstCents,
    qstCents: detail.totals.qstCents,
    taxCents: detail.totals.taxCents,
    serviceChargeCents: detail.totals.serviceChargeCents,
    totalCents: detail.totals.totalCents,
  };
}

export function computeTabletSplits(input: {
  totals: Pick<
    CheckTotals,
    | "subtotalCents"
    | "discountCents"
    | "gstCents"
    | "qstCents"
    | "taxCents"
    | "serviceChargeCents"
    | "totalCents"
  >;
  items: ReadonlyArray<TabletSplitItem>;
  config: TabletSplitConfig;
}): TabletSplitComputation {
  const { totals, config } = input;
  if (!SPLIT_MODES.includes(config.mode)) {
    return {
      ok: false,
      errors: [{ code: "invalid_mode", message: "Unknown split mode.", field: "mode" }],
    };
  }
  const expectedTotal =
    totals.subtotalCents -
    totals.discountCents +
    totals.gstCents +
    totals.qstCents +
    totals.serviceChargeCents;
  if (
    totals.discountCents > totals.subtotalCents ||
    totals.taxCents !== totals.gstCents + totals.qstCents ||
    totals.totalCents !== expectedTotal
  ) {
    return {
      ok: false,
      errors: [{ code: "totals_mismatch", message: "Check totals are inconsistent." }],
    };
  }
  const activeItems = input.items.filter((item) => item.status !== "voided");
  if (activeItems.length === 0) {
    return { ok: false, errors: [{ code: "no_items", message: "No active items." }] };
  }
  const computedSubtotal = activeItems.reduce(
    (sum, item) => sum + item.unitPriceCents * item.qty,
    0,
  );
  if (computedSubtotal !== totals.subtotalCents) {
    return {
      ok: false,
      errors: [{ code: "totals_mismatch", message: "Item totals do not match the subtotal." }],
    };
  }
  const itemById = new Map(activeItems.map((item) => [item.id, item]));
  const buckets: Array<{
    key: string;
    label: string;
    seat: number | null;
    itemIds: string[];
    sharedItemIds: string[];
    weights: number[];
    subtotalCents: number;
  }> = [];
  const errors: Array<{ code: string; message: string; field?: string; remainingCents?: number }> =
    [];

  if (config.mode === "seat") {
    const seatSet = new Set<number>();
    for (const seat of config.seats ?? []) {
      if (Number.isInteger(seat) && seat >= 1) {
        seatSet.add(seat);
      }
    }
    const overrides = config.seatOverrides ?? {};
    const effectiveSeats = new Map<string, number | null>();
    for (const [itemId, overrideSeat] of Object.entries(overrides)) {
      if (!itemById.has(itemId)) {
        errors.push({
          code: "unknown_item",
          message: `Unknown item ${itemId}.`,
          field: `seatOverrides.${itemId}`,
        });
        continue;
      }
      if (overrideSeat !== null && (!Number.isInteger(overrideSeat) || overrideSeat < 1)) {
        errors.push({
          code: "invalid_seat",
          message: "Seat overrides must be positive integers or shared.",
          field: `seatOverrides.${itemId}`,
        });
      }
    }
    if (errors.length > 0) {
      return { ok: false, errors };
    }
    const sharedItems: TabletSplitItem[] = [];
    for (const item of activeItems) {
      const hasOverride = Object.hasOwn(overrides, item.id);
      const overrideSeat = hasOverride ? overrides[item.id] : undefined;
      const isShared = hasOverride
        ? overrideSeat === null
        : item.shared === true || item.seat === null;
      if (isShared) {
        effectiveSeats.set(item.id, null);
        sharedItems.push(item);
        continue;
      }
      const effectiveSeat = hasOverride ? overrideSeat : item.seat;
      if (
        typeof effectiveSeat !== "number" ||
        !Number.isInteger(effectiveSeat) ||
        effectiveSeat < 1
      ) {
        errors.push({
          code: "invalid_seat",
          message: "Item seat must be a positive integer or shared.",
          field: `items.${item.id}.seat`,
        });
        continue;
      }
      effectiveSeats.set(item.id, effectiveSeat);
      seatSet.add(effectiveSeat);
    }
    if (errors.length > 0) {
      return { ok: false, errors };
    }
    if (seatSet.size === 0) {
      return { ok: false, errors: [{ code: "no_seats", message: "No seats to split." }] };
    }
    const seats = [...seatSet].sort((a, b) => a - b);
    const sharedWeights = config.sharedWeights ?? {};
    const weights = seats.map((seat) => {
      const raw = sharedWeights[String(seat)];
      if (raw === undefined) {
        return 1;
      }
      if (!Number.isFinite(raw) || raw < 0) {
        errors.push({
          code: "invalid_weights",
          message: "Shared weights must be non-negative numbers.",
          field: `sharedWeights.${seat}`,
        });
        return 0;
      }
      return raw;
    });
    if (errors.length > 0) {
      return { ok: false, errors };
    }
    if (weights.every((weight) => weight === 0)) {
      return {
        ok: false,
        errors: [{ code: "invalid_weights", message: "At least one weight must be positive." }],
      };
    }
    const sharedIds = sharedItems.map((item) => item.id);
    const sharedSubtotal = sharedItems.reduce(
      (sum, item) => sum + item.unitPriceCents * item.qty,
      0,
    );
    const sharedShares = allocateProportional(sharedSubtotal, weights);
    seats.forEach((seat, index) => {
      const fixedItems = activeItems.filter((item) => effectiveSeats.get(item.id) === seat);
      const fixedSubtotal = fixedItems.reduce(
        (sum, item) => sum + item.unitPriceCents * item.qty,
        0,
      );
      buckets.push({
        key: `seat_${seat}`,
        label: String(seat),
        seat,
        itemIds: fixedItems.map((item) => item.id),
        sharedItemIds: sharedIds,
        weights: [weights[index] ?? 1],
        subtotalCents: fixedSubtotal + (sharedShares[index] ?? 0),
      });
    });
  } else if (config.mode === "item") {
    const groups =
      config.itemGroups && config.itemGroups.length > 0
        ? config.itemGroups
        : activeItems.map((item) => [item.id]);
    const seen = new Set<string>();
    groups.forEach((group, groupIndex) => {
      if (group.length === 0) {
        errors.push({
          code: "invalid_groups",
          message: "Item groups cannot be empty.",
          field: `itemGroups.${groupIndex}`,
        });
        return;
      }
      let subtotal = 0;
      const ids: string[] = [];
      for (const id of group) {
        const item = itemById.get(id);
        if (!item) {
          errors.push({
            code: "unknown_item",
            message: `Unknown item ${id}.`,
            field: `itemGroups.${groupIndex}`,
          });
          continue;
        }
        if (seen.has(id)) {
          errors.push({
            code: "duplicate_item",
            message: `Item ${id} is assigned more than once.`,
            field: `itemGroups.${groupIndex}`,
          });
          continue;
        }
        seen.add(id);
        ids.push(id);
        subtotal += item.unitPriceCents * item.qty;
      }
      buckets.push({
        key: `item_${groupIndex + 1}`,
        label: `#${groupIndex + 1}`,
        seat: null,
        itemIds: ids,
        sharedItemIds: [],
        weights: [1],
        subtotalCents: subtotal,
      });
    });
    if (activeItems.some((item) => !seen.has(item.id))) {
      errors.push({
        code: "missing_item",
        message: "Every active item must belong to a split.",
        field: "itemGroups",
      });
    }
    if (errors.length > 0) {
      return { ok: false, errors };
    }
  } else if (config.mode === "amount") {
    const amounts = config.amountsCents ?? [];
    if (amounts.length === 0) {
      return {
        ok: false,
        errors: [{ code: "invalid_amount", message: "Enter at least one amount." }],
      };
    }
    let sum = 0;
    amounts.forEach((amount, index) => {
      if (!isNonNegativeInteger(amount)) {
        errors.push({
          code: "invalid_amount",
          message: "Amounts must be non-negative integer cents.",
          field: `amountsCents.${index}`,
        });
        return;
      }
      sum += amount;
    });
    if (errors.length === 0 && sum !== totals.subtotalCents) {
      const remainingCents = totals.subtotalCents - sum;
      errors.push({
        code: "amounts_mismatch",
        message:
          remainingCents > 0
            ? `Amounts are short by ${remainingCents} cents.`
            : `Amounts exceed the subtotal by ${Math.abs(remainingCents)} cents.`,
        field: "amountsCents",
        remainingCents,
      });
    }
    if (errors.length > 0) {
      return { ok: false, errors };
    }
    amounts.forEach((amount, index) => {
      buckets.push({
        key: `amount_${index + 1}`,
        label: `#${index + 1}`,
        seat: null,
        itemIds: [],
        sharedItemIds: [],
        weights: [1],
        subtotalCents: amount,
      });
    });
  } else {
    const ways = config.ways;
    if (!Number.isInteger(ways) || (ways as number) < MIN_WAYS || (ways as number) > MAX_WAYS) {
      return {
        ok: false,
        errors: [
          {
            code: "invalid_ways",
            message: `Equal splits require ${MIN_WAYS} to ${MAX_WAYS} ways.`,
            field: "ways",
          },
        ],
      };
    }
    allocateEqual(totals.subtotalCents, ways as number).forEach((share, index) => {
      buckets.push({
        key: `equal_${index + 1}`,
        label: `#${index + 1}`,
        seat: null,
        itemIds: [],
        sharedItemIds: [],
        weights: [1],
        subtotalCents: share,
      });
    });
  }

  const bucketSubtotals = buckets.map((bucket) => bucket.subtotalCents);
  const discountShares = allocateProportional(totals.discountCents, bucketSubtotals);
  const taxableBases = bucketSubtotals.map(
    (subtotal, index) => subtotal - (discountShares[index] ?? 0),
  );
  const gstShares = allocateProportional(totals.gstCents, taxableBases);
  const qstShares = allocateProportional(totals.qstCents, taxableBases);
  const serviceShares = allocateProportional(totals.serviceChargeCents, taxableBases);
  const splits: TabletSplitResult[] = buckets.map((bucket, index) => {
    const discountCents = discountShares[index] ?? 0;
    const taxableCents = bucket.subtotalCents - discountCents;
    const gstCents = gstShares[index] ?? 0;
    const qstCents = qstShares[index] ?? 0;
    const taxCents = gstCents + qstCents;
    const serviceChargeCents = serviceShares[index] ?? 0;
    return {
      key: bucket.key,
      kind: config.mode,
      label: bucket.label,
      seat: bucket.seat,
      itemIds: bucket.itemIds,
      sharedItemIds: bucket.sharedItemIds,
      weights: bucket.weights,
      subtotalCents: bucket.subtotalCents,
      discountCents,
      taxableCents,
      gstCents,
      qstCents,
      taxCents,
      serviceChargeCents,
      totalCents: taxableCents + taxCents + serviceChargeCents,
    };
  });
  const sumSubtotalCents = splits.reduce((sum, split) => sum + split.subtotalCents, 0);
  const sumDiscountCents = splits.reduce((sum, split) => sum + split.discountCents, 0);
  const sumTaxCents = splits.reduce((sum, split) => sum + split.taxCents, 0);
  const sumServiceChargeCents = splits.reduce((sum, split) => sum + split.serviceChargeCents, 0);
  const sumTotalCents = splits.reduce((sum, split) => sum + split.totalCents, 0);
  const differenceCents = totals.totalCents - sumTotalCents;
  const plan: TabletSplitPlan = {
    mode: config.mode,
    splits,
    sumSubtotalCents,
    sumDiscountCents,
    sumTaxCents,
    sumServiceChargeCents,
    sumTotalCents,
    checkTotalCents: totals.totalCents,
    differenceCents,
    balanced: differenceCents === 0,
  };
  return { ok: true, plan };
}

export function parseAmountInputCents(text: string): number | null {
  const trimmed = text.trim().replace(/\s/g, "").replace(/^\$/, "");
  if (!trimmed) {
    return null;
  }
  const match = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(trimmed);
  if (!match) {
    return null;
  }
  const dollars = Number(match[1]);
  const fraction = (match[2] ?? "").padEnd(2, "0");
  const cents = fraction ? Number(fraction) : 0;
  return dollars * 100 + cents;
}

export function parsePercentInputBps(text: string): number | null {
  const trimmed = text.trim().replace(/\s/g, "").replace(/%$/, "");
  if (!trimmed) {
    return null;
  }
  const match = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(trimmed);
  if (!match) {
    return null;
  }
  const whole = Number(match[1]);
  const fraction = (match[2] ?? "").padEnd(2, "0");
  const bps = whole * 100 + (fraction ? Number(fraction) : 0);
  return bps >= 1 && bps <= 10_000 ? bps : null;
}

export function isManagerRoles(roles: ReadonlyArray<string>): boolean {
  return roles.includes("owner") || roles.includes("manager");
}

export function defaultSeats(detail: Pick<CheckDetail, "items" | "covers">): number[] {
  const highestSeat = activeCheckItems(detail).reduce(
    (max, item) => (item.seat !== null && item.seat > max ? item.seat : max),
    0,
  );
  const max = Math.max(1, detail.covers, highestSeat);
  return Array.from({ length: max }, (_, index) => index + 1);
}

export function defaultSplitDraft(detail: CheckDetail): SplitDraft {
  const active = activeCheckItems(detail);
  const seats = defaultSeats(detail);
  const sharedWeights: Record<string, number> = {};
  for (const seat of seats) {
    sharedWeights[String(seat)] = 1;
  }
  return {
    mode: "seat",
    seats,
    sharedWeights,
    seatOverrides: {},
    itemGroups: active.map((item) => [item.id]),
    selectedItemIds: [],
    amountDrafts: ["", ""],
    ways: 2,
  };
}

export function cloneSplitDraft(draft: SplitDraft): SplitDraft {
  return {
    mode: draft.mode,
    seats: [...draft.seats],
    sharedWeights: { ...draft.sharedWeights },
    seatOverrides: { ...draft.seatOverrides },
    itemGroups: draft.itemGroups.map((group) => [...group]),
    selectedItemIds: [...draft.selectedItemIds],
    amountDrafts: [...draft.amountDrafts],
    ways: draft.ways,
  };
}

export function draftFromSavedSplits(detail: CheckDetail): SplitDraft {
  const base = defaultSplitDraft(detail);
  const openSplits = detail.splits.filter((split) => split.status === "open");
  if (openSplits.length === 0) {
    return base;
  }
  const activeIds = new Set(activeCheckItems(detail).map((item) => item.id));
  const kind = openSplits[0]?.kind;
  if (kind !== "seat" && kind !== "item" && kind !== "amount" && kind !== "equal") {
    return base;
  }
  if (!openSplits.every((split) => split.kind === kind)) {
    return base;
  }
  if (kind === "seat") {
    const seats = openSplits
      .map((split) => split.seat)
      .filter((seat): seat is number => typeof seat === "number");
    const seatSet = new Set<number>([...base.seats, ...seats]);
    const sortedSeats = [...seatSet].sort((a, b) => a - b);
    const sharedWeights: Record<string, number> = {};
    for (const seat of sortedSeats) {
      const saved = openSplits.find((split) => split.seat === seat);
      sharedWeights[String(seat)] = saved?.weights[0] ?? 1;
    }
    const seatOverrides: Record<string, number | null> = {};
    for (const split of openSplits) {
      if (split.seat !== null) {
        for (const itemId of split.itemIds) {
          if (activeIds.has(itemId)) {
            seatOverrides[itemId] = split.seat;
          }
        }
      }
    }
    return {
      ...base,
      mode: "seat",
      seats: sortedSeats,
      sharedWeights,
      seatOverrides,
    };
  }
  if (kind === "item") {
    const groups = openSplits
      .map((split) => split.itemIds.filter((id) => activeIds.has(id)))
      .filter((group) => group.length > 0);
    const assigned = new Set(groups.flat());
    for (const item of activeCheckItems(detail)) {
      if (!assigned.has(item.id)) {
        groups.push([item.id]);
      }
    }
    if (groups.length > 0) {
      return { ...base, mode: "item", itemGroups: groups, selectedItemIds: [] };
    }
    return base;
  }
  if (kind === "amount") {
    const drafts = openSplits.map((split) =>
      (split.subtotalCents / 100).toFixed(2).replace(".", ","),
    );
    return { ...base, mode: "amount", amountDrafts: drafts.length > 0 ? drafts : ["", ""] };
  }
  const ways = openSplits.length;
  return {
    ...base,
    mode: "equal",
    ways: Math.min(MAX_WAYS, Math.max(MIN_WAYS, ways)),
  };
}

export function draftFromDetail(detail: CheckDetail): SplitDraft {
  if (detail.splits.some((split) => split.status === "open")) {
    const saved = draftFromSavedSplits(detail);
    const computation = computeDraftPlan(detail, saved);
    if (computation.ok) {
      return saved;
    }
  }
  return defaultSplitDraft(detail);
}

export function buildSplitConfigFromDraft(
  detail: CheckDetail,
  draft: SplitDraft,
): { ok: true; config: CheckSplitConfigInput } | { ok: false; errors: TabletSplitProblem[] } {
  const active = activeCheckItems(detail);
  const activeIds = new Set(active.map((item) => item.id));
  if (draft.mode === "seat") {
    const sharedWeights: Record<string, number> = {};
    for (const seat of draft.seats) {
      sharedWeights[String(seat)] = draft.sharedWeights[String(seat)] ?? 1;
    }
    const seatOverrides: Record<string, number | null> = {};
    for (const [itemId, seat] of Object.entries(draft.seatOverrides)) {
      if (activeIds.has(itemId)) {
        seatOverrides[itemId] = seat;
      }
    }
    return {
      ok: true,
      config: { mode: "seat", seats: [...draft.seats], sharedWeights, seatOverrides },
    };
  }
  if (draft.mode === "item") {
    const groups: string[][] = [];
    const assigned = new Set<string>();
    for (const group of draft.itemGroups) {
      const ids = group.filter((id) => activeIds.has(id) && !assigned.has(id));
      if (ids.length > 0) {
        for (const id of ids) {
          assigned.add(id);
        }
        groups.push(ids);
      }
    }
    for (const item of active) {
      if (!assigned.has(item.id)) {
        groups.push([item.id]);
      }
    }
    return { ok: true, config: { mode: "item", itemGroups: groups } };
  }
  if (draft.mode === "amount") {
    const errors: TabletSplitProblem[] = [];
    const amountsCents: number[] = [];
    draft.amountDrafts.forEach((text, index) => {
      const parsed = parseAmountInputCents(text);
      if (parsed === null) {
        errors.push({
          code: "invalid_amount",
          message: "Enter a valid amount.",
          field: `amountDrafts.${index}`,
        });
      } else {
        amountsCents.push(parsed);
      }
    });
    if (errors.length > 0) {
      return { ok: false, errors };
    }
    return { ok: true, config: { mode: "amount", amountsCents } };
  }
  return { ok: true, config: { mode: "equal", ways: draft.ways } };
}

export function computeDraftPlan(detail: CheckDetail, draft: SplitDraft): TabletSplitComputation {
  const built = buildSplitConfigFromDraft(detail, draft);
  if (!built.ok) {
    return { ok: false, errors: built.errors };
  }
  const config = built.config;
  return computeTabletSplits({
    totals: totalsSnapshot(detail),
    items: splitItemsFromDetail(detail),
    config:
      config.mode === "seat"
        ? {
            mode: "seat",
            seats: config.seats,
            sharedWeights: config.sharedWeights,
            seatOverrides: config.seatOverrides,
          }
        : config.mode === "item"
          ? { mode: "item", itemGroups: config.itemGroups }
          : config.mode === "amount"
            ? { mode: "amount", amountsCents: config.amountsCents }
            : { mode: "equal", ways: config.ways },
  });
}

export function pushUndo(
  history: ReadonlyArray<SplitDraft>,
  draft: SplitDraft,
  max = 20,
): SplitDraft[] {
  return [...history.map(cloneSplitDraft), cloneSplitDraft(draft)].slice(-max);
}

export function popUndo(history: ReadonlyArray<SplitDraft>): {
  draft: SplitDraft | null;
  history: SplitDraft[];
} {
  if (history.length === 0) {
    return { draft: null, history: [] };
  }
  const next = [...history];
  const draft = next.pop() ?? null;
  return { draft: draft ? cloneSplitDraft(draft) : null, history: next };
}

export function parseDraftAmounts(draft: SplitDraft): {
  amountsCents: number[];
  allValid: boolean;
} {
  let allValid = true;
  const amountsCents: number[] = [];
  for (const text of draft.amountDrafts) {
    const parsed = parseAmountInputCents(text);
    if (parsed === null) {
      allValid = false;
      amountsCents.push(0);
    } else {
      amountsCents.push(parsed);
    }
  }
  return { amountsCents, allValid };
}

export function remainingToAllocateCents(
  detail: Pick<CheckDetail, "totals">,
  draft: SplitDraft,
): number {
  const { amountsCents } = parseDraftAmounts(draft);
  return detail.totals.subtotalCents - amountsCents.reduce((sum, amount) => sum + amount, 0);
}
