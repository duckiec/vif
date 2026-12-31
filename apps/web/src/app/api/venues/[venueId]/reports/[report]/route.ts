import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function GET(
  request: Request,
  context: { params: Promise<{ venueId: string; report: string }> },
): Promise<NextResponse> {
  const { venueId, report } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/venues/${encodeURIComponent(venueId)}/reports/${encodeURIComponent(report)}`,
    forwardSearch: true,
    forwardCookie: true,
  });
}
