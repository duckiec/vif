import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { type CheckRecord, closeCheck, PaymentBalanceError, recalculateCheckTotals } from "@vif/db";
import {
  type CheckSplitConfig,
  type CheckSplitItemInput,
  type CheckSplitPlan,
  type CheckTotalsSnapshot,
  checkLineTotalCents,
  computeCheckSplits,
  computeCompCents,
  computeDiscountCents,
  hasPermission,
  type PermissionAction,
} from "@vif/domain";
import type { PoolClient } from "pg";
import { appendAudit } from "../audit/audit.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { DatabaseService } from "../database/database.service.js";
import { LightspeedService } from "../integrations/lightspeed.service.js";
import { ProblemException, type ProblemFieldError } from "../problem.js";
import { RealtimeService } from "../realtime/realtime.service.js";
import type {
  ApplyCompInput,
  ApplyDiscountInput,
  ReopenCheckInput,
  SplitConfigInput,
  VoidCheckItemInput,
} from "./checks.js";

const UUID_COMPACT_LENGTH = 16;

interface CheckHeaderRow {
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
  created_at: Date;
  order_status: string;
  channel: string;
  order_server_id: string | null;
  order_opened_at: Date;
  table_session_id: string;
  session_status: string;
  session_covers: number;
  session_guest_id: string | null;
  session_server_id: string | null;
  session_opened_at: Date;
  session_closed_at: Date | null;
  table_id: string;
  table_label: string;
  table_section_id: string | null;
  table_status: string;
  section_name: string | null;
  guest_name: string | null;
  server_id: string | null;
  server_name: string | null;
}

interface CheckItemRow {
  id: string;
  menu_item_id: string;
  name_fr: string;
  name_en: string;
  seat: number | null;
  course: string;
  qty: number;
  status: string;
  notes: string | null;
  price_cents: number;
  modifier_delta_cents: number;
  modifiers: unknown;
  created_at: Date;
}

interface DiscountRow {
  id: string;
  type: string;
  amount_cents: number;
  reason: string;
  approved_by: string | null;
  approved_by_name: string | null;
  created_at: Date;
}

interface VoidRow {
  id: string;
  order_item_id: string;
  reason: string;
  actor_id: string | null;
  actor_name: string | null;
  approved_by: string | null;
  approved_by_name: string | null;
  created_at: Date;
  name_fr: string;
  name_en: string;
}

interface SplitRow {
  id: string;
  kind: string;
  label: string | null;
  seat: number | null;
  amount_cents: number;
  subtotal_cents: number;
  discount_cents: number;
  gst_cents: number;
  qst_cents: number;
  tax_cents: number;
  service_charge_cents: number;
  status: string;
  metadata: Record<string, unknown> | null;
  created_at: Date;
}

interface PaymentRow {
  id: string;
  provider: string;
  provider_ref: string | null;
  amount_cents: number;
  tip_cents: number;
  status: string;
  created_at: Date;
}

interface ApprovalActionRow {
  id: string;
  approved_by: string | null;
  approver_name: string | null;
  metadata: Record<string, unknown> | null;
  consumed_at: Date | null;
  active: boolean;
}

interface SplitOrderItemRow {
  id: string;
  seat: number | null;
  qty: number;
  status: string;
  price_cents: number;
  modifier_delta_cents: number;
}

interface VoidTargetRow {
  id: string;
  order_id: string;
  menu_item_id: string;
  name_fr: string;
  name_en: string;
  seat: number | null;
  course: string;
  qty: number;
  status: string;
  notes: string | null;
  price_cents: number;
  modifier_delta_cents: number;
}

export interface CheckTotalsDto {
  subtotalCents: number;
  discountCents: number;
  gstCents: number;
  qstCents: number;
  taxCents: number;
  serviceChargeCents: number;
  tipCents: number;
  totalCents: number;
  paidCents: number;
  balanceCents: number;
}

export interface CheckItemDto {
  id: string;
  menuItemId: string;
  nameFr: string;
  nameEn: string;
  seat: number | null;
  course: string;
  qty: number;
  status: string;
  notes: string | null;
  unitPriceCents: number;
  lineTotalCents: number;
  modifiers: Array<{
    optionId: string;
    nameFr: string;
    nameEn: string;
    priceDeltaCents: number;
  }>;
  createdAt: string;
}

export interface CheckDiscountDto {
  id: string;
  type: string;
  amountCents: number;
  reason: string;
  approvedBy: string | null;
  approvedByName: string | null;
  createdAt: string;
}

export interface CheckVoidDto {
  id: string;
  orderItemId: string;
  itemNameFr: string;
  itemNameEn: string;
  reason: string;
  actorId: string | null;
  actorName: string | null;
  approvedBy: string | null;
  approvedByName: string | null;
  createdAt: string;
}

export interface CheckSplitDto {
  id: string;
  kind: string;
  label: string | null;
  seat: number | null;
  amountCents: number;
  subtotalCents: number;
  discountCents: number;
  gstCents: number;
  qstCents: number;
  taxCents: number;
  serviceChargeCents: number;
  status: string;
  itemIds: string[];
  sharedItemIds: string[];
  weights: number[];
  createdAt: string;
}

export interface CheckPaymentDto {
  id: string;
  provider: string;
  providerRef: string | null;
  amountCents: number;
  tipCents: number;
  status: string;
  createdAt: string;
}

