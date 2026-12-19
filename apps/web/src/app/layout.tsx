import { defaultTimeZone, htmlLang, messages, resolveLocale } from "@vif/i18n";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ThemeProvider } from "@/components/theme-provider";
import { resolveThemePreference, themeBootstrapScript, themeCookieName } from "@/lib/preferences";
import "./globals.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  return {
    title: {
      default: t("title"),
      template: `%s · ${t("title")}`,
    },
    description: t("description"),
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const store = await cookies();
  const locale = resolveLocale(await getLocale());
  const themePreference = resolveThemePreference(store.get(themeCookieName)?.value);
  const initialTheme = themePreference === "dark" ? "dark" : "light";

  return (
    <html lang={htmlLang[locale]} data-theme={initialTheme} suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: constant first-paint theme resolver; no user input */}
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} />
      </head>
      <body className="min-h-dvh bg-canvas font-sans text-ink antialiased">
        <NextIntlClientProvider
          locale={locale}
          messages={messages[locale]}
          timeZone={defaultTimeZone}
        >
          <ThemeProvider initialTheme={themePreference}>{children}</ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
