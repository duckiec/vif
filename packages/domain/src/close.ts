/**
 * Pure end-of-day close rules (STEP-026, PLAN 3.8/3.9, docs/acceptance-tests.md).
 *
 * A service day is closed as an immutable snapshot of the day's sales, taxes,
 * tips, payments, refunds, cash count, card batch readback, and variance. Any
 * variance must be explained (reason >= 3 characters) before the day can close.
 * QuickBooks receives the same snapshot totals through a sandbox adapter.
 */

export const CLOSE_BOUNDARY_HOUR = 4;
export const CLOSE_MIN_VARIANCE_REASON_LENGTH = 3;

export type CloseStatus = "closed" | "reopened";
export type PaymentKind = "cash" | "card";
export type CardBatchSource = "settlement" | "local" | "manual";

export function closePaymentKind(provider: string): PaymentKind {
  return provider.trim().toLowerCase() === "cash" ? "cash" : "card";
}

export interface CloseSalesSummary {
  sessions: number;
  covers: number;
  checks: number;
  subtotalCents: number;
  discountCents: number;
  netSalesCents: number;
  gstCents: number;
  qstCents: number;
  taxCents: number;
  serviceChargeCents: number;
  tipsCents: number;
  totalCents: number;
}

export interface ClosePaymentInput {
  provider: string;
  payments: number;
  amountCents: number;
  tipsCents: number;
}

export interface ClosePaymentLine extends ClosePaymentInput {
  kind: PaymentKind;
  totalCents: number;
}

export interface ClosePaymentGroup {
  payments: number;
  amountCents: number;
  tipsCents: number;
  totalCents: number;
}

export interface ClosePaymentsSummary {
  lines: ClosePaymentLine[];
  cash: ClosePaymentGroup;
  card: ClosePaymentGroup;
  total: ClosePaymentGroup;
}

export interface CloseRefundSummary {
  count: number;
  amountCents: number;
  tipsCents: number;
  totalCents: number;
  cashCents: number;
  cardCents: number;
}

export interface CloseVarianceResult {
  cashVarianceCents: number;
  cardVarianceCents: number;
  totalVarianceCents: number;
  hasVariance: boolean;
  requiresExplanation: boolean;
}

export interface CloseSnapshot {
  businessDate: string;
  timezone: string;
  boundaryHour: number;
  rangeStart: string;
  rangeEnd: string;
  closedAt: string;
  sales: CloseSalesSummary;
  payments: ClosePaymentsSummary;
  refunds: CloseRefundSummary;
  expectedCashCents: number;
  cashCountedCents: number;
  cashVarianceCents: number;
  expectedCardCents: number;
  cardBatchCents: number;
  cardVarianceCents: number;
  cardBatchSource: CardBatchSource;
  cardSettlementRef: string | null;
  variance: {
    totalVarianceCents: number;
    reason: string | null;
  };
  notes: string | null;
}

export interface CloseSnapshotInput {
  businessDate: string;
  timezone: string;
  rangeStart: string;
  rangeEnd: string;
  closedAt: string;
  sales: CloseSalesSummary;
  paymentLines: ReadonlyArray<ClosePaymentInput>;
  refunds: CloseRefundSummary;
  cashCountedCents: number;
  cardBatchCents: number;
  cardBatchSource: CardBatchSource;
  cardSettlementRef: string | null;
  varianceReason: string | null;
  notes: string | null;
}

export function computeCloseVariance(input: {
  expectedCashCents: number;
  countedCashCents: number;
  expectedCardCents: number;
  cardBatchCents: number;
}): CloseVarianceResult {
  const cashVarianceCents =
    Math.round(input.countedCashCents) - Math.round(input.expectedCashCents);
  const cardVarianceCents = Math.round(input.cardBatchCents) - Math.round(input.expectedCardCents);
  const totalVarianceCents = cashVarianceCents + cardVarianceCents;
  return {
    cashVarianceCents,
    cardVarianceCents,
    totalVarianceCents,
    hasVariance: totalVarianceCents !== 0 || cashVarianceCents !== 0 || cardVarianceCents !== 0,
    requiresExplanation:
      totalVarianceCents !== 0 || cashVarianceCents !== 0 || cardVarianceCents !== 0,
  };
}

