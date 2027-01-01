import { isTrainingEnabledForVenue, type TrainingModeFlagRow } from "@vif/domain";
import type { PoolClient } from "pg";

/** Reads the tenant `training_mode` flag under RLS and evaluates it for one venue. */
export async function isVenueTraining(client: PoolClient, venueId: string): Promise<boolean> {
  const result = await client.query<TrainingModeFlagRow>(
    `select enabled, rules from feature_flag where key = 'training_mode' limit 1`,
  );
  return isTrainingEnabledForVenue(result.rows[0] ?? null, venueId);
}
