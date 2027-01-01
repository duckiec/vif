import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { ObservabilityController } from "./observability.controller.js";
import { ObservabilityService } from "./observability.service.js";
import {
  HubHeartbeatController,
  OperationsController,
  PublicStatusController,
} from "./operations.controller.js";

@Module({
  imports: [AuthModule],
  controllers: [
    ObservabilityController,
    OperationsController,
    HubHeartbeatController,
    PublicStatusController,
  ],
  providers: [ObservabilityService],
  exports: [ObservabilityService],
})
export class ObservabilityModule {}
