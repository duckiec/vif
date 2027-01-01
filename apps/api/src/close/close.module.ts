import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { CloseController } from "./close.controller.js";
import { CloseService } from "./close.service.js";

@Module({
  imports: [AuthModule],
  controllers: [CloseController],
  providers: [CloseService],
})
export class CloseModule {}
