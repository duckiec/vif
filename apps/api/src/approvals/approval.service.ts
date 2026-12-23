import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { verifyPassword } from "@vif/domain";
import type { PoolClient } from "pg";
import { appendAudit } from "../audit/audit.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { DatabaseService } from "../database/database.service.js";
import { ProblemException } from "../problem.js";
import {
  APPROVAL_FAILURE_WINDOW_MS,
  APPROVAL_MAX_FAILURES,
  APPROVAL_TTL_MS,
  type CreateApprovalInput,
  type CreateApprovalResult,
} from "./approvals.js";

interface CandidateRow {
  id: string;
  name: string;
  role: string;
  approval_pin_hash: string;
}

interface FailureEntry {
  count: number;
  resetAt: number;
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

/**
 * Manager field approvals. PINs are verified against the hashed
 * `app_user.approval_pin_hash` of an owner/manager scoped to the venue;
 * plaintext PINs never leave the request and approvals expire after 10
 * minutes (single-use, consumed by the action they authorise).
 */
@Injectable()
export class ApprovalsService {
  private readonly failures = new Map<string, FailureEntry>();

  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
  ) {}

  private checkThrottle(key: string): void {
    const entry = this.failures.get(key);
    if (!entry) {
      return;
    }
    if (Date.now() >= entry.resetAt) {
      this.failures.delete(key);
      return;
    }
    if (entry.count >= APPROVAL_MAX_FAILURES) {
      throw new ProblemException("rate_limited", {
        detail: "Too many manager PIN attempts. Try again in a few minutes.",
        errors: [
          {
            field: "pin",
            code: "pin_locked",
            message: "Too many manager PIN attempts.",
          },
        ],
        headers: {
          "retry-after": String(Math.max(1, Math.ceil((entry.resetAt - Date.now()) / 1000))),
        },
      });
    }
  }

  private recordFailure(key: string): void {
    const now = Date.now();
    const existing = this.failures.get(key);
    if (!existing || now >= existing.resetAt) {
      this.failures.set(key, { count: 1, resetAt: now + APPROVAL_FAILURE_WINDOW_MS });
      return;
    }
    existing.count += 1;
  }

  async createApproval(
    actor: Actor,
    venueId: string,
    input: CreateApprovalInput,
    meta: RequestMeta,
  ): Promise<CreateApprovalResult> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "take_order_send_to_kitchen", {}, meta, { venueId });
    const throttleKey = `${actor.userId}:${venueId}`;
    this.checkThrottle(throttleKey);

    const expiresAt = new Date(Date.now() + APPROVAL_TTL_MS);
    const approvalId = newId("apr");

    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const candidates = await client.query<CandidateRow>(
          `select distinct on (u.id) u.id, u.name, m.role, u.approval_pin_hash
           from app_user u
           join membership m on m.user_id = u.id
           where m.tenant_id = $1
             and (m.venue_id is null or m.venue_id = $2)
             and m.role in ('owner', 'manager')
             and u.approval_pin_hash is not null
           order by u.id, case m.role when 'owner' then 0 else 1 end, u.name asc`,
          [actor.tenantId, venueId],
        );
        let approver: CandidateRow | null = null;
        for (const candidate of candidates.rows) {
          if (await verifyPassword(candidate.approval_pin_hash, input.pin)) {
            approver = candidate;
            break;
          }
        }
        if (!approver) {
          return null;
        }
        await client.query(
          `insert into approval
             (id, tenant_id, venue_id, purpose, requested_by, approved_by, reason, metadata, expires_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
          [
            approvalId,
            actor.tenantId,
            venueId,
            input.purpose,
            actor.userId,
            approver.id,
            input.reason ?? null,
            JSON.stringify(input.metadata ?? {}),
            expiresAt,
          ],
        );
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: approver.id,
          action: "approval.granted",
          entity: "approval",
          entityId: approvalId,
          after: {
            approvalId,
            purpose: input.purpose,
            approverId: approver.id,
            approverName: approver.name,
            approverRole: approver.role,
            requestedBy: actor.userId,
            reason: input.reason ?? null,
            metadata: input.metadata ?? {},
            expiresAt: expiresAt.toISOString(),
          },
          meta,
        });
        return {
          approvalId,
          purpose: input.purpose,
          approverId: approver.id,
          approverName: approver.name,
          approverRole: approver.role,
          expiresAt: expiresAt.toISOString(),
        } satisfies CreateApprovalResult;
      },
    );

    if (!result) {
      this.recordFailure(throttleKey);
      await this.auditRejectedPin(actor, venueId, input.purpose, meta);
      throw new ProblemException("forbidden", {
        detail: "Manager PIN was not recognized.",
        errors: [{ field: "pin", code: "invalid_pin", message: "Manager PIN was not recognized." }],
      });
    }

    this.failures.delete(throttleKey);
    return result;
  }

  private async auditRejectedPin(
    actor: Actor,
    venueId: string,
    purpose: string,
    meta: RequestMeta,
  ): Promise<void> {
    try {
      await this.database.withAppContext(
        { tenantId: actor.tenantId, userId: actor.userId },
        (client: PoolClient) =>
          appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "approval.pin_rejected",
            entity: "approval",
            after: { purpose, requestedBy: actor.userId },
            meta,
          }),
      );
    } catch {
      // Rejected PINs still fail closed if the audit write is unavailable.
    }
  }
}