export function normalizeVarianceReason(reason: string | null | undefined): string | null {
  const trimmed = (reason ?? "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** True when the day balances or the variance carries a sufficient explanation. */
export function isCloseVarianceExplained(
  variance: Pick<CloseVarianceResult, "requiresExplanation">,
  reason: string | null | undefined,
): boolean {
  if (!variance.requiresExplanation) {
    return true;
  }
  return (reason ?? "").trim().length >= CLOSE_MIN_VARIANCE_REASON_LENGTH;
}

function sumGroup(lines: ReadonlyArray<ClosePaymentLine>): ClosePaymentGroup {
  return lines.reduce<ClosePaymentGroup>(
    (acc, line) => ({
      payments: acc.payments + line.payments,
      amountCents: acc.amountCents + line.amountCents,
      tipsCents: acc.tipsCents + line.tipsCents,
      totalCents: acc.totalCents + line.totalCents,
    }),
    { payments: 0, amountCents: 0, tipsCents: 0, totalCents: 0 },
  );
}

export function buildClosePayments(
  inputLines: ReadonlyArray<ClosePaymentInput>,
): ClosePaymentsSummary {
  const lines: ClosePaymentLine[] = inputLines.map((line) => ({
    ...line,
    kind: closePaymentKind(line.provider),
    totalCents: line.amountCents + line.tipsCents,
  }));
  const cashLines = lines.filter((line) => line.kind === "cash");
  const cardLines = lines.filter((line) => line.kind === "card");
  return {
    lines,
    cash: sumGroup(cashLines),
    card: sumGroup(cardLines),
    total: sumGroup(lines),
  };
}

/**
 * Builds the immutable close snapshot. Expected cash/card are the collected
 * payment totals (amount + tip) less approved refunds on the original service
 * day; variances compare the counted cash and card batch readback against them.
 */
export function buildCloseSnapshot(input: CloseSnapshotInput): CloseSnapshot {
  const payments = buildClosePayments(input.paymentLines);
  const expectedCashCents = payments.cash.totalCents - input.refunds.cashCents;
  const expectedCardCents = payments.card.totalCents - input.refunds.cardCents;
  const variance = computeCloseVariance({
    expectedCashCents,
    countedCashCents: input.cashCountedCents,
    expectedCardCents,
    cardBatchCents: input.cardBatchCents,
  });
  const reason = normalizeVarianceReason(input.varianceReason);
  return {
    businessDate: input.businessDate,
    timezone: input.timezone,
    boundaryHour: CLOSE_BOUNDARY_HOUR,
    rangeStart: input.rangeStart,
    rangeEnd: input.rangeEnd,
    closedAt: input.closedAt,
    sales: input.sales,
    payments,
    refunds: input.refunds,
    expectedCashCents,
    cashCountedCents: Math.round(input.cashCountedCents),
    cashVarianceCents: variance.cashVarianceCents,
    expectedCardCents,
    cardBatchCents: Math.round(input.cardBatchCents),
    cardVarianceCents: variance.cardVarianceCents,
    cardBatchSource: input.cardBatchSource,
    cardSettlementRef: input.cardSettlementRef,
    variance: {
      totalVarianceCents: variance.totalVarianceCents,
      reason,
    },
    notes: input.notes,
  };
}

export interface QuickBooksCloseTotals {
  netSalesCents: number;
  gstCents: number;
  qstCents: number;
  taxCents: number;
  tipsCents: number;
  serviceChargeCents: number;
  totalSalesCents: number;
  paymentsCents: number;
  refundsCents: number;
  cashExpectedCents: number;
  cardExpectedCents: number;
  varianceCents: number;
}

export interface QuickBooksCloseExport {
  kind: "daily_close";
  closeId: string;
  revision: number;
  businessDate: string;
  currency: string;
  generatedAt: string;
  totals: QuickBooksCloseTotals;
  snapshot: CloseSnapshot;
}

/** Maps a close snapshot to the exact totals exported to QuickBooks (AT-INT-11). */
export function buildQuickBooksCloseExport(input: {
  closeId: string;
  revision: number;
  currency: string;
  generatedAt: string;
  snapshot: CloseSnapshot;
}): QuickBooksCloseExport {
  const { snapshot } = input;
  return {
    kind: "daily_close",
    closeId: input.closeId,
    revision: input.revision,
    businessDate: snapshot.businessDate,
    currency: input.currency,
    generatedAt: input.generatedAt,
    totals: {
      netSalesCents: snapshot.sales.netSalesCents,
      gstCents: snapshot.sales.gstCents,
      qstCents: snapshot.sales.qstCents,
      taxCents: snapshot.sales.taxCents,
      tipsCents: snapshot.sales.tipsCents,
      serviceChargeCents: snapshot.sales.serviceChargeCents,
      totalSalesCents: snapshot.sales.totalCents,
      paymentsCents: snapshot.payments.total.totalCents,
      refundsCents: snapshot.refunds.totalCents,
      cashExpectedCents: snapshot.expectedCashCents,
      cardExpectedCents: snapshot.expectedCardCents,
      varianceCents: snapshot.variance.totalVarianceCents,
    },
    snapshot,
  };
}

/** Debits/credits shown in the QuickBooks export preview and stored in the job. */
export function quickBooksCloseJournalLines(totals: QuickBooksCloseTotals): Array<{
  account: string;
  side: "debit" | "credit";
  amountCents: number;
}> {
  return [
    { account: "Cash", side: "debit", amountCents: totals.cashExpectedCents },
    { account: "Card clearing", side: "debit", amountCents: totals.cardExpectedCents },
    { account: "Sales", side: "credit", amountCents: totals.netSalesCents },
    { account: "GST collected", side: "credit", amountCents: totals.gstCents },
    { account: "QST collected", side: "credit", amountCents: totals.qstCents },
    { account: "Service charge", side: "credit", amountCents: totals.serviceChargeCents },
    { account: "Tips payable", side: "credit", amountCents: totals.tipsCents },
  ];
}
