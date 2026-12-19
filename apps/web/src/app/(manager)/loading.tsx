import { Card, Skeleton } from "@vif/ui/server";
import { getTranslations } from "next-intl/server";

/** Route-level loading skeleton for every manager page. */
export default async function ManagerLoading() {
  const t = await getTranslations("common");

  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">{t("loading")}</span>
      <div className="sticky top-14 z-sticky border-b border-line bg-canvas">
        <div className="mx-auto flex min-h-16 w-full max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-2">
            <Skeleton variant="title" width={200} height={24} />
            <Skeleton variant="text" width={280} height={16} />
          </div>
          <Skeleton variant="rect" width={72} height={28} />
        </div>
      </div>
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <Card padding="lg" className="flex min-h-[320px] items-center justify-center">
          <div className="flex flex-col items-center gap-4">
            <Skeleton variant="circle" width={64} height={64} />
            <Skeleton variant="title" width={220} height={24} />
            <Skeleton variant="text" lines={2} width={320} />
          </div>
        </Card>
      </div>
    </div>
  );
}
