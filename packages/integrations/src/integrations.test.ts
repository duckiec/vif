import { describe, expect, it } from "vitest";
import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
  IntegrationSecretError,
} from "./crypto.js";
import {
  LightspeedSandboxClient,
  normalizeCatalogName,
  signLightspeedWebhook,
  verifyLightspeedWebhookSignature,
} from "./lightspeed-sandbox.js";
import {
  MonerisSandboxClient,
  signMonerisWebhook,
  verifyMonerisWebhookSignature,
} from "./moneris-sandbox.js";
import { reconcileSalesTotals, varianceBps } from "./reconciliation.js";
import {
  INTEGRATION_MAX_ATTEMPTS,
  integrationFailureOutcome,
  integrationRetryDelayMs,
} from "./retry.js";
import { LightspeedOAuthError, MonerisAuthError, MonerisIntegrationError } from "./types.js";

const KEY = "test-integration-encryption-key-32-bytes";
const WEBHOOK_SECRET = "test-webhook-secret";

describe("integration crypto", () => {
  it("encrypts tokens with AES-256-GCM without leaking plaintext and rejects tampering", () => {
    const ciphertext = encryptIntegrationSecret('{"accessToken":"abc"}', KEY);
    expect(ciphertext).not.toContain("abc");
    expect(ciphertext.split(".")).toHaveLength(4);
    expect(decryptIntegrationSecret(ciphertext, KEY)).toBe('{"accessToken":"abc"}');
    expect(() => decryptIntegrationSecret(ciphertext, `${KEY}-wrong`)).toThrow(
      IntegrationSecretError,
    );
    expect(() => decryptIntegrationSecret(`${ciphertext}tampered`, KEY)).toThrow(
      IntegrationSecretError,
    );
  });
});

describe("integration retry policy", () => {
  it("uses exponential backoff capped at 5 minutes and dead-letters at max attempts", () => {
    expect(integrationRetryDelayMs(1)).toBe(1000);
    expect(integrationRetryDelayMs(2)).toBe(2000);
    expect(integrationRetryDelayMs(3)).toBe(4000);
    expect(integrationRetryDelayMs(20)).toBe(300_000);
    const failed = integrationFailureOutcome({
      attempts: 2,
      maxAttempts: INTEGRATION_MAX_ATTEMPTS,
      now: "2027-03-21T12:00:00.000Z",
    });
    expect(failed).toEqual({
      status: "failed",
      deadLettered: false,
      delayMs: 2000,
      nextAttemptAt: "2027-03-21T12:00:02.000Z",
    });
    const dlq = integrationFailureOutcome({
      attempts: INTEGRATION_MAX_ATTEMPTS,
      maxAttempts: INTEGRATION_MAX_ATTEMPTS,
    });
    expect(dlq.status).toBe("dlq");
    expect(dlq.deadLettered).toBe(true);
    expect(dlq.nextAttemptAt).toBeNull();
  });
});

