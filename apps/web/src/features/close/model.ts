import { formatCurrencyCAD, formatInteger } from "../dashboard/model";
import { formatReportDate, formatReportTimestamp } from "../reports/model";

export function parseCloseDate(
  params: Record<string, string | string[] | undefined>,
): string | null {
  const raw = params.date;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const date = new Date(`${value}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return null;
  }
  return value;
}

export function closeApiPath(venueId: string, date?: string | null): string {
  const base = `/api/venues/${encodeURIComponent(venueId)}/close`;
  return date ? `${base}?date=${encodeURIComponent(date)}` : base;
}

export function closePageHref(date?: string | null): string {
  return date ? `/close?date=${encodeURIComponent(date)}` : "/close";
}

export function closeReopenPath(venueId: string): string {
  return `/api/venues/${encodeURIComponent(venueId)}/close/reopen`;
}

export function closeExportPath(venueId: string, closeId: string): string {
  return `/api/venues/${encodeURIComponent(venueId)}/close/${encodeURIComponent(closeId)}/export`;
}

export function approvalsPath(venueId: string): string {
  return `/api/venues/${encodeURIComponent(venueId)}/approvals`;
}

export function quickBooksStatusPath(venueId: string): string {
  return `/api/venues/${encodeURIComponent(venueId)}/integrations/quickbooks/status`;
}

export function quickBooksConnectPath(venueId: string): string {
  return `/api/venues/${encodeURIComponent(venueId)}/integrations/quickbooks/connect`;
}

export function quickBooksDisconnectPath(venueId: string): string {
  return `/api/venues/${encodeURIComponent(venueId)}/integrations/quickbooks/disconnect`;
}

const MAX_CLOSE_CENTS = 100_000_000;

/** Parses a dollar input ("1234.56", "1 234,56", "$1,234.56") into integer cents. */
export function parseDollarsToCents(input: string): number | null {
  const normalized = input
    .trim()
    .replace(/[\s\u00a0\u202f$]/g, "")
    .replace(",", ".");
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    return null;
  }
  const [whole, fraction = ""] = normalized.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents < 0 || cents > MAX_CLOSE_CENTS) {
    return null;
  }
  return cents;
}

export function formatCentsInput(cents: number): string {
  return (Math.max(0, Math.round(cents)) / 100).toFixed(2);
}

export function formatCloseMoney(locale: string, cents: number): string {
  return formatCurrencyCAD(locale, cents);
}

export function formatCloseDate(
  locale: string,
  dateIso: string,
  style: "short" | "long" = "short",
): string {
  return formatReportDate(locale, dateIso, style);
}

export function formatCloseTimestamp(locale: string, timezone: string, iso: string): string {
  return formatReportTimestamp(locale, timezone, iso);
}

export function formatCount(locale: string, value: number): string {
  return formatInteger(locale, value);
}

export function providerLabelKey(provider: string): "providerCash" | "providerCard" {
  return provider.trim().toLowerCase() === "cash" ? "providerCash" : "providerCard";
}

export function closeStatusKey(status: string): "statusOpen" | "statusClosed" | "statusReopened" {
  if (status === "closed") {
    return "statusClosed";
  }
  if (status === "reopened") {
    return "statusReopened";
  }
  return "statusOpen";
}

export function closeStatusTone(status: string): "amber" | "moss" | "stone" {
  if (status === "closed") {
    return "moss";
  }
  return status === "reopened" ? "amber" : "stone";
}

export function quickBooksStateKey(
  state: string,
): "quickbooksStateConnected" | "quickbooksStateDisconnected" | "quickbooksStateReauth" {
  if (state === "connected") {
    return "quickbooksStateConnected";
  }
  return state === "reauth_required" ? "quickbooksStateReauth" : "quickbooksStateDisconnected";
}

export function quickBooksStateTone(state: string): "moss" | "amber" | "red" | "stone" {
  if (state === "connected") {
    return "moss";
  }
  return state === "reauth_required" ? "red" : "stone";
}

export function quickBooksJobStatusKey(
  status: string,
):
  | "quickbooksExportSuccess"
  | "quickbooksExportPending"
  | "quickbooksExportFailed"
  | "quickbooksExportDlq" {
  if (status === "succeeded") {
    return "quickbooksExportSuccess";
  }
  if (status === "failed") {
    return "quickbooksExportFailed";
  }
  if (status === "dlq") {
    return "quickbooksExportDlq";
  }
  return "quickbooksExportPending";
}

export function quickBooksJobStatusTone(status: string): "moss" | "amber" | "red" | "stone" {
  if (status === "succeeded") {
    return "moss";
  }
  if (status === "failed" || status === "dlq") {
    return "red";
  }
  return status === "pending" || status === "processing" ? "amber" : "stone";
}

export function quickBooksErrorLabelKey(
  code: string | null | undefined,
):
  | "quickbooksErrorReauth"
  | "quickbooksErrorNotConnected"
  | "quickbooksErrorUnavailable"
  | "quickbooksErrorGeneric" {
  switch (code) {
    case "reauth_required":
      return "quickbooksErrorReauth";
    case "not_connected":
      return "quickbooksErrorNotConnected";
    case "quickbooks_unavailable":
      return "quickbooksErrorUnavailable";
    default:
      return "quickbooksErrorGeneric";
  }
}

export interface VariancePreview {
  cashVarianceCents: number;
  cardVarianceCents: number;
  totalVarianceCents: number;
  requiresExplanation: boolean;
}

export function previewVariance(input: {
  expectedCashCents: number;
  countedCashCents: number;
  expectedCardCents: number;
  batchCardCents: number;
}): VariancePreview {
  const cashVarianceCents =
    Math.round(input.countedCashCents) - Math.round(input.expectedCashCents);
  const cardVarianceCents = Math.round(input.batchCardCents) - Math.round(input.expectedCardCents);
  const totalVarianceCents = cashVarianceCents + cardVarianceCents;
  return {
    cashVarianceCents,
    cardVarianceCents,
    totalVarianceCents,
    requiresExplanation:
      cashVarianceCents !== 0 || cardVarianceCents !== 0 || totalVarianceCents !== 0,
  };
}

export function varianceIsExplained(variance: VariancePreview, reason: string): boolean {
  return !variance.requiresExplanation || reason.trim().length >= 3;
}

/** Signed variance: "+12,34 $" / "-5,00 $" with locale currency. */
export function formatVariance(locale: string, cents: number): string {
  if (cents === 0) {
    return formatCloseMoney(locale, 0);
  }
  const abs = formatCloseMoney(locale, Math.abs(cents));
  return cents > 0 ? `+${abs}` : `-${abs}`;
}

export function cardSourceLabelKey(
  source: string,
): "cardSourceSettlement" | "cardSourceLocal" | "cardSourceManual" {
  if (source === "settlement") {
    return "cardSourceSettlement";
  }
  return source === "manual" ? "cardSourceManual" : "cardSourceLocal";
}

export function displaySummaryForState(state: {
  currentClose: {
    status: string;
    snapshot: {
      sales: import("./types").CloseSalesSummary;
      payments: import("./types").CloseDailySummary["payments"];
      refunds: import("./types").CloseRefundSummary;
      expectedCashCents: number;
      expectedCardCents: number;
      cardBatchCents: number;
      cardBatchSource: "settlement" | "local" | "manual";
      cardSettlementRef: string | null;
    };
  } | null;
  dailySummary: import("./types").CloseDailySummary;
}): import("./types").CloseDailySummary {
  const close = state.currentClose;
  if (close?.status !== "closed") {
    return state.dailySummary;
  }
  const snapshot = close.snapshot;
  return {
    ...state.dailySummary,
    sales: snapshot.sales,
    payments: snapshot.payments,
    refunds: snapshot.refunds,
    expectedCashCents: snapshot.expectedCashCents,
    expectedCardCents: snapshot.expectedCardCents,
    cardBatchCents: snapshot.cardBatchCents,
    cardBatchSource: snapshot.cardBatchSource,
    cardBatchSettlementRef: snapshot.cardSettlementRef,
  };
}
