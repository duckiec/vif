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
  Res,
  UseGuards,
} from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import { AuthGuard, CurrentActor } from "../auth/auth.guard.js";
import type { Actor } from "../auth/auth.types.js";
import { requestMeta } from "../auth/request-meta.js";
import { parseInput } from "../problem.js";
import { hubHeartbeatSchema } from "./observability.js";
import { ObservabilityService } from "./observability.service.js";

@Controller("v1/venues/:venueId/observability")
@UseGuards(AuthGuard)
export class OperationsController {
  constructor(@Inject(ObservabilityService) private readonly observability: ObservabilityService) {}

  @Get("overview")
  overview(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.observability.getOverview(actor, venueId, requestMeta(request));
  }

  @Get("diagnostics")
  diagnostics(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.observability.getDiagnostics(actor, venueId, requestMeta(request));
  }

  @Get("log-bundle")
  async logBundle(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const safeVenue = venueId.replace(/[^A-Za-z0-9_-]/g, "_");
    reply.header("cache-control", "no-store");
    reply.header(
      "content-disposition",
      `attachment; filename="vif-log-bundle-${safeVenue}-${Date.now()}.json"`,
    );
    return this.observability.getLogBundle(actor, venueId, requestMeta(request));
  }

  @Post("alerts/evaluate")
  @HttpCode(HttpStatus.OK)
  evaluateAlerts(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.observability.evaluateAlerts(actor, venueId, requestMeta(request));
  }
}

@Controller("v1/venues/:venueId/hub")
@UseGuards(AuthGuard)
export class HubHeartbeatController {
  constructor(@Inject(ObservabilityService) private readonly observability: ObservabilityService) {}

  @Post("heartbeat")
  @HttpCode(HttpStatus.OK)
  heartbeat(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(hubHeartbeatSchema, body ?? {});
    return this.observability.recordHubHeartbeat(actor, venueId, input, requestMeta(request));
  }
}

@Controller("v1/public/status")
export class PublicStatusController {
  constructor(@Inject(ObservabilityService) private readonly observability: ObservabilityService) {}

  @Get()
  async status(@Res({ passthrough: true }) reply: FastifyReply) {
    reply.header("cache-control", "no-store");
    return this.observability.getPublicStatus();
  }
}
