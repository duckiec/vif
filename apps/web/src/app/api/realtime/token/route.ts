import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function POST(request: Request): Promise<NextResponse> {
  return proxyApiRequest(request, {
    path: "/v1/auth/realtime-token",
    method: "POST",
    forwardCookie: true,
  });
}
