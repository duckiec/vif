import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { FloorsModule } from "../floors/floors.module.js";
import { HostBoardController } from "./host-board.controller.js";
import { HostBoardService } from "./host-board.service.js";
import { HostBoardEventsService } from "./host-board-events.service.js";

@Module({
  imports: [AuthModule, FloorsModule],
  controllers: [HostBoardController],
  providers: [HostBoardService, HostBoardEventsService],
  exports: [HostBoardService, HostBoardEventsService],
})
export class HostBoardModule {}
