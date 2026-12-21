import type { Locale } from "@vif/i18n";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import {
  type ManagedReservation,
  type ManagedVenue,
  PublicManage,
} from "@/components/booking/public-manage";
import { apiRequest } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("booking");
  return { title: t("manageMetaTitle") };
}

interface ManageResponse {
  reservation: ManagedReservation;
  venue: ManagedVenue;
}

export default async function PublicManagePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; code: string }>;
  searchParams: Promise<{ token?: string; lang?: string }>;
}) {
  const { slug, code } = await params;
  const { token, lang } = await searchParams;
  if (!token) {
    notFound();
  }
  let data: ManageResponse | null = null;
  try {
    const response = await apiRequest(
      `/v1/public/venues/${encodeURIComponent(slug)}/reservations/${encodeURIComponent(code)}?token=${encodeURIComponent(token)}`,
    );
    if (response.ok) {
      data = (await response.json()) as ManageResponse;
    }
  } catch {
    data = null;
  }
  if (!data) {
    notFound();
  }
  const initialLocale: Locale = lang === "en" || lang === "en-CA" ? "en-CA" : "fr-CA";
  return (
    <PublicManage
      slug={slug}
      code={code}
      token={token}
      initialLocale={initialLocale}
      initialReservation={data.reservation}
      venue={data.venue}
    />
  );
}
