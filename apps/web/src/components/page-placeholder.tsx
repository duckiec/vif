import { Badge, buttonVariants, Card, EmptyState } from "@vif/ui/server";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { PageHeader } from "./page-header";

export interface PlaceholderPageProps {
  title: string;
  subtitle: string;
  icon: ReactNode;
  primaryHref: string;
  primaryLabel: string;
}

/** Shared STEP-004 placeholder page: header, single surface panel, one next action. */
export async function PlaceholderPage({
  title,
  subtitle,
  icon,
  primaryHref,
  primaryLabel,
}: PlaceholderPageProps) {
  const tWeb = await getTranslations("web");
  const tCommon = await getTranslations("common");

  return (
    <>
      <PageHeader
        title={title}
        subtitle={subtitle}
        action={<Badge variant="tag">{tCommon("comingSoon")}</Badge>}
      />
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <Card padding="lg" className="flex min-h-[320px] items-center justify-center">
          <EmptyState
            icon={icon}
            title={tWeb("placeholderTitle")}
            description={tWeb("placeholderBody")}
            primaryAction={
              <Link
                href={primaryHref}
                className={buttonVariants({ variant: "secondary", size: "md" })}
              >
                {primaryLabel}
                <ArrowRight className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            }
          />
        </Card>
      </div>
    </>
  );
}
