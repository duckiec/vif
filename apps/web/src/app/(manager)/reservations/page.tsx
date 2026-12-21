import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { ReservationBook } from "@/components/reservations/reservation-book";
import { requireServerSession } from "@/lib/session";
import { venueCookieName } from "@/lib/session-cookies";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("web");
  return { title: t("reservationsTitle") };
}

function localDateInTimeZone(timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const read = (type: string): string => parts.find((part) => part.type === type)?.value ?? "";
  return `${read("year")}-${read("month")}-${read("day")}`;
}

export default async function ReservationsPage() {
  const { me } = await requireServerSession();
  const store = await cookies();
  const selectedVenueId = store.get(venueCookieName)?.value;
  const venue = me.venues.find((item) => item.id === selectedVenueId) ?? me.venues[0];
  const canManage = me.roles.includes("manager") || me.roles.includes("owner");

  if (!venue) {
    return (
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
        <p className="text-sm text-ink-2">{localDateInTimeZone("America/Toronto")}</p>
      </div>
    );
  }

  return (
    <ReservationBook
      venueId={venue.id}
      venueName={venue.name}
      timezone={venue.timezone}
      initialDate={localDateInTimeZone(venue.timezone)}
      canManage={canManage}
    />
  );
}
