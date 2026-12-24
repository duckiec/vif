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
import { kdsCourseReadySchema } from "./kds.js";
import { KdsService } from "./kds.service.js";

@Controller("v1/venues/:venueId/kds")
@UseGuards(AuthGuard)
export class KdsController {
  constructor(@Inject(KdsService) private readonly kds: KdsService) {}

  @Get("tickets")
  getTickets(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.kds.getTickets(actor, venueId, requestMeta(request));
  }

  @Post("tickets/:ticketId/bump")
  @HttpCode(HttpStatus.OK)
  bumpTicket(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("ticketId") ticketId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.kds.bumpTicket(actor, venueId, ticketId, requestMeta(request));
  }

  @Post("tickets/:ticketId/recall")
  @HttpCode(HttpStatus.OK)
  recallTicket(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("ticketId") ticketId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.kds.recallTicket(actor, venueId, ticketId, requestMeta(request));
  }

  @Post("courses/ready")
  @HttpCode(HttpStatus.OK)
  bumpCourse(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(kdsCourseReadySchema, body);
    return this.kds.bumpCourse(actor, venueId, input, requestMeta(request));
  }
}
