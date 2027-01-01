import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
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
  anonymizeGuestSchema,
  createGuestSchema,
  duplicateQuerySchema,
  guestListQuerySchema,
  legalHoldSchema,
  mergeGuestSchema,
  setConsentSchema,
  updateGuestSchema,
} from "./guests.js";
import { GuestsService } from "./guests.service.js";

@Controller("v1/venues")
@UseGuards(AuthGuard)
export class GuestsController {
  constructor(@Inject(GuestsService) private readonly guests: GuestsService) {}

  @Get(":venueId/guests")
  listGuests(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(guestListQuerySchema, query ?? {});
    return this.guests.listGuests(actor, venueId, input, requestMeta(request));
  }

  @Get(":venueId/guests/duplicates")
  findDuplicates(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(duplicateQuerySchema, query ?? {});
    return this.guests.findDuplicates(actor, venueId, input, requestMeta(request));
  }

  @Get(":venueId/guests/:id")
  getGuest(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("id") id: string,
    @Req() request: FastifyRequest,
  ) {
    return this.guests.getGuest(actor, venueId, id, requestMeta(request));
  }

  @Post(":venueId/guests")
  @HttpCode(HttpStatus.CREATED)
  createGuest(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(createGuestSchema, body);
    return this.guests.createGuest(actor, venueId, input, requestMeta(request));
  }

  @Patch(":venueId/guests/:id")
  updateGuest(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(updateGuestSchema, body);
    return this.guests.updateGuest(actor, venueId, id, input, requestMeta(request));
  }

  @Post(":venueId/guests/:id/consent")
  @HttpCode(HttpStatus.OK)
  setConsent(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(setConsentSchema, body);
    return this.guests.setConsent(actor, venueId, id, input, requestMeta(request));
  }

  @Post(":venueId/guests/:id/merge")
  @HttpCode(HttpStatus.OK)
  mergeGuest(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(mergeGuestSchema, body);
    return this.guests.mergeGuest(actor, venueId, id, input, requestMeta(request));
  }

  @Post(":venueId/guests/:id/export")
  @HttpCode(HttpStatus.OK)
  exportGuest(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("id") id: string,
    @Req() request: FastifyRequest,
  ) {
    return this.guests.exportGuest(actor, venueId, id, requestMeta(request));
  }

  @Post(":venueId/guests/:id/legal-hold")
  @HttpCode(HttpStatus.OK)
  setLegalHold(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(legalHoldSchema, body);
    return this.guests.setLegalHold(actor, venueId, id, input, requestMeta(request));
  }

  @Post(":venueId/guests/:id/anonymize")
  @HttpCode(HttpStatus.OK)
  anonymizeGuest(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(anonymizeGuestSchema, body);
    return this.guests.anonymizeGuest(actor, venueId, id, input, requestMeta(request));
  }
}
