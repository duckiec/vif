import { buttonVariants, Card, EmptyState } from "@vif/ui/server";
import { Lock } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ObservabilityDashboard } from "@/components/observability/observability-dashboard";
import { PageHeader } from "@/components/page-header";
import {
  type ObservabilityOverview,
  parseObservabilityOverview,
} from "@/features/observability/model";
import { apiRequest } from "@/lib/api";
import { requireServerSession } from "@/lib/session";
import { venueCookieName } from "@/lib/session-cookies";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("observability");
  return { title: t("metaTitle") };
}

export default async function ObservabilityPage() {
  const { me, cookieHeader } = await requireServerSession();
  const [t, tErrors] = await Promise.all([
    getTranslations("observability"),
    getTranslations("errors"),
  ]);
  const store = await cookies();
  const selectedVenueId = store.get(venueCookieName)?.value;
  const venue = me.venues.find((item) => item.id === selectedVenueId) ?? me.venues[0];
  const canView = me.permissions.includes("view_observability");
  const canManage = me.permissions.includes("manage_observability");

  if (!canView) {
    return (
      <>
        <PageHeader title={t("title")} subtitle={t("subtitle")} />
        <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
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
      </>
    );
  }

  let initialOverview: ObservabilityOverview | null = null;
  let initialError: "unreachable" | "forbidden" | "generic" | null = null;

  if (!venue) {
    initialError = "generic";
  } else {
    try {
      const response = await apiRequest(
        `/v1/venues/${encodeURIComponent(venue.id)}/observability/overview`,
        { cookie: cookieHeader },
      );
      if (response.ok) {
        const parsed = parseObservabilityOverview(await response.json());
        if (parsed) {
          initialOverview = parsed;
        } else {
          initialError = "generic";
        }
      } else if (response.status === 403) {
        initialError = "forbidden";
      } else {
        initialError = "unreachable";
      }
    } catch {
      initialError = "unreachable";
    }
  }

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <ObservabilityDashboard
          venueId={venue?.id ?? ""}
          initialOverview={initialOverview}
          initialError={initialError}
          canManage={canManage}
        />
      </div>
    </>
  );
}
