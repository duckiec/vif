import { performance } from "node:perf_hooks";

export interface DependencyCheck {
  status: "up" | "down";
  latencyMs: number;
  error?: string;
}

export function elapsedSince(startedAt: number): number {
  return Math.round(performance.now() - startedAt);
}

export function toErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.length > 240 ? `${message.slice(0, 237)}...` : message;
}
