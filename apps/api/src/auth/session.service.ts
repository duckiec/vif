import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { setAppContext } from "@vif/db";
import {
  isTrainingEnabledForVenue,
  type Role,
  type SupportedLocale,
  type TrainingModeFlagRow,
} from "@vif/domain";
import type { PoolClient } from "pg";
import { appendAudit } from "../audit/audit.js";
import { API_CONFIG } from "../config/config.module.js";
import { DatabaseService } from "../database/database.service.js";
import type { ApiConfig } from "../env.js";
import { ProblemException } from "../problem.js";
import {
  type Actor,
  type ActorMembership,
  type ActorTenant,
  type ActorVenue,
  type MeResponse,
  toMe,
} from "./auth.types.js";
import { type SessionTokenPayload, signJwt, verifyJwt } from "./jwt.js";
import type { RequestMeta } from "./request-meta.js";

export const REALTIME_TICKET_TTL_SECONDS = 120;

export interface SessionUser {
  id: string;
  email: string | null;
  username: string | null;
  name: string;
  locale: SupportedLocale;
  mfaEnabled: boolean;
}

export interface AccessData {
  tenant: ActorTenant;
  memberships: ActorMembership[];
  venues: ActorVenue[];
  roles: Role[];
}

export type SessionResponse = MeResponse & {
  token: string;
  expiresAt: string;
};

interface MembershipRow {
  id: string;
  venue_id: string | null;
  role: Role;
}

interface VenueRow {
  id: string;
  name: string;
  timezone: string;
}

function unique<T>(values: ReadonlyArray<T>): T[] {
  return [...new Set(values)];
}

