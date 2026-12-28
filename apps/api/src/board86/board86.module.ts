import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { Board86Controller } from "./board86.controller.js";
import { Board86Service } from "./board86.service.js";
import { PosSandboxService } from "./pos-sandbox.service.js";

@Module({
  imports: [AuthModule],
  controllers: [Board86Controller],
  providers: [Board86Service, PosSandboxService],
  exports: [Board86Service],
})
export class Board86Module {}
