import type { PoolClient } from "pg";
import { SessionAlreadyOpenError } from "./errors.js";

export interface OpenTableSessionInput {
  id: string;
  tenantId: string;
  venueId: string;
  tableId: string;
  covers: number;
  guestId?: string | null;
  serverId?: string | null;
  openedAt?: Date;
}

export interface TableSessionRecord {
  id: string;
  tenantId: string;
  venueId: string;
  tableId: string;
  guestId: string | null;
  covers: number;
  serverId: string | null;
  status: string;
  openedAt: Date;
  closedAt: Date | null;
}

interface SessionRow {
  id: string;
  tenant_id: string;
  venue_id: string;
  table_id: string;
  guest_id: string | null;
  covers: number;
  server_id: string | null;
  status: string;
  opened_at: Date;
  closed_at: Date | null;
}

function mapSession(row: SessionRow): TableSessionRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    venueId: row.venue_id,
    tableId: row.table_id,
    guestId: row.guest_id,
    covers: row.covers,
    serverId: row.server_id,
    status: row.status,
    openedAt: row.opened_at,
    closedAt: row.closed_at,
  };
}

/**
 * Opens a seating. The partial unique index `table_session_one_open_per_table_idx`
 * enforces invariant 1 (at most one open session per table): a second open
 * session surfaces as `SessionAlreadyOpenError`, even under concurrency.
 */
export async function openTableSession(
  client: PoolClient,
  input: OpenTableSessionInput,
): Promise<TableSessionRecord> {
  try {
    const result = await client.query<SessionRow>(
      `insert into table_session
         (id, tenant_id, venue_id, table_id, guest_id, covers, server_id, status, opened_at)
       values ($1, $2, $3, $4, $5, $6, $7, 'open', coalesce($8, now()))
       returning id, tenant_id, venue_id, table_id, guest_id, covers, server_id, status, opened_at, closed_at`,
      [
        input.id,
        input.tenantId,
        input.venueId,
        input.tableId,
        input.guestId ?? null,
        input.covers,
        input.serverId ?? null,
        input.openedAt ?? null,
      ],
    );
    return mapSession(result.rows[0] as SessionRow);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505" &&
      (!("constraint" in error) || error.constraint === "table_session_one_open_per_table_idx")
    ) {
      throw new SessionAlreadyOpenError(input.tableId);
    }
    throw error;
  }
}

/** Closes an open session and marks its table dirty by default. */
export async function closeTableSession(
  client: PoolClient,
  sessionId: string,
  options: { closedAt?: Date; tableStatus?: string } = {},
): Promise<TableSessionRecord | null> {
  const result = await client.query<SessionRow>(
    `update table_session
     set status = 'closed', closed_at = coalesce($2, now())
     where id = $1 and status = 'open'
     returning id, tenant_id, venue_id, table_id, guest_id, covers, server_id, status, opened_at, closed_at`,
    [sessionId, options.closedAt ?? null],
  );
  const row = result.rows[0];
  if (!row) {
    return null;
  }
  const tableStatus = options.tableStatus ?? "dirty";
  if (tableStatus) {
    await client.query(`update "table" set status = $1, updated_at = now() where id = $2`, [
      tableStatus,
      row.table_id,
    ]);
  }
  return mapSession(row);
}

export async function listOpenSessions(
  client: PoolClient,
  venueId: string,
): Promise<TableSessionRecord[]> {
  const result = await client.query<SessionRow>(
    `select id, tenant_id, venue_id, table_id, guest_id, covers, server_id, status, opened_at, closed_at
     from table_session where venue_id = $1 and status = 'open' order by opened_at`,
    [venueId],
  );
  return result.rows.map(mapSession);
}
