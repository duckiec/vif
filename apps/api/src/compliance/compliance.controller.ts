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
import { retentionRunSchema } from "./compliance.js";
import { ComplianceService } from "./compliance.service.js";

@Controller("v1/tenants/:tenantId/compliance")
@UseGuards(AuthGuard)
export class ComplianceController {
  constructor(@Inject(ComplianceService) private readonly compliance: ComplianceService) {}

  @Get()
  getStatus(
    @CurrentActor() actor: Actor,
    @Param("tenantId") tenantId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.compliance.getStatus(actor, tenantId, requestMeta(request));
  }

  @Post("retention/run")
  @HttpCode(HttpStatus.OK)
  runRetention(
    @CurrentActor() actor: Actor,
    @Param("tenantId") tenantId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(retentionRunSchema, body ?? {});
    return this.compliance.runRetention(actor, tenantId, input, requestMeta(request));
  }
}
