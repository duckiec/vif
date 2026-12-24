import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { ChecksController } from "./checks.controller.js";
import { ChecksService } from "./checks.service.js";

@Module({
  imports: [AuthModule],
  controllers: [ChecksController],
  providers: [ChecksService],
  exports: [ChecksService],
})
export class ChecksModule {}
