import type { NextResponse } from "next/server";
import { proxyFloorRequest } from "@/lib/floor-proxy";

export async function GET(
  request: Request,
  context: { params: Promise<{ venueId: string }> },
): Promise<NextResponse> {
  const { venueId } = await context.params;
  return proxyFloorRequest(request, { venueId });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ venueId: string }> },
): Promise<NextResponse> {
  const { venueId } = await context.params;
  return proxyFloorRequest(request, { venueId });
}
