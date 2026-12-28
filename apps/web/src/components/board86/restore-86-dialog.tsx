"use client";

import { Button, Dialog, Textarea } from "@vif/ui";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { localizedActiveIngredientName, localizedItemName } from "@/features/board86/model";
import type { Board86ActiveEntry } from "@/features/board86/types";

export interface Restore86DialogProps {
  open: boolean;
  entry: Board86ActiveEntry | null;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (note: string | undefined) => void;
}

export function Restore86Dialog({
  open,
  entry,
  busy,
  onOpenChange,
  onConfirm,
}: Restore86DialogProps) {
  const t = useTranslations("board");
  const locale = useLocale();
  const [note, setNote] = useState("");

  useEffect(() => {
    if (open && entry) {
      setNote("");
    }
  }, [open, entry]);

  if (!entry) {
    return null;
  }

  const firstItem = entry.items[0];
  const itemName = firstItem ? localizedItemName(firstItem, locale) : entry.batchId;
  const ingredientName = localizedActiveIngredientName(entry, locale);
  const isIngredient = entry.scope === "ingredient";

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("restoreTitle")}
      description={
        isIngredient
          ? t("restoreBodyIngredient", {
              name: ingredientName,
              count: entry.menuItemIds.length,
            })
          : t("restoreBody", { name: itemName })
      }
      closeLabel={t("cancel")}
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            size="md"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {t("cancel")}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            loading={busy}
            data-testid="board-restore-confirm"
            onClick={() => onConfirm(note.trim() ? note.trim() : undefined)}
          >
            {busy ? t("restoring") : t("confirmRestore")}
          </Button>
        </>
      }
    >
      <div data-testid="board-restore-dialog" className="flex flex-col gap-4">
        {isIngredient ? (
          <div className="flex flex-col gap-1.5 rounded-md border border-line bg-surface p-3">
            <p className="text-sm font-medium text-ink">{t("affectedTitle")}</p>
            <ul className="flex flex-col gap-1 text-sm text-ink-2">
              {entry.items.map((item) => (
                <li key={item.id}>{localizedItemName(item, locale)}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <Textarea
          label={t("restoreNoteLabel")}
          placeholder={t("restoreNotePlaceholder")}
          value={note}
          maxLength={240}
          showCount
          textareaSize="sm"
          disabled={busy}
          data-testid="board-restore-note"
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
    </Dialog>
  );
}
