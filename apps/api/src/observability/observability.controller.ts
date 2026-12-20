import { Controller, HttpCode, HttpStatus, Inject, Post } from "@nestjs/common";
import { API_CONFIG } from "../config/config.module.js";
import type { ApiConfig } from "../env.js";
import { ProblemException } from "../problem.js";

/**
 * Non-production-only probe used by staging/deploy verification to prove a
 * thrown error reaches Sentry and a trace reaches the OTLP backend with the
 * same trace id. Disabled unless OBSERVABILITY_TEST_ROUTE=1 and VIF_ENV is not
 * production.
 */
@Controller("internal/observability")
export class ObservabilityController {
  constructor(@Inject(API_CONFIG) private readonly config: ApiConfig) {}

  @Post("test-error")
  @HttpCode(HttpStatus.INTERNAL_SERVER_ERROR)
  triggerTestError(): never {
    if (!this.config.observability.testRouteEnabled) {
      throw new ProblemException("not_found", { detail: "Not found." });
    }
    throw new Error("VIF observability test error");
  }
}
