import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { ApprovalsController } from "./approval.controller.js";
import { ApprovalsService } from "./approval.service.js";

@Module({
  imports: [AuthModule],
  controllers: [ApprovalsController],
  providers: [ApprovalsService],
  exports: [ApprovalsService],
})
export class ApprovalsModule {}
