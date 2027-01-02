import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * STEP-042 OpenAPI export (`pnpm api:generate`).
 *
 * Boots the compiled Nest/Fastify app (without listening), reads the generated
 * OpenAPI document from OpenApiService, and writes docs/openapi.json. The
 * document is also served live at GET /openapi.json.
 */

const root = fileURLToPath(new URL("..", import.meta.url));
process.env.NODE_ENV = process.env.NODE_ENV ?? "test";
process.env.LOG_LEVEL = "silent";

let createApp;
let OpenApiService;
try {
  ({ createApp } = await import(pathToFileURL(join(root, "apps/api/dist/index.js")).href));
  ({ OpenApiService } = await import(
    pathToFileURL(join(root, "apps/api/dist/meta/openapi.service.js")).href
  ));
} catch {
  console.error("[openapi] build the API first (pnpm build).");
  process.exit(2);
}

const app = await createApp({ logDestination: { write() {} } });
try {
  const document = app.get(OpenApiService).getDocument();
  const outputPath = join(root, "docs/openapi.json");
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`, "utf8");
  const paths = Object.keys(document.paths ?? {});
  const operationCount = Object.values(document.paths ?? {}).reduce(
    (sum, pathItem) =>
      sum +
      Object.keys(pathItem ?? {}).filter((key) =>
        ["get", "post", "put", "patch", "delete", "options", "head"].includes(key),
      ).length,
    0,
  );
  console.log(
    JSON.stringify(
      {
        scenario: "openapi-generate",
        output: "docs/openapi.json",
        paths: paths.length,
        operations: operationCount,
        version: document.info?.version ?? null,
      },
      null,
      2,
    ),
  );
} finally {
  await app.close().catch(() => undefined);
  // Ensure pooled/lazy clients do not keep the generator process alive.
  process.exit(0);
}
