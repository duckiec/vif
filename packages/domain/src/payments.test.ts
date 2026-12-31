import { describe, expect, it } from "vitest";
import {
  customTipPercentBps,
  PAYMENT_METHODS,
  paymentChargeCents,
  preTaxSubtotalCents,
  summarizeSplitTender,
  tipPresetOptions,
  validateCashTender,
} from "./payments.js";

describe("payment presentment rules (STEP-024)", () => {
  it("computes neutral equal-weight tip presets on the pre-tax subtotal (AT-PAY-01/02/16)", () => {
    // 84.00 $ pre-tax; 15/18/20% are computed before GST/QST and service charge.
    const options = tipPresetOptions(8400);
    expect(options).toEqual([
      { percentBps: 1500, percent: 15, tipCents: 1260 },
      { percentBps: 1800, percent: 18, tipCents: 1512 },
      { percentBps: 2000, percent: 20, tipCents: 1680 },
    ]);
    expect(options.every((option) => option.tipCents > 0)).toBe(true);
    // Presets are flat equal-weight options: no recommended/default flag exists.
    expect(Object.keys(options[0] ?? {}).sort()).toEqual(["percent", "percentBps", "tipCents"]);
    expect(preTaxSubtotalCents({ subtotalCents: 8400, discountCents: 400 })).toBe(8000);
    expect(tipPresetOptions(0).map((option) => option.tipCents)).toEqual([0, 0, 0]);
  });

  it("derives live custom tip percentages and exact charge totals (AT-PAY-03)", () => {
    expect(customTipPercentBps(8400, 1250)).toBe(1488);
    expect(customTipPercentBps(8400, 1512)).toBe(1800);
    expect(customTipPercentBps(0, 500)).toBe(0);
    expect(customTipPercentBps(8400, -1)).toBe(0);
    expect(paymentChargeCents(8400, 1250)).toBe(9650);
    expect(paymentChargeCents(0, 0)).toBe(0);
    expect(PAYMENT_METHODS).toEqual(["terminal", "cash", "standalone"]);
  });

  it("validates cash tender and computes change without floats (AT-PAY-09)", () => {
    expect(validateCashTender({ chargeCents: 9650, tenderedCents: 10000 })).toEqual({
      ok: true,
      changeCents: 350,
    });
    expect(validateCashTender({ chargeCents: 9650, tenderedCents: 9650 })).toEqual({
      ok: true,
      changeCents: 0,
    });
    expect(validateCashTender({ chargeCents: 9650, tenderedCents: 9000 })).toEqual({
      ok: false,
      code: "insufficient_tender",
      shortfallCents: 650,
    });
    expect(validateCashTender({ chargeCents: 9650, tenderedCents: -1 })).toMatchObject({
      ok: false,
      code: "invalid_tender",
    });
  });

  it("matches split tender totals exactly across two cards and cash (AT-PAY-09)", () => {
    // Check total 96.58 $ ($84.00 + GST $4.20 + QST $8.38).
    const summary = summarizeSplitTender({
      checkTotalCents: 9658,
      tenders: [
        { amountCents: 5000, tipCents: 0 },
        { amountCents: 2000, tipCents: 500 },
        { amountCents: 2658, tipCents: 1000 },
      ],
    });
    expect(summary).toMatchObject({
      tenderCount: 3,
      appliedCents: 9658,
      tipCents: 1500,
      chargeCents: 11158,
      paidBeforeCents: 0,
      paidAfterCents: 9658,
      remainingCents: 0,
      differenceCents: 0,
      balanced: true,
      valid: true,
      errors: [],
    });

    const partial = summarizeSplitTender({
      checkTotalCents: 9658,
      tenders: [{ amountCents: 5000, tipCents: 0 }, { amountCents: 2000 }],
    });
    expect(partial).toMatchObject({
      paidAfterCents: 7000,
      remainingCents: 2658,
      differenceCents: -2658,
      balanced: false,
      valid: true,
    });

    const afterCash = summarizeSplitTender({
      checkTotalCents: 9658,
      paidCents: 7000,
      tenders: [{ amountCents: 2658, tipCents: 1000 }],
    });
    expect(afterCash).toMatchObject({
      paidAfterCents: 9658,
      remainingCents: 0,
      balanced: true,
      valid: true,
    });

    const over = summarizeSplitTender({
      checkTotalCents: 9658,
      tenders: [{ amountCents: 10000 }],
    });
    expect(over.valid).toBe(false);
    expect(over.balanced).toBe(false);
    expect(over.errors).toContain("amount_exceeds_balance");
    expect(over.differenceCents).toBe(342);
  });

  it("rejects invalid split tender entries", () => {
    const summary = summarizeSplitTender({
      checkTotalCents: 9658,
      tenders: [{ amountCents: 0 }, { amountCents: 100, tipCents: -100 }, { amountCents: 1000 }],
    });
    expect(summary.valid).toBe(false);
    expect(summary.errors).toEqual(["invalid_amount", "invalid_tip"]);
    expect(summary.appliedCents).toBe(1000);
    expect(summary.tipCents).toBe(0);
  });
});
