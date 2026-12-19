import type { NextResponse } from "next/server";
import { apiRequest, type MeResponse } from "@/lib/api";
import {
  forwardApiResponse,
  readJsonBody,
  unreachableProblem,
  validationProblem,
} from "@/lib/api-route";

export async function POST(request: Request): Promise<NextResponse> {
  const cookie = request.headers.get("cookie");
  const body = await readJsonBody(request);
  if (body === undefined) {
    return validationProblem("Request body must be JSON.");
  }
  try {
    const meResponse = await apiRequest("/v1/me", { cookie });
    if (!meResponse.ok) {
      return forwardApiResponse(meResponse);
    }
    const me = (await meResponse.json()) as MeResponse;
    const response = await apiRequest(`/v1/tenants/${encodeURIComponent(me.tenant.id)}/invites`, {
      method: "POST",
      body,
      cookie,
    });
    return forwardApiResponse(response);
  } catch {
    return unreachableProblem();
  }
}
