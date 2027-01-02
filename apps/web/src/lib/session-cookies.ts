/** Names shared by middleware (edge), route handlers, and server components. */
export const sessionCookieName = process.env.VIF_COOKIE_NAME?.trim() || "vif_session";
export const venueCookieName = "vif_venue";

const sessionCookieDomain = process.env.VIF_COOKIE_DOMAIN?.trim() || null;
const sessionCookieSecure =
  process.env.VIF_COOKIE_SECURE === undefined || process.env.VIF_COOKIE_SECURE === ""
    ? process.env.NODE_ENV === "production"
    : ["1", "true", "yes", "on"].includes(process.env.VIF_COOKIE_SECURE.trim().toLowerCase());

/** Clears the session cookie with the configured name/domain/secure attributes. */
export function clearSessionCookieHeader(): string {
  const attributes = [`${sessionCookieName}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (sessionCookieDomain) {
    attributes.push(`Domain=${sessionCookieDomain}`);
  }
  if (sessionCookieSecure) {
    attributes.push("Secure");
  }
  return attributes.join("; ");
}

/** Persists the chosen venue for 30 days; read by the manager layout. */
export function venueCookieString(venueId: string): string {
  return `${venueCookieName}=${encodeURIComponent(venueId)}; path=/; max-age=2592000; samesite=lax`;
}
