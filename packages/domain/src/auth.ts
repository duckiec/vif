import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { argon2id, argon2Verify } from "hash-wasm";
import { z } from "zod";
import { roles } from "./rbac.js";

/** Quebec-first locale values shared by API payloads. */
export const supportedLocales = ["fr-CA", "en-CA"] as const;
export type SupportedLocale = (typeof supportedLocales)[number];

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(buffer: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replaceAll("=", "").replaceAll(" ", "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) {
      throw new Error("Invalid base32 TOTP secret");
    }
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** Generates a 160-bit base32 TOTP secret (RFC 4226 recommended length). */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

/** RFC 6238 TOTP (SHA-1, 30 s step, 6 digits) compatible with authenticator apps. */
export function generateTotp(
  secret: string,
  options: { now?: number; stepSeconds?: number; digits?: number } = {},
): string {
  const now = options.now ?? Date.now();
  const stepSeconds = options.stepSeconds ?? 30;
  const digits = options.digits ?? 6;
  const counter = Math.floor(now / 1000 / stepSeconds);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));

  const digest = createHmac("sha1", base32Decode(secret)).update(counterBuffer).digest();
  const offset = (digest[digest.length - 1] ?? 0) & 0x0f;
  const binary =
    (((digest[offset] ?? 0) & 0x7f) << 24) |
    (((digest[offset + 1] ?? 0) & 0xff) << 16) |
    (((digest[offset + 2] ?? 0) & 0xff) << 8) |
    ((digest[offset + 3] ?? 0) & 0xff);
  return String(binary % 10 ** digits).padStart(digits, "0");
}

/** Verifies a 6-digit TOTP with a ±1 step window for clock skew. */
export function verifyTotp(
  secret: string,
  code: string,
  options: { now?: number; window?: number; stepSeconds?: number } = {},
): boolean {
  if (!/^\d{6}$/.test(code) || secret.length === 0) {
    return false;
  }
  const now = options.now ?? Date.now();
  const window = options.window ?? 1;
  const stepMs = (options.stepSeconds ?? 30) * 1000;
  const provided = Buffer.from(code, "utf8");

  for (let offset = -window; offset <= window; offset += 1) {
    const candidate = Buffer.from(generateTotp(secret, { now: now + offset * stepMs }), "utf8");
    if (candidate.length === provided.length && timingSafeEqual(candidate, provided)) {
      return true;
    }
  }
  return false;
}

/** otpauth:// URI used by authenticator apps when enrolling MFA. */
export function totpUri(options: { secret: string; accountName: string; issuer?: string }): string {
  const issuer = options.issuer ?? "Vif";
  const label = encodeURIComponent(`${issuer}:${options.accountName}`);
  const query = new URLSearchParams({
    secret: options.secret,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

export const argon2Options = {
  memorySize: 19_456,
  iterations: 2,
  parallelism: 1,
  hashLength: 32,
} as const;

/** Standard Argon2id PHC hash for staff passwords (AT-AUTH-14). */
export async function hashPassword(password: string): Promise<string> {
  return argon2id({
    password,
    salt: randomBytes(16),
    ...argon2Options,
    outputType: "encoded",
  });
}

/** Verifies a password against an Argon2id PHC hash; malformed hashes fail closed. */
export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2Verify({ password, hash });
  } catch {
    return false;
  }
}

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(10).max(256);
const locale = z.enum(supportedLocales);
const role = z.enum(roles);
const name = z.string().trim().min(1).max(120);

const blankToUndefined = (value: unknown): unknown =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

/** Lowercase login handle: 3-32 chars, starts alphanumeric, no `@`. */
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(32)
  .regex(
    /^[a-z0-9][a-z0-9._-]*$/,
    "Username must use letters, numbers, dots, hyphens, or underscores.",
  );

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

const optionalEmail = z.preprocess(blankToUndefined, email.optional());
const optionalUsername = z.preprocess(blankToUndefined, usernameSchema.optional());
const optionalPassword = z.preprocess(blankToUndefined, password.optional());

/**
 * Password login by username or email. Existing clients sending `{ email, password }`
 * stay compatible; username-first clients send `{ username, password }`.
 */
export const loginSchema = z
  .object({
    email: optionalEmail,
    username: optionalUsername,
    password: z.string().min(1).max(256),
  })
  .refine((value) => Boolean(value.email || value.username), {
    message: "Email or username is required.",
    path: ["username"],
  });
export type LoginInput = z.infer<typeof loginSchema>;

export const mfaVerifySchema = z.object({
  challengeToken: z.string().min(10),
  code: z.string().regex(/^\d{6}$/),
});
export type MfaVerifyInput = z.infer<typeof mfaVerifySchema>;

export const mfaEnableSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
});
export type MfaEnableInput = z.infer<typeof mfaEnableSchema>;

/** Invite a staff member by email, by username, or both; email delivery is optional. */
export const inviteCreateSchema = z
  .object({
    email: optionalEmail,
    username: optionalUsername,
    name,
    role,
    venueId: z.string().trim().min(1).max(80).optional(),
  })
  .refine((value) => Boolean(value.email || value.username), {
    message: "Email or username is required.",
    path: ["email"],
  });
export type InviteCreateInput = z.infer<typeof inviteCreateSchema>;

/** Accept an invite; identity fields must match the identifiers reserved on the invite. */
export const inviteAcceptSchema = z
  .object({
    token: z.string().min(10).max(500),
    email: optionalEmail,
    username: optionalUsername,
    name,
    password,
    locale: locale.default("fr-CA"),
  })
  .refine((value) => Boolean(value.email || value.username), {
    message: "Email or username is required.",
    path: ["username"],
  });
export type InviteAcceptInput = z.infer<typeof inviteAcceptSchema>;

/** First-run bootstrap input. Password is generated when omitted. */
export const bootstrapInputSchema = z.object({
  tenantName: z.string().trim().min(1).max(120),
  venueName: z.string().trim().min(1).max(120),
  ownerName: z.string().trim().min(1).max(120),
  username: usernameSchema,
  email: optionalEmail,
  password: optionalPassword,
  locale: locale.default("fr-CA"),
  timezone: z.string().trim().min(1).max(80).default("America/Toronto"),
});
export type BootstrapInput = z.input<typeof bootstrapInputSchema>;
export type BootstrapInputParsed = z.output<typeof bootstrapInputSchema>;

export const membershipRoleUpdateSchema = z.object({
  role,
});
export type MembershipRoleUpdateInput = z.infer<typeof membershipRoleUpdateSchema>;

export const venueUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  timezone: z.string().trim().min(1).max(80).optional(),
  taxProfile: z.record(z.string(), z.unknown()).optional(),
});
export type VenueUpdateInput = z.infer<typeof venueUpdateSchema>;

export const auditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
