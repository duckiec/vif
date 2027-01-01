import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { ManagerShell } from "@/components/manager-shell";
import { requireServerSession } from "@/lib/session";
import { venueCookieName } from "@/lib/session-cookies";

export const dynamic = "force-dynamic";

export default async function ManagerLayout({ children }: { children: ReactNode }) {
  const { me } = await requireServerSession();
  const store = await cookies();
  const selectedVenueId = store.get(venueCookieName)?.value;
  const venue = me.venues.find((item) => item.id === selectedVenueId) ?? me.venues[0];
  const venueName = venue?.name ?? me.tenant.name;

  return (
    <ManagerShell
      user={{ name: me.user.name }}
      roles={me.roles}
      venueName={venueName}
      venueId={venue?.id ?? ""}
      training={venue?.training === true}
      canResolveSync={me.permissions.includes("resolve_sync_conflicts")}
    >
      {children}
    </ManagerShell>
  );
}
