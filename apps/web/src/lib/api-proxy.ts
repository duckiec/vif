import type { NextResponse } from "next/server";
import { apiRequest } from "./api";
import {
  forwardApiResponse,
  readJsonBody,
  unreachableProblem,
  validationProblem,
} from "./api-route";

export interface ApiProxyOptions {
  path: string;
  method?: string;
  body?: boolean;
  forwardSearch?: boolean;
  forwardCookie?: boolean;
  forwardHeaders?: ReadonlyArray<string>;
}

/**
 * Forwards a browser request to the Vif API. Manager routes forward the
 * HTTP-only session cookie; public booking routes omit it.
 */
export async function proxyApiRequest(
  request: Request,
  options: ApiProxyOptions,
): Promise<NextResponse> {
  const method = options.method ?? request.method;
  const url = new URL(request.url);
  const search = options.forwardSearch && method === "GET" ? url.search : "";
  let body: unknown;
  if (options.body) {
    body = await readJsonBody(request);
    if (body === undefined) {
      return validationProblem("Request body must be JSON.");
    }
  }
  const headers: Record<string, string> = {};
  for (const name of options.forwardHeaders ?? []) {
    const value = request.headers.get(name);
    if (value) {
      headers[name] = value;
    }
  }
  try {
    const response = await apiRequest(`${options.path}${search}`, {
      method,
      ...(body !== undefined ? { body } : {}),
      ...(options.forwardCookie ? { cookie: request.headers.get("cookie") } : {}),
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
    });
    return forwardApiResponse(response);
  } catch {
    return unreachableProblem();
  }
}
