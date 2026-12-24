import { describe, expect, it } from "vitest";
import {
  allocateEqual,
  allocateProportional,
  buildSplitConfigFromDraft,
  cloneSplitDraft,
  computeDraftPlan,
  computeTabletSplits,
  defaultSeats,
  defaultSplitDraft,
  draftFromDetail,
  draftFromSavedSplits,
  isManagerRoles,
  parseAmountInputCents,
  parsePercentInputBps,
  popUndo,
  pushUndo,
  remainingToAllocateCents,
  splitItemsFromDetail,
  totalsSnapshot,
} from "./model";
import type { CheckDetail, SplitDraft, TabletSplitItem } from "./types";

const totals = {
  subtotalCents: 10000,
  discountCents: 0,
  gstCents: 500,
  qstCents: 998,
  taxCents: 1498,
  serviceChargeCents: 0,
  totalCents: 11498,
};

const items: TabletSplitItem[] = [
  { id: "itm_a", seat: 1, qty: 1, unitPriceCents: 4000 },
  { id: "itm_b", seat: 2, qty: 1, unitPriceCents: 6000 },
];

function makeDetail(): CheckDetail {
  return {
    id: "chk_1",
    reference: "ABC123",
    orderId: "ord_1",
    tableSessionId: "tses_1",
    tableId: "tbl_1",
    tableLabel: "D02",
    sectionName: "Façade",
    guestId: null,
    guestName: "Camille Tremblay",
    covers: 4,
    serverId: "usr_1",
    serverName: "Server A",
    sessionStatus: "open",
    tableStatus: "ordering",
    status: "open",
    channel: "dine_in",
    openedAt: "2027-03-26T23:00:00.000Z",
    closedAt: null,
    totals: {
      ...totals,
      tipCents: 0,
      paidCents: 0,
      balanceCents: 11498,
    },
    items: [
      {
        id: "oit_a",
        menuItemId: "itm_a",
        nameFr: "Salade",
        nameEn: "Salad",
        seat: 1,
        course: "starter",
        qty: 1,
        status: "sent",
        notes: null,
        unitPriceCents: 4000,
        lineTotalCents: 4000,
        modifiers: [],
        createdAt: "2027-03-26T23:01:00.000Z",
      },
      {
        id: "oit_b",
        menuItemId: "itm_b",
        nameFr: "Saumon",
        nameEn: "Salmon",
        seat: 2,
        course: "main",
        qty: 1,
        status: "sent",
        notes: null,
        unitPriceCents: 6000,
        lineTotalCents: 6000,
        modifiers: [],
        createdAt: "2027-03-26T23:02:00.000Z",
      },
    ],
    discounts: [],
    voids: [],
    splits: [],
    payments: [],
  };
}

