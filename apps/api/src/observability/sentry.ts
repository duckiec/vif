import * as Sentry from "@sentry/node";
import type { ObservabilityConfig } from "../env.js";
import { scrubSensitive } from "./logger.js";

export interface ErrorContext {
  traceId: string;
  code?: string;
  status?: number;
  method?: string;
  path?: string;
  tenantId?: string;
  userId?: string;
}

export interface ErrorReporter {
  readonly enabled: boolean;
  captureException(error: unknown, context: ErrorContext): void;
  flush(timeoutMs?: number): Promise<boolean>;
}

const disabledReporter: ErrorReporter = {
  enabled: false,
  captureException: () => {},
  flush: async () => true,
};

/** Applies secret/card scrubbing to a Sentry event before transport. */
export function sanitizeSentryEvent<T>(event: T): T {
  return scrubSensitive(event);
}

/**
 * Sentry error reporting for the API. Disabled without SENTRY_DSN. Events are
 * tagged with the request trace id (Sentry <-> OpenTelemetry correlation) and
 * scrubbed of credentials and card-like fields before leaving the process.
 */
export function createErrorReporter(config: ObservabilityConfig): ErrorReporter {
  if (!config.sentryDsn) {
    return disabledReporter;
  }

  Sentry.init({
    dsn: config.sentryDsn,
    environment: config.environment,
    release: config.release,
    enabled: true,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    tracesSampleRate: 0,
    initialScope: {
      tags: { service: config.serviceName },
    },
    beforeSend(event) {
      return sanitizeSentryEvent(event);
    },
  });

  return {
    enabled: true,
    captureException(error: unknown, context: ErrorContext): void {
      Sentry.withScope((scope) => {
        scope.setTag("trace_id", context.traceId);
        if (context.code) {
          scope.setTag("error_code", context.code);
        }
        if (context.status !== undefined) {
          scope.setTag("http.status_code", context.status);
        }
        if (context.method) {
          scope.setTag("http.method", context.method);
        }
        if (context.path) {
          scope.setTag("url.path", context.path);
        }
        if (context.tenantId) {
          scope.setTag("tenant_id", context.tenantId);
        }
        if (context.userId) {
          scope.setTag("user_id", context.userId);
        }
        scope.setContext("vif", {
          traceId: context.traceId,
          service: config.serviceName,
          environment: config.environment,
          release: config.release,
        });
        Sentry.captureException(error);
      });
    },
    flush(timeoutMs = 2_000): Promise<boolean> {
      return Sentry.flush(timeoutMs);
    },
  };
}
