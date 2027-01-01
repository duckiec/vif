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
import { trainingResetSchema } from "./training.js";
import { TrainingService } from "./training.service.js";

@Controller("v1/venues/:venueId/training")
@UseGuards(AuthGuard)
export class TrainingController {
  constructor(@Inject(TrainingService) private readonly training: TrainingService) {}

  @Get()
  getStatus(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.training.getStatus(actor, venueId, requestMeta(request));
  }

  @Post("reset")
  @HttpCode(HttpStatus.OK)
  reset(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    parseInput(trainingResetSchema, body ?? {});
    return this.training.reset(actor, venueId, requestMeta(request));
  }
}
