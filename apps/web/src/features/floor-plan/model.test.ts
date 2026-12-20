import { describe, expect, it } from "vitest";
import {
  activeLayoutForRoom,
  addJoinToLayout,
  alignTables,
  areTablesAdjacent,
  cloneLayout,
  computeSectionBounds,
  createSectionDraft,
  createTableDraft,
  distributeTables,
  GRID_SIZE,
  JOIN_ADJACENCY_THRESHOLD_PX,
  latestPublishedLayouts,
  layoutsEqual,
  moveTables,
  nextFloorName,
  nextTableLabel,
  normalizeRotation,
  PALETTE_TABLE_DEFAULTS,
  pushHistory,
  rectsOverlap,
  redoHistory,
  removeSectionFromLayout,
  removeTablesFromLayout,
  roomNamesFromLayouts,
  saveBlockingErrors,
  snapValue,
  summarizeFloor,
  tableBounds,
  toFloorSavePayload,
  UNDO_LIMIT,
  undoHistory,
  upsertLayout,
  validateFloorLayout,
  versionsForRoom,
} from "./model";
import type { FloorLayout, FloorObject, FloorSection, FloorTable } from "./types";

function section(overrides: Partial<FloorSection> = {}): FloorSection {
  return {
    id: "sec_A",
    code: "A",
    name: "Façade",
    color: "amber",
    sortOrder: 1,
    ...overrides,
  };
}

function table(overrides: Partial<FloorTable> = {}): FloorTable {
  return {
    id: "tbl_1",
    label: "D01",
    seats: 4,
    shape: "square",
    x: 80,
    y: 80,
    w: 128,
    h: 96,
    rotation: 0,
    joinable: false,
    accessible: false,
    status: "available",
    sectionId: "sec_A",
    notes: null,
    ...overrides,
  };
}

function layout(overrides: Partial<FloorLayout> = {}): FloorLayout {
  return {
    id: "flr_1",
    venueId: "ven_1",
    name: "Salle",
    width: 1200,
    height: 800,
    version: 1,
    status: "draft",
    publishedAt: null,
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
    sections: [section()],
    tables: [table()],
    joins: [],
    objects: [],
    ...overrides,
  };
}

describe("floor plan geometry and snapping", () => {
  it("snaps to the 8 px grid and normalizes rotations", () => {
    expect(GRID_SIZE).toBe(8);
    expect(snapValue(13)).toBe(16);
    expect(snapValue(11)).toBe(8);
    expect(snapValue(-3)).toBe(0);
    expect(normalizeRotation(-45)).toBe(315);
    expect(normalizeRotation(725)).toBe(5);
  });

  it("computes rotated bounds and overlap both axis-aligned and rotated", () => {
    expect(tableBounds(table())).toEqual({ x: 80, y: 80, w: 128, h: 96 });
    const rotated = tableBounds(table({ rotation: 90, w: 128, h: 96 }));
    expect(rotated.w).toBeCloseTo(96, 5);
    expect(rotated.h).toBeCloseTo(128, 5);
    expect(rectsOverlap({ x: 0, y: 0, w: 100, h: 100 }, { x: 100, y: 0, w: 100, h: 100 })).toBe(
      false,
    );
    expect(rectsOverlap({ x: 0, y: 0, w: 100, h: 100 }, { x: 90, y: 10, w: 100, h: 100 })).toBe(
      true,
    );
  });

  it("treats tables within 64 px with overlapping edge as adjacent and far tables as not", () => {
    expect(JOIN_ADJACENCY_THRESHOLD_PX).toBe(64);
    // D02/D03 style banquette pair (14 px gap).
    expect(areTablesAdjacent(table({ x: 60, w: 96 }), table({ id: "tbl_2", x: 170, w: 96 }))).toBe(
      true,
    );
    // PAT01/PAT02 style patio pair (44 px gap).
    expect(areTablesAdjacent(table({ x: 100, w: 96 }), table({ id: "tbl_2", x: 240, w: 96 }))).toBe(
      true,
    );
    // Vertical adjacency.
    expect(
      areTablesAdjacent(table({ x: 100, y: 100 }), table({ id: "tbl_2", x: 100, y: 208 })),
    ).toBe(true);
    // 65 px gap is outside threshold.
    expect(areTablesAdjacent(table({ x: 0, w: 96 }), table({ id: "tbl_2", x: 161, w: 96 }))).toBe(
      false,
    );
    // Diagonal corners without overlapping projection are not adjacent.
    expect(
      areTablesAdjacent(
        table({ x: 0, y: 0, w: 96, h: 96 }),
        table({ id: "tbl_2", x: 130, y: 130, w: 96, h: 96 }),
      ),
    ).toBe(false);
  });
});

