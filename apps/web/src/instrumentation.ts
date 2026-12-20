import * as Sentry from "@sentry/nextjs";

/**
 * Server/edge Sentry registration for the manager web app. Disabled when
 * NEXT_PUBLIC_SENTRY_DSN is unset; no PII, cookies, headers, or bodies are
 * collected, and no transactions are sampled (errors only).
 */
export async function register(): Promise<void> {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) {
    return;
  }
  Sentry.init({
    dsn,
    environment: process.env.NEXT_PUBLIC_VIF_ENV ?? process.env.NODE_ENV ?? "development",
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
}

export const onRequestError = Sentry.captureRequestError;
