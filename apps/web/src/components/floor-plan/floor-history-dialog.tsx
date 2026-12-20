"use client";

import { Badge, Button, Dialog } from "@vif/ui";
import { Lock, RotateCcw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { FloorLayout } from "@/features/floor-plan/types";

export interface FloorHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  versions: ReadonlyArray<FloorLayout>;
  onRestore: (layout: FloorLayout) => void;
}

export function FloorHistoryDialog({
  open,
  onOpenChange,
  versions,
  onRestore,
}: FloorHistoryDialogProps) {
  const t = useTranslations("floor");
  const locale = useLocale();

  function formatDate(iso: string): string {
    try {
      return new Intl.DateTimeFormat(locale === "en-CA" ? "en-CA" : "fr-CA", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "America/Toronto",
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("historyTitle")}
      description={t("historyBody")}
      size="md"
      footer={
        <div className="flex justify-end">
          <Button variant="secondary" size="md" onClick={() => onOpenChange(false)}>
            {t("historyClose")}
          </Button>
        </div>
      }
    >
      {versions.length === 0 ? (
        <p className="text-sm text-ink-2">{t("historyEmpty")}</p>
      ) : (
        <ul className="flex max-h-[55vh] flex-col gap-2 overflow-y-auto pr-1">
          {versions.map((version) => (
            <li
              key={version.id}
              className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-ink">
                  {t("versionLabel", { version: String(version.version) })}
                </span>
                <Badge variant="status" tone={version.status === "published" ? "moss" : "amber"}>
                  {version.status === "published" ? t("versionPublished") : t("versionDraft")}
                </Badge>
                {version.status === "published" ? (
                  <span className="inline-flex items-center gap-1 text-xs text-ink-2">
                    <Lock className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
                    {t("historyImmutable")}
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-ink-2">
                {version.publishedAt
                  ? t("versionPublishedAt", { date: formatDate(version.publishedAt) })
                  : t("versionUpdatedAt", { date: formatDate(version.updatedAt) })}
              </p>
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="min-h-11"
                  leadingIcon={<RotateCcw className="size-icon-sm" strokeWidth={1.75} />}
                  onClick={() => onRestore(version)}
                >
                  {t("versionRestore")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