describe("tablet check model", () => {
  it("allocates proportional/equal cents using largest remainder", () => {
    expect(allocateProportional(998, [3000, 3000, 4000])).toEqual([300, 299, 399]);
    expect(allocateProportional(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocateProportional(10, [0, 1])).toEqual([0, 10]);
    expect(allocateEqual(10348, 3)).toEqual([3450, 3449, 3449]);
  });

  it("computes seat, amount, equal, item, shared, and override splits with exact totals", () => {
    const seat = computeTabletSplits({
      totals,
      items,
      config: { mode: "seat", seats: [1, 2] },
    });
    expect(seat.ok).toBe(true);
    if (seat.ok) {
      expect(seat.plan.splits.map((split) => split.totalCents)).toEqual([4599, 6899]);
      expect(seat.plan.sumTotalCents).toBe(11498);
      expect(seat.plan.balanced).toBe(true);
    }

    const amount = computeTabletSplits({
      totals,
      items,
      config: { mode: "amount", amountsCents: [3000, 3000, 4000] },
    });
    expect(amount.ok).toBe(true);
    if (amount.ok) {
      expect(amount.plan.splits.map((split) => split.qstCents)).toEqual([300, 299, 399]);
      expect(amount.plan.splits.map((split) => split.totalCents)).toEqual([3450, 3449, 4599]);
      expect(amount.plan.sumTotalCents).toBe(11498);
    }

    const equal = computeTabletSplits({
      totals,
      items,
      config: { mode: "equal", ways: 3 },
    });
    expect(equal.ok).toBe(true);
    if (equal.ok) {
      expect(equal.plan.splits.map((split) => split.subtotalCents)).toEqual([3334, 3333, 3333]);
      expect(equal.plan.sumTotalCents).toBe(11498);
      expect(equal.plan.balanced).toBe(true);
    }

    const grouped = computeTabletSplits({
      totals,
      items,
      config: { mode: "item", itemGroups: [["itm_a", "itm_b"]] },
    });
    expect(grouped.ok).toBe(true);
    if (grouped.ok) {
      expect(grouped.plan.splits).toHaveLength(1);
      expect(grouped.plan.splits[0]?.itemIds).toEqual(["itm_a", "itm_b"]);
      expect(grouped.plan.sumTotalCents).toBe(11498);
    }

    const moved = computeTabletSplits({
      totals,
      items,
      config: { mode: "seat", seats: [1, 2], seatOverrides: { itm_a: 2 } },
    });
    expect(moved.ok).toBe(true);
    if (moved.ok) {
      expect(moved.plan.splits.map((split) => split.subtotalCents)).toEqual([0, 10000]);
      expect(moved.plan.splits.map((split) => split.itemIds)).toEqual([[], ["itm_a", "itm_b"]]);
    }

    const shared = computeTabletSplits({
      totals: {
        ...totals,
        subtotalCents: 11500,
        gstCents: 575,
        qstCents: 1147,
        taxCents: 1722,
        totalCents: 13222,
      },
      items: [
        ...items,
        { id: "itm_shared", seat: null, qty: 1, unitPriceCents: 1500, shared: true },
      ],
      config: { mode: "seat", seats: [1, 2], sharedWeights: { 1: 1, 2: 3 } },
    });
    expect(shared.ok).toBe(true);
    if (shared.ok) {
      expect(shared.plan.splits.map((split) => split.subtotalCents)).toEqual([4375, 7125]);
      expect(shared.plan.splits[0]?.sharedItemIds).toEqual(["itm_shared"]);
      expect(shared.plan.sumTotalCents).toBe(13222);
      expect(shared.plan.balanced).toBe(true);
    }
  });

  it("reports split validation problems", () => {
    const mismatch = computeTabletSplits({
      totals,
      items,
      config: { mode: "amount", amountsCents: [3000, 3000] },
    });
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) {
      expect(mismatch.errors[0]).toMatchObject({ code: "amounts_mismatch", remainingCents: 4000 });
    }
    const badWeights = computeTabletSplits({
      totals,
      items,
      config: { mode: "seat", seats: [1, 2], sharedWeights: { 1: 0, 2: 0 } },
    });
    expect(badWeights.ok).toBe(false);
    const badWays = computeTabletSplits({ totals, items, config: { mode: "equal", ways: 1 } });
    expect(badWays.ok).toBe(false);
    const missing = computeTabletSplits({
      totals,
      items,
      config: { mode: "item", itemGroups: [["itm_a"]] },
    });
    expect(missing.ok).toBe(false);
  });

  it("parses amount and percent inputs without float drift and detects manager roles", () => {
    expect(parseAmountInputCents("30")).toBe(3000);
    expect(parseAmountInputCents("30,50")).toBe(3050);
    expect(parseAmountInputCents("30.5")).toBe(3050);
    expect(parseAmountInputCents(" 1 000,99 ")).toBe(100099);
    expect(parseAmountInputCents("")).toBeNull();
    expect(parseAmountInputCents("-5")).toBeNull();
    expect(parseAmountInputCents("12,345")).toBeNull();
    expect(parseAmountInputCents("abc")).toBeNull();
    expect(parsePercentInputBps("10")).toBe(1000);
    expect(parsePercentInputBps("12,5")).toBe(1250);
    expect(parsePercentInputBps("100")).toBe(10000);
    expect(parsePercentInputBps("0")).toBeNull();
    expect(parsePercentInputBps("100,01")).toBeNull();
    expect(parsePercentInputBps("ten")).toBeNull();
    expect(isManagerRoles(["manager"])).toBe(true);
    expect(isManagerRoles(["owner"])).toBe(true);
    expect(isManagerRoles(["server", "bartender"])).toBe(false);
  });

  it("builds drafts, configs, saved-split restoration, and live plans from check detail", () => {
    const detail = makeDetail();
    expect(totalsSnapshot(detail).totalCents).toBe(11498);
    expect(defaultSeats(detail)).toEqual([1, 2, 3, 4]);
    expect(splitItemsFromDetail(detail)).toEqual([
      { id: "oit_a", seat: 1, qty: 1, status: "sent", unitPriceCents: 4000, shared: false },
      { id: "oit_b", seat: 2, qty: 1, status: "sent", unitPriceCents: 6000, shared: false },
    ]);

    const draft = defaultSplitDraft(detail);
    expect(draft).toMatchObject({
      mode: "seat",
      seats: [1, 2, 3, 4],
      sharedWeights: { "1": 1, "2": 1, "3": 1, "4": 1 },
      itemGroups: [["oit_a"], ["oit_b"]],
      ways: 2,
    });
    const plan = computeDraftPlan(detail, draft);
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.plan.splits).toHaveLength(4);
      expect(plan.plan.sumTotalCents).toBe(11498);
      expect(plan.plan.balanced).toBe(true);
    }

    const amountDraft: SplitDraft = {
      ...draft,
      mode: "amount",
      amountDrafts: ["30", "30", "40"],
    };
    expect(remainingToAllocateCents(detail, amountDraft)).toBe(0);
    expect(buildSplitConfigFromDraft(detail, amountDraft)).toEqual({
      ok: true,
      config: { mode: "amount", amountsCents: [3000, 3000, 4000] },
    });
    const amountPlan = computeDraftPlan(detail, amountDraft);
    expect(amountPlan.ok).toBe(true);
    const invalidAmount = computeDraftPlan(detail, {
      ...amountDraft,
      amountDrafts: ["30", "abc", "40"],
    });
    expect(invalidAmount.ok).toBe(false);
    expect(remainingToAllocateCents(detail, { ...amountDraft, amountDrafts: ["30", ""] })).toBe(
      7000,
    );

    const itemDraft: SplitDraft = {
      ...draft,
      mode: "item",
      itemGroups: [["oit_a", "oit_b"]],
    };
    expect(buildSplitConfigFromDraft(detail, itemDraft)).toEqual({
      ok: true,
      config: { mode: "item", itemGroups: [["oit_a", "oit_b"]] },
    });
    const repairedItemDraft: SplitDraft = {
      ...draft,
      mode: "item",
      itemGroups: [["oit_a"]],
    };
    expect(buildSplitConfigFromDraft(detail, repairedItemDraft)).toEqual({
      ok: true,
      config: { mode: "item", itemGroups: [["oit_a"], ["oit_b"]] },
    });

    const savedDetail: CheckDetail = {
      ...detail,
      splits: [
        {
          id: "spl_1",
          kind: "seat",
          label: "1",
          seat: 1,
          amountCents: 4599,
          subtotalCents: 4000,
          discountCents: 0,
          gstCents: 200,
          qstCents: 399,
          taxCents: 599,
          serviceChargeCents: 0,
          status: "open",
          itemIds: ["oit_a"],
          sharedItemIds: [],
          weights: [2],
          createdAt: "2027-03-26T23:10:00.000Z",
        },
        {
          id: "spl_2",
          kind: "seat",
          label: "2",
          seat: 2,
          amountCents: 6899,
          subtotalCents: 6000,
          discountCents: 0,
          gstCents: 300,
          qstCents: 599,
          taxCents: 899,
          serviceChargeCents: 0,
          status: "open",
          itemIds: ["oit_b"],
          sharedItemIds: [],
          weights: [1],
          createdAt: "2027-03-26T23:10:00.000Z",
        },
        {
          id: "spl_3",
          kind: "seat",
          label: "3",
          seat: 3,
          amountCents: 0,
          subtotalCents: 0,
          discountCents: 0,
          gstCents: 0,
          qstCents: 0,
          taxCents: 0,
          serviceChargeCents: 0,
          status: "open",
          itemIds: [],
          sharedItemIds: [],
          weights: [1],
          createdAt: "2027-03-26T23:10:00.000Z",
        },
        {
          id: "spl_4",
          kind: "seat",
          label: "4",
          seat: 4,
          amountCents: 0,
          subtotalCents: 0,
          discountCents: 0,
          gstCents: 0,
          qstCents: 0,
          taxCents: 0,
          serviceChargeCents: 0,
          status: "open",
          itemIds: [],
          sharedItemIds: [],
          weights: [1],
          createdAt: "2027-03-26T23:10:00.000Z",
        },
      ],
    };
    const restored = draftFromDetail(savedDetail);
    expect(restored.mode).toBe("seat");
    expect(restored.seatOverrides).toEqual({ oit_a: 1, oit_b: 2 });
    expect(restored.sharedWeights["1"]).toBe(2);
    expect(draftFromSavedSplits(savedDetail).mode).toBe("seat");
  });

  it("maintains an undo history of split draft snapshots", () => {
    const detail = makeDetail();
    const first = defaultSplitDraft(detail);
    const second = cloneSplitDraft(first);
    second.mode = "equal";
    second.ways = 3;
    const third = cloneSplitDraft(second);
    third.mode = "amount";
    let history = pushUndo([], first);
    history = pushUndo(history, second);
    const undone = popUndo(history);
    expect(undone.draft).toEqual(second);
    expect(undone.history).toHaveLength(1);
    const again = popUndo(undone.history);
    expect(again.draft).toEqual(first);
    expect(again.history).toEqual([]);
    expect(popUndo([]).draft).toBeNull();
    // Snapshots are independent clones.
    const mutated = cloneSplitDraft(first);
    mutated.amountDrafts.push("99");
    expect(first.amountDrafts).toEqual(["", ""]);
  });
});
