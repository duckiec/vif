import { Skeleton } from "@vif/ui/server";
import { getTranslations } from "next-intl/server";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";

/** Dashboard route loading boundary: header, filter row, and sheet skeleton. */
export default async function DashboardLoading() {
  const t = await getTranslations("dashboard");

  return (
    <div data-testid="dashboard-loading-page">
      <div className="sticky top-14 z-sticky border-b border-line bg-canvas">
        <div className="mx-auto flex min-h-16 w-full max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-2">
            <Skeleton variant="title" width={180} height={24} />
            <Skeleton variant="text" width={220} height={16} />
          </div>
          <Skeleton variant="rect" width={132} height={44} />
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
        <div className="flex flex-wrap items-end gap-3" aria-hidden="true">
          <Skeleton variant="rect" width={176} height={64} />
          <Skeleton variant="rect" width={256} height={72} />
          <Skeleton variant="rect" width={256} height={64} />
        </div>
        <DashboardSkeleton loadingLabel={t("loadingSkeleton")} />
      </div>
    </div>
  );
}
