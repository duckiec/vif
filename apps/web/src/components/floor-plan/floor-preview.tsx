"use client";

import { Badge, Button, EmptyState } from "@vif/ui";
import { ArrowLeft, Map as MapIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { latestPublishedLayouts, roomNamesFromLayouts } from "@/features/floor-plan/model";
import type { FloorLayout } from "@/features/floor-plan/types";
import { useVenueRealtime } from "@/features/realtime/use-venue-realtime";
import { FloorCanvasLoader } from "./floor-canvas-loader";

export interface FloorPreviewProps {
  venueId: string;
  venueName: string;
  publishedLayouts: ReadonlyArray<FloorLayout>;
  onExit: () => void;
}

export function FloorPreview({ venueId, venueName, publishedLayouts, onExit }: FloorPreviewProps) {
  const t = useTranslations("floor");
  const tRealtime = useTranslations("realtime");
  const [layouts, setLayouts] = useState<FloorLayout[]>([...publishedLayouts]);
  const [selectedRoomName, setSelectedRoomName] = useState<string | null>(null);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const response = await fetch(`/api/venues/${encodeURIComponent(venueId)}/floors`, {
        cache: "no-store",
      });
      if (!response.ok) {
        return;
      }
      const data = (await response.json()) as unknown;
      if (Array.isArray(data)) {
        setLayouts(data as FloorLayout[]);
      }
    } catch {
      // Keep the last known published layout while offline.
    }
  }, [venueId]);

  const realtime = useVenueRealtime({
    venueId,
    surface: "floor",
    onEvent: (event) => {
      if (event.type === "floor.published" || event.type === "host_board.updated") {
        void refresh();
      }
    },
  });

  useEffect(() => {
    void refresh();
    // Safety net while the realtime socket is reconnecting; live floods of
    // publish/board events refresh immediately through Socket.IO.
    const interval = window.setInterval(() => {
      if (!realtime.connected) {
        void refresh();
      }
    }, 10_000);
    return () => {
      window.clearInterval(interval);
    };
  }, [realtime.connected, refresh]);

  const viewerCount = realtime.viewers.length;

  const published = useMemo(() => latestPublishedLayouts(layouts), [layouts]);
  const rooms = useMemo(() => roomNamesFromLayouts(published), [published]);
  const activeRoomName =
    selectedRoomName && rooms.includes(selectedRoomName)
      ? selectedRoomName
      : rooms.includes("Salle")
        ? "Salle"
        : (rooms[0] ?? null);
  const activeLayout = activeRoomName
    ? (published.find((layout) => layout.name === activeRoomName) ?? null)
    : null;

  useEffect(() => {
    if (
      selectedTableId &&
      activeLayout &&
      !activeLayout.tables.some((table) => table.id === selectedTableId)
    ) {
      setSelectedTableId(null);
    }
  }, [activeLayout, selectedTableId]);

  return (
    <div className="flex h-dvh min-h-0 flex-col bg-canvas text-ink">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface px-3 sm:px-4">
        <Button
          variant="secondary"
          size="sm"
          className="min-h-11"
          leadingIcon={<ArrowLeft className="size-icon-md" strokeWidth={1.75} />}
          onClick={onExit}
        >
          {t("previewExit")}
        </Button>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold text-ink">{t("previewTitle")}</h1>
          <p className="truncate text-xs text-ink-2">
            {venueName} · {t("previewBody")}
          </p>
        </div>
        <div className="min-w-0 flex-1" />
        {viewerCount > 0 ? (
          <span data-testid="floor-presence" className="vif-tabular text-xs text-ink-2">
            {viewerCount === 1
              ? tRealtime("viewingOne")
              : tRealtime("viewingCount", { count: viewerCount })}
          </span>
        ) : null}
        <Badge variant="status" tone="moss">
          {t("previewLive")}
        </Badge>
      </header>

      {activeLayout && activeRoomName ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-canvas px-3">
            <div role="tablist" aria-label={t("floorTabsLabel")} className="flex flex-wrap gap-1">
              {rooms.map((room) => (
                <button
                  key={room}
                  type="button"
                  role="tab"
                  aria-selected={room === activeRoomName}
                  onClick={() => {
                    setSelectedRoomName(room);
                    setSelectedTableId(null);
                  }}
                  className={[
                    "vif-focus-ring min-h-11 rounded-md border px-3 text-sm font-medium",
                    room === activeRoomName
                      ? "border-line-strong bg-accent-soft text-ink"
                      : "border-transparent text-ink-2 hover:bg-surface-sunken hover:text-ink",
                  ].join(" ")}
                >
                  {room}
                </button>
              ))}
            </div>
            <span className="ml-auto font-mono text-xs tabular-nums text-ink-2">
              {t("versionLabel", { version: String(activeLayout.version) })}
            </span>
          </div>
          <div className="flex min-h-0 flex-1">
            <div className="relative min-w-0 flex-1">
              <FloorCanvasLoader
                layout={activeLayout}
                variant="preview"
                readOnly
                tool="select"
                selectedTableIds={selectedTableId ? [selectedTableId] : []}
                onTableClick={(tableId) => setSelectedTableId(tableId)}
                onStageClick={() => setSelectedTableId(null)}
              />
            </div>
            <aside
              className="hidden w-[320px] shrink-0 flex-col overflow-y-auto border-l border-line bg-surface lg:flex"
              aria-label={t("previewFloorLabel")}
            >
              <div className="border-b border-line px-4 py-3">
                <h2 className="text-sm font-semibold text-ink">{activeLayout.name}</h2>
                <p className="text-xs text-ink-2">
                  {t("publishSummary", {
                    sections: String(activeLayout.sections.length),
                    tables: String(activeLayout.tables.length),
                    seats: String(activeLayout.tables.reduce((sum, table) => sum + table.seats, 0)),
                  })}
                </p>
              </div>
              <div className="flex flex-col gap-4 p-4">
                {activeLayout.sections.map((section) => {
                  const sectionTables = activeLayout.tables.filter(
                    (table) => table.sectionId === section.id,
                  );
                  return (
                    <section key={section.id}>
                      <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-ink-2 uppercase">
                        {section.code} — {section.name}
                      </h3>
                      {sectionTables.length === 0 ? (
                        <p className="text-xs text-ink-2">{t("tablesEmpty")}</p>
                      ) : (
                        <ul className="flex flex-col gap-1">
                          {sectionTables.map((table) => {
                            const selected = selectedTableId === table.id;
                            return (
                              <li key={table.id}>
                                <button
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() => setSelectedTableId(table.id)}
                                  className={[
                                    "vif-focus-ring flex min-h-11 w-full items-center justify-between gap-2 rounded-md border px-2.5 text-left text-sm",
                                    selected
                                      ? "border-line-strong bg-accent-soft text-ink"
                                      : "border-line bg-surface text-ink hover:bg-surface-raised",
                                  ].join(" ")}
                                >
                                  <span className="font-medium">{table.label}</span>
                                  <span className="font-mono text-xs tabular-nums text-ink-2">
                                    {t("previewSeats", { seats: String(table.seats) })}
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </section>
                  );
                })}
              </div>
            </aside>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState
            icon={<MapIcon strokeWidth={1.75} />}
            title={t("previewNoPublished")}
            description={t("previewBody")}
          />
        </div>
      )}
    </div>
  );
}
