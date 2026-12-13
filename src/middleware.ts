import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Fast gate only: sends visitors without a session cookie to the login page.
 * The real authorisation (signature check + database lookup + role check)
 * happens in every layout, server action and API route.
 */
export function middleware(request: NextRequest) {
  const token = request.cookies.get("mlt_session")?.value;
  if (!token) {
    const url = new URL("/login", request.url);
    url.searchParams.set("err", "Please sign in to continue.");
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/portal/:path*"],
};
