import { Global, Module } from "@nestjs/common";
import { type ApiConfig, resolveApiConfig } from "../env.js";

export const API_CONFIG = Symbol("VIF_API_CONFIG");

@Global()
@Module({
  providers: [{ provide: API_CONFIG, useFactory: (): ApiConfig => resolveApiConfig() }],
  exports: [API_CONFIG],
})
export class ConfigModule {}
