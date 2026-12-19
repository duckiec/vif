"use client";

import { IconButton } from "@vif/ui";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "./theme-provider";

export function ThemeToggle() {
  const t = useTranslations("common");
  const { theme, cycleTheme } = useTheme();

  const Icon = theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;
  const currentLabel =
    theme === "light" ? t("themeLight") : theme === "dark" ? t("themeDark") : t("themeSystem");

  return (
    <IconButton
      icon={Icon}
      label={t("themeCurrent", { theme: currentLabel })}
      variant="ghost"
      size="md"
      onClick={cycleTheme}
    />
  );
}