describe("floor plan validation", () => {
  it("accepts a valid layout and summarizes counts", () => {
    const valid = layout({
      tables: [
        table({ id: "tbl_1", label: "D01", x: 80, y: 80 }),
        table({ id: "tbl_2", label: "D02", x: 208, y: 80, seats: 2 }),
      ],
      joins: [{ id: "tjn_1", tableAId: "tbl_1", tableBId: "tbl_2", direction: "horizontal" }],
    });
    expect(validateFloorLayout(valid)).toEqual({ errors: [], warnings: [] });
    expect(summarizeFloor(valid)).toEqual({ sections: 1, tables: 2, seats: 6, joins: 1 });
  });

  it("reports overlapping tables with both labels and params", () => {
    const result = validateFloorLayout(
      layout({
        tables: [
          table({ id: "tbl_1", label: "D04", x: 100, y: 100 }),
          table({ id: "tbl_2", label: "D05", x: 160, y: 130 }),
        ],
      }),
    );
    const overlap = result.errors.find((error) => error.code === "overlapping_tables");
    expect(overlap).toMatchObject({
      code: "overlapping_tables",
      params: { first: "D04", second: "D05" },
      labels: ["D04", "D05"],
    });
    expect(overlap?.message).toContain("D04");
    expect(overlap?.message).toContain("D05");
  });

  it("reports duplicate labels case-insensitively, zero seats, and outside bounds", () => {
    const result = validateFloorLayout(
      layout({
        width: 400,
        height: 300,
        tables: [
          table({ id: "tbl_1", label: "D04", x: 100, y: 100 }),
          table({ id: "tbl_2", label: "d04", x: 300, y: 240, seats: 0 }),
          table({ id: "tbl_3", label: "D06", x: -10, y: 10, seats: 2 }),
        ],
      }),
    );
    const codes = result.errors.map((error) => error.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        "duplicate_label",
        "zero_seats",
        "outside_floor_bounds",
        "overlapping_tables",
      ]),
    );
    expect(result.errors.find((error) => error.code === "duplicate_label")?.params).toEqual({
      label: "d04",
      other: "D04",
    });
    expect(result.errors.find((error) => error.code === "zero_seats")?.params).toEqual({
      label: "d04",
    });
  });

  it("flags non-adjacent, self, duplicate, and missing-table joins", () => {
    const result = validateFloorLayout(
      layout({
        tables: [
          table({ id: "tbl_1", label: "D01", x: 80, y: 80 }),
          table({ id: "tbl_2", label: "D02", x: 900, y: 600 }),
        ],
        joins: [
          { id: "tjn_far", tableAId: "tbl_1", tableBId: "tbl_2", direction: "horizontal" },
          { id: "tjn_self", tableAId: "tbl_1", tableBId: "tbl_1", direction: "horizontal" },
          {
            id: "tjn_missing",
            tableAId: "tbl_1",
            tableBId: "tbl_missing",
            direction: "horizontal",
          },
        ],
      }),
    );
    const far = result.errors.find((error) => error.code === "non_adjacent_join");
    expect(far?.params).toEqual({ first: "D01", second: "D02" });
    expect(far?.message).toContain("D01");
    expect(far?.message).toContain("D02");
    expect(result.errors.filter((error) => error.code === "invalid_join")).toHaveLength(2);
  });

  it("exposes save-blocking structural errors separately from publish-only geometry errors", () => {
    const draftWithOverlap = layout({
      tables: [
        table({ id: "tbl_1", label: "D01", x: 100, y: 100 }),
        table({ id: "tbl_2", label: "D02", x: 120, y: 120 }),
      ],
    });
    expect(validateFloorLayout(draftWithOverlap).errors.length).toBeGreaterThan(0);
    expect(saveBlockingErrors(draftWithOverlap)).toEqual([]);

    const duplicate = layout({
      tables: [
        table({ id: "tbl_1", label: "D01", x: 10, y: 10 }),
        table({ id: "tbl_2", label: "D01", x: 300, y: 10 }),
      ],
    });
    expect(saveBlockingErrors(duplicate).map((error) => error.code)).toContain("duplicate_label");
  });
});

