import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { type InviteCreateInput, type MembershipRoleUpdateInput, type Role } from "@vif/domain";
import { appendAudit } from "../audit/audit.js";
import { API_CONFIG } from "../config/config.module.js";
import { DatabaseService } from "../database/database.service.js";
import type { ApiConfig } from "../env.js";
import { ProblemException } from "../problem.js";
import type { Actor } from "./auth.types.js";
import { PolicyService } from "./policy.service.js";
import type { RequestMeta } from "./request-meta.js";

interface StaffRow {
  membership_id: string;
  user_id: string;
  name: string;
  email: string | null;
  username: string | null;
  role: Role;
  venue_id: string | null;
  venue_name: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface StaffMember {
  membershipId: string;
  userId: string;
  name: string;
  email: string | null;
  username: string | null;
  role: Role;
  venueId: string | null;
  venueName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreatedInvite {
  id: string;
  email: string | null;
  username: string | null;
  name: string;
  role: Role;
  venueId: string | null;
  expiresAt: string;
  token: string;
  invitePath: string;
}

function toStaffMember(row: StaffRow): StaffMember {
  return {
    membershipId: row.membership_id,
    userId: row.user_id,
    name: row.name,
    email: row.email,
    username: row.username,
    role: row.role,
    venueId: row.venue_id,
    venueName: row.venue_name,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

const STAFF_SELECT = `
  select m.id as membership_id, m.user_id, u.name, u.email, u.username, m.role, m.venue_id,
         v.name as venue_name, m.created_at, m.updated_at
  from membership m
  join app_user u on u.id = m.user_id
  left join venue v on v.id = m.venue_id
`;

@Injectable()
export class StaffService {
  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
  ) {}

  /** Lists staff memberships for the tenant (owner/manager only). */
  async listStaff(actor: Actor, tenantId: string, meta: RequestMeta): Promise<StaffMember[]> {
    await this.policies.assertTenant(actor, tenantId, meta);
    await this.policies.assert(actor, "invite_edit_staff", {}, meta);
    return this.database.withAppContext({ tenantId }, async (client) => {
      const result = await client.query<StaffRow>(
        `${STAFF_SELECT} where m.tenant_id = $1 order by u.name asc, v.name nulls first, m.id asc`,
        [tenantId],
      );
      return result.rows.map(toStaffMember);
    });
  }

  /** Creates a single-use invite link. Tenant always comes from the session/path, never the body. */
  async createInvite(
    actor: Actor,
    tenantId: string,
    input: InviteCreateInput,
    meta: RequestMeta,
  ): Promise<CreatedInvite> {
    await this.policies.assertTenant(actor, tenantId, meta);
    await this.policies.assert(actor, "invite_edit_staff", {}, meta);
    await this.policies.assertAssignable(actor, input.role, meta, { action: "staff.invite" });
    if (input.venueId) {
      await this.policies.assertVenueAccess(actor, input.venueId, meta);
    }

    const token = randomBytes(32).toString("base64url");
    const hash = createHash("sha256").update(token).digest("hex");
    const inviteId = `inv_${randomUUID()}`;
    const expiresAt = new Date(Date.now() + this.config.auth.inviteTtlHours * 60 * 60 * 1000);
    const venueId = input.venueId ?? null;
    const email = input.email ?? null;
    const username = input.username ?? null;

    await this.database.withAppContext({ tenantId }, async (client) => {
      const existingMember = await client.query<{ id: string }>(
        `select m.id from membership m
         join app_user u on u.id = m.user_id
         where m.tenant_id = $1
           and ((u.email is not null and u.email = $2)
             or (u.username is not null and u.username = $3))
         limit 1`,
        [tenantId, email, username],
      );
      if (existingMember.rows.length > 0) {
        throw new ProblemException("conflict", {
          detail: "This email or username already belongs to a staff member.",
        });
      }

      const pending = await client.query<{ id: string }>(
        `select id from invite
         where tenant_id = $1 and accepted_at is null and expires_at > now()
           and ((email is not null and email = $2)
             or (username is not null and username = $3))
         limit 1`,
        [tenantId, email, username],
      );
      if (pending.rows.length > 0) {
        throw new ProblemException("conflict", {
          detail: "An active invitation already exists for this email or username.",
        });
      }

      await client.query(
        `insert into invite
           (id, tenant_id, venue_id, email, username, name, role, token_hash, invited_by, expires_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          inviteId,
          tenantId,
          venueId,
          email,
          username,
          input.name,
          input.role,
          hash,
          actor.userId,
          expiresAt,
        ],
      );

      await appendAudit(client, {
        tenantId,
        venueId,
        actorId: actor.userId,
        action: "staff.invited",
        entity: "invite",
        entityId: inviteId,
        after: { email, username, name: input.name, role: input.role, venueId },
        meta,
      });
    });

    return {
      id: inviteId,
      email,
      username,
      name: input.name,
      role: input.role,
      venueId,
      expiresAt: expiresAt.toISOString(),
      token,
      invitePath: `/invite/${token}`,
    };
  }

  /** Changes a membership role; enforces owner-only grants and last-owner protection. */
  async updateRole(
    actor: Actor,
    tenantId: string,
    membershipId: string,
    input: MembershipRoleUpdateInput,
    meta: RequestMeta,
  ): Promise<StaffMember> {
    await this.policies.assertTenant(actor, tenantId, meta);
    await this.policies.assert(actor, "invite_edit_staff", {}, meta);

    const current = await this.database.withAppContext({ tenantId }, async (client) => {
      const result = await client.query<StaffRow>(
        `${STAFF_SELECT} where m.id = $1 and m.tenant_id = $2`,
        [membershipId, tenantId],
      );
      return result.rows[0] ?? null;
    });
    if (!current) {
      throw new ProblemException("not_found", { detail: "Staff member not found." });
    }

    await this.policies.assertAssignable(actor, current.role, meta, {
      action: "staff.role_change",
      membershipId,
      currentRole: current.role,
      role: input.role,
    });
    await this.policies.assertAssignable(actor, input.role, meta, {
      action: "staff.role_change",
      membershipId,
      currentRole: current.role,
      role: input.role,
    });

    if (current.role === input.role) {
      return toStaffMember(current);
    }

    return this.database.withAppContext({ tenantId }, async (client) => {
      if (current.role === "owner" && input.role !== "owner") {
        const owners = await client.query<{ count: number }>(
          `select count(*)::int as count from membership where tenant_id = $1 and role = 'owner'`,
          [tenantId],
        );
        if ((owners.rows[0]?.count ?? 0) <= 1) {
          throw new ProblemException("conflict", {
            detail: "The last owner cannot be demoted.",
          });
        }
      }

      await client.query(
        `update membership set role = $1, updated_at = now() where id = $2 and tenant_id = $3`,
        [input.role, membershipId, tenantId],
      );
      const updated = await client.query<StaffRow>(
        `${STAFF_SELECT} where m.id = $1 and m.tenant_id = $2`,
        [membershipId, tenantId],
      );
      await appendAudit(client, {
        tenantId,
        venueId: current.venue_id,
        actorId: actor.userId,
        action: "staff.role_changed",
        entity: "membership",
        entityId: membershipId,
        before: { role: current.role },
        after: { role: input.role },
        meta,
      });

      return toStaffMember(updated.rows[0] ?? current);
    });
  }
}
