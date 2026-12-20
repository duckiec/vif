/** Reports a client error to Sentry when NEXT_PUBLIC_SENTRY_DSN is configured. */
export function captureClientException(error: unknown): void {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) {
    return;
  }
  void import("@sentry/nextjs")
    .then((Sentry) => {
      Sentry.captureException(error);
    })
    .catch(() => {
      // Error reporting must never break the fallback UI.
    });
}
