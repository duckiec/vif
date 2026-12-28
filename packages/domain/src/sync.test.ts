import { describe, expect, it } from "vitest";
import {
  canQueueOffline,
  classifyServerAuthoritativeDomain,
  deriveSyncUiState,
  outboxFailureOutcome,
  payloadHashesEqual,
  resolveTableFieldLww,
  retryDelayMs,
  stablePayloadStringify,
  syncOfflinePolicy,
} from "./sync.js";

describe("offline sync domain rules", () => {
  it("protects server-authoritative reservations, payments, and fiscal documents", () => {
    expect(classifyServerAuthoritativeDomain("payment", "payment.requested")).toBe("payment");
    expect(classifyServerAuthoritativeDomain("check", "refund.issued")).toBe("payment");
    expect(classifyServerAuthoritativeDomain("fiscal_document", "fiscal.document.created")).toBe(
      "fiscal",
    );
    expect(classifyServerAuthoritativeDomain("reservation", "reservation.created")).toBe(
      "reservation",
    );
    expect(classifyServerAuthoritativeDomain("table", "table.seat")).toBeNull();
    expect(classifyServerAuthoritativeDomain("order", "order.send")).toBeNull();
    expect(canQueueOffline("order", "order.send")).toBe(true);
    expect(canQueueOffline("table", "table.seat")).toBe(true);
    expect(canQueueOffline("payment", "payment.completed")).toBe(false);
    expect(canQueueOffline("reservation", "reservation.moved")).toBe(false);
    expect(syncOfflinePolicy("fiscal_document", "fiscal.created")).toEqual({
      mode: "block",
      domain: "fiscal",
      reason: "server_authoritative",
    });
  });

  it("derives the four global sync UI states with offline/conflict priority", () => {
    expect(deriveSyncUiState({ online: true })).toBe("online");
    expect(deriveSyncUiState({ online: true, pendingCount: 2 })).toBe("syncing");
    expect(deriveSyncUiState({ online: true, syncing: true })).toBe("syncing");
    expect(deriveSyncUiState({ online: false, pendingCount: 2, conflictCount: 1 })).toBe("offline");
    expect(deriveSyncUiState({ online: true, conflictCount: 1, pendingCount: 2 })).toBe("conflict");
  });

  it("retries failed jobs with exponential backoff then dead-letters them", () => {
    expect(retryDelayMs(1)).toBe(1_000);
    expect(retryDelayMs(2)).toBe(2_000);
    expect(retryDelayMs(3)).toBe(4_000);
    expect(retryDelayMs(10)).toBe(5 * 60 * 1_000);

    const first = outboxFailureOutcome({
      attempts: 1,
      maxAttempts: 4,
      now: "2026-12-28T15:00:00.000Z",
    });
    expect(first).toMatchObject({
      status: "failed",
      deadLettered: false,
      attempts: 1,
      delayMs: 1_000,
      nextAttemptAt: "2026-12-28T15:00:01.000Z",
    });
    const third = outboxFailureOutcome({
      attempts: 3,
      maxAttempts: 4,
      now: Date.parse("2026-12-28T15:00:00.000Z"),
    });
    expect(third).toMatchObject({
      status: "failed",
      deadLettered: false,
      delayMs: 4_000,
      nextAttemptAt: "2026-12-28T15:00:04.000Z",
    });
    const dead = outboxFailureOutcome({ attempts: 4, maxAttempts: 4 });
    expect(dead).toMatchObject({
      status: "dlq",
      deadLettered: true,
      nextAttemptAt: null,
      delayMs: 0,
    });
  });

  it("resolves table-state fields with last-write-wins and clamps future clock skew", () => {
    const now = Date.parse("2026-12-28T15:00:00.000Z");
    const local = { value: "seated", updatedAt: "2026-12-28T14:59:00.000Z", deviceId: "a" };

    expect(
      resolveTableFieldLww(
        local,
        {
          value: "seated",
          updatedAt: "2026-12-28T14:59:30.000Z",
        },
        now,
      ),
    ).toMatchObject({ winner: "incoming", value: "seated", conflict: false, reason: "newer" });

    const older = resolveTableFieldLww(
      local,
      { value: "dirty", updatedAt: "2026-12-28T14:58:00.000Z" },
      now,
    );
    expect(older).toMatchObject({
      winner: "local",
      value: "seated",
      conflict: true,
      reason: "older",
    });

    const skewed = resolveTableFieldLww(
      local,
      { value: "blocked", updatedAt: "2026-12-29T15:00:00.000Z" },
      now,
    );
    expect(skewed).toMatchObject({
      winner: "incoming",
      value: "blocked",
      conflict: false,
      reason: "skew_clamped",
    });

    const tie = resolveTableFieldLww(local, { value: "reserved", updatedAt: local.updatedAt }, now);
    expect(tie).toMatchObject({
      winner: "local",
      value: "seated",
      conflict: true,
      reason: "tie",
    });
    expect(resolveTableFieldLww(null, local, now)).toMatchObject({
      winner: "incoming",
      reason: "initial",
    });
  });

  it("canonicalizes payloads and compares provided hashes", () => {
    expect(stablePayloadStringify({ b: 1, a: { d: 2, c: [3] } })).toBe(
      '{"a":{"c":[3],"d":2},"b":1}',
    );
    expect(payloadHashesEqual("ABC", "abc")).toBe(true);
    expect(payloadHashesEqual("abc", "def")).toBe(false);
    expect(payloadHashesEqual(undefined, "def")).toBe(true);
  });
});
