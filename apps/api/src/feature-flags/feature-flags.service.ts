import { Inject, Injectable } from "@nestjs/common";
import { DatabaseService } from "../database/database.service.js";

interface FeatureFlagRow {
  key: string;
  enabled: boolean;
  rules: { venues?: Record<string, boolean> } | null;
}

export type EvaluatedFlags = Record<string, boolean>;

/**
 * Evaluates tenant-scoped feature flags (BR-A-05). A flag's `enabled` value is
 * the default; `rules.venues[venueId]` overrides it for one venue. All reads run
 * through the tenant-scoped RLS transaction, so flags never cross tenants.
 */
@Injectable()
export class FeatureFlagsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async evaluate(tenantId: string, venueId?: string | null): Promise<EvaluatedFlags> {
    return this.database.withAppContext({ tenantId }, async (client) => {
      const result = await client.query<FeatureFlagRow>(
        "select key, enabled, rules from feature_flag order by key asc",
      );
      const flags: EvaluatedFlags = {};
      for (const row of result.rows) {
        const venueOverride =
          venueId && row.rules?.venues && typeof row.rules.venues[venueId] === "boolean"
            ? row.rules.venues[venueId]
            : undefined;
        flags[row.key] = venueOverride ?? row.enabled;
      }
      return flags;
    });
  }

  async isEnabled(key: string, tenantId: string, venueId?: string | null): Promise<boolean> {
    const flags = await this.evaluate(tenantId, venueId);
    return flags[key] === true;
  }
}
