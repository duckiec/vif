"use client";

import {
  createTranslator,
  htmlLang,
  isLocale,
  type Locale,
  localeShortLabels,
  locales,
  type MessageKey,
} from "@vif/i18n";
import { Badge, Sheet } from "@vif/ui";
import { Ban, Check, Info, Printer, TriangleAlert, Wine } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ALLERGEN_LABEL_KEYS,
  DIETARY_LABEL_KEYS,
  localizedCategoryName,
  localizedItemDescription,
  localizedItemName,
  menuDisplayName,
  PRIORITY_ALLERGENS,
} from "@/features/menu/model";
import type {
  PublicMenu,
  PublicMenuCategory,
  PublicMenuItem,
  PublicMenuResponse,
} from "@/features/menu/types";

export interface PublicQrMenuProps {
  slug: string;
  initialLocale: Locale;
  initialData: PublicMenuResponse | null;
  initialNotFound?: boolean;
}

interface WineMetadata {
  kind?: string;
  byGlass?: boolean;
  glassDefault?: boolean;
  glassPriceCents?: number | null;
  bottlePriceCents?: number | null;
  producer?: string;
  vintage?: number;
  region?: string;
  appellation?: string;
  natural?: boolean;
  tastingNoteFr?: string;
  tastingNoteEn?: string;
}

function pickDefaultMenuId(menus: ReadonlyArray<PublicMenu>): string | null {
  const dinner = menus.find((menu) => menu.name === "Dîner");
  return dinner?.id ?? menus[0]?.id ?? null;
}

function isWineItem(item: PublicMenuItem): boolean {
  return item.kind === "wine" || item.metadata?.kind === "wine";
}

function wineMeta(item: PublicMenuItem): WineMetadata | null {
  return isWineItem(item) ? (item.metadata as WineMetadata) : null;
}

