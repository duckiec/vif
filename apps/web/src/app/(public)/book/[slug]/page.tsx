import type { Locale } from "@vif/i18n";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PublicBooking, type PublicVenue } from "@/components/booking/public-booking";
import { apiRequest } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("booking");
  return { title: t("metaTitle") };
}

interface VenueProfileResponse {
  venue: PublicVenue;
  today: string;
}

export default async function PublicBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ lang?: string }>;
}) {
  const { slug } = await params;
  const { lang } = await searchParams;
  let profile: VenueProfileResponse | null = null;
  try {
    const response = await apiRequest(`/v1/public/venues/${encodeURIComponent(slug)}`);
    if (response.ok) {
      profile = (await response.json()) as VenueProfileResponse;
    }
  } catch {
    profile = null;
  }
  const initialLocale: Locale = lang === "en" || lang === "en-CA" ? "en-CA" : "fr-CA";
  return (
    <PublicBooking
      slug={slug}
      initialLocale={initialLocale}
      initialVenue={profile?.venue ?? null}
      today={profile?.today ?? new Date().toISOString().slice(0, 10)}
    />
  );
}
