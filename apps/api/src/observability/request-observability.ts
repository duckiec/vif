import { type Span, SpanStatusCode } from "@opentelemetry/api";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Logger } from "pino";
import type { Actor } from "../auth/auth.types.js";
import type { Telemetry } from "./telemetry.js";

export interface RequestTrace {
  traceId: string;
  span: Span;
  startedAt: bigint;
}

export interface TracedRequest extends FastifyRequest {
  vifTrace?: RequestTrace;
  actor?: Actor;
}

/** Canonical trace id for a request: the OpenTelemetry span trace id when present. */
export function requestTraceId(request: FastifyRequest): string {
  const traced = request as TracedRequest;
  if (traced.vifTrace) {
    return traced.vifTrace.traceId;
  }
  const header = request.headers["x-trace-id"];
  if (typeof header === "string" && header.length > 0) {
    return header;
  }
  return request.id;
}

export interface RequestObservabilityDeps {
  logger: Logger;
  telemetry: Telemetry;
}

/**
 * Fastify hooks that create one SERVER span per request, echo `x-trace-id`,
 * and emit a structured access log with `tenant_id`, `venue_id`, `user_id`,
 * and `trace_id` (PLAN §3.10).
 */
export function registerRequestObservability(
  fastify: FastifyInstance,
  deps: RequestObservabilityDeps,
): void {
  fastify.addHook("onRequest", async (request, reply) => {
    const route = request.routeOptions?.url ?? request.url;
    const span = deps.telemetry.startSpan(`${request.method} ${route}`, {
      "http.request.method": request.method,
      "url.path": request.url,
      "http.route": route,
    });
    const traceId = span.spanContext().traceId;
    (request as TracedRequest).vifTrace = {
      traceId,
      span,
      startedAt: process.hrtime.bigint(),
    };
    reply.header("x-trace-id", traceId);
  });

  fastify.addHook("onError", async (request, _reply, error) => {
    const info = (request as TracedRequest).vifTrace;
    if (!info) {
      return;
    }
    info.span.recordException(error);
    info.span.setStatus({ code: SpanStatusCode.ERROR, message: error.message });
  });

  fastify.addHook("onResponse", async (request, reply) => {
    const traced = request as TracedRequest;
    const info = traced.vifTrace;
    if (!info) {
      return;
    }
    const durationMs = Number(process.hrtime.bigint() - info.startedAt) / 1e6;
    const actor = traced.actor;
    const params = request.params as { venueId?: string } | undefined;
    const venueId = params?.venueId ?? null;
    const fields = {
      trace_id: info.traceId,
      tenant_id: actor?.tenantId ?? null,
      venue_id: venueId,
      user_id: actor?.userId ?? null,
      method: request.method,
      route: request.routeOptions?.url ?? request.url,
      path: request.url,
      status_code: reply.statusCode,
      duration_ms: Math.round(durationMs * 10) / 10,
    };
    if (reply.statusCode >= 500) {
      deps.logger.error(fields, "request.completed");
    } else if (reply.statusCode >= 400) {
      deps.logger.warn(fields, "request.completed");
    } else {
      deps.logger.info(fields, "request.completed");
    }

    info.span.setAttributes({
      "http.response.status_code": reply.statusCode,
      "http.server.request.duration": durationMs,
    });
    if (actor) {
      info.span.setAttribute("vif.tenant_id", actor.tenantId);
      info.span.setAttribute("vif.user_id", actor.userId);
    }
    if (venueId) {
      info.span.setAttribute("vif.venue_id", venueId);
    }
    info.span.end();
  });
}
