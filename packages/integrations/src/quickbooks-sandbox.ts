import { createHash } from "node:crypto";
import {
  QuickBooksAuthError,
  type QuickBooksClient,
  type QuickBooksCredentials,
  type QuickBooksDailyCloseJournalLine,
  type QuickBooksDailyCloseRequest,
  type QuickBooksDailyCloseResult,
  QuickBooksUnavailableError,
} from "./types.js";

function shortHash(value: string, length = 20): string {
  return createHash("sha256").update(value).digest("hex").slice(0, length);
}

function builtinJournalLines(
  totals: QuickBooksDailyCloseRequest["totals"],
): QuickBooksDailyCloseJournalLine[] {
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

/**
 * Deterministic QuickBooks Online contract fake. No live API calls and no
 * secrets leave the process: encrypted token material stays in the API's
 * integration_oauth_token table. Exporting the same close revision is
 * idempotent and returns the original journal/external reference.
 */
export class QuickBooksSandboxClient implements QuickBooksClient {
  private readonly exports = new Map<string, QuickBooksDailyCloseResult>();
  private readonly revokedTokens = new Set<string>();

  private assertAccessToken(accessToken: string): void {
    if (!accessToken || accessToken.trim().length === 0) {
      throw new QuickBooksAuthError("invalid_token", "A QuickBooks access token is required.");
    }
    if (this.revokedTokens.has(accessToken) || accessToken.includes("revoked")) {
      throw new QuickBooksAuthError("invalid_token", "QuickBooks access token was revoked.");
    }
    if (accessToken.includes("outage")) {
      throw new QuickBooksUnavailableError("QuickBooks sandbox is temporarily unavailable.");
    }
  }

  async exchangeAuthorizationCode(input: {
    code: string;
    realmId?: string;
  }): Promise<QuickBooksCredentials> {
    const code = input.code.trim();
    if (!code) {
      throw new QuickBooksAuthError(
        "invalid_request",
        "QuickBooks authorization code is required.",
      );
    }
    if (code === "denied") {
      throw new QuickBooksAuthError("access_denied", "QuickBooks authorization was denied.");
    }
    const realmId = input.realmId?.trim() || `qbo_sbx_realm_${shortHash(`realm|${code}`, 12)}`;
    const revoked = code.includes("revoked");
    const outage = code.includes("outage");
    const accessToken = `qbo_sbx_at_${revoked ? "revoked_" : outage ? "outage_" : ""}${shortHash(`access|${code}|${realmId}`, 24)}`;
    const refreshToken = `qbo_sbx_rt_${revoked ? "revoked_" : ""}${shortHash(`refresh|${code}|${realmId}`, 24)}`;
    return {
      realmId,
      accessToken,
      refreshToken,
      tokenType: "Bearer",
      expiresInSeconds: 3600,
      scopes: ["accounting"],
    };
  }

  async refreshAccessToken(refreshToken: string): Promise<QuickBooksCredentials> {
    if (!refreshToken || refreshToken.includes("revoked") || this.revokedTokens.has(refreshToken)) {
      throw new QuickBooksAuthError("invalid_grant", "The QuickBooks refresh token was revoked.");
    }
    const realmId = `qbo_sbx_realm_${shortHash(`realm|${refreshToken}`, 12)}`;
    return {
      realmId,
      accessToken: `qbo_sbx_at_${shortHash(`refreshed|${refreshToken}`, 24)}`,
      refreshToken: `qbo_sbx_rt_${shortHash(`rotated|${refreshToken}`, 24)}`,
      tokenType: "Bearer",
      expiresInSeconds: 3600,
      scopes: ["accounting"],
    };
  }

  async revokeToken(token: string): Promise<void> {
    if (token) {
      this.revokedTokens.add(token);
    }
  }

  async exportDailyClose(
    accessToken: string,
    request: QuickBooksDailyCloseRequest,
  ): Promise<QuickBooksDailyCloseResult> {
    this.assertAccessToken(accessToken);
    const key = `${request.venueId}|${request.closeId}|${request.revision}`;
    const existing = this.exports.get(key);
    if (existing) {
      return { ...existing, idempotent: true };
    }
    const digest = shortHash(`${key}|${request.businessDate}|${request.totals.netSalesCents}`, 24);
    const result: QuickBooksDailyCloseResult = {
      externalId: `qbo_sbx_close_${digest}`,
      journalId: `qbo_sbx_jrn_${digest}`,
      exportedAt: new Date().toISOString(),
      idempotent: false,
      totals: { ...request.totals },
      lines: builtinJournalLines(request.totals),
    };
    this.exports.set(key, result);
    return result;
  }
}
