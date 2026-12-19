import { Inject, Injectable } from "@nestjs/common";
import type { VenueUpdateInput } from "@vif/domain";
import { appendAudit } from "../audit/audit.js";
import { DatabaseService } from "../database/database.service.js";
import { ProblemException } from "../problem.js";
import type { Actor } from "./auth.types.js";
import { PolicyService } from "./policy.service.js";
import type { RequestMeta } from "./request-meta.js";

interface VenueRow {
  id: string;
  tenant_id: string;
  name: string;
  timezone: string;
  currency: string;
  tax_profile: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

export interface VenueDetail {
  id: string;
  tenantId: string;
  name: string;
  timezone: string;
  currency: string;
  taxProfile: Record<string, unknown>;
  roles: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  tenantId: string;
  venueId: string | null;
  actorId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ip: string | null;
  device: string | null;
  traceId: string | null;
  createdAt: string;
}

interface AuditRow {
  id: string;
  tenant_id: string;
  venue_id: string | null;
  actor_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ip: string | null;
  device: string | null;
  trace_id: string | null;
  created_at: Date;
}

function toVenueDetail(row: VenueRow, roles: string[]): VenueDetail {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    name: row.name,
    timezone: row.timezone,
    currency: row.currency,
    taxProfile: row.tax_profile,
    roles,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

@Injectable()
export class VenuesService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
  ) {}

  /** Lists venues the actor can access within the actor's tenant. */
  async listVenues(actor: Actor, tenantId: string, meta: RequestMeta): Promise<VenueDetail[]> {
    await this.policies.assertTenant(actor, tenantId, meta);
    return this.database.withAppContext({ tenantId }, async (client) => {
      const result = await client.query<VenueRow>(
        `select id, tenant_id, name, timezone, currency, tax_profile, created_at, updated_at
         from venue order by created_at asc, id asc`,
      );
      return result.rows
        .map((row) => {
          const access = actor.venues.find((venue) => venue.id === row.id);
          return access ? toVenueDetail(row, access.roles) : null;
        })
        .filter((venue): venue is VenueDetail => venue !== null);
    });
  }

  async getVenue(actor: Actor, venueId: string, meta: RequestMeta): Promise<VenueDetail> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    const roles = actor.venues.find((venue) => venue.id === venueId)?.roles ?? [];
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const result = await client.query<VenueRow>(
        `select id, tenant_id, name, timezone, currency, tax_profile, created_at, updated_at
         from venue where id = $1`,
        [venueId],
      );
      const row = result.rows[0];
      if (!row) {
        throw new ProblemException("not_found", { detail: "Venue not found." });
      }
      return toVenueDetail(row, roles);
    });
  }

  /** Updates whitelisted venue settings and audits before/after state. */
  async updateVenue(
    actor: Actor,
    venueId: string,
    input: VenueUpdateInput,
    meta: RequestMeta,
  ): Promise<VenueDetail> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "edit_venue_settings", {}, meta, { venueId });
    const roles = actor.venues.find((venue) => venue.id === venueId)?.roles ?? [];

    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const currentResult = await client.query<VenueRow>(
        `select id, tenant_id, name, timezone, currency, tax_profile, created_at, updated_at
         from venue where id = $1`,
        [venueId],
      );
      const current = currentResult.rows[0];
      if (!current) {
        throw new ProblemException("not_found", { detail: "Venue not found." });
      }

      const nextName = input.name ?? current.name;
      const nextTimezone = input.timezone ?? current.timezone;
      const nextTaxProfile = input.taxProfile ?? current.tax_profile;

      if (!input.name && !input.timezone && !input.taxProfile) {
        return toVenueDetail(current, roles);
      }

      const updatedResult = await client.query<VenueRow>(
        `update venue
         set name = $1, timezone = $2, tax_profile = $3::jsonb, updated_at = now()
         where id = $4
         returning id, tenant_id, name, timezone, currency, tax_profile, created_at, updated_at`,
        [nextName, nextTimezone, JSON.stringify(nextTaxProfile), venueId],
      );
      const updated = updatedResult.rows[0];
      if (!updated) {
        throw new ProblemException("not_found", { detail: "Venue not found." });
      }

      await appendAudit(client, {
        tenantId: actor.tenantId,
        venueId,
        actorId: actor.userId,
        action: "venue.updated",
        entity: "venue",
        entityId: venueId,
        before: {
          name: current.name,
          timezone: current.timezone,
          taxProfile: current.tax_profile,
        },
        after: { name: nextName, timezone: nextTimezone, taxProfile: nextTaxProfile },
        meta,
      });

      return toVenueDetail(updated, roles);
    });
  }

  /** Returns the tenant's audit trail (venue-scoped + tenant-level events). */
  async listAudit(
    actor: Actor,
    venueId: string,
    limit: number,
    meta: RequestMeta,
  ): Promise<AuditLogEntry[]> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "view_audit_log", { readOnly: true }, meta, { venueId });

    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const result = await client.query<AuditRow>(
        `select a.id, a.tenant_id, a.venue_id, a.actor_id, u.name as actor_name, u.email as actor_email,
                a.action, a.entity, a.entity_id, a.before, a.after, a.ip, a.device, a.trace_id, a.created_at
         from audit_event a
         left join app_user u on u.id = a.actor_id
         where a.venue_id = $1 or a.venue_id is null
         order by a.created_at desc, a.id desc
         limit $2`,
        [venueId, limit],
      );
      return result.rows.map((row) => ({
        id: row.id,
        tenantId: row.tenant_id,
        venueId: row.venue_id,
        actorId: row.actor_id,
        actorName: row.actor_name,
        actorEmail: row.actor_email,
        action: row.action,
        entity: row.entity,
        entityId: row.entity_id,
        before: row.before,
        after: row.after,
        ip: row.ip,
        device: row.device,
        traceId: row.trace_id,
        createdAt: new Date(row.created_at).toISOString(),
      }));
    });
  }
}
