import { Injectable } from "@nestjs/common";

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * In-process fixed-window rate limiter for unauthenticated public booking
 * endpoints (BR-R-12). STEP-035 can move the same keys to Redis edge limiter.
 */
@Injectable()
export class PublicRateLimiterService {
  private readonly buckets = new Map<string, Bucket>();

  check(
    key: string,
    limit: number,
    windowMs: number,
    nowMs: number = Date.now(),
  ): { allowed: boolean; retryAfterSec: number } {
    if (this.buckets.size > 10_000) {
      for (const [bucketKey, bucket] of this.buckets) {
        if (bucket.resetAt <= nowMs) {
          this.buckets.delete(bucketKey);
        }
      }
    }
    const current = this.buckets.get(key);
    if (!current || current.resetAt <= nowMs) {
      this.buckets.set(key, { count: 1, resetAt: nowMs + windowMs });
      return { allowed: true, retryAfterSec: 0 };
    }
    if (current.count >= limit) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((current.resetAt - nowMs) / 1000)),
      };
    }
    current.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  }
}
