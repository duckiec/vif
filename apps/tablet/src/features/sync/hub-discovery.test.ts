import { describe, expect, it } from "vitest";
import {
  discoverHub,
  hubDiscoveryCandidates,
  hubDiscoveryUrl,
  parseHubDiscovery,
} from "./hub-discovery";

const discoveryDoc = {
  service: "vif-hub",
  protocolVersion: 1,
  instanceId: "hub_ven_maison_orme",
  instanceName: "Vif Hub Maison Orme",
  venueId: "ven_maison_orme",
  venueName: "Maison Orme",
  version: "0.1.0",
  host: "hub.local",
  port: 4000,
  httpUrl: "http://hub.local:4000",
  wsUrl: "ws://hub.local:4000/ws",
  healthUrl: "http://hub.local:4000/health",
};

describe("tablet hub discovery", () => {
  it("parses a valid hub discovery document and rejects invalid shapes", () => {
    expect(parseHubDiscovery(discoveryDoc)).toMatchObject({
      service: "vif-hub",
      protocolVersion: 1,
      venueId: "ven_maison_orme",
      wsUrl: "ws://hub.local:4000/ws",
      port: 4000,
    });
    expect(parseHubDiscovery({ ...discoveryDoc, service: "other" })).toBeNull();
    expect(parseHubDiscovery({ ...discoveryDoc, protocolVersion: 2 })).toBeNull();
    expect(parseHubDiscovery({ ...discoveryDoc, port: 0 })).toBeNull();
    expect(parseHubDiscovery(null)).toBeNull();
  });

  it("normalizes candidate discovery URLs and dedupes the default hub.local host", () => {
    expect(hubDiscoveryUrl("http://hub.local:4000/")).toBe(
      "http://hub.local:4000/.well-known/vif-hub",
    );
    expect(hubDiscoveryUrl("http://hub.local:4000/.well-known/vif-hub")).toBe(
      "http://hub.local:4000/.well-known/vif-hub",
    );
    const candidates = hubDiscoveryCandidates("http://192.168.1.50:4000");
    expect(candidates[0]).toBe("http://192.168.1.50:4000");
    expect(candidates).toContain("http://hub.local:4000");
  });

  it("falls back across candidates and returns the discovered WebSocket URL", async () => {
    const requested: string[] = [];
    const mockFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      requested.push(url);
      if (url.startsWith("http://192.168.1.50:4000")) {
        return new Response("unreachable", { status: 503 });
      }
      return new Response(JSON.stringify(discoveryDoc), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as typeof fetch;

    const result = await discoverHub({
      candidates: ["http://192.168.1.50:4000", "http://hub.local:4000"],
      fetchImpl: mockFetch,
      timeoutMs: 100,
    });
    expect(requested).toEqual([
      "http://192.168.1.50:4000/.well-known/vif-hub",
      "http://hub.local:4000/.well-known/vif-hub",
    ]);
    expect(result?.discovery.wsUrl).toBe("ws://hub.local:4000/ws");
    expect(result?.endpoint).toBe("http://hub.local:4000/.well-known/vif-hub");
  });

  it("returns null when no hub answers or the response is invalid", async () => {
    const offlineFetch = (async () => {
      throw new Error("network down");
    }) as typeof fetch;
    expect(
      await discoverHub({
        candidates: ["http://hub.local:4000"],
        fetchImpl: offlineFetch,
        timeoutMs: 50,
      }),
    ).toBeNull();

    const invalidFetch = (async () =>
      new Response(JSON.stringify({ service: "not-hub" }), { status: 200 })) as typeof fetch;
    expect(
      await discoverHub({
        candidates: ["http://hub.local:4000"],
        fetchImpl: invalidFetch,
        timeoutMs: 50,
      }),
    ).toBeNull();
  });
});
