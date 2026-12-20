"use client";

import { Button, Dialog } from "@vif/ui";
import { Info, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { summarizeFloor } from "@/features/floor-plan/model";
import type { FloorLayout, FloorValidationIssue } from "@/features/floor-plan/types";
import { FloorIssueList } from "./issue-list";

export interface FloorPublishDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  layout: FloorLayout | null;
  errors: ReadonlyArray<FloorValidationIssue>;
  serverErrors: ReadonlyArray<string>;
  canPublish: boolean;
  publishing: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function FloorPublishDialog({
  open,
  onOpenChange,
  layout,
  errors,
  serverErrors,
  canPublish,
  publishing,
  onConfirm,
  onCancel,
}: FloorPublishDialogProps) {
  const t = useTranslations("floor");
  const summary = layout ? summarizeFloor(layout) : null;
  const hasErrors = errors.length > 0 || serverErrors.length > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("publishDialogTitle")}
      description={t("publishDialogBody")}
      size="md"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" size="md" onClick={onCancel} disabled={publishing}>
            {t("publishCancel")}
          </Button>
          <Button
            variant="primary"
            size="md"
            loading={publishing}
            disabled={!canPublish}
            leadingIcon={<Send className="size-icon-md" strokeWidth={1.75} />}
            onClick={onConfirm}
          >
            {publishing ? t("publishing") : t("publishConfirm")}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {summary ? (
          <div className="rounded-lg border border-line bg-surface-sunken px-4 py-3">
            <p className="text-sm font-medium text-ink">
              {t("publishSummary", {
                sections: String(summary.sections),
                tables: String(summary.tables),
                seats: String(summary.seats),
              })}
            </p>
            {layout ? (
              <p className="mt-0.5 text-xs text-ink-2">
                {layout.name} · {t("versionLabel", { version: String(layout.version) })}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="flex items-start gap-2 rounded-md border border-amber bg-amber-soft px-3 py-2.5 text-sm text-ink">
          <Info
            className="mt-0.5 size-icon-sm shrink-0 text-amber"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{t("publishWarning")}</span>
        </div>

        {hasErrors ? (
          <div
            role="alert"
            className="flex flex-col gap-2 rounded-lg border border-red bg-red-soft p-3"
          >
            <p className="text-sm font-semibold text-red">{t("publishErrorsTitle")}</p>
            <FloorIssueList issues={errors} extraMessages={serverErrors} />
          </div>
        ) : (
          <p className="text-sm font-medium text-moss">{t("publishNoErrors")}</p>
        )}

        {!canPublish && !hasErrors && layout?.status === "published" ? (
          <p className="text-sm text-ink-2">{t("publishNoDraft")}</p>
        ) : null}
      </div>
    </Dialog>
  );
}
