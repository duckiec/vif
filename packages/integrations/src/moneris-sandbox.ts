import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  MonerisAuthError,
  type MonerisChargeRequest,
  type MonerisChargeResult,
  type MonerisClient,
  type MonerisCredentials,
  MonerisIntegrationError,
  type MonerisRefundRequest,
  type MonerisRefundResult,
  type MonerisSettlementReport,
  type MonerisSettlementRequest,
  type MonerisTerminalHealth,
  type MonerisTerminalHealthRequest,
  type MonerisTerminalHealthResult,
  type MonerisTerminalOutcome,
  type MonerisTerminalPairInput,
  type MonerisTerminalResult,
} from "./types.js";

function shortHash(value: string, length = 20): string {
  return createHash("sha256").update(value).digest("hex").slice(0, length);
}

function nowIso(): string {
  return new Date().toISOString();
}

interface SandboxTerminal {
  terminalId: string;
  label: string;
  outcome: MonerisTerminalOutcome;
  health: MonerisTerminalHealth;
}

interface SandboxLedgerEntry {
  kind: "charge" | "refund";
  amountCents: number;
  tipCents: number;
}

/**
 * Deterministic Moneris contract fake used in sandbox mode. It never accepts
 * or stores card data: charge/refund requests carry only amounts, references,
 * and idempotency keys. Simulator outcomes (`approved`, `declined`, `timeout`,
 * `offline`) let tests exercise every terminal state without a live terminal.
 */
export class MonerisSandboxClient implements MonerisClient {
  private readonly terminals = new Map<string, SandboxTerminal>();
  private readonly charges = new Map<string, MonerisChargeResult>();
  private readonly refunds = new Map<string, MonerisRefundResult>();
  private readonly ledger = new Map<string, Map<string, SandboxLedgerEntry>>();
  private readonly revokedTokens = new Set<string>();
  private accessCounterSeed = 0;

  private assertAccessToken(accessToken: string): void {
    if (!accessToken || accessToken.trim().length === 0) {
      throw new MonerisAuthError("invalid_token", "A Moneris access token is required.");
    }
    if (this.revokedTokens.has(accessToken)) {
      throw new MonerisAuthError("invalid_token", "Moneris access token was revoked.");
    }
  }

  private terminalKey(venueId: string, terminalId: string): string {
    return `${venueId}|${terminalId}`;
  }

  private ledgerKey(venueId: string, businessDate: string): string {
    return `${venueId}|${businessDate}`;
  }

  private addLedgerEntry(
    scope: string,
    businessDate: string,
    idempotencyKey: string,
    entry: SandboxLedgerEntry,
  ): void {
    const key = this.ledgerKey(scope, businessDate);
    let entries = this.ledger.get(key);
    if (!entries) {
      entries = new Map();
      this.ledger.set(key, entries);
    }
    if (!entries.has(idempotencyKey)) {
      entries.set(idempotencyKey, entry);
    }
  }

  async connect(input: {
    code: string;
    storeId?: string;
    apiToken?: string;
  }): Promise<MonerisCredentials> {
    const code = input.code.trim();
    if (!code) {
      throw new MonerisAuthError("invalid_request", "Moneris pairing/credential code is required.");
    }
    if (code === "denied") {
      throw new MonerisAuthError("access_denied", "Moneris credential exchange was denied.");
    }
    const revokedMaterial = code.includes("revoked") || (input.apiToken ?? "").includes("revoked");
    const storeId = input.storeId?.trim() || `sbx_store_${shortHash(`store|${code}`, 12)}`;
    const accessToken = `mon_sbx_at_${shortHash(`access|${code}|${storeId}`, 24)}`;
    const refreshToken = `mon_sbx_rt_${revokedMaterial ? "revoked_" : ""}${shortHash(`refresh|${code}|${storeId}`, 24)}`;
    return {
      storeId,
      accessToken,
      refreshToken,
      tokenType: "Bearer",
      expiresInSeconds: 3600,
      scopes: ["payments", "refunds", "settlement"],
    };
  }

  async refreshAccessToken(refreshToken: string): Promise<MonerisCredentials> {
    if (!refreshToken || this.revokedTokens.has(refreshToken) || refreshToken.includes("revoked")) {
      throw new MonerisAuthError("invalid_grant", "The Moneris refresh token was revoked.");
    }
    this.accessCounterSeed += 1;
    const accessToken = `mon_sbx_at_${shortHash(`refreshed|${refreshToken}|${this.accessCounterSeed}`, 24)}`;
    const rotatedRefresh = `mon_sbx_rt_${shortHash(`rotated|${refreshToken}`, 24)}`;
    return {
      storeId: "sbx_store_refreshed",
      accessToken,
      refreshToken: rotatedRefresh,
      tokenType: "Bearer",
      expiresInSeconds: 3600,
      scopes: ["payments", "refunds", "settlement"],
    };
  }

  async revokeToken(token: string): Promise<void> {
    if (token) {
      this.revokedTokens.add(token);
    }
  }

  async pairTerminal(
    accessToken: string,
    input: MonerisTerminalPairInput,
  ): Promise<MonerisTerminalResult> {
    this.assertAccessToken(accessToken);
    const outcome = input.sandboxOutcome ?? "approved";
    const health: MonerisTerminalHealth = outcome === "offline" ? "offline" : "healthy";
    this.terminals.set(this.terminalKey(input.venueId, input.terminalId), {
      terminalId: input.terminalId,
      label: input.label,
      outcome,
      health,
    });
    return {
      terminalId: input.terminalId,
      label: input.label,
      health,
      pairedAt: nowIso(),
    };
  }

