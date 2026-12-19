import { buttonVariants, Card, EmptyState } from "@vif/ui/server";
import { KeyRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("loginTitle") };
}

export default async function LoginPage() {
  const [tAuth, tCommon] = await Promise.all([getTranslations("auth"), getTranslations("common")]);

  return (
    <main className="flex w-full max-w-md flex-col gap-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-ink">
          <span aria-hidden="true" className="size-3 rounded-full bg-accent" />
          <span>{tCommon("appName")}</span>
        </div>
        <div aria-hidden="true" className="h-px w-12 bg-accent" />
        <p className="text-md text-ink-2">{tAuth("tagline")}</p>
      </div>

      <Card padding="lg">
        <EmptyState
          icon={<KeyRound strokeWidth={1.75} />}
          title={tAuth("loginTitle")}
          description={tAuth("loginBody")}
          primaryAction={
            <Link
              href="/dashboard"
              className={buttonVariants({ variant: "secondary", size: "md" })}
            >
              {tAuth("backToDashboard")}
            </Link>
          }
        />
      </Card>
    </main>
  );
}
