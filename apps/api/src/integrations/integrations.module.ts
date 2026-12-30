import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { LightspeedController } from "./lightspeed.controller.js";
import { LightspeedService } from "./lightspeed.service.js";
import { LightspeedWebhookController } from "./lightspeed-webhook.controller.js";

@Module({
  imports: [AuthModule],
  controllers: [LightspeedController, LightspeedWebhookController],
  providers: [LightspeedService],
  exports: [LightspeedService],
})
export class IntegrationsModule {}
