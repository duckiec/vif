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

export type MonerisTerminalOutcome = "approved" | "declined" | "timeout" | "offline";
export type MonerisTerminalHealth = "healthy" | "degraded" | "offline";

export interface MonerisCredentials {
  storeId: string;
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresInSeconds: number;
  scopes: string[];
}

export interface MonerisTerminalPairInput {
  venueId: string;
  terminalId: string;
  label: string;
  sandboxOutcome?: MonerisTerminalOutcome;
}

export interface MonerisTerminalResult {
  terminalId: string;
  label: string;
  health: MonerisTerminalHealth;
  pairedAt: string;
}

export interface MonerisTerminalHealthRequest {
  venueId: string;
  terminalId: string;
  sandboxOutcome?: MonerisTerminalOutcome;
}

export interface MonerisTerminalHealthResult {
  terminalId: string;
  health: MonerisTerminalHealth;
  checkedAt: string;
}

export interface MonerisChargeRequest {
  venueId: string;
  storeId?: string;
  terminalId: string;
  intentId: string;
  businessDate: string;
  amountCents: number;
  tipCents: number;
  idempotencyKey: string;
  sandboxOutcome?: MonerisTerminalOutcome;
}

export interface MonerisChargeResult {
  status: "approved" | "declined" | "timeout";
  providerRef: string | null;
  authCode: string | null;
  last4?: string | null;
  failureCode: string | null;
  failureMessage: string | null;
}

export interface MonerisRefundRequest {
  venueId: string;
  storeId?: string;
  terminalId: string | null;
  paymentRef: string;
  businessDate: string;
  amountCents: number;
  tipCents: number;
  reason: string;
  idempotencyKey: string;
}

export interface MonerisRefundResult {
  status: "approved" | "declined";
  refundRef: string | null;
  authCode: string | null;
  failureCode: string | null;
  failureMessage: string | null;
}

export interface MonerisSettlementRequest {
  venueId: string;
  storeId?: string;
  businessDate: string;
}

export interface MonerisSettlementReport {
  venueId: string;
  businessDate: string;
  batchRef: string;
  grossCents: number;
  refundCents: number;
  netCents: number;
  tipsCents: number;
  transactionCount: number;
  readbackAt: string;
}

export interface MonerisClient {
  connect(input: {
    code: string;
    storeId?: string;
    apiToken?: string;
  }): Promise<MonerisCredentials>;
  refreshAccessToken(refreshToken: string): Promise<MonerisCredentials>;
  revokeToken(token: string): Promise<void>;
  pairTerminal(
    accessToken: string,
    input: MonerisTerminalPairInput,
  ): Promise<MonerisTerminalResult>;
  terminalHealth(
    accessToken: string,
    input: MonerisTerminalHealthRequest,
  ): Promise<MonerisTerminalHealthResult>;
  charge(accessToken: string, input: MonerisChargeRequest): Promise<MonerisChargeResult>;
  refund(accessToken: string, input: MonerisRefundRequest): Promise<MonerisRefundResult>;
  readSettlement(
    accessToken: string,
    input: MonerisSettlementRequest,
  ): Promise<MonerisSettlementReport>;
}

export class MonerisIntegrationError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, options: { retryable?: boolean } = {}) {
    super(message);
    this.name = "MonerisIntegrationError";
    this.code = code;
    this.retryable = options.retryable ?? false;
  }
}

export class MonerisAuthError extends MonerisIntegrationError {
  constructor(code = "invalid_grant", message = "Moneris credentials are no longer valid.") {
    super(code, message, { retryable: false });
    this.name = "MonerisAuthError";
  }
}

export class MonerisUnavailableError extends MonerisIntegrationError {
  constructor(message = "Moneris is unavailable.") {
    super("moneris_unavailable", message, { retryable: true });
    this.name = "MonerisUnavailableError";
  }
}

export interface QuickBooksCredentials {
  realmId: string;
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresInSeconds: number;
  scopes: string[];
}

