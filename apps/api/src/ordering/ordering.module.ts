import { Module } from "@nestjs/common";
import { ApprovalsModule } from "../approvals/approval.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { IntegrationsModule } from "../integrations/integrations.module.js";
import { OrderingController } from "./ordering.controller.js";
import { OrderingService } from "./ordering.service.js";

@Module({
  imports: [AuthModule, ApprovalsModule, IntegrationsModule],
  controllers: [OrderingController],
  providers: [OrderingService],
  exports: [OrderingService],
})
export class OrderingModule {}
