import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { setAppContext } from "@vif/db";
import {
  generateTotpSecret,
  hashPassword,
  type InviteAcceptInput,
  type LoginInput,
  type MfaVerifyInput,
  type SupportedLocale,
  totpUri,
  verifyPassword,
  verifyTotp,
} from "@vif/domain";
import { appendAudit } from "../audit/audit.js";
import { API_CONFIG } from "../config/config.module.js";
import { DatabaseService } from "../database/database.service.js";
import type { ApiConfig } from "../env.js";
import { ProblemException } from "../problem.js";
import type { Actor } from "./auth.types.js";
import { type MfaChallengePayload, signJwt, verifyJwt } from "./jwt.js";
import type { RequestMeta } from "./request-meta.js";
import { type SessionResponse, SessionService } from "./session.service.js";

interface UserRow {
  id: string;
  email: string | null;
  username: string | null;
  name: string;
  password_hash: string;
  mfa_enabled: boolean;
  mfa_secret: string | null;
  locale: SupportedLocale;
  failed_login_attempts: number;
  locked_until: Date | null;
}

interface InviteRow {
  id: string;
  tenant_id: string;
  venue_id: string | null;
  email: string | null;
  username: string | null;
  name: string;
  role: Actor["roles"][number];
  expires_at: Date;
  accepted_at: Date | null;
}

export type LoginResult =
  | { mfaRequired: true; challengeToken: string; expiresAt: string }
  | ({ mfaRequired: false } & SessionResponse);

export type MfaVerifyResult = { mfaRequired: false } & SessionResponse;

export interface InvitePreview {
  email: string | null;
  username: string | null;
  name: string;
  role: Actor["roles"][number];
  venueName: string | null;
  tenantName: string;
  expiresAt: string;
}

const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 15 * 60;
const MAX_MFA_ATTEMPTS = 5;

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

