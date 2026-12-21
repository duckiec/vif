import { Controller, Get, Inject, Param, Query, Res } from "@nestjs/common";
import type { FastifyReply } from "fastify";
import { parseInput } from "../problem.js";
import { publicExportQuerySchema } from "./guests.js";
import { GuestsService } from "./guests.service.js";

@Controller("v1/public/guests/exports")
export class PublicGuestExportsController {
  constructor(@Inject(GuestsService) private readonly guests: GuestsService) {}

  @Get(":token")
  async getExport(
    @Param("token") token: string,
    @Query() query: unknown,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const input = parseInput(publicExportQuerySchema, query ?? {});
    const result = await this.guests.getPublicExport(token, input);
    reply
      .header("content-type", result.contentType)
      .header("content-disposition", `attachment; filename="${result.filename}"`)
      .header("cache-control", "no-store")
      .header("x-export-expires-at", result.expiresAt)
      .send(result.content);
  }
}
