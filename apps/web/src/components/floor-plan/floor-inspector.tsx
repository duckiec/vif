"use client";

import { Button, IconButton, Input, Select, Switch, Textarea } from "@vif/ui";
import {
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignHorizontalJustifyStart,
  AlignHorizontalSpaceAround,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  AlignVerticalSpaceAround,
  Link2,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  MIN_TABLE_SIZE,
  normalizeRotation,
  SECTION_COLOR_NAMES,
} from "@/features/floor-plan/model";
import type {
  FloorAlignMode,
  FloorDistributeAxis,
  FloorLayout,
  FloorObject,
  FloorSection,
  FloorSelection,
  FloorTable,
} from "@/features/floor-plan/types";

export interface FloorInspectorProps {
  layout: FloorLayout;
  selection: FloorSelection;
  canDeleteDraft: boolean;
  onUpdateFloor: (patch: Partial<Pick<FloorLayout, "name" | "width" | "height">>) => void;
  onUpdateTable: (tableId: string, patch: Partial<FloorTable>) => void;
  onUpdateObject: (objectId: string, patch: Partial<FloorObject>) => void;
  onUpdateSection: (sectionId: string, patch: Partial<FloorSection>) => void;
  onAlign: (mode: FloorAlignMode) => void;
  onDistribute: (axis: FloorDistributeAxis) => void;
  onJoinSelected: () => void;
  onDeleteSelection: () => void;
  onRequestDeleteDraft: () => void;
}

