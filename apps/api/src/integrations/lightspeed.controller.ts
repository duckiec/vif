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
import { parseInput } from "../problem.js";
import {
  lightspeedConnectSchema,
  lightspeedRetrySchema,
  lightspeedSyncSchema,
} from "./lightspeed.js";
import { LightspeedService } from "./lightspeed.service.js";

@Controller("v1/venues/:venueId/integrations/lightspeed")
@UseGuards(AuthGuard)
export class LightspeedController {
  constructor(@Inject(LightspeedService) private readonly lightspeed: LightspeedService) {}

  @Post("connect")
  @HttpCode(HttpStatus.OK)
  connect(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(lightspeedConnectSchema, body ?? {});
    return this.lightspeed.connect(actor, venueId, input, requestMeta(request));
  }

  @Post("disconnect")
  @HttpCode(HttpStatus.OK)
  disconnect(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.lightspeed.disconnect(actor, venueId, requestMeta(request));
  }

  @Get("status")
  getStatus(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.lightspeed.status(actor, venueId, requestMeta(request));
  }

  @Post("sync")
  @HttpCode(HttpStatus.OK)
  sync(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(lightspeedSyncSchema, body ?? {});
    return this.lightspeed.sync(actor, venueId, input, requestMeta(request));
  }

  @Post("retry")
  @HttpCode(HttpStatus.OK)
  retry(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(lightspeedRetrySchema, body ?? {});
    return this.lightspeed.retry(actor, venueId, input, requestMeta(request));
  }
}
