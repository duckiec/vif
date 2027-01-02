import { randomBytes, randomUUID } from "node:crypto";
import { hashPassword } from "@vif/domain";
import type { Pool } from "pg";

export class AdminError extends Error {}

export interface ResetPasswordInput {
  /** Username or email of the account to recover. */
  identifier: string;
  /** Optional new password (min 10 chars); generated when omitted. */
  password?: string;
  /** Also disable MFA and clear the TOTP secret (lost authenticator recovery). */
  resetMfa?: boolean;
}

export interface ResetPasswordResult {
  userId: string;
  name: string;
  username: string | null;
  email: string | null;
  password: string | null;
  passwordGenerated: boolean;
  sessionsRevoked: number;
  mfaReset: boolean;
}

function generateRecoveryPassword(): string {
  return randomBytes(18).toString("base64url");
}

/**
 * Offline admin recovery: resets the password, clears lockout counters, revokes
 * all active sessions, optionally disables MFA, and writes an audit event.
 * Works with no email/SMTP configured.
 */
export async function resetPassword(
  pool: Pool,
  input: ResetPasswordInput,
): Promise<ResetPasswordResult> {
  const identifier = input.identifier.trim().toLowerCase();
  if (!identifier) {
    throw new AdminError("An account username or email is required.");
  }
  if (input.password !== undefined && (input.password.length < 10 || input.password.length > 256)) {
    throw new AdminError("Password must be between 10 and 256 characters.");
  }
  const generated = input.password === undefined;
  const password = input.password ?? generateRecoveryPassword();
  const passwordHash = await hashPassword(password);
  const resetMfa = Boolean(input.resetMfa);
  const client = await pool.connect();

  try {
    await client.query("begin");
    const userResult = identifier.includes("@")
      ? await client.query<{
          id: string;
          name: string;
          username: string | null;
          email: string | null;
        }>(`select id, name, username, email from app_user where email = $1 limit 1`, [identifier])
      : await client.query<{
          id: string;
          name: string;
          username: string | null;
          email: string | null;
        }>(`select id, name, username, email from app_user where username = $1 limit 1`, [
          identifier,
        ]);
    const user = userResult.rows[0];
    if (!user) {
      throw new AdminError(`No account found for "${input.identifier.trim()}".`);
    }

    await client.query(
      `update app_user
       set password_hash = $1,
           failed_login_attempts = 0,
           locked_until = null,
           mfa_enabled = case when $3 then false else mfa_enabled end,
           mfa_secret = case when $3 then null else mfa_secret end,
           updated_at = now()
       where id = $2`,
      [passwordHash, user.id, resetMfa],
    );
    const revoked = await client.query(
      `update auth_session set revoked_at = now()
       where user_id = $1 and revoked_at is null`,
      [user.id],
    );

    const membership = await client.query<{ tenant_id: string }>(
      `select tenant_id from membership
       where user_id = $1
       order by created_at asc, id asc
       limit 1`,
      [user.id],
    );
    const tenantId = membership.rows[0]?.tenant_id;
    if (tenantId) {
      await client.query(
        `insert into audit_event
           (id, tenant_id, actor_id, action, entity, entity_id, after, device)
         values ($1, $2, null, 'auth.password_reset', 'user', $3, $4::jsonb, 'cli')`,
        [
          `aud_${randomUUID()}`,
          tenantId,
          user.id,
          JSON.stringify({
            via: "cli",
            sessionsRevoked: revoked.rowCount ?? 0,
            mfaReset: resetMfa,
          }),
        ],
      );
    }
    await client.query("commit");

    return {
      userId: user.id,
      name: user.name,
      username: user.username,
      email: user.email,
      password: generated ? password : null,
      passwordGenerated: generated,
      sessionsRevoked: revoked.rowCount ?? 0,
      mfaReset: resetMfa,
    };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
