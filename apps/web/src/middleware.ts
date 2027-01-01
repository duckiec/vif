import { type NextRequest, NextResponse } from "next/server";
import { sessionCookieName } from "@/lib/session-cookies";

const publicAuthPaths = ["/login", "/invite", "/book", "/qr", "/privacy", "/status", "/support"];

/**
 * Fast edge guard: routes without a session cookie go to /login. Actual
 * session validity is verified against the API in the manager layout.
 */
export function middleware(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  const isPublic = publicAuthPaths.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
  if (isPublic) {
    return NextResponse.next();
  }
  if (!request.cookies.has(sessionCookieName)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api(?:/|$)|_next/static|_next/image|icon\\.svg|favicon\\.ico).*)"],
};
