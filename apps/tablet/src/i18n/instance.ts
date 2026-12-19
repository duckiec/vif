import {
  catalogs,
  createTranslator,
  defaultLocale,
  type Locale,
  type MessageKey,
  type MessageValues,
  type Translator,
} from "@vif/i18n";
import { I18n } from "i18n-js";

/**
 * Tablet translation engine: i18n-js stores the shared catalogs and performs
 * lookup/interpolation; Intl formatting stays on the shared translator so
 * dates, times, and money match web and KDS exactly. The catalog placeholder
 * syntax is `{name}`, so the instance's placeholder regex matches that form.
 */
export interface TabletTranslator extends Translator {
  readonly locale: Locale;
}

export function createTabletI18n(locale: Locale = defaultLocale): TabletTranslator {
  const engine = new I18n(
    {
      "fr-CA": catalogs["fr-CA"],
      "en-CA": catalogs["en-CA"],
    },
    {
      locale,
      defaultLocale,
      enableFallback: true,
      placeholder: /\{(\w+)\}/g,
    },
  );

  const formatting = createTranslator(locale);

  return {
    locale,
    t: (key: MessageKey, values?: MessageValues): string => {
      const result: unknown = engine.t(key, values ? { ...values } : undefined);
      return typeof result === "string" ? result : String(result);
    },
    formatNumber: formatting.formatNumber,
    formatCurrency: formatting.formatCurrency,
    formatPercent: formatting.formatPercent,
    formatDate: formatting.formatDate,
    formatTime: formatting.formatTime,
  };
}
