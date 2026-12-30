import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  type LightspeedCheckStatus,
  type LightspeedCheckStatusRequest,
  type LightspeedCheckSyncRequest,
  type LightspeedCheckSyncResult,
  type LightspeedClient,
  LightspeedIntegrationError,
  type LightspeedMenuSyncRequest,
  type LightspeedMenuSyncResult,
  LightspeedOAuthError,
  type LightspeedOAuthTokens,
  type LightspeedOrderInjectionRequest,
  type LightspeedOrderInjectionResult,
  type LightspeedSalesReport,
  type LightspeedSalesRequest,
  type LightspeedTableSyncRequest,
  type LightspeedTableSyncResult,
} from "./types.js";

const DEFAULT_CATALOG_ITEM_NAMES = [
  "Huîtres de l'Ile (6)",
  "Tartare de bouf",
  "Betterave et chèvre",
  "Croquettes de morue",
  "Soupe du jour",
  "Salade de saison",
  "Pain au levain et beurre de culture",
  "Terrine de campagne",
  "Saumon grillé",
  "Poulet rôti",
  "Bouf braisé",
  "Burger Maison Orme",
  "Risotto aux champignons",
  "Pâtes fraîches",
  "Canard confit",
  "Truite meunière",
  "Épaule d'agneau",
  "Curry de légumes",
  "Boudin noir",
  "Flétan du Groenland",
  "Tarte au sucre",
  "Crème brûlée",
  "Gâteau au chocolat",
  "Sorbet du jour",
  "Pudding chômeur",
  "Assiette de fromages",
  "Oeufs bénédictine",
  "Pancakes au babeurre",
  "Rôties à l'avocat",
  "Omelette du marché",
  "Pain perdu",
  "Assiette brunch",
  "Frites maison",
  "Olives marinées",
  "Orme Spritz",
  "Cocktail du jour",
];

export function normalizeCatalogName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const DEFAULT_CATALOG_NORMALIZED = new Set(
  DEFAULT_CATALOG_ITEM_NAMES.map((name) => normalizeCatalogName(name)),
);

function shortHash(value: string, length = 20): string {
  return createHash("sha256").update(value).digest("hex").slice(0, length);
}

function nowIso(): string {
  return new Date().toISOString();
}

interface SandboxCheckRecord {
  externalId: string;
  venueId: string;
  orderId: string;
  checkId: string;
  tableExternalId: string | null;
  tableLabel: string;
  status: string;
  items: LightspeedOrderInjectionRequest["items"];
  totalCents: number;
  updatedAt: string;
}

interface SandboxLedgerEntry {
  netCents: number;
  taxCents: number;
  tipsCents: number;
  totalCents: number;
}

/**
 * Deterministic in-memory Lightspeed contract fake used in sandbox mode.
 * No network calls are made; tests can assert OAuth, menu mapping, order
 * injection/update idempotency, check status, and sales readback through the
 * real API without touching the real vendor.
 */
export class LightspeedSandboxClient implements LightspeedClient {
  private readonly checks = new Map<string, SandboxCheckRecord>();
  private readonly orderIdempotency = new Map<string, LightspeedOrderInjectionResult>();
  private readonly ledger = new Map<string, Map<string, SandboxLedgerEntry>>();
  private readonly revokedTokens = new Set<string>();

  private checkKey(venueId: string, externalId: string): string {
    return `${venueId}|${externalId}`;
  }

  private ledgerKey(venueId: string, businessDate: string): string {
    return `${venueId}|${businessDate}`;
  }

  private assertAccessToken(accessToken: string): void {
    if (!accessToken || accessToken.trim().length === 0) {
      throw new LightspeedOAuthError("invalid_token", "A Lightspeed access token is required.");
    }
    if (this.revokedTokens.has(accessToken)) {
      throw new LightspeedOAuthError("invalid_token", "Lightspeed access token was revoked.");
    }
  }

  async exchangeAuthorizationCode(input: {
    code: string;
    redirectUri?: string;
  }): Promise<LightspeedOAuthTokens> {
    const code = input.code.trim();
    if (!code) {
      throw new LightspeedOAuthError("invalid_request", "Authorization code is required.");
    }
    if (code === "denied") {
      throw new LightspeedOAuthError("access_denied", "The Lightspeed authorization was denied.");
    }
    const revoked = code.includes("revoked");
    const accessToken = `ls_sbx_at_${shortHash(`access|${code}`, 24)}`;
    const refreshToken = `ls_sbx_rt_${revoked ? "revoked_" : ""}${shortHash(`refresh|${code}`, 24)}`;
    return {
      accessToken,
      refreshToken,
      tokenType: "Bearer",
      expiresInSeconds: 3600,
      scopes: ["menu", "orders", "payments", "sales"],
    };
  }

