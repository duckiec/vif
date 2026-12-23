import type { FastifyInstance } from "fastify";

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/**
 * CORS allow-list for the Expo web / LAN tablet clients. Native iPad builds
 * do not need CORS; the browser development shell talks to the API on a
 * different local port. Production origins must be listed explicitly in
 * `VIF_CORS_ORIGINS` (comma separated).
 */
export function resolveCorsOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  return (env.VIF_CORS_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

export function isAllowedCorsOrigin(origin: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const configured = resolveCorsOrigins(env);
  if (configured.includes(origin)) {
    return true;
  }
  return env.NODE_ENV !== "production" && LOCAL_ORIGIN.test(origin);
}

export function corsHeadersForOrigin(
  origin: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  if (!origin || !isAllowedCorsOrigin(origin, env)) {
    return {};
  }
  return {
    "access-control-allow-origin": origin,
    vary: "Origin",
    "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "access-control-allow-headers": "authorization,content-type,accept,x-trace-id,idempotency-key",
    "access-control-expose-headers": "x-trace-id",
    "access-control-max-age": "600",
  };
}

/** Adds CORS headers to normal and preflight requests before auth runs. */
export function registerCors(fastify: FastifyInstance, env: NodeJS.ProcessEnv = process.env): void {
  fastify.addHook("onRequest", async (request, reply) => {
    const origin = typeof request.headers.origin === "string" ? request.headers.origin : undefined;
    const headers = corsHeadersForOrigin(origin, env);
    for (const [name, value] of Object.entries(headers)) {
      reply.header(name, value);
    }
    if (request.method === "OPTIONS") {
      if (Object.keys(headers).length === 0) {
        reply.code(403);
      } else {
        reply.code(204);
      }
      return reply.send();
    }
    return undefined;
  });
}