export interface CheckDetailDto {
  id: string;
  reference: string;
  orderId: string;
  tableSessionId: string;
  tableId: string;
  tableLabel: string;
  sectionName: string | null;
  guestId: string | null;
  guestName: string | null;
  covers: number;
  serverId: string | null;
  serverName: string | null;
  sessionStatus: string;
  tableStatus: string;
  status: string;
  channel: string;
  openedAt: string;
  closedAt: string | null;
  totals: CheckTotalsDto;
  items: CheckItemDto[];
  discounts: CheckDiscountDto[];
  voids: CheckVoidDto[];
  splits: CheckSplitDto[];
  payments: CheckPaymentDto[];
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll("-", "").slice(0, UUID_COMPACT_LENGTH)}`;
}

function toIso(value: Date | string): string {
  return new Date(value).toISOString();
}

function toIsoNullable(value: Date | string | null): string | null {
  return value ? toIso(value) : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === "string");
}

function asNumberArray(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(
    (entry): entry is number => typeof entry === "number" && Number.isFinite(entry),
  );
}

function parseModifiers(value: unknown): CheckItemDto["modifiers"] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: CheckItemDto["modifiers"] = [];
  for (const entry of value) {
    if (
      isRecord(entry) &&
      typeof entry.optionId === "string" &&
      typeof entry.nameFr === "string" &&
      typeof entry.nameEn === "string" &&
      typeof entry.priceDeltaCents === "number"
    ) {
      result.push({
        optionId: entry.optionId,
        nameFr: entry.nameFr,
        nameEn: entry.nameEn,
        priceDeltaCents: entry.priceDeltaCents,
      });
    }
  }
  return result;
}

function fieldProblem(
  code: "validation" | "conflict" | "not_found" | "forbidden",
  field: string,
  fieldCode: string,
  detail: string,
): ProblemException {
  return new ProblemException(code, {
    detail,
    errors: [{ field, code: fieldCode, message: detail }],
  });
}

function validationErrorsProblem(
  detail: string,
  errors: ReadonlyArray<ProblemFieldError>,
): ProblemException {
  return new ProblemException("validation", { detail, errors });
}

type TotalsSource =
  | {
      subtotal_cents: number;
      discount_cents: number;
      gst_cents: number;
      qst_cents: number;
      tax_cents: number;
      service_charge_cents: number;
      total_cents: number;
    }
  | Pick<
      CheckRecord,
      | "subtotalCents"
      | "discountCents"
      | "gstCents"
      | "qstCents"
      | "taxCents"
      | "serviceChargeCents"
      | "totalCents"
    >;

function totalsSnapshot(check: TotalsSource): CheckTotalsSnapshot {
  if ("subtotal_cents" in check) {
    return {
      subtotalCents: check.subtotal_cents,
      discountCents: check.discount_cents,
      gstCents: check.gst_cents,
      qstCents: check.qst_cents,
      taxCents: check.tax_cents,
      serviceChargeCents: check.service_charge_cents,
      totalCents: check.total_cents,
    };
  }
  return {
    subtotalCents: check.subtotalCents,
    discountCents: check.discountCents,
    gstCents: check.gstCents,
    qstCents: check.qstCents,
    taxCents: check.taxCents,
    serviceChargeCents: check.serviceChargeCents,
    totalCents: check.totalCents,
  };
}

function toDomainSplitConfig(input: SplitConfigInput): CheckSplitConfig {
  switch (input.mode) {
    case "seat":
      return {
        mode: "seat",
        ...(input.seats !== undefined ? { seats: input.seats } : {}),
        ...(input.sharedWeights !== undefined ? { sharedWeights: input.sharedWeights } : {}),
        ...(input.seatOverrides !== undefined ? { seatOverrides: input.seatOverrides } : {}),
      };
    case "item":
      return {
        mode: "item",
        ...(input.itemGroups !== undefined ? { itemGroups: input.itemGroups } : {}),
      };
    case "amount":
      return { mode: "amount", amountsCents: input.amountsCents };
    case "equal":
      return { mode: "equal", ways: input.ways };
  }
}

function totalsDto(
  check: {
    subtotal_cents: number;
    discount_cents: number;
    gst_cents: number;
    qst_cents: number;
    tax_cents: number;
    service_charge_cents: number;
    tip_cents: number;
    total_cents: number;
  },
  paidCents: number,
): CheckTotalsDto {
  return {
    subtotalCents: check.subtotal_cents,
    discountCents: check.discount_cents,
    gstCents: check.gst_cents,
    qstCents: check.qst_cents,
    taxCents: check.tax_cents,
    serviceChargeCents: check.service_charge_cents,
    tipCents: check.tip_cents,
    totalCents: check.total_cents,
    paidCents,
    balanceCents: check.total_cents - paidCents,
  };
}

function checkReference(checkId: string): string {
  const raw = checkId
    .replace(/^chk_/, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
  return raw.slice(-6).padStart(6, "0");
}

@Injectable()
export class ChecksService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
    @Inject(LightspeedService) private readonly lightspeed: LightspeedService,
  ) {}

  private async assertAccess(actor: Actor, venueId: string, meta: RequestMeta): Promise<void> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
  }

  private async loadCheckHeader(
    client: PoolClient,
    venueId: string,
    checkId: string,
    lock: "none" | "check" | "all" = "none",
  ): Promise<CheckHeaderRow> {
    const lockClause =
      lock === "all" ? "for update of c, o, ts, t" : lock === "check" ? "for update of c" : "";
    const result = await client.query<CheckHeaderRow>(
      `select c.id, c.tenant_id, c.venue_id, c.order_id, c.status, c.subtotal_cents,
              c.discount_cents, c.gst_cents, c.qst_cents, c.tax_cents, c.service_charge_cents,
              c.tip_cents, c.total_cents, c.closed_at, c.created_at,
              o.status as order_status, o.channel, o.server_id as order_server_id,
              o.opened_at as order_opened_at,
              ts.id as table_session_id, ts.status as session_status, ts.covers as session_covers,
              ts.guest_id as session_guest_id, ts.server_id as session_server_id,
              ts.opened_at as session_opened_at, ts.closed_at as session_closed_at,
              t.id as table_id, t.label as table_label, t.section_id as table_section_id,
              t.status as table_status, sec.name as section_name, g.name as guest_name,
              coalesce(ts.server_id, o.server_id) as server_id, u.name as server_name
       from "check" c
       join "order" o on o.id = c.order_id
       join table_session ts on ts.id = o.table_session_id
       join "table" t on t.id = ts.table_id
       left join section sec on sec.id = t.section_id
       left join guest g on g.id = ts.guest_id
       left join app_user u on u.id = coalesce(ts.server_id, o.server_id)
       where c.id = $1 and c.venue_id = $2
       ${lockClause}`,
      [checkId, venueId],
    );
    const row = result.rows[0];
    if (!row) {
      throw new ProblemException("not_found", { detail: "Check not found." });
    }
    return row;
  }

  private async loadItems(client: PoolClient, orderId: string): Promise<CheckItemDto[]> {
    const result = await client.query<CheckItemRow>(
      `select oi.id, oi.menu_item_id, mi.name_fr, mi.name_en, oi.seat, oi.course, oi.qty,
              oi.status, oi.notes, oi.price_cents, oi.created_at,
              coalesce((
                select sum(oim.price_delta_cents)::int from order_item_modifier oim
                where oim.order_item_id = oi.id
              ), 0) as modifier_delta_cents,
              coalesce((
                select json_agg(json_build_object(
                  'optionId', oim.modifier_option_id,
                  'nameFr', mo.name_fr,
                  'nameEn', mo.name_en,
                  'priceDeltaCents', oim.price_delta_cents
                ) order by oim.id)
                from order_item_modifier oim
                join modifier_option mo on mo.id = oim.modifier_option_id
                where oim.order_item_id = oi.id
              ), '[]'::json) as modifiers
       from order_item oi
       join menu_item mi on mi.id = oi.menu_item_id
       where oi.order_id = $1
       order by oi.created_at asc, oi.id asc`,
      [orderId],
    );
    return result.rows.map((row) => {
      const unitPriceCents = row.price_cents + row.modifier_delta_cents;
      return {
        id: row.id,
        menuItemId: row.menu_item_id,
        nameFr: row.name_fr,
        nameEn: row.name_en,
        seat: row.seat,
        course: row.course,
        qty: row.qty,
        status: row.status,
        notes: row.notes,
        unitPriceCents,
        lineTotalCents: unitPriceCents * row.qty,
        modifiers: parseModifiers(row.modifiers),
        createdAt: toIso(row.created_at),
      };
    });
  }

  private async loadSplitItems(
    client: PoolClient,
    orderId: string,
  ): Promise<CheckSplitItemInput[]> {
    const result = await client.query<SplitOrderItemRow>(
      `select oi.id, oi.seat, oi.qty, oi.status, oi.price_cents,
              coalesce((
                select sum(oim.price_delta_cents)::int from order_item_modifier oim
                where oim.order_item_id = oi.id
              ), 0) as modifier_delta_cents
       from order_item oi
       where oi.order_id = $1
       order by oi.created_at asc, oi.id asc`,
      [orderId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      seat: row.seat,
      qty: row.qty,
      status: row.status,
      unitPriceCents: row.price_cents + row.modifier_delta_cents,
      shared: row.seat === null,
    }));
  }

  private async loadDetail(client: PoolClient, header: CheckHeaderRow): Promise<CheckDetailDto> {
    const items = await this.loadItems(client, header.order_id);
    const discountResult = await client.query<DiscountRow>(
      `select d.id, d.type, d.amount_cents, d.reason, d.approved_by,
              u.name as approved_by_name, d.created_at
       from discount d
       left join app_user u on u.id = d.approved_by
       where d.check_id = $1
       order by d.created_at asc, d.id asc`,
      [header.id],
    );
    const voidResult = await client.query<VoidRow>(
      `select v.id, v.order_item_id, v.reason, v.actor_id, a.name as actor_name,
              v.approved_by, p.name as approved_by_name, v.created_at, mi.name_fr, mi.name_en
       from void_log v
       join order_item oi on oi.id = v.order_item_id
       join menu_item mi on mi.id = oi.menu_item_id
       left join app_user a on a.id = v.actor_id
       left join app_user p on p.id = v.approved_by
       where oi.order_id = $1
       order by v.created_at asc, v.id asc`,
      [header.order_id],
    );
    const splitResult = await client.query<SplitRow>(
      `select id, kind, label, seat, amount_cents, subtotal_cents, discount_cents, gst_cents,
              qst_cents, tax_cents, service_charge_cents, status, metadata, created_at
       from check_split
       where check_id = $1
       order by coalesce((metadata->>'sortOrder')::int, 0) asc, created_at asc, id asc`,
      [header.id],
    );
    const paymentResult = await client.query<PaymentRow>(
      `select id, provider, provider_ref, amount_cents, tip_cents, status, created_at
       from payment where check_id = $1
       order by created_at asc, id asc`,
      [header.id],
    );
    const paidCents = paymentResult.rows
      .filter((payment) => !["declined", "failed", "voided"].includes(payment.status))
      .reduce((sum, payment) => sum + payment.amount_cents, 0);

    return {
      id: header.id,
      reference: checkReference(header.id),
      orderId: header.order_id,
      tableSessionId: header.table_session_id,
      tableId: header.table_id,
      tableLabel: header.table_label,
      sectionName: header.section_name,
      guestId: header.session_guest_id,
      guestName: header.guest_name,
      covers: header.session_covers,
      serverId: header.server_id,
      serverName: header.server_name,
      sessionStatus: header.session_status,
      tableStatus: header.table_status,
      status: header.status,
      channel: header.channel,
      openedAt: toIso(header.session_opened_at),
      closedAt: toIsoNullable(header.closed_at),
      totals: totalsDto(header, paidCents),
      items,
      discounts: discountResult.rows.map((row) => ({
        id: row.id,
        type: row.type,
        amountCents: row.amount_cents,
        reason: row.reason,
        approvedBy: row.approved_by,
        approvedByName: row.approved_by_name,
        createdAt: toIso(row.created_at),
      })),
      voids: voidResult.rows.map((row) => ({
        id: row.id,
        orderItemId: row.order_item_id,
        itemNameFr: row.name_fr,
        itemNameEn: row.name_en,
        reason: row.reason,
        actorId: row.actor_id,
        actorName: row.actor_name,
        approvedBy: row.approved_by,
        approvedByName: row.approved_by_name,
        createdAt: toIso(row.created_at),
      })),
      splits: splitResult.rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        label: row.label,
        seat: row.seat,
        amountCents: row.amount_cents,
        subtotalCents: row.subtotal_cents,
        discountCents: row.discount_cents,
        gstCents: row.gst_cents,
        qstCents: row.qst_cents,
        taxCents: row.tax_cents,
        serviceChargeCents: row.service_charge_cents,
        status: row.status,
        itemIds: asStringArray(row.metadata?.itemIds),
        sharedItemIds: asStringArray(row.metadata?.sharedItemIds),
        weights: asNumberArray(row.metadata?.weights),
        createdAt: toIso(row.created_at),
      })),
      payments: paymentResult.rows.map((row) => ({
        id: row.id,
        provider: row.provider,
        providerRef: row.provider_ref,
        amountCents: row.amount_cents,
        tipCents: row.tip_cents,
        status: row.status,
        createdAt: toIso(row.created_at),
      })),
    };
  }

  private async reloadHeader(
    client: PoolClient,
    venueId: string,
    checkId: string,
  ): Promise<CheckHeaderRow> {
    return this.loadCheckHeader(client, venueId, checkId, "none");
  }

  async getCheck(
    actor: Actor,
    venueId: string,
    checkId: string,
    meta: RequestMeta,
  ): Promise<CheckDetailDto> {
    await this.assertAccess(actor, venueId, meta);
    await this.policies.assert(actor, "split_check", { readOnly: true }, meta, {
      venueId,
      checkId,
    });
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const header = await this.loadCheckHeader(client, venueId, checkId, "none");
        return this.loadDetail(client, header);
      },
    );
  }

  private async computePlanOrThrow(
    totals: CheckTotalsSnapshot,
    items: ReadonlyArray<CheckSplitItemInput>,
    config: CheckSplitConfig,
  ): Promise<CheckSplitPlan> {
    const computation = computeCheckSplits({ totals, items, config });
    if (!computation.ok) {
      throw validationErrorsProblem(
        computation.errors[0]?.message ?? "The split plan is invalid.",
        computation.errors.map((error) => ({
          field: error.field ?? "split",
          code: error.code,
          message: error.message,
        })),
      );
    }
    return computation.plan;
  }

  async previewSplits(
    actor: Actor,
    venueId: string,
    checkId: string,
    input: SplitConfigInput,
    meta: RequestMeta,
  ): Promise<{ checkId: string; mode: string; plan: CheckSplitPlan }> {
    await this.assertAccess(actor, venueId, meta);
    await this.policies.assert(actor, "split_check", {}, meta, { venueId, checkId });
    return this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const header = await this.loadCheckHeader(client, venueId, checkId, "none");
        const items = await this.loadSplitItems(client, header.order_id);
        const plan = await this.computePlanOrThrow(
          totalsSnapshot(header),
          items,
          toDomainSplitConfig(input),
        );
        return { checkId, mode: input.mode, plan };
      },
    );
  }

  async saveSplits(
    actor: Actor,
    venueId: string,
    checkId: string,
    input: SplitConfigInput,
    meta: RequestMeta,
  ): Promise<CheckDetailDto> {
    await this.assertAccess(actor, venueId, meta);
    await this.policies.assert(actor, "split_check", {}, meta, { venueId, checkId });
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const header = await this.loadCheckHeader(client, venueId, checkId, "all");
        if (header.status !== "open") {
          throw fieldProblem("conflict", "checkId", "check_closed", "This check is closed.");
        }
        await this.assertNoPaidSplits(client, checkId);
        const recalculated = await recalculateCheckTotals(client, checkId);
        const items = await this.loadSplitItems(client, header.order_id);
        const plan = await this.computePlanOrThrow(
          {
            subtotalCents: recalculated.subtotalCents,
            discountCents: recalculated.discountCents,
            gstCents: recalculated.gstCents,
            qstCents: recalculated.qstCents,
            taxCents: recalculated.taxCents,
            serviceChargeCents: recalculated.serviceChargeCents,
            totalCents: recalculated.totalCents,
          },
          items,
          toDomainSplitConfig(input),
        );
        const previous = await client.query<{ count: number }>(
          "select count(*)::int as count from check_split where check_id = $1 and status = 'open'",
          [checkId],
        );
        await client.query("delete from check_split where check_id = $1 and status = 'open'", [
          checkId,
        ]);
        for (const [sortOrder, split] of plan.splits.entries()) {
          await client.query(
            `insert into check_split
               (id, tenant_id, venue_id, check_id, seat, amount_cents, status, kind, label,
                subtotal_cents, discount_cents, gst_cents, qst_cents, tax_cents,
                service_charge_cents, metadata)
             values ($1, $2, $3, $4, $5, $6, 'open', $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb)`,
            [
              newId("spl"),
              actor.tenantId,
              venueId,
              checkId,
              split.seat,
              split.totalCents,
              split.kind,
              split.label,
              split.subtotalCents,
              split.discountCents,
              split.gstCents,
              split.qstCents,
              split.taxCents,
              split.serviceChargeCents,
              JSON.stringify({
                mode: plan.mode,
                key: split.key,
                sortOrder,
                itemIds: split.itemIds,
                sharedItemIds: split.sharedItemIds,
                weights: split.weights,
                taxableCents: split.taxableCents,
              }),
            ],
          );
        }
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "check.splits_created",
          entity: "check",
          entityId: checkId,
          before: { openSplits: previous.rows[0]?.count ?? 0 },
          after: {
            checkId,
            mode: plan.mode,
            splits: plan.splits.map((split) => ({
              key: split.key,
              label: split.label,
              seat: split.seat,
              itemIds: split.itemIds,
              subtotalCents: split.subtotalCents,
              discountCents: split.discountCents,
              taxCents: split.taxCents,
              totalCents: split.totalCents,
            })),
            totalCents: plan.sumTotalCents,
            checkTotalCents: plan.checkTotalCents,
            differenceCents: plan.differenceCents,
          },
          meta,
        });
        const freshHeader = await this.reloadHeader(client, venueId, checkId);
        return {
          detail: await this.loadDetail(client, freshHeader),
          plan,
          tableId: header.table_id,
        };
      },
    );
    try {
      await this.realtime.publish({
        type: "check.split",
        tenantId: actor.tenantId,
        venueId,
        aggregateId: checkId,
        actorId: actor.userId,
        traceId: meta.traceId,
        idempotencyKey: `check.split:${checkId}:${Date.now()}`,
        payload: {
          checkId,
          tableId: result.tableId,
          mode: result.plan.mode,
          splits: result.plan.splits.map((split) => ({
            key: split.key,
            label: split.label,
            seat: split.seat,
            totalCents: split.totalCents,
          })),
          totalCents: result.plan.sumTotalCents,
          checkTotalCents: result.plan.checkTotalCents,
          differenceCents: result.plan.differenceCents,
        },
      });
    } catch {
      // Realtime fan-out is best-effort; the saved split plan is committed.
    }
    return result.detail;
  }

  async clearSplits(
    actor: Actor,
    venueId: string,
    checkId: string,
    meta: RequestMeta,
  ): Promise<CheckDetailDto> {
    await this.assertAccess(actor, venueId, meta);
    await this.policies.assert(actor, "split_check", {}, meta, { venueId, checkId });
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const header = await this.loadCheckHeader(client, venueId, checkId, "all");
        if (header.status !== "open") {
          throw fieldProblem("conflict", "checkId", "check_closed", "This check is closed.");
        }
        await this.assertNoPaidSplits(client, checkId);
        const deleted = await client.query<{ id: string }>(
          "delete from check_split where check_id = $1 and status = 'open' returning id",
          [checkId],
        );
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "check.splits_cleared",
          entity: "check",
          entityId: checkId,
          before: { openSplits: deleted.rows.length },
          after: { checkId, openSplits: 0 },
          meta,
        });
        const freshHeader = await this.reloadHeader(client, venueId, checkId);
        return {
          detail: await this.loadDetail(client, freshHeader),
          cleared: deleted.rows.length,
          tableId: header.table_id,
        };
      },
    );
    try {
      await this.realtime.publish({
        type: "check.split",
        tenantId: actor.tenantId,
        venueId,
        aggregateId: checkId,
        actorId: actor.userId,
        traceId: meta.traceId,
        idempotencyKey: `check.split.clear:${checkId}:${Date.now()}`,
        payload: { checkId, tableId: result.tableId, cleared: true, count: result.cleared },
      });
    } catch {
      // Realtime fan-out is best-effort.
    }
    return result.detail;
  }

  private async resolveApproval(
    client: PoolClient,
    actor: Actor,
    venueId: string,
    approvalId: string | undefined,
    purpose: "void_after_fire" | "apply_comp" | "apply_discount",
    checkId: string,
    entityMatch?: { key: string; value: string },
  ): Promise<{ approvalId: string; approverId: string; approverName: string } | null> {
    if (!approvalId) {
      return null;
    }
    const result = await client.query<ApprovalActionRow>(
      `select a.id, a.approved_by, u.name as approver_name, a.metadata, a.consumed_at,
              (a.expires_at > now()) as active
       from approval a
       left join app_user u on u.id = a.approved_by
       where a.id = $1 and a.venue_id = $2 and a.purpose = $3 and a.requested_by = $4
       for update of a`,
      [approvalId, venueId, purpose, actor.userId],
    );
    const approval = result.rows[0];
    if (
      !approval ||
      approval.consumed_at !== null ||
      !approval.active ||
      !approval.approved_by ||
      !approval.approver_name
    ) {
      return null;
    }
    const metadata = isRecord(approval.metadata) ? approval.metadata : {};
    if (typeof metadata.checkId === "string" && metadata.checkId !== checkId) {
      return null;
    }
    if (entityMatch) {
      const value = metadata[entityMatch.key];
      if (typeof value === "string" && value !== entityMatch.value) {
        return null;
      }
    }
    const consumed = await client.query<{ id: string }>(
      "update approval set consumed_at = now() where id = $1 and consumed_at is null returning id",
      [approval.id],
    );
    if (consumed.rows.length === 0) {
      return null;
    }
    return {
      approvalId: approval.id,
      approverId: approval.approved_by,
      approverName: approval.approver_name,
    };
  }

  private async clearOpenSplits(client: PoolClient, checkId: string): Promise<void> {
    await client.query("delete from check_split where check_id = $1 and status = 'open'", [
      checkId,
    ]);
  }

  private async assertNoPaidSplits(client: PoolClient, checkId: string): Promise<void> {
    const paid = await client.query<{ id: string }>(
      "select id from check_split where check_id = $1 and status = 'paid' limit 1",
      [checkId],
    );
    if (paid.rows[0]) {
      throw fieldProblem(
        "conflict",
        "checkId",
        "paid_split_locked",
        "This check has a paid split and cannot be changed.",
      );
    }
  }

  async voidCheckItem(
    actor: Actor,
    venueId: string,
    checkId: string,
    itemId: string,
    input: VoidCheckItemInput,
    meta: RequestMeta,
  ): Promise<CheckDetailDto> {
    await this.assertAccess(actor, venueId, meta);
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const header = await this.loadCheckHeader(client, venueId, checkId, "all");
        if (header.status !== "open") {
          throw fieldProblem("conflict", "checkId", "check_closed", "This check is closed.");
        }
        await this.assertNoPaidSplits(client, checkId);
        const targetResult = await client.query<VoidTargetRow>(
          `select oi.id, oi.order_id, oi.menu_item_id, mi.name_fr, mi.name_en, oi.seat, oi.course,
                  oi.qty, oi.status, oi.notes, oi.price_cents,
                  coalesce((
                    select sum(oim.price_delta_cents)::int from order_item_modifier oim
                    where oim.order_item_id = oi.id
                  ), 0) as modifier_delta_cents
           from order_item oi
           join menu_item mi on mi.id = oi.menu_item_id
           where oi.id = $1 and oi.order_id = $2
           for update of oi`,
          [itemId, header.order_id],
        );
        const target = targetResult.rows[0];
        if (!target) {
          throw fieldProblem("not_found", "itemId", "item_not_found", "Order item not found.");
        }
        if (target.status === "voided") {
          throw fieldProblem(
            "conflict",
            "itemId",
            "item_already_voided",
            "This item is already voided.",
          );
        }
        const preFire = target.status === "pending" || target.status === "held";
        const beforeTotals = totalsSnapshot(header);
        if (preFire) {
          const ownsResource =
            header.order_server_id === actor.userId || header.session_server_id === actor.userId;
          await this.policies.assert(actor, "void_item_before_fire", { ownsResource }, meta, {
            venueId,
            checkId,
            itemId,
          });
        } else {
          const approval = await this.resolveApproval(
            client,
            actor,
            venueId,
            input.approvalId,
            "void_after_fire",
            checkId,
            { key: "orderItemId", value: itemId },
          );
          await this.policies.assert(
            actor,
            "void_item_after_fire",
            { approvalGranted: approval !== null },
            meta,
            { venueId, checkId, itemId },
          );
          if (!approval && !hasPermission(actor.roles, "void_item_after_fire", {})) {
            throw new ProblemException("forbidden", {
              detail: "Manager approval is required to void a fired item.",
            });
          }
          const effectiveApprover = approval
            ? {
                id: approval.approverId,
                name: approval.approverName,
                approvalId: approval.approvalId,
              }
            : hasPermission(actor.roles, "void_item_after_fire", {})
              ? { id: actor.userId, name: actor.name, approvalId: null }
              : null;
          await client.query("update order_item set status = 'voided' where id = $1", [itemId]);
          const voidId = newId("vdl");
          await client.query(
            `insert into void_log
               (id, tenant_id, venue_id, order_item_id, reason, actor_id, approved_by)
             values ($1, $2, $3, $4, $5, $6, $7)`,
            [
              voidId,
              actor.tenantId,
              venueId,
              itemId,
              input.reason,
              actor.userId,
              effectiveApprover?.id ?? null,
            ],
          );
          await client.query(
            `update kds_ticket_item set status = 'voided'
             where order_item_id = $1 and status = 'fired'`,
            [itemId],
          );
          await client.query(
            `update kds_ticket kt set status = 'voided'
             where kt.order_id = $1 and kt.status = 'fired'
               and not exists (
                 select 1 from kds_ticket_item kti
                 where kti.ticket_id = kt.id and kti.status <> 'voided'
               )`,
            [header.order_id],
          );
          await this.clearOpenSplits(client, checkId);
          const recalculated = await recalculateCheckTotals(client, checkId);
          const afterTotals = totalsSnapshot(recalculated);
          await appendAudit(client, {
            tenantId: actor.tenantId,
            venueId,
            actorId: actor.userId,
            action: "order.item.voided",
            entity: "order_item",
            entityId: itemId,
            before: {
              checkId,
              orderId: header.order_id,
              status: target.status,
              totals: beforeTotals,
            },
            after: {
              checkId,
              orderId: header.order_id,
              orderItemId: itemId,
              menuItemId: target.menu_item_id,
              nameFr: target.name_fr,
              nameEn: target.name_en,
              seat: target.seat,
              course: target.course,
              qty: target.qty,
              preFire: false,
              status: "voided",
              reason: input.reason,
              approverId: effectiveApprover?.id ?? null,
              approverName: effectiveApprover?.name ?? null,
              approvalId: effectiveApprover?.approvalId ?? null,
              beforeTotals,
              afterTotals,
            },
            meta,
          });
          const freshHeader = await this.reloadHeader(client, venueId, checkId);
          return {
            detail: await this.loadDetail(client, freshHeader),
            orderId: header.order_id,
            tableId: header.table_id,
            tableSessionId: header.table_session_id,
            totals: afterTotals,
            effectiveApprover,
          };
        }

        const effectiveApprover = hasPermission(actor.roles, "void_item_before_fire", {})
          ? { id: actor.userId, name: actor.name, approvalId: null }
          : null;
        await client.query("update order_item set status = 'voided' where id = $1", [itemId]);
        await client.query(
          `insert into void_log
             (id, tenant_id, venue_id, order_item_id, reason, actor_id, approved_by)
           values ($1, $2, $3, $4, $5, $6, null)`,
          [newId("vdl"), actor.tenantId, venueId, itemId, input.reason, actor.userId],
        );
        await client.query(
          `update kds_ticket_item set status = 'voided'
           where order_item_id = $1 and status = 'fired'`,
          [itemId],
        );
        await client.query(
          `update kds_ticket kt set status = 'voided'
           where kt.order_id = $1 and kt.status = 'fired'
             and not exists (
               select 1 from kds_ticket_item kti
               where kti.ticket_id = kt.id and kti.status <> 'voided'
             )`,
          [header.order_id],
        );
        await this.clearOpenSplits(client, checkId);
        const recalculated = await recalculateCheckTotals(client, checkId);
        const afterTotals = totalsSnapshot(recalculated);
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "order.item.voided",
          entity: "order_item",
          entityId: itemId,
          before: {
            checkId,
            orderId: header.order_id,
            status: target.status,
            totals: beforeTotals,
          },
          after: {
            checkId,
            orderId: header.order_id,
            orderItemId: itemId,
            menuItemId: target.menu_item_id,
            nameFr: target.name_fr,
            nameEn: target.name_en,
            seat: target.seat,
            course: target.course,
            qty: target.qty,
            preFire: true,
            status: "voided",
            reason: input.reason,
            approverId: null,
            approverName: null,
            approvalId: null,
            beforeTotals,
            afterTotals,
          },
          meta,
        });
        const freshHeader = await this.reloadHeader(client, venueId, checkId);
        return {
          detail: await this.loadDetail(client, freshHeader),
          orderId: header.order_id,
          tableId: header.table_id,
          tableSessionId: header.table_session_id,
          totals: afterTotals,
          effectiveApprover,
        };
      },
    );
    try {
      await this.realtime.publish({
        type: "order.item.voided",
        tenantId: actor.tenantId,
        venueId,
        aggregateId: result.orderId,
        actorId: actor.userId,
        traceId: meta.traceId,
        idempotencyKey: `order.item.voided:check:${result.detail.id}:${itemId}:${Date.now()}`,
        payload: {
          checkId,
          orderId: result.orderId,
          orderItemId: itemId,
          tableId: result.tableId,
          tableSessionId: result.tableSessionId,
          reason: "void_item",
          voidReason: input.reason,
          totals: result.totals,
        },
      });
    } catch {
      // Realtime fan-out is best-effort; the void is committed and audited.
    }
    return result.detail;
  }

  private async applyAdjustment(
    actor: Actor,
    venueId: string,
    checkId: string,
    input: {
      type: "discount" | "comp";
      action: PermissionAction;
      amountCents: number;
      reason: string;
      approvalId: string | undefined;
      approvalPurpose: "apply_discount" | "apply_comp";
      auditAction: string;
      extraAfter: Record<string, unknown>;
      meta: RequestMeta;
    },
  ): Promise<CheckDetailDto> {
    await this.assertAccess(actor, venueId, input.meta);
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const header = await this.loadCheckHeader(client, venueId, checkId, "all");
        if (header.status !== "open") {
          throw fieldProblem("conflict", "checkId", "check_closed", "This check is closed.");
        }
        await this.assertNoPaidSplits(client, checkId);
        const beforeTotals = totalsSnapshot(header);
        const approval = await this.resolveApproval(
          client,
          actor,
          venueId,
          input.approvalId,
          input.approvalPurpose,
          checkId,
        );
        await this.policies.assert(
          actor,
          input.action,
          { approvalGranted: approval !== null },
          input.meta,
          { venueId, checkId },
        );
        const directManager = hasPermission(actor.roles, input.action, {});
        if (!approval && !directManager) {
          throw new ProblemException("forbidden", {
            detail: "Manager approval is required for this check adjustment.",
          });
        }
        const effectiveApprover = approval
          ? {
              id: approval.approverId,
              name: approval.approverName,
              approvalId: approval.approvalId,
            }
          : { id: actor.userId, name: actor.name, approvalId: null };
        // Refresh totals after the lock to make sure the amount is computed on current lines.
        const current = await recalculateCheckTotals(client, checkId);
        const currentSubtotal = current.subtotalCents;
        let amountCents = input.amountCents;
        if (input.type === "discount" && input.extraAfter.mode === "percent") {
          const computed = computeDiscountCents(
            {
              mode: "percent",
              percentBps: Number(input.extraAfter.percentBps ?? 0),
            },
            currentSubtotal,
            current.discountCents,
          );
          if (!computed.ok) {
            throw fieldProblem("validation", "percentBps", computed.code, computed.message);
          }
          amountCents = computed.amountCents;
        } else if (input.type === "discount") {
          const computed = computeDiscountCents(
            { mode: "amount", amountCents },
            currentSubtotal,
            current.discountCents,
          );
          if (!computed.ok) {
            throw fieldProblem("validation", "amountCents", computed.code, computed.message);
          }
          amountCents = computed.amountCents;
        } else {
          const computed = computeCompCents({
            ...(typeof input.extraAfter.itemTotalCents === "number"
              ? { itemTotalCents: input.extraAfter.itemTotalCents }
              : {}),
            subtotalCents: currentSubtotal,
            existingDiscountCents: current.discountCents,
          });
          if (!computed.ok) {
            throw fieldProblem("validation", "amountCents", computed.code, computed.message);
          }
          amountCents = computed.amountCents;
        }
        const discountId = newId("dsc");
        await client.query(
          `insert into discount
             (id, tenant_id, venue_id, check_id, type, amount_cents, reason, approved_by)
           values ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            discountId,
            actor.tenantId,
            venueId,
            checkId,
            input.type,
            amountCents,
            input.reason,
            effectiveApprover.id,
          ],
        );
        await this.clearOpenSplits(client, checkId);
        const recalculated = await recalculateCheckTotals(client, checkId);
        const afterTotals = totalsSnapshot(recalculated);
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: input.auditAction,
          entity: "check",
          entityId: checkId,
          before: {
            checkId,
            orderId: header.order_id,
            totals: beforeTotals,
          },
          after: {
            checkId,
            orderId: header.order_id,
            discountId,
            type: input.type,
            amountCents,
            reason: input.reason,
            approverId: effectiveApprover.id,
            approverName: effectiveApprover.name,
            approvalId: effectiveApprover.approvalId,
            ...input.extraAfter,
            beforeTotals,
            afterTotals,
          },
          meta: input.meta,
        });
        const freshHeader = await this.reloadHeader(client, venueId, checkId);
        return {
          detail: await this.loadDetail(client, freshHeader),
          orderId: header.order_id,
          tableId: header.table_id,
          tableSessionId: header.table_session_id,
        };
      },
    );
    try {
      await this.realtime.publish({
        type: "check.opened",
        tenantId: actor.tenantId,
        venueId,
        aggregateId: checkId,
        actorId: actor.userId,
        traceId: input.meta.traceId,
        idempotencyKey: `check.adjustment:${checkId}:${Date.now()}`,
        payload: {
          checkId,
          orderId: result.orderId,
          tableId: result.tableId,
          tableSessionId: result.tableSessionId,
          adjustment: input.type,
          amountCents: input.amountCents,
          reason: input.reason,
          totals: result.detail.totals,
        },
      });
    } catch {
      // Realtime fan-out is best-effort.
    }
    return result.detail;
  }

  async applyDiscount(
    actor: Actor,
    venueId: string,
    checkId: string,
    input: ApplyDiscountInput,
    meta: RequestMeta,
  ): Promise<CheckDetailDto> {
    if (input.mode === "percent") {
      return this.applyAdjustment(actor, venueId, checkId, {
        type: "discount",
        action: "apply_discount",
        amountCents: 0,
        reason: input.reason,
        approvalId: input.approvalId,
        approvalPurpose: "apply_discount",
        auditAction: "check.discount_applied",
        extraAfter: { mode: "percent", percentBps: input.percentBps },
        meta,
      });
    }
    return this.applyAdjustment(actor, venueId, checkId, {
      type: "discount",
      action: "apply_discount",
      amountCents: input.amountCents,
      reason: input.reason,
      approvalId: input.approvalId,
      approvalPurpose: "apply_discount",
      auditAction: "check.discount_applied",
      extraAfter: { mode: "amount" },
      meta,
    });
  }

  async applyComp(
    actor: Actor,
    venueId: string,
    checkId: string,
    input: ApplyCompInput,
    meta: RequestMeta,
  ): Promise<CheckDetailDto> {
    await this.assertAccess(actor, venueId, meta);
    let itemTotalCents: number | null = null;
    let itemInfo: { id: string; nameFr: string; nameEn: string } | null = null;
    if (input.orderItemId) {
      const target = await this.database.withAppContext(
        { tenantId: actor.tenantId, userId: actor.userId },
        async (client) => {
          const header = await this.loadCheckHeader(client, venueId, checkId, "none");
          const targetResult = await client.query<{
            id: string;
            order_id: string;
            name_fr: string;
            name_en: string;
            qty: number;
            status: string;
            price_cents: number;
            modifier_delta_cents: number;
          }>(
            `select oi.id, oi.order_id, mi.name_fr, mi.name_en, oi.qty, oi.status, oi.price_cents,
                    coalesce((
                      select sum(oim.price_delta_cents)::int from order_item_modifier oim
                      where oim.order_item_id = oi.id
                    ), 0) as modifier_delta_cents
             from order_item oi
             join menu_item mi on mi.id = oi.menu_item_id
             where oi.id = $1 and oi.order_id = $2`,
            [input.orderItemId, header.order_id],
          );
          const row = targetResult.rows[0];
          if (!row || row.status === "voided") {
            throw fieldProblem(
              "not_found",
              "orderItemId",
              "item_not_found",
              "Order item not found.",
            );
          }
          return {
            totalCents: checkLineTotalCents({
              unitPriceCents: row.price_cents + row.modifier_delta_cents,
              qty: row.qty,
            }),
            info: { id: row.id, nameFr: row.name_fr, nameEn: row.name_en },
          };
        },
      );
      itemTotalCents = target.totalCents;
      itemInfo = target.info;
    }
    const extraAfter: Record<string, unknown> = {};
    if (input.orderItemId && itemTotalCents !== null) {
      extraAfter.orderItemId = input.orderItemId;
      extraAfter.itemTotalCents = itemTotalCents;
      if (itemInfo) {
        extraAfter.itemNameFr = itemInfo.nameFr;
        extraAfter.itemNameEn = itemInfo.nameEn;
      }
    }
    return this.applyAdjustment(actor, venueId, checkId, {
      type: "comp",
      action: "apply_comp",
      amountCents: 0,
      reason: input.reason,
      approvalId: input.approvalId,
      approvalPurpose: "apply_comp",
      auditAction: "check.comp_applied",
      extraAfter,
      meta,
    });
  }

  async closeCheck(
    actor: Actor,
    venueId: string,
    checkId: string,
    meta: RequestMeta,
  ): Promise<CheckDetailDto> {
    await this.assertAccess(actor, venueId, meta);
    await this.policies.assert(actor, "close_check", {}, meta, { venueId, checkId });
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const header = await this.loadCheckHeader(client, venueId, checkId, "all");
        if (header.status === "closed") {
          throw fieldProblem(
            "conflict",
            "checkId",
            "check_already_closed",
            "This check is already closed.",
          );
        }
        const beforeTotals = totalsSnapshot(header);
        const paymentsBefore = await client.query<
          Pick<PaymentRow, "id" | "provider" | "provider_ref" | "amount_cents" | "status">
        >(
          `select id, provider, provider_ref, amount_cents, status
           from payment where check_id = $1 order by created_at asc, id asc`,
          [checkId],
        );
        let closed: CheckRecord;
        try {
          closed = await closeCheck(client, checkId);
        } catch (error) {
          if (error instanceof PaymentBalanceError) {
            throw new ProblemException("conflict", {
              detail: `Check balance is ${error.expectedCents - error.paidCents} cents outstanding.`,
              errors: [
                {
                  field: "checkId",
                  code: "balance_outstanding",
                  message: "The check still has an outstanding balance.",
                },
              ],
            });
          }
          throw error;
        }
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "check.closed",
          entity: "check",
          entityId: checkId,
          before: {
            checkId,
            orderId: header.order_id,
            status: header.status,
            sessionStatus: header.session_status,
            tableStatus: header.table_status,
            totals: beforeTotals,
            paymentRefs: paymentsBefore.rows.map((payment) => ({
              id: payment.id,
              provider: payment.provider,
              providerRef: payment.provider_ref,
              amountCents: payment.amount_cents,
              status: payment.status,
            })),
          },
          after: {
            checkId,
            orderId: header.order_id,
            status: "closed",
            orderStatus: "closed",
            sessionStatus: "closed",
            tableStatus: "dirty",
            totals: totalsSnapshot(closed),
            closedAt: toIsoNullable(closed.closedAt),
            paymentRefs: paymentsBefore.rows.map((payment) => ({
              id: payment.id,
              provider: payment.provider,
              providerRef: payment.provider_ref,
              amountCents: payment.amount_cents,
              status: payment.status,
            })),
          },
          meta,
        });
        const freshHeader = await this.reloadHeader(client, venueId, checkId);
        return {
          detail: await this.loadDetail(client, freshHeader),
          orderId: header.order_id,
          tableId: header.table_id,
          tableSessionId: header.table_session_id,
        };
      },
    );
    try {
      await this.realtime.publish({
        type: "table.state.changed",
        tenantId: actor.tenantId,
        venueId,
        aggregateId: result.tableId,
        actorId: actor.userId,
        traceId: meta.traceId,
        idempotencyKey: `check.closed:${checkId}`,
        payload: {
          checkId,
          orderId: result.orderId,
          tableId: result.tableId,
          tableSessionId: result.tableSessionId,
          fromState: "bill",
          toState: "dirty",
        },
      });
    } catch {
      // Realtime fan-out is best-effort.
    }
    await this.lightspeed.onCheckTransition({
      tenantId: actor.tenantId,
      venueId,
      checkId,
      status: "closed",
      actorId: actor.userId,
      meta,
    });
    return result.detail;
  }

  async reopenCheck(
    actor: Actor,
    venueId: string,
    checkId: string,
    input: ReopenCheckInput,
    meta: RequestMeta,
  ): Promise<CheckDetailDto> {
    await this.assertAccess(actor, venueId, meta);
    await this.policies.assert(actor, "reopen_closed_check", {}, meta, { venueId, checkId });
    const result = await this.database.withAppContext(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (client) => {
        const header = await this.loadCheckHeader(client, venueId, checkId, "all");
        if (header.status !== "closed") {
          throw fieldProblem("conflict", "checkId", "check_open", "This check is not closed.");
        }
        const otherOpen = await client.query<{ id: string }>(
          `select id from table_session
           where table_id = $1 and status = 'open' and id <> $2
           limit 1`,
          [header.table_id, header.table_session_id],
        );
        if (otherOpen.rows[0]) {
          throw fieldProblem(
            "conflict",
            "checkId",
            "table_reseated",
            "Cannot reopen: the table has been re-seated with a new session.",
          );
        }
        const paymentsBefore = await client.query<
          Pick<PaymentRow, "id" | "provider" | "provider_ref" | "amount_cents" | "status">
        >(
          `select id, provider, provider_ref, amount_cents, status
           from payment where check_id = $1 order by created_at asc, id asc`,
          [checkId],
        );
        const beforeTotals = totalsSnapshot(header);
        await client.query(
          `update "check"
           set status = 'open', closed_at = null, updated_at = now()
           where id = $1`,
          [checkId],
        );
        await client.query(
          `update "order"
           set status = 'open', closed_at = null
           where id = $1`,
          [header.order_id],
        );
        await client.query(
          `update table_session
           set status = 'open', closed_at = null
           where id = $1`,
          [header.table_session_id],
        );
        await client.query(`update "table" set status = 'bill', updated_at = now() where id = $1`, [
          header.table_id,
        ]);
        await client.query(
          `insert into table_state_event
             (id, tenant_id, venue_id, table_id, session_id, from_state, to_state, actor_id, reason)
           values ($1, $2, $3, $4, $5, $6, 'bill', $7, $8)`,
          [
            newId("tse"),
            actor.tenantId,
            venueId,
            header.table_id,
            header.table_session_id,
            header.table_status,
            actor.userId,
            "check_reopened",
          ],
        );
        const freshHeader = await this.reloadHeader(client, venueId, checkId);
        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "check.reopened",
          entity: "check",
          entityId: checkId,
          before: {
            checkId,
            orderId: header.order_id,
            status: "closed",
            sessionStatus: header.session_status,
            tableStatus: header.table_status,
            totals: beforeTotals,
            paymentRefs: paymentsBefore.rows.map((payment) => ({
              id: payment.id,
              provider: payment.provider,
              providerRef: payment.provider_ref,
              amountCents: payment.amount_cents,
              status: payment.status,
            })),
          },
          after: {
            checkId,
            orderId: header.order_id,
            status: "open",
            orderStatus: "open",
            sessionStatus: "open",
            tableStatus: "bill",
            reason: input.reason,
            totals: totalsSnapshot(freshHeader),
            paymentRefs: paymentsBefore.rows.map((payment) => ({
              id: payment.id,
              provider: payment.provider,
              providerRef: payment.provider_ref,
              amountCents: payment.amount_cents,
              status: payment.status,
            })),
          },
          meta,
        });
        return {
          detail: await this.loadDetail(client, freshHeader),
          orderId: header.order_id,
          tableId: header.table_id,
          tableSessionId: header.table_session_id,
        };
      },
    );
    try {
      await this.realtime.publish({
        type: "check.opened",
        tenantId: actor.tenantId,
        venueId,
        aggregateId: checkId,
        actorId: actor.userId,
        traceId: meta.traceId,
        idempotencyKey: `check.reopened:${checkId}:${Date.now()}`,
        payload: {
          checkId,
          orderId: result.orderId,
          tableId: result.tableId,
          tableSessionId: result.tableSessionId,
          reopened: true,
          reason: input.reason,
        },
      });
    } catch {
      // Realtime fan-out is best-effort.
    }
    await this.lightspeed.onCheckTransition({
      tenantId: actor.tenantId,
      venueId,
      checkId,
      status: "open",
      actorId: actor.userId,
      meta,
    });
    return result.detail;
  }
}
