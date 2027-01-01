import type { Locale } from "@vif/i18n";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PublicPrivacyNotice } from "@/components/privacy/public-privacy-notice";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("privacy");
  return { title: t("metaTitle") };
}

export default async function PrivacyNoticePage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const { lang } = await searchParams;
  const initialLocale: Locale = lang === "en" || lang === "en-CA" ? "en-CA" : "fr-CA";
  return <PublicPrivacyNotice initialLocale={initialLocale} />;
}
