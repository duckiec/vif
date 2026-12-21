import { NextResponse } from "next/server";

/** Forwards an API response (status, problem+json body, Set-Cookie) to the browser. */
export async function forwardApiResponse(response: Response): Promise<NextResponse> {
  const contentType = response.headers.get("content-type") ?? "application/json";
  const body = await response.arrayBuffer();
  const headers = new Headers();
  headers.set("content-type", contentType);
  headers.set("cache-control", "no-store");
  for (const header of ["content-disposition", "x-export-expires-at"]) {
    const value = response.headers.get(header);
    if (value) {
      headers.set(header, value);
    }
  }
  for (const cookie of response.headers.getSetCookie()) {
    headers.append("set-cookie", cookie);
  }
  return new NextResponse(body, { status: response.status, headers });
}

export function validationProblem(detail: string): NextResponse {
  return NextResponse.json(
    {
      type: "https://vif.app/errors/validation",
      code: "validation",
      title: "Validation failed",
      status: 422,
      detail,
    },
    { status: 422, headers: { "content-type": "application/problem+json" } },
  );
}

export function unreachableProblem(): NextResponse {
  return NextResponse.json(
    {
      type: "https://vif.app/errors/internal",
      code: "internal",
      title: "API unreachable",
      status: 503,
      detail: "The Vif API did not respond.",
    },
    { status: 503, headers: { "content-type": "application/problem+json" } },
  );
}

export async function readJsonBody(request: Request): Promise<unknown | undefined> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}
