import { webSecurityHeaders } from "@vif/domain/security";

/**
 * Security headers emitted by Next for every route (HTML, route handlers, and
 * static assets). API origins and the Sentry DSN are only added to
 * `connect-src`; development keeps eval/local-WebSocket support for HMR.
 */
export function resolveWebSecurityHeaders(
  env: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  const production = env.NODE_ENV === "production";
  return webSecurityHeaders({
    production,
    development: !production,
    apiOrigins: [env.NEXT_PUBLIC_API_URL ?? env.VIF_PUBLIC_API_URL],
    sentryDsn: env.NEXT_PUBLIC_SENTRY_DSN,
  });
}