export interface QuickBooksDailyCloseTotals {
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

export interface QuickBooksDailyCloseJournalLine {
  account: string;
  side: "debit" | "credit";
  amountCents: number;
}

export interface QuickBooksDailyCloseRequest {
  venueId: string;
  closeId: string;
  revision: number;
  businessDate: string;
  currency: string;
  totals: QuickBooksDailyCloseTotals;
  exportData: Record<string, unknown>;
}

export interface QuickBooksDailyCloseResult {
  externalId: string;
  journalId: string;
  exportedAt: string;
  idempotent: boolean;
  totals: QuickBooksDailyCloseTotals;
  lines: QuickBooksDailyCloseJournalLine[];
}

export interface QuickBooksClient {
  exchangeAuthorizationCode(input: {
    code: string;
    realmId?: string;
  }): Promise<QuickBooksCredentials>;
  refreshAccessToken(refreshToken: string): Promise<QuickBooksCredentials>;
  revokeToken(token: string): Promise<void>;
  exportDailyClose(
    accessToken: string,
    request: QuickBooksDailyCloseRequest,
  ): Promise<QuickBooksDailyCloseResult>;
}

export class QuickBooksIntegrationError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, options: { retryable?: boolean } = {}) {
    super(message);
    this.name = "QuickBooksIntegrationError";
    this.code = code;
    this.retryable = options.retryable ?? false;
  }
}

export class QuickBooksAuthError extends QuickBooksIntegrationError {
  constructor(code = "invalid_grant", message = "QuickBooks authorization is no longer valid.") {
    super(code, message, { retryable: false });
    this.name = "QuickBooksAuthError";
  }
}

export class QuickBooksUnavailableError extends QuickBooksIntegrationError {
  constructor(message = "QuickBooks is unavailable.") {
    super("quickbooks_unavailable", message, { retryable: true });
    this.name = "QuickBooksUnavailableError";
  }
}

export interface NotificationProviderCredentials {
  provider: "twilio" | "postmark";
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresInSeconds: number;
  scopes: string[];
  fromAddress: string;
}

export interface TwilioSendSmsRequest {
  venueId: string;
  to: string;
  from: string;
  body: string;
  statusCallbackUrl?: string;
  idempotencyKey: string;
  template: string;
  purpose: "transactional" | "marketing";
}

export interface TwilioSendSmsResult {
  sid: string;
  status: "queued" | "delivered";
  to: string;
  segments: number;
}

export interface TwilioClient {
  sendSms(accessToken: string, request: TwilioSendSmsRequest): Promise<TwilioSendSmsResult>;
}

export interface PostmarkSendEmailRequest {
  venueId: string;
  to: string;
  fromEmail: string;
  fromName: string;
  subject: string;
  textBody: string;
  htmlBody?: string;
  tag?: string;
  metadata?: Record<string, string>;
  idempotencyKey: string;
  purpose: "transactional" | "marketing";
}

export interface PostmarkSendEmailResult {
  messageId: string;
  status: "delivered";
  to: string;
  submittedAt: string;
}

export interface PostmarkClient {
  sendEmail(
    accessToken: string,
    request: PostmarkSendEmailRequest,
  ): Promise<PostmarkSendEmailResult>;
}

export class NotificationProviderError extends Error {
  readonly provider: "twilio" | "postmark";
  readonly code: string;
  readonly retryable: boolean;

  constructor(
    provider: "twilio" | "postmark",
    code: string,
    message: string,
    options: { retryable?: boolean } = {},
  ) {
    super(message);
    this.name = "NotificationProviderError";
    this.provider = provider;
    this.code = code;
    this.retryable = options.retryable ?? false;
  }
}

export class NotificationAuthError extends NotificationProviderError {
  constructor(
    provider: "twilio" | "postmark",
    code = "invalid_token",
    message = "Notification provider credentials are no longer valid.",
  ) {
    super(provider, code, message, { retryable: false });
    this.name = "NotificationAuthError";
  }
}

export class NotificationUnavailableError extends NotificationProviderError {
  constructor(provider: "twilio" | "postmark", message = "Notification provider is unavailable.") {
    super(provider, "provider_unavailable", message, { retryable: true });
    this.name = "NotificationUnavailableError";
  }
}
