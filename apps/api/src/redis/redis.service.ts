import { performance } from "node:perf_hooks";
import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { Redis } from "ioredis";
import { type DependencyCheck, elapsedSince, toErrorMessage } from "../common.js";
import { API_CONFIG } from "../config/config.module.js";
import type { ApiConfig } from "../env.js";

@Injectable()
export class RedisService implements OnApplicationShutdown {
  private readonly client: Redis;

  constructor(@Inject(API_CONFIG) config: ApiConfig) {
    this.client = new Redis(config.redisUrl, {
      lazyConnect: true,
      connectTimeout: 2_000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      retryStrategy: (times) => (times > 1 ? null : 200),
    });
    // Connection failures surface via ping(); avoid unhandled error events.
    this.client.on("error", () => {});
  }

  async ping(): Promise<DependencyCheck> {
    const startedAt = performance.now();
    try {
      if (this.client.status === "wait" || this.client.status === "end") {
        await this.client.connect();
      }
      await this.client.ping();
      return { status: "up", latencyMs: elapsedSince(startedAt) };
    } catch (error) {
      return { status: "down", latencyMs: elapsedSince(startedAt), error: toErrorMessage(error) };
    }
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.client.status === "wait" || this.client.status === "end") {
      this.client.disconnect();
      return;
    }
    try {
      await this.client.quit();
    } catch {
      this.client.disconnect();
    }
  }
}
