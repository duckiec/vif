import { NextResponse } from "next/server";

const DEFAULT_API_URL = "http://127.0.0.1:3001";

function apiBaseUrl(): string {
  return process.env.VIF_API_URL ?? process.env.API_URL ?? DEFAULT_API_URL;
}

/** Streams the API's floor publication SSE events to a browser EventSource. */
export async function GET(
  request: Request,
  context: { params: Promise<{ venueId: string }> },
): Promise<Response> {
  const { venueId } = await context.params;
  const cookie = request.headers.get("cookie");
  const upstream = await fetch(
    `${apiBaseUrl()}/v1/venues/${encodeURIComponent(venueId)}/floors/events`,
    {
      method: "GET",
      headers: {
        accept: "text/event-stream",
        ...(cookie ? { cookie } : {}),
      },
      cache: "no-store",
      signal: request.signal,
    },
  );
  if (!upstream.ok) {
    const body = await upstream.arrayBuffer();
    return new NextResponse(body, {
      status: upstream.status,
      headers: {
        "content-type": upstream.headers.get("content-type") ?? "application/problem+json",
        "cache-control": "no-store",
      },
    });
  }
  return new Response(upstream.body, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
