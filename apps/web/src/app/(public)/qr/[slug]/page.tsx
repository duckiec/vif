import type { Locale } from "@vif/i18n";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PublicQrMenu } from "@/components/menu/public-qr-menu";
import type { PublicMenuResponse } from "@/features/menu/types";
import { apiRequest } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("menu");
  return { title: t("qrMetaTitle") };
}

export default async function QrMenuPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ lang?: string }>;
}) {
  const { slug } = await params;
  const { lang } = await searchParams;
  const initialLocale: Locale = lang === "en" || lang === "en-CA" ? "en-CA" : "fr-CA";
  let initialData: PublicMenuResponse | null = null;
  let initialNotFound = false;
  try {
    const response = await apiRequest(
      `/v1/public/venues/${encodeURIComponent(slug)}/menu?locale=${encodeURIComponent(initialLocale)}`,
    );
    if (response.ok) {
      initialData = (await response.json()) as PublicMenuResponse;
    } else if (response.status === 404) {
      initialNotFound = true;
    }
  } catch {
    initialData = null;
  }
  return (
    <PublicQrMenu
      slug={slug}
      initialLocale={initialLocale}
      initialData={initialData}
      initialNotFound={initialNotFound}
    />
  );
}
