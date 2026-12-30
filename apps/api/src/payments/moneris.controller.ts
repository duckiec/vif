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
import {
  monerisConnectSchema,
  monerisRetrySchema,
  monerisSyncSchema,
  monerisTerminalPairSchema,
} from "./payments.js";
import { PaymentsService } from "./payments.service.js";

@Controller("v1/venues/:venueId/integrations/moneris")
@UseGuards(AuthGuard)
export class MonerisController {
  constructor(@Inject(PaymentsService) private readonly payments: PaymentsService) {}

  @Post("connect")
  @HttpCode(HttpStatus.OK)
  connect(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(monerisConnectSchema, body ?? {});
    return this.payments.connect(actor, venueId, input, requestMeta(request));
  }

  @Post("disconnect")
  @HttpCode(HttpStatus.OK)
  disconnect(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.payments.disconnect(actor, venueId, requestMeta(request));
  }

  @Get("status")
  status(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.payments.status(actor, venueId, requestMeta(request));
  }

  @Post("terminals")
  @HttpCode(HttpStatus.OK)
  pairTerminal(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(monerisTerminalPairSchema, body ?? {});
    return this.payments.pairTerminal(actor, venueId, input, requestMeta(request));
  }

  @Delete("terminals/:terminalId")
  @HttpCode(HttpStatus.OK)
  unpairTerminal(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("terminalId") terminalId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.payments.unpairTerminal(actor, venueId, terminalId, requestMeta(request));
  }

  @Post("terminals/:terminalId/health")
  @HttpCode(HttpStatus.OK)
  checkTerminalHealth(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("terminalId") terminalId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.payments.checkTerminalHealth(actor, venueId, terminalId, requestMeta(request));
  }

  @Post("sync")
  @HttpCode(HttpStatus.OK)
  sync(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(monerisSyncSchema, body ?? {});
    return this.payments.sync(actor, venueId, input, requestMeta(request));
  }

  @Post("retry")
  @HttpCode(HttpStatus.OK)
  retry(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(monerisRetrySchema, body ?? {});
    return this.payments.retry(actor, venueId, input, requestMeta(request));
  }
}
