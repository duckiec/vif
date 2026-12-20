"use client";

import { createTranslator } from "@vif/i18n";
import { Button } from "@vif/ui";
import { TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { captureClientException } from "@/lib/client-observability";
import "./globals.css";

/**
 * Last-resort boundary when the root layout itself fails. It renders its own
 * html/body, so it uses the source catalog directly and defaults to French.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = createTranslator("fr-CA");

  useEffect(() => {
    captureClientException(error);
  }, [error]);

  return (
    <html lang="fr-CA" data-theme="light">
      <body className="min-h-dvh bg-canvas font-sans text-ink antialiased">
        <div className="flex min-h-dvh items-center justify-center px-4 py-10">
          <div className="flex w-full max-w-lg flex-col items-center gap-4 rounded-lg border border-line bg-surface p-8 text-center">
            <div className="flex size-16 items-center justify-center rounded-full bg-red-soft text-red">
              <TriangleAlert className="size-icon-2xl" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div className="max-w-md">
              <h1 className="text-lg font-semibold text-ink">{t.t("errors.title")}</h1>
              <p className="mt-1 text-base font-normal text-ink-2">{t.t("errors.body")}</p>
            </div>
            <Button variant="primary" size="md" onClick={reset}>
              {t.t("errors.retry")}
            </Button>
          </div>
        </div>
      </body>
    </html>
  );
}
