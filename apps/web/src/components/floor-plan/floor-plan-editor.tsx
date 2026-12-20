"use client";

import { Badge, Button, Dialog, EmptyState, IconButton } from "@vif/ui";
import {
  ArrowLeft,
  Check,
  CircleAlert,
  Eye,
  Hand,
  History,
  Info,
  Link2,
  Map as MapIcon,
  MousePointer2,
  Plus,
  Redo2,
  Save,
  Send,
  Undo2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  activeLayoutForRoom,
  addJoinToLayout,
  alignTables,
  cloneLayout,
  createObjectDraft,
  createSectionDraft,
  createTableDraft,
  distributeTables,
  latestPublishedLayouts,
  layoutsEqual,
  moveTables,
  PALETTE_TABLE_DEFAULTS,
  removeSectionFromLayout,
  removeTablesFromLayout,
  roomNamesFromLayouts,
  saveBlockingErrors,
  snapValue,
  tableBounds,
  toFloorSavePayload,
  UNDO_LIMIT,
  upsertLayout,
  validateFloorLayout,
  versionsForRoom,
} from "@/features/floor-plan/model";
import type {
  FloorAlignMode,
  FloorDistributeAxis,
  FloorLayout,
  FloorObject,
  FloorSection,
  FloorSelection,
  FloorTable,
  FloorTableShape,
  FloorTool,
} from "@/features/floor-plan/types";
import { FloorCanvasLoader, type TableTransform } from "./floor-canvas-loader";
import { FloorHistoryDialog } from "./floor-history-dialog";
import { FloorInspector } from "./floor-inspector";
import { FloorPalette } from "./floor-palette";
import { FloorPreview } from "./floor-preview";
import { FloorPublishDialog } from "./floor-publish-dialog";
import { NewFloorDialog } from "./new-floor-dialog";

export interface FloorPlanEditorProps {
  venueId: string;
  venueName: string;
  initialLayouts: FloorLayout[];
}

type Notice = { tone: "success" | "error" | "info"; message: string };
type SaveState = "idle" | "saving" | "saved" | "error";
type DeleteRequest =
  | { kind: "tables"; ids: string[] }
  | { kind: "object"; ids: string[] }
  | { kind: "section"; ids: string[] }
  | { kind: "floor"; id: string; name: string };

function chooseInitialRoom(layouts: ReadonlyArray<FloorLayout>): string | null {
  const names = roomNamesFromLayouts(layouts);
  if (names.includes("Salle")) {
    return "Salle";
  }
  return names[0] ?? null;
}

function findFreeTableCenter(layout: FloorLayout, w: number, h: number): { x: number; y: number } {
  const existing = layout.tables.map((table) => tableBounds(table));
  const margin = 40;
  const padding = 16;
  for (let y = margin + h / 2; y <= layout.height - margin - h / 2; y += 96) {
    for (let x = margin + w / 2; x <= layout.width - margin - w / 2; x += 128) {
      const left = x - w / 2;
      const top = y - h / 2;
      const candidate = { x: left, y: top, w, h };
      const collides = existing.some(
        (bounds) =>
          !(
            candidate.x + candidate.w + padding <= bounds.x ||
            candidate.x >= bounds.x + bounds.w + padding ||
            candidate.y + candidate.h + padding <= bounds.y ||
            candidate.y >= bounds.y + bounds.h + padding
          ),
      );
      if (!collides) {
        return { x: snapValue(x), y: snapValue(y) };
      }
    }
  }
  return { x: snapValue(layout.width / 2), y: snapValue(layout.height / 2) };
}

function shapeDefaults(shape: FloorTableShape): { w: number; h: number } {
  if (shape === "round") {
    return { w: PALETTE_TABLE_DEFAULTS.round.w, h: PALETTE_TABLE_DEFAULTS.round.h };
  }
  if (shape === "booth") {
    return { w: PALETTE_TABLE_DEFAULTS.booth.w, h: PALETTE_TABLE_DEFAULTS.booth.h };
  }
  if (shape === "bar") {
    return { w: PALETTE_TABLE_DEFAULTS.barSeat.w, h: PALETTE_TABLE_DEFAULTS.barSeat.h };
  }
  return {
    w: PALETTE_TABLE_DEFAULTS.rectangle.w,
    h: PALETTE_TABLE_DEFAULTS.rectangle.h,
  };
}

