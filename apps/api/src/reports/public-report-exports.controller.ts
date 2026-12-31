import { Controller, Get, Inject, Param, Res } from "@nestjs/common";
import type { FastifyReply } from "fastify";
import { ReportsV2Service } from "./reports-v2.service.js";

/**
 * Public signed CSV export download (DESIGN 9.15, BR-RP-07). The HMAC token
 * carries tenant, venue, report, filters, and a 15-minute expiry; no session
 * cookie is required and invalid/expired links return the same generic 404.
 */
@Controller("v1/reports/exports")
export class PublicReportExportsController {
  constructor(@Inject(ReportsV2Service) private readonly reportsV2: ReportsV2Service) {}

  @Get(":token")
  async download(@Param("token") token: string, @Res() reply: FastifyReply): Promise<void> {
    const result = await this.reportsV2.downloadExport(token);
    reply
      .header("content-type", "text/csv; charset=utf-8")
      .header("content-disposition", `attachment; filename="${result.filename}"`)
      .header("cache-control", "no-store")
      .header("x-export-expires-at", result.expiresAt)
      .send(result.content);
  }
}
