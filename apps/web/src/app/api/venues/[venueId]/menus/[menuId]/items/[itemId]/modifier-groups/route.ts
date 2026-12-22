import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function POST(
  request: Request,
  context: { params: Promise<{ venueId: string; menuId: string; itemId: string }> },
): Promise<NextResponse> {
  const { venueId, menuId, itemId } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(menuId)}/items/${encodeURIComponent(itemId)}/modifier-groups`,
    method: "POST",
    body: true,
    forwardCookie: true,
  });
}
