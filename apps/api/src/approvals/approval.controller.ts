import {
  Body,
  Controller,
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
import { ApprovalsService } from "./approval.service.js";
import { createApprovalSchema } from "./approvals.js";

@Controller("v1/venues")
@UseGuards(AuthGuard)
export class ApprovalsController {
  constructor(@Inject(ApprovalsService) private readonly approvals: ApprovalsService) {}

  @Post(":venueId/approvals")
  @HttpCode(HttpStatus.CREATED)
  createApproval(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(createApprovalSchema, body);
    return this.approvals.createApproval(actor, venueId, input, requestMeta(request));
  }
}
