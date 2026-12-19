import { buttonVariants, Card, EmptyState } from "@vif/ui/server";
import { Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { StaffManager } from "@/components/staff/staff-manager";
import { apiRequest, type StaffMember } from "@/lib/api";
import { requireServerSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("staff");
  return { title: t("title") };
}

export default async function StaffPage() {
  const { me, cookieHeader } = await requireServerSession();
  const [t, tErrors] = await Promise.all([getTranslations("staff"), getTranslations("errors")]);
  const canManage = me.permissions.includes("invite_edit_staff");

  if (!canManage) {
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

  const staffResponse = await apiRequest(`/v1/tenants/${encodeURIComponent(me.tenant.id)}/staff`, {
    cookie: cookieHeader,
  });
  const staff: StaffMember[] = staffResponse.ok
    ? ((await staffResponse.json()) as StaffMember[])
    : [];

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <StaffManager
          initialStaff={staff}
          venues={me.venues.map((venue) => ({ id: venue.id, name: venue.name }))}
          actorUserId={me.user.id}
          canAssignOwner={me.roles.includes("owner")}
        />
      </div>
    </>
  );
}
