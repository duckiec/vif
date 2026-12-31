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
  Res,
  UseGuards,
} from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import { AuthGuard, CurrentActor } from "../auth/auth.guard.js";
import type { Actor } from "../auth/auth.types.js";
import { requestMeta } from "../auth/request-meta.js";
import { ProblemException, parseInput } from "../problem.js";
import { isReportId, type ReportId } from "./report-documents.js";
import {
  isReportCsvResult,
  reportExportSchema,
  reportQuerySchema,
  reportSummaryQuerySchema,
} from "./reports.js";
import { ReportsService } from "./reports.service.js";
import { ReportsV2Service } from "./reports-v2.service.js";

function parseReportId(value: string): ReportId {
  if (!isReportId(value)) {
    throw new ProblemException("not_found", { detail: "Report not found." });
  }
  return value;
}

@Controller("v1/venues")
@UseGuards(AuthGuard)
export class ReportsController {
  constructor(
    @Inject(ReportsService) private readonly reports: ReportsService,
    @Inject(ReportsV2Service) private readonly reportsV2: ReportsV2Service,
  ) {}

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

  @Get(":venueId/reports/:report")
  async getReport(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("report") report: string,
    @Query() query: unknown,
    @Req() request: FastifyRequest,
  ) {
    const reportId = parseReportId(report);
    const input = parseInput(reportQuerySchema, query ?? {});
    return this.reportsV2.getReport(actor, venueId, reportId, input, requestMeta(request));
  }

  @Post(":venueId/reports/:report/export")
  @HttpCode(HttpStatus.OK)
  async createExport(
    @CurrentActor() actor: Actor,
    @Param("venueId") venueId: string,
    @Param("report") report: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const reportId = parseReportId(report);
    const input = parseInput(reportExportSchema, body ?? {});
    return this.reportsV2.createExport(actor, venueId, reportId, input, requestMeta(request));
  }
}
