import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  isPasswordProtectionEnabled,
  verifySessionToken,
} from "@/lib/auth";

const PUBLIC_PATHS = new Set([
  "/login",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/cron/daily", // Protected by its own timing-safe CRON_SECRET Bearer token
  "/robots.txt",
  "/manifest.json",
  "/icon.svg",
  "/sw.js",
]);

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico" ||
    PUBLIC_PATHS.has(pathname)
  ) {
    return NextResponse.next();
  }

  // If APP_PASSWORD is not configured, keep local development unblocked
  if (!isPasswordProtectionEnabled()) {
    return NextResponse.next();
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const valid = await verifySessionToken(token);
  if (valid) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: "Unauthorized. Please sign in." },
      { status: 401 }
    );
  }

  const loginUrl = req.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.search = "";
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
