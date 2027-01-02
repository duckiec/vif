import { Module } from "@nestjs/common";
import { MetaController, OpenApiController } from "./meta.controller.js";
import { MetaService } from "./meta.service.js";
import { OpenApiService } from "./openapi.service.js";

@Module({
  controllers: [MetaController, OpenApiController],
  providers: [MetaService, OpenApiService],
  exports: [OpenApiService],
})
export class MetaModule {}
