import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import type { DestinationStream } from "pino";
import { AppModule } from "./app.module.js";
import { registerCors } from "./cors.js";
import { resolveApiConfig } from "./env.js";
import { registerOpenApi } from "./meta/openapi.js";
import { recentApiLogs, teeDestination } from "./observability/log-buffer.js";
import { createLogger, PinoNestLogger } from "./observability/logger.js";
import { registerRequestObservability } from "./observability/request-observability.js";
import { createErrorReporter } from "./observability/sentry.js";
import { createTelemetry } from "./observability/telemetry.js";
import { ProblemFilter } from "./problem.js";
import { registerSecurityRateLimits } from "./security/rate-limit.js";
import { registerSecurityHeaders } from "./security/security-headers.js";

export interface CreateAppOptions {
  /** Custom log sink for tests/tools; defaults to stdout JSON. */
  logDestination?: DestinationStream;
}

export async function createApp(options: CreateAppOptions = {}): Promise<NestFastifyApplication> {
  const config = resolveApiConfig();
  recentApiLogs.clear();
  const logger = createLogger(
    config.observability,
    teeDestination(options.logDestination, recentApiLogs),
  );
  const telemetry = createTelemetry(config.observability);
  const errorReporter = createErrorReporter(config.observability);

  const adapter = new FastifyAdapter({
    logger: false,
    trustProxy: config.runtime.trustProxy,
    routerOptions: { maxParamLength: 1024 },
  });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter, {
    logger: new PinoNestLogger(logger),
  });
  registerOpenApi(app);

  app.useGlobalFilters(
    new ProblemFilter({
      logger,
      reportError: (error, context) => errorReporter.captureException(error, context),
    }),
  );

  const fastify = app.getHttpAdapter().getInstance();
  registerSecurityHeaders(fastify, { production: config.security.production });
  registerCors(fastify);
  registerRequestObservability(fastify, { logger, telemetry });
  registerSecurityRateLimits(fastify, {
    rateLimitPerMinute: config.security.rateLimitPerMinute,
    authRateLimitPerMinute: config.security.authRateLimitPerMinute,
    publicExportRateLimitPerMinute: config.security.publicExportRateLimitPerMinute,
    logger,
  });
  fastify.addHook("onClose", async () => {
    await telemetry.shutdown();
    await errorReporter.flush(2_000);
  });

  return app;
}
