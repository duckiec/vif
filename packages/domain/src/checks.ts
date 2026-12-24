/**
 * Pure check math and adjustment rules shared by the API, tests, and the
 * tablet check view (`pnpm test -- checks`): largest-remainder tax/discount
 * allocation, split plans by seat/item/amount/equal, shared-item weight
 * allocation, discount/comp limits, and pre-tax tip presets.
 *
 * All money values are integer cents. Every allocation sums exactly to the
 * source total so split totals always equal the check total to the cent.
 */

export type CheckSplitMode = "seat" | "item" | "amount" | "equal";

export const CHECK_SPLIT_MODES: ReadonlyArray<CheckSplitMode> = ["seat", "item", "amount", "equal"];

export const MIN_EQUAL_WAYS = 2;
export const MAX_EQUAL_WAYS = 20;
export const DISCOUNT_APPROVAL_THRESHOLD_BPS = 2000;
export const TIP_PRESET_BPS = [1500, 1800, 2000] as const;

export interface CheckTotalsSnapshot {
  subtotalCents: number;
  discountCents: number;
  gstCents: number;
  qstCents: number;
  taxCents: number;
  serviceChargeCents: number;
  totalCents: number;
}

export interface CheckSplitItemInput {
  id: string;
  seat: number | null;
  qty: number;
  unitPriceCents: number;
  status?: string;
  shared?: boolean;
}

export interface CheckSplitConfig {
  mode: CheckSplitMode;
  seats?: ReadonlyArray<number>;
  sharedWeights?: Record<string, number>;
  seatOverrides?: Record<string, number | null>;
  itemGroups?: ReadonlyArray<ReadonlyArray<string>>;
  amountsCents?: ReadonlyArray<number>;
  ways?: number;
}

export interface CheckSplitProblem {
  code:
    | "invalid_mode"
    | "no_items"
    | "totals_mismatch"
    | "no_seats"
    | "invalid_seat"
    | "invalid_weights"
    | "unknown_item"
    | "duplicate_item"
    | "missing_item"
    | "invalid_groups"
    | "invalid_amount"
    | "amounts_mismatch"
    | "invalid_ways"
    | "invalid_quantity";
  message: string;
  field?: string;
  remainingCents?: number;
}

export interface CheckSplitResult {
  key: string;
  kind: CheckSplitMode;
  label: string;
  seat: number | null;
  itemIds: string[];
  sharedItemIds: string[];
  weights: number[];
  subtotalCents: number;
  discountCents: number;
  taxableCents: number;
  gstCents: number;
  qstCents: number;
  taxCents: number;
  serviceChargeCents: number;
  totalCents: number;
}

export interface CheckSplitPlan {
  mode: CheckSplitMode;
  splits: CheckSplitResult[];
  sumSubtotalCents: number;
  sumDiscountCents: number;
  sumTaxCents: number;
  sumServiceChargeCents: number;
  sumTotalCents: number;
  checkTotalCents: number;
  differenceCents: number;
  balanced: boolean;
}

export type CheckSplitComputation =
  { ok: true; plan: CheckSplitPlan } | { ok: false; errors: CheckSplitProblem[] };

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/**
 * Allocates `totalCents` across weights with the largest-remainder method so
 * the parts always sum exactly to the total. Zero-weight entries receive
 * nothing when at least one positive weight exists; all-zero weights fall
 * back to equal weights.
 */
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

/** Distributes an integer total equally with the first `total % ways` parts +1. */
export function allocateEqual(totalCents: number, ways: number): number[] {
  if (!isNonNegativeInteger(totalCents) || !Number.isInteger(ways) || ways < 1) {
    throw new RangeError("totalCents and ways must be valid integers");
  }
  return allocateProportional(
    totalCents,
    Array.from({ length: ways }, () => 1),
  );
}

export interface DiscountComputationInput {
  mode: "percent" | "amount";
  percentBps?: number;
  amountCents?: number;
}

export type DiscountComputation =
  { ok: true; amountCents: number } | { ok: false; code: string; message: string };

