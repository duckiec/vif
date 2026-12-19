import AsyncStorage from "@react-native-async-storage/async-storage";
import { createTranslator, defaultLocale, type Locale } from "@vif/i18n";
import { darkColors, lightColors } from "@vif/tokens";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useColorScheme } from "react-native";
import { BootSkeleton } from "../components/boot-skeleton";
import {
  loadTabletPreferences,
  nextThemePreference,
  type ResolvedTheme,
  resolveColorScheme,
  type TabletPreferences,
  type ThemePreference,
  tabletLocaleStorageKey,
  tabletThemeStorageKey,
} from "../lib/preferences";
import type { TabletColors } from "../theme/theme";

export interface PreferencesContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  themePreference: ThemePreference;
  setThemePreference: (theme: ThemePreference) => void;
  cycleTheme: () => void;
  resolvedTheme: ResolvedTheme;
  colors: TabletColors;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

/** Loads device locale/theme from AsyncStorage and follows OS scheme when set to system. */
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [hydrated, setHydrated] = useState(false);
  const [locale, setLocaleState] = useState<Locale>(defaultLocale);
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>("system");

  useEffect(() => {
    let active = true;

    void loadTabletPreferences(AsyncStorage).then((loaded: TabletPreferences) => {
      if (!active) {
        return;
      }
      setLocaleState(loaded.locale);
      setThemePreferenceState(loaded.theme);
      setHydrated(true);
    });

    return () => {
      active = false;
    };
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    void AsyncStorage.setItem(tabletLocaleStorageKey, next).catch(() => {
      // Storage failure still switches the session in memory.
    });
  }, []);

  const setThemePreference = useCallback((next: ThemePreference) => {
    setThemePreferenceState(next);
    void AsyncStorage.setItem(tabletThemeStorageKey, next).catch(() => {
      // Storage failure still applies the theme for this session.
    });
  }, []);

  const cycleTheme = useCallback(() => {
    setThemePreferenceState((current) => {
      const next = nextThemePreference(current);
      void AsyncStorage.setItem(tabletThemeStorageKey, next).catch(() => {});
      return next;
    });
  }, []);

  const resolvedTheme = resolveColorScheme(themePreference, systemScheme);
  const colors: TabletColors = resolvedTheme === "dark" ? darkColors : lightColors;

  const value = useMemo<PreferencesContextValue>(
    () => ({
      locale,
      setLocale,
      themePreference,
      setThemePreference,
      cycleTheme,
      resolvedTheme,
      colors,
    }),
    [locale, setLocale, themePreference, setThemePreference, cycleTheme, resolvedTheme, colors],
  );

  if (!hydrated) {
    const boot = createTranslator(defaultLocale);
    return (
      <BootSkeleton
        colors={colors}
        appName={boot.t("common.appName")}
        loadingLabel={boot.t("common.loading")}
      />
    );
  }

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const context = useContext(PreferencesContext);
  if (!context) {
    throw new Error("usePreferences must be used inside PreferencesProvider");
  }
  return context;
}