  async terminalHealth(
    accessToken: string,
    input: MonerisTerminalHealthRequest,
  ): Promise<MonerisTerminalHealthResult> {
    this.assertAccessToken(accessToken);
    const stored = this.terminals.get(this.terminalKey(input.venueId, input.terminalId));
    const outcome = input.sandboxOutcome ?? stored?.outcome ?? "approved";
    const health: MonerisTerminalHealth = outcome === "offline" ? "offline" : "healthy";
    return { terminalId: input.terminalId, health, checkedAt: nowIso() };
  }

  async charge(accessToken: string, input: MonerisChargeRequest): Promise<MonerisChargeResult> {
    this.assertAccessToken(accessToken);
    const key = this.terminalKey(input.venueId, input.idempotencyKey);
    const prior = this.charges.get(key);
    if (prior) {
      return prior;
    }
    const stored = this.terminals.get(this.terminalKey(input.venueId, input.terminalId));
    const outcome: MonerisTerminalOutcome = input.sandboxOutcome ?? stored?.outcome ?? "approved";
    if (outcome === "offline") {
      throw new MonerisIntegrationError("terminal_offline", "The Moneris terminal is offline.", {
        retryable: true,
      });
    }
    let result: MonerisChargeResult;
    if (outcome === "declined") {
      result = {
        status: "declined",
        providerRef: null,
        authCode: null,
        last4: null,
        failureCode: "DECLINED",
        failureMessage: "Card declined by issuer",
      };
    } else if (outcome === "timeout") {
      result = {
        status: "timeout",
        providerRef: `mon_sbx_pending_${shortHash(`${input.venueId}|${input.intentId}`)}`,
        authCode: null,
        last4: null,
        failureCode: null,
        failureMessage: null,
      };
    } else {
      result = {
        status: "approved",
        providerRef: `mon_sbx_${shortHash(`${input.venueId}|${input.intentId}`)}`,
        authCode: `AUTH${shortHash(`${input.venueId}|${input.intentId}|auth`, 6).toUpperCase()}`,
        // Card data never enters Vif; the sandbox exposes only a non-sensitive
        // masked suffix for the approval receipt, matching AT-PAY-11.
        last4: "4242",
        failureCode: null,
        failureMessage: null,
      };
      this.addLedgerEntry(
        input.storeId ?? input.venueId,
        input.businessDate,
        `charge:${input.idempotencyKey}`,
        {
          kind: "charge",
          amountCents: input.amountCents + input.tipCents,
          tipCents: input.tipCents,
        },
      );
    }
    this.charges.set(key, result);
    return result;
  }

  async refund(accessToken: string, input: MonerisRefundRequest): Promise<MonerisRefundResult> {
    this.assertAccessToken(accessToken);
    const key = this.terminalKey(input.venueId, input.idempotencyKey);
    const prior = this.refunds.get(key);
    if (prior) {
      return prior;
    }
    if (input.amountCents <= 0) {
      throw new MonerisIntegrationError("invalid_refund_amount", "Refund amount must be positive.");
    }
    const result: MonerisRefundResult = {
      status: "approved",
      refundRef: `mon_sbx_ref_${shortHash(`${input.venueId}|${input.paymentRef}|${input.idempotencyKey}`)}`,
      authCode: `RFND${shortHash(`${input.venueId}|${input.idempotencyKey}`, 6).toUpperCase()}`,
      failureCode: null,
      failureMessage: null,
    };
    this.addLedgerEntry(
      input.storeId ?? input.venueId,
      input.businessDate,
      `refund:${input.idempotencyKey}`,
      {
        kind: "refund",
        amountCents: input.amountCents,
        tipCents: input.tipCents,
      },
    );
    this.refunds.set(key, result);
    return result;
  }

  async readSettlement(
    accessToken: string,
    input: MonerisSettlementRequest,
  ): Promise<MonerisSettlementReport> {
    this.assertAccessToken(accessToken);
    const entries = this.ledger.get(
      this.ledgerKey(input.storeId ?? input.venueId, input.businessDate),
    );
    let grossCents = 0;
    let refundCents = 0;
    let tipsCents = 0;
    let transactionCount = 0;
    if (entries) {
      for (const entry of entries.values()) {
        if (entry.kind === "charge") {
          grossCents += entry.amountCents;
          tipsCents += entry.tipCents;
        } else {
          refundCents += entry.amountCents;
          tipsCents -= entry.tipCents;
        }
        transactionCount += 1;
      }
    }
    return {
      venueId: input.venueId,
      businessDate: input.businessDate,
      batchRef: `mon_sbx_batch_${shortHash(`${input.storeId ?? input.venueId}|${input.businessDate}`, 16)}`,
      grossCents,
      refundCents,
      netCents: grossCents - refundCents,
      tipsCents,
      transactionCount,
      readbackAt: nowIso(),
    };
  }
}

export function signMonerisWebhook(rawBody: string, secret: string): string {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

/** Verifies `x-moneris-signature` (optional `sha256=` prefix) in constant time. */
export function verifyMonerisWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string,
): boolean {
  if (!signatureHeader || !secret) {
    return false;
  }
  const provided = signatureHeader.trim().replace(/^sha256=/i, "");
  if (!/^[a-f0-9]{64}$/i.test(provided)) {
    return false;
  }
  const expected = signMonerisWebhook(rawBody, secret);
  const providedBuffer = Buffer.from(provided.toLowerCase(), "hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  if (providedBuffer.length !== expectedBuffer.length) {
    return false;
  }
  return timingSafeEqual(providedBuffer, expectedBuffer);
}
