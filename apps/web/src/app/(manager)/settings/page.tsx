import { buttonVariants } from "@vif/ui/server";
import { Settings, Users } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CompliancePanel } from "@/components/compliance/compliance-panel";
import { LightspeedPanel } from "@/components/integrations/lightspeed-panel";
import { MonerisPanel } from "@/components/integrations/moneris-panel";
import { NotificationsPanel } from "@/components/integrations/notifications-panel";
import { PageHeader } from "@/components/page-header";
import { TrainingSettingsPanel } from "@/components/training/training-settings-panel";
import { requireServerSession } from "@/lib/session";
import { venueCookieName } from "@/lib/session-cookies";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("web");
  return { title: t("settingsTitle") };
}

export default async function SettingsPage() {
  const { me } = await requireServerSession();
  const [tWeb, tStaff] = await Promise.all([getTranslations("web"), getTranslations("staff")]);
  const store = await cookies();
  const selectedVenueId = store.get(venueCookieName)?.value;
  const venue = me.venues.find((item) => item.id === selectedVenueId) ?? me.venues[0];
  const canManageIntegrations = me.permissions.includes("manage_integrations");
  const canViewCompliance = me.permissions.includes("view_audit_log");

  return (
    <>
      <PageHeader title={tWeb("settingsTitle")} subtitle={tWeb("settingsSubtitle")} />
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-ink-2">
            <Settings className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
            <span>{tWeb("settingsSubtitle")}</span>
          </div>
          <Link
            href="/settings/staff"
            className={buttonVariants({ variant: "secondary", size: "md" })}
          >
            <Users className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
            {tStaff("title")}
          </Link>
        </div>
        <TrainingSettingsPanel
          venueId={venue?.id ?? ""}
          venueName={venue?.name ?? ""}
          isTraining={venue?.training === true}
          canReset={me.permissions.includes("reset_training_venue")}
        />
        {canViewCompliance ? <CompliancePanel tenantId={me.tenant.id} /> : null}
        <LightspeedPanel venueId={venue?.id ?? ""} canManage={canManageIntegrations} />
        <MonerisPanel venueId={venue?.id ?? ""} canManage={canManageIntegrations} />
        <NotificationsPanel venueId={venue?.id ?? ""} canManage={canManageIntegrations} />
      </div>
    </>
  );
}
