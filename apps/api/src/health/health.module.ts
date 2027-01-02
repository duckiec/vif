import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module.js";
import { RedisModule } from "../redis/redis.module.js";
import { HealthController, ProbeController } from "./health.controller.js";
import { HealthService } from "./health.service.js";

@Module({
  imports: [DatabaseModule, RedisModule],
  controllers: [HealthController, ProbeController],
  providers: [HealthService],
})
export class HealthModule {}
