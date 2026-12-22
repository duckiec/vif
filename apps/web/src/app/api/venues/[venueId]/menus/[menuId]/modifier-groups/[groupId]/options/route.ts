import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function POST(
  request: Request,
  context: { params: Promise<{ venueId: string; menuId: string; groupId: string }> },
): Promise<NextResponse> {
  const { venueId, menuId, groupId } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(menuId)}/modifier-groups/${encodeURIComponent(groupId)}/options`,
    method: "POST",
    body: true,
    forwardCookie: true,
  });
}
