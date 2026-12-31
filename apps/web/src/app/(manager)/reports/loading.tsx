import { Skeleton } from "@vif/ui/server";
import { getTranslations } from "next-intl/server";

export default async function ReportsLoading() {
  const t = await getTranslations("reports");

  return (
    <div data-testid="reports-loading-page">
      <div className="sticky top-14 z-sticky border-b border-line bg-canvas">
        <div className="mx-auto flex min-h-16 w-full max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-2">
            <Skeleton variant="title" width={160} height={24} />
            <Skeleton variant="text" width={220} height={16} />
          </div>
          <Skeleton variant="rect" width={132} height={44} />
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
        <p className="sr-only" role="status">
          {t("loadingSkeleton")}
        </p>
        <div className="flex flex-wrap items-end gap-3" aria-hidden="true">
          <Skeleton variant="rect" width={176} height={64} />
          <Skeleton variant="rect" width={176} height={64} />
          <Skeleton variant="rect" width={256} height={64} />
        </div>
        <div className="flex flex-col gap-6 lg:flex-row">
          <div className="w-full shrink-0 lg:w-60" aria-hidden="true">
            <Skeleton variant="rect" width="100%" height={360} />
          </div>
          <div className="min-w-0 flex-1" aria-hidden="true">
            <Skeleton variant="rect" width="100%" height={520} />
          </div>
        </div>
      </div>
    </div>
  );
}
