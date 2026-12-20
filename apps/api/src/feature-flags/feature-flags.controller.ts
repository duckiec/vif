import { Controller, Get, Inject, Param, Req, UseGuards } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { AuthGuard, CurrentActor } from "../auth/auth.guard.js";
import type { Actor } from "../auth/auth.types.js";
import { PolicyService } from "../auth/policy.service.js";
import { requestMeta } from "../auth/request-meta.js";
import { FeatureFlagsService } from "./feature-flags.service.js";

@Controller("v1/venues")
@UseGuards(AuthGuard)
export class FeatureFlagsController {
  constructor(
    @Inject(FeatureFlagsService) private readonly flags: FeatureFlagsService,
    @Inject(PolicyService) private readonly policies: PolicyService,
  ) {}

  @Get(":venueId/feature-flags")
  async list(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    await this.policies.assertVenueAccess(actor, venueId, requestMeta(request));
    const flags = await this.flags.evaluate(actor.tenantId, venueId);
    return { venueId, flags };
  }
}
