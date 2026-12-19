import { BarChart3 } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PlaceholderPage } from "@/components/page-placeholder";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("web");
  return { title: t("reportsTitle") };
}

export default async function ReportsPage() {
  const [tWeb, tErrors] = await Promise.all([getTranslations("web"), getTranslations("errors")]);

  return (
    <PlaceholderPage
      title={tWeb("reportsTitle")}
      subtitle={tWeb("reportsSubtitle")}
      icon={<BarChart3 strokeWidth={1.75} />}
      primaryHref="/dashboard"
      primaryLabel={tErrors("dashboard")}
    />
  );
}
