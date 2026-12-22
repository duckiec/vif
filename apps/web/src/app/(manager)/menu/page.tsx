import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { MenuBuilder } from "@/components/menu/menu-builder";
import type { MenuListResponse, MenuTree } from "@/features/menu/types";
import { apiRequest } from "@/lib/api";
import { requireServerSession } from "@/lib/session";
import { venueCookieName } from "@/lib/session-cookies";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("menu");
  return { title: t("title") };
}

export default async function MenuPage() {
  const { me, cookieHeader } = await requireServerSession();
  const t = await getTranslations("menu");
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

  const canEdit = me.permissions.includes("edit_publish_menu");
  let list: MenuListResponse = {
    venue: {
      id: venue.id,
      name: venue.name,
      slug: null,
      address: null,
      timezone: venue.timezone,
      currency: "CAD",
    },
    menus: [],
  };
  try {
    const query = canEdit ? "?includeDrafts=1" : "";
    const response = await apiRequest(`/v1/venues/${encodeURIComponent(venue.id)}/menus${query}`, {
      cookie: cookieHeader,
    });
    if (response.ok) {
      list = (await response.json()) as MenuListResponse;
    }
  } catch {
    // The builder renders its empty state when the API is unreachable.
  }

  const initialMenu = canEdit
    ? (list.menus.find((entry) => entry.status === "draft") ?? list.menus[0] ?? null)
    : (list.menus[0] ?? null);
  let initialTree: MenuTree | null = null;
  if (initialMenu) {
    try {
      const response = await apiRequest(
        `/v1/venues/${encodeURIComponent(venue.id)}/menus/${encodeURIComponent(initialMenu.id)}`,
        { cookie: cookieHeader },
      );
      if (response.ok) {
        initialTree = (await response.json()) as MenuTree;
      }
    } catch {
      initialTree = null;
    }
  }

  return (
    <MenuBuilder
      venueId={venue.id}
      venueName={list.venue.name}
      venueSlug={list.venue.slug}
      canEdit={canEdit}
      initialList={list}
      initialTree={initialTree}
    />
  );
}