export function PublicQrMenu({
  slug,
  initialLocale,
  initialData,
  initialNotFound = false,
}: PublicQrMenuProps) {
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const tr = useMemo(() => createTranslator(locale), [locale]);
  const t = tr.t;
  const [data, setData] = useState<PublicMenuResponse | null>(initialData);
  const dataRef = useRef<PublicMenuResponse | null>(initialData);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);
  const [notFound, setNotFound] = useState(initialNotFound);
  const [loadError, setLoadError] = useState(false);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(
    initialData ? pickDefaultMenuId(initialData.menus) : null,
  );
  const [allergenFilter, setAllergenFilter] = useState("");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [allergenSheetOpen, setAllergenSheetOpen] = useState(false);

  const formatPrice = useCallback(
    (cents: number): string => tr.formatCurrency(cents / 100).replace(/[\u00a0\u202f]/g, " "),
    [tr],
  );

  const allergenLabel = useCallback(
    (token: string): string => {
      const key = ALLERGEN_LABEL_KEYS[token];
      return key ? t(key as MessageKey) : token;
    },
    [t],
  );

  useEffect(() => {
    document.documentElement.lang = htmlLang[locale];
  }, [locale]);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const response = await fetch(
        `/api/public/venues/${encodeURIComponent(slug)}/menu?locale=${encodeURIComponent(locale)}`,
        { cache: "no-store" },
      );
      if (response.status === 404) {
        setNotFound(true);
        return;
      }
      if (!response.ok) {
        throw new Error("menu_request_failed");
      }
      const next = (await response.json()) as PublicMenuResponse;
      setData(next);
      setNotFound(false);
      setLoadError(false);
    } catch {
      if (!dataRef.current) {
        setLoadError(true);
      }
    }
  }, [slug, locale]);

  useEffect(() => {
    if (!initialData && !initialNotFound) {
      void refresh();
    }
  }, [initialData, initialNotFound, refresh]);

  useEffect(() => {
    if (notFound) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    }, 10_000);
    const onVisibility = (): void => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refresh, notFound]);

  useEffect(() => {
    if (!data) {
      return;
    }
    if (data.menus.length > 0 && !data.menus.some((menu) => menu.id === activeMenuId)) {
      setActiveMenuId(pickDefaultMenuId(data.menus));
    }
  }, [data, activeMenuId]);

  function changeLocale(next: Locale): void {
    if (!isLocale(next) || next === locale) {
      return;
    }
    setLocale(next);
    const url = new URL(window.location.href);
    url.searchParams.set("lang", next === "en-CA" ? "en" : "fr");
    window.history.replaceState(null, "", url.toString());
  }

  const activeMenu = data?.menus.find((menu) => menu.id === activeMenuId) ?? data?.menus[0] ?? null;
  const filterToken = allergenFilter.trim().toLowerCase();
  const visibleCategories = useMemo(() => {
    if (!activeMenu) {
      return [] as PublicMenuCategory[];
    }
    if (!filterToken) {
      return activeMenu.categories;
    }
    return activeMenu.categories
      .map((category) => ({
        ...category,
        items: category.items.filter((item) => {
          const allergens = item.allergens.map((entry) => entry.toLowerCase());
          if (allergens.includes(filterToken)) {
            return false;
          }
          if (allergens.includes("varies")) {
            return false;
          }
          return true;
        }),
      }))
      .filter((category) => category.items.length > 0);
  }, [activeMenu, filterToken]);

  const selectedItem = useMemo(() => {
    if (!data || !selectedItemId) {
      return null;
    }
    for (const menu of data.menus) {
      for (const category of menu.categories) {
        const found = category.items.find((item) => item.id === selectedItemId);
        if (found) {
          return found;
        }
      }
    }
    return null;
  }, [data, selectedItemId]);

  const formattedGeneratedAt = useMemo(() => {
    if (!data) {
      return "";
    }
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(data.generatedAt));
  }, [data, locale]);

  if (notFound) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-[720px] items-center justify-center px-4 py-8">
        <div className="w-full rounded-xl border border-line bg-surface p-6 text-center">
          <p role="alert" className="text-base font-medium text-ink">
            {t("menu.qrNotFound")}
          </p>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-[720px] items-center justify-center px-4 py-8">
        <p role="status" className="text-sm text-ink-2">
          {loadError ? t("menu.loadError") : t("menu.loading")}
        </p>
      </main>
    );
  }

  const venue = data.venue;
  const matrix = data.allergenMatrix;
  const menuSheetOpen = allergenSheetOpen;

  return (
    <>
      <div className="min-h-dvh bg-canvas text-ink print:hidden">
        <header className="sticky top-0 z-sticky flex h-14 items-center border-b border-line bg-canvas/95 backdrop-blur">
          <div className="mx-auto flex w-full max-w-[720px] items-center justify-between gap-3 px-4">
            <div className="flex min-w-0 items-center gap-2">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-accent" />
              <h1 className="truncate text-base font-semibold text-ink">{venue.name}</h1>
            </div>
            <fieldset className="m-0 flex min-w-0 shrink-0 items-center rounded-md border border-line bg-surface p-0.5">
              <legend className="sr-only">{t("menu.qrLanguage")}</legend>
              {locales.map((value) => {
                const active = locale === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    data-testid={`qr-lang-${value === "fr-CA" ? "fr" : "en"}`}
                    onClick={() => changeLocale(value)}
                    className={[
                      "vif-focus-ring min-h-11 min-w-11 rounded-sm px-2.5 text-sm font-medium transition-colors",
                      active ? "bg-accent-soft text-ink" : "text-ink-2 hover:text-ink",
                    ].join(" ")}
                  >
                    {localeShortLabels[value]}
                  </button>
                );
              })}
            </fieldset>
          </div>
        </header>

        <nav
          aria-label={t("menu.qrCategoriesLabel")}
          className="sticky top-14 z-sticky border-b border-line bg-canvas/95 backdrop-blur"
        >
          <div className="mx-auto flex max-w-[720px] items-center gap-2 overflow-x-auto px-4 py-1.5">
            {visibleCategories.map((category) => (
              <a
                key={category.id}
                href={`#category-${category.id}`}
                className="vif-focus-ring inline-flex min-h-11 shrink-0 items-center rounded-full border border-line bg-surface px-3 text-sm text-ink hover:bg-surface-sunken"
              >
                {localizedCategoryName(category, locale)}
              </a>
            ))}
            <button
              type="button"
              onClick={() => setAllergenSheetOpen(true)}
              data-testid="qr-open-allergen-sheet"
              className="vif-focus-ring inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-amber bg-amber-soft px-3 text-sm font-medium text-ink"
            >
              <TriangleAlert className="size-icon-sm text-amber" aria-hidden="true" />
              {t("menu.qrJumpAllergens")}
            </button>
          </div>
        </nav>

        <main className="mx-auto flex w-full max-w-[720px] flex-col gap-4 px-4 pt-3 pb-10">
          {data.menus.length > 1 ? (
            <div
              role="tablist"
              aria-label={t("menu.qrMenuTabsLabel")}
              className="flex items-center gap-1 overflow-x-auto rounded-md bg-surface-sunken p-1"
            >
              {data.menus.map((menu) => {
                const active = activeMenu?.id === menu.id;
                return (
                  <button
                    key={menu.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`qr-menu-tab-${menu.name}`}
                    onClick={() => setActiveMenuId(menu.id)}
                    className={[
                      "vif-focus-ring min-h-11 shrink-0 rounded-sm px-3 text-sm font-medium transition-colors",
                      active ? "bg-surface text-ink shadow-2" : "text-ink-2 hover:text-ink",
                    ].join(" ")}
                  >
                    {menuDisplayName(menu.name, locale)}
                  </button>
                );
              })}
            </div>
          ) : null}

          <div
            data-testid="qr-disclaimer"
            className="flex items-start gap-2 rounded-lg border border-amber bg-amber-soft p-3 text-sm text-ink"
          >
            <TriangleAlert
              className="mt-0.5 size-icon-md shrink-0 text-amber"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <p>{t("menu.qrDisclaimer")}</p>
          </div>

          <div className="flex flex-col gap-1.5 rounded-xl border border-amber bg-amber-soft p-3">
            <label
              htmlFor="qr-allergen-filter"
              className="flex items-center gap-1.5 text-sm font-semibold text-ink"
            >
              <TriangleAlert className="size-icon-sm text-amber" aria-hidden="true" />
              {t("menu.qrAllergenFilterLabel")}
            </label>
            <select
              id="qr-allergen-filter"
              data-testid="qr-allergen-filter"
              value={allergenFilter}
              onChange={(event) => setAllergenFilter(event.target.value)}
              className="vif-focus-ring min-h-11 w-full rounded-md border border-amber bg-surface px-3 text-sm text-ink"
            >
              <option value="">{t("menu.qrAllergenFilterNone")}</option>
              {PRIORITY_ALLERGENS.map((allergen) => (
                <option key={allergen} value={allergen}>
                  {allergenLabel(allergen)}
                </option>
              ))}
            </select>
          </div>

          {!activeMenu || activeMenu.categories.length === 0 ? (
            <p className="rounded-xl border border-line bg-surface p-6 text-center text-sm text-ink-2">
              {t("menu.qrEmpty")}
            </p>
          ) : visibleCategories.length === 0 ? (
            <p
              data-testid="qr-no-results"
              className="rounded-xl border border-line bg-surface p-6 text-center text-sm text-ink-2"
            >
              {t("menu.qrNoResults")}
            </p>
          ) : (
            visibleCategories.map((category) => {
              const originalCategory =
                activeMenu.categories.find((entry) => entry.id === category.id) ?? category;
              const wineCount = originalCategory.items.filter(isWineItem).length;
              const glassDefaults = originalCategory.items.filter(
                (item) => wineMeta(item)?.glassDefault === true,
              ).length;
              return (
                <section
                  key={category.id}
                  id={`category-${category.id}`}
                  data-testid={`qr-category-${category.id}`}
                  className="flex scroll-mt-32 flex-col gap-2"
                >
                  <h2 className="pt-2 text-lg font-semibold text-ink">
                    {localizedCategoryName(category, locale)}
                  </h2>
                  {wineCount > 0 ? (
                    <div className="flex flex-col gap-1 rounded-lg border border-line bg-surface-sunken p-3 text-xs text-ink-2">
                      {glassDefaults > 0 ? (
                        <p className="font-medium text-ink">
                          {t("menu.qrWineGlassDefaults", { count: glassDefaults })}
                        </p>
                      ) : null}
                      <p>{t("menu.qrSulphitesNote")}</p>
                    </div>
                  ) : null}
                  <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
                    {category.items.map((item) => {
                      const name = localizedItemName(item, locale);
                      const description = localizedItemDescription(item, locale);
                      const meta = wineMeta(item);
                      const varies = item.allergens.some(
                        (entry) => entry.toLowerCase() === "varies",
                      );
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            data-testid={`qr-item-${item.id}`}
                            onClick={() => setSelectedItemId(item.id)}
                            className="vif-focus-ring flex min-h-11 w-full items-start justify-between gap-3 p-3 text-left hover:bg-surface-sunken"
                          >
                            {item.image?.url ? (
                              // biome-ignore lint/performance/noImgElement: menu images are arbitrary venue URLs.
                              <img
                                src={item.image.url}
                                alt={
                                  (locale === "en-CA" ? item.image.altEn : item.image.altFr) || name
                                }
                                className="hidden size-16 shrink-0 rounded-md border border-line object-cover sm:block"
                              />
                            ) : null}
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-ink">{name}</span>
                                {item.soldOut ? (
                                  <Badge
                                    tone="red"
                                    variant="status"
                                    icon={<Ban className="size-icon-sm" aria-hidden="true" />}
                                  >
                                    {t("menu.qrSoldOut")}
                                  </Badge>
                                ) : null}
                                {meta?.glassDefault ? (
                                  <Badge
                                    tone="accent"
                                    variant="status"
                                    icon={<Wine className="size-icon-sm" aria-hidden="true" />}
                                  >
                                    {t("menu.qrGlassDefault")}
                                  </Badge>
                                ) : null}
                              </span>
                              {meta?.producer ? (
                                <span className="mt-0.5 block text-xs text-ink-2">
                                  {[meta.producer, meta.vintage, meta.region]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                              ) : null}
                              {description ? (
                                <span className="mt-1 line-clamp-2 block text-xs text-ink-2">
                                  {description}
                                </span>
                              ) : null}
                              {item.dietary.length > 0 ? (
                                <span className="mt-1.5 flex flex-wrap gap-1">
                                  {item.dietary.map((tag) => {
                                    const key = DIETARY_LABEL_KEYS[tag];
                                    return key ? (
                                      <Badge key={tag} variant="tag">
                                        {t(key as MessageKey)}
                                      </Badge>
                                    ) : null;
                                  })}
                                </span>
                              ) : null}
                              {varies ? (
                                <span className="mt-1.5 flex items-center gap-1 text-xs font-medium text-amber">
                                  <TriangleAlert className="size-icon-sm" aria-hidden="true" />
                                  {t("menu.qrAskServer")}
                                </span>
                              ) : null}
                            </span>
                            <span className="flex shrink-0 flex-col items-end gap-0.5">
                              <span
                                className={[
                                  "vif-tabular text-sm font-semibold",
                                  item.soldOut ? "text-ink-2 line-through" : "text-ink",
                                ].join(" ")}
                              >
                                {formatPrice(item.priceCents)}
                              </span>
                              {isWineItem(item) &&
                              meta?.byGlass &&
                              typeof meta.bottlePriceCents === "number" ? (
                                <span className="vif-tabular text-xs text-ink-2">
                                  {formatPrice(meta.bottlePriceCents)}
                                </span>
                              ) : null}
                            </span>
                            <span className="sr-only">{t("menu.qrItemAction")}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })
          )}

          <footer className="flex flex-col gap-1 border-t border-line pt-4 text-xs text-ink-2">
            <p className="font-medium text-ink">{venue.name}</p>
            {venue.address ? <p>{venue.address}</p> : null}
            <Link
              href={`/privacy?lang=${locale === "en-CA" ? "en" : "fr"}`}
              className="font-medium text-accent-hover underline underline-offset-4"
              data-testid="qr-privacy-link"
            >
              {t("privacy.metaTitle")}
            </Link>
          </footer>
        </main>
      </div>

      <Sheet
        open={selectedItem !== null}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedItemId(null);
          }
        }}
        title={selectedItem ? localizedItemName(selectedItem, locale) : ""}
        closeLabel={t("common.close")}
        className="print:hidden"
        overlayClassName="print:hidden"
      >
        {selectedItem ? (
          <div className="flex flex-col gap-4" data-testid="qr-item-sheet">
            <div className="flex items-start gap-2 rounded-lg border border-amber bg-amber-soft p-3 text-xs text-ink">
              <TriangleAlert
                className="mt-0.5 size-icon-sm shrink-0 text-amber"
                aria-hidden="true"
              />
              <p>{t("menu.qrDisclaimer")}</p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {selectedItem.soldOut ? (
                  <Badge
                    tone="red"
                    variant="status"
                    icon={<Ban className="size-icon-sm" aria-hidden="true" />}
                  >
                    {t("menu.qrSoldOut")}
                  </Badge>
                ) : null}
                {wineMeta(selectedItem)?.glassDefault ? (
                  <Badge
                    tone="accent"
                    variant="status"
                    icon={<Wine className="size-icon-sm" aria-hidden="true" />}
                  >
                    {t("menu.qrGlassDefault")}
                  </Badge>
                ) : null}
              </div>
              <p className="vif-tabular text-lg font-semibold text-ink">
                {formatPrice(selectedItem.priceCents)}
              </p>
            </div>
            {wineMeta(selectedItem) ? (
              <dl className="grid grid-cols-2 gap-2 rounded-md bg-surface-sunken p-3 text-sm">
                {typeof wineMeta(selectedItem)?.glassPriceCents === "number" ? (
                  <div>
                    <dt className="text-xs text-ink-2">{t("menu.qrGlass")}</dt>
                    <dd className="vif-tabular font-medium text-ink">
                      {formatPrice(wineMeta(selectedItem)?.glassPriceCents ?? 0)}
                    </dd>
                  </div>
                ) : null}
                {typeof wineMeta(selectedItem)?.bottlePriceCents === "number" ? (
                  <div>
                    <dt className="text-xs text-ink-2">{t("menu.qrBottle")}</dt>
                    <dd className="vif-tabular font-medium text-ink">
                      {formatPrice(wineMeta(selectedItem)?.bottlePriceCents ?? 0)}
                    </dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
            {selectedItem.image?.url ? (
              // biome-ignore lint/performance/noImgElement: menu images are arbitrary venue URLs.
              <img
                src={selectedItem.image.url}
                alt={
                  (locale === "en-CA" ? selectedItem.image.altEn : selectedItem.image.altFr) ||
                  localizedItemName(selectedItem, locale)
                }
                className="aspect-[4/3] w-full rounded-lg border border-line object-cover"
              />
            ) : null}
            {localizedItemDescription(selectedItem, locale) ? (
              <p className="text-sm text-ink-2">{localizedItemDescription(selectedItem, locale)}</p>
            ) : null}
            {wineMeta(selectedItem) &&
            (locale === "en-CA"
              ? wineMeta(selectedItem)?.tastingNoteEn
              : wineMeta(selectedItem)?.tastingNoteFr) ? (
              <p className="text-sm text-ink-2">
                {locale === "en-CA"
                  ? wineMeta(selectedItem)?.tastingNoteEn
                  : wineMeta(selectedItem)?.tastingNoteFr}
              </p>
            ) : null}

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-ink">{t("menu.qrAllergensTitle")}</h3>
              {selectedItem.allergens.length === 0 ? (
                <p className="text-xs text-ink-2">{t("menu.qrNoAllergens")}</p>
              ) : (
                <ul className="flex flex-wrap gap-1.5">
                  {selectedItem.allergens.map((allergen) => {
                    const lower = allergen.toLowerCase();
                    if (lower === "varies") {
                      return (
                        <li key={allergen}>
                          <Badge
                            tone="amber"
                            variant="allergen"
                            icon={<TriangleAlert className="size-icon-sm" aria-hidden="true" />}
                          >
                            {t("menu.allergenVaries")}
                          </Badge>
                        </li>
                      );
                    }
                    return (
                      <li key={allergen}>
                        <Badge tone="amber" variant="allergen">
                          {allergenLabel(allergen)}
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {selectedItem.dietary.length > 0 ? (
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-ink">{t("menu.qrDietaryTitle")}</h3>
                <ul className="flex flex-wrap gap-1.5">
                  {selectedItem.dietary.map((tag) => {
                    const key = DIETARY_LABEL_KEYS[tag];
                    return key ? (
                      <li key={tag}>
                        <Badge variant="tag">{t(key as MessageKey)}</Badge>
                      </li>
                    ) : null;
                  })}
                </ul>
              </section>
            ) : null}

            {selectedItem.modifierGroups.length > 0 ? (
              <section className="flex flex-col gap-3">
                <h3 className="text-sm font-semibold text-ink">{t("menu.modifiersTitle")}</h3>
                {selectedItem.modifierGroups.map((group) => (
                  <div
                    key={group.id}
                    className="rounded-md border border-line bg-surface-sunken p-3 text-sm"
                  >
                    <p className="font-medium text-ink">
                      {locale === "en-CA"
                        ? group.nameEn || group.nameFr
                        : group.nameFr || group.nameEn}
                    </p>
                    <ul className="mt-1 flex flex-col gap-1 text-xs text-ink-2">
                      {group.options.map((option) => (
                        <li key={option.id} className="flex justify-between gap-2">
                          <span>
                            {locale === "en-CA"
                              ? option.nameEn || option.nameFr
                              : option.nameFr || option.nameEn}
                          </span>
                          {option.priceDeltaCents > 0 ? (
                            <span className="vif-tabular shrink-0">
                              {`+ ${formatPrice(option.priceDeltaCents)}`}
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </section>
            ) : null}
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={menuSheetOpen}
        onOpenChange={setAllergenSheetOpen}
        title={t("menu.qrMenuSheetTitle")}
        closeLabel={t("common.close")}
        className="print:hidden"
        overlayClassName="print:hidden"
      >
        <div className="flex flex-col gap-4" data-testid="qr-allergen-sheet">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="vif-tabular text-xs text-ink-2">
              {t("menu.qrPrintedAt", { date: formattedGeneratedAt })}
            </p>
            <button
              type="button"
              onClick={() => window.print()}
              className="vif-focus-ring inline-flex min-h-11 items-center gap-2 rounded-md border border-line-strong bg-surface px-3 text-sm font-medium text-ink"
            >
              <Printer className="size-icon-md" aria-hidden="true" />
              {t("menu.qrPrint")}
            </button>
          </div>
          <div className="flex items-start gap-2 rounded-lg border border-amber bg-amber-soft p-3 text-xs text-ink">
            <TriangleAlert className="mt-0.5 size-icon-sm shrink-0 text-amber" aria-hidden="true" />
            <p>{t("menu.matrixDisclaimer")}</p>
          </div>
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-line bg-surface-sunken">
                  <th
                    scope="col"
                    className="sticky left-0 z-10 min-w-[160px] bg-surface-sunken px-2 py-2 text-left font-semibold text-ink-2"
                  >
                    {t("menu.columnItem")}
                  </th>
                  {PRIORITY_ALLERGENS.map((allergen) => (
                    <th
                      key={allergen}
                      scope="col"
                      className="min-w-[64px] px-1 py-2 text-center align-bottom font-medium text-ink-2"
                    >
                      {allergenLabel(allergen)}
                    </th>
                  ))}
                  <th
                    scope="col"
                    className="min-w-[56px] px-1 py-2 text-center font-medium text-ink-2"
                  >
                    {t("menu.matrixVaries")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {matrix.rows.map((row) => {
                  const name =
                    locale === "en-CA" ? row.nameEn || row.nameFr : row.nameFr || row.nameEn;
                  return (
                    <tr key={row.itemId} className="border-t border-line">
                      <th
                        scope="row"
                        className="sticky left-0 z-10 min-w-[160px] bg-surface px-2 py-1.5 text-left font-medium text-ink"
                      >
                        {name}
                        {row.categoryNameFr ? (
                          <span className="block text-[10px] font-normal text-ink-2">
                            {locale === "en-CA"
                              ? row.categoryNameEn || row.categoryNameFr
                              : row.categoryNameFr}
                          </span>
                        ) : null}
                      </th>
                      {PRIORITY_ALLERGENS.map((allergen) => (
                        <td
                          key={allergen}
                          className="border-l border-line/60 px-1 py-1.5 text-center"
                          aria-label={`${name} — ${allergenLabel(allergen)}`}
                        >
                          {row.marks[allergen] ? (
                            <Check
                              className="mx-auto size-icon-sm text-accent"
                              strokeWidth={2.25}
                              aria-hidden="true"
                            />
                          ) : null}
                        </td>
                      ))}
                      <td className="border-l border-line/60 px-1 py-1.5 text-center">
                        {row.varies ? (
                          <TriangleAlert
                            className="mx-auto size-icon-sm text-amber"
                            aria-hidden="true"
                          />
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="flex items-start gap-1.5 text-xs text-ink-2">
            <Info className="mt-0.5 size-icon-sm shrink-0" aria-hidden="true" />
            <span>{t("menu.qrDisclaimer")}</span>
          </p>
        </div>
      </Sheet>

      <section className="hidden print:block" aria-label={t("menu.qrMenuSheetTitle")}>
        <div className="mb-4 flex flex-col gap-1 border-b border-line pb-3">
          <p className="text-sm font-medium text-ink-2">{venue.name}</p>
          <h1 className="text-2xl font-semibold text-ink">{t("menu.qrMenuSheetTitle")}</h1>
          <p className="vif-tabular text-xs text-ink-2">
            {t("menu.qrPrintedAt", { date: formattedGeneratedAt })}
          </p>
        </div>
        <p className="mb-4 rounded border border-amber bg-amber-soft p-2 text-sm text-ink">
          {t("menu.matrixDisclaimer")}
        </p>
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr>
              <th className="border border-line px-1 py-1 text-left">{t("menu.columnItem")}</th>
              {PRIORITY_ALLERGENS.map((allergen) => (
                <th key={allergen} className="border border-line px-0.5 py-1 text-center">
                  {allergenLabel(allergen)}
                </th>
              ))}
              <th className="border border-line px-1 py-1 text-center">{t("menu.matrixVaries")}</th>
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((row) => {
              const name = locale === "en-CA" ? row.nameEn || row.nameFr : row.nameFr || row.nameEn;
              return (
                <tr key={row.itemId}>
                  <th className="border border-line px-1 py-1 text-left font-medium">{name}</th>
                  {PRIORITY_ALLERGENS.map((allergen) => (
                    <td key={allergen} className="border border-line px-0.5 py-1 text-center">
                      {row.marks[allergen] ? "✓" : ""}
                    </td>
                  ))}
                  <td className="border border-line px-1 py-1 text-center">
                    {row.varies ? "!" : ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-ink-2">{t("menu.qrDisclaimer")}</p>
      </section>
    </>
  );
}
