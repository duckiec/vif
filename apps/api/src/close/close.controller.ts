import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { AuthGuard, CurrentActor } from "../auth/auth.guard.js";
import type { Actor } from "../auth/auth.types.js";
import { requestMeta } from "../auth/request-meta.js";
import { parseInput } from "../problem.js";
import {
  closeCreateSchema,
  closeQuerySchema,
  closeReopenSchema,
  quickBooksConnectSchema,
} from "./close.js";
import { CloseService } from "./close.service.js";

@Controller("v1/venues/:venueId")
@UseGuards(AuthGuard)
export class CloseController {
  constructor(@Inject(CloseService) private readonly close: CloseService) {}

  @Get("close")
  getState(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(closeQuerySchema, query ?? {});
    return this.close.getState(actor, venueId, input, requestMeta(request));
  }

  @Post("close")
  @HttpCode(HttpStatus.OK)
  closeDay(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(closeCreateSchema, body ?? {});
    return this.close.closeDay(actor, venueId, input, requestMeta(request));
  }

  @Post("close/reopen")
  @HttpCode(HttpStatus.OK)
  reopenDay(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(closeReopenSchema, body ?? {});
    return this.close.reopenDay(actor, venueId, input, requestMeta(request));
  }

  @Post("close/:closeId/export")
  @HttpCode(HttpStatus.OK)
  exportClose(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("closeId") closeId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.close.exportClose(actor, venueId, closeId, requestMeta(request));
  }

  @Get("integrations/quickbooks/status")
  quickBooksStatus(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.close.quickBooksStatus(actor, venueId, requestMeta(request));
  }

  @Post("integrations/quickbooks/connect")
  @HttpCode(HttpStatus.OK)
  connectQuickBooks(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(quickBooksConnectSchema, body ?? {});
    return this.close.connectQuickBooks(actor, venueId, input, requestMeta(request));
  }

  @Post("integrations/quickbooks/disconnect")
  @HttpCode(HttpStatus.OK)
  disconnectQuickBooks(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.close.disconnectQuickBooks(actor, venueId, requestMeta(request));
  }
}
