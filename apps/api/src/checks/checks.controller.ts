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
  Put,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { AuthGuard, CurrentActor } from "../auth/auth.guard.js";
import type { Actor } from "../auth/auth.types.js";
import { requestMeta } from "../auth/request-meta.js";
import { parseInput } from "../problem.js";
import {
  applyCompSchema,
  applyDiscountSchema,
  reopenCheckSchema,
  splitConfigSchema,
  voidCheckItemSchema,
} from "./checks.js";
import { ChecksService } from "./checks.service.js";

@Controller("v1/venues/:venueId/checks")
@UseGuards(AuthGuard)
export class ChecksController {
  constructor(@Inject(ChecksService) private readonly checks: ChecksService) {}

  @Get(":checkId")
  getCheck(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("checkId") checkId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.checks.getCheck(actor, venueId, checkId, requestMeta(request));
  }

  @Post(":checkId/items/:itemId/void")
  @HttpCode(HttpStatus.OK)
  voidItem(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("checkId") checkId: string,
    @Param("itemId") itemId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(voidCheckItemSchema, body);
    return this.checks.voidCheckItem(actor, venueId, checkId, itemId, input, requestMeta(request));
  }

  @Post(":checkId/discounts")
  @HttpCode(HttpStatus.OK)
  applyDiscount(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("checkId") checkId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(applyDiscountSchema, body);
    return this.checks.applyDiscount(actor, venueId, checkId, input, requestMeta(request));
  }

  @Post(":checkId/comps")
  @HttpCode(HttpStatus.OK)
  applyComp(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("checkId") checkId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(applyCompSchema, body);
    return this.checks.applyComp(actor, venueId, checkId, input, requestMeta(request));
  }

  @Post(":checkId/splits/preview")
  @HttpCode(HttpStatus.OK)
  previewSplits(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("checkId") checkId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(splitConfigSchema, body);
    return this.checks.previewSplits(actor, venueId, checkId, input, requestMeta(request));
  }

  @Put(":checkId/splits")
  @HttpCode(HttpStatus.OK)
  saveSplits(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("checkId") checkId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(splitConfigSchema, body);
    return this.checks.saveSplits(actor, venueId, checkId, input, requestMeta(request));
  }

  @Delete(":checkId/splits")
  @HttpCode(HttpStatus.OK)
  clearSplits(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("checkId") checkId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.checks.clearSplits(actor, venueId, checkId, requestMeta(request));
  }

  @Post(":checkId/close")
  @HttpCode(HttpStatus.OK)
  closeCheck(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("checkId") checkId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.checks.closeCheck(actor, venueId, checkId, requestMeta(request));
  }

  @Post(":checkId/reopen")
  @HttpCode(HttpStatus.OK)
  reopenCheck(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("checkId") checkId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(reopenCheckSchema, body);
    return this.checks.reopenCheck(actor, venueId, checkId, input, requestMeta(request));
  }
}
