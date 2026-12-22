import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ venueId: string; menuId: string; itemId: string }> },
): Promise<NextResponse> {
  const { venueId, menuId, itemId } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(menuId)}/items/${encodeURIComponent(itemId)}`,
    method: "PATCH",
    body: true,
    forwardCookie: true,
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ venueId: string; menuId: string; itemId: string }> },
): Promise<NextResponse> {
  const { venueId, menuId, itemId } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(menuId)}/items/${encodeURIComponent(itemId)}`,
    method: "DELETE",
    forwardCookie: true,
  });
}
