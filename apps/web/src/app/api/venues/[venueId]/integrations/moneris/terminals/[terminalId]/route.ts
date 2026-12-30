import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ venueId: string; terminalId: string }> },
): Promise<NextResponse> {
  const { venueId, terminalId } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/venues/${encodeURIComponent(venueId)}/integrations/moneris/terminals/${encodeURIComponent(terminalId)}`,
    method: "DELETE",
    forwardCookie: true,
  });
}