@Injectable()
export class SessionService {
  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(DatabaseService) private readonly database: DatabaseService,
  ) {}

  /**
   * Loads memberships/venues for a user inside the current tenant-scoped
   * transaction. Venue roles merge tenant-wide memberships with venue grants.
   */
  async loadAccess(
    client: PoolClient,
    userId: string,
    tenantId: string,
  ): Promise<AccessData | null> {
    const membershipResult = await client.query<MembershipRow>(
      `select id, venue_id, role from membership
       where user_id = $1 and tenant_id = $2
       order by created_at asc, id asc`,
      [userId, tenantId],
    );
    if (membershipResult.rows.length === 0) {
      return null;
    }

    const tenantResult = await client.query<ActorTenant>(
      `select id, name, plan from tenant where id = $1`,
      [tenantId],
    );
    const tenant = tenantResult.rows[0];
    if (!tenant) {
      return null;
    }

    const venueResult = await client.query<VenueRow>(
      `select id, name, timezone from venue order by created_at asc, id asc`,
    );
    const trainingFlagResult = await client.query<TrainingModeFlagRow>(
      `select enabled, rules from feature_flag where key = 'training_mode' limit 1`,
    );
    const trainingFlag = trainingFlagResult.rows[0] ?? null;

    const memberships: ActorMembership[] = membershipResult.rows.map((row) => ({
      id: row.id,
      venueId: row.venue_id,
      role: row.role,
    }));
    const tenantWideRoles = unique(
      memberships.filter((m) => m.venueId === null).map((m) => m.role),
    );

    const venues: ActorVenue[] = [];
    for (const venue of venueResult.rows) {
      const venueRoles = unique([
        ...tenantWideRoles,
        ...memberships.filter((m) => m.venueId === venue.id).map((m) => m.role),
      ]);
      if (venueRoles.length > 0) {
        venues.push({
          id: venue.id,
          name: venue.name,
          timezone: venue.timezone,
          roles: venueRoles,
          training: isTrainingEnabledForVenue(trainingFlag, venue.id),
        });
      }
    }

    return {
      tenant,
      memberships,
      venues,
      roles: unique(memberships.map((m) => m.role)),
    };
  }

  /** Creates a server-side session row, signs the JWT, and audits `auth.login`. */
  async issueSession(
    client: PoolClient,
    user: SessionUser,
    tenantId: string,
    meta: RequestMeta,
    method: "password" | "mfa" | "invite",
  ): Promise<SessionResponse> {
    const access = await this.loadAccess(client, user.id, tenantId);
    if (!access) {
      throw new ProblemException("forbidden", {
        detail: "No active membership for this account.",
      });
    }

    const now = Date.now();
    const expiresAt = new Date(now + this.config.auth.sessionTtlSeconds * 1000);
    const sessionId = `ses_${randomUUID()}`;
    await client.query(
      `insert into auth_session (id, user_id, tenant_id, expires_at, ip, device)
       values ($1, $2, $3, $4, $5, $6)`,
      [sessionId, user.id, tenantId, expiresAt, meta.ip, meta.device],
    );

    const payload: SessionTokenPayload = {
      typ: "session",
      sub: user.id,
      tid: tenantId,
      sid: sessionId,
      roles: access.roles,
      vid: access.venues.map((venue) => venue.id),
      iat: Math.floor(now / 1000),
      exp: Math.floor(expiresAt.getTime() / 1000),
    };
    const token = signJwt(payload, this.config.auth.jwtSecret);

    await appendAudit(client, {
      tenantId,
      actorId: user.id,
      action: "auth.login",
      entity: "session",
      entityId: sessionId,
      after: { method, tenantId },
      meta,
    });

    const actor: Actor = {
      userId: user.id,
      tenantId,
      sessionId,
      email: user.email,
      username: user.username,
      name: user.name,
      locale: user.locale,
      mfaEnabled: user.mfaEnabled,
      roles: access.roles,
      memberships: access.memberships,
      venues: access.venues,
      tenant: access.tenant,
      expiresAt: expiresAt.toISOString(),
    };

    return { token, expiresAt: expiresAt.toISOString(), ...toMe(actor) };
  }

  /**
   * Resolves a session JWT to an Actor by re-reading the session, user, and
   * memberships from Postgres. Revocation and role changes take effect on the
   * very next request.
   */
  async resolveActor(token: string): Promise<Actor | null> {
    const payload = verifyJwt(token, this.config.auth.jwtSecret);
    if (payload?.typ !== "session") {
      return null;
    }
    return this.resolveActorForSession(payload);
  }

  /**
   * Resolves a Socket.IO handshake credential: either a short-lived realtime
   * ticket minted by `POST /v1/auth/realtime-token` or a normal session JWT.
   * Both reference a server-side `auth_session`, so revocation still applies.
   */
  async resolveRealtimeActor(token: string): Promise<Actor | null> {
    const payload = verifyJwt(token, this.config.auth.jwtSecret);
    if (payload?.typ !== "session" && payload?.typ !== "realtime") {
      return null;
    }
    return this.resolveActorForSession(payload);
  }

  /** Mints a short-lived handshake ticket bound to the actor's current session. */
  issueRealtimeTicket(
    actor: Actor,
    ttlSeconds: number = REALTIME_TICKET_TTL_SECONDS,
  ): { token: string; expiresAt: string } {
    const now = Date.now();
    const expiresAt = new Date(now + Math.max(1, ttlSeconds) * 1000);
    const token = signJwt(
      {
        typ: "realtime",
        sub: actor.userId,
        tid: actor.tenantId,
        sid: actor.sessionId,
        iat: Math.floor(now / 1000),
        exp: Math.floor(expiresAt.getTime() / 1000),
      },
      this.config.auth.jwtSecret,
    );
    return { token, expiresAt: expiresAt.toISOString() };
  }

  private resolveActorForSession(payload: {
    sub: string;
    tid: string;
    sid: string;
  }): Promise<Actor | null> {
    return this.database.withAppContext(
      { tenantId: payload.tid, userId: payload.sub },
      async (client) => {
        const sessionResult = await client.query<{
          user_id: string;
          tenant_id: string;
          expires_at: Date;
          revoked_at: Date | null;
        }>(`select user_id, tenant_id, expires_at, revoked_at from auth_session where id = $1`, [
          payload.sid,
        ]);
        const session = sessionResult.rows[0];
        if (
          !session ||
          session.user_id !== payload.sub ||
          session.tenant_id !== payload.tid ||
          session.revoked_at !== null ||
          new Date(session.expires_at).getTime() <= Date.now()
        ) {
          return null;
        }

        const userResult = await client.query<{
          id: string;
          email: string | null;
          username: string | null;
          name: string;
          locale: SupportedLocale;
          mfa_enabled: boolean;
        }>(`select id, email, username, name, locale, mfa_enabled from app_user where id = $1`, [
          payload.sub,
        ]);
        const user = userResult.rows[0];
        if (!user) {
          return null;
        }

        const access = await this.loadAccess(client, user.id, payload.tid);
        if (!access) {
          return null;
        }

        return {
          userId: user.id,
          tenantId: payload.tid,
          sessionId: payload.sid,
          email: user.email,
          username: user.username,
          name: user.name,
          locale: user.locale,
          mfaEnabled: user.mfa_enabled,
          roles: access.roles,
          memberships: access.memberships,
          venues: access.venues,
          tenant: access.tenant,
          expiresAt: new Date(session.expires_at).toISOString(),
        };
      },
    );
  }

  /** Revokes the current session and audits `auth.logout`. */
  async revokeSession(actor: Actor, meta: RequestMeta): Promise<void> {
    await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const result = await client.query<{ id: string }>(
          `update auth_session set revoked_at = now()
           where id = $1 and user_id = $2 and tenant_id = $3 and revoked_at is null
           returning id`,
          [actor.sessionId, actor.userId, actor.tenantId],
        );
        if (result.rows.length > 0) {
          await appendAudit(client, {
            tenantId: actor.tenantId,
            actorId: actor.userId,
            action: "auth.logout",
            entity: "session",
            entityId: actor.sessionId,
            meta,
          });
        }
      },
    );
  }

  /** Switches the transaction's RLS context to a tenant after login lookup. */
  async enterTenant(client: PoolClient, tenantId: string): Promise<void> {
    await setAppContext(client, { tenantId });
  }
}
