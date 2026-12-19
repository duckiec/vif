import type { ReactNode } from "react";
import { I18nProvider } from "./i18n-provider";
import { PreferencesProvider } from "./preferences-provider";

/** Device preferences (locale + theme) load first, then the translator binds to them. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <PreferencesProvider>
      <I18nProvider>{children}</I18nProvider>
    </PreferencesProvider>
  );
}
