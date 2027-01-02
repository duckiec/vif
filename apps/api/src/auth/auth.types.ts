import type { PermissionAction, Role, SupportedLocale } from "@vif/domain";
import { permissionActions, permissionCell } from "@vif/domain";
import type { FastifyRequest } from "fastify";

export interface ActorMembership {
  id: string;
  venueId: string | null;
  role: Role;
}

export interface ActorVenue {
  id: string;
  name: string;
  timezone: string;
  roles: Role[];
  /** True when the venue evaluates the `training_mode` feature flag. */
  training: boolean;
}

export interface ActorTenant {
  id: string;
  name: string;
  plan: string;
}

/** Authenticated principal resolved fresh from Postgres on every request. */
export interface Actor {
  userId: string;
  tenantId: string;
  sessionId: string;
  email: string | null;
  username: string | null;
  name: string;
  locale: SupportedLocale;
  mfaEnabled: boolean;
  roles: Role[];
  memberships: ActorMembership[];
  venues: ActorVenue[];
  tenant: ActorTenant;
  expiresAt: string;
}

export interface AuthenticatedRequest extends FastifyRequest {
  actor?: Actor;
}

export function permissionsForRoles(roles: ReadonlyArray<Role>): PermissionAction[] {
  return permissionActions.filter((action) =>
    roles.some((role) => permissionCell(role, action) !== "deny"),
  );
}

export interface MeResponse {
  user: {
    id: string;
    email: string | null;
    username: string | null;
    name: string;
    locale: SupportedLocale;
    mfaEnabled: boolean;
  };
  tenant: ActorTenant;
  memberships: Array<{
    id: string;
    venueId: string | null;
    venueName: string | null;
    role: Role;
  }>;
  venues: ActorVenue[];
  roles: Role[];
  permissions: PermissionAction[];
}

export function toMe(actor: Actor): MeResponse {
  const venueNames = new Map(actor.venues.map((venue) => [venue.id, venue.name]));
  return {
    user: {
      id: actor.userId,
      email: actor.email,
      username: actor.username,
      name: actor.name,
      locale: actor.locale,
      mfaEnabled: actor.mfaEnabled,
    },
    tenant: actor.tenant,
    memberships: actor.memberships.map((membership) => ({
      id: membership.id,
      venueId: membership.venueId,
      venueName: membership.venueId ? (venueNames.get(membership.venueId) ?? null) : null,
      role: membership.role,
    })),
    venues: actor.venues,
    roles: actor.roles,
    permissions: permissionsForRoles(actor.roles),
  };
}
