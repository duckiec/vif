import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { HostBoardModule } from "../host-board/host-board.module.js";
import { GuestsController } from "./guests.controller.js";
import { GuestsService } from "./guests.service.js";
import { PublicGuestExportsController } from "./public-exports.controller.js";

@Module({
  imports: [AuthModule, HostBoardModule],
  controllers: [GuestsController, PublicGuestExportsController],
  providers: [GuestsService],
})
export class GuestsModule {}
