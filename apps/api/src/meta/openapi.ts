import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { VIF_API_VERSION } from "./meta.service.js";
import { OpenApiService } from "./openapi.service.js";

/**
 * Builds the OpenAPI 3 document from the Nest controllers and stores it for
 * `GET /openapi.json` and the self-contained `GET /docs` reference page.
 */
export function registerOpenApi(app: NestFastifyApplication): void {
  const config = new DocumentBuilder()
    .setTitle("Vif API")
    .setDescription(
      "Vif Restaurant OS API. Runtime discovery is available at /v1/meta; health probes at /health, /healthz, and /readyz.",
    )
    .setVersion(VIF_API_VERSION)
    .addBearerAuth({ type: "http", scheme: "bearer", bearerFormat: "JWT" }, "bearerAuth")
    .build();
  const document = SwaggerModule.createDocument(app, config);
  app.get(OpenApiService).setDocument(document as unknown as Record<string, unknown>);
}
