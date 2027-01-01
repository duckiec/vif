import type { Locale } from "@vif/i18n";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PublicStatusPage } from "@/components/status/public-status-page";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("status");
  return { title: t("metaTitle") };
}

export default async function StatusPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const { lang } = await searchParams;
  const initialLocale: Locale = lang === "en" || lang === "en-CA" ? "en-CA" : "fr-CA";
  return <PublicStatusPage initialLocale={initialLocale} />;
}
