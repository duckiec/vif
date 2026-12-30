import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { IntegrationsModule } from "../integrations/integrations.module.js";
import { ChecksController } from "./checks.controller.js";
import { ChecksService } from "./checks.service.js";

@Module({
  imports: [AuthModule, IntegrationsModule],
  controllers: [ChecksController],
  providers: [ChecksService],
  exports: [ChecksService],
})
export class ChecksModule {}