/** Computes a discount against the current pre-tax subtotal. */
export function computeDiscountCents(
  input: DiscountComputationInput,
  subtotalCents: number,
  existingDiscountCents = 0,
): DiscountComputation {
  if (subtotalCents <= 0) {
    return { ok: false, code: "nothing_to_discount", message: "The check has no subtotal." };
  }
  if (input.mode === "percent") {
    const bps = input.percentBps;
    if (!Number.isInteger(bps) || (bps as number) < 1 || (bps as number) > 10_000) {
      return {
        ok: false,
        code: "invalid_percent",
        message: "Percent discounts must be between 0.01% and 100%.",
      };
    }
    const amountCents = Math.round((subtotalCents * (bps as number)) / 10_000);
    if (amountCents <= 0) {
      return { ok: false, code: "invalid_amount", message: "The discount amount is zero." };
    }
    if (amountCents > subtotalCents - existingDiscountCents) {
      return {
        ok: false,
        code: "discount_exceeds_subtotal",
        message: "The discount exceeds the remaining subtotal.",
      };
    }
    return { ok: true, amountCents };
  }
  const amountCents = input.amountCents;
  if (!Number.isInteger(amountCents) || (amountCents as number) <= 0) {
    return {
      ok: false,
      code: "invalid_amount",
      message: "Discount amounts must be a positive number of cents.",
    };
  }
  if ((amountCents as number) > subtotalCents - existingDiscountCents) {
    return {
      ok: false,
      code: "discount_exceeds_subtotal",
      message: "The discount exceeds the remaining subtotal.",
    };
  }
  return { ok: true, amountCents: amountCents as number };
}

/** Full line total including modifiers, per quantity. */
export function checkLineTotalCents(item: { unitPriceCents: number; qty: number }): number {
  return Math.max(0, Math.round(item.unitPriceCents)) * Math.max(0, Math.round(item.qty));
}

/** Computes a comp amount for one item (full line total) or the remaining check. */
export function computeCompCents(input: {
  itemTotalCents?: number | null;
  subtotalCents: number;
  existingDiscountCents?: number;
}): { ok: true; amountCents: number } | { ok: false; code: string; message: string } {
  if (input.itemTotalCents !== undefined && input.itemTotalCents !== null) {
    const itemTotal = input.itemTotalCents;
    if (!isNonNegativeInteger(itemTotal) || itemTotal <= 0) {
      return { ok: false, code: "nothing_to_comp", message: "The item has no amount to comp." };
    }
    if (itemTotal > input.subtotalCents - (input.existingDiscountCents ?? 0)) {
      return {
        ok: false,
        code: "comp_exceeds_subtotal",
        message: "The comp exceeds the remaining subtotal.",
      };
    }
    return { ok: true, amountCents: itemTotal };
  }
  const remaining = input.subtotalCents - (input.existingDiscountCents ?? 0);
  if (remaining <= 0) {
    return { ok: false, code: "nothing_to_comp", message: "The check has no remaining subtotal." };
  }
  return { ok: true, amountCents: remaining };
}

/** Tip is calculated on the pre-tax subtotal; zero presets are neutral and equal. */
export function calculateTipCents(preTaxSubtotalCents: number, percentBps: number): number {
  const subtotal = Math.max(0, Math.round(preTaxSubtotalCents));
  if (!Number.isInteger(percentBps) || percentBps < 0) {
    return 0;
  }
  return Math.round((subtotal * percentBps) / 10_000);
}

export function tipPresets(
  preTaxSubtotalCents: number,
  presetsBps: ReadonlyArray<number> = TIP_PRESET_BPS,
): Array<{ percentBps: number; tipCents: number }> {
  return presetsBps.map((percentBps) => ({
    percentBps,
    tipCents: calculateTipCents(preTaxSubtotalCents, percentBps),
  }));
}

interface SplitBucket {
  key: string;
  label: string;
  seat: number | null;
  itemIds: string[];
  sharedItemIds: string[];
  weights: number[];
  subtotalCents: number;
}

/**
 * Builds a split plan for a check. All discounts, GST, QST, and service
 * charges are allocated with largest-remainder rounding so the sum of split
 * totals always equals the check total to the cent (AT-ORD-12/13/14).
 */
