import { Controller, Get, Inject, Res } from "@nestjs/common";
import type { FastifyReply } from "fastify";
import { MetaService } from "./meta.service.js";
import { OpenApiService } from "./openapi.service.js";
import { renderOpenApiDocsHtml } from "./openapi-docs.js";

@Controller("v1/meta")
export class MetaController {
  constructor(@Inject(MetaService) private readonly meta: MetaService) {}

  @Get()
  getMeta(@Res({ passthrough: true }) reply: FastifyReply) {
    reply.header("cache-control", "no-store");
    return this.meta.getMeta();
  }
}

@Controller()
export class OpenApiController {
  constructor(@Inject(OpenApiService) private readonly openApi: OpenApiService) {}

  @Get("openapi.json")
  getOpenApi(@Res({ passthrough: true }) reply: FastifyReply) {
    reply.header("cache-control", "no-store");
    return this.openApi.getDocument();
  }

  @Get("docs")
  getDocs(@Res() reply: FastifyReply) {
    reply.header("cache-control", "no-store");
    reply.type("text/html; charset=utf-8");
    return reply.send(renderOpenApiDocsHtml(this.openApi.getDocument()));
  }
}
