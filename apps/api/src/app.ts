import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { AppModule } from "./app.module.js";

export async function createApp(): Promise<NestFastifyApplication> {
  const adapter = new FastifyAdapter({ logger: false });
  return NestFactory.create<NestFastifyApplication>(AppModule, adapter, {
    logger: ["error", "warn"],
  });
}
