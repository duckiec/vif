export const sessionCookieName = "vif_session";

export interface SessionCookieOptions {
  name: string;
  domain: string | null;
  secure: boolean;
}

function normalizeCookieOptions(options: SessionCookieOptions | boolean): SessionCookieOptions {
  if (typeof options === "boolean") {
    return { name: sessionCookieName, domain: null, secure: options };
  }
  return options;
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) {
    return cookies;
  }
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) {
      continue;
    }
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (name.length > 0) {
      try {
        cookies[name] = decodeURIComponent(value);
      } catch {
        cookies[name] = value;
      }
    }
  }
  return cookies;
}

export function readSessionCookie(
  cookieHeader: string | undefined,
  cookieName: string = sessionCookieName,
): string | undefined {
  return parseCookies(cookieHeader)[cookieName];
}

export function serializeSessionCookie(
  token: string,
  maxAgeSeconds: number,
  options: SessionCookieOptions | boolean,
): string {
  const cookie = normalizeCookieOptions(options);
  const attributes = [
    `${cookie.name}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (cookie.domain) {
    attributes.push(`Domain=${cookie.domain}`);
  }
  if (cookie.secure) {
    attributes.push("Secure");
  }
  return attributes.join("; ");
}

export function clearSessionCookie(options: SessionCookieOptions | boolean): string {
  const cookie = normalizeCookieOptions(options);
  const attributes = [
    `${cookie.name}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ];
  if (cookie.domain) {
    attributes.push(`Domain=${cookie.domain}`);
  }
  if (cookie.secure) {
    attributes.push("Secure");
  }
  return attributes.join("; ");
}
