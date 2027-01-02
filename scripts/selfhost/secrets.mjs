import { randomBytes } from "node:crypto";
import { SECRET_MIN_LENGTH } from "./constants.mjs";

const PLACEHOLDER_SECRET_PATTERN =
  /(change[-_ ]?me|local[-_ ]?only|placeholder|replace[-_ ]?me|example[-_ ]?secret|dev[-_ ]?secret)/i;

/**
 * Mirrors `validateProductionSecret` from `packages/domain/src/security.ts`
 * so the CLI works without requiring a prior monorepo build.
 */
export function validateProductionSecret(value, minLength = SECRET_MIN_LENGTH) {
  if (typeof value !== "string" || value.trim().length === 0) {
    return "is required";
  }
  if (value.length < minLength) {
    return `must be at least ${minLength} characters`;
  }
  if (PLACEHOLDER_SECRET_PATTERN.test(value)) {
    return "must not use a development placeholder";
  }
  if (new Set(value).size < 8) {
    return "has insufficient character variety";
  }
  return null;
}

export function generateSecret(bytes = 36) {
  return randomBytes(bytes).toString("base64url");
}

export function generatePassword(bytes = 24) {
  return randomBytes(bytes).toString("base64url");
}

export function generateHubToken() {
  return `vif_hub_${randomBytes(32).toString("base64url")}`;
}

export function validateHubToken(token) {
  if (typeof token !== "string") {
    return "is invalid";
  }
  if (/\s/.test(token)) {
    return "must not contain whitespace or control characters";
  }
  for (const character of token) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 32 || code === 127) {
      return "must not contain whitespace or control characters";
    }
  }
  return validateProductionSecret(token, SECRET_MIN_LENGTH);
}
