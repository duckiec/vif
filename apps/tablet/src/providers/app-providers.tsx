import type { ReactNode } from "react";
import { AuthProvider } from "./auth-provider";
import { I18nProvider } from "./i18n-provider";
import { PreferencesProvider } from "./preferences-provider";

/** Device preferences (locale + theme) load first, then translator and device session bind. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <PreferencesProvider>
      <I18nProvider>
        <AuthProvider>{children}</AuthProvider>
      </I18nProvider>
    </PreferencesProvider>
  );
}
