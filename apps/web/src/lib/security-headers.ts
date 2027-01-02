import { webSecurityHeaders } from "@vif/domain/security";

/**
 * Security headers emitted by Next for every route (HTML, route handlers, and
 * static assets). API origins and the Sentry DSN are only added to
 * `connect-src`; development keeps eval/local-WebSocket support for HMR.
 */
function envFlag(raw: string | undefined): boolean {
  return ["1", "true", "yes", "on"].includes((raw ?? "").trim().toLowerCase());
}

export function resolveWebSecurityHeaders(
  env: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  const production = env.NODE_ENV === "production";
  return webSecurityHeaders({
    production,
    development: !production,
    allowInsecureHttp: envFlag(env.VIF_ALLOW_INSECURE_HTTP ?? env.NEXT_PUBLIC_ALLOW_INSECURE_HTTP),
    apiOrigins: [env.NEXT_PUBLIC_API_URL ?? env.VIF_PUBLIC_API_URL],
    sentryDsn: env.NEXT_PUBLIC_SENTRY_DSN,
  });
}