function toNumber(raw: string): number | null {
  if (raw.trim() === "") {
    return null;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function NumericField({
  label,
  value,
  onChange,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
}) {
  return (
    <Input
      label={label}
      type="number"
      step={step}
      inputSize="lg"
      value={Number.isFinite(value) ? String(Math.round(value * 100) / 100) : ""}
      onChange={(event) => {
        const parsed = toNumber(event.target.value);
        if (parsed !== null) {
          onChange(parsed);
        }
      }}
    />
  );
}

export function FloorInspector({
  layout,
  selection,
  canDeleteDraft,
  onUpdateFloor,
  onUpdateTable,
  onUpdateObject,
  onUpdateSection,
  onAlign,
  onDistribute,
  onJoinSelected,
  onDeleteSelection,
  onRequestDeleteDraft,
}: FloorInspectorProps) {
  const t = useTranslations("floor");

  const shapeOptions = [
    { value: "rect", label: t("shapeRect") },
    { value: "round", label: t("shapeRound") },
    { value: "square", label: t("shapeSquare") },
    { value: "booth", label: t("shapeBooth") },
    { value: "high-top", label: t("shapeHighTop") },
    { value: "bar", label: t("shapeBar") },
  ];
  const sectionOptions = layout.sections.map((section) => ({
    value: section.id,
    label: `${section.code} — ${section.name}`,
  }));
  const colorOptions = [
    ...SECTION_COLOR_NAMES.map((color) => ({
      value: color,
      label:
        color === "amber"
          ? t("colorAmber")
          : color === "indigo"
            ? t("colorIndigo")
            : color === "violet"
              ? t("colorViolet")
              : color === "moss"
                ? t("colorMoss")
                : t("colorStone"),
    })),
  ];

  const selectedTables =
    selection.kind === "tables"
      ? layout.tables.filter((table) => selection.ids.includes(table.id))
      : [];

  const selectedObject =
    selection.kind === "object"
      ? (layout.objects.find((object) => object.id === selection.id) ?? null)
      : null;
  const selectedSection =
    selection.kind === "section"
      ? (layout.sections.find((section) => section.id === selection.id) ?? null)
      : null;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-surface">
      <div className="border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold text-ink">{t("inspectorTitle")}</h2>
      </div>

      {selection.kind === "none" ? (
        <div className="flex flex-col gap-4 p-4">
          <h3 className="text-xs font-semibold tracking-wide text-ink-2 uppercase">
            {t("floorDetailsTitle")}
          </h3>
          <Input
            label={t("floorName")}
            inputSize="lg"
            value={layout.name}
            onChange={(event) => onUpdateFloor({ name: event.target.value })}
          />
          <div className="grid grid-cols-2 gap-2">
            <NumericField
              label={t("floorWidth")}
              value={layout.width}
              onChange={(value) =>
                onUpdateFloor({ width: Math.min(5000, Math.max(200, Math.round(value))) })
              }
            />
            <NumericField
              label={t("floorHeight")}
              value={layout.height}
              onChange={(value) =>
                onUpdateFloor({ height: Math.min(5000, Math.max(200, Math.round(value))) })
              }
            />
          </div>
          {canDeleteDraft ? (
            <Button
              variant="secondary"
              size="md"
              leadingIcon={<Trash2 className="size-icon-md" strokeWidth={1.75} />}
              onClick={onRequestDeleteDraft}
            >
              {t("floorDeleteDraft")}
            </Button>
          ) : (
            <p className="text-xs text-ink-2">{t("floorDeletePublishedHint")}</p>
          )}
          <p className="border-t border-line pt-3 text-xs text-ink-2">{t("inspectorEmpty")}</p>
        </div>
      ) : null}

      {selection.kind === "tables" && selectedTables.length === 1
        ? (() => {
            const table = selectedTables[0] as FloorTable;
            return (
              <div className="flex flex-col gap-4 p-4">
                <Input
                  label={t("labelLabel")}
                  inputSize="lg"
                  value={table.label}
                  onChange={(event) => onUpdateTable(table.id, { label: event.target.value })}
                />
                <NumericField
                  label={t("seatsLabel")}
                  value={table.seats}
                  onChange={(value) =>
                    onUpdateTable(table.id, { seats: Math.max(0, Math.round(value)) })
                  }
                />
                <Select
                  label={t("shapeLabel")}
                  options={shapeOptions}
                  value={table.shape}
                  onValueChange={(value) => onUpdateTable(table.id, { shape: value })}
                />
                <Select
                  label={t("sectionLabel")}
                  options={sectionOptions}
                  value={table.sectionId}
                  onValueChange={(value) => onUpdateTable(table.id, { sectionId: value })}
                />
                <div className="grid grid-cols-2 gap-2">
                  <NumericField
                    label={t("widthLabel")}
                    value={table.w}
                    onChange={(value) =>
                      onUpdateTable(table.id, {
                        w: Math.max(MIN_TABLE_SIZE, Math.round(value)),
                      })
                    }
                  />
                  <NumericField
                    label={t("heightLabel")}
                    value={table.h}
                    onChange={(value) =>
                      onUpdateTable(table.id, {
                        h: Math.max(MIN_TABLE_SIZE, Math.round(value)),
                      })
                    }
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <NumericField
                    label={t("xLabel")}
                    value={table.x}
                    onChange={(value) => onUpdateTable(table.id, { x: Math.round(value) })}
                  />
                  <NumericField
                    label={t("yLabel")}
                    value={table.y}
                    onChange={(value) => onUpdateTable(table.id, { y: Math.round(value) })}
                  />
                </div>
                <NumericField
                  label={t("rotationLabel")}
                  value={table.rotation}
                  step={5}
                  onChange={(value) =>
                    onUpdateTable(table.id, { rotation: normalizeRotation(value) })
                  }
                />
                <div className="flex flex-col gap-3 rounded-md border border-line p-3">
                  <Switch
                    label={t("joinableLabel")}
                    checked={table.joinable}
                    onCheckedChange={(checked) => onUpdateTable(table.id, { joinable: checked })}
                  />
                  <Switch
                    label={t("accessibleLabel")}
                    checked={table.accessible}
                    onCheckedChange={(checked) => onUpdateTable(table.id, { accessible: checked })}
                  />
                </div>
                <Textarea
                  label={t("notesLabel")}
                  placeholder={t("notesPlaceholder")}
                  textareaSize="sm"
                  value={table.notes ?? ""}
                  onChange={(event) =>
                    onUpdateTable(table.id, { notes: event.target.value || null })
                  }
                />
                <Button
                  variant="secondary"
                  size="md"
                  leadingIcon={<Trash2 className="size-icon-md" strokeWidth={1.75} />}
                  onClick={onDeleteSelection}
                >
                  {t("deleteSelection")}
                </Button>
              </div>
            );
          })()
        : null}

      {selection.kind === "tables" && selectedTables.length > 1 ? (
        <div className="flex flex-col gap-4 p-4">
          <p className="text-sm font-medium text-ink">
            {t("selectMany", { count: String(selectedTables.length) })}
          </p>
          <div className="grid grid-cols-3 gap-2">
            <IconButton
              icon={AlignHorizontalJustifyStart}
              label={t("alignLeft")}
              variant="secondary"
              size="md"
              onClick={() => onAlign("left")}
            />
            <IconButton
              icon={AlignHorizontalJustifyCenter}
              label={t("alignCenterX")}
              variant="secondary"
              size="md"
              onClick={() => onAlign("centerX")}
            />
            <IconButton
              icon={AlignHorizontalJustifyEnd}
              label={t("alignRight")}
              variant="secondary"
              size="md"
              onClick={() => onAlign("right")}
            />
            <IconButton
              icon={AlignVerticalJustifyStart}
              label={t("alignTop")}
              variant="secondary"
              size="md"
              onClick={() => onAlign("top")}
            />
            <IconButton
              icon={AlignVerticalJustifyCenter}
              label={t("alignMiddleY")}
              variant="secondary"
              size="md"
              onClick={() => onAlign("middleY")}
            />
            <IconButton
              icon={AlignVerticalJustifyEnd}
              label={t("alignBottom")}
              variant="secondary"
              size="md"
              onClick={() => onAlign("bottom")}
            />
            <IconButton
              icon={AlignHorizontalSpaceAround}
              label={t("distributeHorizontal")}
              variant="secondary"
              size="md"
              onClick={() => onDistribute("horizontal")}
            />
            <IconButton
              icon={AlignVerticalSpaceAround}
              label={t("distributeVertical")}
              variant="secondary"
              size="md"
              onClick={() => onDistribute("vertical")}
            />
          </div>
          {selectedTables.length === 2 ? (
            <Button
              variant="secondary"
              size="md"
              leadingIcon={<Link2 className="size-icon-md" strokeWidth={1.75} />}
              onClick={onJoinSelected}
            >
              {t("joinSelected")}
            </Button>
          ) : null}
          <Button
            variant="secondary"
            size="md"
            leadingIcon={<Trash2 className="size-icon-md" strokeWidth={1.75} />}
            onClick={onDeleteSelection}
          >
            {t("deleteSelection")}
          </Button>
        </div>
      ) : null}

      {selectedObject ? (
        <div className="flex flex-col gap-4 p-4">
          {selectedObject.kind === "label" ? (
            <Input
              label={t("objectTextLabel")}
              inputSize="lg"
              value={selectedObject.label ?? ""}
              onChange={(event) => onUpdateObject(selectedObject.id, { label: event.target.value })}
            />
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <NumericField
              label={t("xLabel")}
              value={selectedObject.x}
              onChange={(value) => onUpdateObject(selectedObject.id, { x: Math.round(value) })}
            />
            <NumericField
              label={t("yLabel")}
              value={selectedObject.y}
              onChange={(value) => onUpdateObject(selectedObject.id, { y: Math.round(value) })}
            />
            <NumericField
              label={t("widthLabel")}
              value={selectedObject.w}
              onChange={(value) =>
                onUpdateObject(selectedObject.id, { w: Math.max(1, Math.round(value)) })
              }
            />
            <NumericField
              label={t("heightLabel")}
              value={selectedObject.h}
              onChange={(value) =>
                onUpdateObject(selectedObject.id, { h: Math.max(1, Math.round(value)) })
              }
            />
          </div>
          <NumericField
            label={t("rotationLabel")}
            value={selectedObject.rotation}
            step={5}
            onChange={(value) =>
              onUpdateObject(selectedObject.id, { rotation: normalizeRotation(value) })
            }
          />
          <Button
            variant="secondary"
            size="md"
            leadingIcon={<Trash2 className="size-icon-md" strokeWidth={1.75} />}
            onClick={onDeleteSelection}
          >
            {t("deleteObject")}
          </Button>
        </div>
      ) : null}

      {selectedSection ? (
        <div className="flex flex-col gap-4 p-4">
          <Input
            label={t("sectionCodeLabel")}
            inputSize="lg"
            value={selectedSection.code}
            onChange={(event) =>
              onUpdateSection(selectedSection.id, { code: event.target.value.toUpperCase() })
            }
          />
          <Input
            label={t("sectionNameLabel")}
            inputSize="lg"
            value={selectedSection.name}
            onChange={(event) => onUpdateSection(selectedSection.id, { name: event.target.value })}
          />
          <Select
            label={t("sectionColorLabel")}
            options={colorOptions}
            value={selectedSection.color}
            onValueChange={(value) => onUpdateSection(selectedSection.id, { color: value })}
          />
          <Button
            variant="secondary"
            size="md"
            leadingIcon={<Trash2 className="size-icon-md" strokeWidth={1.75} />}
            onClick={onDeleteSelection}
          >
            {t("deleteSelection")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