export function computeCheckSplits(input: {
  totals: CheckTotalsSnapshot;
  items: ReadonlyArray<CheckSplitItemInput>;
  config: CheckSplitConfig;
}): CheckSplitComputation {
  const { totals, config } = input;
  const errors: CheckSplitProblem[] = [];
  if (!CHECK_SPLIT_MODES.includes(config.mode)) {
    return {
      ok: false,
      errors: [{ code: "invalid_mode", message: "Unknown split mode.", field: "mode" }],
    };
  }
  if (
    !isNonNegativeInteger(totals.subtotalCents) ||
    !isNonNegativeInteger(totals.discountCents) ||
    !isNonNegativeInteger(totals.gstCents) ||
    !isNonNegativeInteger(totals.qstCents) ||
    !isNonNegativeInteger(totals.serviceChargeCents) ||
    !isNonNegativeInteger(totals.totalCents)
  ) {
    return {
      ok: false,
      errors: [{ code: "totals_mismatch", message: "Check totals are invalid." }],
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
      errors: [{ code: "totals_mismatch", message: "Check totals are internally inconsistent." }],
    };
  }

  const activeItems = input.items.filter((item) => {
    if (item.status === "voided") {
      return false;
    }
    if (!Number.isFinite(item.qty) || !Number.isFinite(item.unitPriceCents)) {
      errors.push({
        code: "invalid_quantity",
        message: "Item quantities and prices must be finite.",
        field: `items.${item.id}`,
      });
      return false;
    }
    if (item.qty <= 0 || item.unitPriceCents < 0) {
      errors.push({
        code: "invalid_quantity",
        message: "Item quantities must be positive and prices non-negative.",
        field: `items.${item.id}`,
      });
      return false;
    }
    return true;
  });
  if (errors.length > 0) {
    return { ok: false, errors };
  }
  if (activeItems.length === 0) {
    return {
      ok: false,
      errors: [{ code: "no_items", message: "The check has no active items." }],
    };
  }
  const computedSubtotal = activeItems.reduce((sum, item) => sum + checkLineTotalCents(item), 0);
  if (computedSubtotal !== totals.subtotalCents) {
    return {
      ok: false,
      errors: [
        {
          code: "totals_mismatch",
          message: "Item totals do not match the check subtotal.",
        },
      ],
    };
  }

  const itemById = new Map(activeItems.map((item) => [item.id, item]));
  const buckets: SplitBucket[] = [];

  if (config.mode === "seat") {
    const providedSeats = config.seats ?? [];
    for (const seat of providedSeats) {
      if (!Number.isInteger(seat) || seat < 1) {
        errors.push({
          code: "invalid_seat",
          message: "Seat numbers must be positive integers.",
          field: "seats",
        });
      }
    }
    const seatSet = new Set<number>();
    for (const seat of providedSeats) {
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
          message: `Unknown item ${itemId} in seatOverrides.`,
          field: `seatOverrides.${itemId}`,
        });
        continue;
      }
      if (overrideSeat !== null && (!Number.isInteger(overrideSeat) || overrideSeat < 1)) {
        errors.push({
          code: "invalid_seat",
          message: "Seat overrides must be positive integers or shared (null).",
          field: `seatOverrides.${itemId}`,
        });
      }
    }
    if (errors.length > 0) {
      return { ok: false, errors };
    }
    const sharedItems: CheckSplitItemInput[] = [];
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
      return {
        ok: false,
        errors: [{ code: "no_seats", message: "Add at least one seat or pass seats." }],
      };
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
        errors: [
          {
            code: "invalid_weights",
            message: "At least one shared weight must be positive.",
            field: "sharedWeights",
          },
        ],
      };
    }
    const sharedIds = sharedItems.map((item) => item.id);
    const sharedSubtotal = sharedItems.reduce((sum, item) => sum + checkLineTotalCents(item), 0);
    const sharedShares = allocateProportional(sharedSubtotal, weights);
    seats.forEach((seat, index) => {
      const fixedItems = activeItems.filter((item) => effectiveSeats.get(item.id) === seat);
      const fixedSubtotal = fixedItems.reduce((sum, item) => sum + checkLineTotalCents(item), 0);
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
        if (!itemById.has(id)) {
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
        const item = itemById.get(id);
        if (item) {
          subtotal += checkLineTotalCents(item);
        }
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
    const missing = activeItems.filter((item) => !seen.has(item.id));
    if (missing.length > 0) {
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
        errors: [
          {
            code: "invalid_amount",
            message: "Enter at least one amount.",
            field: "amountsCents",
          },
        ],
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
    if (
      !Number.isInteger(ways) ||
      (ways as number) < MIN_EQUAL_WAYS ||
      (ways as number) > MAX_EQUAL_WAYS
    ) {
      return {
        ok: false,
        errors: [
          {
            code: "invalid_ways",
            message: `Equal splits require between ${MIN_EQUAL_WAYS} and ${MAX_EQUAL_WAYS} ways.`,
            field: "ways",
          },
        ],
      };
    }
    const shares = allocateEqual(totals.subtotalCents, ways as number);
    shares.forEach((share, index) => {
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

  const splits: CheckSplitResult[] = buckets.map((bucket, index) => {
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

  return {
    ok: true,
    plan: {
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
    },
  };
}
