import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function GET(
  request: Request,
  context: { params: Promise<{ venueId: string; menuId: string }> },
): Promise<NextResponse> {
  const { venueId, menuId } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(menuId)}`,
    forwardCookie: true,
  });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ venueId: string; menuId: string }> },
): Promise<NextResponse> {
  const { venueId, menuId } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/venues/${encodeURIComponent(venueId)}/menus/${encodeURIComponent(menuId)}`,
    method: "PUT",
    body: true,
    forwardCookie: true,
  });
}
