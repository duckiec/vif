import { buttonVariants, Card, EmptyState } from "@vif/ui/server";
import { Lock } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { FloorPlanEditor } from "@/components/floor-plan/floor-plan-editor";
import type { FloorLayout } from "@/features/floor-plan/types";
import { apiRequest } from "@/lib/api";
import { requireServerSession } from "@/lib/session";
import { venueCookieName } from "@/lib/session-cookies";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("floor");
  return { title: t("editorTitle") };
}

export default async function FloorPage() {
  const { me, cookieHeader } = await requireServerSession();
  const [t, tErrors] = await Promise.all([getTranslations("floor"), getTranslations("errors")]);
  const store = await cookies();
  const selectedVenueId = store.get(venueCookieName)?.value;
  const venue = me.venues.find((item) => item.id === selectedVenueId) ?? me.venues[0];
  const canEdit = me.permissions.includes("edit_publish_floor_plan");

  if (!canEdit || !venue) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas p-6 text-ink">
        <div className="w-full max-w-[560px]">
          <Card padding="lg" className="flex min-h-[320px] items-center justify-center">
            <EmptyState
              icon={<Lock strokeWidth={1.75} />}
              title={t("lockedTitle")}
              description={t("lockedBody")}
              secondaryAction={
                <Link
                  href="/dashboard"
                  className={buttonVariants({ variant: "secondary", size: "md" })}
                >
                  {tErrors("dashboard")}
                </Link>
              }
            />
          </Card>
        </div>
      </div>
    );
  }

  let initialLayouts: FloorLayout[] = [];
  try {
    const response = await apiRequest(
      `/v1/venues/${encodeURIComponent(venue.id)}/floors?includeDrafts=1`,
      { cookie: cookieHeader },
    );
    if (response.ok) {
      const data = (await response.json()) as unknown;
      if (Array.isArray(data)) {
        initialLayouts = data as FloorLayout[];
      }
    }
  } catch {
    initialLayouts = [];
  }

  return (
    <FloorPlanEditor venueId={venue.id} venueName={venue.name} initialLayouts={initialLayouts} />
  );
}
