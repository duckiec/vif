export type OrderCourse = "starter" | "main" | "dessert" | "drink";

export interface OrderingAllergy {
  allergen: string;
  severity: string;
}

export interface OrderingTable {
  sessionId: string;
  tableId: string;
  tableLabel: string;
  sectionName: string | null;
  covers: number;
  guestId: string | null;
  guestName: string | null;
  serverId: string | null;
  serverName: string | null;
  openedAt: string;
  orderId: string | null;
  checkId: string | null;
  checkTotalCents: number;
  allergies: OrderingAllergy[];
}

export interface OrderingModifierOption {
  id: string;
  nameFr: string;
  nameEn: string;
  priceDeltaCents: number;
  allergens: string[];
  sortOrder: number;
}

export interface OrderingModifierGroup {
  id: string;
  nameFr: string;
  nameEn: string;
  min: number;
  max: number | null;
  required: boolean;
  sortOrder: number;
  options: OrderingModifierOption[];
}

export interface OrderingMenuItem {
  id: string;
  categoryId: string;
  nameFr: string;
  nameEn: string;
  descriptionFr: string;
  descriptionEn: string;
  priceCents: number;
  taxClass: string;
  allergens: string[];
  dietary: string[];
  available: boolean;
  is86: boolean;
  kind: string;
  defaultCourse: OrderCourse;
  stationId: string | null;
  stationName: string | null;
  sortOrder: number;
  modifierGroups: OrderingModifierGroup[];
}

export interface OrderingCategory {
  id: string;
  menuId: string;
  menuName: string;
  name: string;
  nameEn: string | null;
  sortOrder: number;
  items: OrderingMenuItem[];
}

export interface OrderingSnapshot {
  venue: {
    id: string;
    name: string;
    timezone: string;
    currency: string;
  };
  serverTime: string;
  tables: OrderingTable[];
  menu: {
    menus: Array<{ id: string; name: string; locale: string; version: number }>;
    categories: OrderingCategory[];
  };
  items86: string[];
  stations: Array<{ id: string; name: string }>;
}

export interface OrderingModifierSnapshot {
  optionId: string;
  groupId: string;
  groupNameFr: string;
  groupNameEn: string;
  nameFr: string;
  nameEn: string;
  priceDeltaCents: number;
  allergens: string[];
}

export interface AllergenAcknowledgement {
  acknowledgedAllergens: string[];
  approvalId: string | null;
  approverName: string | null;
  confirmedAt: string;
}

export interface OrderingCartLine {
  id: string;
  menuItemId: string;
  nameFr: string;
  nameEn: string;
  categoryId: string;
  stationId: string | null;
  stationName: string | null;
  seat: number | null;
  course: OrderCourse;
  qty: number;
  notes: string;
  modifiers: OrderingModifierSnapshot[];
  modifierOptionIds: string[];
  basePriceCents: number;
  unitPriceCents: number;
  allergens: string[];
  held: boolean;
  allergenAcknowledgement: AllergenAcknowledgement | null;
}

export interface OrderingQueuedSend {
  idempotencyKey: string;
  sessionId: string;
  tableLabel: string;
  createdAt: string;
  lines: OrderingCartLine[];
  attempts: number;
  lastError: string | null;
}

export interface OrderingSendPayloadItem {
  menuItemId: string;
  seat: number | null;
  course: OrderCourse;
  qty: number;
  notes?: string;
  modifierOptionIds: string[];
  allergenAcknowledged: boolean;
  approvalId?: string;
}

export interface OrderingSendPayload {
  tableSessionId: string;
  items: OrderingSendPayloadItem[];
}

export interface OrderingSendResultItem {
  id: string;
  menuItemId: string;
  nameFr: string;
  nameEn: string;
  seat: number | null;
  course: OrderCourse;
  qty: number;
  status: string;
  notes: string | null;
  priceCents: number;
  unitPriceCents: number;
  stationId: string | null;
  stationName: string | null;
  modifiers: Array<{ optionId: string; priceDeltaCents: number }>;
  modifierOptionIds: string[];
  allergens: string[];
}

export interface OrderingSendResult {
  sendId: string;
  orderId: string;
  tableSessionId: string;
  tableId: string;
  tableLabel: string;
  checkId: string | null;
  duplicate: boolean;
  eventId: string | null;
  items: OrderingSendResultItem[];
  totals: {
    subtotalCents: number;
    discountCents: number;
    gstCents: number;
    qstCents: number;
    taxCents: number;
    serviceChargeCents: number;
    totalCents: number;
  };
}

export interface OrderingUndoResult {
  sendId: string;
  orderId: string;
  tableSessionId: string;
  tableId: string;
  tableLabel: string;
  voidedItemIds: string[];
  eventIds: string[];
  totals: OrderingSendResult["totals"];
}

export type ManagerApprovalPurpose =
  "allergen_override" | "void_after_fire" | "apply_discount" | "apply_comp";

export interface OrderingApprovalResult {
  approvalId: string;
  purpose: ManagerApprovalPurpose;
  approverId: string;
  approverName: string;
  approverRole: string;
  expiresAt: string;
}

export type OrderingSyncState = "online" | "syncing" | "offline" | "conflict";

export type MenuFilter =
  | { kind: "all" }
  | { kind: "favorites" }
  | { kind: "recents" }
  | { kind: "category"; categoryId: string };

export type AllergenSeverity = "mild" | "moderate" | "severe";

export interface OrderingAllergenConflict {
  allergen: string;
  severity: AllergenSeverity;
  guestId: string | null;
  guestName: string | null;
}

export type OrderingLineIssueCode =
  | "item_86"
  | "item_unavailable"
  | "item_missing"
  | "allergen_confirmation_required"
  | "manager_approval_required";

export interface OrderingLineIssue {
  lineId: string;
  code: OrderingLineIssueCode;
  conflicts: OrderingAllergenConflict[];
}
