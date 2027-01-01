import {
  type CardBatchSource,
  type CloseRefundSummary,
  type CloseSalesSummary,
  type CloseSnapshot,
  isValidDateIso,
} from "@vif/domain";
import { z } from "zod";

const dateField = z.string().trim().refine(isValidDateIso, "Use a valid YYYY-MM-DD date.");
const centsField = z.number().int().min(0).max(100_000_000);

export const closeQuerySchema = z
  .object({
    date: dateField.optional(),
  })
  .strict();

export type CloseQuery = z.infer<typeof closeQuerySchema>;

export const closeCreateSchema = z
  .object({
    date: dateField,
    cashCountedCents: centsField,
    cardBatchCents: centsField.optional(),
    varianceReason: z.string().trim().max(500).optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict();

export type CloseCreateInput = z.infer<typeof closeCreateSchema>;

export const closeReopenSchema = z
  .object({
    date: dateField,
    reason: z.string().trim().min(3, "Reason must be at least 3 characters.").max(500),
    approvalId: z.string().trim().min(1).max(100),
  })
  .strict();

export type CloseReopenInput = z.infer<typeof closeReopenSchema>;

export const quickBooksConnectSchema = z
  .object({
    authorizationCode: z.string().trim().min(1).max(200).optional(),
    realmId: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

export type QuickBooksConnectInput = z.infer<typeof quickBooksConnectSchema>;

export interface ClosePaymentLineDto {
  provider: string;
  kind: "cash" | "card";
  payments: number;
  amountCents: number;
  tipsCents: number;
  totalCents: number;
}

export interface ClosePaymentTotalsDto {
  payments: number;
  amountCents: number;
  tipsCents: number;
  totalCents: number;
}

export interface CloseSettlementReadbackDto {
  businessDate: string;
  batchRef: string;
  status: "matched" | "discrepancy";
  remoteCardCents: number;
  localCardCents: number;
  varianceCents: number;
  readbackAt: string;
}

export interface CloseDailySummaryDto {
  date: string;
  rangeStart: string;
  rangeEnd: string;
  sales: CloseSalesSummary;
  payments: {
    lines: ClosePaymentLineDto[];
    cash: ClosePaymentTotalsDto;
    card: ClosePaymentTotalsDto;
    total: ClosePaymentTotalsDto;
  };
  refunds: CloseRefundSummary;
  expectedCashCents: number;
  expectedCardCents: number;
  settlement: CloseSettlementReadbackDto | null;
  cardBatchCents: number;
  cardBatchSource: CardBatchSource;
  cardBatchSettlementRef: string | null;
}

export interface CloseCashDto {
  expectedCents: number;
  countedCents: number;
  varianceCents: number;
}

export interface CloseCardDto {
  expectedCents: number;
  batchCents: number;
  varianceCents: number;
  source: CardBatchSource;
  settlementRef: string | null;
}

export interface CloseDto {
  id: string;
  businessDate: string;
  revision: number;
  status: "closed" | "reopened";
  snapshotHash: string;
  snapshot: CloseSnapshot;
  cash: CloseCashDto;
  card: CloseCardDto;
  totalVarianceCents: number;
  varianceReason: string | null;
  notes: string | null;
  closedBy: string | null;
  closedByName: string | null;
  closedAt: string;
  reopenedBy: string | null;
  reopenedByName: string | null;
  reopenedAt: string | null;
  reopenReason: string | null;
  reopenApprovalId: string | null;
  quickbooks: QuickBooksExportDto | null;
}

export interface QuickBooksExportDto {
  jobId: string;
  closeId: string;
  businessDate: string;
  revision: number;
  status: "pending" | "processing" | "succeeded" | "failed" | "dlq";
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  externalRef: string | null;
  journalId: string | null;
  exportedAt: string | null;
  nextAttemptAt: string | null;
  totals: {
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
  } | null;
  lines: Array<{ account: string; side: "debit" | "credit"; amountCents: number }>;
}

export interface CloseRecentDto {
  id: string;
  businessDate: string;
  revision: number;
  status: "closed" | "reopened";
  closedAt: string;
  closedByName: string | null;
  totalVarianceCents: number;
  quickbooksStatus: string | null;
}

export interface ClosePermissionsDto {
  canClose: boolean;
  canReopen: boolean;
  canExportQuickBooks: boolean;
  canManageQuickBooks: boolean;
}

export interface QuickBooksStatusDto {
  venueId: string;
  provider: "quickbooks";
  mode: "sandbox";
  state: "connected" | "disconnected" | "reauth_required";
  connected: boolean;
  reauthRequired: boolean;
  serverTime: string;
  connection: {
    id: string;
    status: string;
    lastSyncAt: string | null;
    updatedAt: string | null;
    credentialsConfigured: boolean;
    realmId: string | null;
  } | null;
  token: {
    expiresAt: string | null;
    refreshedAt: string | null;
    revokedAt: string | null;
  } | null;
  counts: {
    pending: number;
    processing: number;
    succeeded: number;
    failed: number;
    dlq: number;
  };
  recentExports: QuickBooksExportDto[];
}

export interface CloseStateDto {
  venue: { id: string; name: string; timezone: string; currency: string };
  businessDate: string;
  dateDefaulted: boolean;
  today: string;
  boundaryHour: number;
  generatedAt: string;
  state: "open" | "closed" | "reopened";
  dailySummary: CloseDailySummaryDto;
  currentClose: CloseDto | null;
  recentCloses: CloseRecentDto[];
  quickbooks: QuickBooksStatusDto;
  permissions: ClosePermissionsDto;
}
