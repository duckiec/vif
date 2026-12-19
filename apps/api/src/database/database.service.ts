import { performance } from "node:perf_hooks";
import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { type AppContext, createPool, withAppTransaction } from "@vif/db";
import type { Pool, PoolClient, QueryResultRow } from "pg";
import { type DependencyCheck, elapsedSince, toErrorMessage } from "../common.js";
import { API_CONFIG } from "../config/config.module.js";
import type { ApiConfig } from "../env.js";

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  readonly pool: Pool;

  constructor(@Inject(API_CONFIG) config: ApiConfig) {
    this.pool = createPool(config.database);
    // Idle-client errors surface via health checks instead of crashing the process.
    this.pool.on("error", () => {});
  }

  async ping(): Promise<DependencyCheck> {
    const startedAt = performance.now();
    try {
      await this.pool.query("select 1");
      return { status: "up", latencyMs: elapsedSince(startedAt) };
    } catch (error) {
      return { status: "down", latencyMs: elapsedSince(startedAt), error: toErrorMessage(error) };
    }
  }

  /** Runs a callback inside a transaction as the RLS-enforced `vif_app` role. */
  withAppContext<T>(context: AppContext, callback: (client: PoolClient) => Promise<T>): Promise<T> {
    return withAppTransaction(this.pool, context, callback);
  }

  async query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values: unknown[] = [],
  ): Promise<T[]> {
    const result = await this.pool.query<T>(text, values);
    return result.rows;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
