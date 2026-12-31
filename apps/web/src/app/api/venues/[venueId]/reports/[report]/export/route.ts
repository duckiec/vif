import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function POST(
  request: Request,
  context: { params: Promise<{ venueId: string; report: string }> },
): Promise<NextResponse> {
  const { venueId, report } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/venues/${encodeURIComponent(venueId)}/reports/${encodeURIComponent(report)}/export`,
    method: "POST",
    body: true,
    forwardCookie: true,
  });
}
