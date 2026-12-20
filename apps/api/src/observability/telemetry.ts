import { type Attributes, type Span, SpanKind, type Tracer } from "@opentelemetry/api";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  BatchSpanProcessor,
  SimpleSpanProcessor,
  type SpanExporter,
  TracerProvider,
} from "@opentelemetry/sdk-trace";
import type { ObservabilityConfig } from "../env.js";

export interface Telemetry {
  /** Starts a server span for a request; trace ids are always valid. */
  startSpan(name: string, attributes: Attributes): Span;
  forceFlush(): Promise<void>;
  shutdown(): Promise<void>;
}

const dropExporter = {
  export(_spans: unknown[], callback: (result: { code: number }) => void): void {
    callback({ code: 0 });
  },
  async shutdown(): Promise<void> {},
  async forceFlush(): Promise<void> {},
} as unknown as SpanExporter;

export function tracesEndpoint(endpoint: string): string {
  const trimmed = endpoint.replace(/\/+$/, "");
  return trimmed.endsWith("/v1/traces") ? trimmed : `${trimmed}/v1/traces`;
}

/**
 * Creates the OpenTelemetry tracer provider for the API. Without
 * OTEL_EXPORTER_OTLP_ENDPOINT spans are dropped but trace ids stay valid for
 * correlation; with an endpoint, batches export over OTLP/HTTP to /v1/traces.
 */
export function createTelemetry(config: ObservabilityConfig): Telemetry {
  const resource = resourceFromAttributes({
    "service.name": config.serviceName,
    "service.version": config.release,
    "deployment.environment.name": config.environment,
  });

  const processor = config.otelEndpoint
    ? new BatchSpanProcessor({
        exporter: new OTLPTraceExporter({
          url: tracesEndpoint(config.otelEndpoint),
          timeoutMillis: 5_000,
        }),
        scheduledDelayMillis: 2_000,
        exportTimeoutMillis: 5_000,
        maxExportBatchSize: 64,
      })
    : new SimpleSpanProcessor({ exporter: dropExporter });

  const provider = new TracerProvider({ resource, spanProcessors: [processor] });
  const tracer: Tracer = provider.getTracer("vif-api", config.release);
  return {
    startSpan(name: string, attributes: Attributes): Span {
      return tracer.startSpan(name, { kind: SpanKind.SERVER, attributes });
    },
    forceFlush: () => provider.forceFlush(),
    shutdown: () => provider.shutdown(),
  };
}
