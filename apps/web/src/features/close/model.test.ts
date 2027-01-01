import { describe, expect, it } from "vitest";
import {
  cardSourceLabelKey,
  closeApiPath,
  closeExportPath,
  closePageHref,
  closeStatusKey,
  closeStatusTone,
  displaySummaryForState,
  formatCentsInput,
  formatCloseDate,
  formatVariance,
  parseCloseDate,
  parseDollarsToCents,
  previewVariance,
  providerLabelKey,
  quickBooksErrorLabelKey,
  quickBooksJobStatusKey,
  quickBooksJobStatusTone,
  quickBooksStateKey,
  quickBooksStateTone,
  varianceIsExplained,
} from "./model";
import type { CloseDailySummary, CloseState } from "./types";

const SALES = {
  sessions: 2,
  covers: 6,
  checks: 2,
  subtotalCents: 16000,
  discountCents: 500,
  netSalesCents: 15500,
  gstCents: 775,
  qstCents: 1547,
  taxCents: 2322,
  serviceChargeCents: 0,
  tipsCents: 2800,
  totalCents: 17822,
};

const SUMMARY: CloseDailySummary = {
  date: "2027-03-21",
  rangeStart: "2027-03-21T08:00:00.000Z",
  rangeEnd: "2027-03-22T08:00:00.000Z",
  sales: SALES,
  payments: {
    lines: [],
    cash: { payments: 1, amountCents: 10923, tipsCents: 1800, totalCents: 12723 },
    card: { payments: 1, amountCents: 6899, tipsCents: 1000, totalCents: 7899 },
    total: { payments: 2, amountCents: 17822, tipsCents: 2800, totalCents: 20622 },
  },
  refunds: {
    count: 1,
    amountCents: 1000,
    tipsCents: 100,
    totalCents: 1100,
    cashCents: 0,
    cardCents: 1100,
  },
  expectedCashCents: 12723,
  expectedCardCents: 6799,
  settlement: null,
  cardBatchCents: 6799,
  cardBatchSource: "local",
  cardBatchSettlementRef: null,
};

