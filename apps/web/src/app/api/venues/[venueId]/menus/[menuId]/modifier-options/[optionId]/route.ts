import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ venueId: string; menuId: string; optionId: string }> },
): Promise<NextResponse> {
  const { venueId, menuId, optionId } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(menuId)}/modifier-options/${encodeURIComponent(optionId)}`,
    method: "PATCH",
    body: true,
    forwardCookie: true,
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ venueId: string; menuId: string; optionId: string }> },
): Promise<NextResponse> {
  const { venueId, menuId, optionId } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(menuId)}/modifier-options/${encodeURIComponent(optionId)}`,
    method: "DELETE",
    forwardCookie: true,
  });
}
