import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string; code: string }> },
): Promise<NextResponse> {
  const { slug, code } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/public/venues/${encodeURIComponent(slug)}/reservations/${encodeURIComponent(code)}/cancel`,
    method: "POST",
    body: true,
  });
}
