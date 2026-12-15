import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, loadRootEnv } from "../../apps/api/dist/index.js";

let app;

beforeAll(async () => {
  loadRootEnv();
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
});

describe("GET /health (requires `pnpm dev:infra`)", () => {
  it("reports API, Postgres, and Redis status", async () => {
    const response = await app.inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");

    const body = response.json();
    expect(body.status).toBe("ok");
    expect(body.service).toBe("vif-api");
    expect(body.checks.database.status).toBe("up");
    expect(body.checks.redis.status).toBe("up");
    expect(typeof body.checks.database.latencyMs).toBe("number");
    expect(typeof body.checks.redis.latencyMs).toBe("number");
    expect(typeof body.timestamp).toBe("string");
    expect(typeof body.uptimeSeconds).toBe("number");
  });
});
