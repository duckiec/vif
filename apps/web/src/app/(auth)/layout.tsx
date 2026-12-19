import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { ThemeToggle } from "@/components/theme-toggle";

/**
 * Auth split screen (DESIGN.md 9.1): left 56% typographic lockup on canvas
 * with a 1 px ember rule; right 44% form panel capped at 400 px.
 */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  const [tAuth, tCommon] = await Promise.all([getTranslations("auth"), getTranslations("common")]);

  return (
    <div className="min-h-dvh bg-canvas text-ink lg:grid lg:grid-cols-[minmax(0,56fr)_minmax(0,44fr)]">
      <aside className="hidden min-h-dvh flex-col justify-between border-r border-line bg-canvas p-10 lg:flex xl:p-14">
        <div className="flex items-center gap-2 text-xl font-semibold tracking-tight text-ink">
          <span aria-hidden="true" className="size-3 rounded-full bg-accent" />
          <span>{tCommon("appName")}</span>
        </div>
        <div className="flex max-w-xl flex-col gap-6">
          <span aria-hidden="true" className="h-px w-16 bg-accent" />
          <p className="text-5xl font-semibold leading-tight tracking-tight text-balance text-ink">
            {tAuth("tagline")}
          </p>
        </div>
        <p className="text-sm text-ink-3">{tCommon("venueName")}</p>
      </aside>

      <div className="flex min-h-dvh flex-col">
        <div className="flex items-center justify-between gap-2 px-4 py-4 sm:px-6 lg:justify-end">
          <span className="flex items-center gap-2 text-lg font-semibold tracking-tight text-ink lg:hidden">
            <span aria-hidden="true" className="size-2.5 rounded-full bg-accent" />
            <span>{tCommon("appName")}</span>
          </span>
          <div className="flex items-center gap-1">
            <LocaleSwitcher />
            <ThemeToggle />
          </div>
        </div>
        <main className="flex flex-1 items-center justify-center px-4 pb-10 sm:px-6">
          <div className="w-full max-w-[400px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
