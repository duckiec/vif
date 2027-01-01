import type { Locale } from "@vif/i18n";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SupportRunbook } from "@/components/support/support-runbook";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("support");
  return { title: t("metaTitle") };
}

export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const { lang } = await searchParams;
  const initialLocale: Locale = lang === "en" || lang === "en-CA" ? "en-CA" : "fr-CA";
  return <SupportRunbook initialLocale={initialLocale} />;
}
