import { describe, expect, it } from "vitest";
import {
  allocateEqual,
  allocateProportional,
  type CheckSplitItemInput,
  type CheckTotalsSnapshot,
  calculateTipCents,
  checkLineTotalCents,
  computeCheckSplits,
  computeCompCents,
  computeDiscountCents,
  tipPresets,
} from "./checks.js";

const totals: CheckTotalsSnapshot = {
  subtotalCents: 10000,
  discountCents: 0,
  gstCents: 500,
  qstCents: 998,
  taxCents: 1498,
  serviceChargeCents: 0,
  totalCents: 11498,
};

const items: CheckSplitItemInput[] = [
  { id: "itm_a", seat: 1, qty: 1, unitPriceCents: 4000 },
  { id: "itm_b", seat: 2, qty: 1, unitPriceCents: 6000 },
];

describe("check split and adjustment rules", () => {
  it("allocates proportional amounts with largest remainder and exact sums", () => {
    expect(allocateProportional(998, [3000, 3000, 4000])).toEqual([300, 299, 399]);
    expect(allocateProportional(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocateProportional(10, [0, 1])).toEqual([0, 10]);
    expect(allocateProportional(7, [0, 0])).toEqual([4, 3]);
    expect(allocateEqual(10348, 3)).toEqual([3450, 3449, 3449]);
    expect(allocateEqual(100, 2)).toEqual([50, 50]);
  });

  it("splits by seat with exact tax allocation (AT-ORD-12)", () => {
    const result = computeCheckSplits({
      totals,
      items,
      config: { mode: "seat", seats: [1, 2] },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.plan.splits.map((split) => split.totalCents)).toEqual([4599, 6899]);
    expect(result.plan.sumTotalCents).toBe(11498);
    expect(result.plan.differenceCents).toBe(0);
    expect(result.plan.balanced).toBe(true);
    expect(result.plan.splits[0]).toMatchObject({
      key: "seat_1",
      seat: 1,
      subtotalCents: 4000,
      gstCents: 200,
      qstCents: 399,
      taxCents: 599,
      totalCents: 4599,
    });
  });

  it("allocates shared items by seat count or custom weights and keeps totals balanced (AT-ORD-13)", () => {
    const withShared: CheckSplitItemInput[] = [
      { id: "itm_a", seat: 1, qty: 1, unitPriceCents: 3000 },
      { id: "itm_b", seat: 2, qty: 1, unitPriceCents: 3000 },
      { id: "itm_c", seat: 3, qty: 1, unitPriceCents: 4000 },
      { id: "itm_shared", seat: null, qty: 1, unitPriceCents: 1500, shared: true },
      { id: "itm_shared_2", seat: 2, qty: 1, unitPriceCents: 500, shared: true },
    ];
    const sharedTotals: CheckTotalsSnapshot = {
      subtotalCents: 12000,
      discountCents: 0,
      gstCents: 600,
      qstCents: 1197,
      taxCents: 1797,
      serviceChargeCents: 0,
      totalCents: 13797,
    };
    const equal = computeCheckSplits({
      totals: sharedTotals,
      items: withShared,
      config: { mode: "seat", seats: [1, 2, 3] },
    });
    expect(equal.ok).toBe(true);
    if (equal.ok) {
      expect(equal.plan.splits.map((split) => split.subtotalCents)).toEqual([3667, 3667, 4666]);
      expect(equal.plan.sumSubtotalCents).toBe(12000);
      expect(equal.plan.sumTotalCents).toBe(13797);
      expect(equal.plan.balanced).toBe(true);
      expect(equal.plan.splits[0]?.sharedItemIds).toEqual(["itm_shared", "itm_shared_2"]);
      expect(equal.plan.splits[0]?.itemIds).toEqual(["itm_a"]);
    }

    const weighted = computeCheckSplits({
      totals: sharedTotals,
      items: withShared,
      config: {
        mode: "seat",
        seats: [1, 2, 3],
        sharedWeights: { "1": 2, "2": 1, "3": 1 },
      },
    });
    expect(weighted.ok).toBe(true);
    if (weighted.ok) {
      // Shared pool = 2000; weights 2:1:1 => 1000 / 500 / 500.
      expect(weighted.plan.splits.map((split) => split.subtotalCents)).toEqual([4000, 3500, 4500]);
      expect(weighted.plan.sumTotalCents).toBe(13797);
      expect(weighted.plan.balanced).toBe(true);
    }

    const moved = computeCheckSplits({
      totals,
      items,
      config: { mode: "seat", seats: [1, 2], seatOverrides: { itm_a: 2 } },
    });
    expect(moved.ok).toBe(true);
    if (moved.ok) {
      expect(moved.plan.splits.map((split) => split.subtotalCents)).toEqual([0, 10000]);
      expect(moved.plan.splits.map((split) => split.itemIds)).toEqual([[], ["itm_a", "itm_b"]]);
      expect(moved.plan.sumTotalCents).toBe(11498);
      expect(moved.plan.balanced).toBe(true);
    }

    const invalidWeights = computeCheckSplits({
      totals: sharedTotals,
      items: withShared,
      config: { mode: "seat", seats: [1, 2, 3], sharedWeights: { "1": 0, "2": 0, "3": 0 } },
    });
    expect(invalidWeights.ok).toBe(false);
    if (!invalidWeights.ok) {
      expect(invalidWeights.errors[0]?.code).toBe("invalid_weights");
    }
  });

  it("splits by amount 30/30/40 on 100 + tax with proportional tax via largest remainder (AT-ORD-14)", () => {
    const result = computeCheckSplits({
      totals,
      items,
      config: { mode: "amount", amountsCents: [3000, 3000, 4000] },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.plan.splits.map((split) => split.subtotalCents)).toEqual([3000, 3000, 4000]);
    expect(result.plan.splits.map((split) => split.gstCents)).toEqual([150, 150, 200]);
    expect(result.plan.splits.map((split) => split.qstCents)).toEqual([300, 299, 399]);
    expect(result.plan.splits.map((split) => split.totalCents)).toEqual([3450, 3449, 4599]);
    expect(result.plan.sumTotalCents).toBe(11498);
    expect(result.plan.differenceCents).toBe(0);

    const mismatch = computeCheckSplits({
      totals,
      items,
      config: { mode: "amount", amountsCents: [3000, 3000] },
    });
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) {
      expect(mismatch.errors[0]).toMatchObject({ code: "amounts_mismatch", remainingCents: 4000 });
    }
  });

  it("splits equally to the cent and supports item groups with exact totals", () => {
    const equal = computeCheckSplits({ totals, items, config: { mode: "equal", ways: 3 } });
    expect(equal.ok).toBe(true);
    if (equal.ok) {
      expect(equal.plan.splits.map((split) => split.subtotalCents)).toEqual([3334, 3333, 3333]);
      expect(equal.plan.sumTotalCents).toBe(11498);
      expect(equal.plan.differenceCents).toBe(0);
    }
    const invalidWays = computeCheckSplits({ totals, items, config: { mode: "equal", ways: 1 } });
    expect(invalidWays.ok).toBe(false);

    const grouped = computeCheckSplits({
      totals,
      items: [
        { id: "itm_1", seat: 1, qty: 1, unitPriceCents: 2500 },
        { id: "itm_2", seat: 1, qty: 1, unitPriceCents: 1500 },
        { id: "itm_3", seat: 2, qty: 1, unitPriceCents: 6000 },
        { id: "itm_void", seat: 2, qty: 1, unitPriceCents: 900, status: "voided" },
      ],
      config: { mode: "item", itemGroups: [["itm_1", "itm_2"], ["itm_3"]] },
    });
    expect(grouped.ok).toBe(true);
    if (grouped.ok) {
      expect(grouped.plan.splits.map((split) => split.subtotalCents)).toEqual([4000, 6000]);
      expect(grouped.plan.splits.map((split) => split.itemIds)).toEqual([
        ["itm_1", "itm_2"],
        ["itm_3"],
      ]);
      expect(grouped.plan.sumTotalCents).toBe(11498);
    }
    const missing = computeCheckSplits({
      totals,
      items,
      config: { mode: "item", itemGroups: [["itm_a"]] },
    });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.errors[0]?.code).toBe("missing_item");
    }
  });

  it("allocates discounts and service charges across splits exactly with largest remainder", () => {
    const discountedTotals: CheckTotalsSnapshot = {
      subtotalCents: 10000,
      discountCents: 1000,
      gstCents: 450,
      qstCents: 898,
      taxCents: 1348,
      serviceChargeCents: 1620,
      totalCents: 11968,
    };
    const result = computeCheckSplits({
      totals: discountedTotals,
      items,
      config: { mode: "seat", seats: [1, 2] },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.plan.splits.map((split) => split.discountCents)).toEqual([400, 600]);
    expect(result.plan.splits.map((split) => split.taxableCents)).toEqual([3600, 5400]);
    expect(result.plan.splits.map((split) => split.serviceChargeCents)).toEqual([648, 972]);
    expect(result.plan.splits.map((split) => split.totalCents)).toEqual([4787, 7181]);
    expect(result.plan.sumTotalCents).toBe(11968);
    expect(result.plan.differenceCents).toBe(0);
    expect(result.plan.balanced).toBe(true);
  });

  it("validates totals and item consistency before splitting", () => {
    const inconsistent = computeCheckSplits({
      totals: { ...totals, totalCents: 11497 },
      items,
      config: { mode: "seat", seats: [1, 2] },
    });
    expect(inconsistent.ok).toBe(false);
    if (!inconsistent.ok) {
      expect(inconsistent.errors[0]?.code).toBe("totals_mismatch");
    }
    const badSubtotal = computeCheckSplits({
      totals: {
        ...totals,
        subtotalCents: 9000,
        gstCents: 450,
        qstCents: 898,
        taxCents: 1348,
        totalCents: 10348,
      },
      items,
      config: { mode: "seat", seats: [1, 2] },
    });
    expect(badSubtotal.ok).toBe(false);
    if (!badSubtotal.ok) {
      expect(badSubtotal.errors[0]?.code).toBe("totals_mismatch");
    }
    const empty = computeCheckSplits({
      totals: { ...totals, subtotalCents: 0, gstCents: 0, qstCents: 0, taxCents: 0, totalCents: 0 },
      items: [],
      config: { mode: "equal", ways: 2 },
    });
    expect(empty.ok).toBe(false);
  });

  it("computes discounts, comps, line totals, and pre-tax tip presets (AT-ORD-10/11/19)", () => {
    expect(computeDiscountCents({ mode: "percent", percentBps: 1000 }, 10000, 0)).toEqual({
      ok: true,
      amountCents: 1000,
    });
    expect(computeDiscountCents({ mode: "amount", amountCents: 500 }, 10000, 0)).toEqual({
      ok: true,
      amountCents: 500,
    });
    expect(computeDiscountCents({ mode: "percent", percentBps: 12000 }, 10000, 0)).toMatchObject({
      ok: false,
      code: "invalid_percent",
    });
    expect(computeDiscountCents({ mode: "amount", amountCents: 10500 }, 10000, 0)).toMatchObject({
      ok: false,
      code: "discount_exceeds_subtotal",
    });
    expect(computeDiscountCents({ mode: "amount", amountCents: 0 }, 10000, 0)).toMatchObject({
      ok: false,
      code: "invalid_amount",
    });
    expect(checkLineTotalCents({ unitPriceCents: 2200, qty: 2 })).toBe(4400);
    expect(computeCompCents({ itemTotalCents: 4400, subtotalCents: 10000 })).toEqual({
      ok: true,
      amountCents: 4400,
    });
    expect(computeCompCents({ subtotalCents: 10000, existingDiscountCents: 1000 })).toEqual({
      ok: true,
      amountCents: 9000,
    });
    expect(computeCompCents({ subtotalCents: 10000, existingDiscountCents: 10000 })).toMatchObject({
      ok: false,
      code: "nothing_to_comp",
    });

    // AT-ORD-10: 100.00 subtotal - 10% => 90.00; GST 4.50; QST 8.98; total 103.48.
    const discount = computeDiscountCents({ mode: "percent", percentBps: 1000 }, 10000);
    expect(discount.ok && discount.amountCents).toBe(1000);
    // AT-ORD-19: tips are calculated on the pre-tax subtotal and are neutral.
    expect(calculateTipCents(8400, 1800)).toBe(1512);
    expect(calculateTipCents(8400, 1500)).toBe(1260);
    expect(calculateTipCents(8400, 2000)).toBe(1680);
    expect(tipPresets(8400)).toEqual([
      { percentBps: 1500, tipCents: 1260 },
      { percentBps: 1800, tipCents: 1512 },
      { percentBps: 2000, tipCents: 1680 },
    ]);
  });
});
