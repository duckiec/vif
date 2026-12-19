import { Body, Controller, Get, Inject, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { inviteCreateSchema, membershipRoleUpdateSchema } from "@vif/domain";
import type { FastifyRequest } from "fastify";
import { parseInput } from "../problem.js";
import { AuthGuard, CurrentActor } from "./auth.guard.js";
import type { Actor } from "./auth.types.js";
import { requestMeta } from "./request-meta.js";
import { StaffService } from "./staff.service.js";
import { VenuesService } from "./venues.service.js";

@Controller("v1/tenants")
@UseGuards(AuthGuard)
export class TenantsController {
  constructor(
    @Inject(StaffService) private readonly staff: StaffService,
    @Inject(VenuesService) private readonly venues: VenuesService,
  ) {}

  @Get(":tenantId/venues")
  listVenues(
    @CurrentActor() actor: Actor,
    @Param("tenantId") tenantId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.venues.listVenues(actor, tenantId, requestMeta(request));
  }

  @Get(":tenantId/staff")
  listStaff(
    @CurrentActor() actor: Actor,
    @Param("tenantId") tenantId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.staff.listStaff(actor, tenantId, requestMeta(request));
  }

  @Post(":tenantId/invites")
  createInvite(
    @CurrentActor() actor: Actor,
    @Param("tenantId") tenantId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(inviteCreateSchema, body);
    return this.staff.createInvite(actor, tenantId, input, requestMeta(request));
  }

  @Patch(":tenantId/memberships/:membershipId")
  updateMembershipRole(
    @CurrentActor() actor: Actor,
    @Param("tenantId") tenantId: string,
    @Param("membershipId") membershipId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(membershipRoleUpdateSchema, body);
    return this.staff.updateRole(actor, tenantId, membershipId, input, requestMeta(request));
  }
}
