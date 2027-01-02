function stripIpv6Brackets(hostname) {
  return hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
}

/** True for loopback, RFC1918/ULA, link-local, mDNS, and single-LAN-style names. */
export function isLocalOrPrivateHostname(rawHostname) {
  const hostname = stripIpv6Brackets(String(rawHostname).trim().toLowerCase());
  if (!hostname) {
    return false;
  }
  if (hostname === "localhost" || hostname === "::1" || hostname === "0.0.0.0") {
    return true;
  }
  if (/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)) {
    return true;
  }
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)) {
    return true;
  }
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname)) {
    return true;
  }
  if (/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(hostname)) {
    return true;
  }
  if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(hostname)) {
    return true;
  }
  if (/^f[cd][0-9a-f]{2}:/i.test(hostname) || /^fe80:/i.test(hostname)) {
    return true;
  }
  if (hostname.endsWith(".local") || hostname.endsWith(".lan") || hostname.endsWith(".internal")) {
    return true;
  }
  return false;
}

export function isValidHostname(hostname) {
  const host = stripIpv6Brackets(String(hostname).trim());
  if (!host || host.length > 253) {
    return false;
  }
  if (/^[0-9.]+$/.test(host)) {
    const parts = host.split(".");
    return (
      parts.length === 4 &&
      parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255)
    );
  }
  if (host.includes(":")) {
    return /^[0-9a-f:]+$/i.test(host);
  }
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i.test(
    host,
  );
}

/**
 * Validates an origin-only public URL. Never includes the rejected value in
 * the returned problem so credentials cannot leak into diagnostics.
 */
export function validatePublicUrl(raw, { requireHttps = false, rejectPublicHttp = false } = {}) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) {
    return { problem: "is required" };
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    return { problem: "must be a valid http(s) URL" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { problem: "must use http:// or https://" };
  }
  if (url.username || url.password) {
    return { problem: "must not include credentials" };
  }
  if (url.search || url.hash) {
    return { problem: "must not include a query string or hash" };
  }
  if (url.pathname !== "/") {
    return { problem: "must be an origin without a path" };
  }
  if (requireHttps && url.protocol !== "https:") {
    return { problem: "must use https:// in production/HTTPS mode" };
  }
  if (rejectPublicHttp && url.protocol === "http:" && !isLocalOrPrivateHostname(url.hostname)) {
    return { problem: "must use https:// for a public host" };
  }
  return { origin: url.origin, url };
}

export function parseOrigin(raw) {
  const result = validatePublicUrl(raw);
  return result.origin ?? null;
}

export function parseBooleanValue(raw, fallback, name) {
  if (raw === undefined || raw.trim() === "") {
    return { value: fallback };
  }
  const normalized = raw.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) {
    return { value: true };
  }
  if (["0", "false", "no", "off"].includes(normalized)) {
    return { value: false };
  }
  return { problem: `${name} must be a boolean (true/false, 1/0, yes/no, on/off)` };
}

export function parsePortValue(raw, name, fallback) {
  if (raw === undefined || raw === "") {
    return { value: fallback };
  }
  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) {
    return { problem: `${name} must be an integer between 1 and 65535` };
  }
  const port = Number.parseInt(text, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { problem: `${name} must be an integer between 1 and 65535` };
  }
  return { value: port };
}

export function formatHostPort(host, port, protocol) {
  const formattedHost = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  return `${protocol}://${formattedHost}:${port}`;
}