@Injectable()
export class AuthService {
  private readonly unknownAttempts = new Map<
    string,
    { count: number; lockedUntil: number | null }
  >();
  private readonly mfaFailures = new Map<string, number>();
  private readonly usedChallenges = new Set<string>();
  private dummyHash: Promise<string> | undefined;

  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(SessionService) private readonly sessions: SessionService,
  ) {}

  private get dummyPasswordHash(): Promise<string> {
    this.dummyHash ??= hashPassword("vif-unknown-account-timing-equalizer");
    return this.dummyHash;
  }

  private async findUserByLogin(
    input: Pick<LoginInput, "email" | "username">,
  ): Promise<UserRow | null> {
    const column = input.username ? "username" : "email";
    const value = input.username ?? input.email;
    if (!value) {
      return null;
    }
    return this.database.withAppContext({}, async (client) => {
      const result = await client.query<UserRow>(
        `select id, email, username, name, password_hash, mfa_enabled, mfa_secret, locale,
                failed_login_attempts, locked_until
         from app_user where ${column} = $1 limit 1`,
        [value],
      );
      return result.rows[0] ?? null;
    });
  }

  private async findUserById(id: string): Promise<UserRow | null> {
    return this.database.withAppContext({}, async (client) => {
      const result = await client.query<UserRow>(
        `select id, email, username, name, password_hash, mfa_enabled, mfa_secret, locale,
                failed_login_attempts, locked_until
         from app_user where id = $1 limit 1`,
        [id],
      );
      return result.rows[0] ?? null;
    });
  }

  private lockedProblem(retryAfterSeconds: number): ProblemException {
    return new ProblemException("account_locked", {
      detail: "Too many sign-in attempts. Try again later.",
      headers: { "retry-after": String(Math.max(1, retryAfterSeconds)) },
    });
  }

  private invalidCredentials(): ProblemException {
    return new ProblemException("unauthorized", { detail: "Invalid credentials." });
  }

  private checkUnknownLock(key: string, now: number): number | null {
    const entry = this.unknownAttempts.get(key);
    if (!entry) {
      return null;
    }
    if (entry.lockedUntil !== null) {
      if (entry.lockedUntil > now) {
        return Math.ceil((entry.lockedUntil - now) / 1000);
      }
      this.unknownAttempts.delete(key);
    }
    return null;
  }

  private recordUnknownFailure(key: string, now: number): number | null {
    const previous = this.unknownAttempts.get(key);
    const count = (previous && previous.lockedUntil === null ? previous.count : 0) + 1;
    if (count >= MAX_LOGIN_ATTEMPTS) {
      const lockedUntil = now + LOCKOUT_SECONDS * 1000;
      this.unknownAttempts.set(key, { count, lockedUntil });
      return LOCKOUT_SECONDS;
    }
    this.unknownAttempts.set(key, { count, lockedUntil: null });
    return null;
  }

  /** Password login. MFA-enabled accounts receive a short-lived challenge, never a session. */
  async login(input: LoginInput, meta: RequestMeta): Promise<LoginResult> {
    const now = Date.now();
    const user = await this.findUserByLogin(input);

    if (!user) {
      // Equalize timing with a real Argon2id verification so unknown identifiers
      // are indistinguishable from wrong passwords (no account enumeration).
      await verifyPassword(await this.dummyPasswordHash, input.password);
      const key = tokenHash(input.username ? `username:${input.username}` : `email:${input.email}`);
      const remaining = this.checkUnknownLock(key, now);
      if (remaining !== null) {
        throw this.lockedProblem(remaining);
      }
      const lockedFor = this.recordUnknownFailure(key, now);
      if (lockedFor !== null) {
        throw this.lockedProblem(lockedFor);
      }
      throw this.invalidCredentials();
    }

    const lockedUntil = user.locked_until ? new Date(user.locked_until) : null;
    if (lockedUntil && lockedUntil.getTime() > now) {
      throw this.lockedProblem(Math.ceil((lockedUntil.getTime() - now) / 1000));
    }
    const previousAttempts =
      lockedUntil && lockedUntil.getTime() <= now ? 0 : user.failed_login_attempts;

    const passwordValid = await verifyPassword(user.password_hash, input.password);
    if (!passwordValid) {
      const attempts = previousAttempts + 1;
      const nextLock =
        attempts >= MAX_LOGIN_ATTEMPTS ? new Date(now + LOCKOUT_SECONDS * 1000) : null;
      await this.database.withAppContext({}, async (client) => {
        await client.query(
          `update app_user
           set failed_login_attempts = $1, locked_until = $2, updated_at = now()
           where id = $3`,
          [attempts, nextLock, user.id],
        );
      });
      if (nextLock) {
        throw this.lockedProblem(LOCKOUT_SECONDS);
      }
      throw this.invalidCredentials();
    }

    return this.database.withAppContext({}, async (client) => {
      await setAppContext(client, { userId: user.id });
      await client.query(
        `update app_user
         set failed_login_attempts = 0, locked_until = null, updated_at = now()
         where id = $1`,
        [user.id],
      );

      const membership = await client.query<{ tenant_id: string }>(
        `select tenant_id from membership
         where user_id = $1
         order by created_at asc, id asc
         limit 1`,
        [user.id],
      );
      const tenantId = membership.rows[0]?.tenant_id;
      if (!tenantId) {
        throw new ProblemException("forbidden", {
          detail: "No active membership for this account.",
        });
      }
      await setAppContext(client, { tenantId });

      if (user.mfa_enabled) {
        if (!user.mfa_secret) {
          throw new ProblemException("unauthorized", {
            detail: "Two-step verification is unavailable.",
          });
        }
        const expiresAt = new Date(now + this.config.auth.mfaChallengeTtlSeconds * 1000);
        const payload: MfaChallengePayload = {
          typ: "mfa",
          sub: user.id,
          jti: randomUUID(),
          iat: Math.floor(now / 1000),
          exp: Math.floor(expiresAt.getTime() / 1000),
        };
        return {
          mfaRequired: true as const,
          challengeToken: signJwt(payload, this.config.auth.jwtSecret),
          expiresAt: expiresAt.toISOString(),
        };
      }

      const session = await this.sessions.issueSession(
        client,
        {
          id: user.id,
          email: user.email,
          username: user.username,
          name: user.name,
          locale: user.locale,
          mfaEnabled: false,
        },
        tenantId,
        meta,
        "password",
      );
      return { mfaRequired: false as const, ...session };
    });
  }

  /** Verifies a 6-digit TOTP against a login challenge and only then creates a session. */
  async verifyMfa(input: MfaVerifyInput, meta: RequestMeta): Promise<MfaVerifyResult> {
    const payload = verifyJwt(input.challengeToken, this.config.auth.jwtSecret);
    if (
      payload?.typ !== "mfa" ||
      this.usedChallenges.has(payload.jti) ||
      (this.mfaFailures.get(payload.jti) ?? 0) >= MAX_MFA_ATTEMPTS
    ) {
      throw new ProblemException("unauthorized", {
        detail: "Verification session is invalid or expired.",
      });
    }

    const user = await this.findUserById(payload.sub);
    if (!user?.mfa_enabled || !user.mfa_secret) {
      throw new ProblemException("unauthorized", {
        detail: "Verification session is invalid or expired.",
      });
    }

    if (!verifyTotp(user.mfa_secret, input.code)) {
      this.mfaFailures.set(payload.jti, (this.mfaFailures.get(payload.jti) ?? 0) + 1);
      throw new ProblemException("unauthorized", { detail: "Invalid verification code." });
    }
    this.usedChallenges.add(payload.jti);
    this.mfaFailures.delete(payload.jti);
    if (this.usedChallenges.size > 1000) {
      this.usedChallenges.clear();
    }

    return this.database.withAppContext({}, async (client) => {
      await setAppContext(client, { userId: user.id });
      const membership = await client.query<{ tenant_id: string }>(
        `select tenant_id from membership
         where user_id = $1
         order by created_at asc, id asc
         limit 1`,
        [user.id],
      );
      const tenantId = membership.rows[0]?.tenant_id;
      if (!tenantId) {
        throw new ProblemException("forbidden", {
          detail: "No active membership for this account.",
        });
      }
      await setAppContext(client, { tenantId });
      const session = await this.sessions.issueSession(
        client,
        {
          id: user.id,
          email: user.email,
          username: user.username,
          name: user.name,
          locale: user.locale,
          mfaEnabled: true,
        },
        tenantId,
        meta,
        "mfa",
      );
      return { mfaRequired: false as const, ...session };
    });
  }

  async setupMfa(actor: Actor): Promise<{ secret: string; uri: string }> {
    if (actor.mfaEnabled) {
      throw new ProblemException("conflict", {
        detail: "Two-step verification is already enabled.",
      });
    }
    const secret = generateTotpSecret();
    await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        await client.query(
          `update app_user set mfa_secret = $1, updated_at = now() where id = $2`,
          [secret, actor.userId],
        );
      },
    );
    return {
      secret,
      uri: totpUri({ secret, accountName: actor.email ?? actor.username ?? actor.userId }),
    };
  }

  async enableMfa(actor: Actor, code: string, meta: RequestMeta): Promise<{ mfaEnabled: true }> {
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const result = await client.query<{ mfa_secret: string | null }>(
          `select mfa_secret from app_user where id = $1`,
          [actor.userId],
        );
        const secret = result.rows[0]?.mfa_secret;
        if (!secret) {
          throw new ProblemException("conflict", {
            detail: "Start two-step verification setup first.",
          });
        }
        if (!verifyTotp(secret, code)) {
          throw new ProblemException("unauthorized", { detail: "Invalid verification code." });
        }
        await client.query(
          `update app_user set mfa_enabled = true, updated_at = now() where id = $1`,
          [actor.userId],
        );
        await appendAudit(client, {
          tenantId: actor.tenantId,
          actorId: actor.userId,
          action: "auth.mfa_enabled",
          entity: "user",
          entityId: actor.userId,
          meta,
        });
        return { mfaEnabled: true as const };
      },
    );
  }

  async logout(actor: Actor, meta: RequestMeta): Promise<void> {
    await this.sessions.revokeSession(actor, meta);
  }

  /** Short-lived Socket.IO handshake ticket for the current session. */
  issueRealtimeTicket(actor: Actor): { token: string; expiresAt: string } {
    return this.sessions.issueRealtimeTicket(actor);
  }

  /** Public preview of an invite token; single-use and expiry are enforced here. */
  async previewInvite(token: string): Promise<InvitePreview> {
    const hash = tokenHash(token);
    return this.database.withAppContext({ inviteTokenHash: hash }, async (client) => {
      const result = await client.query<InviteRow>(
        `select id, tenant_id, venue_id, email, username, name, role, expires_at, accepted_at
         from invite where token_hash = $1`,
        [hash],
      );
      const invite = result.rows[0];
      if (!invite) {
        throw new ProblemException("not_found", { detail: "Invitation not found." });
      }
      await setAppContext(client, { tenantId: invite.tenant_id });

      if (invite.accepted_at) {
        throw new ProblemException("invite_used", {
          detail: "This invitation has already been accepted.",
        });
      }
      if (new Date(invite.expires_at).getTime() <= Date.now()) {
        throw new ProblemException("invite_expired", {
          detail: "This invitation has expired.",
        });
      }

      const tenantResult = await client.query<{ name: string }>(
        `select name from tenant where id = $1`,
        [invite.tenant_id],
      );
      let venueName: string | null = null;
      if (invite.venue_id) {
        const venueResult = await client.query<{ name: string }>(
          `select name from venue where id = $1`,
          [invite.venue_id],
        );
        venueName = venueResult.rows[0]?.name ?? null;
      }

      return {
        email: invite.email,
        username: invite.username,
        name: invite.name,
        role: invite.role,
        venueName,
        tenantName: tenantResult.rows[0]?.name ?? "",
        expiresAt: new Date(invite.expires_at).toISOString(),
      };
    });
  }

  /**
   * Accepts a single-use invite: creates the account, applies the role via a
   * membership, marks the invite accepted, and issues a first session.
   */
  async acceptInvite(input: InviteAcceptInput, meta: RequestMeta): Promise<SessionResponse> {
    const hash = tokenHash(input.token);

    // Cheap pre-check before hashing the password so invalid tokens cannot be
    // used to burn CPU on Argon2id.
    await this.database.withAppContext({ inviteTokenHash: hash }, async (client) => {
      const result = await client.query<InviteRow>(
        `select id, tenant_id, venue_id, email, username, name, role, expires_at, accepted_at
         from invite where token_hash = $1`,
        [hash],
      );
      const invite = result.rows[0];
      if (!invite) {
        throw new ProblemException("not_found", { detail: "Invitation not found." });
      }
      if (invite.accepted_at) {
        throw new ProblemException("invite_used", {
          detail: "This invitation has already been accepted.",
        });
      }
      if (new Date(invite.expires_at).getTime() <= Date.now()) {
        throw new ProblemException("invite_expired", { detail: "This invitation has expired." });
      }
    });

    const passwordHash = await hashPassword(input.password);

    return this.database.withAppContext({ inviteTokenHash: hash }, async (client) => {
      const initial = await client.query<InviteRow>(
        `select id, tenant_id, venue_id, email, username, name, role, expires_at, accepted_at
         from invite where token_hash = $1`,
        [hash],
      );
      const found = initial.rows[0];
      if (!found) {
        throw new ProblemException("not_found", { detail: "Invitation not found." });
      }
      await setAppContext(client, { tenantId: found.tenant_id });
      const locked = await client.query<InviteRow>(
        `select id, tenant_id, venue_id, email, username, name, role, expires_at, accepted_at
         from invite where id = $1 for update`,
        [found.id],
      );
      const invite = locked.rows[0];
      if (!invite) {
        throw new ProblemException("not_found", { detail: "Invitation not found." });
      }
      if (invite.accepted_at) {
        throw new ProblemException("invite_used", {
          detail: "This invitation has already been accepted.",
        });
      }
      if (new Date(invite.expires_at).getTime() <= Date.now()) {
        throw new ProblemException("invite_expired", { detail: "This invitation has expired." });
      }
      if (invite.email && invite.email !== input.email) {
        throw new ProblemException("forbidden", {
          detail: "This invitation was issued for a different email address.",
        });
      }
      if (invite.username && invite.username !== input.username) {
        throw new ProblemException("forbidden", {
          detail: "This invitation was issued for a different username.",
        });
      }
      const accountEmail = input.email ?? invite.email ?? null;
      const accountUsername = input.username ?? invite.username ?? null;

      if (accountEmail) {
        const existingEmail = await client.query<{ id: string }>(
          `select id from app_user where email = $1 limit 1`,
          [accountEmail],
        );
        if (existingEmail.rows.length > 0) {
          throw new ProblemException("conflict", {
            detail: "An account with this email already exists.",
          });
        }
      }
      if (accountUsername) {
        const existingUsername = await client.query<{ id: string }>(
          `select id from app_user where username = $1 limit 1`,
          [accountUsername],
        );
        if (existingUsername.rows.length > 0) {
          throw new ProblemException("conflict", {
            detail: "An account with this username already exists.",
          });
        }
      }

      const userId = `usr_${randomUUID()}`;
      await client.query(
        `insert into app_user (id, email, username, name, password_hash, mfa_enabled, locale)
         values ($1, $2, $3, $4, $5, false, $6)`,
        [userId, accountEmail, accountUsername, input.name, passwordHash, input.locale],
      );
      const membershipId = `mem_${randomUUID()}`;
      await client.query(
        `insert into membership (id, user_id, tenant_id, venue_id, role)
         values ($1, $2, $3, $4, $5)`,
        [membershipId, userId, invite.tenant_id, invite.venue_id, invite.role],
      );

      const accepted = await client.query<{ id: string }>(
        `update invite set accepted_at = now(), accepted_by = $1
         where id = $2 and accepted_at is null
         returning id`,
        [userId, invite.id],
      );
      if (accepted.rows.length === 0) {
        throw new ProblemException("invite_used", {
          detail: "This invitation has already been accepted.",
        });
      }

      await appendAudit(client, {
        tenantId: invite.tenant_id,
        venueId: invite.venue_id,
        actorId: userId,
        action: "staff.invite_accepted",
        entity: "invite",
        entityId: invite.id,
        after: { userId, role: invite.role, venueId: invite.venue_id },
        meta,
      });

      return this.sessions.issueSession(
        client,
        {
          id: userId,
          email: accountEmail,
          username: accountUsername,
          name: input.name,
          locale: input.locale,
          mfaEnabled: false,
        },
        invite.tenant_id,
        meta,
        "invite",
      );
    });
  }
}
