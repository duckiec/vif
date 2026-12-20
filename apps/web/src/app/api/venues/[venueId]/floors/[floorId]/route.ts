import type { NextResponse } from "next/server";
import { proxyFloorRequest } from "@/lib/floor-proxy";

export async function GET(
  request: Request,
  context: { params: Promise<{ venueId: string; floorId: string }> },
): Promise<NextResponse> {
  const { venueId, floorId } = await context.params;
  return proxyFloorRequest(request, { venueId, floorId });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ venueId: string; floorId: string }> },
): Promise<NextResponse> {
  const { venueId, floorId } = await context.params;
  return proxyFloorRequest(request, { venueId, floorId });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ venueId: string; floorId: string }> },
): Promise<NextResponse> {
  const { venueId, floorId } = await context.params;
  return proxyFloorRequest(request, { venueId, floorId });
}
