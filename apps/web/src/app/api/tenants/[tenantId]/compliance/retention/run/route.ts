import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function POST(
  request: Request,
  context: { params: Promise<{ tenantId: string }> },
): Promise<NextResponse> {
  const { tenantId } = await context.params;
  return proxyApiRequest(request, {
    path: `/v1/tenants/${encodeURIComponent(tenantId)}/compliance/retention/run`,
    method: "POST",
    body: true,
    forwardCookie: true,
  });
}
