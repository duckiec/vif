import { describe, expect, it } from "vitest";
import {
  API_CLIENT_SOURCE,
  buildVifApiUrl,
  createVifApiClient,
  VIF_API_OPERATIONS,
  VifApiError,
} from "./index.js";

function fakeFetch(calls: Array<{ url: string; init: RequestInit | undefined }>) {
  return async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify({ status: "ok" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
}

describe("generated Vif API client", () => {
  it("contains generated operation metadata for public contracts and venue routes", () => {
    expect(API_CLIENT_SOURCE).toBe("docs/openapi.json");
    expect(VIF_API_OPERATIONS.length).toBeGreaterThan(100);
    for (const path of [
      "/health",
      "/healthz",
      "/readyz",
      "/v1/meta",
      "/openapi.json",
      "/docs",
      "/v1/venues/{venueId}",
      "/v1/venues/{venueId}/observability/overview",
    ]) {
      expect(
        VIF_API_OPERATIONS.some(
          (operation) => operation.method === "GET" && operation.path === path,
        ),
        path,
      ).toBe(true);
    }
    expect(VIF_API_OPERATIONS.every((operation) => operation.name.length > 0)).toBe(true);
    expect(new Set(VIF_API_OPERATIONS.map((operation) => operation.name)).size).toBe(
      VIF_API_OPERATIONS.length,
    );
  });

  it("substitutes path params, appends query values, and sends auth/body headers", async () => {
    expect(
      buildVifApiUrl("https://api.example.test/", "/v1/venues/{venueId}", {
        pathParams: { venueId: "ven test" },
        query: { q: "a b", tags: ["x", "y"], skip: undefined, nil: null },
      }),
    ).toBe("https://api.example.test/v1/venues/ven%20test?q=a+b&tags=x&tags=y");
    expect(() => buildVifApiUrl("https://api.example.test", "/v1/venues/{venueId}")).toThrow(
      "Missing path parameter: venueId",
    );

    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const client = createVifApiClient({
      baseUrl: "https://api.example.test",
      fetch: fakeFetch(calls),
      token: "client-token",
    });
    const meta = await client.getV1Meta();
    expect(meta).toMatchObject({ ok: true, status: 200, data: { status: "ok" } });
    expect(calls[0]).toMatchObject({
      url: "https://api.example.test/v1/meta",
      init: { method: "GET" },
    });
    expect(calls[0]?.init?.headers).toMatchObject({ authorization: "Bearer client-token" });

    const venue = VIF_API_OPERATIONS.find(
      (operation) => operation.method === "GET" && operation.path === "/v1/venues/{venueId}",
    );
    expect(venue).toBeDefined();
    if (!venue) {
      throw new Error("venue operation missing");
    }
    const method = (
      client as unknown as Record<
        string,
        ((options: unknown) => Promise<{ ok: boolean; data: unknown }>) | undefined
      >
    )[venue.name];
    if (!method) {
      throw new Error(`Generated method missing: ${venue.name}`);
    }
    await method.call(client, {
      pathParams: { venueId: "ven_1" },
      query: { verbose: true },
      headers: { "x-trace-id": "trace-1" },
    });
    expect(calls[1]).toMatchObject({
      url: "https://api.example.test/v1/venues/ven_1?verbose=true",
      init: {
        method: "GET",
        headers: {
          accept: "application/json",
          authorization: "Bearer client-token",
          "x-trace-id": "trace-1",
        },
      },
    });
  });

  it("throws a typed error from requestOrThrow on non-2xx responses", async () => {
    const client = createVifApiClient({
      baseUrl: "https://api.example.test",
      fetch: async () =>
        new Response(JSON.stringify({ code: "forbidden", detail: "Nope" }), {
          status: 403,
          headers: { "content-type": "application/problem+json" },
        }),
    });
    await expect(client.requestOrThrow("GET", "/v1/me")).rejects.toMatchObject({
      name: "VifApiError",
      status: 403,
      code: "forbidden",
    });
    await expect(client.requestOrThrow("GET", "/v1/me")).rejects.toBeInstanceOf(VifApiError);
  });
});
