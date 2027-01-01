import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { HostBoardModule } from "../host-board/host-board.module.js";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { PublicRateLimiterService } from "./public-rate-limit.service.js";
import { PublicReservationsController } from "./public-reservations.controller.js";
import { ReservationsController } from "./reservations.controller.js";
import { ReservationsService } from "./reservations.service.js";

@Module({
  imports: [AuthModule, HostBoardModule, NotificationsModule],
  controllers: [ReservationsController, PublicReservationsController],
  providers: [ReservationsService, PublicRateLimiterService],
})
export class ReservationsModule {}
