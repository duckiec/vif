import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
  const { token } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/public/guests/exports/${encodeURIComponent(token)}`,
    forwardSearch: true,
  });
}
