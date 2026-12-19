import { htmlLang, type Locale } from "@vif/i18n";
import { createContext, type ReactNode, useContext, useEffect, useMemo } from "react";
import { createTabletI18n, type TabletTranslator } from "../i18n/instance";
import { usePreferences } from "./preferences-provider";

export interface I18nContextValue extends TabletTranslator {
  setLocale: (locale: Locale) => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);

/**
 * i18n-js-backed provider. Switching locale updates the translator in place
 * (no reload) and keeps `document.documentElement.lang` in sync on web.
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const { locale, setLocale } = usePreferences();
  const translator = useMemo(() => createTabletI18n(locale), [locale]);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = htmlLang[locale];
    }
  }, [locale]);

  const value = useMemo<I18nContextValue>(
    () => ({
      ...translator,
      setLocale,
    }),
    [translator, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error("useI18n must be used inside I18nProvider");
  }
  return context;
}
