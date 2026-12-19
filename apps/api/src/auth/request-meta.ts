import type { FastifyRequest } from "fastify";

export interface RequestMeta {
  ip: string | null;
  device: string | null;
  traceId: string;
}

export function requestMeta(request: FastifyRequest): RequestMeta {
  const deviceHeader = request.headers["user-agent"];
  const traceHeader = request.headers["x-trace-id"];
  return {
    ip: request.ip ?? null,
    device: typeof deviceHeader === "string" ? deviceHeader.slice(0, 240) : null,
    traceId: typeof traceHeader === "string" ? traceHeader.slice(0, 120) : request.id,
  };
}
