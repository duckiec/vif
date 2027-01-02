import { describe, expect, it } from "vitest";
import { corsHeadersForOrigin, isAllowedCorsOrigin, resolveCorsOrigins } from "../cors.js";
import { FixedWindowRateLimiter } from "./rate-limit.js";

describe("API security rate limiter", () => {
  it("bounds buckets, enforces limits, and sweeps expired entries", () => {
    const limiter = new FixedWindowRateLimiter(2);
    const first = limiter.consume("global:1.1.1.1", 2, 60_000, 1_000);
    expect(first).toMatchObject({ allowed: true, remaining: 1 });
    const second = limiter.consume("global:1.1.1.1", 2, 60_000, 1_100);
    expect(second).toMatchObject({ allowed: true, remaining: 0 });
    const denied = limiter.consume("global:1.1.1.1", 2, 60_000, 1_200);
    expect(denied).toMatchObject({ allowed: false, remaining: 0, retryAfterSec: 60 });
    expect(limiter.size).toBe(1);

    // A new key at the cap evicts the oldest entry.
    limiter.consume("global:2.2.2.2", 5, 60_000, 1_300);
    expect(limiter.size).toBe(2);
    limiter.consume("global:3.3.3.3", 5, 60_000, 1_400);
    expect(limiter.size).toBe(2);

    // Expired buckets are swept instead of evicting live ones.
    limiter.reset();
    limiter.consume("old:1", 1, 60_000, 1_000);
    limiter.consume("live:1", 1, 120_000, 65_000);
    expect(limiter.size).toBe(2);
    limiter.consume("new:1", 5, 60_000, 66_000);
    expect(limiter.size).toBe(2);
    expect(limiter.consume("live:1", 1, 120_000, 66_000).allowed).toBe(false);
    limiter.reset();
    expect(limiter.size).toBe(0);
  });
});

describe("API CORS configuration", () => {
  it("normalizes explicit origins and fails closed on invalid/wildcard entries", () => {
    expect(
      resolveCorsOrigins({
        VIF_CORS_ORIGINS: "https://App.Vif.Test/, https://tablet.vif.test",
      }),
    ).toEqual(["https://app.vif.test", "https://tablet.vif.test"]);
    expect(() => resolveCorsOrigins({ VIF_CORS_ORIGINS: "*" })).toThrow("invalid origin");
    expect(() => resolveCorsOrigins({ VIF_CORS_ORIGINS: "https://app.vif.test/path" })).toThrow(
      "invalid origin",
    );
    expect(() =>
      resolveCorsOrigins({ NODE_ENV: "production", VIF_CORS_ORIGINS: "http://app.vif.test" }),
    ).toThrow("https://");
    expect(
      resolveCorsOrigins({ NODE_ENV: "production", VIF_CORS_ORIGINS: "https://app.vif.test" }),
    ).toEqual(["https://app.vif.test"]);
    expect(
      resolveCorsOrigins({
        NODE_ENV: "production",
        VIF_ENV: "local",
        VIF_ALLOW_INSECURE_HTTP: "true",
        VIF_CORS_ORIGINS: "http://localhost:8080,http://localhost:8082",
      }),
    ).toEqual(["http://localhost:8080", "http://localhost:8082"]);
  });

  it("allows configured and local-dev origins but rejects unknown origins in production", () => {
    expect(
      isAllowedCorsOrigin("https://app.vif.test", { VIF_CORS_ORIGINS: "https://app.vif.test" }),
    ).toBe(true);
    expect(isAllowedCorsOrigin("http://localhost:8081", { NODE_ENV: "development" })).toBe(true);
    expect(
      isAllowedCorsOrigin("http://localhost:8081", {
        NODE_ENV: "production",
        VIF_CORS_ORIGINS: "https://app.vif.test",
      }),
    ).toBe(false);
    expect(
      isAllowedCorsOrigin("https://evil.test", { VIF_CORS_ORIGINS: "https://app.vif.test" }),
    ).toBe(false);
    expect(corsHeadersForOrigin(undefined, { VIF_CORS_ORIGINS: "https://app.vif.test" })).toEqual(
      {},
    );
    expect(
      corsHeadersForOrigin("https://evil.test", { VIF_CORS_ORIGINS: "https://app.vif.test" }),
    ).toEqual({});
    expect(
      corsHeadersForOrigin("https://app.vif.test/", {
        VIF_CORS_ORIGINS: "https://app.vif.test",
      }),
    ).toMatchObject({
      "access-control-allow-origin": "https://app.vif.test",
      "access-control-allow-credentials": "true",
      vary: "Origin",
    });
  });
});
