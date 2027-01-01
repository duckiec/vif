import { Injectable } from "@nestjs/common";
import { FixedWindowRateLimiter } from "../security/rate-limit.js";

/**
 * In-process fixed-window rate limiter for unauthenticated public booking and
 * menu endpoints (BR-R-12, AT-AUTH-13). The global API limiter also protects
 * every route; public booking limits are stricter than authenticated traffic.
 * STEP-035 can move the same keys to a Redis edge limiter.
 */
@Injectable()
export class PublicRateLimiterService {
  private readonly limiter = new FixedWindowRateLimiter();

  check(
    key: string,
    limit: number,
    windowMs: number,
    nowMs: number = Date.now(),
  ): { allowed: boolean; retryAfterSec: number } {
    const decision = this.limiter.consume(key, limit, windowMs, nowMs);
    return { allowed: decision.allowed, retryAfterSec: decision.retryAfterSec };
  }
}
