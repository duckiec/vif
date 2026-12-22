"use client";

import { htmlLang, isLocale, localeShortLabels, locales } from "@vif/i18n";
import { SegmentedControl } from "@vif/ui";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { localeCookieString } from "@/lib/preferences";

/**
 * FR/EN switch that persists the locale in a cookie and refreshes the server
 * tree in place — no full reload, so client state survives.
 */
export function LocaleSwitcher() {
  const t = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const options = locales.map((value) => ({
    value,
    label: localeShortLabels[value],
  }));

  return (
    <div aria-busy={isPending || undefined} className="shrink-0">
      <SegmentedControl
        label={t("language")}
        value={locale}
        size="lg"
        fullWidth={false}
        options={options}
        className="w-24 sm:w-28"
        onValueChange={(value) => {
          if (!isLocale(value) || value === locale) {
            return;
          }
          // biome-ignore lint/suspicious/noDocumentCookie: SSR request reads this locale cookie; no navigation or reload needed
          document.cookie = localeCookieString(value);
          document.documentElement.lang = htmlLang[value];
          startTransition(() => {
            router.refresh();
          });
        }}
      />
    </div>
  );
}
