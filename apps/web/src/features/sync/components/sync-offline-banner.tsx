"use client";

import { IconButton } from "@vif/ui";
import { CloudOff, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useSync } from "@/features/sync/context";

export function SyncOfflineBanner() {
  const t = useTranslations("sync");
  const sync = useSync();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (sync.online) {
      setDismissed(false);
    }
  }, [sync.online]);

  if (sync.online || dismissed) {
    return null;
  }

  return (
    <div
      role="status"
      data-testid="sync-offline-banner"
      className="sticky top-14 z-sticky flex min-h-10 items-center gap-2 border-b border-stone bg-stone-soft px-4 py-2 text-sm text-ink print:hidden"
    >
      <CloudOff
        className="size-icon-md shrink-0 text-stone"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1">{t("offlineBanner")}</span>
      <IconButton
        icon={X}
        label={t("offlineBannerDismiss")}
        variant="ghost"
        size="md"
        onClick={() => setDismissed(true)}
      />
    </div>
  );
}
