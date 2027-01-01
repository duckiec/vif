import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { TrainingWorkspace } from "@/components/training/training-workspace";
import type { TrainingStatus } from "@/features/training/model";
import { apiRequest } from "@/lib/api";
import { requireServerSession } from "@/lib/session";
import { venueCookieName } from "@/lib/session-cookies";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("web");
  return { title: t("trainingTitle") };
}

export default async function TrainingPage() {
  const { me, cookieHeader } = await requireServerSession();
  const [tWeb, tTraining] = await Promise.all([
    getTranslations("web"),
    getTranslations("training"),
  ]);
  const store = await cookies();
  const selectedVenueId = store.get(venueCookieName)?.value;
  const venue = me.venues.find((item) => item.id === selectedVenueId) ?? me.venues[0];

  if (!venue) {
    return (
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
        <p className="text-sm text-ink-2">{tTraining("liveVenueNote")}</p>
      </div>
    );
  }

  let initialStatus: TrainingStatus | null = null;
  try {
    const response = await apiRequest(`/v1/venues/${encodeURIComponent(venue.id)}/training`, {
      cookie: cookieHeader,
    });
    if (response.ok) {
      initialStatus = (await response.json()) as TrainingStatus;
    }
  } catch {
    initialStatus = null;
  }

  return (
    <div data-testid="training-page">
      <PageHeader title={tWeb("trainingTitle")} subtitle={tWeb("trainingSubtitle")} />
      <TrainingWorkspace
        venueId={venue.id}
        userId={me.user.id}
        venueName={venue.name}
        roles={venue.roles}
        initialStatus={initialStatus}
      />
    </div>
  );
}
