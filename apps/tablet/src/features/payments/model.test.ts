import { describe, expect, it } from "vitest";
import {
  buildPaymentIntentPayload,
  buildReceiptPayload,
  calculateTipCents,
  createPaymentIdempotencyKey,
  customTipCents,
  customTipPercentBps,
  formatAmountInput,
  isValidEmail,
  isValidPhone,
  parseAmountInput,
  paymentChargeCents,
  preTaxSubtotalCents,
  quickCashAmounts,
  splitTenderTotals,
  TIP_PRESETS_BPS,
  tipPresets,
  validateCashTender,
  validatePaymentForm,
} from "./model";

describe("tablet payment model (STEP-024)", () => {
  it("offers neutral pre-tax presets with no default selection (AT-PAY-01/02/06)", () => {
    expect(TIP_PRESETS_BPS).toEqual([1500, 1800, 2000]);
    const subtotal = preTaxSubtotalCents({ subtotalCents: 8400, discountCents: 0 });
    expect(subtotal).toBe(8400);
    expect(tipPresets(subtotal)).toEqual([
      { percentBps: 1500, percent: 15, tipCents: 1260 },
      { percentBps: 1800, percent: 18, tipCents: 1512 },
      { percentBps: 2000, percent: 20, tipCents: 1680 },
    ]);
    expect(calculateTipCents(8400, 1800)).toBe(1512);
    // Tip is based on the discounted pre-tax subtotal, never on tax.
    expect(preTaxSubtotalCents({ subtotalCents: 8400, discountCents: 400 })).toBe(8000);
    expect(calculateTipCents(8000, 1800)).toBe(1440);
  });

  it("updates custom tip and live percentage (AT-PAY-03)", () => {
    expect(customTipCents(8400, "12,50")).toBe(1250);
    expect(customTipCents(8400, "12.50")).toBe(1250);
    expect(customTipCents(8400, "")).toBe(0);
    expect(customTipCents(8400, "abc")).toBeNull();
    expect(customTipPercentBps(8400, 1250)).toBe(1488);
    expect(customTipPercentBps(8400, 1512)).toBe(1800);
    expect(paymentChargeCents(8400, 1250)).toBe(9650);
  });

  it("formats/parses amounts and computes cash change + quick amounts (AT-PAY-09)", () => {
    expect(formatAmountInput(9658)).toBe("96,58");
    expect(formatAmountInput(9658, "en-CA")).toBe("96.58");
    expect(parseAmountInput("96,58")).toBe(9658);
    expect(validateCashTender(9658, 10000)).toEqual({ ok: true, changeCents: 342 });
    expect(validateCashTender(9658, 9000)).toEqual({ ok: false, shortfallCents: 658 });
    expect(quickCashAmounts(9658)).toEqual([9658, 10000]);
    expect(quickCashAmounts(4230)).toEqual([4230, 4500, 5000, 6000]);
  });

  it("validates forms and builds strict non-card payloads", () => {
    const base = {
      method: "terminal" as const,
      balanceCents: 9658,
      amountText: "96,58",
      tipCents: 0,
      standaloneReference: "",
      cashTenderedText: "",
      terminalAvailable: true,
    };
    expect(validatePaymentForm(base)).toEqual({
      ok: true,
      amountCents: 9658,
      cashTenderedCents: null,
    });
    expect(validatePaymentForm({ ...base, amountText: "100,00" })).toEqual({
      ok: false,
      issue: "amount_invalid",
    });
    expect(validatePaymentForm({ ...base, terminalAvailable: false })).toEqual({
      ok: false,
      issue: "terminal_unavailable",
    });
    expect(validatePaymentForm({ ...base, method: "standalone" })).toEqual({
      ok: false,
      issue: "standalone_reference",
    });
    expect(
      validatePaymentForm({
        ...base,
        method: "standalone",
        standaloneReference: "AUT-123",
      }),
    ).toEqual({ ok: true, amountCents: 9658, cashTenderedCents: null });
    expect(
      validatePaymentForm({
        ...base,
        method: "cash",
        cashTenderedText: "100,00",
      }),
    ).toEqual({ ok: true, amountCents: 9658, cashTenderedCents: 10000 });
    expect(
      validatePaymentForm({
        ...base,
        method: "cash",
        tipCents: 500,
        cashTenderedText: "100,00",
      }),
    ).toEqual({ ok: false, issue: "cash_tendered" });
    expect(
      validatePaymentForm({
        ...base,
        method: "cash",
        amountText: "100,00",
        cashTenderedText: "100,00",
      }),
    ).toEqual({ ok: false, issue: "amount_invalid" });

    const terminalPayload = buildPaymentIntentPayload({
      checkId: "chk_1",
      method: "terminal",
      amountCents: 5000,
      tipCents: 500,
      terminalId: "term_1",
      standaloneReference: "ignored",
      cashTenderedCents: 9999,
    });
    expect(terminalPayload).toEqual({
      checkId: "chk_1",
      method: "terminal",
      amountCents: 5000,
      tipCents: 500,
      terminalId: "term_1",
    });
    expect(
      buildPaymentIntentPayload({
        checkId: "chk_1",
        method: "cash",
        amountCents: 9658,
        tipCents: 0,
        cashTenderedCents: 10000,
      }),
    ).toEqual({
      checkId: "chk_1",
      method: "cash",
      amountCents: 9658,
      tipCents: 0,
      cashTenderedCents: 10000,
    });
    expect(
      buildPaymentIntentPayload({
        checkId: "chk_1",
        method: "standalone",
        amountCents: 9658,
        tipCents: 0,
        standaloneReference: " AUT-123 ",
      }),
    ).toEqual({
      checkId: "chk_1",
      method: "standalone",
      amountCents: 9658,
      tipCents: 0,
      standaloneReference: "AUT-123",
    });
    for (const payload of [terminalPayload]) {
      const keys = Object.keys(payload);
      expect(keys.some((key) => /pan|cvv|expir|track|card/i.test(key))).toBe(false);
    }
    expect(isValidEmail("guest@example.test")).toBe(true);
    expect(isValidEmail("not-an-email")).toBe(false);
    expect(isValidPhone("+1 514 555 0131")).toBe(true);
    expect(isValidPhone("123")).toBe(false);
    expect(buildReceiptPayload("email", "guest@example.test")).toEqual({
      channel: "email",
      destination: "guest@example.test",
    });
    expect(buildReceiptPayload("print", "ignored")).toEqual({ channel: "print" });
  });

  it("sums split tender exactly and generates unique idempotency keys", () => {
    expect(
      splitTenderTotals([
        { amountCents: 5000, tipCents: 0 },
        { amountCents: 2000, tipCents: 500 },
        { amountCents: 2658, tipCents: 1000 },
      ]),
    ).toEqual({ amountCents: 9658, tipCents: 1500, chargeCents: 11158, count: 3 });
    const first = createPaymentIdempotencyKey("chk_1");
    const second = createPaymentIdempotencyKey("chk_1");
    expect(first).not.toBe(second);
    expect(first.length).toBeGreaterThanOrEqual(8);
    expect(first.length).toBeLessThanOrEqual(200);
  });
});
