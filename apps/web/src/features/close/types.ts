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

export interface ClosePaymentLine {
  provider: string;
  kind: "cash" | "card";
  payments: number;
  amountCents: number;
  tipsCents: number;
  totalCents: number;
}

export interface ClosePaymentGroup {
  payments: number;
  amountCents: number;
  tipsCents: number;
  totalCents: number;
}

export interface CloseRefundSummary {
  count: number;
  amountCents: number;
  tipsCents: number;
  totalCents: number;
  cashCents: number;
  cardCents: number;
}

export interface CloseSettlementReadback {
  businessDate: string;
  batchRef: string;
  status: "matched" | "discrepancy";
  remoteCardCents: number;
  localCardCents: number;
  varianceCents: number;
  readbackAt: string;
}

export interface CloseDailySummary {
  date: string;
  rangeStart: string;
  rangeEnd: string;
  sales: CloseSalesSummary;
  payments: {
    lines: ClosePaymentLine[];
    cash: ClosePaymentGroup;
    card: ClosePaymentGroup;
    total: ClosePaymentGroup;
  };
  refunds: CloseRefundSummary;
  expectedCashCents: number;
  expectedCardCents: number;
  settlement: CloseSettlementReadback | null;
  cardBatchCents: number;
  cardBatchSource: "settlement" | "local" | "manual";
  cardBatchSettlementRef: string | null;
}

export interface CloseCash {
  expectedCents: number;
  countedCents: number;
  varianceCents: number;
}

export interface CloseCard {
  expectedCents: number;
  batchCents: number;
  varianceCents: number;
  source: "settlement" | "local" | "manual";
  settlementRef: string | null;
}

export interface CloseSnapshot {
  businessDate: string;
  timezone: string;
  boundaryHour: number;
  rangeStart: string;
  rangeEnd: string;
  closedAt: string;
  sales: CloseSalesSummary;
  payments: {
    lines: ClosePaymentLine[];
    cash: ClosePaymentGroup;
    card: ClosePaymentGroup;
    total: ClosePaymentGroup;
  };
  refunds: CloseRefundSummary;
  expectedCashCents: number;
  cashCountedCents: number;
  cashVarianceCents: number;
  expectedCardCents: number;
  cardBatchCents: number;
  cardVarianceCents: number;
  cardBatchSource: "settlement" | "local" | "manual";
  cardSettlementRef: string | null;
  variance: { totalVarianceCents: number; reason: string | null };
  notes: string | null;
}

export interface QuickBooksExportTotals {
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

export interface QuickBooksExport {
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
  totals: QuickBooksExportTotals | null;
  lines: Array<{ account: string; side: "debit" | "credit"; amountCents: number }>;
}

export interface CloseRecord {
  id: string;
  businessDate: string;
  revision: number;
  status: "closed" | "reopened";
  snapshotHash: string;
  snapshot: CloseSnapshot;
  cash: CloseCash;
  card: CloseCard;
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
  quickbooks: QuickBooksExport | null;
}

export interface CloseRecent {
  id: string;
  businessDate: string;
  revision: number;
  status: "closed" | "reopened";
  closedAt: string;
  closedByName: string | null;
  totalVarianceCents: number;
  quickbooksStatus: string | null;
}

export interface ClosePermissions {
  canClose: boolean;
  canReopen: boolean;
  canExportQuickBooks: boolean;
  canManageQuickBooks: boolean;
}

export interface QuickBooksStatus {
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
  recentExports: QuickBooksExport[];
}

export interface CloseState {
  venue: { id: string; name: string; timezone: string; currency: string };
  businessDate: string;
  dateDefaulted: boolean;
  today: string;
  boundaryHour: number;
  generatedAt: string;
  state: "open" | "closed" | "reopened";
  dailySummary: CloseDailySummary;
  currentClose: CloseRecord | null;
  recentCloses: CloseRecent[];
  quickbooks: QuickBooksStatus;
  permissions: ClosePermissions;
}
