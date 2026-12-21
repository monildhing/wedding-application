import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session-cookie";

const ADMIN_PUBLIC = ["/admin/login"];

/**
 * Optimistic redirect for visitors without a session cookie, and renewal of
 * the cookie for signed-in visitors. It never touches the database: real
 * authorisation happens on the server (requireAdmin / requireGuest), which
 * validates the session on every request.
 */
export function proxy(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const { pathname, search } = request.nextUrl;

  if (!token) {
    if (pathname.startsWith("/admin") && !ADMIN_PUBLIC.includes(pathname)) return redirectToLogin(request, "/admin/login", pathname + search);
    if (pathname.startsWith("/invite")) return redirectToLogin(request, "/login", pathname + search);
    return NextResponse.next();
  }

  // Renew only on page loads: sign-in and sign-out are POSTs that write this cookie themselves.
  if (request.method !== "GET") return NextResponse.next();
  const response = NextResponse.next();
  response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
  return response;
}

function redirectToLogin(request: NextRequest, to: string, next: string) {
  const url = request.nextUrl.clone();
  url.pathname = to;
  url.search = "";
  if (next && next !== "/") url.searchParams.set("next", next);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    // Skip static assets, images and webhook/cron endpoints (they do their own auth).
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|api/whatsapp|api/calls|api/cron|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
