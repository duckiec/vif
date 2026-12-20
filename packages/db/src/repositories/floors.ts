import type { PoolClient } from "pg";

export interface FloorTable {
  id: string;
  label: string;
  seats: number;
  shape: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  joinable: boolean;
  accessible: boolean;
  status: string;
  sectionId: string;
  notes: string | null;
}

export interface FloorSection {
  id: string;
  code: string;
  name: string;
  color: string;
  sortOrder: number;
}

export interface FloorLayout {
  id: string;
  name: string;
  width: number;
  height: number;
  version: number;
  status: string;
  sections: FloorSection[];
  tables: FloorTable[];
}

interface FloorRow {
  id: string;
  name: string;
  width: number;
  height: number;
  version: number;
  status: string;
  sections: FloorSection[];
  tables: FloorTable[];
}

const FLOOR_SELECT = `
  select f.id, f.name, f.width, f.height, f.version, f.status,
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
    ), '[]'::json) as tables
  from floor f
`;

/** Returns the latest published version of each room for a venue. */
export async function listPublishedFloors(
  client: PoolClient,
  venueId: string,
): Promise<FloorLayout[]> {
  const result = await client.query<FloorRow>(
    `${FLOOR_SELECT}
     where f.venue_id = $1 and f.status = 'published'
       and f.version = (
         select max(f2.version) from floor f2
         where f2.venue_id = f.venue_id and f2.name = f.name and f2.status = 'published'
       )
     order by f.name`,
    [venueId],
  );
  return result.rows;
}

/** Returns a single floor version (draft or published) with sections and tables. */
export async function getFloorLayout(
  client: PoolClient,
  floorId: string,
): Promise<FloorLayout | null> {
  const result = await client.query<FloorRow>(`${FLOOR_SELECT} where f.id = $1`, [floorId]);
  return result.rows[0] ?? null;
}
