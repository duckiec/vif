const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

/**
 * Browser Sentry is loaded on demand only when a DSN is configured, keeping
 * the SDK out of the initial manager-web bundle.
 */
if (dsn) {
  void import("@sentry/nextjs").then((Sentry) => {
    Sentry.init({
      dsn,
      environment: process.env.NEXT_PUBLIC_VIF_ENV ?? "development",
      release: process.env.NEXT_PUBLIC_VIF_RELEASE ?? "dev",
      tracesSampleRate: 0,
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
      },
    });
  });
}
