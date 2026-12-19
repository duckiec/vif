"use client";

import { htmlLang, isLocale, localeShortLabels, locales } from "@vif/i18n";
import { SegmentedControl } from "@vif/ui";
import { useKdsI18n } from "../i18n/provider";

/** FR/EN switch for the pass: swaps the translator in place, no reload. */
export function LocaleSwitcher() {
  const { locale, setLocale, t } = useKdsI18n();

  return (
    <SegmentedControl
      label={t("common.language")}
      value={locale}
      size="lg"
      fullWidth={false}
      className="w-24"
      options={locales.map((value) => ({
        value,
        label: localeShortLabels[value],
      }))}
      onValueChange={(value) => {
        if (isLocale(value)) {
          setLocale(value);
          document.documentElement.lang = htmlLang[value];
        }
      }}
    />
  );
}