describe("undo/redo history", () => {
  it("restores 50 steps and redoes them, with limit trimming", () => {
    let history = { past: [] as FloorLayout[], present: layout(), future: [] as FloorLayout[] };
    for (let step = 1; step <= UNDO_LIMIT; step += 1) {
      const next = cloneLayout(history.present);
      next.tables = [{ ...table({ id: "tbl_1", label: `T${step}`, x: step * 8 }) }];
      history = pushHistory(history, next, UNDO_LIMIT, layoutsEqual);
    }
    expect(history.past).toHaveLength(UNDO_LIMIT);
    for (let step = 0; step < UNDO_LIMIT; step += 1) {
      history = undoHistory(history);
    }
    expect(history.present.tables[0]?.x).toBe(80);
    expect(history.present.tables[0]?.label).toBe("D01");
    expect(history.future).toHaveLength(UNDO_LIMIT);
    for (let step = 0; step < UNDO_LIMIT; step += 1) {
      history = redoHistory(history);
    }
    expect(history.present.tables[0]?.x).toBe(UNDO_LIMIT * 8);
    expect(history.future).toHaveLength(0);

    history = pushHistory(history, layout({ name: "Étage 2" }), UNDO_LIMIT, layoutsEqual);
    for (let step = 0; step < UNDO_LIMIT + 5; step += 1) {
      history = pushHistory(
        history,
        layout({ name: `Étage ${step + 3}` }),
        UNDO_LIMIT,
        layoutsEqual,
      );
    }
    expect(history.past).toHaveLength(UNDO_LIMIT);
  });

  it("ignores no-op transitions and undo/redo at the ends", () => {
    const initial = { past: [], present: layout(), future: [] };
    expect(pushHistory(initial, layout(), UNDO_LIMIT, layoutsEqual)).toBe(initial);
    expect(undoHistory(initial)).toBe(initial);
    expect(redoHistory(initial)).toBe(initial);
  });
});

