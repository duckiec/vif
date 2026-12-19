import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import type { RequestMeta } from "../auth/request-meta.js";

export interface AuditInput {
  tenantId: string;
  venueId?: string | null;
  actorId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  meta?: RequestMeta;
}

/**
 * Appends an audit row inside the caller's `vif_app` transaction. The
 * `audit_event` table grants INSERT/SELECT only, so rows are append-only.
 */
export async function appendAudit(client: PoolClient, input: AuditInput): Promise<void> {
  await client.query(
    `insert into audit_event
       (id, tenant_id, venue_id, actor_id, action, entity, entity_id, before, after, ip, device, trace_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11, $12)`,
    [
      `aud_${randomUUID()}`,
      input.tenantId,
      input.venueId ?? null,
      input.actorId ?? null,
      input.action,
      input.entity,
      input.entityId ?? null,
      input.before ? JSON.stringify(input.before) : null,
      input.after ? JSON.stringify(input.after) : null,
      input.meta?.ip ?? null,
      input.meta?.device ?? null,
      input.meta?.traceId ?? null,
    ],
  );
}
