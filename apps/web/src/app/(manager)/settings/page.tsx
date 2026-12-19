import { Settings } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PlaceholderPage } from "@/components/page-placeholder";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("web");
  return { title: t("settingsTitle") };
}

export default async function SettingsPage() {
  const [tWeb, tErrors] = await Promise.all([getTranslations("web"), getTranslations("errors")]);

  return (
    <PlaceholderPage
      title={tWeb("settingsTitle")}
      subtitle={tWeb("settingsSubtitle")}
      icon={<Settings strokeWidth={1.75} />}
      primaryHref="/dashboard"
      primaryLabel={tErrors("dashboard")}
    />
  );
}
