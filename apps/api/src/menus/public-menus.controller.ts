import { Controller, Get, Inject, Param, Query, Req } from "@nestjs/common";
import { SECURITY_RATE_LIMITS } from "@vif/domain/security";
import type { FastifyRequest } from "fastify";
import { ProblemException, parseInput } from "../problem.js";
import { PublicRateLimiterService } from "../reservations/public-rate-limit.service.js";
import { publicMenuQuerySchema } from "./menus.js";
import { MenusService } from "./menus.service.js";

@Controller("v1/public/venues")
export class PublicMenusController {
  constructor(
    @Inject(MenusService) private readonly menus: MenusService,
    @Inject(PublicRateLimiterService) private readonly rateLimiter: PublicRateLimiterService,
  ) {}

  @Get(":slug/menu")
  getPublicMenu(
    @Param("slug") slug: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    const ip = request.ip || "unknown";
    const result = this.rateLimiter.check(
      `public:menu:${ip}`,
      SECURITY_RATE_LIMITS.publicMenuPerMinute,
      60_000,
    );
    if (!result.allowed) {
      throw new ProblemException("rate_limited", {
        detail: "Too many requests. Try again shortly.",
        headers: { "retry-after": String(result.retryAfterSec) },
      });
    }
    const input = parseInput(publicMenuQuerySchema, query ?? {});
    return this.menus.getPublicMenu(slug, input);
  }
}
