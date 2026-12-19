import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { apiRequest, type MeResponse } from "./api";
import { sessionCookieName } from "./session-cookies";

export interface ServerSession {
  me: MeResponse;
  cookieHeader: string;
}

/** Loads the signed-in actor via the API; returns null when unauthenticated/stale. */
export async function getServerSession(): Promise<ServerSession | null> {
  const store = await cookies();
  const token = store.get(sessionCookieName)?.value;
  if (!token) {
    return null;
  }
  const cookieHeader = `${sessionCookieName}=${token}`;
  const response = await apiRequest("/v1/me", { cookie: cookieHeader });
  if (!response.ok) {
    return null;
  }
  const me = (await response.json()) as MeResponse;
  return { me, cookieHeader };
}

/** Redirects to /login when there is no valid session. */
export async function requireServerSession(): Promise<ServerSession> {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }
  return session;
}
