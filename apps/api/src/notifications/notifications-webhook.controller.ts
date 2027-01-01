import { Body, Controller, Headers, HttpCode, HttpStatus, Inject, Post, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { requestMeta } from "../auth/request-meta.js";
import { NotificationsService } from "./notifications.service.js";

@Controller("v1/webhooks")
export class NotificationsWebhookController {
  constructor(@Inject(NotificationsService) private readonly notifications: NotificationsService) {}

  @Post("twilio")
  @HttpCode(HttpStatus.OK)
  handleTwilio(
    @Body() body: unknown,
    @Headers("x-twilio-signature") signature: string | undefined,
    @Req() request: FastifyRequest,
  ) {
    return this.notifications.handleTwilioWebhook(body, signature, requestMeta(request));
  }

  @Post("postmark")
  @HttpCode(HttpStatus.OK)
  handlePostmark(
    @Body() body: unknown,
    @Headers("x-postmark-signature") signature: string | undefined,
    @Req() request: FastifyRequest,
  ) {
    return this.notifications.handlePostmarkWebhook(body, signature, requestMeta(request));
  }
}
