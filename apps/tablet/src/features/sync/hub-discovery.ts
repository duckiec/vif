/**
 * LAN discovery of the Venue Hub for tablets (STEP-020).
 *
 * On iPadOS, `hub.local` resolves through Bonjour/mDNS automatically; this
 * helper fetches the hub's HTTP discovery document so the app can learn the
 * venue, WebSocket URL, and version even on networks that block multicast DNS.
 */

export const HUB_DISCOVERY_PATH = "/.well-known/vif-hub" as const;
export const DEFAULT_HUB_BASE_URLS: ReadonlyArray<string> = ["http://hub.local:4000"];

export interface HubDiscoveryInfo {
  service: "vif-hub";
  protocolVersion: 1;
  instanceId: string;
  instanceName: string;
  venueId: string;
  venueName: string;
  version: string;
  host: string;
  port: number;
  httpUrl: string;
  wsUrl: string;
  healthUrl: string;
}

export interface DiscoverHubResult {
  discovery: HubDiscoveryInfo;
  endpoint: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

export function parseHubDiscovery(value: unknown): HubDiscoveryInfo | null {
  if (!isRecord(value) || value.service !== "vif-hub" || value.protocolVersion !== 1) {
    return null;
  }
  const instanceId = requiredString(value.instanceId);
  const instanceName = requiredString(value.instanceName);
  const venueId = requiredString(value.venueId);
  const venueName = requiredString(value.venueName);
  const version = requiredString(value.version);
  const host = requiredString(value.host);
  const httpUrl = requiredString(value.httpUrl);
  const wsUrl = requiredString(value.wsUrl);
  const healthUrl = requiredString(value.healthUrl);
  const port = value.port;
  if (
    !instanceId ||
    !instanceName ||
    !venueId ||
    !venueName ||
    !version ||
    !host ||
    !httpUrl ||
    !wsUrl ||
    !healthUrl ||
    typeof port !== "number" ||
    !Number.isInteger(port) ||
    port <= 0 ||
    port > 65_535
  ) {
    return null;
  }
  return {
    service: "vif-hub",
    protocolVersion: 1,
    instanceId,
    instanceName,
    venueId,
    venueName,
    version,
    host,
    port,
    httpUrl,
    wsUrl,
    healthUrl,
  };
}

export function hubDiscoveryUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (trimmed.endsWith(HUB_DISCOVERY_PATH)) {
    return trimmed;
  }
  return `${trimmed}${HUB_DISCOVERY_PATH}`;
}

function configuredHubUrl(): string | null {
  try {
    const value = process.env.EXPO_PUBLIC_HUB_URL?.trim();
    return value ? value : null;
  } catch {
    return null;
  }
}

export function hubDiscoveryCandidates(explicitUrl?: string | null): string[] {
  const candidates: string[] = [];
  const add = (value: string | null | undefined): void => {
    if (!value) {
      return;
    }
    const trimmed = value.trim().replace(/\/+$/, "");
    if (trimmed.length > 0 && !candidates.includes(trimmed)) {
      candidates.push(trimmed);
    }
  };
  add(explicitUrl);
  add(configuredHubUrl());
  for (const fallback of DEFAULT_HUB_BASE_URLS) {
    add(fallback);
  }
  return candidates;
}

export async function discoverHub(
  options: {
    explicitUrl?: string;
    candidates?: ReadonlyArray<string>;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  } = {},
): Promise<DiscoverHubResult | null> {
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = Math.max(50, options.timeoutMs ?? 1_500);
  const candidates = options.candidates ?? hubDiscoveryCandidates(options.explicitUrl);
  for (const candidate of candidates) {
    const endpoint = hubDiscoveryUrl(candidate);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchFn(endpoint, {
        method: "GET",
        headers: { accept: "application/json" },
        signal: controller.signal,
      });
      if (!response.ok) {
        continue;
      }
      const discovery = parseHubDiscovery(await response.json());
      if (discovery) {
        return { discovery, endpoint };
      }
    } catch {
      // Try the next candidate (Bonjour DNS or explicit env URL).
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}
