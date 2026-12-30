export interface LightspeedOAuthTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresInSeconds: number;
  scopes: string[];
}

export interface LightspeedCategoryMapping {
  localId: string;
  externalId: string;
  metadata: Record<string, unknown>;
}

export interface LightspeedMenuModifierOptionInput {
  id: string;
  nameFr: string;
  nameEn: string;
  priceDeltaCents: number;
}

export interface LightspeedMenuModifierGroupInput {
  id: string;
  nameFr: string;
  nameEn: string;
  min: number;
  max: number | null;
  required: boolean;
  options: LightspeedMenuModifierOptionInput[];
}

export interface LightspeedMenuItemInput {
  id: string;
  nameFr: string;
  nameEn: string;
  descriptionFr: string;
  descriptionEn: string;
  priceCents: number;
  taxClass: string;
  metadata: Record<string, unknown>;
  archived: boolean;
  modifierGroups: LightspeedMenuModifierGroupInput[];
}

export interface LightspeedMenuCategoryInput {
  id: string;
  name: string;
  nameEn: string | null;
  items: LightspeedMenuItemInput[];
}

export interface LightspeedMenuSyncRequest {
  venueId: string;
  menuId: string;
  menuName: string;
  version: number;
  publishedAt: string;
  categories: LightspeedMenuCategoryInput[];
}

export interface LightspeedUnmatchedItem {
  itemId: string;
  nameFr: string;
  nameEn: string;
  categoryId: string;
  categoryName: string;
  reason: string;
}

export interface LightspeedMenuSyncResult {
  syncedAt: string;
  totalCategories: number;
  mappedCategories: number;
  totalItems: number;
  mappedItems: number;
  totalModifierGroups: number;
  mappedModifierGroups: number;
  totalModifierOptions: number;
  mappedModifierOptions: number;
  mappings: {
    categories: LightspeedCategoryMapping[];
    items: LightspeedCategoryMapping[];
    modifierGroups: LightspeedCategoryMapping[];
    modifierOptions: LightspeedCategoryMapping[];
  };
  unmatchedItems: LightspeedUnmatchedItem[];
}

export interface LightspeedTableInput {
  id: string;
  label: string;
  seats: number;
  floorName: string | null;
  sectionName: string | null;
}

export interface LightspeedTableSyncRequest {
  venueId: string;
  tables: LightspeedTableInput[];
}

export interface LightspeedTableSyncResult {
  syncedAt: string;
  totalTables: number;
  mappedTables: number;
  mappings: LightspeedCategoryMapping[];
  unmatchedTables: Array<{ tableId: string; label: string; reason: string }>;
}

export interface LightspeedOrderItemInput {
  orderItemId: string;
  menuItemId: string;
  externalItemId: string | null;
  nameFr: string;
  nameEn: string;
  qty: number;
  unitPriceCents: number;
  notes: string | null;
  seat: number | null;
  course: string;
  modifiers: string[];
}

export interface LightspeedOrderTotals {
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  serviceChargeCents: number;
  totalCents: number;
}

export interface LightspeedOrderInjectionRequest {
  venueId: string;
  orderId: string;
  checkId: string;
  sendId: string;
  idempotencyKey: string;
  tableExternalId: string | null;
  tableLabel: string;
  checkExternalId: string | null;
  items: LightspeedOrderItemInput[];
  totals: LightspeedOrderTotals;
}

export interface LightspeedOrderInjectionResult {
  externalId: string;
  action: "created" | "updated";
  status: string;
  idempotent: boolean;
  totalCents: number;
  updatedAt: string;
}

export interface LightspeedCheckPaymentInput {
  id: string;
  provider: string;
  providerRef: string | null;
  amountCents: number;
  tipCents: number;
  status: string;
}

export interface LightspeedCheckSyncRequest {
  venueId: string;
  checkId: string;
  orderId: string;
  checkExternalId: string | null;
  status: "open" | "closed";
  closedAt: string | null;
  businessDate: string | null;
  totals: {
    subtotalCents: number;
    discountCents: number;
    taxCents: number;
    serviceChargeCents: number;
    tipsCents: number;
    totalCents: number;
  };
  payments: LightspeedCheckPaymentInput[];
}

export interface LightspeedCheckSyncResult {
  externalId: string;
  action: "created" | "updated";
  status: "open" | "closed";
  totalCents: number;
  updatedAt: string;
}

export interface LightspeedSalesRequest {
  venueId: string;
  businessDate: string;
}

export interface LightspeedSalesReport {
  venueId: string;
  businessDate: string;
  netCents: number;
  taxCents: number;
  tipsCents: number;
  totalCents: number;
  checkCount: number;
  readbackAt: string;
}

export interface LightspeedCheckStatusRequest {
  venueId: string;
  externalId: string;
}

export interface LightspeedCheckStatus {
  externalId: string;
  status: string;
  totalCents: number;
  updatedAt: string;
}

export interface LightspeedClient {
  exchangeAuthorizationCode(input: {
    code: string;
    redirectUri?: string;
  }): Promise<LightspeedOAuthTokens>;
  refreshAccessToken(refreshToken: string): Promise<LightspeedOAuthTokens>;
  revokeToken(token: string): Promise<void>;
  syncMenu(
    accessToken: string,
    request: LightspeedMenuSyncRequest,
  ): Promise<LightspeedMenuSyncResult>;
  syncTables(
    accessToken: string,
    request: LightspeedTableSyncRequest,
  ): Promise<LightspeedTableSyncResult>;
  injectOrder(
    accessToken: string,
    request: LightspeedOrderInjectionRequest,
  ): Promise<LightspeedOrderInjectionResult>;
  syncCheck(
    accessToken: string,
    request: LightspeedCheckSyncRequest,
  ): Promise<LightspeedCheckSyncResult>;
  getSalesReport(
    accessToken: string,
    request: LightspeedSalesRequest,
  ): Promise<LightspeedSalesReport>;
  getCheckStatus(
    accessToken: string,
    request: LightspeedCheckStatusRequest,
  ): Promise<LightspeedCheckStatus>;
}

export class LightspeedIntegrationError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, options: { retryable?: boolean } = {}) {
    super(message);
    this.name = "LightspeedIntegrationError";
    this.code = code;
    this.retryable = options.retryable ?? false;
  }
}

export class LightspeedUnavailableError extends LightspeedIntegrationError {
  constructor(message = "Lightspeed API is unavailable.") {
    super("lightspeed_unavailable", message, { retryable: true });
    this.name = "LightspeedUnavailableError";
  }
}

export class LightspeedOAuthError extends LightspeedIntegrationError {
  constructor(code = "invalid_grant", message = "Lightspeed authorization is no longer valid.") {
    super(code, message, { retryable: false });
    this.name = "LightspeedOAuthError";
  }
}
