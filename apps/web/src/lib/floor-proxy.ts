import type { NextResponse } from "next/server";
import { apiRequest } from "./api";
import {
  forwardApiResponse,
  readJsonBody,
  unreachableProblem,
  validationProblem,
} from "./api-route";

/** Forwards a floor-plan mutation/read to the API with the browser's session cookie. */
export async function proxyFloorRequest(
  request: Request,
  options: { venueId: string; floorId?: string; action?: "publish" },
): Promise<NextResponse> {
  const method = request.method;
  const url = new URL(request.url);
  const suffix = options.floorId
    ? `/${encodeURIComponent(options.floorId)}${options.action ? `/${options.action}` : ""}`
    : "";
  const search = method === "GET" ? url.search : "";
  const apiPath = `/v1/venues/${encodeURIComponent(options.venueId)}/floors${suffix}${search}`;
  const cookie = request.headers.get("cookie");
  const isMutation = method === "POST" || method === "PUT" || method === "PATCH";
  let body: unknown;
  if (isMutation && options.action !== "publish") {
    body = await readJsonBody(request);
    if (body === undefined) {
      return validationProblem("Request body must be JSON.");
    }
  }
  try {
    const response = await apiRequest(apiPath, {
      method,
      ...(body !== undefined ? { body } : {}),
      cookie,
    });
    return forwardApiResponse(response);
  } catch {
    return unreachableProblem();
  }
}
