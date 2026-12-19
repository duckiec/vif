import { Map as MapIcon } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PlaceholderPage } from "@/components/page-placeholder";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("web");
  return { title: t("floorTitle") };
}

export default async function FloorPage() {
  const [tWeb, tErrors] = await Promise.all([getTranslations("web"), getTranslations("errors")]);

  return (
    <PlaceholderPage
      title={tWeb("floorTitle")}
      subtitle={tWeb("floorSubtitle")}
      icon={<MapIcon strokeWidth={1.75} />}
      primaryHref="/dashboard"
      primaryLabel={tErrors("dashboard")}
    />
  );
}
