import { Body, Controller, Get, Inject, Param, Patch, Query, Req, UseGuards } from "@nestjs/common";
import { auditQuerySchema, venueUpdateSchema } from "@vif/domain";
import type { FastifyRequest } from "fastify";
import { parseInput } from "../problem.js";
import { AuthGuard, CurrentActor } from "./auth.guard.js";
import type { Actor } from "./auth.types.js";
import { requestMeta } from "./request-meta.js";
import { VenuesService } from "./venues.service.js";

@Controller("v1/venues")
@UseGuards(AuthGuard)
export class VenuesController {
  constructor(@Inject(VenuesService) private readonly venues: VenuesService) {}

  @Get(":venueId")
  getVenue(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.venues.getVenue(actor, venueId, requestMeta(request));
  }

  @Patch(":venueId")
  updateVenue(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(venueUpdateSchema, body);
    return this.venues.updateVenue(actor, venueId, input, requestMeta(request));
  }

  @Get(":venueId/audit")
  listAudit(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(auditQuerySchema, query);
    return this.venues.listAudit(actor, venueId, input.limit, requestMeta(request));
  }
}
