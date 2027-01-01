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
} from "@nestjs/common";
import { SECURITY_RATE_LIMITS } from "@vif/domain/security";
import type { FastifyRequest } from "fastify";
import { requestMeta } from "../auth/request-meta.js";
import { ProblemException, parseInput } from "../problem.js";
import { PublicRateLimiterService } from "./public-rate-limit.service.js";
import {
  publicAvailabilityQuerySchema,
  publicCancelSchema,
  publicCreateReservationSchema,
  publicManageQuerySchema,
} from "./reservations.js";
import { ReservationsService } from "./reservations.service.js";

@Controller("v1/public/venues")
export class PublicReservationsController {
  constructor(
    @Inject(ReservationsService) private readonly reservations: ReservationsService,
    @Inject(PublicRateLimiterService) private readonly rateLimiter: PublicRateLimiterService,
  ) {}

  private enforceRateLimit(request: FastifyRequest, scope: string, limit: number): void {
    const ip = request.ip || "unknown";
    const result = this.rateLimiter.check(`public:${scope}:${ip}`, limit, 60_000);
    if (!result.allowed) {
      throw new ProblemException("rate_limited", {
        detail: "Too many requests. Try again shortly.",
        headers: { "retry-after": String(result.retryAfterSec) },
      });
    }
  }

  @Get(":slug")
  getVenueProfile(@Param("slug") slug: string, @Req() request: FastifyRequest) {
    this.enforceRateLimit(request, "profile", SECURITY_RATE_LIMITS.publicVenueProfilePerMinute);
    return this.reservations.getPublicVenueProfile(slug);
  }

  @Get(":slug/availability")
  getAvailability(
    @Param("slug") slug: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    this.enforceRateLimit(
      request,
      "availability",
      SECURITY_RATE_LIMITS.publicAvailabilityPerMinute,
    );
    const input = parseInput(publicAvailabilityQuerySchema, query ?? {});
    return this.reservations.getPublicAvailability(slug, input);
  }

  @Post(":slug/reservations")
  @HttpCode(HttpStatus.CREATED)
  createReservation(
    @Param("slug") slug: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    this.enforceRateLimit(request, "create", SECURITY_RATE_LIMITS.publicBookingCreatePerMinute);
    const input = parseInput(publicCreateReservationSchema, body);
    return this.reservations.createPublicReservation(slug, input, requestMeta(request));
  }

  @Get(":slug/reservations/:code")
  getReservation(
    @Param("slug") slug: string,
    @Param("code") code: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    this.enforceRateLimit(request, "manage", SECURITY_RATE_LIMITS.publicBookingManagePerMinute);
    const input = parseInput(publicManageQuerySchema, query ?? {});
    return this.reservations.getPublicReservation(slug, code, input.token);
  }

  @Post(":slug/reservations/:code/cancel")
  @HttpCode(HttpStatus.OK)
  cancelReservation(
    @Param("slug") slug: string,
    @Param("code") code: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    this.enforceRateLimit(request, "cancel", SECURITY_RATE_LIMITS.publicBookingCancelPerMinute);
    const input = parseInput(publicCancelSchema, body);
    return this.reservations.cancelPublicReservation(slug, code, input.token, requestMeta(request));
  }
}
