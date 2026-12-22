"use client";

import { Button, buttonVariants } from "@vif/ui";
import { Check, Download, Info, Printer, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";
import { useGuestLabels } from "@/components/guests/guest-card";
import { buildMatrixFromTree, localizedItemName, PRIORITY_ALLERGENS } from "@/features/menu/model";
import type { MenuTree } from "@/features/menu/types";

export interface AllergenMatrixViewProps {
  tree: MenuTree;
  venueId: string;
  venueName: string;
  canEdit: boolean;
  onToggle: (itemId: string, allergen: string) => void;
}

export function AllergenMatrixView({
  tree,
  venueId,
  venueName,
  canEdit,
  onToggle,
}: AllergenMatrixViewProps) {
  const t = useTranslations("menu");
  const locale = useLocale();
  const { allergenLabel } = useGuestLabels();
  const matrix = useMemo(() => buildMatrixFromTree(tree), [tree]);
  const editable = canEdit && tree.status === "draft";
  const generatedAt = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date()),
    [locale],
  );
  const csvHref = `/api/venues/${encodeURIComponent(venueId)}/menus/allergen-sheet?format=csv&menuId=${encodeURIComponent(tree.id)}`;

  return (
    <>
      <div className="flex flex-col gap-4 print:hidden" data-testid="allergen-matrix">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-ink">{t("matrixTitle")}</h2>
            <p className="vif-tabular text-sm text-ink-2">
              {t("matrixFoodCount", { count: matrix.rows.length })}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={csvHref}
              download
              className={buttonVariants({ variant: "secondary", size: "md" })}
              data-testid="allergen-export-csv"
            >
              <Download className="size-icon-md" aria-hidden="true" />
              {t("exportCsv")}
            </a>
            <Button
              variant="secondary"
              size="md"
              leadingIcon={<Printer className="size-icon-md" aria-hidden="true" />}
              onClick={() => window.print()}
              data-testid="allergen-print"
            >
              {t("print")}
            </Button>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-amber bg-amber-soft p-3 text-sm text-ink">
          <TriangleAlert
            className="mt-0.5 size-icon-md shrink-0 text-amber"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div className="flex flex-col gap-1">
            <p>{t("matrixDisclaimer")}</p>
            {matrix.missingDataIds.length > 0 ? (
              <p className="font-medium text-amber" data-testid="allergen-missing-warning">
                {t("matrixMissing", { count: matrix.missingDataIds.length })}
              </p>
            ) : null}
          </div>
        </div>

        {matrix.rows.length === 0 ? (
          <div className="rounded-lg border border-line bg-surface p-6 text-center text-sm text-ink-2">
            {t("matrixEmpty")}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-sunken">
                  <th
                    scope="col"
                    className="sticky left-0 z-20 min-w-[220px] bg-surface-sunken px-3 py-2 text-left text-xs font-semibold text-ink-2"
                  >
                    {t("columnItem")}
                  </th>
                  {PRIORITY_ALLERGENS.map((allergen) => (
                    <th
                      key={allergen}
                      scope="col"
                      className="min-w-[72px] px-1 py-2 text-center align-bottom text-xs font-medium text-ink-2"
                    >
                      {allergenLabel(allergen)}
                    </th>
                  ))}
                  <th
                    scope="col"
                    className="min-w-[72px] px-1 py-2 text-center text-xs font-medium text-ink-2"
                  >
                    {t("matrixVaries")}
                  </th>
                  <th
                    scope="col"
                    className="min-w-[120px] px-2 py-2 text-left text-xs font-medium text-ink-2"
                  >
                    {t("matrixCustomColumn")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {matrix.rows.map((row) => {
                  const displayName = localizedItemName(row, locale);
                  const categoryName =
                    locale === "en-CA"
                      ? row.categoryNameEn || row.categoryNameFr
                      : row.categoryNameFr || row.categoryNameEn;
                  return (
                    <tr
                      key={row.itemId}
                      className={[
                        "border-t border-line",
                        row.hasAllergenData ? "" : "bg-amber-soft/40",
                      ].join(" ")}
                    >
                      <th
                        scope="row"
                        className="sticky left-0 z-10 min-w-[220px] bg-surface px-3 py-2 text-left font-medium text-ink"
                      >
                        <span className="block">{displayName}</span>
                        {categoryName ? (
                          <span className="block text-xs font-normal text-ink-2">
                            {categoryName}
                          </span>
                        ) : null}
                        {!row.hasAllergenData ? (
                          <span className="mt-1 flex items-center gap-1 text-xs font-medium text-amber">
                            <TriangleAlert className="size-icon-sm" aria-hidden="true" />
                            {t("matrixNoData")}
                          </span>
                        ) : null}
                      </th>
                      {PRIORITY_ALLERGENS.map((allergen) => {
                        const marked = row.marks[allergen] === true;
                        return (
                          <td key={allergen} className="border-l border-line/60 p-0 text-center">
                            <button
                              type="button"
                              disabled={!editable}
                              aria-pressed={marked}
                              aria-label={`${displayName} — ${allergenLabel(allergen)}`}
                              onClick={() => onToggle(row.itemId, allergen)}
                              className={[
                                "vif-focus-ring inline-flex size-11 items-center justify-center rounded-sm transition-colors",
                                marked
                                  ? "bg-accent-soft text-accent"
                                  : "text-ink-3 hover:bg-surface-sunken disabled:hover:bg-transparent",
                              ].join(" ")}
                            >
                              {marked ? (
                                <Check
                                  className="size-icon-md"
                                  strokeWidth={2.25}
                                  aria-hidden="true"
                                />
                              ) : null}
                            </button>
                          </td>
                        );
                      })}
                      <td className="border-l border-line/60 p-0 text-center">
                        <button
                          type="button"
                          disabled={!editable}
                          aria-pressed={row.varies}
                          aria-label={`${displayName} — ${t("matrixVaries")}`}
                          onClick={() => onToggle(row.itemId, "varies")}
                          className={[
                            "vif-focus-ring inline-flex size-11 items-center justify-center rounded-sm transition-colors",
                            row.varies
                              ? "bg-amber-soft text-amber"
                              : "text-ink-3 hover:bg-surface-sunken disabled:hover:bg-transparent",
                          ].join(" ")}
                        >
                          {row.varies ? (
                            <TriangleAlert
                              className="size-icon-md"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          ) : null}
                        </button>
                      </td>
                      <td className="border-l border-line/60 px-2 py-2 text-xs text-ink-2">
                        {row.custom.length > 0 ? row.custom.join(", ") : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-start gap-2 text-xs text-ink-2">
          <Info className="mt-0.5 size-icon-sm shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <p>{t("matrixDisclaimer")}</p>
        </div>
      </div>

      <section aria-label={t("matrixSheetTitle")} className="hidden print:block">
        <div className="mb-4 flex flex-col gap-1 border-b border-line pb-3">
          <p className="text-sm font-medium text-ink-2">{venueName}</p>
          <h1 className="text-2xl font-semibold text-ink">{t("matrixSheetTitle")}</h1>
          <p className="text-sm text-ink">
            {tree.name} · {t("versionLabel", { version: tree.version })}
          </p>
          <p className="vif-tabular text-xs text-ink-2">
            {t("qrPrintedAt", { date: generatedAt })}
          </p>
        </div>
        <p className="mb-4 rounded border border-amber bg-amber-soft p-2 text-sm text-ink">
          {t("matrixDisclaimer")}
        </p>
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr>
              <th className="border border-line px-1 py-1 text-left">{t("columnItem")}</th>
              {PRIORITY_ALLERGENS.map((allergen) => (
                <th key={allergen} className="border border-line px-0.5 py-1 text-center">
                  {allergenLabel(allergen)}
                </th>
              ))}
              <th className="border border-line px-1 py-1 text-center">{t("matrixVaries")}</th>
              <th className="border border-line px-1 py-1 text-left">{t("matrixCustomColumn")}</th>
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((row) => {
              const displayName = localizedItemName(row, locale);
              return (
                <tr key={row.itemId}>
                  <th className="border border-line px-1 py-1 text-left font-medium">
                    {displayName}
                    {row.hasAllergenData ? null : ` (${t("matrixNoData")})`}
                  </th>
                  {PRIORITY_ALLERGENS.map((allergen) => (
                    <td key={allergen} className="border border-line px-0.5 py-1 text-center">
                      {row.marks[allergen] ? "✓" : ""}
                    </td>
                  ))}
                  <td className="border border-line px-1 py-1 text-center">
                    {row.varies ? "!" : ""}
                  </td>
                  <td className="border border-line px-1 py-1">{row.custom.join(", ")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {matrix.missingDataIds.length > 0 ? (
          <p className="mt-2 text-xs text-amber">
            {t("matrixMissing", { count: matrix.missingDataIds.length })}
          </p>
        ) : null}
      </section>
    </>
  );
}