describe("multi-select editing helpers", () => {
  it("nudges and snaps selected tables without touching others", () => {
    const base = layout({
      tables: [
        table({ id: "tbl_1", label: "T01", x: 80, y: 80 }),
        table({ id: "tbl_2", label: "T02", x: 300, y: 80 }),
        table({ id: "tbl_3", label: "T03", x: 520, y: 80 }),
      ],
    });
    const nudged = moveTables(base, ["tbl_1", "tbl_2"], 1, 8);
    expect(nudged.tables.map((item) => [item.x, item.y])).toEqual([
      [81, 88],
      [301, 88],
      [520, 80],
    ]);
    const snapped = moveTables(base, ["tbl_1"], 13, 5, { snap: true });
    expect(snapped.tables[0]?.x).toBe(96);
    expect(snapped.tables[0]?.y).toBe(88);
  });

  it("aligns selected tables left/center/right/top/middle/bottom", () => {
    const base = layout({
      tables: [
        table({ id: "tbl_1", label: "T01", x: 80, y: 80, w: 100, h: 80 }),
        table({ id: "tbl_2", label: "T02", x: 240, y: 200, w: 100, h: 80 }),
        table({ id: "tbl_3", label: "T03", x: 400, y: 360, w: 100, h: 80 }),
      ],
    });
    expect(alignTables(base, ["tbl_1", "tbl_2"], "left").tables.map((t) => t.x)).toEqual([
      80, 80, 400,
    ]);
    expect(alignTables(base, ["tbl_1", "tbl_2"], "right").tables.map((t) => t.x)).toEqual([
      240, 240, 400,
    ]);
    expect(alignTables(base, ["tbl_1", "tbl_2"], "centerX").tables.map((t) => t.x)).toEqual([
      160, 160, 400,
    ]);
    expect(alignTables(base, ["tbl_1", "tbl_2"], "bottom").tables.map((t) => t.y)).toEqual([
      200, 200, 360,
    ]);
    expect(alignTables(base, ["tbl_1", "tbl_2"], "middleY").tables.map((t) => t.y)).toEqual([
      140, 140, 360,
    ]);
  });

  it("distributes three or more tables evenly while keeping the outer pair fixed", () => {
    const base = layout({
      tables: [
        table({ id: "tbl_1", label: "T01", x: 0, y: 0, w: 80, h: 80 }),
        table({ id: "tbl_2", label: "T02", x: 100, y: 0, w: 80, h: 80 }),
        table({ id: "tbl_3", label: "T03", x: 400, y: 0, w: 80, h: 80 }),
      ],
    });
    const distributed = distributeTables(base, ["tbl_1", "tbl_2", "tbl_3"], "horizontal");
    // Span 0..480, total width 240, gap = 120 -> positions 0, 200, 400.
    expect(distributed.tables.map((t) => t.x)).toEqual([0, 200, 400]);
    const verticalBase = layout({
      tables: [
        table({ id: "tbl_1", label: "T01", x: 0, y: 0, w: 80, h: 80 }),
        table({ id: "tbl_2", label: "T02", x: 0, y: 90, w: 80, h: 80 }),
        table({ id: "tbl_3", label: "T03", x: 0, y: 400, w: 80, h: 80 }),
      ],
    });
    expect(
      distributeTables(verticalBase, ["tbl_1", "tbl_2", "tbl_3"], "vertical").tables.map(
        (t) => t.y,
      ),
    ).toEqual([0, 200, 400]);
  });

  it("joins tables, removes joins with tables, and removes section objects with sections", () => {
    const base = layout({
      tables: [
        table({ id: "tbl_1", label: "T01", x: 80, y: 80 }),
        table({ id: "tbl_2", label: "T02", x: 60, y: 220 }),
      ],
    });
    const joined = addJoinToLayout(base, "tbl_1", "tbl_2");
    expect(joined.error).toBeUndefined();
    expect(joined.layout.joins).toHaveLength(1);
    expect(joined.layout.tables.every((item) => item.joinable)).toBe(true);
    expect(addJoinToLayout(joined.layout, "tbl_1", "tbl_2").error).toBe("duplicate");
    expect(addJoinToLayout(joined.layout, "tbl_1", "tbl_1").error).toBe("self");
    expect(joined.layout.joins[0]?.direction).toBe("vertical");

    const removed = removeTablesFromLayout(joined.layout, ["tbl_1"]);
    expect(removed.tables.map((item) => item.id)).toEqual(["tbl_2"]);
    expect(removed.joins).toEqual([]);

    const withSectionObject = layout({
      objects: [
        {
          id: "obj_sec",
          kind: "section",
          x: 0,
          y: 0,
          w: 300,
          h: 200,
          rotation: 0,
          sectionId: "sec_A",
        },
        { id: "obj_wall", kind: "wall", x: 10, y: 10, w: 100, h: 6, rotation: 0 },
      ],
    });
    const noSection = removeSectionFromLayout(withSectionObject, "sec_A");
    expect(noSection.sections).toEqual([]);
    expect(noSection.objects.map((item) => item.id)).toEqual(["obj_wall"]);
  });
});

