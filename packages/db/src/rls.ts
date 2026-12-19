import type { Pool, PoolClient } from "pg";

/**
 * Session-local values consumed by Row-Level Security policies.
 * `tenantId` scopes every tenant table; `userId` lets a user read their own
 * memberships during login; `inviteTokenHash` permits reading exactly one
 * invite row during public acceptance.
 */
export interface AppContext {
  tenantId?: string;
  userId?: string;
  inviteTokenHash?: string;
}

export async function setAppContext(client: PoolClient, context: AppContext): Promise<void> {
  if (context.tenantId !== undefined) {
    await client.query("select set_config('app.tenant_id', $1, true)", [context.tenantId]);
  }
  if (context.userId !== undefined) {
    await client.query("select set_config('app.user_id', $1, true)", [context.userId]);
  }
  if (context.inviteTokenHash !== undefined) {
    await client.query("select set_config('app.invite_token_hash', $1, true)", [
      context.inviteTokenHash,
    ]);
  }
}

/**
 * Runs callback inside a transaction as the non-owner `vif_app` role so RLS is
 * always enforced (the migration owner/superuser bypasses RLS). Context values
 * are transaction-local and reset automatically on COMMIT/ROLLBACK.
 */
export async function withAppTransaction<T>(
  pool: Pool,
  context: AppContext,
  callback: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("set local role vif_app");
    await setAppContext(client, context);
    const result = await callback(client);
    await client.query("commit");
    return result;
  } catch (error) {
    try {
      await client.query("rollback");
    } catch {
      // Preserve the original error when the connection is already broken.
    }
    throw error;
  } finally {
    client.release();
  }
}
