"use client";

import { Button, Card, EmptyState } from "@vif/ui";
import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { captureClientException } from "@/lib/client-observability";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("errors");

  useEffect(() => {
    captureClientException(error);
  }, [error]);

  return (
    <div className="flex min-h-[60dvh] items-center justify-center px-4 py-10">
      <Card padding="lg" className="w-full max-w-lg">
        <EmptyState
          icon={<TriangleAlert strokeWidth={1.75} />}
          tone="red"
          title={t("title")}
          description={t("body")}
          primaryAction={
            <Button variant="primary" size="md" onClick={reset}>
              {t("retry")}
            </Button>
          }
          secondaryAction={
            <Button variant="secondary" size="md" asChild>
              <Link href="/dashboard">{t("dashboard")}</Link>
            </Button>
          }
        />
      </Card>
    </div>
  );
}
