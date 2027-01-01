import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function POST(
  request: Request,
  context: { params: Promise<{ venueId: string; closeId: string }> },
): Promise<NextResponse> {
  const { venueId, closeId } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/venues/${encodeURIComponent(venueId)}/close/${encodeURIComponent(closeId)}/export`,
    method: "POST",
    forwardCookie: true,
  });
}
