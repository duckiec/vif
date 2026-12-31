import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { PublicReportExportsController } from "./public-report-exports.controller.js";
import { ReportsController } from "./reports.controller.js";
import { ReportsService } from "./reports.service.js";
import { ReportsV2Service } from "./reports-v2.service.js";

@Module({
  imports: [AuthModule],
  controllers: [ReportsController, PublicReportExportsController],
  providers: [ReportsService, ReportsV2Service],
})
export class ReportsModule {}
