import { describe, expect, it } from "vitest";
import { resolveHubConfig } from "./config.js";
import {
  createDiscoveryDocument,
  type DiscoveryAdvertiser,
  HubDiscovery,
  type MdnsAdvertisement,
} from "./discovery.js";

class FakeAdvertiser implements DiscoveryAdvertiser {
  published: MdnsAdvertisement[] = [];
  unpublishCount = 0;
  failPublish: Error | null = null;

  publish(advertisement: MdnsAdvertisement): void {
    if (this.failPublish) {
      throw this.failPublish;
    }
    this.published.push(advertisement);
  }

  unpublish(): void {
    this.unpublishCount += 1;
  }
}

describe("LAN discovery", () => {
  it("builds a discovery document tablets can resolve to HTTP, WS, and health URLs", () => {
    const config = resolveHubConfig(
      {
        HUB_VENUE_ID: "ven_test",
        HUB_VENUE_NAME: "Bistro Test",
        HUB_INSTANCE_NAME: "Hub Test",
        HUB_MDNS_HOST: "hub.local",
      },
      { cwd: "/tmp" },
    );
    const doc = createDiscoveryDocument(config, 4000);
    expect(doc).toMatchObject({
      service: "vif-hub",
      protocolVersion: 1,
      venueId: "ven_test",
      venueName: "Bistro Test",
      host: "hub.local",
      port: 4000,
      httpUrl: "http://hub.local:4000",
      wsUrl: "ws://hub.local:4000/ws",
      healthUrl: "http://hub.local:4000/health",
      discoveryUrl: "http://hub.local:4000/.well-known/vif-hub",
    });
    expect(doc.mDNS).toMatchObject({
      enabled: true,
      serviceType: "_vif-hub._tcp.local",
      name: "Hub Test",
      host: "hub.local",
      port: 4000,
    });
    expect(doc.mDNS.txt).toMatchObject({ venueId: "ven_test", health: "/health", ws: "/ws" });
    expect(doc.capabilities).toContain("sync-outbox");
    expect(doc.capabilities).toContain("realtime-ws");
    expect(doc.endpoints).toMatchObject({
      health: "/health",
      discovery: "/.well-known/vif-hub",
      ws: "/ws",
      sync: "/v1/venues/ven_test/sync",
      events: "/v1/venues/ven_test/events",
      print: "/v1/venues/ven_test/print",
    });
  });

  it("advertises _vif-hub._tcp with venue TXT records and unpublishes cleanly", async () => {
    const advertiser = new FakeAdvertiser();
    const port = 4000;
    const config = resolveHubConfig(
      { HUB_VENUE_ID: "ven_test", HUB_INSTANCE_NAME: "Hub Test" },
      { cwd: "/tmp" },
    );
    const discovery = new HubDiscovery(config, {
      advertiser,
      port: () => port,
    });
    expect(discovery.status()).toMatchObject({ enabled: true, active: false, port: 4000 });
    await discovery.start();
    expect(advertiser.published).toHaveLength(1);
    expect(advertiser.published[0]).toMatchObject({
      name: "Hub Test",
      type: "vif-hub",
      port: 4000,
      host: "hub.local",
    });
    expect(advertiser.published[0]?.txt).toMatchObject({
      venueId: "ven_test",
      protocol: "1",
      discovery: "/.well-known/vif-hub",
    });
    expect(discovery.status()).toMatchObject({ active: true, port: 4000, lastError: null });

    await discovery.stop();
    expect(advertiser.unpublishCount).toBe(1);
    expect(discovery.status().active).toBe(false);
  });

  it("skips advertising when mDNS is disabled and reports publish failures", async () => {
    const advertiser = new FakeAdvertiser();
    const disabled = new HubDiscovery(
      resolveHubConfig({ HUB_MDNS_ENABLED: "0" }, { cwd: "/tmp" }),
      { advertiser, port: () => 4000 },
    );
    await disabled.start();
    expect(advertiser.published).toHaveLength(0);
    expect(disabled.status()).toMatchObject({ enabled: false, active: false, lastError: null });

    advertiser.failPublish = new Error("multicast unavailable");
    const failing = new HubDiscovery(resolveHubConfig({}, { cwd: "/tmp" }), {
      advertiser,
      port: () => 4001,
    });
    await failing.start();
    expect(failing.status()).toMatchObject({
      enabled: true,
      active: false,
      lastError: "multicast unavailable",
      port: 4001,
    });
  });
});
