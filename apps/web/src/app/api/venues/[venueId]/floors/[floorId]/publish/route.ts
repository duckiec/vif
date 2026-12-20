import type { NextResponse } from "next/server";
import { proxyFloorRequest } from "@/lib/floor-proxy";

export async function POST(
  request: Request,
  context: { params: Promise<{ venueId: string; floorId: string }> },
): Promise<NextResponse> {
  const { venueId, floorId } = await context.params;
  return proxyFloorRequest(request, { venueId, floorId, action: "publish" });
}
