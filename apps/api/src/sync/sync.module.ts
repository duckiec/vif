import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { Board86Module } from "../board86/board86.module.js";
import { HostBoardModule } from "../host-board/host-board.module.js";
import { OrderingModule } from "../ordering/ordering.module.js";
import { SyncController } from "./sync.controller.js";
import { SyncService } from "./sync.service.js";

@Module({
  imports: [AuthModule, OrderingModule, HostBoardModule, Board86Module],
  controllers: [SyncController],
  providers: [SyncService],
  exports: [SyncService],
})
export class SyncModule {}
