import type { NextResponse } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

export async function GET(request: Request): Promise<NextResponse> {
  return proxyApiRequest(request, {
    path: "/v1/public/status",
  });
}
