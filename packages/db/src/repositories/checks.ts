import type { PoolClient } from "pg";
import { CheckAlreadyClosedError, CheckNotFoundError, PaymentBalanceError } from "./errors.js";

export const GST_RATE = 0.05;
export const QST_RATE = 0.09975;

export interface CheckTotalsInput {
  subtotalCents: number;
  discountCents?: number;
  serviceChargeCents?: number;
}

export interface CheckTotals {
  subtotalCents: number;
  discountCents: number;
  gstCents: number;
  qstCents: number;
  taxCents: number;
  serviceChargeCents: number;
  totalCents: number;
}

/**
 * Computes check totals in integer cents (PLAN invariant 3). GST 5% and QST
 * 9.975% apply to the discounted subtotal; service charge is added after tax
 * and tips remain separate.
 */
export function calculateCheckTotals(input: CheckTotalsInput): CheckTotals {
  const subtotalCents = Math.max(0, Math.round(input.subtotalCents));
  const discountCents = Math.min(subtotalCents, Math.max(0, Math.round(input.discountCents ?? 0)));
  const serviceChargeCents = Math.max(0, Math.round(input.serviceChargeCents ?? 0));
  const taxableCents = subtotalCents - discountCents;
  const gstCents = Math.round(taxableCents * GST_RATE);
  const qstCents = Math.round(taxableCents * QST_RATE);
  const taxCents = gstCents + qstCents;
  return {
    subtotalCents,
    discountCents,
    gstCents,
    qstCents,
    taxCents,
    serviceChargeCents,
    totalCents: taxableCents + taxCents + serviceChargeCents,
  };
}

/**
 * Splits `totalCents` into `ways` equal allocations using the largest-remainder
 * method so the parts always sum exactly to the total.
 */
export function allocateSplit(totalCents: number, ways: number): number[] {
  if (!Number.isInteger(totalCents) || totalCents < 0) {
    throw new RangeError("totalCents must be a non-negative integer");
  }
  if (!Number.isInteger(ways) || ways < 1) {
    throw new RangeError("ways must be a positive integer");
  }
  const base = Math.floor(totalCents / ways);
  const remainder = totalCents - base * ways;
  return Array.from({ length: ways }, (_, index) => base + (index < remainder ? 1 : 0));
}

export interface CheckRecord {
  id: string;
  tenantId: string;
  venueId: string;
  orderId: string;
  status: string;
  subtotalCents: number;
  discountCents: number;
  gstCents: number;
  qstCents: number;
  taxCents: number;
  serviceChargeCents: number;
  tipCents: number;
  totalCents: number;
  closedAt: Date | null;
}

interface CheckRow {
  id: string;
  tenant_id: string;
  venue_id: string;
  order_id: string;
  status: string;
  subtotal_cents: number;
  discount_cents: number;
  gst_cents: number;
  qst_cents: number;
  tax_cents: number;
  service_charge_cents: number;
  tip_cents: number;
  total_cents: number;
  closed_at: Date | null;
}

function mapCheck(row: CheckRow): CheckRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    venueId: row.venue_id,
    orderId: row.order_id,
    status: row.status,
    subtotalCents: row.subtotal_cents,
    discountCents: row.discount_cents,
    gstCents: row.gst_cents,
    qstCents: row.qst_cents,
    taxCents: row.tax_cents,
    serviceChargeCents: row.service_charge_cents,
    tipCents: row.tip_cents,
    totalCents: row.total_cents,
    closedAt: row.closed_at,
  };
}

export interface CreateOrderWithCheckInput {
  orderId: string;
  checkId: string;
  tenantId: string;
  venueId: string;
  tableSessionId: string;
  serverId?: string | null;
  channel?: string;
  openedAt?: Date;
}

/** Creates an order and its single check atomically inside the caller's transaction. */
export async function createOrderWithCheck(
  client: PoolClient,
  input: CreateOrderWithCheckInput,
): Promise<{ orderId: string; check: CheckRecord }> {
  await client.query(
    `insert into "order"
       (id, tenant_id, venue_id, table_session_id, server_id, status, channel, opened_at)
     values ($1, $2, $3, $4, $5, 'open', $6, coalesce($7, now()))`,
    [
      input.orderId,
      input.tenantId,
      input.venueId,
      input.tableSessionId,
      input.serverId ?? null,
      input.channel ?? "dine_in",
      input.openedAt ?? null,
    ],
  );
  const result = await client.query<CheckRow>(
    `insert into "check" (id, tenant_id, venue_id, order_id, status)
     values ($1, $2, $3, $4, 'open')
     returning id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents,
               gst_cents, qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents, closed_at`,
    [input.checkId, input.tenantId, input.venueId, input.orderId],
  );
  return { orderId: input.orderId, check: mapCheck(result.rows[0] as CheckRow) };
}

