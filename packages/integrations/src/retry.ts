export const INTEGRATION_MAX_ATTEMPTS = 6;
export const INTEGRATION_RETRY_BASE_MS = 1000;
export const INTEGRATION_RETRY_MAX_MS = 300_000;

export interface IntegrationRetryPolicy {
  maxAttempts: number;
  baseMs: number;
  maxMs: number;
}

export const INTEGRATION_RETRY_POLICY: IntegrationRetryPolicy = {
  maxAttempts: INTEGRATION_MAX_ATTEMPTS,
  baseMs: INTEGRATION_RETRY_BASE_MS,
  maxMs: INTEGRATION_RETRY_MAX_MS,
};

/** Exponential backoff: 1 s, 2 s, 4 s, 8 s, 16 s... capped at 5 minutes. */
export function integrationRetryDelayMs(
  attempts: number,
  baseMs: number = INTEGRATION_RETRY_BASE_MS,
  maxMs: number = INTEGRATION_RETRY_MAX_MS,
): number {
  if (attempts <= 0) {
    return 0;
  }
  return Math.min(maxMs, baseMs * 2 ** (attempts - 1));
}

export interface IntegrationFailureOutcome {
  status: "failed" | "dlq";
  deadLettered: boolean;
  delayMs: number;
  nextAttemptAt: string | null;
}

/**
 * Maps a failed attempt count to the next retry timestamp or DLQ (BR-I-03).
 * Attempts are 1-based after the failed call has been recorded.
 */
export function integrationFailureOutcome(input: {
  attempts: number;
  maxAttempts?: number;
  now?: Date | string;
  baseMs?: number;
  maxMs?: number;
}): IntegrationFailureOutcome {
  const maxAttempts = input.maxAttempts ?? INTEGRATION_MAX_ATTEMPTS;
  const baseMs = input.baseMs ?? INTEGRATION_RETRY_BASE_MS;
  const maxMs = input.maxMs ?? INTEGRATION_RETRY_MAX_MS;
  const now = input.now instanceof Date ? input.now : new Date(input.now ?? Date.now());
  if (input.attempts >= maxAttempts) {
    return { status: "dlq", deadLettered: true, delayMs: 0, nextAttemptAt: null };
  }
  const delayMs = integrationRetryDelayMs(input.attempts, baseMs, maxMs);
  return {
    status: "failed",
    deadLettered: false,
    delayMs,
    nextAttemptAt: new Date(now.getTime() + delayMs).toISOString(),
  };
}
