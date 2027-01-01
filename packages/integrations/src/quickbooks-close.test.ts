import { describe, expect, it } from "vitest";
import {
  QuickBooksAuthError,
  QuickBooksSandboxClient,
  QuickBooksUnavailableError,
} from "./index.js";

const TOTALS = {
  netSalesCents: 29_500,
  gstCents: 1_475,
  qstCents: 2_943,
  taxCents: 4_418,
  tipsCents: 1_500,
  serviceChargeCents: 0,
  totalSalesCents: 33_918,
  paymentsCents: 31_500,
  refundsCents: 3_300,
  cashExpectedCents: 9_400,
  cardExpectedCents: 18_800,
  varianceCents: -300,
};

const REQUEST = {
  venueId: "ven_test",
  closeId: "cls_test_1",
  revision: 1,
  businessDate: "2027-03-21",
  currency: "CAD",
  totals: TOTALS,
  exportData: { kind: "daily_close" },
};

describe("QuickBooks sandbox daily close export", () => {
  it("exchanges a sandbox code for deterministic encrypted-ready credentials and exports totals", async () => {
    const client = new QuickBooksSandboxClient();
    const credentials = await client.exchangeAuthorizationCode({ code: "sandbox-connect" });
    expect(credentials).toMatchObject({
      tokenType: "Bearer",
      expiresInSeconds: 3600,
      scopes: ["accounting"],
    });
    expect(credentials.realmId).toMatch(/^qbo_sbx_realm_/);
    expect(credentials.accessToken).toMatch(/^qbo_sbx_at_/);
    expect(credentials.refreshToken).toMatch(/^qbo_sbx_rt_/);

    const result = await client.exportDailyClose(credentials.accessToken, REQUEST);
    expect(result).toMatchObject({
      idempotent: false,
      totals: TOTALS,
    });
    expect(result.externalId).toMatch(/^qbo_sbx_close_/);
    expect(result.journalId).toMatch(/^qbo_sbx_jrn_/);
    expect(result.lines.find((line) => line.account === "Sales")).toEqual({
      account: "Sales",
      side: "credit",
      amountCents: 29_500,
    });
    expect(result.lines.find((line) => line.account === "GST collected")?.amountCents).toBe(1_475);
    expect(result.lines.find((line) => line.account === "QST collected")?.amountCents).toBe(2_943);
    expect(result.lines.find((line) => line.account === "Tips payable")?.amountCents).toBe(1_500);
  });

  it("is idempotent per close revision and rejects revoked or unavailable tokens", async () => {
    const client = new QuickBooksSandboxClient();
    const credentials = await client.exchangeAuthorizationCode({ code: "sandbox-connect" });
    const first = await client.exportDailyClose(credentials.accessToken, REQUEST);
    const replay = await client.exportDailyClose(credentials.accessToken, REQUEST);
    expect(replay.externalId).toBe(first.externalId);
    expect(replay.journalId).toBe(first.journalId);
    expect(replay.idempotent).toBe(true);

    const nextRevision = await client.exportDailyClose(credentials.accessToken, {
      ...REQUEST,
      revision: 2,
      closeId: "cls_test_2",
    });
    expect(nextRevision.externalId).not.toBe(first.externalId);

    const revoked = await client.exchangeAuthorizationCode({ code: "revoked-code" });
    await expect(
      client.exportDailyClose(revoked.accessToken, { ...REQUEST, closeId: "cls_revoked" }),
    ).rejects.toBeInstanceOf(QuickBooksAuthError);
    await expect(client.refreshAccessToken(revoked.refreshToken)).rejects.toBeInstanceOf(
      QuickBooksAuthError,
    );
    await expect(client.exchangeAuthorizationCode({ code: "denied" })).rejects.toBeInstanceOf(
      QuickBooksAuthError,
    );

    const outage = await client.exchangeAuthorizationCode({ code: "outage-code" });
    await expect(
      client.exportDailyClose(outage.accessToken, { ...REQUEST, closeId: "cls_outage" }),
    ).rejects.toBeInstanceOf(QuickBooksUnavailableError);

    await client.revokeToken(credentials.accessToken);
    await expect(client.exportDailyClose(credentials.accessToken, REQUEST)).rejects.toBeInstanceOf(
      QuickBooksAuthError,
    );
  });
});
