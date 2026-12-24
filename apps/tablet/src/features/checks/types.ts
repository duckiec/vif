export interface CheckTotals {
  subtotalCents: number;
  discountCents: number;
  gstCents: number;
  qstCents: number;
  taxCents: number;
  serviceChargeCents: number;
  tipCents: number;
  totalCents: number;
  paidCents: number;
  balanceCents: number;
}

export interface CheckModifier {
  optionId: string;
  nameFr: string;
  nameEn: string;
  priceDeltaCents: number;
}

export interface CheckItem {
  id: string;
  menuItemId: string;
  nameFr: string;
  nameEn: string;
  seat: number | null;
  course: string;
  qty: number;
  status: string;
  notes: string | null;
  unitPriceCents: number;
  lineTotalCents: number;
  modifiers: CheckModifier[];
  createdAt: string;
}

export interface CheckDiscount {
  id: string;
  type: string;
  amountCents: number;
  reason: string;
  approvedBy: string | null;
  approvedByName: string | null;
  createdAt: string;
}

export interface CheckVoid {
  id: string;
  orderItemId: string;
  itemNameFr: string;
  itemNameEn: string;
  reason: string;
  actorId: string | null;
  actorName: string | null;
  approvedBy: string | null;
  approvedByName: string | null;
  createdAt: string;
}

export interface CheckSplitRecord {
  id: string;
  kind: string;
  label: string | null;
  seat: number | null;
  amountCents: number;
  subtotalCents: number;
  discountCents: number;
  gstCents: number;
  qstCents: number;
  taxCents: number;
  serviceChargeCents: number;
  status: string;
  itemIds: string[];
  sharedItemIds: string[];
  weights: number[];
  createdAt: string;
}

export interface CheckPayment {
  id: string;
  provider: string;
  providerRef: string | null;
  amountCents: number;
  tipCents: number;
  status: string;
  createdAt: string;
}

export interface CheckDetail {
  id: string;
  reference: string;
  orderId: string;
  tableSessionId: string;
  tableId: string;
  tableLabel: string;
  sectionName: string | null;
  guestId: string | null;
  guestName: string | null;
  covers: number;
  serverId: string | null;
  serverName: string | null;
  sessionStatus: string;
  tableStatus: string;
  status: string;
  channel: string;
  openedAt: string;
  closedAt: string | null;
  totals: CheckTotals;
  items: CheckItem[];
  discounts: CheckDiscount[];
  voids: CheckVoid[];
  splits: CheckSplitRecord[];
  payments: CheckPayment[];
}

export type TabletSplitMode = "seat" | "item" | "amount" | "equal";

export type CheckSplitConfigInput =
  | {
      mode: "seat";
      seats: number[];
      sharedWeights: Record<string, number>;
      seatOverrides: Record<string, number | null>;
    }
  | { mode: "item"; itemGroups: string[][] }
  | { mode: "amount"; amountsCents: number[] }
  | { mode: "equal"; ways: number };

export interface SplitDraft {
  mode: TabletSplitMode;
  seats: number[];
  sharedWeights: Record<string, number>;
  seatOverrides: Record<string, number | null>;
  itemGroups: string[][];
  selectedItemIds: string[];
  amountDrafts: string[];
  ways: number;
}

export interface TabletSplitItem {
  id: string;
  seat: number | null;
  qty: number;
  status?: string;
  unitPriceCents: number;
  shared?: boolean;
}

export interface TabletSplitProblem {
  code: string;
  message: string;
  field?: string;
  remainingCents?: number;
}

export interface TabletSplitResult {
  key: string;
  kind: TabletSplitMode;
  label: string;
  seat: number | null;
  itemIds: string[];
  sharedItemIds: string[];
  weights: number[];
  subtotalCents: number;
  discountCents: number;
  taxableCents: number;
  gstCents: number;
  qstCents: number;
  taxCents: number;
  serviceChargeCents: number;
  totalCents: number;
}

export interface TabletSplitPlan {
  mode: TabletSplitMode;
  splits: TabletSplitResult[];
  sumSubtotalCents: number;
  sumDiscountCents: number;
  sumTaxCents: number;
  sumServiceChargeCents: number;
  sumTotalCents: number;
  checkTotalCents: number;
  differenceCents: number;
  balanced: boolean;
}

export type TabletSplitComputation =
  { ok: true; plan: TabletSplitPlan } | { ok: false; errors: TabletSplitProblem[] };

export type AdjustmentKind = "void" | "discount" | "comp";

export interface AdjustmentApprovalPurpose {
  purpose: "void_after_fire" | "apply_discount" | "apply_comp";
}
