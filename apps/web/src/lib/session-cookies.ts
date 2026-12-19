/** Names shared by middleware (edge), route handlers, and server components. */
export const sessionCookieName = "vif_session";
export const venueCookieName = "vif_venue";

/** Persists the chosen venue for 30 days; read by the manager layout. */
export function venueCookieString(venueId: string): string {
  return `${venueCookieName}=${encodeURIComponent(venueId)}; path=/; max-age=2592000; samesite=lax`;
}
