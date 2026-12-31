import { describe, expect, it } from "vitest";
import { createReportExportToken, verifyReportExportToken } from "./export-token.js";

const SECRET = "test-secret-for-report-exports";
const INPUT = {
  tenantId: "ten_test",
  venueId: "ven_test",
  report: "sales" as const,
  from: "2027-02-22",
  to: "2027-03-21",
  service: "all" as const,
};

describe("signed report export tokens", () => {
  it("issues a 15-minute token and verifies its payload", () => {
    const now = Date.parse("2027-03-22T12:00:00.000Z");
    const { token, expiresAt } = createReportExportToken(INPUT, SECRET, now);
    expect(expiresAt.toISOString()).toBe("2027-03-22T12:15:00.000Z");
    const payload = verifyReportExportToken(token, SECRET, now);
    expect(payload).toMatchObject({
      typ: "report_export",
      tid: INPUT.tenantId,
      vid: INPUT.venueId,
      report: INPUT.report,
      from: INPUT.from,
      to: INPUT.to,
      service: INPUT.service,
      iat: Math.floor(now / 1000),
      exp: Math.floor(now / 1000) + 900,
    });
  });

  it("rejects tampered, malformed, cross-secret, and expired tokens", () => {
    const now = Date.parse("2027-03-22T12:00:00.000Z");
    const { token } = createReportExportToken(INPUT, SECRET, now);
    const [body, signature] = token.split(".");
    expect(verifyReportExportToken(token, SECRET, now + 899_000)).not.toBeNull();
    expect(verifyReportExportToken(token, SECRET, now + 900_000)).toBeNull();
    expect(verifyReportExportToken(token, "other-secret", now)).toBeNull();
    expect(verifyReportExportToken(`${body}.${signature?.slice(0, -2)}AA`, SECRET, now)).toBeNull();
    expect(verifyReportExportToken(`${body}x.${signature}`, SECRET, now)).toBeNull();
    expect(verifyReportExportToken("not-a-token", SECRET, now)).toBeNull();
    const forged = Buffer.from(
      JSON.stringify({
        ...INPUT,
        typ: "report_export",
        iat: 1,
        exp: 9999999999,
        report: "menu-engineering",
      }),
    ).toString("base64url");
    expect(verifyReportExportToken(`${forged}.${signature}`, SECRET, now)).toBeNull();
  });
});
