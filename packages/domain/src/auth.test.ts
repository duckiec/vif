import { describe, expect, it } from "vitest";
import {
  bootstrapInputSchema,
  generateTotp,
  generateTotpSecret,
  hashPassword,
  inviteAcceptSchema,
  inviteCreateSchema,
  loginSchema,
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

  it("validates username-first login, optional email invites, and bootstrap identity", () => {
    expect(loginSchema.parse({ email: " Owner@Test.Example ", password: "secret" })).toMatchObject({
      email: "owner@test.example",
    });
    expect(loginSchema.parse({ username: " Camille ", password: "secret" })).toMatchObject({
      username: "camille",
    });
    expect(loginSchema.safeParse({ password: "secret" }).success).toBe(false);
    expect(loginSchema.safeParse({ username: "bad name!", password: "secret" }).success).toBe(
      false,
    );
    expect(loginSchema.safeParse({ email: "not-an-email", password: "secret" }).success).toBe(
      false,
    );

    expect(
      inviteCreateSchema.parse({ username: "New.Host", name: "New Host", role: "host" }),
    ).toMatchObject({ username: "new.host", role: "host" });
    expect(
      inviteCreateSchema.parse({ email: "New.Host@Test.Example", name: "New", role: "host" }),
    ).toMatchObject({ email: "new.host@test.example" });
    expect(inviteCreateSchema.safeParse({ name: "No Identity", role: "host" }).success).toBe(false);

    expect(
      inviteAcceptSchema.safeParse({
        token: "invite-token-123456",
        username: "New.Host",
        name: "New Host",
        password: "long-enough-password",
      }).success,
    ).toBe(true);
    expect(
      inviteAcceptSchema.safeParse({
        token: "invite-token-123456",
        name: "No Identity",
        password: "long-enough-password",
      }).success,
    ).toBe(false);

    const boot = bootstrapInputSchema.parse({
      tenantName: " Bistro ",
      venueName: " Salle ",
      ownerName: " Owner ",
      username: "Owner.One",
      email: "",
    });
    expect(boot).toMatchObject({
      tenantName: "Bistro",
      venueName: "Salle",
      ownerName: "Owner",
      username: "owner.one",
      locale: "fr-CA",
      timezone: "America/Toronto",
    });
    expect(boot.email).toBeUndefined();
    expect(boot.password).toBeUndefined();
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
