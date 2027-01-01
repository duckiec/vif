import { Skeleton } from "@vif/ui/server";
import { getTranslations } from "next-intl/server";

export default async function CloseLoading() {
  const t = await getTranslations("close");

  return (
    <div data-testid="close-loading-page">
      <div className="sticky top-14 z-sticky border-b border-line bg-canvas">
        <div className="mx-auto flex min-h-16 w-full max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-2">
            <Skeleton variant="title" width={200} height={24} />
            <Skeleton variant="text" width={260} height={16} />
          </div>
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
        <p className="sr-only" role="status">
          {t("loadingSkeleton")}
        </p>
        <div className="flex flex-wrap items-end gap-3" aria-hidden="true">
          <Skeleton variant="rect" width={192} height={64} />
          <Skeleton variant="rect" width={120} height={44} />
        </div>
        <Skeleton variant="rect" width="100%" height={280} />
        <div
          className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]"
          aria-hidden="true"
        >
          <Skeleton variant="rect" width="100%" height={420} />
          <Skeleton variant="rect" width="100%" height={420} />
        </div>
      </div>
    </div>
  );
}
