import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function POST(
  request: Request,
  context: { params: Promise<{ venueId: string }> },
): Promise<NextResponse> {
  const { venueId } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/venues/${encodeURIComponent(venueId)}/integrations/notifications/disconnect`,
    method: "POST",
    body: true,
    forwardCookie: true,
  });
}