export function FloorPlanEditor({ venueId, venueName, initialLayouts }: FloorPlanEditorProps) {
  const t = useTranslations("floor");
  const tCommon = useTranslations("common");

  const initialRoomSeed = chooseInitialRoom(initialLayouts);
  const initialActiveSeed = initialRoomSeed
    ? activeLayoutForRoom(initialLayouts, initialRoomSeed)
    : undefined;

  const [layouts, setLayouts] = useState<FloorLayout[]>(initialLayouts);
  const [activeRoomName, setActiveRoomName] = useState<string | null>(initialRoomSeed);
  const [draft, setDraft] = useState<FloorLayout | null>(
    initialActiveSeed ? cloneLayout(initialActiveSeed) : null,
  );
  const [activeBaseId, setActiveBaseId] = useState<string | null>(initialActiveSeed?.id ?? null);
  const [dirty, setDirty] = useState(false);
  const [past, setPast] = useState<FloorLayout[]>([]);
  const [future, setFuture] = useState<FloorLayout[]>([]);
  const [selection, setSelection] = useState<FloorSelection>({ kind: "none" });
  const [tool, setTool] = useState<FloorTool>("select");
  const [joinFirstTableId, setJoinFirstTableId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [newFloorOpen, setNewFloorOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishServerErrors, setPublishServerErrors] = useState<string[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [deleteRequest, setDeleteRequest] = useState<DeleteRequest | null>(null);
  const [deleting, setDeleting] = useState(false);

  const layoutsRef = useRef(layouts);
  const draftRef = useRef(draft);
  const activeRoomRef = useRef(activeRoomName);
  const activeBaseIdRef = useRef(activeBaseId);
  const dirtyRef = useRef(dirty);
  const pastRef = useRef(past);
  const futureRef = useRef(future);
  const selectionRef = useRef(selection);
  const toolRef = useRef(tool);
  const joinFirstRef = useRef(joinFirstTableId);
  const revisionRef = useRef(0);
  const dragBaseRef = useRef<FloorLayout | null>(null);
  const dragIdsRef = useRef<string[]>([]);
  const objectDragBaseRef = useRef<{ base: FloorLayout; objectId: string } | null>(null);
  const savingPromiseRef = useRef<Promise<FloorLayout | null> | null>(null);
  const keyHandlerRef = useRef<(event: KeyboardEvent) => void>(() => {});

  const setLayoutsState = useCallback((next: FloorLayout[]) => {
    layoutsRef.current = next;
    setLayouts(next);
  }, []);
  const setDraftState = useCallback((next: FloorLayout | null) => {
    draftRef.current = next;
    setDraft(next);
  }, []);
  const setActiveRoomState = useCallback((next: string | null) => {
    activeRoomRef.current = next;
    setActiveRoomName(next);
  }, []);
  const setActiveBaseIdState = useCallback((next: string | null) => {
    activeBaseIdRef.current = next;
    setActiveBaseId(next);
  }, []);
  const setDirtyState = useCallback((next: boolean) => {
    dirtyRef.current = next;
    setDirty(next);
  }, []);
  function setPastState(next: FloorLayout[]): void {
    pastRef.current = next;
    setPast(next);
  }
  function setFutureState(next: FloorLayout[]): void {
    futureRef.current = next;
    setFuture(next);
  }
  function setSelectionState(next: FloorSelection): void {
    selectionRef.current = next;
    setSelection(next);
  }
  function setToolState(next: FloorTool): void {
    toolRef.current = next;
    setTool(next);
  }
  function setJoinFirstState(next: string | null): void {
    joinFirstRef.current = next;
    setJoinFirstTableId(next);
  }

  function pushHistory(base: FloorLayout): void {
    setPastState([...pastRef.current, base].slice(-UNDO_LIMIT));
    setFutureState([]);
  }

  function applyDraftChange(
    next: FloorLayout,
    options: { recordHistory?: boolean; historyBase?: FloorLayout; markDirty?: boolean } = {},
  ): void {
    const current = draftRef.current;
    if (!current) {
      return;
    }
    if (JSON.stringify(current) === JSON.stringify(next)) {
      return;
    }
    if (options.recordHistory ?? true) {
      pushHistory(options.historyBase ?? current);
    }
    setDraftState(next);
    revisionRef.current += 1;
    if (options.markDirty ?? true) {
      setDirtyState(true);
    }
    setSaveState("idle");
  }

  function loadLayoutAsClean(layout: FloorLayout): void {
    setActiveRoomState(layout.name);
    setActiveBaseIdState(layout.id);
    setDraftState(cloneLayout(layout));
    setDirtyState(false);
    setPastState([]);
    setFutureState([]);
    setSelectionState({ kind: "none" });
    setToolState("select");
    setJoinFirstState(null);
    revisionRef.current += 1;
    setSaveState("idle");
  }

  const persistDraft = useCallback(
    async (
      options: { silent?: boolean; ensureSaved?: boolean } = {},
    ): Promise<FloorLayout | null> => {
      if (savingPromiseRef.current) {
        const ongoing = savingPromiseRef.current;
        const ongoingResult = await ongoing.catch(() => null);
        if (options.silent && !options.ensureSaved) {
          return ongoingResult;
        }
      }
      const current = draftRef.current;
      const baseId = activeBaseIdRef.current;
      if (!current || !baseId) {
        return null;
      }
      if (!dirtyRef.current) {
        const existing = layoutsRef.current.find((item) => item.id === baseId);
        const resolved = existing ?? current;
        if (!options.silent) {
          setNotice({ tone: "success", message: t("saveDone") });
        }
        return resolved;
      }
      if (!current.name.trim()) {
        setSaveState("error");
        if (!options.silent) {
          setNotice({ tone: "error", message: t("saveError") });
        }
        return null;
      }
      const blocking = saveBlockingErrors(current);
      if (blocking.length > 0) {
        setSaveState("error");
        if (!options.silent) {
          setNotice({ tone: "error", message: t("saveError") });
        }
        return null;
      }
      const revisionAtStart = revisionRef.current;
      setSaveState("saving");
      const run = async (): Promise<FloorLayout | null> => {
        try {
          const response = await fetch(
            `/api/venues/${encodeURIComponent(venueId)}/floors/${encodeURIComponent(baseId)}`,
            {
              method: "PUT",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(toFloorSavePayload(current)),
            },
          );
          const data = (await response.json().catch(() => null)) as FloorLayout | null;
          if (!response.ok || !data || typeof data.id !== "string") {
            setSaveState("error");
            if (!options.silent) {
              setNotice({ tone: "error", message: t("saveError") });
            }
            return null;
          }
          const saved = data;
          setLayoutsState(upsertLayout(layoutsRef.current, saved));
          setActiveBaseIdState(saved.id);
          if (revisionRef.current === revisionAtStart) {
            setDraftState(cloneLayout(saved));
            setDirtyState(false);
            setActiveRoomState(saved.name);
          } else {
            setDirtyState(true);
          }
          setSaveState("saved");
          if (!options.silent) {
            setNotice({ tone: "success", message: t("saveDone") });
          }
          return saved;
        } catch {
          setSaveState("error");
          if (!options.silent) {
            setNotice({ tone: "error", message: t("saveError") });
          }
          return null;
        }
      };
      const promise = run();
      savingPromiseRef.current = promise;
      try {
        return await promise;
      } finally {
        if (savingPromiseRef.current === promise) {
          savingPromiseRef.current = null;
        }
      }
    },
    [
      setActiveBaseIdState,
      setActiveRoomState,
      setDirtyState,
      setDraftState,
      setLayoutsState,
      t,
      venueId,
    ],
  );

  async function handleManualSave(): Promise<void> {
    if (saveState === "saving") {
      return;
    }
    await persistDraft({ silent: false, ensureSaved: true });
  }

  async function handleSelectRoom(roomName: string): Promise<void> {
    if (roomName === activeRoomRef.current) {
      return;
    }
    if (dirtyRef.current) {
      const saved = await persistDraft({ silent: true, ensureSaved: true });
      if (!saved) {
        setNotice({ tone: "error", message: t("saveError") });
        return;
      }
    }
    const target = activeLayoutForRoom(layoutsRef.current, roomName);
    if (target) {
      loadLayoutAsClean(target);
    }
  }

  function handleFloorCreated(layout: FloorLayout): void {
    setLayoutsState(upsertLayout(layoutsRef.current, layout));
    loadLayoutAsClean(layout);
  }

  function attemptJoin(firstId: string, secondId: string): void {
    const current = draftRef.current;
    if (!current) {
      return;
    }
    if (firstId === secondId) {
      setNotice({ tone: "error", message: t("joinSelf") });
      return;
    }
    const result = addJoinToLayout(current, firstId, secondId);
    if (result.error === "duplicate") {
      setNotice({ tone: "error", message: t("joinDuplicate") });
      return;
    }
    if (result.error) {
      return;
    }
    applyDraftChange(result.layout);
    setSelectionState({ kind: "tables", ids: [firstId, secondId] });
    setToolState("select");
    setJoinFirstState(null);
    setNotice({ tone: "success", message: t("joinCreated") });
  }

  function handleTableClick(tableId: string, additive: boolean): void {
    if (toolRef.current === "join") {
      const first = joinFirstRef.current;
      if (!first) {
        setJoinFirstState(tableId);
        setSelectionState({ kind: "tables", ids: [tableId] });
        setNotice({ tone: "info", message: t("joinSelectSecond") });
        return;
      }
      if (first === tableId) {
        setNotice({ tone: "error", message: t("joinSelf") });
        return;
      }
      attemptJoin(first, tableId);
      return;
    }
    const currentSelection = selectionRef.current;
    if (additive) {
      const ids = currentSelection.kind === "tables" ? currentSelection.ids : [];
      const next = ids.includes(tableId) ? ids.filter((id) => id !== tableId) : [...ids, tableId];
      setSelectionState(next.length > 0 ? { kind: "tables", ids: next } : { kind: "none" });
      return;
    }
    setSelectionState({ kind: "tables", ids: [tableId] });
  }

  function handleSelectSection(sectionId: string): void {
    if (toolRef.current === "join") {
      setToolState("select");
      setJoinFirstState(null);
    }
    setSelectionState({ kind: "section", id: sectionId });
  }

  function handleObjectClick(objectId: string): void {
    setSelectionState({ kind: "object", id: objectId });
  }

  function handleStageClick(): void {
    if (toolRef.current === "join") {
      setToolState("select");
      setJoinFirstState(null);
    }
    setSelectionState({ kind: "none" });
  }

  function handleMarqueeSelect(tableIds: string[], additive: boolean): void {
    if (additive) {
      const existing = selectionRef.current.kind === "tables" ? selectionRef.current.ids : [];
      const merged = [...new Set([...existing, ...tableIds])];
      setSelectionState(merged.length > 0 ? { kind: "tables", ids: merged } : { kind: "none" });
      return;
    }
    setSelectionState(tableIds.length > 0 ? { kind: "tables", ids: tableIds } : { kind: "none" });
  }

  function handleTableDragStart(tableId: string): void {
    const current = draftRef.current;
    if (!current) {
      return;
    }
    const currentSelection = selectionRef.current;
    const alreadySelected =
      currentSelection.kind === "tables" && currentSelection.ids.includes(tableId);
    const ids = alreadySelected ? currentSelection.ids : [tableId];
    dragBaseRef.current = current;
    dragIdsRef.current = ids;
    if (!alreadySelected) {
      setSelectionState({ kind: "tables", ids: [tableId] });
    }
    setSaveState("idle");
  }

  function handleTableDragMove(tableId: string, snappedX: number, snappedY: number): void {
    const base = dragBaseRef.current;
    if (!base) {
      return;
    }
    const anchor = base.tables.find((table) => table.id === tableId);
    if (!anchor) {
      return;
    }
    const next = moveTables(base, dragIdsRef.current, snappedX - anchor.x, snappedY - anchor.y);
    setDraftState(next);
    revisionRef.current += 1;
  }

  function handleTableDragEnd(): void {
    const base = dragBaseRef.current;
    dragBaseRef.current = null;
    dragIdsRef.current = [];
    const final = draftRef.current;
    if (!base || !final) {
      return;
    }
    if (!layoutsEqual(base, final)) {
      pushHistory(base);
      setDirtyState(true);
      revisionRef.current += 1;
      setSaveState("idle");
    }
  }

  function handleTableTransform(tableId: string, changes: TableTransform): void {
    const current = draftRef.current;
    if (!current) {
      return;
    }
    const next: FloorLayout = {
      ...current,
      tables: current.tables.map((table) =>
        table.id === tableId
          ? {
              ...table,
              x: changes.x,
              y: changes.y,
              w: changes.w,
              h: changes.h,
              rotation: changes.rotation,
            }
          : table,
      ),
    };
    applyDraftChange(next);
    setSelectionState({ kind: "tables", ids: [tableId] });
  }

  function handleObjectDragStart(objectId: string): void {
    const current = draftRef.current;
    if (!current) {
      return;
    }
    objectDragBaseRef.current = { base: current, objectId };
    setSaveState("idle");
  }

  function handleObjectDragMove(objectId: string, snappedX: number, snappedY: number): void {
    const drag = objectDragBaseRef.current;
    if (!drag || drag.objectId !== objectId) {
      return;
    }
    const next: FloorLayout = {
      ...drag.base,
      objects: drag.base.objects.map((object) =>
        object.id === objectId ? { ...object, x: snappedX, y: snappedY } : object,
      ),
    };
    setDraftState(next);
    revisionRef.current += 1;
  }

  function handleObjectDragEnd(): void {
    const drag = objectDragBaseRef.current;
    objectDragBaseRef.current = null;
    const final = draftRef.current;
    if (!drag || !final) {
      return;
    }
    if (JSON.stringify(drag.base) !== JSON.stringify(final)) {
      pushHistory(drag.base);
      setDirtyState(true);
      revisionRef.current += 1;
      setSaveState("idle");
    }
  }

  function handleObjectTransform(objectId: string, changes: TableTransform): void {
    const current = draftRef.current;
    if (!current) {
      return;
    }
    const next: FloorLayout = {
      ...current,
      objects: current.objects.map((object) =>
        object.id === objectId
          ? {
              ...object,
              x: changes.x,
              y: changes.y,
              w: changes.w,
              h: changes.h,
              rotation: changes.rotation,
            }
          : object,
      ),
    };
    applyDraftChange(next);
    setSelectionState({ kind: "object", id: objectId });
  }

  function handleAddTable(shape: FloorTableShape): void {
    const current = draftRef.current;
    if (!current) {
      return;
    }
    let sections = current.sections;
    let sectionId: string;
    if (selectionRef.current.kind === "section") {
      const selectedId = selectionRef.current.id;
      if (current.sections.some((section) => section.id === selectedId)) {
        sectionId = selectedId;
      } else {
        sectionId = current.sections[0]?.id ?? "";
      }
    } else {
      sectionId = current.sections[0]?.id ?? "";
    }
    if (!sectionId) {
      const createdSection = createSectionDraft([], t("paletteSection"));
      sections = [createdSection];
      sectionId = createdSection.id;
    }
    const defaults = shapeDefaults(shape);
    const center = findFreeTableCenter({ ...current, sections }, defaults.w, defaults.h);
    const createdTable = createTableDraft({
      shape,
      sectionId,
      x: center.x,
      y: center.y,
      existingLabels: current.tables.map((table) => table.label),
    });
    const next: FloorLayout = {
      ...current,
      sections,
      tables: [...current.tables, createdTable],
    };
    applyDraftChange(next);
    setSelectionState({ kind: "tables", ids: [createdTable.id] });
    setToolState("select");
    setJoinFirstState(null);
  }

  function handleAddSection(): void {
    const current = draftRef.current;
    if (!current) {
      return;
    }
    const createdSection = createSectionDraft(current.sections, t("paletteSection"));
    const boundary = createObjectDraft({
      kind: "section",
      x: current.width / 2,
      y: current.height / 2,
      color: createdSection.color,
      sectionId: createdSection.id,
    });
    applyDraftChange({
      ...current,
      sections: [...current.sections, createdSection],
      objects: [...current.objects, boundary],
    });
    setSelectionState({ kind: "section", id: createdSection.id });
  }

  function handleAddObject(kind: "wall" | "label"): void {
    const current = draftRef.current;
    if (!current) {
      return;
    }
    const offset = (current.objects.length % 4) * 24;
    const createdObject = createObjectDraft({
      kind,
      x: current.width / 2 + offset,
      y: current.height / 2 + offset,
      ...(kind === "label" ? { label: t("paletteLabel") } : {}),
    });
    applyDraftChange({ ...current, objects: [...current.objects, createdObject] });
    setSelectionState({ kind: "object", id: createdObject.id });
    setToolState("select");
    setJoinFirstState(null);
  }

  function handleJoinTool(): void {
    const currentSelection = selectionRef.current;
    if (currentSelection.kind === "tables" && currentSelection.ids.length === 2) {
      const [first, second] = currentSelection.ids;
      if (first && second) {
        attemptJoin(first, second);
      }
      return;
    }
    setToolState("join");
    if (currentSelection.kind === "tables" && currentSelection.ids.length === 1) {
      const first = currentSelection.ids[0] ?? null;
      setJoinFirstState(first);
      setNotice({ tone: "info", message: t("joinSelectSecond") });
    } else {
      setJoinFirstState(null);
      setNotice({ tone: "info", message: t("joinHint") });
    }
  }

  function handleRemoveJoin(joinId: string): void {
    const current = draftRef.current;
    if (!current) {
      return;
    }
    applyDraftChange({ ...current, joins: current.joins.filter((join) => join.id !== joinId) });
  }

  function handleUpdateFloor(patch: Partial<Pick<FloorLayout, "name" | "width" | "height">>): void {
    const current = draftRef.current;
    if (!current) {
      return;
    }
    applyDraftChange({ ...current, ...patch });
  }

  function handleUpdateTable(tableId: string, patch: Partial<FloorTable>): void {
    const current = draftRef.current;
    if (!current) {
      return;
    }
    applyDraftChange({
      ...current,
      tables: current.tables.map((table) =>
        table.id === tableId ? { ...table, ...patch } : table,
      ),
    });
  }

  function handleUpdateObject(objectId: string, patch: Partial<FloorObject>): void {
    const current = draftRef.current;
    if (!current) {
      return;
    }
    applyDraftChange({
      ...current,
      objects: current.objects.map((object) =>
        object.id === objectId ? { ...object, ...patch } : object,
      ),
    });
  }

  function handleUpdateSection(sectionId: string, patch: Partial<FloorSection>): void {
    const current = draftRef.current;
    if (!current) {
      return;
    }
    const nextColor = patch.color;
    const objects = nextColor
      ? current.objects.map((object) =>
          object.kind === "section" && object.sectionId === sectionId
            ? { ...object, color: nextColor }
            : object,
        )
      : current.objects;
    applyDraftChange({
      ...current,
      sections: current.sections.map((section) =>
        section.id === sectionId ? { ...section, ...patch } : section,
      ),
      objects,
    });
  }

  function handleAlign(mode: FloorAlignMode): void {
    const current = draftRef.current;
    if (!current || selectionRef.current.kind !== "tables") {
      return;
    }
    applyDraftChange(alignTables(current, selectionRef.current.ids, mode));
  }

  function handleDistribute(axis: FloorDistributeAxis): void {
    const current = draftRef.current;
    if (!current || selectionRef.current.kind !== "tables") {
      return;
    }
    applyDraftChange(distributeTables(current, selectionRef.current.ids, axis));
  }

  function handleJoinSelected(): void {
    if (selectionRef.current.kind !== "tables") {
      return;
    }
    const ids = selectionRef.current.ids;
    if (ids.length === 2) {
      const [first, second] = ids;
      if (first && second) {
        attemptJoin(first, second);
      }
    }
  }

  function requestDeleteSelection(): void {
    const currentSelection = selectionRef.current;
    if (currentSelection.kind === "tables" && currentSelection.ids.length > 0) {
      setDeleteRequest({ kind: "tables", ids: [...currentSelection.ids] });
      return;
    }
    if (currentSelection.kind === "object") {
      setDeleteRequest({ kind: "object", ids: [currentSelection.id] });
      return;
    }
    if (currentSelection.kind === "section") {
      const current = draftRef.current;
      if (!current) {
        return;
      }
      if (current.tables.some((table) => table.sectionId === currentSelection.id)) {
        setNotice({ tone: "error", message: t("sectionDeleteBlocked") });
        return;
      }
      setDeleteRequest({ kind: "section", ids: [currentSelection.id] });
    }
  }

  function requestDeleteSection(sectionId: string): void {
    const current = draftRef.current;
    if (!current) {
      return;
    }
    if (current.tables.some((table) => table.sectionId === sectionId)) {
      setNotice({ tone: "error", message: t("sectionDeleteBlocked") });
      return;
    }
    setDeleteRequest({ kind: "section", ids: [sectionId] });
  }

  function requestDeleteDraft(): void {
    const baseId = activeBaseIdRef.current;
    const current = draftRef.current;
    if (!baseId || !current) {
      return;
    }
    const serverFloor = layoutsRef.current.find((item) => item.id === baseId);
    if (serverFloor?.status !== "draft") {
      return;
    }
    setDeleteRequest({ kind: "floor", id: baseId, name: current.name });
  }

  async function handleConfirmDelete(): Promise<void> {
    const request = deleteRequest;
    if (!request || deleting) {
      return;
    }
    if (request.kind === "floor") {
      setDeleting(true);
      try {
        const response = await fetch(
          `/api/venues/${encodeURIComponent(venueId)}/floors/${encodeURIComponent(request.id)}`,
          { method: "DELETE" },
        );
        if (!response.ok) {
          setNotice({ tone: "error", message: t("floorDeleteError") });
          return;
        }
        const remaining = layoutsRef.current.filter((item) => item.id !== request.id);
        setLayoutsState(remaining);
        setDeleteRequest(null);
        const activeRoom = activeRoomRef.current;
        const nextActive = activeRoom ? activeLayoutForRoom(remaining, activeRoom) : undefined;
        if (nextActive) {
          loadLayoutAsClean(nextActive);
        } else {
          const nextRoom = roomNamesFromLayouts(remaining)[0] ?? null;
          const nextLayout = nextRoom ? activeLayoutForRoom(remaining, nextRoom) : undefined;
          if (nextRoom && nextLayout) {
            loadLayoutAsClean(nextLayout);
          } else {
            setActiveRoomState(null);
            setActiveBaseIdState(null);
            setDraftState(null);
            setDirtyState(false);
            setPastState([]);
            setFutureState([]);
            setSelectionState({ kind: "none" });
            setToolState("select");
            setJoinFirstState(null);
            setSaveState("idle");
            revisionRef.current += 1;
          }
        }
        setNotice({ tone: "success", message: t("floorDeleted") });
      } catch {
        setNotice({ tone: "error", message: t("floorDeleteError") });
      } finally {
        setDeleting(false);
      }
      return;
    }
    const current = draftRef.current;
    if (!current) {
      setDeleteRequest(null);
      return;
    }
    if (request.kind === "tables") {
      applyDraftChange(removeTablesFromLayout(current, request.ids));
      setSelectionState({ kind: "none" });
    } else if (request.kind === "object") {
      const removed = new Set(request.ids);
      applyDraftChange({
        ...current,
        objects: current.objects.filter((object) => !removed.has(object.id)),
      });
      setSelectionState({ kind: "none" });
    } else if (request.kind === "section") {
      const sectionId = request.ids[0];
      if (sectionId) {
        if (current.tables.some((table) => table.sectionId === sectionId)) {
          setNotice({ tone: "error", message: t("sectionDeleteBlocked") });
          return;
        }
        applyDraftChange(removeSectionFromLayout(current, sectionId));
        setSelectionState({ kind: "none" });
      }
    }
    setDeleteRequest(null);
  }

  function handleRestoreVersion(target: FloorLayout): void {
    const cloned = cloneLayout(target);
    if (target.status === "draft") {
      loadLayoutAsClean(cloned);
      setHistoryOpen(false);
      setNotice({ tone: "info", message: t("versionRestored") });
      return;
    }
    const existingDraft = layoutsRef.current.find(
      (item) => item.name === target.name && item.status === "draft",
    );
    const baseId = existingDraft?.id ?? target.id;
    setActiveRoomState(target.name);
    setActiveBaseIdState(baseId);
    setDraftState(cloned);
    setDirtyState(true);
    setPastState([]);
    setFutureState([]);
    setSelectionState({ kind: "none" });
    setToolState("select");
    setJoinFirstState(null);
    setSaveState("idle");
    revisionRef.current += 1;
    setHistoryOpen(false);
    setNotice({ tone: "info", message: t("versionRestored") });
  }

  function handleUndo(): void {
    const previous = pastRef.current[pastRef.current.length - 1];
    const current = draftRef.current;
    if (!previous || !current) {
      return;
    }
    setFutureState([cloneLayout(current), ...futureRef.current].slice(0, UNDO_LIMIT));
    setPastState(pastRef.current.slice(0, -1));
    setDraftState(previous);
    revisionRef.current += 1;
    setDirtyState(true);
    setSaveState("idle");
    setJoinFirstState(null);
  }

  function handleRedo(): void {
    const next = futureRef.current[0];
    const current = draftRef.current;
    if (!next || !current) {
      return;
    }
    setPastState([...pastRef.current, current].slice(-UNDO_LIMIT));
    setFutureState(futureRef.current.slice(1));
    setDraftState(next);
    revisionRef.current += 1;
    setDirtyState(true);
    setSaveState("idle");
    setJoinFirstState(null);
  }

  const draftValidation = useMemo(
    () => (draft ? validateFloorLayout(draft) : { errors: [], warnings: [] }),
    [draft],
  );
  const roomNames = useMemo(() => roomNamesFromLayouts(layouts), [layouts]);
  const activeVersions = useMemo(
    () => (activeRoomName ? versionsForRoom(layouts, activeRoomName) : []),
    [activeRoomName, layouts],
  );
  const selectedTableIds =
    selection.kind === "tables"
      ? selection.ids.filter((id) => draft?.tables.some((table) => table.id === id))
      : [];
  const selectedObjectId = selection.kind === "object" ? selection.id : null;
  const canDeleteDraft = layouts.some(
    (item) => item.id === activeBaseId && item.status === "draft",
  );
  const isDraftStatus = draft ? draft.status === "draft" || dirty : false;
  const canPublish = Boolean(
    draft &&
      !publishing &&
      draftValidation.errors.length === 0 &&
      draft.name.trim() &&
      (dirty || draft.status === "draft"),
  );

  async function handlePublishConfirm(): Promise<void> {
    if (!draftRef.current || publishing) {
      return;
    }
    const currentValidation = validateFloorLayout(draftRef.current);
    if (currentValidation.errors.length > 0) {
      return;
    }
    if (!dirtyRef.current && draftRef.current.status !== "draft") {
      return;
    }
    setPublishing(true);
    setPublishServerErrors([]);
    try {
      let target = draftRef.current;
      if (dirtyRef.current) {
        const saved = await persistDraft({ silent: true, ensureSaved: true });
        if (!saved) {
          setPublishServerErrors([t("publishError")]);
          return;
        }
        target = saved;
      }
      const baseId = activeBaseIdRef.current ?? target.id;
      const response = await fetch(
        `/api/venues/${encodeURIComponent(venueId)}/floors/${encodeURIComponent(baseId)}/publish`,
        { method: "POST" },
      );
      const data = (await response.json().catch(() => null)) as
        | (FloorLayout & { errors?: Array<{ message?: string }> })
        | null;
      if (!response.ok || !data || typeof data.id !== "string") {
        const messages = data?.errors
          ?.map((error) => error.message)
          .filter((message): message is string => Boolean(message));
        setPublishServerErrors(messages && messages.length > 0 ? messages : [t("publishError")]);
        return;
      }
      const published = data;
      setLayoutsState(upsertLayout(layoutsRef.current, published));
      setActiveBaseIdState(published.id);
      setDraftState(cloneLayout(published));
      setDirtyState(false);
      setActiveRoomState(published.name);
      setPastState([]);
      setFutureState([]);
      setSelectionState({ kind: "none" });
      setToolState("select");
      setJoinFirstState(null);
      setSaveState("idle");
      revisionRef.current += 1;
      setPublishOpen(false);
      setPublishServerErrors([]);
      setNotice({
        tone: "success",
        message: t("publishSuccess", { version: String(published.version) }),
      });
    } catch {
      setPublishServerErrors([t("publishError")]);
    } finally {
      setPublishing(false);
    }
  }

  function handleOpenPublish(): void {
    if (!draftRef.current || publishing) {
      return;
    }
    setPublishServerErrors([]);
    setPublishOpen(true);
  }

  useEffect(() => {
    if (!notice || notice.tone === "error") {
      return;
    }
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (mode !== "edit" || !draft || !dirty || saveState === "saving" || saveState === "error") {
      return;
    }
    if (publishOpen || publishing || newFloorOpen || historyOpen || deleteRequest) {
      return;
    }
    if (!draft.name.trim() || saveBlockingErrors(draft).length > 0) {
      return;
    }
    const timer = window.setTimeout(() => {
      void persistDraft({ silent: true });
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [
    deleteRequest,
    dirty,
    draft,
    historyOpen,
    mode,
    newFloorOpen,
    persistDraft,
    publishOpen,
    publishing,
    saveState,
  ]);

  keyHandlerRef.current = (event: KeyboardEvent): void => {
    if (mode !== "edit") {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target) {
      const tag = target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable) {
        return;
      }
    }
    if (newFloorOpen || publishOpen || historyOpen || deleteRequest || publishing) {
      return;
    }
    const key = event.key;
    const modifier = event.ctrlKey || event.metaKey;
    if (modifier && key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) {
        handleRedo();
      } else {
        handleUndo();
      }
      return;
    }
    if (modifier && key.toLowerCase() === "y") {
      event.preventDefault();
      handleRedo();
      return;
    }
    if (modifier && key.toLowerCase() === "s") {
      event.preventDefault();
      void handleManualSave();
      return;
    }
    if (key === "Escape") {
      if (toolRef.current === "join") {
        setToolState("select");
        setJoinFirstState(null);
      }
      setSelectionState({ kind: "none" });
      return;
    }
    if (key === "Delete" || key === "Backspace") {
      event.preventDefault();
      requestDeleteSelection();
      return;
    }
    if (key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown") {
      const current = draftRef.current;
      const currentSelection = selectionRef.current;
      if (!current || currentSelection.kind === "none" || currentSelection.kind === "section") {
        return;
      }
      const step = event.shiftKey ? 8 : 1;
      const dx = key === "ArrowLeft" ? -step : key === "ArrowRight" ? step : 0;
      const dy = key === "ArrowUp" ? -step : key === "ArrowDown" ? step : 0;
      event.preventDefault();
      if (currentSelection.kind === "tables") {
        applyDraftChange(moveTables(current, currentSelection.ids, dx, dy));
      } else if (currentSelection.kind === "object") {
        applyDraftChange({
          ...current,
          objects: current.objects.map((object) =>
            object.id === currentSelection.id
              ? { ...object, x: object.x + dx, y: object.y + dy }
              : object,
          ),
        });
      }
    }
  };

  useEffect(() => {
    const listener = (event: KeyboardEvent): void => keyHandlerRef.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  if (mode === "preview") {
    return (
      <FloorPreview
        venueId={venueId}
        venueName={venueName}
        publishedLayouts={latestPublishedLayouts(layouts)}
        onExit={() => setMode("edit")}
      />
    );
  }

  const deleteCount =
    deleteRequest && deleteRequest.kind !== "floor" ? deleteRequest.ids.length : 0;
  let deleteTitle = t("deleteConfirmTitle");
  let deleteBody = t("deleteConfirmBody", {
    count: String(deleteCount),
  });
  if (deleteRequest?.kind === "tables" && deleteRequest.ids.length === 1) {
    const table = draft?.tables.find((item) => item.id === deleteRequest.ids[0]);
    deleteBody = t("deleteConfirmTableBody", { label: table?.label ?? "" });
  } else if (deleteRequest?.kind === "section") {
    const section = draft?.sections.find((item) => item.id === deleteRequest.ids[0]);
    deleteTitle = t("sectionDeleteConfirmTitle");
    deleteBody = t("sectionDeleteConfirmBody", { name: section?.name ?? "" });
  } else if (deleteRequest?.kind === "floor") {
    deleteTitle = t("floorDeleteConfirmTitle");
    deleteBody = t("floorDeleteConfirmBody");
  }

  return (
    <div className="flex h-dvh min-h-0 flex-col bg-canvas text-ink">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface px-3 sm:px-4">
        <Link
          href="/dashboard"
          aria-label={t("backToDashboard")}
          className="vif-focus-ring inline-flex size-control-md shrink-0 items-center justify-center rounded-md text-ink-2 hover:bg-surface-sunken hover:text-ink"
        >
          <ArrowLeft className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
        </Link>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold text-ink">{t("editorTitle")}</h1>
          <p className="truncate text-xs text-ink-2">
            {venueName}
            {draft ? ` · ${draft.name}` : ""}
          </p>
        </div>
        <div className="min-w-0 flex-1" />
        {draft ? (
          <div className="hidden items-center gap-2 md:flex">
            {dirty ? (
              <span
                role="img"
                className="size-2 shrink-0 rounded-full bg-accent"
                aria-label={t("unsaved")}
                title={t("unsaved")}
              />
            ) : null}
            <Badge variant="status" tone={isDraftStatus ? "amber" : "moss"}>
              {isDraftStatus ? t("statusDraft") : t("statusPublished")}
            </Badge>
            <span className="font-mono text-xs tabular-nums text-ink-2">
              {t("versionLabel", { version: String(draft.version) })}
            </span>
            {saveState === "saving" ? (
              <span className="text-xs text-ink-2">{t("saving")}</span>
            ) : saveState === "saved" ? (
              <span className="text-xs text-moss">{t("saveDone")}</span>
            ) : null}
          </div>
        ) : null}
        <Button
          variant="secondary"
          size="md"
          className="min-h-11"
          loading={saveState === "saving"}
          leadingIcon={<Save className="size-icon-md" strokeWidth={1.75} />}
          disabled={!draft || saveState === "saving"}
          onClick={() => void handleManualSave()}
        >
          {saveState === "saving" ? t("saving") : t("save")}
        </Button>
        <Button
          variant="primary"
          size="md"
          className="min-h-11"
          leadingIcon={<Send className="size-icon-md" strokeWidth={1.75} />}
          disabled={!draft || publishing}
          onClick={handleOpenPublish}
        >
          {publishing ? t("publishing") : t("publish")}
        </Button>
      </header>

      {!draft ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState
            icon={<MapIcon strokeWidth={1.75} />}
            title={t("noFloorsTitle")}
            description={t("noFloorsBody")}
            primaryAction={
              <Button
                variant="primary"
                size="md"
                leadingIcon={<Plus className="size-icon-md" strokeWidth={1.75} />}
                onClick={() => setNewFloorOpen(true)}
              >
                {t("newFloor")}
              </Button>
            }
          />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <aside className="hidden min-h-0 w-[280px] shrink-0 flex-col border-r border-line lg:flex">
            <FloorPalette
              layout={draft}
              selection={selection}
              onAddTable={handleAddTable}
              onAddSection={handleAddSection}
              onAddObject={handleAddObject}
              onJoinTool={handleJoinTool}
              onSelectSection={handleSelectSection}
              onRequestDeleteSection={requestDeleteSection}
              onSelectTable={handleTableClick}
              onRemoveJoin={handleRemoveJoin}
            />
          </aside>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex h-12 shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-canvas px-2">
              <div
                role="tablist"
                aria-label={t("floorTabsLabel")}
                className="flex flex-wrap items-center gap-1"
              >
                {roomNames.map((room) => {
                  const active = room === activeRoomName;
                  const roomLayout = activeLayoutForRoom(layouts, room);
                  const hasDraft = roomLayout?.status === "draft";
                  return (
                    <button
                      key={room}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => void handleSelectRoom(room)}
                      className={[
                        "vif-focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-sm font-medium",
                        active
                          ? "border-line-strong bg-accent-soft text-ink"
                          : "border-transparent text-ink-2 hover:bg-surface-sunken hover:text-ink",
                      ].join(" ")}
                    >
                      <span>{room}</span>
                      {hasDraft ? (
                        <span
                          className="size-1.5 rounded-full bg-amber"
                          aria-hidden="true"
                          title={t("statusDraft")}
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="ml-auto min-h-11 shrink-0"
                leadingIcon={<Plus className="size-icon-sm" strokeWidth={1.75} />}
                onClick={() => setNewFloorOpen(true)}
              >
                {t("newFloor")}
              </Button>
            </div>

            <div className="relative min-h-0 flex-1">
              <FloorCanvasLoader
                layout={draft}
                variant="editor"
                tool={tool}
                selectedTableIds={selectedTableIds}
                selectedObjectId={selectedObjectId}
                joinFirstTableId={joinFirstTableId}
                onTableClick={handleTableClick}
                onObjectClick={handleObjectClick}
                onTableDragStart={handleTableDragStart}
                onTableDragMove={handleTableDragMove}
                onTableDragEnd={handleTableDragEnd}
                onTableTransform={handleTableTransform}
                onObjectDragStart={handleObjectDragStart}
                onObjectDragMove={handleObjectDragMove}
                onObjectDragEnd={handleObjectDragEnd}
                onObjectTransform={handleObjectTransform}
                onMarqueeSelect={handleMarqueeSelect}
                onStageClick={handleStageClick}
              />

              {selectedTableIds.length === 0 &&
              selectedObjectId === null &&
              joinFirstTableId === null ? (
                <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-3">
                  <p className="rounded-md border border-line bg-surface/90 px-3 py-1 text-xs text-ink-2">
                    {t("canvasHint")}
                  </p>
                </div>
              ) : null}

              {tool === "join" ? (
                <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-3">
                  <p
                    role="status"
                    className="rounded-md border border-accent bg-accent-soft px-3 py-1.5 text-xs font-medium text-ink"
                  >
                    {joinFirstTableId ? t("joinSelectSecond") : t("joinHint")}
                  </p>
                </div>
              ) : null}

              <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-1">
                <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-line bg-surface-raised p-1 shadow-2">
                  <IconButton
                    icon={MousePointer2}
                    label={t("toolSelect")}
                    variant="secondary"
                    size="md"
                    active={tool === "select"}
                    onClick={() => {
                      setToolState("select");
                      setJoinFirstState(null);
                    }}
                  />
                  <IconButton
                    icon={Hand}
                    label={t("toolPan")}
                    variant="secondary"
                    size="md"
                    active={tool === "pan"}
                    onClick={() => {
                      setToolState("pan");
                      setJoinFirstState(null);
                    }}
                  />
                  <IconButton
                    icon={Link2}
                    label={t("paletteJoin")}
                    variant="secondary"
                    size="md"
                    active={tool === "join"}
                    onClick={handleJoinTool}
                  />
                  <IconButton
                    icon={Undo2}
                    label={t("undo")}
                    variant="secondary"
                    size="md"
                    disabled={past.length === 0}
                    onClick={handleUndo}
                  />
                  <IconButton
                    icon={Redo2}
                    label={t("redo")}
                    variant="secondary"
                    size="md"
                    disabled={future.length === 0}
                    onClick={handleRedo}
                  />
                </div>
                <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-line bg-surface-raised p-1 shadow-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="min-h-11"
                    leadingIcon={<Eye className="size-icon-sm" strokeWidth={1.75} />}
                    onClick={() => setMode("preview")}
                  >
                    {t("preview")}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="min-h-11"
                    leadingIcon={<History className="size-icon-sm" strokeWidth={1.75} />}
                    onClick={() => setHistoryOpen(true)}
                  >
                    {t("history")}
                  </Button>
                </div>
              </div>
            </div>
          </div>

          <aside className="hidden min-h-0 w-[320px] shrink-0 flex-col border-l border-line lg:flex">
            <FloorInspector
              layout={draft}
              selection={selection}
              canDeleteDraft={canDeleteDraft}
              onUpdateFloor={handleUpdateFloor}
              onUpdateTable={handleUpdateTable}
              onUpdateObject={handleUpdateObject}
              onUpdateSection={handleUpdateSection}
              onAlign={handleAlign}
              onDistribute={handleDistribute}
              onJoinSelected={handleJoinSelected}
              onDeleteSelection={requestDeleteSelection}
              onRequestDeleteDraft={requestDeleteDraft}
            />
          </aside>
        </div>
      )}

      {notice ? (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          aria-live={notice.tone === "error" ? "assertive" : "polite"}
          className={[
            "fixed bottom-4 left-1/2 z-toast flex max-w-[420px] -translate-x-1/2 items-start gap-2 rounded-lg border px-4 py-3 text-sm font-medium shadow-2",
            notice.tone === "error"
              ? "border-red bg-red-soft text-red"
              : notice.tone === "success"
                ? "border-moss bg-moss-soft text-ink"
                : "border-line-strong bg-surface-raised text-ink",
          ].join(" ")}
        >
          {notice.tone === "error" ? (
            <CircleAlert
              className="mt-0.5 size-icon-sm shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          ) : notice.tone === "success" ? (
            <Check className="mt-0.5 size-icon-sm shrink-0" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Info className="mt-0.5 size-icon-sm shrink-0" strokeWidth={1.75} aria-hidden="true" />
          )}
          <span>{notice.message}</span>
          <IconButton
            icon={X}
            label={tCommon("close")}
            variant="ghost"
            size="md"
            onClick={() => setNotice(null)}
          />
        </div>
      ) : null}

      <NewFloorDialog
        open={newFloorOpen}
        onOpenChange={setNewFloorOpen}
        venueId={venueId}
        existingNames={roomNames}
        onCreated={handleFloorCreated}
      />

      <FloorPublishDialog
        open={publishOpen}
        onOpenChange={(open) => {
          if (!open && !publishing) {
            setPublishOpen(false);
            setPublishServerErrors([]);
          }
        }}
        layout={draft}
        errors={draftValidation.errors}
        serverErrors={publishServerErrors}
        canPublish={canPublish}
        publishing={publishing}
        onConfirm={() => void handlePublishConfirm()}
        onCancel={() => {
          if (!publishing) {
            setPublishOpen(false);
            setPublishServerErrors([]);
          }
        }}
      />

      <FloorHistoryDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        versions={activeVersions}
        onRestore={handleRestoreVersion}
      />

      <Dialog
        open={deleteRequest !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) {
            setDeleteRequest(null);
          }
        }}
        title={deleteTitle}
        description={deleteBody}
        size="sm"
        destructive
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="secondary"
              size="md"
              disabled={deleting}
              onClick={() => setDeleteRequest(null)}
            >
              {t("deleteCancel")}
            </Button>
            <Button
              variant="danger"
              size="md"
              loading={deleting}
              onClick={() => void handleConfirmDelete()}
            >
              {t("deleteConfirm")}
            </Button>
          </div>
        }
      />
    </div>
  );
}
