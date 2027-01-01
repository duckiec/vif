import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { AuthGuard, CurrentActor } from "../auth/auth.guard.js";
import type { Actor } from "../auth/auth.types.js";
import { requestMeta } from "../auth/request-meta.js";
import { NotificationsService } from "./notifications.service.js";

@Controller("v1/venues/:venueId")
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(@Inject(NotificationsService) private readonly notifications: NotificationsService) {}

  @Get("integrations/notifications/status")
  getStatus(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.notifications.getStatus(actor, venueId, requestMeta(request));
  }

  @Post("integrations/notifications/connect")
  @HttpCode(HttpStatus.OK)
  connect(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    return this.notifications.connectProvider(actor, venueId, body ?? {}, requestMeta(request));
  }

  @Post("integrations/notifications/disconnect")
  @HttpCode(HttpStatus.OK)
  disconnect(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    return this.notifications.disconnectProvider(actor, venueId, body ?? {}, requestMeta(request));
  }

  @Post("notifications/process")
  @HttpCode(HttpStatus.OK)
  process(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.notifications.processNotifications(actor, venueId, requestMeta(request));
  }

  @Post("notifications/retry")
  @HttpCode(HttpStatus.OK)
  retry(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    return this.notifications.retryNotifications(actor, venueId, body ?? {}, requestMeta(request));
  }

  @Post("notifications/marketing")
  @HttpCode(HttpStatus.OK)
  sendMarketing(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    return this.notifications.sendMarketing(actor, venueId, body ?? {}, requestMeta(request));
  }
}
