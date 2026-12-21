import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { GuestCrm } from "@/components/guests/guest-crm";
import { requireServerSession } from "@/lib/session";
import { venueCookieName } from "@/lib/session-cookies";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("web");
  return { title: t("guestsTitle") };
}

const noteRoles = ["owner", "manager", "host", "server", "bartender"] as const;
const allergyRoles = ["owner", "manager", "host"] as const;
const privacyRoles = ["owner", "manager"] as const;

export default async function GuestsPage() {
  const { me } = await requireServerSession();
  const t = await getTranslations("guests");
  const store = await cookies();
  const selectedVenueId = store.get(venueCookieName)?.value;
  const venue = me.venues.find((item) => item.id === selectedVenueId) ?? me.venues[0];

  if (!venue) {
    return (
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
        <p className="text-sm text-ink-2">{t("noVenue")}</p>
      </div>
    );
  }

  const roles = new Set<string>([...me.roles, ...venue.roles]);
  const canEditNotes = noteRoles.some((role) => roles.has(role));
  const canEditAllergiesVipMerge = allergyRoles.some((role) => roles.has(role));
  const canExportAnonymize = privacyRoles.some((role) => roles.has(role));

  return (
    <GuestCrm
      venueId={venue.id}
      venueName={venue.name}
      timezone={venue.timezone}
      canEditNotes={canEditNotes}
      canEditAllergiesVipMerge={canEditAllergiesVipMerge}
      canExportAnonymize={canExportAnonymize}
    />
  );
}
