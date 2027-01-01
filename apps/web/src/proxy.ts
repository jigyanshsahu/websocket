import { NextRequest, NextResponse } from "next/server";
import {
  hasPlausibleSessionCookies,
  isProtectedAppRoute,
  sanitizeInternalRedirect,
} from "./services/authRedirect";

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (!isProtectedAppRoute(pathname)) {
    return NextResponse.next();
  }

  const sessionCookie = request.cookies.get("krypt_session")?.value;
  const clientTokenCookie = request.cookies.get("krypt_auth_token")?.value;

  if (!hasPlausibleSessionCookies(sessionCookie, clientTokenCookie)) {
    const loginUrl = new URL("/login", request.url);
    const safeNext = sanitizeInternalRedirect(`${pathname}${search}`);
    if (safeNext) {
      loginUrl.searchParams.set("next", safeNext);
    }
    const redirectRes = NextResponse.redirect(loginUrl, 307);
    redirectRes.headers.set("Cache-Control", "no-store, max-age=0");
    return redirectRes;
  }

  const response = NextResponse.next();
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  return response;
}

export const config = {
  matcher: [
    "/chats",
    "/chats/:path*",
    "/discover",
    "/discover/:path*",
    "/profile",
    "/profile/:path*",
    "/settings",
    "/settings/:path*",
  ],
};
