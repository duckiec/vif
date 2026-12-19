import { createTranslator, defaultLocale, type Locale, type Translator } from "@vif/i18n";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { kdsLocaleStorageKey, readStoredLocale } from "../lib/preferences";

export interface KdsI18n extends Translator {
  setLocale: (locale: Locale) => void;
}

const KdsI18nContext = createContext<KdsI18n | null>(null);

function initialLocale(): Locale {
  if (typeof window === "undefined") {
    return defaultLocale;
  }
  return readStoredLocale(window.localStorage);
}

export function KdsI18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const translator = useMemo(() => createTranslator(locale), [locale]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dataset.theme = "pass";
    document.title = `${translator.t("common.appName")} — ${translator.t("kds.title")}`;
    try {
      window.localStorage.setItem(kdsLocaleStorageKey, locale);
    } catch {
      // Private browsing can block storage; the session still switches in memory.
    }
  }, [locale, translator]);

  const setLocaleAndPersist = useCallback((next: Locale) => {
    setLocale(next);
  }, []);

  const value = useMemo<KdsI18n>(
    () => ({
      ...translator,
      setLocale: setLocaleAndPersist,
    }),
    [translator, setLocaleAndPersist],
  );

  return <KdsI18nContext.Provider value={value}>{children}</KdsI18nContext.Provider>;
}

export function useKdsI18n(): KdsI18n {
  const context = useContext(KdsI18nContext);
  if (!context) {
    throw new Error("useKdsI18n must be used inside KdsI18nProvider");
  }
  return context;
}
