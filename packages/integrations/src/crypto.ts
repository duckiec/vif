import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export class IntegrationSecretError extends Error {
  constructor(message = "Integration secret could not be decrypted.") {
    super(message);
    this.name = "IntegrationSecretError";
  }
}

const KEY_VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

function deriveKey(secret: string): Buffer {
  if (!secret || secret.length < 16) {
    throw new IntegrationSecretError("Integration encryption key must be at least 16 characters.");
  }
  return createHash("sha256").update(secret, "utf8").digest();
}

/**
 * Encrypts JSON-serializable secret material (OAuth tokens) with AES-256-GCM.
 * The returned value is safe to persist; the encryption key never leaves the
 * server process. Format: `v1.<iv b64url>.<tag b64url>.<ciphertext b64url>`.
 */
export function encryptIntegrationSecret(plaintext: string, secret: string): string {
  const key = deriveKey(secret);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    KEY_VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function decryptIntegrationSecret(ciphertext: string, secret: string): string {
  const parts = ciphertext.split(".");
  if (parts.length !== 4 || parts[0] !== KEY_VERSION) {
    throw new IntegrationSecretError();
  }
  const [, ivPart, tagPart, dataPart] = parts;
  if (!ivPart || !tagPart || !dataPart) {
    throw new IntegrationSecretError();
  }
  try {
    const key = deriveKey(secret);
    const iv = Buffer.from(ivPart, "base64url");
    const tag = Buffer.from(tagPart, "base64url");
    const data = Buffer.from(dataPart, "base64url");
    if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
      throw new IntegrationSecretError();
    }
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    throw new IntegrationSecretError();
  }
}