describe("floor editor factories, payload, and version helpers", () => {
  it("creates palette tables with shape defaults, unique labels, and snapped positions", () => {
    expect(PALETTE_TABLE_DEFAULTS.rectangle.seats).toBe(4);
    const round = createTableDraft({
      shape: "round",
      sectionId: "sec_A",
      x: 103,
      y: 99,
      existingLabels: ["T01"],
    });
    expect(round).toMatchObject({
      label: "T02",
      shape: "round",
      w: 96,
      h: 72,
      seats: 2,
      x: 56,
      y: 64,
    });
    expect(nextTableLabel(["T01", "T02"])).toBe("T03");
    const sectionDraft = createSectionDraft([section({ code: "A" })]);
    expect(sectionDraft.code).toBe("B");
    expect(nextFloorName(["Salle"], "Nouveau plancher")).toBe("Nouveau plancher");
    expect(nextFloorName(["Nouveau plancher"], "Nouveau plancher")).toBe("Nouveau plancher 2");
  });

  it("derives section bounds from tables or stored section objects", () => {
    const derived = computeSectionBounds(
      "sec_A",
      [table({ id: "tbl_1", x: 50, y: 60, w: 100, h: 80 })],
      [],
    );
    expect(derived).toMatchObject({ x: 18, y: 28, w: 164, h: 144, derived: true });
    const storedObject: FloorObject = {
      id: "obj_sec",
      kind: "section",
      x: 10,
      y: 20,
      w: 300,
      h: 200,
      rotation: 0,
      sectionId: "sec_A",
    };
    expect(computeSectionBounds("sec_A", [], [storedObject])).toMatchObject({
      x: 10,
      y: 20,
      w: 300,
      h: 200,
      derived: false,
      objectId: "obj_sec",
    });
  });

  it("serializes the strict save payload without server fields", () => {
    const payload = toFloorSavePayload(
      layout({
        sections: [section({ code: "a" })],
        tables: [table({ rotation: -30, notes: "  note  " })],
        objects: [
          { id: "obj_1", kind: "label", x: 10, y: 20, w: 100, h: 30, rotation: 0, label: "Bar" },
        ],
      }),
    );
    expect(Object.keys(payload).sort()).toEqual(
      ["height", "joins", "name", "objects", "sections", "tables", "width"].sort(),
    );
    expect(payload.sections[0]?.code).toBe("A");
    expect(payload.tables[0]).toMatchObject({ rotation: 330, notes: "note" });
    expect(payload.objects[0]).toEqual({
      id: "obj_1",
      kind: "label",
      x: 10,
      y: 20,
      w: 100,
      h: 30,
      rotation: 0,
      label: "Bar",
    });
    expect(JSON.stringify(payload)).not.toContain("venueId");
    expect(JSON.stringify(payload)).not.toContain("publishedAt");
  });

  it("selects latest published versions, active drafts, and version history", () => {
    const v1 = layout({ id: "flr_salle_v1", name: "Salle", version: 1, status: "published" });
    const v2Draft = layout({ id: "flr_salle_v2", name: "Salle", version: 2, status: "draft" });
    const v2 = layout({
      id: "flr_salle_v2_pub",
      name: "Salle",
      version: 2,
      status: "published",
    });
    const bar = layout({ id: "flr_bar_v1", name: "Bar", version: 1, status: "published" });
    const layouts = [v1, v2Draft, bar];
    expect(latestPublishedLayouts(layouts).map((item) => item.id)).toEqual([
      "flr_bar_v1",
      "flr_salle_v1",
    ]);
    expect(activeLayoutForRoom(layouts, "Salle")?.id).toBe("flr_salle_v2");
    expect(versionsForRoom(layouts, "Salle").map((item) => item.version)).toEqual([2, 1]);
    expect(roomNamesFromLayouts(layouts)).toEqual(["Bar", "Salle"]);
    const updated = upsertLayout(layouts, v2Draft);
    expect(updated.filter((item) => item.id === "flr_salle_v2")).toHaveLength(1);
    expect(latestPublishedLayouts([v1, v2, bar])[1]?.id).toBe("flr_salle_v2_pub");
  });
});
