import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function POST(
  request: Request,
  context: { params: Promise<{ venueId: string; terminalId: string }> },
): Promise<NextResponse> {
  const { venueId, terminalId } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/venues/${encodeURIComponent(venueId)}/integrations/moneris/terminals/${encodeURIComponent(terminalId)}/health`,
    method: "POST",
    forwardCookie: true,
  });
}
