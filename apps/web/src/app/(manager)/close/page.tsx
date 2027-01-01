import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { CloseReserved, CloseWorkspace } from "@/components/close/close-workspace";
import { parseCloseDate } from "@/features/close/model";
import type { CloseState } from "@/features/close/types";
import { apiRequest } from "@/lib/api";
import { requireServerSession } from "@/lib/session";
import { venueCookieName } from "@/lib/session-cookies";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("close");
  return { title: t("title") };
}

interface ClosePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ClosePage({ searchParams }: ClosePageProps) {
  const { me, cookieHeader } = await requireServerSession();
  const t = await getTranslations("close");
  const store = await cookies();
  const selectedVenueId = store.get(venueCookieName)?.value;
  const venue = me.venues.find((item) => item.id === selectedVenueId) ?? me.venues[0];
  const date = parseCloseDate((await searchParams) ?? {});

  if (!venue) {
    return (
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
        <p className="text-sm text-ink-2">{t("noVenue")}</p>
      </div>
    );
  }

  if (!me.permissions.includes("close_service_day")) {
    return (
      <div data-testid="close">
        <header className="sticky top-14 z-sticky border-b border-line bg-canvas">
          <div className="mx-auto flex min-h-16 w-full max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
            <div className="min-w-0">
              <h1 className="text-xl font-semibold text-ink">{t("title")}</h1>
              <p className="text-sm font-normal text-ink-2">{t("subtitle")}</p>
            </div>
          </div>
        </header>
        <CloseReserved />
      </div>
    );
  }

  let initialState: CloseState | null = null;
  let initialError: "unreachable" | "forbidden" | null = null;
  try {
    const response = await apiRequest(
      `/v1/venues/${encodeURIComponent(venue.id)}/close${date ? `?date=${encodeURIComponent(date)}` : ""}`,
      { cookie: cookieHeader },
    );
    if (response.ok) {
      initialState = (await response.json()) as CloseState;
    } else if (response.status === 403) {
      initialError = "forbidden";
    } else {
      initialError = "unreachable";
    }
  } catch {
    initialError = "unreachable";
  }

  return (
    <CloseWorkspace venueId={venue.id} initialState={initialState} initialError={initialError} />
  );
}
