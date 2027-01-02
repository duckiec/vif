import { Inject, Injectable } from "@nestjs/common";
import { DatabaseService } from "../database/database.service.js";
import { RedisService } from "../redis/redis.service.js";
import type { HealthReport, LivenessReport } from "./health.types.js";

@Injectable()
export class HealthService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  liveness(): LivenessReport {
    return {
      status: "ok",
      service: "vif-api",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
    };
  }

  async check(): Promise<HealthReport> {
    const [database, redis] = await Promise.all([this.database.ping(), this.redis.ping()]);
    const healthy = database.status === "up" && redis.status === "up";
    return {
      status: healthy ? "ok" : "degraded",
      service: "vif-api",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      checks: { database, redis },
    };
  }
}
