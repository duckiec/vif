import type { LoggerService } from "@nestjs/common";
import pino, { type DestinationStream, type Logger } from "pino";
import type { ObservabilityConfig } from "../env.js";

/**
 * Keys that must never reach logs, Sentry, or traces: credentials, session
 * tokens, MFA secrets, cookies, and anything card-like (PLAN §3.4, §3.9).
 */
export const sensitiveKeyPattern =
  /^(password|newPassword|currentPassword|password_hash|passwordHash|token|accessToken|refreshToken|challengeToken|secret|mfaSecret|mfa_secret|authorization|cookie|set-cookie|x-api-key|apiKey|cardNumber|card_number|pan|cvv|cvc|trackData|track_data)$/i;

export const logRedactionPaths = [
  "password",
  "newPassword",
  "token",
  "challengeToken",
  "secret",
  "password_hash",
  "passwordHash",
  "mfa_secret",
  "mfaSecret",
  "authorization",
  "cookie",
  "req.headers.authorization",
  "req.headers.cookie",
  "req.headers['x-api-key']",
  "headers.authorization",
  "headers.cookie",
  "*.password",
  "*.newPassword",
  "*.token",
  "*.challengeToken",
  "*.secret",
  "*.passwordHash",
  "*.mfaSecret",
  "*.authorization",
  "*.cookie",
  "*.cardNumber",
  "*.cvv",
];

/** Structured JSON logger (pino) with credential/card redaction. */
export function createLogger(config: ObservabilityConfig, destination?: DestinationStream): Logger {
  const options = {
    level: config.logLevel,
    base: {
      service: config.serviceName,
      environment: config.environment,
      release: config.release,
    },
    messageKey: "msg",
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level: (label: string) => ({ level: label }),
    },
    redact: {
      paths: logRedactionPaths,
      censor: "[redacted]",
    },
  };
  return destination ? pino(options, destination) : pino(options);
}

/** Bridges Nest's LoggerService into the structured pino logger. */
export class PinoNestLogger implements LoggerService {
  constructor(private readonly logger: Logger) {}

  log(message: unknown, ...optionalParams: unknown[]): void {
    this.write("info", message, optionalParams);
  }

  error(message: unknown, ...optionalParams: unknown[]): void {
    this.write("error", message, optionalParams);
  }

  warn(message: unknown, ...optionalParams: unknown[]): void {
    this.write("warn", message, optionalParams);
  }

  debug(message: unknown, ...optionalParams: unknown[]): void {
    this.write("debug", message, optionalParams);
  }

  verbose(message: unknown, ...optionalParams: unknown[]): void {
    this.write("trace", message, optionalParams);
  }

  fatal(message: unknown, ...optionalParams: unknown[]): void {
    this.write("fatal", message, optionalParams);
  }

  private write(
    level: "info" | "error" | "warn" | "debug" | "trace" | "fatal",
    message: unknown,
    optionalParams: unknown[],
  ): void {
    const fields: Record<string, unknown> = {};
    const trailing = optionalParams.at(-1);
    if (typeof trailing === "string") {
      fields.context = trailing;
    }
    if (message instanceof Error) {
      fields.err = message;
      this.logger[level](fields, message.message);
      return;
    }
    if (typeof message === "string") {
      this.logger[level](fields, message);
      return;
    }
    fields.detail = message;
    this.logger[level](fields, "nest");
  }
}

/** Recursively replaces sensitive keys in an object before it leaves the process. */
export function scrubSensitive<T>(value: T, seen = new WeakSet<object>()): T {
  if (Array.isArray(value)) {
    return value.map((item) => scrubSensitive(item, seen)) as T;
  }
  if (typeof value !== "object" || value === null) {
    return value;
  }
  if (seen.has(value)) {
    return "[circular]" as T;
  }
  seen.add(value);
  if (value instanceof Date || value instanceof Error) {
    return value;
  }
  const record = value as Record<string, unknown>;
  const output: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(record)) {
    output[key] = sensitiveKeyPattern.test(key) ? "[redacted]" : scrubSensitive(child, seen);
  }
  return output as T;
}
