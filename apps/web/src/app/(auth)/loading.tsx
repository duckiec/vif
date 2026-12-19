import { Card, Skeleton } from "@vif/ui/server";
import { getTranslations } from "next-intl/server";

export default async function AuthLoading() {
  const t = await getTranslations("common");

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex w-full max-w-md flex-col items-center gap-8"
    >
      <span className="sr-only">{t("loading")}</span>
      <div className="flex flex-col items-center gap-3">
        <Skeleton variant="title" width={96} height={28} />
        <Skeleton variant="text" width={200} height={16} />
      </div>
      <Card padding="lg" className="flex w-full min-h-[260px] items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Skeleton variant="circle" width={64} height={64} />
          <Skeleton variant="title" width={160} height={24} />
          <Skeleton variant="text" lines={2} width={260} />
        </div>
      </Card>
    </div>
  );
}
