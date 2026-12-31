import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { ReportsReserved, ReportsWorkspace } from "@/components/reports/reports-workspace";
import { parseReportFilters, reportQueryString } from "@/features/reports/model";
import type { ReportDocument } from "@/features/reports/types";
import { apiRequest } from "@/lib/api";
import { requireServerSession } from "@/lib/session";
import { venueCookieName } from "@/lib/session-cookies";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports");
  return { title: t("title") };
}

interface ReportsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ReportsPage({ searchParams }: ReportsPageProps) {
  const { me, cookieHeader } = await requireServerSession();
  const t = await getTranslations("reports");
  const store = await cookies();
  const selectedVenueId = store.get(venueCookieName)?.value;
  const venue = me.venues.find((item) => item.id === selectedVenueId) ?? me.venues[0];
  const filters = parseReportFilters((await searchParams) ?? {});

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
      <div data-testid="reports">
        <header className="sticky top-14 z-sticky border-b border-line bg-canvas">
          <div className="mx-auto flex min-h-16 w-full max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
            <div className="min-w-0">
              <h1 className="text-xl font-semibold text-ink">{t("title")}</h1>
              <p className="text-sm font-normal text-ink-2">{t("subtitle")}</p>
            </div>
          </div>
        </header>
        <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
          <ReportsReserved />
        </div>
      </div>
    );
  }

  let initialDocument: ReportDocument | null = null;
  let initialError: "unreachable" | "forbidden" | null = null;
  try {
    const query = reportQueryString({
      from: filters.from,
      to: filters.to,
      service: filters.service,
    });
    const response = await apiRequest(
      `/v1/venues/${encodeURIComponent(venue.id)}/reports/${filters.report}${query ? `?${query}` : ""}`,
      { cookie: cookieHeader },
    );
    if (response.ok) {
      initialDocument = (await response.json()) as ReportDocument;
    } else if (response.status === 403) {
      initialError = "forbidden";
    } else {
      initialError = "unreachable";
    }
  } catch {
    initialError = "unreachable";
  }

  return (
    <ReportsWorkspace
      venueId={venue.id}
      canExport={canExport}
      initialDocument={initialDocument}
      initialError={initialError}
      initialFilters={filters}
    />
  );
}
