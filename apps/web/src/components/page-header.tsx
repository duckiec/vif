import type { ReactNode } from "react";

export interface PageHeaderProps {
  title: string;
  subtitle: string;
  action?: ReactNode;
}

/** Sticky manager page header (DESIGN.md 6.1): 64 px, title, subtitle, actions. */
export function PageHeader({ title, subtitle, action }: PageHeaderProps) {
  return (
    <header className="sticky top-14 z-sticky border-b border-line bg-canvas">
      <div className="mx-auto flex min-h-16 w-full max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-ink">{title}</h1>
          <p className="text-sm font-normal text-ink-2">{subtitle}</p>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    </header>
  );
}
