import type { PoolClient } from "pg";

export interface GuestSearchResult {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  locale: string;
  vip: boolean;
  noShowCount: number;
  visits: number;
  notes: string | null;
}

/** Case-insensitive guest search across name, phone, and email (RLS-scoped). */
export async function searchGuests(
  client: PoolClient,
  query: string,
  limit = 50,
): Promise<GuestSearchResult[]> {
  const pattern = `%${query.trim()}%`;
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 200);
  const result = await client.query<GuestSearchResult>(
    `select id, name, phone, email, locale, vip, no_show_count as "noShowCount",
            visits, notes
     from guest
     where deleted_at is null
       and ($1 = '%%' or name ilike $1 or coalesce(phone, '') ilike $1 or coalesce(email, '') ilike $1)
     order by vip desc, name asc
     limit $2`,
    [pattern, safeLimit],
  );
  return result.rows;
}
