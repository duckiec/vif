import type { NextResponse } from "next/server";
import { apiRequest } from "@/lib/api";
import {
  forwardApiResponse,
  readJsonBody,
  unreachableProblem,
  validationProblem,
} from "@/lib/api-route";

export async function POST(request: Request): Promise<NextResponse> {
  const body = await readJsonBody(request);
  if (body === undefined) {
    return validationProblem("Request body must be JSON.");
  }
  try {
    const response = await apiRequest("/v1/auth/invites/accept", { method: "POST", body });
    return forwardApiResponse(response);
  } catch {
    return unreachableProblem();
  }
}
