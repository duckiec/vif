import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<NextResponse> {
  const { slug } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/public/venues/${encodeURIComponent(slug)}/availability`,
    forwardSearch: true,
  });
}