describe("daily close web model", () => {
  it("parses dates, URLs, and dollar inputs into integer cents", () => {
    expect(parseCloseDate({ date: "2027-03-21" })).toBe("2027-03-21");
    expect(parseCloseDate({ date: ["2027-03-21", "2027-03-22"] })).toBe("2027-03-21");
    expect(parseCloseDate({ date: "2027-02-30" })).toBeNull();
    expect(parseCloseDate({ date: "bad" })).toBeNull();
    expect(parseCloseDate({})).toBeNull();
    expect(closeApiPath("ven_1", "2027-03-21")).toBe("/api/venues/ven_1/close?date=2027-03-21");
    expect(closeApiPath("ven_1")).toBe("/api/venues/ven_1/close");
    expect(closePageHref("2027-03-21")).toBe("/close?date=2027-03-21");
    expect(closePageHref(null)).toBe("/close");
    expect(closeExportPath("ven_1", "cls_1")).toBe("/api/venues/ven_1/close/cls_1/export");

    expect(parseDollarsToCents("127.23")).toBe(12723);
    expect(parseDollarsToCents("1 234,56")).toBe(123456);
    expect(parseDollarsToCents("$1,234.5")).toBe(null);
    expect(parseDollarsToCents("$1,234.50")).toBe(null);
    expect(parseDollarsToCents("1234.50")).toBe(123450);
    expect(parseDollarsToCents("0")).toBe(0);
    expect(parseDollarsToCents("12.345")).toBeNull();
    expect(parseDollarsToCents("-5")).toBeNull();
    expect(parseDollarsToCents("abc")).toBeNull();
    expect(parseDollarsToCents("1000000.01")).toBeNull();
    expect(formatCentsInput(12723)).toBe("127.23");
    expect(formatCentsInput(0)).toBe("0.00");
  });

  it("formats dates, providers, statuses, and signed variances", () => {
    expect(formatCloseDate("fr-CA", "2027-03-21")).toBe("21 mars 2027");
    expect(providerLabelKey("cash")).toBe("providerCash");
    expect(providerLabelKey("moneris")).toBe("providerCard");
    expect(providerLabelKey("moneris_manual")).toBe("providerCard");
    expect(closeStatusKey("open")).toBe("statusOpen");
    expect(closeStatusKey("closed")).toBe("statusClosed");
    expect(closeStatusKey("reopened")).toBe("statusReopened");
    expect(closeStatusTone("closed")).toBe("moss");
    expect(closeStatusTone("reopened")).toBe("amber");
    expect(quickBooksStateKey("connected")).toBe("quickbooksStateConnected");
    expect(quickBooksStateKey("reauth_required")).toBe("quickbooksStateReauth");
    expect(quickBooksStateTone("connected")).toBe("moss");
    expect(quickBooksStateTone("reauth_required")).toBe("red");
    expect(quickBooksJobStatusKey("succeeded")).toBe("quickbooksExportSuccess");
    expect(quickBooksJobStatusKey("dlq")).toBe("quickbooksExportDlq");
    expect(quickBooksJobStatusTone("succeeded")).toBe("moss");
    expect(quickBooksJobStatusTone("failed")).toBe("red");
    expect(quickBooksErrorLabelKey("reauth_required")).toBe("quickbooksErrorReauth");
    expect(quickBooksErrorLabelKey("not_connected")).toBe("quickbooksErrorNotConnected");
    expect(quickBooksErrorLabelKey("quickbooks_unavailable")).toBe("quickbooksErrorUnavailable");
    expect(quickBooksErrorLabelKey("oops")).toBe("quickbooksErrorGeneric");
    expect(cardSourceLabelKey("settlement")).toBe("cardSourceSettlement");
    expect(cardSourceLabelKey("local")).toBe("cardSourceLocal");
    expect(cardSourceLabelKey("manual")).toBe("cardSourceManual");
    expect(formatVariance("en-CA", 0)).toContain("0.00");
    expect(formatVariance("en-CA", 500)).toMatch(/^\+/);
    expect(formatVariance("en-CA", -500)).toMatch(/^-/);
  });

  it("computes live variance and blocks until an explanation is provided", () => {
    const zero = previewVariance({
      expectedCashCents: 12723,
      countedCashCents: 12723,
      expectedCardCents: 6799,
      batchCardCents: 6799,
    });
    expect(zero).toEqual({
      cashVarianceCents: 0,
      cardVarianceCents: 0,
      totalVarianceCents: 0,
      requiresExplanation: false,
    });
    expect(varianceIsExplained(zero, "")).toBe(true);

    const mixed = previewVariance({
      expectedCashCents: 12723,
      countedCashCents: 12000,
      expectedCardCents: 6799,
      batchCardCents: 7000,
    });
    expect(mixed).toEqual({
      cashVarianceCents: -723,
      cardVarianceCents: 201,
      totalVarianceCents: -522,
      requiresExplanation: true,
    });
    expect(varianceIsExplained(mixed, "  ")).toBe(false);
    expect(varianceIsExplained(mixed, "ab")).toBe(false);
    expect(varianceIsExplained(mixed, "Écart caisse")).toBe(true);
  });

  it("uses the immutable snapshot for closed days and the live summary otherwise", () => {
    const openState = {
      dailySummary: SUMMARY,
      currentClose: null,
    } as unknown as CloseState;
    expect(displaySummaryForState(openState)).toBe(SUMMARY);

    const snapshot = {
      ...SUMMARY,
      sales: { ...SALES, netSalesCents: 14000, totalCents: 16322 },
      expectedCashCents: 11000,
      expectedCardCents: 6000,
      cardBatchCents: 6000,
      cardBatchSource: "settlement" as const,
      cardSettlementRef: "batch_1",
    };
    const closedState = {
      dailySummary: { ...SUMMARY, sales: { ...SALES, netSalesCents: 15500 } },
      currentClose: {
        status: "closed",
        snapshot,
      },
    } as unknown as CloseState;
    const displayed = displaySummaryForState(closedState);
    expect(displayed.sales.netSalesCents).toBe(14000);
    expect(displayed.expectedCashCents).toBe(11000);
    expect(displayed.cardBatchSource).toBe("settlement");
    expect(displayed.cardBatchSettlementRef).toBe("batch_1");
  });
});