describe("Lightspeed sandbox contract fake", () => {
  it("issues OAuth tokens, refreshes silently, and rejects revoked refresh tokens", async () => {
    const client = new LightspeedSandboxClient();
    const tokens = await client.exchangeAuthorizationCode({ code: "sandbox-auth" });
    expect(tokens.accessToken).toMatch(/^ls_sbx_at_/);
    expect(tokens.refreshToken).toMatch(/^ls_sbx_rt_/);
    const refreshed = await client.refreshAccessToken(tokens.refreshToken);
    expect(refreshed.accessToken).toMatch(/^ls_sbx_at_/);
    expect(refreshed.refreshToken).not.toBe(tokens.refreshToken);

    const revoked = await client.exchangeAuthorizationCode({ code: "revoked-auth" });
    await expect(client.refreshAccessToken(revoked.refreshToken)).rejects.toBeInstanceOf(
      LightspeedOAuthError,
    );
    await expect(client.exchangeAuthorizationCode({ code: "denied" })).rejects.toBeInstanceOf(
      LightspeedOAuthError,
    );
  });

  it("maps categories/items/modifiers and lists unmatched items on menu sync", async () => {
    const client = new LightspeedSandboxClient();
    const { accessToken } = await client.exchangeAuthorizationCode({ code: "menu" });
    const result = await client.syncMenu(accessToken, {
      venueId: "ven_test",
      menuId: "menu_1",
      menuName: "Dîner",
      version: 1,
      publishedAt: "2027-03-21T23:00:00.000Z",
      categories: [
        {
          id: "cat_1",
          name: "Plats principaux",
          nameEn: "Mains",
          items: [
            {
              id: "itm_known",
              nameFr: "Bouf braisé",
              nameEn: "Braised beef",
              descriptionFr: "",
              descriptionEn: "",
              priceCents: 3600,
              taxClass: "prepared_food",
              metadata: {},
              archived: false,
              modifierGroups: [
                {
                  id: "mg_1",
                  nameFr: "Cuisson",
                  nameEn: "Temperature",
                  min: 1,
                  max: 1,
                  required: true,
                  options: [
                    {
                      id: "mo_1",
                      nameFr: "Saignant",
                      nameEn: "Rare",
                      priceDeltaCents: 0,
                    },
                  ],
                },
              ],
            },
            {
              id: "itm_unknown",
              nameFr: "Plat secret",
              nameEn: "Secret dish",
              descriptionFr: "",
              descriptionEn: "",
              priceCents: 2900,
              taxClass: "prepared_food",
              metadata: {},
              archived: false,
              modifierGroups: [],
            },
            {
              id: "itm_explicit",
              nameFr: "Création libre",
              nameEn: "Free creation",
              descriptionFr: "",
              descriptionEn: "",
              priceCents: 3200,
              taxClass: "prepared_food",
              metadata: { lightspeedItemId: "ls_ext_123" },
              archived: false,
              modifierGroups: [],
            },
          ],
        },
      ],
    });
    expect(normalizeCatalogName("Bouf braisé")).toBe("bouf braise");
    expect(result.mappedCategories).toBe(1);
    expect(result.totalItems).toBe(3);
    expect(result.mappedItems).toBe(2);
    expect(result.mappedModifierOptions).toBe(1);
    expect(result.mappings.items.find((item) => item.localId === "itm_explicit")?.externalId).toBe(
      "ls_ext_123",
    );
    expect(result.unmatchedItems).toEqual([
      expect.objectContaining({
        itemId: "itm_unknown",
        reason: "no_lightspeed_match",
      }),
    ]);
  });

  it("injects orders idempotently, updates checks, records closed sales, and reads them back", async () => {
    const client = new LightspeedSandboxClient();
    const { accessToken } = await client.exchangeAuthorizationCode({ code: "orders" });
    const request = {
      venueId: "ven_test",
      orderId: "ord_1",
      checkId: "chk_1",
      sendId: "snd_1",
      idempotencyKey: "order.inject:snd_1",
      tableExternalId: "ls_sbx_tbl_1",
      tableLabel: "D01",
      checkExternalId: null,
      items: [
        {
          orderItemId: "oit_1",
          menuItemId: "itm_1",
          externalItemId: "ls_ext_123",
          nameFr: "Bouf braisé",
          nameEn: "Braised beef",
          qty: 1,
          unitPriceCents: 3600,
          notes: null,
          seat: 1,
          course: "main",
          modifiers: [],
        },
      ],
      totals: {
        subtotalCents: 3600,
        discountCents: 0,
        taxCents: 539,
        serviceChargeCents: 0,
        totalCents: 4139,
      },
    };
    const created = await client.injectOrder(accessToken, request);
    expect(created).toMatchObject({ action: "created", idempotent: false, status: "open" });
    const retry = await client.injectOrder(accessToken, request);
    expect(retry).toMatchObject({
      externalId: created.externalId,
      idempotent: true,
      action: "created",
    });
    const updated = await client.injectOrder(accessToken, {
      ...request,
      sendId: "snd_2",
      idempotencyKey: "order.inject:snd_2",
      totals: { ...request.totals, subtotalCents: 7200, totalCents: 8278 },
    });
    expect(updated).toMatchObject({
      externalId: created.externalId,
      action: "updated",
      idempotent: false,
    });
    const check = await client.getCheckStatus(accessToken, {
      venueId: "ven_test",
      externalId: created.externalId,
    });
    expect(check.status).toBe("open");

    await client.syncCheck(accessToken, {
      venueId: "ven_test",
      checkId: "chk_1",
      orderId: "ord_1",
      checkExternalId: created.externalId,
      status: "closed",
      closedAt: "2027-03-22T01:00:00.000Z",
      businessDate: "2027-03-21",
      totals: {
        subtotalCents: 7200,
        discountCents: 0,
        taxCents: 1079,
        serviceChargeCents: 0,
        tipsCents: 1200,
        totalCents: 9479,
      },
      payments: [
        {
          id: "pay_1",
          provider: "moneris",
          providerRef: "ref",
          amountCents: 8279,
          tipCents: 1200,
          status: "approved",
        },
      ],
    });
    const closed = await client.getCheckStatus(accessToken, {
      venueId: "ven_test",
      externalId: created.externalId,
    });
    expect(closed).toMatchObject({ status: "closed", totalCents: 9479 });
    const sales = await client.getSalesReport(accessToken, {
      venueId: "ven_test",
      businessDate: "2027-03-21",
    });
    expect(sales).toMatchObject({
      netCents: 7200,
      taxCents: 1079,
      tipsCents: 1200,
      totalCents: 9479,
      checkCount: 1,
    });
  });

  it("signs and verifies webhook payloads", () => {
    const body = JSON.stringify({ id: "evt_1", type: "check.closed", venueId: "ven_test" });
    const signature = signLightspeedWebhook(body, WEBHOOK_SECRET);
    expect(verifyLightspeedWebhookSignature(body, signature, WEBHOOK_SECRET)).toBe(true);
    expect(verifyLightspeedWebhookSignature(body, `sha256=${signature}`, WEBHOOK_SECRET)).toBe(
      true,
    );
    expect(verifyLightspeedWebhookSignature(body, "deadbeef", WEBHOOK_SECRET)).toBe(false);
    expect(verifyLightspeedWebhookSignature(body, signature, "other-secret")).toBe(false);
  });
});

