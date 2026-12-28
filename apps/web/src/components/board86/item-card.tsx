"use client";

import { Badge, Button } from "@vif/ui";
import { Ban, CircleCheck, RotateCcw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";
import {
  localizedCategoryName,
  localizedItemName,
  reasonLabelKey,
  stationLabelKey,
} from "@/features/board86/model";
import type { Board86AccessMode, Board86Item } from "@/features/board86/types";

export interface Board86ItemCardProps {
  item: Board86Item;
  locale: string;
  currency: string;
  accessMode: Board86AccessMode;
  canManage: boolean;
  onMark: (item: Board86Item) => void;
  onRestore: (item: Board86Item) => void;
}

export function Board86ItemCard({
  item,
  locale,
  currency,
  accessMode,
  canManage,
  onMark,
  onRestore,
}: Board86ItemCardProps) {
  const t = useTranslations("board");
  const tFormatLocale = useLocale();
  const priceFormatter = useMemo(
    () =>
      new Intl.NumberFormat(tFormatLocale, {
        style: "currency",
        currency,
      }),
    [currency, tFormatLocale],
  );
  const name = localizedItemName(item, locale);
  const category = localizedCategoryName(
    { categoryName: item.categoryName, categoryNameEn: item.categoryNameEn },
    locale,
  );
  const soldOut = item.state === "sold_out";
  const stationKey = stationLabelKey(item.stationName);
  const stationLabel = stationKey ? t(stationKey) : (item.stationName ?? t("stationPass"));
  const restrictionHint =
    accessMode === "bar" && !item.isBar
      ? t("barOnlyHint")
      : accessMode === "none"
        ? t("permissionDenied")
        : undefined;

  return (
    <article
      data-testid={`board-card-${item.id}`}
      data-state={item.state}
      className={[
        "flex min-h-44 flex-col justify-between gap-3 rounded-xl border bg-surface p-4",
        soldOut ? "border-red" : "border-line",
      ].join(" ")}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-ink">{name}</h3>
          <p className="mt-0.5 text-xs text-ink-2">
            {t("categoryLabel", { menu: item.menuName, category })}
          </p>
        </div>
        <Badge
          tone={soldOut ? "red" : "moss"}
          variant="status"
          icon={
            soldOut ? (
              <Ban className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <CircleCheck className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
            )
          }
        >
          {soldOut ? t("stateSoldOut") : t("stateAvailable")}
        </Badge>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
        <span className="vif-tabular text-sm font-semibold text-ink">
          {priceFormatter.format(item.priceCents / 100)}
        </span>
        <span>{t("stationLabel", { station: stationLabel })}</span>
        {soldOut && item.active86 ? (
          <span className="font-medium text-red">{t(reasonLabelKey(item.active86.reason))}</span>
        ) : null}
      </div>

      <Button
        type="button"
        variant="secondary"
        size="md"
        fullWidth
        disabled={!canManage}
        title={restrictionHint}
        aria-label={soldOut ? t("restoreAria", { name }) : t("markSoldOutAria", { name })}
        data-testid={soldOut ? `board-restore-${item.id}` : `board-mark-${item.id}`}
        leadingIcon={
          soldOut ? (
            <RotateCcw className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Ban className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
          )
        }
        onClick={() => {
          if (soldOut) {
            onRestore(item);
          } else {
            onMark(item);
          }
        }}
      >
        {soldOut ? t("restore") : t("markSoldOut")}
      </Button>
    </article>
  );
}
