import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function GET(
  request: Request,
  context: { params: Promise<{ venueId: string; id: string }> },
): Promise<NextResponse> {
  const { venueId, id } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/venues/${encodeURIComponent(venueId)}/guests/${encodeURIComponent(id)}`,
    forwardCookie: true,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ venueId: string; id: string }> },
): Promise<NextResponse> {
  const { venueId, id } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/venues/${encodeURIComponent(venueId)}/guests/${encodeURIComponent(id)}`,
    method: "PATCH",
    body: true,
    forwardCookie: true,
  });
}
