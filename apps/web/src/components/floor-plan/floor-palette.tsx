"use client";

import { Button, IconButton } from "@vif/ui";
import {
  Armchair,
  Circle,
  Layers,
  Link2,
  Minus,
  RectangleHorizontal,
  Sofa,
  Trash2,
  Type,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { FloorLayout, FloorSelection, FloorTableShape } from "@/features/floor-plan/types";

export interface FloorPaletteProps {
  layout: FloorLayout;
  selection: FloorSelection;
  onAddTable: (shape: FloorTableShape) => void;
  onAddSection: () => void;
  onAddObject: (kind: "wall" | "label") => void;
  onJoinTool: () => void;
  onSelectSection: (sectionId: string) => void;
  onRequestDeleteSection: (sectionId: string) => void;
  onSelectTable: (tableId: string, additive: boolean) => void;
  onRemoveJoin: (joinId: string) => void;
}

export function FloorPalette({
  layout,
  selection,
  onAddTable,
  onAddSection,
  onAddObject,
  onJoinTool,
  onSelectSection,
  onRequestDeleteSection,
  onSelectTable,
  onRemoveJoin,
}: FloorPaletteProps) {
  const t = useTranslations("floor");
  const selectedTableIds = selection.kind === "tables" ? new Set(selection.ids) : new Set<string>();

  const paletteButtonClass =
    "h-auto min-h-11 w-full justify-start whitespace-normal px-2 py-1.5 text-left text-xs leading-tight";

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-surface">
      <section className="border-b border-line p-4" aria-labelledby="floor-palette-title">
        <h2 id="floor-palette-title" className="mb-3 text-sm font-semibold text-ink">
          {t("paletteTitle")}
        </h2>
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            className={paletteButtonClass}
            leadingIcon={<RectangleHorizontal className="size-icon-sm" strokeWidth={1.75} />}
            onClick={() => onAddTable("rect")}
          >
            {t("paletteRectangle")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className={paletteButtonClass}
            leadingIcon={<Circle className="size-icon-sm" strokeWidth={1.75} />}
            onClick={() => onAddTable("round")}
          >
            {t("paletteRound")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className={paletteButtonClass}
            leadingIcon={<Sofa className="size-icon-sm" strokeWidth={1.75} />}
            onClick={() => onAddTable("booth")}
          >
            {t("paletteBooth")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className={paletteButtonClass}
            leadingIcon={<Armchair className="size-icon-sm" strokeWidth={1.75} />}
            onClick={() => onAddTable("bar")}
          >
            {t("paletteBarSeat")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className={paletteButtonClass}
            leadingIcon={<Minus className="size-icon-sm" strokeWidth={2} />}
            onClick={() => onAddObject("wall")}
          >
            {t("paletteWall")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className={paletteButtonClass}
            leadingIcon={<Layers className="size-icon-sm" strokeWidth={1.75} />}
            onClick={onAddSection}
          >
            {t("paletteSection")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className={paletteButtonClass}
            leadingIcon={<Type className="size-icon-sm" strokeWidth={1.75} />}
            onClick={() => onAddObject("label")}
          >
            {t("paletteLabel")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className={paletteButtonClass}
            leadingIcon={<Link2 className="size-icon-sm" strokeWidth={1.75} />}
            onClick={onJoinTool}
          >
            {t("paletteJoin")}
          </Button>
        </div>
      </section>

      <section className="border-b border-line p-4" aria-labelledby="floor-sections-title">
        <h2 id="floor-sections-title" className="mb-2 text-sm font-semibold text-ink">
          {t("sectionsTitle")}
        </h2>
        {layout.sections.length === 0 ? (
          <p className="text-xs text-ink-2">{t("sectionsEmpty")}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {layout.sections.map((section) => {
              const selected = selection.kind === "section" && selection.id === section.id;
              const count = layout.tables.filter((table) => table.sectionId === section.id).length;
              return (
                <li key={section.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onSelectSection(section.id)}
                    className={[
                      "vif-focus-ring flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md border px-2 text-left text-xs",
                      selected
                        ? "border-line-strong bg-accent-soft text-ink"
                        : "border-transparent text-ink-2 hover:bg-surface-sunken hover:text-ink",
                    ].join(" ")}
                  >
                    <span className="sr-only">
                      {t("sectionRowLabel", { code: section.code, name: section.name })} :{" "}
                    </span>
                    <span
                      className="size-2.5 shrink-0 rounded-full border border-line-strong"
                      style={{ backgroundColor: `var(--${section.color})` }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 font-medium">
                      {section.code} — {section.name}
                    </span>
                    <span className="font-mono text-2xs tabular-nums text-ink-2">{count}</span>
                  </button>
                  <IconButton
                    icon={Trash2}
                    label={t("deleteSectionLabel", { name: section.name })}
                    variant="ghost"
                    size="md"
                    onClick={() => onRequestDeleteSection(section.id)}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="border-b border-line p-4" aria-labelledby="floor-tables-title">
        <h2 id="floor-tables-title" className="mb-2 text-sm font-semibold text-ink">
          {t("tablesTitle")}
        </h2>
        {layout.tables.length === 0 ? (
          <p className="text-xs text-ink-2">{t("tablesEmpty")}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {layout.tables.map((table) => {
              const selected = selectedTableIds.has(table.id);
              return (
                <li key={table.id}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={(event) =>
                      onSelectTable(table.id, event.shiftKey || event.metaKey || event.ctrlKey)
                    }
                    className={[
                      "vif-focus-ring flex min-h-11 w-full items-center justify-between gap-2 rounded-md border px-2 text-left text-xs",
                      selected
                        ? "border-line-strong bg-accent-soft text-ink"
                        : "border-transparent text-ink-2 hover:bg-surface-sunken hover:text-ink",
                    ].join(" ")}
                  >
                    <span className="sr-only">
                      {t("tableRowLabel", {
                        label: table.label,
                        seats: String(table.seats),
                      })}{" "}
                      :{" "}
                    </span>
                    <span className="font-medium text-ink">{table.label}</span>
                    <span className="font-mono text-2xs tabular-nums text-ink-2">
                      {table.seats}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="p-4" aria-labelledby="floor-joins-title">
        <h2 id="floor-joins-title" className="mb-2 text-sm font-semibold text-ink">
          {t("joinsTitle")}
        </h2>
        {layout.joins.length === 0 ? (
          <p className="text-xs text-ink-2">{t("joinsEmpty")}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {layout.joins.map((join) => {
              const first = layout.tables.find((table) => table.id === join.tableAId);
              const second = layout.tables.find((table) => table.id === join.tableBId);
              return (
                <li key={join.id} className="flex items-center gap-1">
                  <span className="min-h-11 flex min-w-0 flex-1 items-center gap-2 px-2 text-xs text-ink-2">
                    <Link2
                      className="size-icon-sm shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {first?.label ?? "?"} ↔ {second?.label ?? "?"}
                    </span>
                  </span>
                  <IconButton
                    icon={Trash2}
                    label={t("removeJoinLabel", {
                      first: first?.label ?? "",
                      second: second?.label ?? "",
                    })}
                    variant="ghost"
                    size="md"
                    onClick={() => onRemoveJoin(join.id)}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
