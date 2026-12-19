"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  nextThemePreference,
  type ResolvedTheme,
  resolveTheme,
  type ThemePreference,
  themeCookieString,
} from "@/lib/preferences";

interface ThemeContextValue {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: ThemePreference) => void;
  cycleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export interface ThemeProviderProps {
  initialTheme: ThemePreference;
  children: ReactNode;
}

/**
 * Manager web theme provider. Writes `vif_theme` as a cookie so the server
 * renders the same data-theme on the next request, and follows OS changes
 * while the preference is "system".
 */
export function ThemeProvider({ initialTheme, children }: ThemeProviderProps) {
  const [theme, setThemeState] = useState<ThemePreference>(initialTheme);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(
    initialTheme === "dark" ? "dark" : "light",
  );

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");

    const apply = () => {
      const next = resolveTheme(theme, media.matches);
      setResolvedTheme(next);
      document.documentElement.dataset.theme = next;
    };

    apply();

    if (theme !== "system") {
      return undefined;
    }

    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);

  const setTheme = useCallback((next: ThemePreference) => {
    // biome-ignore lint/suspicious/noDocumentCookie: SSR first paint reads vif_theme from the cookie
    document.cookie = themeCookieString(next);
    setThemeState(next);
  }, []);

  const cycleTheme = useCallback(() => {
    setThemeState((current) => {
      const next = nextThemePreference(current);
      // biome-ignore lint/suspicious/noDocumentCookie: SSR first paint reads vif_theme from the cookie
      document.cookie = themeCookieString(next);
      return next;
    });
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ theme, resolvedTheme, setTheme, cycleTheme }),
    [theme, resolvedTheme, setTheme, cycleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return context;
}
