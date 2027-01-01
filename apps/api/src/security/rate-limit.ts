import {
  areRateLimitsExemptPath,
  evaluateRateLimit,
  type RateLimitBucketState,
  type RateLimitDecision,
  SECURITY_RATE_LIMIT_WINDOW_MS,
  securityRateLimitBucketsForPath,
} from "@vif/domain/security";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Logger } from "pino";
import { requestTraceId } from "../observability/request-observability.js";
import { problemType } from "../problem.js";

/**
 * Bounded in-process fixed-window limiter. Keys are `<scope>:<ip>`; expiry
 * sweeps run when the map grows, so a burst of spoofed IPs cannot grow memory
 * without bound. STEP-035 can move these buckets to Redis for multi-instance
 * exactness; the single-node contract is identical.
 */
export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, RateLimitBucketState>();

  constructor(private readonly maxBuckets = 20_000) {}

  consume(
    key: string,
    limit: number,
    windowMs: number,
    nowMs: number = Date.now(),
  ): RateLimitDecision {
    if (!this.buckets.has(key) && this.buckets.size >= this.maxBuckets) {
      for (const [bucketKey, bucket] of this.buckets) {
        if (bucket.resetAt <= nowMs) {
          this.buckets.delete(bucketKey);
        }
      }
      while (this.buckets.size >= this.maxBuckets) {
        const oldest = this.buckets.keys().next().value;
        if (oldest === undefined) {
          break;
        }
        this.buckets.delete(oldest);
      }
    }
    const decision = evaluateRateLimit(this.buckets.get(key), limit, windowMs, nowMs);
    this.buckets.set(key, decision.next);
    return decision;
  }

  get size(): number {
    return this.buckets.size;
  }

  reset(): void {
    this.buckets.clear();
  }
}

export interface SecurityRateLimitOptions {
  /** Global per-IP minute limit across `/v1` and other API routes. */
  rateLimitPerMinute: number;
  /** Stricter per-IP minute limit on login, MFA verify, and invite endpoints. */
  authRateLimitPerMinute: number;
  /** Per-IP minute limit on public capability-token downloads. */
  publicExportRateLimitPerMinute: number;
  logger?: Logger;
}

interface AppliedLimit {
  scope: string;
  limit: number;
  decision: RateLimitDecision;
}

function sendRateLimited(
  request: FastifyRequest,
  reply: FastifyReply,
  applied: AppliedLimit,
): FastifyReply {
  const traceId = requestTraceId(request);
  reply
    .code(429)
    .header("content-type", "application/problem+json; charset=utf-8")
    .header("retry-after", String(applied.decision.retryAfterSec))
    .header("x-ratelimit-limit", String(applied.limit))
    .header("x-ratelimit-remaining", "0")
    .header("x-ratelimit-reset", String(Math.ceil(applied.decision.resetAt / 1000)))
    .header("x-ratelimit-scope", applied.scope);
  return reply.send({
    type: problemType("rate_limited"),
    title: "Too many requests",
    status: 429,
    detail: "Too many requests. Try again shortly.",
    instance: request.url,
    traceId,
    code: "rate_limited",
  });
}

/**
 * Fastify onRequest hook: enforces the global bucket on every non-health API
 * request and additional stricter buckets for auth and public exports. Must be
 * registered after request observability so 429s carry the trace id and access
 * log; CORS/security headers were already set by earlier hooks.
 */
export function registerSecurityRateLimits(
  fastify: FastifyInstance,
  options: SecurityRateLimitOptions,
): FixedWindowRateLimiter {
  const limiter = new FixedWindowRateLimiter();
  const windowMs = SECURITY_RATE_LIMIT_WINDOW_MS;
  const limits: Record<string, number> = {
    auth: options.authRateLimitPerMinute,
    public_export: options.publicExportRateLimitPerMinute,
  };

  fastify.addHook("onRequest", async (request, reply) => {
    if (areRateLimitsExemptPath(request.url)) {
      return;
    }
    const ip = request.ip || "unknown";
    const now = Date.now();
    const globalDecision = limiter.consume(
      `global:${ip}`,
      options.rateLimitPerMinute,
      windowMs,
      now,
    );
    let applied: AppliedLimit = {
      scope: "global",
      limit: options.rateLimitPerMinute,
      decision: globalDecision,
    };
    if (!globalDecision.allowed) {
      options.logger?.warn(
        { trace_id: requestTraceId(request), scope: "global", path: request.url },
        "request.rate_limited",
      );
      return sendRateLimited(request, reply, applied);
    }
    for (const bucket of securityRateLimitBucketsForPath(request.url)) {
      const limit = limits[bucket] ?? options.rateLimitPerMinute;
      const decision = limiter.consume(`${bucket}:${ip}`, limit, windowMs, now);
      if (!decision.allowed) {
        options.logger?.warn(
          { trace_id: requestTraceId(request), scope: bucket, path: request.url },
          "request.rate_limited",
        );
        return sendRateLimited(request, reply, { scope: bucket, limit, decision });
      }
      if (decision.remaining < applied.decision.remaining) {
        applied = { scope: bucket, limit, decision };
      }
    }
    reply
      .header("x-ratelimit-limit", String(applied.limit))
      .header("x-ratelimit-remaining", String(applied.decision.remaining))
      .header("x-ratelimit-reset", String(Math.ceil(applied.decision.resetAt / 1000)))
      .header("x-ratelimit-scope", applied.scope);
    return undefined;
  });

  return limiter;
}
