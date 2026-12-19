import { buttonVariants, Card, EmptyState } from "@vif/ui/server";
import { Compass } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

export default async function NotFound() {
  const t = await getTranslations("errors");

  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-10">
      <Card padding="lg" className="w-full max-w-lg">
        <EmptyState
          icon={<Compass strokeWidth={1.75} />}
          title={t("notFoundTitle")}
          description={t("notFoundBody")}
          primaryAction={
            <Link href="/dashboard" className={buttonVariants({ variant: "primary", size: "md" })}>
              {t("dashboard")}
            </Link>
          }
        />
      </Card>
    </div>
  );
}
