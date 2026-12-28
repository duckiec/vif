import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { Board86View } from "@/components/board86/board86-view";
import { PageHeader } from "@/components/page-header";
import { boardAccessModeFromRoles } from "@/features/board86/model";
import type { Board86Snapshot } from "@/features/board86/types";
import { apiRequest } from "@/lib/api";
import { requireServerSession } from "@/lib/session";
import { venueCookieName } from "@/lib/session-cookies";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("board");
  return { title: t("title") };
}

export default async function Board86Page() {
  const { me, cookieHeader } = await requireServerSession();
  const t = await getTranslations("board");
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

  const accessMode = me.permissions.includes("mark_restore_86")
    ? boardAccessModeFromRoles(venue.roles)
    : "none";

  let initialSnapshot: Board86Snapshot | null = null;
  try {
    const response = await apiRequest(`/v1/venues/${encodeURIComponent(venue.id)}/86`, {
      cookie: cookieHeader,
    });
    if (response.ok) {
      initialSnapshot = (await response.json()) as Board86Snapshot;
    }
  } catch {
    initialSnapshot = null;
  }

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <Board86View venueId={venue.id} accessMode={accessMode} initialSnapshot={initialSnapshot} />
    </>
  );
}
