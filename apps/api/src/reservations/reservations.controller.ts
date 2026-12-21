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
  createReservationSchema,
  hostAvailabilityQuerySchema,
  metricsQuerySchema,
  noShowReservationSchema,
  reservationListQuerySchema,
  seatReservationSchema,
  updateReservationSchema,
  waitlistCreateSchema,
  waitlistListQuerySchema,
  waitlistSeatSchema,
} from "./reservations.js";
import { ReservationsService } from "./reservations.service.js";

@Controller("v1/venues")
@UseGuards(AuthGuard)
export class ReservationsController {
  constructor(@Inject(ReservationsService) private readonly reservations: ReservationsService) {}

  @Get(":venueId/availability")
  getAvailability(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(hostAvailabilityQuerySchema, query ?? {});
    return this.reservations.getHostAvailability(actor, venueId, input, requestMeta(request));
  }

  @Get(":venueId/reservations")
  getReservationBook(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(reservationListQuerySchema, query ?? {});
    return this.reservations.getReservationBook(actor, venueId, input, requestMeta(request));
  }

  @Get(":venueId/reservations/metrics")
  getMetrics(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(metricsQuerySchema, query ?? {});
    return this.reservations.getMetrics(actor, venueId, input, requestMeta(request));
  }

  @Post(":venueId/reservations/reminders/run")
  @HttpCode(HttpStatus.OK)
  runReminders(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Req() request: FastifyRequest,
  ) {
    return this.reservations.runReminders(actor, venueId, requestMeta(request));
  }

  @Post(":venueId/reservations")
  @HttpCode(HttpStatus.CREATED)
  createReservation(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(createReservationSchema, body);
    return this.reservations.createReservation(actor, venueId, input, requestMeta(request));
  }

  @Patch(":venueId/reservations/:id")
  updateReservation(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(updateReservationSchema, body);
    return this.reservations.updateReservation(actor, venueId, id, input, requestMeta(request));
  }

  @Post(":venueId/reservations/:id/seat")
  @HttpCode(HttpStatus.OK)
  seatReservation(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(seatReservationSchema, body ?? {});
    return this.reservations.seatReservation(actor, venueId, id, input, requestMeta(request));
  }

  @Post(":venueId/reservations/:id/no-show")
  @HttpCode(HttpStatus.OK)
  noShowReservation(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(noShowReservationSchema, body);
    return this.reservations.noShowReservation(actor, venueId, id, input, requestMeta(request));
  }

  @Get(":venueId/waitlist")
  listWaitlist(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(waitlistListQuerySchema, query ?? {});
    return this.reservations.listWaitlist(actor, venueId, input, requestMeta(request));
  }

  @Post(":venueId/waitlist")
  @HttpCode(HttpStatus.CREATED)
  createWaitlistEntry(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(waitlistCreateSchema, body);
    return this.reservations.createWaitlistEntry(actor, venueId, input, requestMeta(request));
  }

  @Post(":venueId/waitlist/:id/seat")
  @HttpCode(HttpStatus.OK)
  seatWaitlistEntry(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const input = parseInput(waitlistSeatSchema, body ?? {});
    return this.reservations.seatWaitlistEntry(actor, venueId, id, input, requestMeta(request));
  }

  @Post(":venueId/waitlist/:id/call")
  @HttpCode(HttpStatus.OK)
  callWaitlistEntry(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("id") id: string,
    @Req() request: FastifyRequest,
  ) {
    return this.reservations.callWaitlistEntry(actor, venueId, id, requestMeta(request));
  }
}
