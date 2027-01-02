import { randomBytes, randomUUID } from "node:crypto";
import {
  type BootstrapInput,
  bootstrapInputSchema,
  hashPassword,
  type SupportedLocale,
} from "@vif/domain";
import type { Pool } from "pg";

export class BootstrapError extends Error {}

export interface BootstrapResult {
  tenantId: string;
  tenantName: string;
  venueId: string;
  venueName: string;
  venueSlug: string;
  ownerId: string;
  ownerName: string;
  username: string;
  email: string | null;
  /** Present only when generated (or supplied) for one-time console output. */
  password: string | null;
  passwordGenerated: boolean;
  locale: SupportedLocale;
  timezone: string;
}

export function generateInitialPassword(): string {
  return randomBytes(18).toString("base64url");
}

export function slugifyVenueName(value: string): string {
  const slug = value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "venue";
}

/**
 * First-run bootstrap: creates the first tenant, venue, and owner account in a
 * single transaction. Username is required; email is optional and no SMTP or
 * external identity provider is involved. Refuses to run on a non-empty DB.
 */
export async function bootstrapFirstRun(
  pool: Pool,
  rawInput: BootstrapInput,
): Promise<BootstrapResult> {
  const input = bootstrapInputSchema.parse(rawInput);
  const passwordGenerated = input.password === undefined;
  const password = input.password ?? generateInitialPassword();
  const passwordHash = await hashPassword(password);
  const tenantId = `ten_${randomUUID()}`;
  const venueId = `ven_${randomUUID()}`;
  const ownerId = `usr_${randomUUID()}`;
  const membershipId = `mem_${randomUUID()}`;
  const auditId = `aud_${randomUUID()}`;
  const venueSlug = slugifyVenueName(input.venueName);
  const email = input.email ?? null;

  const client = await pool.connect();
  try {
    await client.query("begin");
    const existing = await client.query<{ count: number }>(
      "select count(*)::int as count from tenant",
    );
    if ((existing.rows[0]?.count ?? 0) > 0) {
      throw new BootstrapError(
        "Vif is already initialized. Use an owner invite or `pnpm admin reset-password --identifier <username-or-email>` for recovery.",
      );
    }

    await client.query(
      `insert into tenant (id, name, plan, data_region) values ($1, $2, 'pilot', 'ca-central-1')`,
      [tenantId, input.tenantName],
    );
    await client.query(
      `insert into venue (id, tenant_id, name, slug, timezone, currency, tax_profile)
       values ($1, $2, $3, $4, $5, 'CAD', '{"gstRate":5,"qstRate":9.975,"tipsPreTax":true}'::jsonb)`,
      [venueId, tenantId, input.venueName, venueSlug, input.timezone],
    );
    await client.query(
      `insert into app_user (id, email, username, name, password_hash, mfa_enabled, locale)
       values ($1, $2, $3, $4, $5, false, $6)`,
      [ownerId, email, input.username, input.ownerName, passwordHash, input.locale],
    );
    await client.query(
      `insert into membership (id, user_id, tenant_id, venue_id, role)
       values ($1, $2, $3, null, 'owner')`,
      [membershipId, ownerId, tenantId],
    );
    await client.query(
      `insert into audit_event
         (id, tenant_id, venue_id, actor_id, action, entity, entity_id, after, device)
       values ($1, $2, $3, $4, 'auth.bootstrap', 'tenant', $2, $5::jsonb, 'cli')`,
      [auditId, tenantId, venueId, ownerId, JSON.stringify({ venueId, username: input.username })],
    );
    await client.query("commit");

    return {
      tenantId,
      tenantName: input.tenantName,
      venueId,
      venueName: input.venueName,
      venueSlug,
      ownerId,
      ownerName: input.ownerName,
      username: input.username,
      email,
      password: passwordGenerated ? password : null,
      passwordGenerated,
      locale: input.locale,
      timezone: input.timezone,
    };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
