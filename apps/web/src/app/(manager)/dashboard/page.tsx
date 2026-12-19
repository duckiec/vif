import { LayoutDashboard } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PlaceholderPage } from "@/components/page-placeholder";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("web");
  return { title: t("dashboardTitle") };
}

export default async function DashboardPage() {
  const [tWeb, tNav] = await Promise.all([getTranslations("web"), getTranslations("nav")]);

  return (
    <PlaceholderPage
      title={tWeb("dashboardTitle")}
      subtitle={tWeb("dashboardSubtitle")}
      icon={<LayoutDashboard strokeWidth={1.75} />}
      primaryHref="/floor"
      primaryLabel={tNav("floor")}
    />
  );
}
