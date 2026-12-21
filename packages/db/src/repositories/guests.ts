import { normalizeEmail, normalizeGuestName, normalizePhone } from "@vif/domain";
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
  createdAt: string;
  updatedAt: string;
}

export interface GuestSearchFilters {
  vip?: boolean;
  /** "any" or an allergen key (e.g. "crustaceans"). */
  allergy?: string;
  noShow?: boolean;
  lastVisitFrom?: string;
  lastVisitTo?: string;
  source?: string;
  tag?: string;
  offset?: number;
}

const LAST_VISIT_EXPRESSION = `coalesce(
  (select max(r.start_at) from reservation r
   where r.guest_id = g.id and r.status in ('completed', 'seated', 'no_show')),
  (select max(ts.opened_at) from table_session ts where ts.guest_id = g.id),
  to_timestamp(0)
)`;

/**
 * Ranked, accent/case-insensitive guest search across normalized name,
 * phone, and email (RLS-scoped). Uses the trigger-maintained normalized
 * columns from migration 0006 so 10k-guest lookups stay well under 300 ms.
 */
export async function searchGuests(
  client: PoolClient,
  query: string,
  limit = 50,
  filters: GuestSearchFilters = {},
): Promise<GuestSearchResult[]> {
  const raw = query.trim();
  const normalizedName = normalizeGuestName(raw);
  const normalizedEmail = normalizeEmail(raw);
  const normalizedPhone = normalizePhone(raw);
  const digits = raw.replace(/\D/g, "");
  const digitTerm = digits.length >= 3 && digits.length <= 15 ? digits : "";
  const rawLower = raw.toLowerCase();
  const emailLikeTerm = rawLower.includes("@") ? rawLower : "";
  const phoneExact = normalizedPhone ?? "";
  const emailExact = normalizedEmail ?? "";

  const conditions: string[] = [
    "g.deleted_at is null",
    "g.anonymized_at is null",
    "g.merged_into_id is null",
  ];
  const values: unknown[] = [];
  const param = (value: unknown): string => {
    values.push(value);
    return `$${values.length}`;
  };

  if (raw.length > 0) {
    if (!normalizedName && !phoneExact && !digitTerm && !emailExact && !emailLikeTerm) {
      return [];
    }
    const clauses: string[] = [];
    const nameParam = normalizedName ? param(normalizedName) : null;
    const phoneExactParam = phoneExact ? param(phoneExact) : null;
    const digitParam = digitTerm ? param(digitTerm) : null;
    const emailExactParam = emailExact ? param(emailExact) : null;
    const emailLikeParam = emailLikeTerm ? param(emailLikeTerm) : null;
    if (nameParam) {
      conditions.push(`g.name_normalized like '%' || ${nameParam} || '%'`);
    }
    if (phoneExactParam) {
      clauses.push(`g.phone_normalized = ${phoneExactParam}`);
    }
    if (digitParam) {
      clauses.push(`g.phone_normalized like '%' || ${digitParam}`);
    }
    if (emailExactParam) {
      clauses.push(`g.email_normalized = ${emailExactParam}`);
    }
    if (emailLikeParam) {
      clauses.push(`g.email_normalized like '%' || ${emailLikeParam} || '%'`);
    }
    if (clauses.length > 0) {
      // Search may match any contact field; the name condition is already in
      // AND because normalized names are the primary lookup. Combine contact
      // matches as an OR with the name match.
      if (nameParam) {
        conditions.pop();
        conditions.push(
          `(g.name_normalized like '%' || ${nameParam} || '%' or ${clauses.join(" or ")})`,
        );
      } else {
        conditions.push(`(${clauses.join(" or ")})`);
      }
    }
  }

  if (filters.vip !== undefined) {
    conditions.push(`g.vip = ${param(filters.vip)}::boolean`);
  }
  if (filters.noShow !== undefined) {
    conditions.push(filters.noShow ? "g.no_show_count > 0" : "g.no_show_count = 0");
  }
  if (filters.allergy) {
    if (filters.allergy === "any") {
      conditions.push("exists (select 1 from guest_allergy ga where ga.guest_id = g.id)");
    } else {
      const allergyKey = normalizeGuestName(filters.allergy);
      const allergyParam = param(allergyKey);
      conditions.push(
        `exists (select 1 from guest_allergy ga where ga.guest_id = g.id and (vif_normalize_guest_name(ga.allergen) = ${allergyParam} or lower(ga.allergen) = lower(${param(filters.allergy)})))`,
      );
    }
  }
  if (filters.tag) {
    const tagKey = normalizeGuestName(filters.tag);
    conditions.push(
      `exists (select 1 from guest_tag gt where gt.guest_id = g.id and vif_normalize_guest_name(gt.tag) = ${param(tagKey)})`,
    );
  }
  if (filters.source) {
    conditions.push(
      `exists (select 1 from reservation r where r.guest_id = g.id and r.source = ${param(filters.source)})`,
    );
  }
  if (filters.lastVisitFrom) {
    conditions.push(`${LAST_VISIT_EXPRESSION} >= ${param(filters.lastVisitFrom)}::date`);
  }
  if (filters.lastVisitTo) {
    conditions.push(
      `${LAST_VISIT_EXPRESSION} < (${param(filters.lastVisitTo)}::date + interval '1 day')`,
    );
  }

  // Ranking params must be appended after all filter params.
  const rankName = normalizedName ? param(normalizedName) : "";
  const rankPhone = phoneExact ? param(phoneExact) : "";
  const rankEmail = emailExact ? param(emailExact) : "";
  const rankDigits = digitTerm ? param(digitTerm) : "";
  const rankEmailLike = emailLikeTerm ? param(emailLikeTerm) : "";
  const rankParts: string[] = [];
  if (rankName) {
    rankParts.push(`when g.name_normalized = ${rankName} then 0`);
    rankParts.push(`when g.name_normalized like ${rankName} || '%' then 1`);
  }
  if (rankPhone) {
    rankParts.push(`when g.phone_normalized = ${rankPhone} then 0`);
  }
  if (rankEmail) {
    rankParts.push(`when g.email_normalized = ${rankEmail} then 0`);
  }
  if (rankDigits) {
    rankParts.push(`when g.phone_normalized like '%' || ${rankDigits} then 2`);
  }
  if (rankEmailLike) {
    rankParts.push(`when g.email_normalized like '%' || ${rankEmailLike} || '%' then 2`);
  }
  const rankExpression =
    rankParts.length > 0 ? `case ${rankParts.join(" ")} else 3 end` : "null::integer";

  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 500);
  const offset = Math.max(0, Math.trunc(filters.offset ?? 0));
  const limitParam = param(safeLimit);
  const offsetParam = param(offset);

  const result = await client.query<{
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    locale: string;
    vip: boolean;
    no_show_count: number;
    visits: number;
    notes: string | null;
    created_at: Date;
    updated_at: Date;
  }>(
    `select g.id, g.name, g.phone, g.email, g.locale, g.vip, g.no_show_count, g.visits,
            g.notes, g.created_at, g.updated_at
     from guest g
     where ${conditions.join(" and ")}
     order by ${rankExpression},
              g.vip desc,
              g.visits desc,
              g.name_normalized asc nulls last,
              g.id asc
     limit ${limitParam} offset ${offsetParam}`,
    values,
  );
  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    locale: row.locale,
    vip: row.vip,
    noShowCount: row.no_show_count,
    visits: row.visits,
    notes: row.notes,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  }));
}
