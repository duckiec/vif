import { NextResponse } from "next/server";
import { apiRequest } from "@/lib/api";
import { forwardApiResponse } from "@/lib/api-route";
import { sessionCookieName } from "@/lib/session-cookies";

export async function POST(request: Request): Promise<NextResponse> {
  const cookie = request.headers.get("cookie");
  try {
    if (cookie) {
      const response = await apiRequest("/v1/auth/logout", { method: "POST", cookie });
      if (response.ok) {
        return forwardApiResponse(response);
      }
    }
  } catch {
    // Local cookie is cleared below even when the API is unreachable.
  }
  const headers = new Headers();
  headers.set("set-cookie", `${sessionCookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  return NextResponse.json({ ok: true }, { headers });
}
