import { CalendarDays } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PlaceholderPage } from "@/components/page-placeholder";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("web");
  return { title: t("reservationsTitle") };
}

export default async function ReservationsPage() {
  const [tWeb, tErrors] = await Promise.all([getTranslations("web"), getTranslations("errors")]);

  return (
    <PlaceholderPage
      title={tWeb("reservationsTitle")}
      subtitle={tWeb("reservationsSubtitle")}
      icon={<CalendarDays strokeWidth={1.75} />}
      primaryHref="/dashboard"
      primaryLabel={tErrors("dashboard")}
    />
  );
}