  async refreshAccessToken(refreshToken: string): Promise<LightspeedOAuthTokens> {
    if (!refreshToken || this.revokedTokens.has(refreshToken) || refreshToken.includes("revoked")) {
      throw new LightspeedOAuthError("invalid_grant", "The Lightspeed refresh token was revoked.");
    }
    const accessToken = `ls_sbx_at_${shortHash(`refreshed|${refreshToken}|${this.accessCounter()}`, 24)}`;
    const rotatedRefresh = `ls_sbx_rt_${shortHash(`rotated|${refreshToken}`, 24)}`;
    return {
      accessToken,
      refreshToken: rotatedRefresh,
      tokenType: "Bearer",
      expiresInSeconds: 3600,
      scopes: ["menu", "orders", "payments", "sales"],
    };
  }

  private accessCounterSeed = 0;

  private accessCounter(): number {
    this.accessCounterSeed += 1;
    return this.accessCounterSeed;
  }

  async revokeToken(token: string): Promise<void> {
    if (token) {
      this.revokedTokens.add(token);
    }
  }

  async syncMenu(
    accessToken: string,
    request: LightspeedMenuSyncRequest,
  ): Promise<LightspeedMenuSyncResult> {
    this.assertAccessToken(accessToken);
    const mappings: LightspeedMenuSyncResult["mappings"] = {
      categories: [],
      items: [],
      modifierGroups: [],
      modifierOptions: [],
    };
    const unmatchedItems: LightspeedMenuSyncResult["unmatchedItems"] = [];
    let totalItems = 0;
    let totalModifierGroups = 0;
    let totalModifierOptions = 0;

    for (const category of request.categories) {
      const categoryExternalId = `ls_sbx_cat_${shortHash(`${request.venueId}|${category.name}`)}`;
      mappings.categories.push({
        localId: category.id,
        externalId: categoryExternalId,
        metadata: { name: category.name, nameEn: category.nameEn },
      });
      for (const item of category.items) {
        totalModifierGroups += item.modifierGroups.length;
        for (const group of item.modifierGroups) {
          totalModifierOptions += group.options.length;
        }
        if (item.archived) {
          continue;
        }
        totalItems += 1;
        const explicitId =
          typeof item.metadata.lightspeedItemId === "string" &&
          item.metadata.lightspeedItemId.trim().length > 0
            ? item.metadata.lightspeedItemId.trim()
            : null;
        const catalogMatch = DEFAULT_CATALOG_NORMALIZED.has(normalizeCatalogName(item.nameFr));
        if (!explicitId && !catalogMatch) {
          unmatchedItems.push({
            itemId: item.id,
            nameFr: item.nameFr,
            nameEn: item.nameEn,
            categoryId: category.id,
            categoryName: category.name,
            reason: "no_lightspeed_match",
          });
          continue;
        }
        const externalId =
          explicitId ?? `ls_sbx_item_${shortHash(`${request.venueId}|${item.id}`)}`;
        mappings.items.push({
          localId: item.id,
          externalId,
          metadata: {
            nameFr: item.nameFr,
            nameEn: item.nameEn,
            priceCents: item.priceCents,
            taxClass: item.taxClass,
            categoryId: category.id,
            matchedBy: explicitId ? "metadata" : "catalog_name",
          },
        });
        for (const group of item.modifierGroups) {
          const groupExternalId = `ls_sbx_mg_${shortHash(`${request.venueId}|${item.id}|${group.nameFr}`)}`;
          mappings.modifierGroups.push({
            localId: group.id,
            externalId: groupExternalId,
            metadata: { nameFr: group.nameFr, itemId: item.id, required: group.required },
          });
          for (const option of group.options) {
            mappings.modifierOptions.push({
              localId: option.id,
              externalId: `ls_sbx_mo_${shortHash(`${groupExternalId}|${option.nameFr}`)}`,
              metadata: { nameFr: option.nameFr, priceDeltaCents: option.priceDeltaCents },
            });
          }
        }
      }
    }

    return {
      syncedAt: nowIso(),
      totalCategories: request.categories.length,
      mappedCategories: mappings.categories.length,
      totalItems,
      mappedItems: mappings.items.length,
      totalModifierGroups,
      mappedModifierGroups: mappings.modifierGroups.length,
      totalModifierOptions,
      mappedModifierOptions: mappings.modifierOptions.length,
      mappings,
      unmatchedItems,
    };
  }

  async syncTables(
    accessToken: string,
    request: LightspeedTableSyncRequest,
  ): Promise<LightspeedTableSyncResult> {
    this.assertAccessToken(accessToken);
    const mappings = request.tables.map((table) => ({
      localId: table.id,
      externalId: `ls_sbx_tbl_${shortHash(`${request.venueId}|${table.id}`)}`,
      metadata: {
        label: table.label,
        seats: table.seats,
        floorName: table.floorName,
        sectionName: table.sectionName,
      },
    }));
    return {
      syncedAt: nowIso(),
      totalTables: request.tables.length,
      mappedTables: mappings.length,
      mappings,
      unmatchedTables: [],
    };
  }

