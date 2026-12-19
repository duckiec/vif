import { describe, expect, it } from "vitest";
import {
  generateTotp,
  generateTotpSecret,
  hashPassword,
  totpUri,
  verifyPassword,
  verifyTotp,
} from "./auth.js";

const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // "12345678901234567890"

describe("auth domain helpers", () => {
  it("matches RFC 6238 SHA-1 TOTP test vectors", () => {
    expect(generateTotp(RFC_SECRET, { now: 59_000, digits: 8 })).toBe("94287082");
    expect(generateTotp(RFC_SECRET, { now: 59_000 })).toBe("287082");
    expect(generateTotp(RFC_SECRET, { now: 1_111_111_109_000, digits: 8 })).toBe("07081804");
  });

  it("generates base32 secrets and verifies within the clock-skew window", () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);

    const now = 1_770_000_000_000;
    const code = generateTotp(secret, { now });
    expect(verifyTotp(secret, code, { now })).toBe(true);
    expect(verifyTotp(secret, code, { now: now + 30_000 })).toBe(true);
    expect(verifyTotp(secret, code, { now: now - 30_000 })).toBe(true);
    expect(verifyTotp(secret, code, { now: now + 90_000 })).toBe(false);
    expect(verifyTotp(secret, "abcdef", { now })).toBe(false);
    expect(verifyTotp(secret, "000000", { now })).toBe(code === "000000");
    expect(totpUri({ secret, accountName: "elise@maison-orme.example" })).toContain(
      "otpauth://totp/Vif%3Aelise%40maison-orme.example",
    );
  });

  it("hashes passwords with Argon2id and verifies without storing plaintext", async () => {
    const hash = await hashPassword("correct horse battery staple");
    expect(hash.startsWith("$argon2id$")).toBe(true);
    expect(hash).not.toContain("correct horse");
    expect(await verifyPassword(hash, "correct horse battery staple")).toBe(true);
    expect(await verifyPassword(hash, "wrong password")).toBe(false);
    expect(await verifyPassword("not-a-hash", "anything")).toBe(false);
  });
});
