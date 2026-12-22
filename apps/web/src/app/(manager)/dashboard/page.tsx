import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { Dashboard, DashboardReserved } from "@/components/dashboard/dashboard";
import { parseDashboardFilters } from "@/features/dashboard/model";
import type { DashboardSummary } from "@/features/dashboard/types";
import { apiRequest } from "@/lib/api";
import { requireServerSession } from "@/lib/session";
import { venueCookieName } from "@/lib/session-cookies";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard");
  return { title: t("title") };
}

interface DashboardPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function DashboardPage({ searchParams }: DashboardPageProps) {
  const { me, cookieHeader } = await requireServerSession();
  const t = await getTranslations("dashboard");
  const store = await cookies();
  const selectedVenueId = store.get(venueCookieName)?.value;
  const venue = me.venues.find((item) => item.id === selectedVenueId) ?? me.venues[0];
  const filters = parseDashboardFilters((await searchParams) ?? {});

  if (!venue) {
    return (
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
        <p className="text-sm text-ink-2">{t("noVenue")}</p>
      </div>
    );
  }

  const canView = me.permissions.includes("view_reports");
  const canExport = me.permissions.includes("export_reports");

  if (!canView) {
    return (
      <div data-testid="dashboard">
        <header className="sticky top-14 z-sticky border-b border-line bg-canvas">
          <div className="mx-auto flex min-h-16 w-full max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
            <div className="min-w-0">
              <h1 className="text-xl font-semibold text-ink">{t("title")}</h1>
              <p className="text-sm font-normal text-ink-2">{t("subtitle")}</p>
            </div>
          </div>
        </header>
        <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
          <DashboardReserved />
        </div>
      </div>
    );
  }

  let initialSummary: DashboardSummary | null = null;
  let initialError: "unreachable" | "forbidden" | "generic" | null = null;
  try {
    const query = new URLSearchParams();
    if (filters.date) {
      query.set("date", filters.date);
    }
    if (filters.service !== "all") {
      query.set("service", filters.service);
    }
    if (filters.compare !== "previous") {
      query.set("compare", filters.compare);
    }
    const queryString = query.toString();
    const response = await apiRequest(
      `/v1/venues/${encodeURIComponent(venue.id)}/reports/summary${queryString ? `?${queryString}` : ""}`,
      { cookie: cookieHeader },
    );
    if (response.ok) {
      initialSummary = (await response.json()) as DashboardSummary;
    } else if (response.status === 403) {
      initialError = "forbidden";
    } else {
      initialError = "unreachable";
    }
  } catch {
    initialError = "unreachable";
  }

  return (
    <Dashboard
      venueId={venue.id}
      canExport={canExport}
      initialSummary={initialSummary}
      initialError={initialError}
      initialFilters={filters}
    />
  );
}
