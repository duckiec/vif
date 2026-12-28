"use client";

import type { Item86Reason } from "@vif/domain/board86";
import { Button, SegmentedControl, Sheet, Textarea } from "@vif/ui";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import {
  BOARD86_DEFAULT_REASON,
  BOARD86_REASON_LABEL_KEYS,
  BOARD86_REASON_ORDER,
  localizedIngredientName,
  localizedItemName,
} from "@/features/board86/model";
import type {
  Board86Ingredient,
  Board86Item,
  Board86Snapshot,
  Mark86Payload,
} from "@/features/board86/types";

export interface Mark86SheetProps {
  open: boolean;
  item: Board86Item | null;
  snapshot: Board86Snapshot | null;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (payload: Mark86Payload) => void;
}

function defaultIngredientKey(
  item: Board86Item | null,
  ingredients: ReadonlyArray<Board86Ingredient>,
): string {
  if (!item) {
    return ingredients[0]?.key ?? "";
  }
  for (const key of item.ingredientKeys) {
    if (ingredients.some((ingredient) => ingredient.key === key)) {
      return key;
    }
  }
  return ingredients[0]?.key ?? "";
}

export function Mark86Sheet({
  open,
  item,
  snapshot,
  busy,
  onOpenChange,
  onConfirm,
}: Mark86SheetProps) {
  const t = useTranslations("board");
  const locale = useLocale();
  const ingredients = snapshot?.ingredients ?? [];
  const fallbackIngredient = useMemo(
    () => defaultIngredientKey(item, ingredients),
    [ingredients, item],
  );
  const [reason, setReason] = useState<Item86Reason>(BOARD86_DEFAULT_REASON);
  const [scope, setScope] = useState<"item" | "ingredient">("item");
  const [ingredientKey, setIngredientKey] = useState(fallbackIngredient);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open || !item) {
      return;
    }
    setReason(BOARD86_DEFAULT_REASON);
    setScope("item");
    setIngredientKey(fallbackIngredient);
    setNote("");
  }, [open, item, fallbackIngredient]);

  if (!item) {
    return null;
  }

  const selectedIngredient = ingredients.find((entry) => entry.key === ingredientKey) ?? null;
  const affectedItems = selectedIngredient
    ? selectedIngredient.dependentItems
    : (snapshot?.items
        .filter((candidate) => candidate.ingredientKeys.includes(ingredientKey))
        .map((candidate) => ({
          id: candidate.id,
          nameFr: candidate.nameFr,
          nameEn: candidate.nameEn,
          categoryName: candidate.categoryName,
          menuName: candidate.menuName,
          stationName: candidate.stationName,
          priceCents: candidate.priceCents,
        })) ?? []);
  const canSubmit =
    !busy && (scope === "item" || (Boolean(ingredientKey) && affectedItems.length > 0));
  const itemName = localizedItemName(item, locale);

  function submit(): void {
    if (!item || !canSubmit) {
      return;
    }
    const trimmedNote = note.trim();
    if (scope === "item") {
      onConfirm({
        scope: "item",
        menuItemId: item.id,
        reason,
        ...(trimmedNote ? { note: trimmedNote } : {}),
      });
    } else {
      onConfirm({
        scope: "ingredient",
        ingredientKey,
        reason,
        ...(trimmedNote ? { note: trimmedNote } : {}),
      });
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      side="right"
      title={t("sheetTitle")}
      description={t("sheetDescription")}
      closeLabel={t("cancel")}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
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
            disabled={!canSubmit}
            data-testid="board-confirm-86"
            onClick={submit}
          >
            {busy ? t("submitting") : t("submitMark")}
          </Button>
        </div>
      }
    >
      <div data-testid="board-86-sheet" className="flex flex-col gap-5">
        <p className="rounded-md border border-line bg-surface-sunken px-3 py-2 text-sm font-medium text-ink">
          {t("selectedItem", { name: itemName })}
        </p>

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium text-ink">{t("reasonLabel")}</legend>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("reasonLabel")}>
            {BOARD86_REASON_ORDER.map((value) => {
              const selected = reason === value;
              return (
                <label key={value} className="relative block cursor-pointer">
                  <input
                    type="radio"
                    name="board86-reason"
                    value={value}
                    checked={selected}
                    onChange={() => setReason(value)}
                    className="peer absolute inset-0 z-10 m-0 size-full cursor-pointer opacity-0"
                  />
                  <span
                    data-testid={`board-reason-${value}`}
                    className={[
                      "flex min-h-11 items-center justify-center rounded-md border px-3 py-2 text-center text-sm font-medium transition-colors duration-[var(--motion-fast)]",
                      "peer-focus-visible:ring-2 peer-focus-visible:ring-accent",
                      selected
                        ? "border-accent bg-accent-soft text-ink"
                        : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink",
                    ].join(" ")}
                  >
                    {t(BOARD86_REASON_LABEL_KEYS[value])}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-ink">{t("scopeLabel")}</p>
          <SegmentedControl
            label={t("scopeLabel")}
            value={scope}
            onValueChange={(value) => {
              if (value === "item" || value === "ingredient") {
                setScope(value);
              }
            }}
            options={[
              { value: "item", label: t("scopeItem") },
              { value: "ingredient", label: t("scopeIngredient") },
            ]}
          />
        </div>

        {scope === "ingredient" ? (
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
              <span>{t("ingredientLabel")}</span>
              <select
                data-testid="board-ingredient-select"
                aria-label={t("ingredientLabel")}
                value={ingredientKey}
                onChange={(event) => setIngredientKey(event.target.value)}
                disabled={busy || ingredients.length === 0}
                className="vif-focus-ring min-h-11 w-full rounded-md border border-line bg-surface-sunken px-3 text-sm text-ink"
              >
                {ingredients.length === 0 ? (
                  <option value="">{t("noIngredients")}</option>
                ) : (
                  <>
                    <option value="">{t("ingredientPlaceholder")}</option>
                    {ingredients.map((ingredient) => (
                      <option key={ingredient.key} value={ingredient.key}>
                        {localizedIngredientName(ingredient, locale)} (
                        {t("ingredientDependentCount", { count: ingredient.itemIds.length })})
                      </option>
                    ))}
                  </>
                )}
              </select>
            </label>

            <section className="flex flex-col gap-2 rounded-md border border-line bg-surface p-3">
              <h3 className="text-sm font-medium text-ink">{t("affectedTitle")}</h3>
              {affectedItems.length === 0 ? (
                <p className="text-sm text-ink-2">{t("affectedEmpty")}</p>
              ) : (
                <ul data-testid="board-affected-items" className="flex flex-col gap-1.5">
                  {affectedItems.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-center justify-between gap-3 text-sm text-ink"
                    >
                      <span className="min-w-0 truncate font-medium">
                        {locale === "en-CA" ? entry.nameEn : entry.nameFr}
                      </span>
                      <span className="shrink-0 text-xs text-ink-2">{entry.categoryName}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        ) : null}

        <Textarea
          label={t("noteLabel")}
          placeholder={t("notePlaceholder")}
          value={note}
          maxLength={240}
          showCount
          textareaSize="sm"
          disabled={busy}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
    </Sheet>
  );
}