/** Recomputes subtotal from non-void items and discounts, then writes totals. */
export async function recalculateCheckTotals(
  client: PoolClient,
  checkId: string,
  options: { serviceChargeCents?: number } = {},
): Promise<CheckRecord> {
  const currentResult = await client.query<CheckRow>(
    `select id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents,
            gst_cents, qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents, closed_at
     from "check" where id = $1 for update`,
    [checkId],
  );
  const current = currentResult.rows[0];
  if (!current) {
    throw new CheckNotFoundError(checkId);
  }
  if (current.status === "closed") {
    throw new CheckAlreadyClosedError(checkId);
  }

  const subtotalResult = await client.query<{ subtotal_cents: number }>(
    `select coalesce(sum(
        oi.price_cents * oi.qty + coalesce((
          select sum(oim.price_delta_cents) from order_item_modifier oim
          where oim.order_item_id = oi.id
        ), 0) * oi.qty
      ), 0)::int as subtotal_cents
     from order_item oi
     where oi.order_id = $1 and oi.status <> 'voided'`,
    [current.order_id],
  );
  const discountResult = await client.query<{ discount_cents: number }>(
    `select coalesce(sum(amount_cents), 0)::int as discount_cents
     from discount where check_id = $1`,
    [checkId],
  );
  const totals = calculateCheckTotals({
    subtotalCents: subtotalResult.rows[0]?.subtotal_cents ?? 0,
    discountCents: discountResult.rows[0]?.discount_cents ?? 0,
    serviceChargeCents: options.serviceChargeCents ?? current.service_charge_cents,
  });

  const updated = await client.query<CheckRow>(
    `update "check"
     set subtotal_cents = $2, discount_cents = $3, gst_cents = $4, qst_cents = $5,
         tax_cents = $6, service_charge_cents = $7, total_cents = $8, updated_at = now()
     where id = $1
     returning id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents,
               gst_cents, qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents, closed_at`,
    [
      checkId,
      totals.subtotalCents,
      totals.discountCents,
      totals.gstCents,
      totals.qstCents,
      totals.taxCents,
      totals.serviceChargeCents,
      totals.totalCents,
    ],
  );
  return mapCheck(updated.rows[0] as CheckRow);
}

export interface RecordPaymentInput {
  id: string;
  tenantId: string;
  venueId: string;
  checkId: string;
  provider: string;
  providerRef?: string | null;
  amountCents: number;
  tipCents?: number;
  status?: string;
  createdAt?: Date;
}

/** Records a tender against an open check and keeps check.tip_cents in sync. */
export async function recordPayment(
  client: PoolClient,
  input: RecordPaymentInput,
): Promise<{ id: string; amountCents: number; tipCents: number }> {
  const checkResult = await client.query<{ status: string }>(
    `select status from "check" where id = $1 for update`,
    [input.checkId],
  );
  const check = checkResult.rows[0];
  if (!check) {
    throw new CheckNotFoundError(input.checkId);
  }
  if (check.status === "closed") {
    throw new CheckAlreadyClosedError(input.checkId);
  }
  const tipCents = input.tipCents ?? 0;
  await client.query(
    `insert into payment
       (id, tenant_id, venue_id, check_id, provider, provider_ref, amount_cents, tip_cents, status, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, coalesce($10, now()))`,
    [
      input.id,
      input.tenantId,
      input.venueId,
      input.checkId,
      input.provider,
      input.providerRef ?? null,
      input.amountCents,
      tipCents,
      input.status ?? "approved",
      input.createdAt ?? null,
    ],
  );
  await client.query(
    `update "check"
     set tip_cents = coalesce((select sum(tip_cents)::int from payment where check_id = $1 and status = 'approved'), 0),
         updated_at = now()
     where id = $1`,
    [input.checkId],
  );
  return { id: input.id, amountCents: input.amountCents, tipCents };
}

export async function sumCheckPayments(client: PoolClient, checkId: string): Promise<number> {
  const result = await client.query<{ paid_cents: number }>(
    `select coalesce(sum(amount_cents), 0)::int as paid_cents
     from payment where check_id = $1 and status not in ('declined', 'failed', 'voided')`,
    [checkId],
  );
  return result.rows[0]?.paid_cents ?? 0;
}

/**
 * Closes a check only when approved payments sum exactly to check.total_cents
 * (PLAN invariant 4); then closes its order and seating and marks the table
 * dirty. Throws `PaymentBalanceError` when a balance remains.
 */
export async function closeCheck(
  client: PoolClient,
  checkId: string,
  options: { closedAt?: Date } = {},
): Promise<CheckRecord> {
  const checkResult = await client.query<CheckRow>(
    `select id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents,
            gst_cents, qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents, closed_at
     from "check" where id = $1 for update`,
    [checkId],
  );
  const current = checkResult.rows[0];
  if (!current) {
    throw new CheckNotFoundError(checkId);
  }
  if (current.status === "closed") {
    throw new CheckAlreadyClosedError(checkId);
  }

  const paidCents = await sumCheckPayments(client, checkId);
  if (paidCents !== current.total_cents) {
    throw new PaymentBalanceError(checkId, current.total_cents, paidCents);
  }

  const closedAt = options.closedAt ?? new Date();
  const updated = await client.query<CheckRow>(
    `update "check"
     set status = 'closed', closed_at = $2, updated_at = now()
     where id = $1
     returning id, tenant_id, venue_id, order_id, status, subtotal_cents, discount_cents,
               gst_cents, qst_cents, tax_cents, service_charge_cents, tip_cents, total_cents, closed_at`,
    [checkId, closedAt],
  );
  const orderResult = await client.query<{ table_session_id: string }>(
    `update "order"
     set status = 'closed', closed_at = coalesce(closed_at, $2)
     where id = $1
     returning table_session_id`,
    [current.order_id, closedAt],
  );
  const tableSessionId = orderResult.rows[0]?.table_session_id;
  if (tableSessionId) {
    const sessionRow = await client.query<{ table_id: string }>(
      `update table_session
       set status = 'closed', closed_at = coalesce(closed_at, $2)
       where id = $1 and status = 'open'
       returning table_id`,
      [tableSessionId, closedAt],
    );
    const tableId = sessionRow.rows[0]?.table_id;
    if (tableId) {
      await client.query(`update "table" set status = 'dirty', updated_at = now() where id = $1`, [
        tableId,
      ]);
    }
  }
  return mapCheck(updated.rows[0] as CheckRow);
}
