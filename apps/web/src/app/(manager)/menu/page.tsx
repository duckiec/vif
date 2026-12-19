import { UtensilsCrossed } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PlaceholderPage } from "@/components/page-placeholder";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("web");
  return { title: t("menuTitle") };
}

export default async function MenuPage() {
  const [tWeb, tErrors] = await Promise.all([getTranslations("web"), getTranslations("errors")]);

  return (
    <PlaceholderPage
      title={tWeb("menuTitle")}
      subtitle={tWeb("menuSubtitle")}
      icon={<UtensilsCrossed strokeWidth={1.75} />}
      primaryHref="/dashboard"
      primaryLabel={tErrors("dashboard")}
    />
  );
}
