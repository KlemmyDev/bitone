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
/** Home: straight to your first vault, or to making one. Decided here so no page renders just to redirect. */
async function home(req: NextRequest) {
  const to = req.nextUrl.clone();
  to.search = "";
  try {
    const res = await fetch(new URL("/api/vaults", API_URL), { headers: { cookie: req.headers.get("cookie") ?? "" }, cache: "no-store" });
    if (res.status === 401) to.pathname = "/login";
    else if (res.ok) {
      const vaults = (await res.json()) as { id: string }[];
      to.pathname = vaults.length ? `/vaults/${encodeURIComponent(vaults[0].id)}` : "/welcome";
    } else return NextResponse.next();
  } catch {
    return NextResponse.next(); // API unreachable: let the page explain
  }
  return NextResponse.redirect(to);
}

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (pathname.startsWith("/api/")) {
    return NextResponse.rewrite(new URL(pathname + search, API_URL));
  }
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return NextResponse.next();
  }
  if (!req.cookies.has(COOKIE)) {
    if (pathname === "/") return NextResponse.redirect(new URL("/login", req.url));
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  if (pathname === "/") return home(req);
  return NextResponse.next();
}

export const config = {
  // Everything except Next's own assets and the app icons.
  matcher: ["/((?!_next/|icon|apple-icon|favicon|robots.txt).*)"],
};
