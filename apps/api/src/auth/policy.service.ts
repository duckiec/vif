import { Inject, Injectable } from "@nestjs/common";
import {
  canAssignRole,
  hasPermission,
  type PermissionAction,
  type PermissionContext,
  type Role,
} from "@vif/domain";
import { appendAudit } from "../audit/audit.js";
import { DatabaseService } from "../database/database.service.js";
import { ProblemException } from "../problem.js";
import type { Actor } from "./auth.types.js";
import type { RequestMeta } from "./request-meta.js";

/**
 * Server-side authorization. Every tenant-scoped endpoint checks tenant/venue
 * access and the RBAC matrix here; denials return 403 and append `rbac.denied`
 * to the audit log (the insert is committed before the exception is thrown).
 */
@Injectable()
export class PolicyService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async assert(
    actor: Actor,
    action: PermissionAction,
    context: PermissionContext,
    meta: RequestMeta,
    details: Record<string, unknown> = {},
  ): Promise<void> {
    if (hasPermission(actor.roles, action, context)) {
      return;
    }
    await this.recordDenied(actor, { action, roles: actor.roles, ...details }, meta);
    throw new ProblemException("forbidden", {
      detail: `Your role cannot perform ${action}.`,
    });
  }

  async assertAssignable(
    actor: Actor,
    targetRole: Role,
    meta: RequestMeta,
    details: Record<string, unknown> = {},
  ): Promise<void> {
    if (canAssignRole(actor.roles, targetRole)) {
      return;
    }
    await this.recordDenied(
      actor,
      { ...details, action: "staff.role.assign", targetRole, roles: actor.roles },
      meta,
    );
    throw new ProblemException("forbidden", {
      detail: "Your role cannot assign or modify this role.",
    });
  }

  async assertTenant(actor: Actor, tenantId: string, meta: RequestMeta): Promise<void> {
    if (actor.tenantId === tenantId) {
      return;
    }
    await this.recordDenied(
      actor,
      { action: "tenant.access", requestedTenantId: tenantId, roles: actor.roles },
      meta,
    );
    throw new ProblemException("forbidden", {
      detail: "You do not have access to this tenant.",
    });
  }

  async assertVenueAccess(actor: Actor, venueId: string, meta: RequestMeta): Promise<void> {
    if (actor.venues.some((venue) => venue.id === venueId)) {
      return;
    }
    await this.recordDenied(actor, { action: "venue.access", venueId, roles: actor.roles }, meta);
    throw new ProblemException("forbidden", {
      detail: "You do not have access to this venue.",
    });
  }

  async recordDenied(
    actor: Actor,
    after: Record<string, unknown>,
    meta: RequestMeta,
  ): Promise<void> {
    try {
      await this.database.withAppContext({ tenantId: actor.tenantId }, (client) =>
        appendAudit(client, {
          tenantId: actor.tenantId,
          actorId: actor.userId,
          action: "rbac.denied",
          entity: "permission",
          after,
          meta,
        }),
      );
    } catch {
      // Authorization decisions must not fail open or hide the 403 behind an audit error.
    }
  }
}
