import { NextResponse, type NextRequest } from "next/server";

const API_URL = process.env.BITONE_API_URL ?? "http://127.0.0.1:8080";
const COOKIE = "bitone_session";
const PUBLIC = ["/login", "/setup"];

/**
 * - /api/* goes to the Rust API (read at runtime, so Docker can point it at the api service),
 *   keeping the browser on one origin for cookies and passkeys.
 * - Pages need a session cookie; without one, go to sign-in. The API still checks the session
 *   itself on every request: this is only to skip rendering a page that would bounce anyway.
 */
export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (pathname.startsWith("/api/")) {
    return NextResponse.rewrite(new URL(pathname + search, API_URL));
  }
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return NextResponse.next();
  }
  if (!req.cookies.has(COOKIE)) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Everything except Next's own assets and the app icons.
  matcher: ["/((?!_next/|icon|apple-icon|favicon|robots.txt).*)"],
};
