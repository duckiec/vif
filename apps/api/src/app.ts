import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import type { DestinationStream } from "pino";
import { AppModule } from "./app.module.js";
import { registerCors } from "./cors.js";
import { resolveApiConfig } from "./env.js";
import { createLogger, PinoNestLogger } from "./observability/logger.js";
import { registerRequestObservability } from "./observability/request-observability.js";
import { createErrorReporter } from "./observability/sentry.js";
import { createTelemetry } from "./observability/telemetry.js";
import { ProblemFilter } from "./problem.js";

export interface CreateAppOptions {
  /** Custom log sink for tests/tools; defaults to stdout JSON. */
  logDestination?: DestinationStream;
}

export async function createApp(options: CreateAppOptions = {}): Promise<NestFastifyApplication> {
  const config = resolveApiConfig();
  const logger = createLogger(config.observability, options.logDestination);
  const telemetry = createTelemetry(config.observability);
  const errorReporter = createErrorReporter(config.observability);

  const adapter = new FastifyAdapter({ logger: false, routerOptions: { maxParamLength: 1024 } });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter, {
    logger: new PinoNestLogger(logger),
  });

  app.useGlobalFilters(
    new ProblemFilter({
      logger,
      reportError: (error, context) => errorReporter.captureException(error, context),
    }),
  );

  const fastify = app.getHttpAdapter().getInstance();
  registerCors(fastify);
  registerRequestObservability(fastify, { logger, telemetry });
  fastify.addHook("onClose", async () => {
    await telemetry.shutdown();
    await errorReporter.flush(2_000);
  });

  return app;
}
