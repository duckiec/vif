import { Controller, Get, Inject, Param, Query, Req, Res, UseGuards } from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import { AuthGuard, CurrentActor } from "../auth/auth.guard.js";
import type { Actor } from "../auth/auth.types.js";
import { requestMeta } from "../auth/request-meta.js";
import { parseInput } from "../problem.js";
import { isReportCsvResult, reportSummaryQuerySchema } from "./reports.js";
import { ReportsService } from "./reports.service.js";

@Controller("v1/venues")
@UseGuards(AuthGuard)
export class ReportsController {
  constructor(@Inject(ReportsService) private readonly reports: ReportsService) {}

  @Get(":venueId/reports/summary")
  async getSummary(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parseInput(reportSummaryQuerySchema, query ?? {});
    const result = await this.reports.getSummary(actor, venueId, input, requestMeta(request));
    if (isReportCsvResult(result)) {
      reply
        .header("content-type", "text/csv; charset=utf-8")
        .header("content-disposition", `attachment; filename="${result.filename}"`)
        .header("cache-control", "no-store");
      return result.content;
    }
    return result;
  }
}
