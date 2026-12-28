import { createHash } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { DatabaseService } from "../database/database.service.js";

export interface PosAvailabilityPush {
  tenantId: string;
  venueId: string;
  batchId: string;
  action: "mark" | "restore";
  scope: "item" | "ingredient";
  ingredientKey: string | null;
  itemIds: ReadonlyArray<string>;
  reason: string;
}

export type PosPushResult =
  { ok: true; externalRef: string; acknowledgedAt: string } | { ok: false; error: string };

/**
 * STEP-018 POS sync hook. Pushes availability for a single 86 batch to the
 * venue's connected POS sandbox (Lightspeed placeholder) and returns an
 * acknowledgement reference. The real Lightspeed adapter lands in STEP-022;
 * tests simulate outages by disconnecting the integration connection or
 * marking its sandbox credentials as failing.
 */
@Injectable()
export class PosSandboxService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async pushAvailability(input: PosAvailabilityPush): Promise<PosPushResult> {
    return this.database.withAppContext({ tenantId: input.tenantId }, async (client) => {
      const connection = await client.query<{
        id: string;
        status: string;
        credentials_ref: string | null;
      }>(
        `select id, status, credentials_ref
         from integration_connection
         where venue_id = $1 and provider = 'lightspeed'
         order by created_at asc
         limit 1`,
        [input.venueId],
      );
      const row = connection.rows[0];
      if (!row) {
        return { ok: false, error: "pos_not_connected" };
      }
      if (row.status !== "connected") {
        return { ok: false, error: `pos_${row.status}` };
      }
      const credentialRef = (row.credentials_ref ?? "").toLowerCase();
      if (credentialRef.includes("fail") || credentialRef.includes("simulate_failure")) {
        return { ok: false, error: "pos_rejected" };
      }

      const digest = createHash("sha256")
        .update(
          [
            input.venueId,
            input.batchId,
            input.action,
            input.scope,
            input.ingredientKey ?? "",
            [...input.itemIds].sort().join(","),
          ].join("|"),
        )
        .digest("hex")
        .slice(0, 16);
      const externalRef = `ls_sbx_${digest}`;
      const acknowledgedAt = new Date().toISOString();
      await client.query(
        `update integration_connection
         set last_sync_at = now(), updated_at = now()
         where id = $1`,
        [row.id],
      );
      return { ok: true, externalRef, acknowledgedAt };
    });
  }
}
