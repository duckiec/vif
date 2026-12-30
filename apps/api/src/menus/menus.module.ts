import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { IntegrationsModule } from "../integrations/integrations.module.js";
import { PublicRateLimiterService } from "../reservations/public-rate-limit.service.js";
import { MenuEventsService } from "./menu-events.service.js";
import { MenusController } from "./menus.controller.js";
import { MenusService } from "./menus.service.js";
import { PublicMenusController } from "./public-menus.controller.js";

@Module({
  imports: [AuthModule, IntegrationsModule],
  controllers: [MenusController, PublicMenusController],
  providers: [MenusService, MenuEventsService, PublicRateLimiterService],
})
export class MenusModule {}
