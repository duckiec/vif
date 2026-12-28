import {
  Body,
  Controller,
  Delete,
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
import { mark86Schema, restore86Schema } from "./board86.js";
import { Board86Service } from "./board86.service.js";

@Controller("v1/venues/:venueId/86")
@UseGuards(AuthGuard)
export class Board86Controller {
  constructor(@Inject(Board86Service) private readonly board: Board86Service) {}

  @Get()
  getBoard(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.board.getBoard(actor, venueId, requestMeta(request));
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  markItem(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(mark86Schema, body);
    return this.board.mark86(actor, venueId, input, requestMeta(request));
  }

  @Delete(":id")
  @HttpCode(HttpStatus.OK)
  restoreItem(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(restore86Schema, body ?? {});
    return this.board.restore86(actor, venueId, id, input, requestMeta(request));
  }

  @Post(":id/retry")
  @HttpCode(HttpStatus.OK)
  retryPropagation(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("id") id: string,
    @Req() request: FastifyRequest,
  ) {
    return this.board.retry86(actor, venueId, id, requestMeta(request));
  }
}
