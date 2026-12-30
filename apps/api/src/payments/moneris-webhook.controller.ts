import { Body, Controller, Headers, HttpCode, HttpStatus, Inject, Post, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { requestMeta } from "../auth/request-meta.js";
import { PaymentsService } from "./payments.service.js";

@Controller("v1/webhooks")
export class MonerisWebhookController {
  constructor(@Inject(PaymentsService) private readonly payments: PaymentsService) {}

  @Post("moneris")
  @HttpCode(HttpStatus.OK)
  handleMonerisWebhook(
    @Body() body: unknown,
    @Headers("x-moneris-signature") signature: string | undefined,
    @Req() request: FastifyRequest,
  ) {
    return this.payments.handleWebhook(body, signature, requestMeta(request));
  }
}
