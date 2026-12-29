import Bonjour, { type Service as BonjourService } from "bonjour-service";
import type { Logger } from "pino";
import {
  HUB_MDNS_SERVICE,
  HUB_MDNS_SERVICE_TYPE,
  HUB_PROTOCOL_VERSION,
  HUB_SERVICE_NAME,
  type HubConfig,
} from "./config.js";

/**
 * LAN discovery for tablets and KDS: mDNS advertisement (`_vif-hub._tcp.local`)
 * plus an HTTP discovery document at `/.well-known/vif-hub` (mirrored at
 * `/discover`) for clients that cannot browse Bonjour directly.
 */

export interface MdnsAdvertisement {
  name: string;
  type: string;
  port: number;
  host: string;
  txt: Record<string, string>;
}

export interface DiscoveryAdvertiser {
  publish(advertisement: MdnsAdvertisement): void | Promise<void>;
  unpublish(): void | Promise<void>;
}

export interface DiscoveryStatus {
  enabled: boolean;
  active: boolean;
  instanceName: string;
  serviceType: typeof HUB_MDNS_SERVICE_TYPE;
  host: string;
  port: number;
  lastError: string | null;
}

export interface HubDiscoveryDocument {
  service: typeof HUB_SERVICE_NAME;
  protocolVersion: typeof HUB_PROTOCOL_VERSION;
  instanceId: string;
  instanceName: string;
  venueId: string;
  venueName: string;
  version: string;
  release: string;
  host: string;
  port: number;
  httpUrl: string;
  wsUrl: string;
  healthUrl: string;
  discoveryUrl: string;
  mDNS: {
    enabled: boolean;
    serviceType: typeof HUB_MDNS_SERVICE_TYPE;
    name: string;
    host: string;
    port: number;
    txt: Record<string, string>;
  };
  capabilities: string[];
  endpoints: {
    health: string;
    discovery: string;
    ws: string;
    sync: string;
    events: string;
    print: string;
  };
}

function baseUrl(host: string, port: number): string {
  return `http://${host}:${port}`;
}

export function mdnsTxtRecord(config: HubConfig): Record<string, string> {
  return {
    venueId: config.venueId,
    venueName: config.venueName,
    version: config.version,
    release: config.release,
    protocol: String(HUB_PROTOCOL_VERSION),
    health: "/health",
    discovery: "/.well-known/vif-hub",
    ws: "/ws",
  };
}

export function createDiscoveryDocument(config: HubConfig, port: number): HubDiscoveryDocument {
  const httpUrl = baseUrl(config.mdnsHost, port);
  const txt = mdnsTxtRecord(config);
  return {
    service: HUB_SERVICE_NAME,
    protocolVersion: HUB_PROTOCOL_VERSION,
    instanceId: config.instanceId,
    instanceName: config.instanceName,
    venueId: config.venueId,
    venueName: config.venueName,
    version: config.version,
    release: config.release,
    host: config.mdnsHost,
    port,
    httpUrl,
    wsUrl: `ws://${config.mdnsHost}:${port}/ws`,
    healthUrl: `${httpUrl}/health`,
    discoveryUrl: `${httpUrl}/.well-known/vif-hub`,
    mDNS: {
      enabled: config.mdnsEnabled,
      serviceType: HUB_MDNS_SERVICE_TYPE,
      name: config.instanceName,
      host: config.mdnsHost,
      port,
      txt,
    },
    capabilities: [
      "sync-outbox",
      "sync-conflicts",
      "realtime-ws",
      "event-replay",
      "print-spooler",
      "health",
    ],
    endpoints: {
      health: "/health",
      discovery: "/.well-known/vif-hub",
      ws: "/ws",
      sync: `/v1/venues/${encodeURIComponent(config.venueId)}/sync`,
      events: `/v1/venues/${encodeURIComponent(config.venueId)}/events`,
      print: `/v1/venues/${encodeURIComponent(config.venueId)}/print`,
    },
  };
}

/** Real Bonjour/mDNS advertiser using `bonjour-service`. */
export class BonjourDiscoveryAdvertiser implements DiscoveryAdvertiser {
  private bonjour: Bonjour | null = null;
  private service: BonjourService | null = null;

  constructor(private readonly logger?: Logger) {}

  publish(advertisement: MdnsAdvertisement): void {
    if (this.bonjour) {
      this.unpublish();
    }
    this.bonjour = new Bonjour({}, (error: unknown) => {
      this.logger?.warn(
        { err: error instanceof Error ? error.message : String(error) },
        "[hub] mdns error",
      );
    });
    const service = this.bonjour.publish({
      name: advertisement.name,
      type: advertisement.type,
      port: advertisement.port,
      host: advertisement.host,
      txt: advertisement.txt,
      probe: false,
    });
    this.service = service;
  }

  unpublish(): void {
    const bonjour = this.bonjour;
    const service = this.service;
    this.service = null;
    this.bonjour = null;
    if (!bonjour) {
      return;
    }
    try {
      if (service) {
        service.stop(() => {
          bonjour.destroy();
        });
      } else {
        bonjour.destroy();
      }
    } catch (error) {
      this.logger?.warn(
        { err: error instanceof Error ? error.message : String(error) },
        "[hub] mdns stop error",
      );
    }
  }
}

export interface HubDiscoveryOptions {
  advertiser?: DiscoveryAdvertiser;
  logger?: Logger;
  port: () => number;
}

export class HubDiscovery {
  private readonly advertiser: DiscoveryAdvertiser;
  private active = false;
  private lastError: string | null = null;
  private startedPort: number | null = null;

  constructor(
    private readonly config: HubConfig,
    private readonly options: HubDiscoveryOptions,
  ) {
    this.advertiser = options.advertiser ?? new BonjourDiscoveryAdvertiser(options.logger);
  }

  document(): HubDiscoveryDocument {
    return createDiscoveryDocument(this.config, this.options.port());
  }

  async start(): Promise<void> {
    const port = this.options.port();
    this.startedPort = port;
    if (!this.config.mdnsEnabled) {
      this.active = false;
      this.lastError = null;
      return;
    }
    if (this.active) {
      return;
    }
    try {
      await this.advertiser.publish({
        name: this.config.instanceName,
        type: HUB_MDNS_SERVICE,
        port,
        host: this.config.mdnsHost,
        txt: mdnsTxtRecord(this.config),
      });
      this.active = true;
      this.lastError = null;
      this.options.logger?.info(
        {
          serviceType: HUB_MDNS_SERVICE_TYPE,
          host: this.config.mdnsHost,
          port,
          instanceName: this.config.instanceName,
        },
        "[hub] mdns advertised",
      );
    } catch (error) {
      this.active = false;
      this.lastError = error instanceof Error ? error.message : String(error);
      this.options.logger?.warn({ err: this.lastError }, "[hub] mdns advertise failed");
    }
  }

  async stop(): Promise<void> {
    if (!this.active) {
      return;
    }
    try {
      await this.advertiser.unpublish();
    } catch (error) {
      this.options.logger?.warn(
        { err: error instanceof Error ? error.message : String(error) },
        "[hub] mdns unpublish failed",
      );
    }
    this.active = false;
  }

  status(): DiscoveryStatus {
    const port = this.startedPort ?? this.options.port();
    return {
      enabled: this.config.mdnsEnabled,
      active: this.active,
      instanceName: this.config.instanceName,
      serviceType: HUB_MDNS_SERVICE_TYPE,
      host: this.config.mdnsHost,
      port,
      lastError: this.lastError,
    };
  }
}
