import { Controller, Get, Inject, Res } from "@nestjs/common";
import type { FastifyReply } from "fastify";
import { HealthService } from "./health.service.js";
import type { HealthReport, LivenessReport } from "./health.types.js";

@Controller("health")
export class HealthController {
  constructor(@Inject(HealthService) private readonly health: HealthService) {}

  @Get()
  async getHealth(@Res({ passthrough: true }) reply: FastifyReply): Promise<HealthReport> {
    const report = await this.health.check();
    reply.header("cache-control", "no-store");
    reply.code(report.status === "ok" ? 200 : 503);
    return report;
  }
}

/**
 * Kubernetes/Fly/style probes: `/healthz` is process liveness and `/readyz`
 * checks Postgres + Redis. `/health` remains the compatibility alias.
 */
@Controller()
export class ProbeController {
  constructor(@Inject(HealthService) private readonly health: HealthService) {}

  @Get("healthz")
  getLiveness(@Res({ passthrough: true }) reply: FastifyReply): LivenessReport {
    reply.header("cache-control", "no-store");
    reply.code(200);
    return this.health.liveness();
  }

  @Get("readyz")
  async getReadiness(@Res({ passthrough: true }) reply: FastifyReply): Promise<HealthReport> {
    const report = await this.health.check();
    reply.header("cache-control", "no-store");
    reply.code(report.status === "ok" ? 200 : 503);
    return report;
  }
}
