import { describe, expect, it } from "vitest";
import {
  buildClosePayments,
  buildCloseSnapshot,
  buildQuickBooksCloseExport,
  CLOSE_BOUNDARY_HOUR,
  CLOSE_MIN_VARIANCE_REASON_LENGTH,
  type CloseRefundSummary,
  type CloseSalesSummary,
  closePaymentKind,
  computeCloseVariance,
  isCloseVarianceExplained,
  normalizeVarianceReason,
  quickBooksCloseJournalLines,
} from "./close.js";

const SALES: CloseSalesSummary = {
  sessions: 10,
  covers: 32,
  checks: 10,
  subtotalCents: 30_000,
  discountCents: 500,
  netSalesCents: 29_500,
  gstCents: 1_475,
  qstCents: 2_943,
  taxCents: 4_418,
  serviceChargeCents: 0,
  tipsCents: 1_500,
  totalCents: 33_918,
};

const REFUNDS: CloseRefundSummary = {
  count: 2,
  amountCents: 3_000,
  tipsCents: 300,
  totalCents: 3_300,
  cashCents: 1_100,
  cardCents: 2_200,
};

describe("daily close rules (STEP-026)", () => {
  it("classifies payment providers and computes cash/card totals", () => {
    expect(CLOSE_BOUNDARY_HOUR).toBe(4);
    expect(closePaymentKind("cash")).toBe("cash");
    expect(closePaymentKind("CASH")).toBe("cash");
    expect(closePaymentKind("moneris")).toBe("card");
    expect(closePaymentKind("moneris_manual")).toBe("card");
    const payments = buildClosePayments([
      { provider: "cash", payments: 2, amountCents: 10_000, tipsCents: 500 },
      { provider: "moneris", payments: 8, amountCents: 20_000, tipsCents: 1_000 },
    ]);
    expect(payments.cash).toEqual({
      payments: 2,
      amountCents: 10_000,
      tipsCents: 500,
      totalCents: 10_500,
    });
    expect(payments.card.totalCents).toBe(21_000);
    expect(payments.total.totalCents).toBe(31_500);
    expect(payments.lines[0]).toMatchObject({ provider: "cash", kind: "cash", totalCents: 10_500 });
  });

  it("computes signed variances and requires an explanation for any difference", () => {
    const zero = computeCloseVariance({
      expectedCashCents: 10_000,
      countedCashCents: 10_000,
      expectedCardCents: 20_000,
      cardBatchCents: 20_000,
    });
    expect(zero).toEqual({
      cashVarianceCents: 0,
      cardVarianceCents: 0,
      totalVarianceCents: 0,
      hasVariance: false,
      requiresExplanation: false,
    });
    expect(isCloseVarianceExplained(zero, null)).toBe(true);

    const mixed = computeCloseVariance({
      expectedCashCents: 10_000,
      countedCashCents: 9_500,
      expectedCardCents: 20_000,
      cardBatchCents: 20_200,
    });
    expect(mixed).toMatchObject({
      cashVarianceCents: -500,
      cardVarianceCents: 200,
      totalVarianceCents: -300,
      requiresExplanation: true,
    });
    expect(isCloseVarianceExplained(mixed, null)).toBe(false);
    expect(isCloseVarianceExplained(mixed, "  ")).toBe(false);
    expect(isCloseVarianceExplained(mixed, "ab")).toBe(false);
    expect(CLOSE_MIN_VARIANCE_REASON_LENGTH).toBe(3);
    expect(isCloseVarianceExplained(mixed, "Pourboire mal saisi")).toBe(true);
    expect(normalizeVarianceReason("  écart caisse  ")).toBe("écart caisse");
    expect(normalizeVarianceReason("   ")).toBeNull();
  });

  it("builds the immutable close snapshot with refunds on the original day", () => {
    const snapshot = buildCloseSnapshot({
      businessDate: "2027-03-21",
      timezone: "America/Toronto",
      rangeStart: "2027-03-21T08:00:00.000Z",
      rangeEnd: "2027-03-22T08:00:00.000Z",
      closedAt: "2027-03-22T03:30:00.000Z",
      sales: SALES,
      paymentLines: [
        { provider: "cash", payments: 3, amountCents: 10_000, tipsCents: 500 },
        { provider: "moneris", payments: 7, amountCents: 20_000, tipsCents: 1_000 },
      ],
      refunds: REFUNDS,
      cashCountedCents: 9_400,
      cardBatchCents: 18_800,
      cardBatchSource: "settlement",
      cardSettlementRef: "mon_sbx_batch_1",
      varianceReason: null,
      notes: null,
    });
    expect(snapshot.expectedCashCents).toBe(9_400);
    expect(snapshot.expectedCardCents).toBe(18_800);
    expect(snapshot.cashVarianceCents).toBe(0);
    expect(snapshot.cardVarianceCents).toBe(0);
    expect(snapshot.variance.totalVarianceCents).toBe(0);
    expect(snapshot.cardBatchSource).toBe("settlement");
    expect(snapshot.boundaryHour).toBe(4);
    expect(snapshot.sales.netSalesCents).toBe(29_500);
    expect(snapshot.refunds.totalCents).toBe(3_300);

    const withVariance = buildCloseSnapshot({
      businessDate: "2027-03-21",
      timezone: "America/Toronto",
      rangeStart: "2027-03-21T08:00:00.000Z",
      rangeEnd: "2027-03-22T08:00:00.000Z",
      closedAt: "2027-03-22T03:30:00.000Z",
      sales: SALES,
      paymentLines: [
        { provider: "cash", payments: 3, amountCents: 10_000, tipsCents: 500 },
        { provider: "moneris", payments: 7, amountCents: 20_000, tipsCents: 1_000 },
      ],
      refunds: REFUNDS,
      cashCountedCents: 9_000,
      cardBatchCents: 18_800,
      cardBatchSource: "manual",
      cardSettlementRef: null,
      varianceReason: "Écart de caisse expliqué",
      notes: "Sac de dépôt #4",
    });
    expect(withVariance.cashVarianceCents).toBe(-400);
    expect(withVariance.variance).toEqual({
      totalVarianceCents: -400,
      reason: "Écart de caisse expliqué",
    });
  });

  it("builds a QuickBooks export whose sales, tax, tips, and payments match the close", () => {
    const snapshot = buildCloseSnapshot({
      businessDate: "2027-03-21",
      timezone: "America/Toronto",
      rangeStart: "2027-03-21T08:00:00.000Z",
      rangeEnd: "2027-03-22T08:00:00.000Z",
      closedAt: "2027-03-22T03:30:00.000Z",
      sales: SALES,
      paymentLines: [
        { provider: "cash", payments: 3, amountCents: 10_000, tipsCents: 500 },
        { provider: "moneris", payments: 7, amountCents: 20_000, tipsCents: 1_000 },
      ],
      refunds: REFUNDS,
      cashCountedCents: 9_400,
      cardBatchCents: 18_800,
      cardBatchSource: "settlement",
      cardSettlementRef: "mon_sbx_batch_1",
      varianceReason: null,
      notes: null,
    });
    const exported = buildQuickBooksCloseExport({
      closeId: "cls_test_1",
      revision: 1,
      currency: "CAD",
      generatedAt: "2027-03-22T03:30:01.000Z",
      snapshot,
    });
    expect(exported).toMatchObject({
      kind: "daily_close",
      closeId: "cls_test_1",
      revision: 1,
      businessDate: "2027-03-21",
      currency: "CAD",
    });
    expect(exported.totals).toEqual({
      netSalesCents: 29_500,
      gstCents: 1_475,
      qstCents: 2_943,
      taxCents: 4_418,
      tipsCents: 1_500,
      serviceChargeCents: 0,
      totalSalesCents: 33_918,
      paymentsCents: 31_500,
      refundsCents: 3_300,
      cashExpectedCents: 9_400,
      cardExpectedCents: 18_800,
      varianceCents: 0,
    });
    const lines = quickBooksCloseJournalLines(exported.totals);
    expect(lines.find((line) => line.account === "Sales")).toMatchObject({
      side: "credit",
      amountCents: 29_500,
    });
    expect(lines.find((line) => line.account === "GST collected")?.amountCents).toBe(1_475);
    expect(lines.find((line) => line.account === "QST collected")?.amountCents).toBe(2_943);
    expect(lines.find((line) => line.account === "Tips payable")?.amountCents).toBe(1_500);
    expect(lines.find((line) => line.account === "Cash")?.amountCents).toBe(9_400);
    expect(lines.find((line) => line.account === "Card clearing")?.amountCents).toBe(18_800);
  });
});
