import { createHmac, timingSafeEqual } from "node:crypto";
import type { Role } from "@vif/domain";

export interface SessionTokenPayload {
  typ: "session";
  /** User id. */
  sub: string;
  /** Tenant id. */
  tid: string;
  /** Server-side session id (revocation handle). */
  sid: string;
  /** Roles at issue time (informational; permissions reload from Postgres per request). */
  roles: Role[];
  /** Accessible venue ids at issue time (informational). */
  vid: string[];
  iat: number;
  exp: number;
}

export interface MfaChallengePayload {
  typ: "mfa";
  sub: string;
  jti: string;
  iat: number;
  exp: number;
}

/**
 * Short-lived Socket.IO handshake ticket minted from an authenticated session.
 * It references the same server-side session id, so logout/revocation still
 * invalidates it; no venue or role claims are trusted from the token itself.
 */
export interface RealtimeTokenPayload {
  typ: "realtime";
  sub: string;
  tid: string;
  sid: string;
  iat: number;
  exp: number;
}

export type TokenPayload = SessionTokenPayload | MfaChallengePayload | RealtimeTokenPayload;

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function sign(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export function signJwt(payload: TokenPayload, secret: string): string {
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64url(JSON.stringify(payload));
  const signature = sign(`${header}.${body}`, secret);
  return `${header}.${body}.${signature}`;
}

/**
 * Verifies an HS256 JWT (signature, algorithm, expiry). Returns null for any
 * malformed, tampered, or expired token; callers turn that into a generic 401.
 */
export function verifyJwt(
  token: string,
  secret: string,
  nowMs: number = Date.now(),
): TokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }
  const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];
  if (!headerPart || !payloadPart || !signaturePart) {
    return null;
  }

  let header: unknown;
  let payload: unknown;
  try {
    header = JSON.parse(Buffer.from(headerPart, "base64url").toString("utf8"));
    payload = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (
    typeof header !== "object" ||
    header === null ||
    (header as { alg?: unknown }).alg !== "HS256"
  ) {
    return null;
  }
  if (typeof payload !== "object" || payload === null) {
    return null;
  }

  const expected = Buffer.from(sign(`${headerPart}.${payloadPart}`, secret), "utf8");
  const provided = Buffer.from(signaturePart, "utf8");
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    return null;
  }

  const record = payload as Record<string, unknown>;
  const typ = record.typ;
  const sub = record.sub;
  const iat = record.iat;
  const exp = record.exp;
  if (
    (typ !== "session" && typ !== "mfa" && typ !== "realtime") ||
    typeof sub !== "string" ||
    typeof iat !== "number" ||
    typeof exp !== "number"
  ) {
    return null;
  }
  if (exp * 1000 <= nowMs) {
    return null;
  }

  if (typ === "realtime") {
    if (typeof record.tid !== "string" || typeof record.sid !== "string") {
      return null;
    }
    return { typ, sub, tid: record.tid, sid: record.sid, iat, exp };
  }

  if (typ === "session") {
    if (typeof record.tid !== "string" || typeof record.sid !== "string") {
      return null;
    }
    return {
      typ,
      sub,
      tid: record.tid,
      sid: record.sid,
      roles: Array.isArray(record.roles) ? (record.roles as Role[]) : [],
      vid: Array.isArray(record.vid) ? (record.vid as string[]) : [],
      iat,
      exp,
    };
  }

  if (typeof record.jti !== "string") {
    return null;
  }
  return { typ, sub, jti: record.jti, iat, exp };
}
