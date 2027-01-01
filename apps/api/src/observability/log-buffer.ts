import type { DestinationStream } from "pino";

/**
 * Bounded in-memory copy of structured pino log lines for support bundles
 * (STEP-033). Logs are already redacted by pino; the bundle exporter applies a
 * second allow-list/PII-pattern pass before leaving the process.
 */
export class LogRingBuffer implements DestinationStream {
  private entries: Record<string, unknown>[] = [];

  constructor(private readonly maxEntries = 500) {}

  write(chunk: string): void {
    for (const rawLine of chunk.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (line.length === 0) {
        continue;
      }
      try {
        const parsed: unknown = JSON.parse(line);
        if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
          this.entries.push(parsed as Record<string, unknown>);
          if (this.entries.length > this.maxEntries) {
            this.entries.splice(0, this.entries.length - this.maxEntries);
          }
        }
      } catch {
        // Non-JSON output (e.g. a stack trace line) stays out of the bundle.
      }
    }
  }

  snapshot(): Record<string, unknown>[] {
    return this.entries.map((entry) => ({ ...entry }));
  }

  size(): number {
    return this.entries.length;
  }

  clear(): void {
    this.entries = [];
  }
}

export const recentApiLogs = new LogRingBuffer(500);

/** Sends pino output to the configured sink and the bounded support buffer. */
export function teeDestination(
  primary: DestinationStream | undefined,
  buffer: LogRingBuffer,
): DestinationStream {
  return {
    write(chunk: string): void {
      buffer.write(chunk);
      primary?.write(chunk);
    },
  };
}