  async injectOrder(
    accessToken: string,
    request: LightspeedOrderInjectionRequest,
  ): Promise<LightspeedOrderInjectionResult> {
    this.assertAccessToken(accessToken);
    const idempotencyKey = `${request.venueId}|${request.idempotencyKey}`;
    const prior = this.orderIdempotency.get(idempotencyKey);
    if (prior) {
      return { ...prior, idempotent: true };
    }
    const externalId =
      request.checkExternalId ?? `ls_sbx_chk_${shortHash(`${request.venueId}|${request.checkId}`)}`;
    const key = this.checkKey(request.venueId, externalId);
    const existing = this.checks.get(key);
    const updatedAt = nowIso();
    this.checks.set(key, {
      externalId,
      venueId: request.venueId,
      orderId: request.orderId,
      checkId: request.checkId,
      tableExternalId: request.tableExternalId,
      tableLabel: request.tableLabel,
      status: "open",
      items: request.items,
      totalCents: request.totals.totalCents,
      updatedAt,
    });
    const result: LightspeedOrderInjectionResult = {
      externalId,
      action: existing ? "updated" : "created",
      status: "open",
      idempotent: false,
      totalCents: request.totals.totalCents,
      updatedAt,
    };
    this.orderIdempotency.set(idempotencyKey, result);
    return result;
  }

  private removeLedgerEntry(venueId: string, externalId: string): void {
    for (const [key, entries] of this.ledger.entries()) {
      if (!key.startsWith(`${venueId}|`)) {
        continue;
      }
      entries.delete(externalId);
    }
  }

  async syncCheck(
    accessToken: string,
    request: LightspeedCheckSyncRequest,
  ): Promise<LightspeedCheckSyncResult> {
    this.assertAccessToken(accessToken);
    const externalId =
      request.checkExternalId ?? `ls_sbx_chk_${shortHash(`${request.venueId}|${request.checkId}`)}`;
    const key = this.checkKey(request.venueId, externalId);
    const existing = this.checks.get(key);
    const updatedAt = nowIso();
    const totalCents =
      request.totals.subtotalCents -
      request.totals.discountCents +
      request.totals.taxCents +
      request.totals.serviceChargeCents +
      request.totals.tipsCents;
    const check = existing ?? {
      externalId,
      venueId: request.venueId,
      orderId: request.orderId,
      checkId: request.checkId,
      tableExternalId: null,
      tableLabel: "",
      status: request.status,
      items: [],
      totalCents,
      updatedAt,
    };
    check.status = request.status;
    check.totalCents = totalCents;
    check.updatedAt = updatedAt;
    this.checks.set(key, check);
    this.removeLedgerEntry(request.venueId, externalId);
    if (request.status === "closed" && request.businessDate) {
      const ledgerKey = this.ledgerKey(request.venueId, request.businessDate);
      let entries = this.ledger.get(ledgerKey);
      if (!entries) {
        entries = new Map();
        this.ledger.set(ledgerKey, entries);
      }
      entries.set(externalId, {
        netCents: request.totals.subtotalCents - request.totals.discountCents,
        taxCents: request.totals.taxCents,
        tipsCents: request.totals.tipsCents,
        totalCents,
      });
    }
    return {
      externalId,
      action: existing ? "updated" : "created",
      status: request.status,
      totalCents,
      updatedAt,
    };
  }

  async getSalesReport(
    accessToken: string,
    request: LightspeedSalesRequest,
  ): Promise<LightspeedSalesReport> {
    this.assertAccessToken(accessToken);
    const entries = this.ledger.get(this.ledgerKey(request.venueId, request.businessDate));
    let netCents = 0;
    let taxCents = 0;
    let tipsCents = 0;
    let totalCents = 0;
    let checkCount = 0;
    if (entries) {
      for (const entry of entries.values()) {
        netCents += entry.netCents;
        taxCents += entry.taxCents;
        tipsCents += entry.tipsCents;
        totalCents += entry.totalCents;
        checkCount += 1;
      }
    }
    return {
      venueId: request.venueId,
      businessDate: request.businessDate,
      netCents,
      taxCents,
      tipsCents,
      totalCents,
      checkCount,
      readbackAt: nowIso(),
    };
  }

  async getCheckStatus(
    accessToken: string,
    request: LightspeedCheckStatusRequest,
  ): Promise<LightspeedCheckStatus> {
    this.assertAccessToken(accessToken);
    const check = this.checks.get(this.checkKey(request.venueId, request.externalId));
    if (!check) {
      throw new LightspeedIntegrationError("check_not_found", "Lightspeed check not found.");
    }
    return {
      externalId: check.externalId,
      status: check.status,
      totalCents: check.totalCents,
      updatedAt: check.updatedAt,
    };
  }
}

export function signLightspeedWebhook(rawBody: string, secret: string): string {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

/** Verifies `x-lightspeed-signature` (optional `sha256=` prefix) in constant time. */
export function verifyLightspeedWebhookSignature(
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
  const expected = signLightspeedWebhook(rawBody, secret);
  const providedBuffer = Buffer.from(provided.toLowerCase(), "hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  if (providedBuffer.length !== expectedBuffer.length) {
    return false;
  }
  return timingSafeEqual(providedBuffer, expectedBuffer);
}

export { DEFAULT_CATALOG_ITEM_NAMES };