describe("sales reconciliation", () => {
  it("reconciles within 1% and lists discrepancies outside the tolerance", () => {
    expect(varianceBps(10000, 10050)).toBe(50);
    const matched = reconcileSalesTotals(
      { netCents: 10000, taxCents: 1498, tipsCents: 0, totalCents: 11498 },
      { netCents: 10000, taxCents: 1498, tipsCents: 0, totalCents: 11498 },
    );
    expect(matched.status).toBe("matched");
    expect(matched.discrepancies).toEqual([]);

    const discrepancy = reconcileSalesTotals(
      { netCents: 10000, taxCents: 1498, tipsCents: 0, totalCents: 11498 },
      { netCents: 9000, taxCents: 1498, tipsCents: 0, totalCents: 10498 },
    );
    expect(discrepancy.status).toBe("discrepancy");
    expect(discrepancy.discrepancies.map((item) => item.field)).toEqual(["netCents", "totalCents"]);
    expect(discrepancy.varianceBps).toBe(870);
  });
});

describe("Moneris sandbox contract fake", () => {
  it("connects partners, refreshes or rejects revoked credentials, and pairs terminals with health", async () => {
    const client = new MonerisSandboxClient();
    const credentials = await client.connect({ code: "sandbox-partner" });
    expect(credentials.storeId).toMatch(/^sbx_store_/);
    expect(credentials.accessToken).toMatch(/^mon_sbx_at_/);
    expect(credentials.refreshToken).toMatch(/^mon_sbx_rt_/);
    const refreshed = await client.refreshAccessToken(credentials.refreshToken);
    expect(refreshed.accessToken).not.toBe(credentials.accessToken);
    const revoked = await client.connect({ code: "revoked-code" });
    await expect(client.refreshAccessToken(revoked.refreshToken)).rejects.toBeInstanceOf(
      MonerisAuthError,
    );
    await expect(client.connect({ code: "denied" })).rejects.toBeInstanceOf(MonerisAuthError);

    const paired = await client.pairTerminal(credentials.accessToken, {
      venueId: "ven_test",
      terminalId: "term-1",
      label: "Comptoir",
    });
    expect(paired).toMatchObject({ terminalId: "term-1", health: "healthy" });
    const offline = await client.pairTerminal(credentials.accessToken, {
      venueId: "ven_test",
      terminalId: "term-2",
      label: "Terrasse",
      sandboxOutcome: "offline",
    });
    expect(offline.health).toBe("offline");
    expect(
      await client.terminalHealth(credentials.accessToken, {
        venueId: "ven_test",
        terminalId: "term-2",
        sandboxOutcome: "offline",
      }),
    ).toMatchObject({ health: "offline" });
  });

  it("charges approved/declined/timeout idempotently, refunds, and reads settlement", async () => {
    const client = new MonerisSandboxClient();
    const credentials = await client.connect({ code: "sandbox-orders" });
    const base = {
      venueId: "ven_test",
      storeId: credentials.storeId,
      terminalId: "term-1",
      intentId: "pit_1",
      businessDate: "2027-03-21",
      amountCents: 10000,
      tipCents: 500,
      idempotencyKey: "moneris.intent:pit_1",
    };
    const approved = await client.charge(credentials.accessToken, {
      ...base,
      sandboxOutcome: "approved",
    });
    expect(approved.status).toBe("approved");
    expect(approved.providerRef).toMatch(/^mon_sbx_/);
    const duplicate = await client.charge(credentials.accessToken, {
      ...base,
      sandboxOutcome: "declined",
    });
    expect(duplicate).toEqual(approved);
    const declined = await client.charge(credentials.accessToken, {
      ...base,
      intentId: "pit_2",
      idempotencyKey: "moneris.intent:pit_2",
      sandboxOutcome: "declined",
    });
    expect(declined).toMatchObject({ status: "declined", failureCode: "DECLINED" });
    const timeout = await client.charge(credentials.accessToken, {
      ...base,
      intentId: "pit_3",
      idempotencyKey: "moneris.intent:pit_3",
      sandboxOutcome: "timeout",
    });
    expect(timeout).toMatchObject({ status: "timeout" });
    expect(timeout.providerRef).toMatch(/^mon_sbx_pending_/);
    await expect(
      client.charge(credentials.accessToken, {
        ...base,
        intentId: "pit_4",
        idempotencyKey: "moneris.intent:pit_4",
        sandboxOutcome: "offline",
      }),
    ).rejects.toBeInstanceOf(MonerisIntegrationError);

    const refund = await client.refund(credentials.accessToken, {
      venueId: "ven_test",
      storeId: credentials.storeId,
      terminalId: "term-1",
      paymentRef: approved.providerRef ?? "",
      businessDate: "2027-03-21",
      amountCents: 10500,
      tipCents: 500,
      reason: "Test",
      idempotencyKey: "moneris.refund:1",
    });
    expect(refund).toMatchObject({ status: "approved" });
    expect(refund.refundRef).toMatch(/^mon_sbx_ref_/);
    const refundRetry = await client.refund(credentials.accessToken, {
      venueId: "ven_test",
      storeId: credentials.storeId,
      terminalId: "term-1",
      paymentRef: approved.providerRef ?? "",
      businessDate: "2027-03-21",
      amountCents: 10500,
      tipCents: 500,
      reason: "Test",
      idempotencyKey: "moneris.refund:1",
    });
    expect(refundRetry).toEqual(refund);
    const settlement = await client.readSettlement(credentials.accessToken, {
      venueId: "ven_test",
      storeId: credentials.storeId,
      businessDate: "2027-03-21",
    });
    expect(settlement).toMatchObject({
      grossCents: 10500,
      refundCents: 10500,
      netCents: 0,
      tipsCents: 0,
      transactionCount: 2,
    });
    expect(settlement.batchRef).toMatch(/^mon_sbx_batch_/);
  });

  it("signs and verifies Moneris webhook payloads", () => {
    const body = JSON.stringify({ id: "evt_1", type: "payment.approved", venueId: "ven_test" });
    const signature = signMonerisWebhook(body, "secret");
    expect(verifyMonerisWebhookSignature(body, signature, "secret")).toBe(true);
    expect(verifyMonerisWebhookSignature(body, `sha256=${signature}`, "secret")).toBe(true);
    expect(verifyMonerisWebhookSignature(body, "deadbeef", "secret")).toBe(false);
    expect(verifyMonerisWebhookSignature(body, signature, "other")).toBe(false);
  });
});
