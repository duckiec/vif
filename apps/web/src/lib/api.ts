const DEFAULT_API_URL = "http://127.0.0.1:3001";

export interface StaffMember {
  membershipId: string;
  userId: string;
  name: string;
  email: string | null;
  username: string | null;
  role: string;
  venueId: string | null;
  venueName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MeResponse {
  user: {
    id: string;
    email: string | null;
    username: string | null;
    name: string;
    locale: string;
    mfaEnabled: boolean;
  };
  tenant: { id: string; name: string; plan: string };
  memberships: Array<{
    id: string;
    venueId: string | null;
    venueName: string | null;
    role: string;
  }>;
  venues: Array<{
    id: string;
    name: string;
    timezone: string;
    roles: string[];
    training?: boolean;
  }>;
  roles: string[];
  permissions: string[];
}

export interface ApiRequestInit {
  method?: string;
  body?: unknown;
  cookie?: string | null;
  token?: string | null;
  headers?: Record<string, string>;
}

export function apiBaseUrl(): string {
  return (
    process.env.VIF_API_URL ??
    process.env.API_URL ??
    process.env.VIF_PUBLIC_API_URL ??
    DEFAULT_API_URL
  );
}

/**
 * Server-side fetch to the Vif API. Runs only in Next.js server components and
 * route handlers; browsers talk to same-origin `/api/*` proxy routes so the
 * HTTP-only session cookie never needs CORS.
 */
export async function apiRequest(path: string, init: ApiRequestInit = {}): Promise<Response> {
  const headers = new Headers({ accept: "application/json" });
  if (init.body !== undefined) {
    headers.set("content-type", "application/json");
  }
  if (init.cookie) {
    headers.set("cookie", init.cookie);
  }
  if (init.token) {
    headers.set("authorization", `Bearer ${init.token}`);
  }
  if (init.headers) {
    for (const [name, value] of Object.entries(init.headers)) {
      if (value) {
        headers.set(name, value);
      }
    }
  }
  const requestInit: RequestInit = {
    method: init.method ?? "GET",
    headers,
    cache: "no-store",
  };
  if (init.body !== undefined) {
    requestInit.body = JSON.stringify(init.body);
  }
  return fetch(`${apiBaseUrl()}${path}`, requestInit);
}
