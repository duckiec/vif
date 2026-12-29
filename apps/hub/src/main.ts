import { loadHubEnv, resolveHubConfig } from "./config.js";
import { createHub } from "./server.js";

async function main(): Promise<void> {
  loadHubEnv(process.env);
  const config = resolveHubConfig(process.env);
  const hub = await createHub({ config });
  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    hub.logger.info({ signal }, "[hub] shutting down");
    void hub
      .close()
      .catch((error: unknown) => {
        hub.logger.error(
          { err: error instanceof Error ? error.message : String(error) },
          "[hub] shutdown failed",
        );
      })
      .finally(() => {
        process.exit(0);
      });
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  await hub.app.listen({ port: config.port, host: config.host });
  hub.logger.info(
    { host: config.host, port: config.port, health: `http://localhost:${config.port}/health` },
    "[hub] listening",
  );
  await hub.startWorkers();
}

main().catch((error: unknown) => {
  console.error(`[hub] startup failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
