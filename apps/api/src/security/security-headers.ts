import { apiSecurityHeaders } from "@vif/domain/security";
import type { FastifyInstance } from "fastify";

export interface SecurityHeadersOptions {
  production?: boolean;
}

/**
 * Applies API hardening headers (strict API CSP, nosniff, frame deny,
 * referrer/permissions/COOP policies, HSTS in production) to every response
 * before routing/auth. Manual SSE `raw.writeHead` handlers spread the same
 * headers from `apiSecurityHeaders`.
 */
export function registerSecurityHeaders(
  fastify: FastifyInstance,
  options: SecurityHeadersOptions = {},
): void {
  const headers = apiSecurityHeaders({
    production: options.production ?? process.env.NODE_ENV === "production",
  });
  fastify.addHook("onRequest", async (_request, reply) => {
    for (const [name, value] of Object.entries(headers)) {
      reply.header(name, value);
    }
  });
}
