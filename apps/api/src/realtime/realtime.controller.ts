import { Controller, Get, Inject, Param, Query, Req, UseGuards } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { AuthGuard, CurrentActor } from "../auth/auth.guard.js";
import type { Actor } from "../auth/auth.types.js";
import { requestMeta } from "../auth/request-meta.js";
import { parseInput } from "../problem.js";
import { realtimeEventsQuerySchema } from "./realtime.js";
import { RealtimeService } from "./realtime.service.js";

@Controller("v1/venues")
@UseGuards(AuthGuard)
export class RealtimeController {
  constructor(@Inject(RealtimeService) private readonly realtime: RealtimeService) {}

  @Get(":venueId/realtime/events")
  listEvents(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(realtimeEventsQuerySchema, query ?? {});
    return this.realtime.listEvents(actor, venueId, input, requestMeta(request));
  }

  @Get(":venueId/realtime/presence")
  getPresence(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.realtime.getPresence(actor, venueId, requestMeta(request));
  }
}
