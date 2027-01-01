"use client";

import { GraduationCap } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

/** Persistent 40 px training banner (DESIGN.md 9.20): amber-soft + unambiguous copy. */
export function TrainingBanner({ training }: { training: boolean }) {
  const t = useTranslations("training");
  if (!training) {
    return null;
  }
  return (
    <div
      data-testid="training-banner"
      role="status"
      className="flex min-h-10 shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-0.5 bg-amber-soft px-3 py-1.5 text-xs font-medium text-ink sm:text-sm"
    >
      <span className="inline-flex items-center gap-1.5">
        <GraduationCap className="size-icon-sm shrink-0" strokeWidth={1.75} aria-hidden="true" />
        {t("banner")}
      </span>
      <Link
        href="/training"
        data-testid="training-banner-link"
        className="vif-focus-ring rounded-sm font-semibold text-ink underline underline-offset-2"
      >
        {t("bannerLink")}
      </Link>
    </div>
  );
}
