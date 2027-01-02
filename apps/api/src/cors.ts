import { isCorsOriginAllowed, normalizeCorsOrigin, parseCorsOrigins } from "@vif/domain/security";
import type { FastifyInstance } from "fastify";
import { normalizePublicUrl } from "./env.js";

/**
 * Strict CORS allow-list for the Expo web / LAN tablet clients. Native iPad
 * builds and same-origin Next proxies do not need CORS. Localhost dev origins
 * (LOCAL_ORIGIN fallback in @vif/domain/security) are allowed only outside
 * production; production origins must be listed explicitly in
 * `VIF_CORS_ORIGINS` as comma-separated https origins, or derived from the
 * public web/KDS URLs when the explicit list is empty.
 */
function allowsInsecureHttp(env: NodeJS.ProcessEnv): boolean {
  return ["1", "true", "yes", "on"].includes(
    (env.VIF_ALLOW_INSECURE_HTTP ?? "").trim().toLowerCase(),
  );
}

export function resolveCorsOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const parsed = parseCorsOrigins(env.VIF_CORS_ORIGINS);
  if (parsed.invalid.length > 0) {
    throw new Error(
      `VIF_CORS_ORIGINS contains invalid origin(s): ${parsed.invalid.join(", ")}. ` +
        "Use comma-separated scheme://host[:port] origins (no wildcards, paths, or credentials).",
    );
  }
  let origins = parsed.origins;
  if (origins.length === 0) {
    const derived: string[] = [];
    if (env.VIF_PUBLIC_WEB_URL?.trim()) {
      derived.push(normalizePublicUrl(env.VIF_PUBLIC_WEB_URL, "", "VIF_PUBLIC_WEB_URL"));
    }
    if (env.VIF_PUBLIC_KDS_URL?.trim()) {
      derived.push(normalizePublicUrl(env.VIF_PUBLIC_KDS_URL, "", "VIF_PUBLIC_KDS_URL"));
    }
    origins = [...new Set(derived)];
  }
  if (env.NODE_ENV === "production" && !allowsInsecureHttp(env)) {
    const insecure = origins.filter((origin) => !origin.startsWith("https://"));
    if (insecure.length > 0) {
      throw new Error(
        `VIF_CORS_ORIGINS must use https:// origins in production: ${insecure.join(", ")}`,
      );
    }
  }
  return origins;
}

export function isAllowedCorsOrigin(
  origin: string,
  env: NodeJS.ProcessEnv = process.env,
  configuredOrigins?: ReadonlyArray<string>,
): boolean {
  return isCorsOriginAllowed(origin, configuredOrigins ?? resolveCorsOrigins(env), {
    production: env.NODE_ENV === "production" && !allowsInsecureHttp(env),
  });
}

export function corsHeadersForOrigin(
  origin: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
  configuredOrigins?: ReadonlyArray<string>,
): Record<string, string> {
  if (!origin) {
    return {};
  }
  const origins = configuredOrigins ?? resolveCorsOrigins(env);
  const normalized = normalizeCorsOrigin(origin);
  if (
    !normalized ||
    !isCorsOriginAllowed(normalized, origins, {
      production: env.NODE_ENV === "production" && !allowsInsecureHttp(env),
    })
  ) {
    return {};
  }
  return {
    "access-control-allow-origin": normalized,
    "access-control-allow-credentials": "true",
    vary: "Origin",
    "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "access-control-allow-headers": "authorization,content-type,accept,x-trace-id,idempotency-key",
    "access-control-expose-headers":
      "x-trace-id,retry-after,x-ratelimit-limit,x-ratelimit-remaining,x-ratelimit-reset,x-ratelimit-scope",
    "access-control-max-age": "600",
  };
}

/** Adds CORS headers to normal and preflight requests before auth runs. */
export function registerCors(fastify: FastifyInstance, env: NodeJS.ProcessEnv = process.env): void {
  const configuredOrigins = resolveCorsOrigins(env);
  const production = env.NODE_ENV === "production" && !allowsInsecureHttp(env);
  fastify.addHook("onRequest", async (request, reply) => {
    const origin = typeof request.headers.origin === "string" ? request.headers.origin : undefined;
    const headers = corsHeadersForOrigin(origin, env, configuredOrigins);
    for (const [name, value] of Object.entries(headers)) {
      reply.header(name, value);
    }
    if (request.method === "OPTIONS") {
      if (origin && Object.keys(headers).length === 0) {
        reply.code(403);
      } else if (!origin || !isCorsOriginAllowed(origin, configuredOrigins, { production })) {
        reply.code(403);
      } else {
        reply.code(204);
      }
      return reply.send();
    }
    return undefined;
  });
}
