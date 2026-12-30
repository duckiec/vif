import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { MonerisController } from "./moneris.controller.js";
import { MonerisWebhookController } from "./moneris-webhook.controller.js";
import { PaymentsController } from "./payments.controller.js";
import { PaymentsService } from "./payments.service.js";

@Module({
  imports: [AuthModule],
  controllers: [PaymentsController, MonerisController, MonerisWebhookController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
