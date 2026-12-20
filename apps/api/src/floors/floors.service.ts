import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { PoolClient } from "pg";
import { appendAudit } from "../audit/audit.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import type { RequestMeta } from "../auth/request-meta.js";
import { DatabaseService } from "../database/database.service.js";
import { ProblemException } from "../problem.js";
import { FloorEventsService, type FloorPublishedEvent } from "./floor-events.service.js";
import {
  type FloorCreateInput,
  type FloorJoinInput,
  type FloorJoinRecord,
  type FloorLayout,
  type FloorObject,
  type FloorObjectInput,
  type FloorSaveInput,
  type FloorSectionInput,
  type FloorSectionRecord,
  type FloorSummary,
  type FloorTableInput,
  type FloorTableRecord,
  normalizeRotation,
  summarizeFloor,
  validateFloorLayout,
} from "./floor-plan.js";

interface FloorBaseRow {
  id: string;
  tenant_id: string;
  venue_id: string;
  name: string;
  width: number;
  height: number;
  version: number;
  status: string;
  objects: unknown;
  published_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface FloorAggregateRow extends FloorBaseRow {
  sections: unknown;
  tables: unknown;
  joins: unknown;
}

interface ValidationFieldError {
  field: string;
  code: string;
  message: string;
}

const FLOOR_SELECT = `
  select f.id, f.tenant_id, f.venue_id, f.name, f.width, f.height, f.version, f.status,
         f.objects, f.published_at, f.created_at, f.updated_at,
    coalesce((
      select json_agg(json_build_object(
        'id', s.id, 'code', s.code, 'name', s.name, 'color', s.color, 'sortOrder', s.sort_order
      ) order by s.sort_order, s.code)
      from section s where s.floor_id = f.id
    ), '[]'::json) as sections,
    coalesce((
      select json_agg(json_build_object(
        'id', t.id, 'label', t.label, 'seats', t.seats, 'shape', t.shape,
        'x', t.x, 'y', t.y, 'w', t.w, 'h', t.h, 'rotation', t.rotation,
        'joinable', t.joinable, 'accessible', t.accessible, 'status', t.status,
        'sectionId', t.section_id, 'notes', t.notes
      ) order by t.label)
      from "table" t where t.floor_id = f.id
    ), '[]'::json) as tables,
    coalesce((
      select json_agg(json_build_object(
        'id', j.id, 'tableAId', j.table_a_id, 'tableBId', j.table_b_id, 'direction', j.direction
      ) order by j.created_at, j.id)
      from table_join j
      join "table" ta on ta.id = j.table_a_id
      where ta.floor_id = f.id
    ), '[]'::json) as joins
  from floor f
`;

const FLOOR_BASE_COLUMNS = `id, tenant_id, venue_id, name, width, height, version, status, objects,
  published_at, created_at, updated_at`;

const DEFAULT_SECTION_COLOR = "amber";

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function mapFloorRow(row: FloorAggregateRow): FloorLayout {
  return {
    id: row.id,
    venueId: row.venue_id,
    name: row.name,
    width: Number(row.width),
    height: Number(row.height),
    version: Number(row.version),
    status: row.status,
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    sections: asArray<FloorSectionRecord>(row.sections),
    tables: asArray<FloorTableRecord>(row.tables),
    joins: asArray<FloorJoinRecord>(row.joins),
    objects: asArray<FloorObject>(row.objects),
  };
}

function throwValidation(errors: ReadonlyArray<ValidationFieldError>): never {
  throw new ProblemException("validation", {
    detail: "The floor plan contains validation errors.",
    errors,
  });
}

function floorBaseSummary(row: FloorBaseRow): Record<string, unknown> {
  return {
    floorId: row.id,
    name: row.name,
    version: row.version,
    status: row.status,
  };
}

interface FloorContentResult {
  objects: FloorObject[];
  summary: FloorSummary;
}

async function loadForeignIds(
  client: PoolClient,
  floorId: string,
): Promise<{
  foreignSectionIds: Set<string>;
  foreignTableIds: Set<string>;
  foreignJoinIds: Set<string>;
}> {
  const sections = await client.query<{ id: string }>(
    "select id from section where floor_id <> $1",
    [floorId],
  );
  const tables = await client.query<{ id: string }>('select id from "table" where floor_id <> $1', [
    floorId,
  ]);
  const joins = await client.query<{ id: string }>(
    `select j.id from table_join j
     join "table" t on t.id = j.table_a_id
     where t.floor_id <> $1`,
    [floorId],
  );
  return {
    foreignSectionIds: new Set(sections.rows.map((row) => row.id)),
    foreignTableIds: new Set(tables.rows.map((row) => row.id)),
    foreignJoinIds: new Set(joins.rows.map((row) => row.id)),
  };
}

async function clearFloorContent(client: PoolClient, floorId: string): Promise<void> {
  await client.query(
    `delete from table_join j
     using "table" t
     where t.id = j.table_a_id and t.floor_id = $1`,
    [floorId],
  );
  await client.query('delete from "table" where floor_id = $1', [floorId]);
  await client.query("delete from section where floor_id = $1", [floorId]);
}

async function persistFloorContent(
  client: PoolClient,
  params: {
    tenantId: string;
    venueId: string;
    floorId: string;
    sectionsInput: ReadonlyArray<FloorSectionInput>;
    tablesInput: ReadonlyArray<FloorTableInput>;
    joinsInput: ReadonlyArray<FloorJoinInput>;
    objectsInput: ReadonlyArray<FloorObjectInput>;
    foreignSectionIds: ReadonlySet<string>;
    foreignTableIds: ReadonlySet<string>;
    foreignJoinIds: ReadonlySet<string>;
  },
): Promise<FloorContentResult> {
  const errors: ValidationFieldError[] = [];

  const seenCodes = new Set<string>();
  for (const [index, section] of params.sectionsInput.entries()) {
    const code = section.code.trim().toUpperCase();
    if (seenCodes.has(code)) {
      errors.push({
        field: `sections.${index}.code`,
        code: "duplicate_section_code",
        message: `Section code "${code}" is used more than once on this floor.`,
      });
    }
    seenCodes.add(code);
  }

  if (params.tablesInput.length > 0 && params.sectionsInput.length === 0) {
    errors.push({
      field: "sections",
      code: "section_required",
      message: "Add at least one section before placing tables.",
    });
  }

  const duplicateLabels = new Map<string, string>();
  for (const [index, table] of params.tablesInput.entries()) {
    const key = table.label.trim().toLowerCase();
    if (duplicateLabels.has(key)) {
      errors.push({
        field: `tables.${index}.label`,
        code: "duplicate_label",
        message: `Table label "${table.label.trim()}" is used more than once on this floor.`,
      });
    }
    duplicateLabels.set(key, table.label);
  }

  const inputSectionIds = new Set<string>();
  for (const section of params.sectionsInput) {
    if (!section.id) {
      continue;
    }
    if (inputSectionIds.has(section.id)) {
      errors.push({
        field: "sections",
        code: "duplicate_section_id",
        message: "Each section must have a unique id.",
      });
    }
    inputSectionIds.add(section.id);
  }
  const inputTableIds = new Set<string>();
  for (const table of params.tablesInput) {
    if (!table.id) {
      continue;
    }
    if (inputTableIds.has(table.id)) {
      errors.push({
        field: "tables",
        code: "duplicate_table_id",
        message: "Each table must have a unique id.",
      });
    }
    inputTableIds.add(table.id);
  }

  if (errors.length > 0) {
    throwValidation(errors);
  }

  const sectionIdMap = new Map<string, string>();
  const usedSectionIds = new Set<string>();
  const sectionRows: Array<{ id: string; section: FloorSectionInput; sortOrder: number }> = [];
  for (const [index, section] of params.sectionsInput.entries()) {
    let id: string;
    if (
      section.id &&
      !params.foreignSectionIds.has(section.id) &&
      !usedSectionIds.has(section.id)
    ) {
      id = section.id;
    } else {
      id = newId("sec");
    }
    usedSectionIds.add(id);
    if (section.id && !sectionIdMap.has(section.id)) {
      sectionIdMap.set(section.id, id);
    }
    sectionRows.push({
      id,
      section,
      sortOrder: section.sortOrder ?? index + 1,
    });
  }
  const firstSectionId = sectionRows[0]?.id;

  const tableIdMap = new Map<string, string>();
  const usedTableIds = new Set<string>();
  const tableRows: Array<{
    id: string;
    table: FloorTableInput;
    sectionId: string;
  }> = [];
  for (const table of params.tablesInput) {
    let sectionId: string | undefined;
    if (table.sectionId) {
      sectionId = sectionIdMap.get(table.sectionId);
      if (!sectionId) {
        errors.push({
          field: "tables",
          code: "section_not_found",
          message: `Table "${table.label}" references an unknown section.`,
        });
        continue;
      }
    } else {
      sectionId = firstSectionId;
    }
    if (!sectionId) {
      errors.push({
        field: "tables",
        code: "section_required",
        message: `Table "${table.label}" needs a section.`,
      });
      continue;
    }
    let id: string;
    if (table.id && !params.foreignTableIds.has(table.id) && !usedTableIds.has(table.id)) {
      id = table.id;
    } else {
      id = newId("tbl");
    }
    usedTableIds.add(id);
    if (table.id && !tableIdMap.has(table.id)) {
      tableIdMap.set(table.id, id);
    }
    tableRows.push({ id, table, sectionId });
  }

  const joinRows: Array<{
    id: string;
    join: FloorJoinInput;
    tableAId: string;
    tableBId: string;
  }> = [];
  const seenJoinPairs = new Set<string>();
  const usedJoinIds = new Set<string>();
  for (const join of params.joinsInput) {
    if (join.tableAId === join.tableBId) {
      errors.push({
        field: "joins",
        code: "invalid_join",
        message: "A table cannot be joined to itself.",
      });
      continue;
    }
    const tableAId = tableIdMap.get(join.tableAId);
    const tableBId = tableIdMap.get(join.tableBId);
    if (!tableAId || !tableBId) {
      errors.push({
        field: "joins",
        code: "invalid_join",
        message: "Join references a table that is not on this floor.",
      });
      continue;
    }
    const pairKey = [tableAId, tableBId].sort().join("|");
    if (seenJoinPairs.has(pairKey)) {
      errors.push({
        field: "joins",
        code: "duplicate_join",
        message: "The same two tables are joined more than once.",
      });
      continue;
    }
    seenJoinPairs.add(pairKey);
    let id: string;
    if (join.id && !params.foreignJoinIds.has(join.id) && !usedJoinIds.has(join.id)) {
      id = join.id;
    } else {
      id = newId("tjn");
    }
    usedJoinIds.add(id);
    joinRows.push({ id, join, tableAId, tableBId });
  }

  const usedObjectIds = new Set<string>();
  const objects: FloorObject[] = [];
  for (const object of params.objectsInput) {
    let sectionId: string | undefined;
    if (object.sectionId) {
      sectionId = sectionIdMap.get(object.sectionId);
      if (!sectionId) {
        errors.push({
          field: "objects",
          code: "section_not_found",
          message: "A section object references an unknown section.",
        });
        continue;
      }
    }
    let id: string;
    if (object.id && !usedObjectIds.has(object.id)) {
      id = object.id;
    } else {
      id = newId("obj");
    }
    usedObjectIds.add(id);
    const clean: FloorObject = {
      id,
      kind: object.kind,
      x: Math.round(object.x),
      y: Math.round(object.y),
      w: Math.round(object.w),
      h: Math.round(object.h),
      rotation: normalizeRotation(object.rotation ?? 0),
    };
    if (object.label !== undefined) {
      clean.label = object.label;
    }
    if (object.color !== undefined) {
      clean.color = object.color;
    }
    if (sectionId !== undefined) {
      clean.sectionId = sectionId;
    }
    objects.push(clean);
  }

  if (errors.length > 0) {
    throwValidation(errors);
  }

  for (const row of sectionRows) {
    await client.query(
      `insert into section (id, tenant_id, venue_id, floor_id, code, name, color, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        row.id,
        params.tenantId,
        params.venueId,
        params.floorId,
        row.section.code.trim().toUpperCase(),
        row.section.name.trim(),
        row.section.color?.trim() || DEFAULT_SECTION_COLOR,
        row.sortOrder,
      ],
    );
  }

  for (const row of tableRows) {
    await client.query(
      `insert into "table"
         (id, tenant_id, venue_id, floor_id, section_id, label, seats, shape, x, y, w, h,
          rotation, joinable, accessible, status, notes)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
      [
        row.id,
        params.tenantId,
        params.venueId,
        params.floorId,
        row.sectionId,
        row.table.label.trim(),
        row.table.seats,
        row.table.shape?.trim() || "rect",
        Math.round(row.table.x),
        Math.round(row.table.y),
        Math.round(row.table.w),
        Math.round(row.table.h),
        normalizeRotation(row.table.rotation ?? 0),
        row.table.joinable ?? false,
        row.table.accessible ?? false,
        row.table.status?.trim() || "available",
        row.table.notes?.trim() ? row.table.notes.trim() : null,
      ],
    );
  }

  for (const row of joinRows) {
    await client.query(
      `insert into table_join (id, tenant_id, venue_id, table_a_id, table_b_id, direction)
       values ($1, $2, $3, $4, $5, $6)`,
      [
        row.id,
        params.tenantId,
        params.venueId,
        row.tableAId,
        row.tableBId,
        row.join.direction ?? "horizontal",
      ],
    );
  }

  return {
    objects,
    summary: {
      sections: sectionRows.length,
      tables: tableRows.length,
      seats: tableRows.reduce((sum, row) => sum + row.table.seats, 0),
      joins: joinRows.length,
    },
  };
}

@Injectable()
export class FloorsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PolicyService) private readonly policies: PolicyService,
    @Inject(FloorEventsService) private readonly events: FloorEventsService,
  ) {}

  private async loadLayoutById(client: PoolClient, floorId: string): Promise<FloorLayout | null> {
    const result = await client.query<FloorAggregateRow>(`${FLOOR_SELECT} where f.id = $1`, [
      floorId,
    ]);
    const row = result.rows[0];
    return row ? mapFloorRow(row) : null;
  }

  private async requireFloor(
    client: PoolClient,
    venueId: string,
    floorId: string,
    forUpdate = false,
  ): Promise<FloorBaseRow> {
    const result = await client.query<FloorBaseRow>(
      `select ${FLOOR_BASE_COLUMNS}
       from floor
       where id = $1 and venue_id = $2
       ${forUpdate ? "for update" : ""}`,
      [floorId, venueId],
    );
    const row = result.rows[0];
    if (!row) {
      throw new ProblemException("not_found", { detail: "Floor not found." });
    }
    return row;
  }

  private async assertUniqueNameVersion(
    client: PoolClient,
    venueId: string,
    name: string,
    version: number,
    excludeId: string | null,
  ): Promise<void> {
    const result = await client.query<{ id: string }>(
      `select id from floor
       where venue_id = $1 and name = $2 and version = $3
         and ($4::text is null or id <> $4)
       limit 1`,
      [venueId, name, version, excludeId],
    );
    if (result.rows.length > 0) {
      throw new ProblemException("conflict", {
        detail: `A floor named "${name}" already exists at version ${version}.`,
      });
    }
  }

  private async requireEditPermission(
    actor: Actor,
    venueId: string,
    meta: RequestMeta,
  ): Promise<void> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    await this.policies.assert(actor, "edit_publish_floor_plan", {}, meta, { venueId });
  }

  async listFloors(
    actor: Actor,
    venueId: string,
    includeDrafts: boolean,
    meta: RequestMeta,
  ): Promise<FloorLayout[]> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    if (includeDrafts) {
      await this.policies.assert(actor, "edit_publish_floor_plan", {}, meta, { venueId });
    }
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const result = includeDrafts
        ? await client.query<FloorAggregateRow>(
            `${FLOOR_SELECT}
             where f.venue_id = $1
             order by f.name asc, f.version desc`,
            [venueId],
          )
        : await client.query<FloorAggregateRow>(
            `${FLOOR_SELECT}
             where f.venue_id = $1 and f.status = 'published'
               and f.version = (
                 select max(f2.version) from floor f2
                 where f2.venue_id = f.venue_id and f2.name = f.name and f2.status = 'published'
               )
             order by f.name asc`,
            [venueId],
          );
      return result.rows.map(mapFloorRow);
    });
  }

  async getFloor(
    actor: Actor,
    venueId: string,
    floorId: string,
    meta: RequestMeta,
  ): Promise<FloorLayout> {
    await this.policies.assertVenueAccess(actor, venueId, meta);
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const floorRow = await this.requireFloor(client, venueId, floorId);
      if (floorRow.status === "draft") {
        await this.policies.assert(actor, "edit_publish_floor_plan", {}, meta, { venueId });
      }
      const layout = await this.loadLayoutById(client, floorId);
      if (!layout) {
        throw new ProblemException("not_found", { detail: "Floor not found." });
      }
      return layout;
    });
  }

  async createFloor(
    actor: Actor,
    venueId: string,
    input: FloorCreateInput,
    meta: RequestMeta,
  ): Promise<FloorLayout> {
    await this.requireEditPermission(actor, venueId, meta);
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const existing = await client.query<{ id: string }>(
        "select id from floor where venue_id = $1 and name = $2 limit 1",
        [venueId, input.name],
      );
      if (existing.rows.length > 0) {
        throw new ProblemException("conflict", {
          detail: `A floor named "${input.name}" already exists.`,
        });
      }

      const sectionsInput: FloorSectionInput[] =
        input.sections && input.sections.length > 0
          ? input.sections
          : [
              {
                code: "A",
                name: "Salle",
                color: DEFAULT_SECTION_COLOR,
                sortOrder: 1,
              },
            ];
      const tablesInput = input.tables ?? [];
      const joinsInput = input.joins ?? [];
      const objectsInput = input.objects ?? [];

      const floorId = newId("flr");
      const width = input.width ?? 1200;
      const height = input.height ?? 800;
      const foreign = await loadForeignIds(client, floorId);
      await client.query(
        `insert into floor
           (id, tenant_id, venue_id, name, width, height, version, status, objects)
         values ($1, $2, $3, $4, $5, $6, 1, 'draft', '[]'::jsonb)`,
        [floorId, actor.tenantId, venueId, input.name, width, height],
      );

      const content = await persistFloorContent(client, {
        tenantId: actor.tenantId,
        venueId,
        floorId,
        sectionsInput,
        tablesInput,
        joinsInput,
        objectsInput,
        ...foreign,
      });
      await client.query(
        `update floor
         set objects = $2::jsonb, updated_at = now()
         where id = $1`,
        [floorId, JSON.stringify(content.objects)],
      );

      await appendAudit(client, {
        tenantId: actor.tenantId,
        venueId,
        actorId: actor.userId,
        action: "floor.created",
        entity: "floor",
        entityId: floorId,
        after: {
          floorId,
          name: input.name,
          version: 1,
          status: "draft",
          ...content.summary,
        },
        meta,
      });

      const layout = await this.loadLayoutById(client, floorId);
      if (!layout) {
        throw new ProblemException("internal", { detail: "Floor could not be loaded." });
      }
      return layout;
    });
  }

  async saveFloor(
    actor: Actor,
    venueId: string,
    floorId: string,
    input: FloorSaveInput,
    meta: RequestMeta,
  ): Promise<FloorLayout> {
    await this.requireEditPermission(actor, venueId, meta);
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const source = await this.requireFloor(client, venueId, floorId, true);
      let target: FloorBaseRow;
      let name: string;
      let width: number;
      let height: number;
      let createdNewDraft = false;

      if (source.status === "published") {
        const existingDraft = await client.query<FloorBaseRow>(
          `select ${FLOOR_BASE_COLUMNS}
           from floor
           where venue_id = $1 and name = $2 and status = 'draft'
           order by version desc
           limit 1
           for update`,
          [venueId, source.name],
        );
        if (existingDraft.rows[0]) {
          target = existingDraft.rows[0];
          name = input.name ?? target.name;
          width = input.width ?? target.width;
          height = input.height ?? target.height;
          await this.assertUniqueNameVersion(client, venueId, name, target.version, target.id);
        } else {
          const maxResult = await client.query<{ max_version: number }>(
            `select coalesce(max(version), 0)::int as max_version
             from floor where venue_id = $1 and name = $2`,
            [venueId, source.name],
          );
          const nextVersion = (maxResult.rows[0]?.max_version ?? 0) + 1;
          name = input.name ?? source.name;
          width = input.width ?? source.width;
          height = input.height ?? source.height;
          await this.assertUniqueNameVersion(client, venueId, name, nextVersion, null);
          const newFloorId = newId("flr");
          const inserted = await client.query<FloorBaseRow>(
            `insert into floor
               (id, tenant_id, venue_id, name, width, height, version, status, objects)
             values ($1, $2, $3, $4, $5, $6, $7, 'draft', '[]'::jsonb)
             returning ${FLOOR_BASE_COLUMNS}`,
            [newFloorId, actor.tenantId, venueId, name, width, height, nextVersion],
          );
          const insertedRow = inserted.rows[0];
          if (!insertedRow) {
            throw new ProblemException("internal", { detail: "Floor draft could not be created." });
          }
          target = insertedRow;
          createdNewDraft = true;
        }
      } else if (source.status === "draft") {
        target = source;
        name = input.name ?? source.name;
        width = input.width ?? source.width;
        height = input.height ?? source.height;
        await this.assertUniqueNameVersion(client, venueId, name, target.version, target.id);
      } else {
        throw new ProblemException("conflict", {
          detail: `Floor status "${source.status}" cannot be edited.`,
        });
      }

      // A partial PUT (for example a rename) preserves the source content. A
      // new draft clones the published source content when content is omitted.
      const preservedLayout = await this.loadLayoutById(
        client,
        createdNewDraft ? source.id : target.id,
      );
      if (!preservedLayout) {
        throw new ProblemException("internal", { detail: "Floor layout could not be loaded." });
      }
      const sectionsInput: FloorSectionInput[] =
        input.sections ??
        preservedLayout.sections.map((item) => ({
          id: item.id,
          code: item.code,
          name: item.name,
          color: item.color,
          sortOrder: item.sortOrder,
        }));
      const tablesInput: FloorTableInput[] =
        input.tables ??
        preservedLayout.tables.map((item) => ({
          id: item.id,
          label: item.label,
          seats: item.seats,
          shape: item.shape,
          x: item.x,
          y: item.y,
          w: item.w,
          h: item.h,
          rotation: item.rotation,
          joinable: item.joinable,
          accessible: item.accessible,
          status: item.status,
          sectionId: item.sectionId,
          notes: item.notes,
        }));
      const joinsInput: FloorJoinInput[] =
        input.joins ??
        preservedLayout.joins.map((item) => ({
          id: item.id,
          tableAId: item.tableAId,
          tableBId: item.tableBId,
          direction:
            item.direction === "vertical" ? ("vertical" as const) : ("horizontal" as const),
        }));
      const objectsInput: FloorObjectInput[] =
        input.objects ??
        preservedLayout.objects.map((item) => ({
          id: item.id,
          kind: item.kind,
          x: item.x,
          y: item.y,
          w: item.w,
          h: item.h,
          rotation: item.rotation,
          ...(item.label !== undefined ? { label: item.label } : {}),
          ...(item.color !== undefined ? { color: item.color } : {}),
          ...(item.sectionId !== undefined ? { sectionId: item.sectionId } : {}),
        }));

      const foreign = await loadForeignIds(client, target.id);
      await clearFloorContent(client, target.id);

      const content = await persistFloorContent(client, {
        tenantId: actor.tenantId,
        venueId,
        floorId: target.id,
        sectionsInput,
        tablesInput,
        joinsInput,
        objectsInput,
        ...foreign,
      });

      await client.query(
        `update floor
         set name = $2, width = $3, height = $4, objects = $5::jsonb, updated_at = now()
         where id = $1`,
        [target.id, name, width, height, JSON.stringify(content.objects)],
      );

      const layout = await this.loadLayoutById(client, target.id);
      if (!layout) {
        throw new ProblemException("internal", { detail: "Floor layout could not be loaded." });
      }

      await appendAudit(client, {
        tenantId: actor.tenantId,
        venueId,
        actorId: actor.userId,
        action: "floor.draft_saved",
        entity: "floor",
        entityId: layout.id,
        before: floorBaseSummary(source),
        after: {
          floorId: layout.id,
          name: layout.name,
          version: layout.version,
          status: layout.status,
          ...summarizeFloor(layout),
        },
        meta,
      });

      return layout;
    });
  }

  async publishFloor(
    actor: Actor,
    venueId: string,
    floorId: string,
    meta: RequestMeta,
  ): Promise<FloorLayout> {
    await this.requireEditPermission(actor, venueId, meta);
    const outcome = await this.database.withAppContext(
      { tenantId: actor.tenantId },
      async (client) => {
        const floor = await this.requireFloor(client, venueId, floorId, true);
        if (floor.status === "published") {
          throw new ProblemException("conflict", {
            detail: "This floor version is already published.",
          });
        }
        if (floor.status !== "draft") {
          throw new ProblemException("conflict", {
            detail: `Floor status "${floor.status}" cannot be published.`,
          });
        }
        const layout = await this.loadLayoutById(client, floorId);
        if (!layout) {
          throw new ProblemException("not_found", { detail: "Floor not found." });
        }

        const validation = validateFloorLayout(layout);
        if (validation.errors.length > 0) {
          throwValidation(
            validation.errors.map((issue) => ({
              field: issue.field,
              code: issue.code,
              message: issue.message,
            })),
          );
        }

        const previous = await client.query<{
          id: string;
          version: number;
          published_at: Date | null;
        }>(
          `select id, version, published_at
           from floor
           where venue_id = $1 and name = $2 and status = 'published' and id <> $3
           order by version desc
           limit 1`,
          [venueId, layout.name, floorId],
        );
        const previousRow = previous.rows[0];

        const updated = await client.query<{ published_at: Date }>(
          `update floor
           set status = 'published', published_at = now(), updated_at = now()
           where id = $1
           returning published_at`,
          [floorId],
        );
        const publishedAt = updated.rows[0]?.published_at ?? new Date();
        const publishedIso = new Date(publishedAt).toISOString();
        const summary = summarizeFloor(layout);

        await appendAudit(client, {
          tenantId: actor.tenantId,
          venueId,
          actorId: actor.userId,
          action: "floor.published",
          entity: "floor",
          entityId: floorId,
          before: previousRow
            ? {
                floorId: previousRow.id,
                version: previousRow.version,
                publishedAt: previousRow.published_at
                  ? new Date(previousRow.published_at).toISOString()
                  : null,
              }
            : null,
          after: {
            floorId,
            name: layout.name,
            version: layout.version,
            status: "published",
            publishedAt: publishedIso,
            ...summary,
          },
          meta,
        });

        const published = await this.loadLayoutById(client, floorId);
        if (!published) {
          throw new ProblemException("internal", {
            detail: "Published floor could not be loaded.",
          });
        }
        const event: FloorPublishedEvent = {
          type: "floor.published",
          venueId,
          floorId,
          name: published.name,
          version: published.version,
          publishedAt: publishedIso,
          summary,
        };
        return { layout: published, event };
      },
    );
    this.events.publish(venueId, outcome.event);
    return outcome.layout;
  }

  async deleteFloor(
    actor: Actor,
    venueId: string,
    floorId: string,
    meta: RequestMeta,
  ): Promise<{ id: string; deleted: true }> {
    await this.requireEditPermission(actor, venueId, meta);
    return this.database.withAppContext({ tenantId: actor.tenantId }, async (client) => {
      const floor = await this.requireFloor(client, venueId, floorId, true);
      if (floor.status === "published") {
        throw new ProblemException("conflict", {
          detail: "Published floor versions are immutable and cannot be deleted; delete the draft.",
        });
      }
      const layout = await this.loadLayoutById(client, floorId);
      const summary = layout
        ? summarizeFloor(layout)
        : { sections: 0, tables: 0, seats: 0, joins: 0 };
      await clearFloorContent(client, floorId);
      await client.query("delete from floor where id = $1", [floorId]);
      await appendAudit(client, {
        tenantId: actor.tenantId,
        venueId,
        actorId: actor.userId,
        action: "floor.deleted",
        entity: "floor",
        entityId: floorId,
        before: { ...floorBaseSummary(floor), ...summary },
        meta,
      });
      return { id: floorId, deleted: true as const };
    });
  }
}
