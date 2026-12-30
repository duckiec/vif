import { Body, Controller, Headers, HttpCode, HttpStatus, Inject, Post, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { requestMeta } from "../auth/request-meta.js";
import { LightspeedService } from "./lightspeed.service.js";

@Controller("v1/webhooks")
export class LightspeedWebhookController {
  constructor(@Inject(LightspeedService) private readonly lightspeed: LightspeedService) {}

  @Post("lightspeed")
  @HttpCode(HttpStatus.OK)
  handleLightspeedWebhook(
    @Body() body: unknown,
    @Headers("x-lightspeed-signature") signature: string | undefined,
    @Req() request: FastifyRequest,
  ) {
    return this.lightspeed.handleWebhook(body, signature, requestMeta(request));
  }
}
