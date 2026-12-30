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
  "/icon.png",
  "/icons/icon-192.webp",
  "/icons/icon-512.webp",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
  "/api/poster",
  "/sw.js",
]);

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const isApiRoute = pathname.toLowerCase().startsWith("/api/");
  const isStateChanging =
    req.method === "POST" ||
    req.method === "PATCH" ||
    req.method === "PUT" ||
    req.method === "DELETE";

  if (isApiRoute && isStateChanging && pathname !== "/api/cron/daily") {
    const secFetchSite = req.headers.get("sec-fetch-site")?.toLowerCase();
    if (secFetchSite === "cross-site") {
      return NextResponse.json(
        { error: "Cross-site request blocked." },
        { status: 403 }
      );
    }
    const originHeader = req.headers.get("origin");
    if (originHeader) {
      try {
        if (new URL(originHeader).origin !== req.nextUrl.origin) {
          return NextResponse.json(
            { error: "Invalid request origin." },
            { status: 403 }
          );
        }
      } catch {
        return NextResponse.json(
          { error: "Invalid request origin." },
          { status: 403 }
        );
      }
    }
  }

  if (
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico" ||
    PUBLIC_PATHS.has(pathname)
  ) {
    return NextResponse.next();
  }

  // Fail closed in production / Vercel; allow unlocked mode only in local dev
  if (!isPasswordProtectionEnabled()) {
    if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1") {
      return NextResponse.json(
        { error: "APP_PASSWORD is not configured on this server." },
        { status: 503 }
      );
    }
    return NextResponse.next();
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const valid = await verifySessionToken(token);
  if (valid) {
    const res = NextResponse.next();
    res.headers.set("Cache-Control", "private, no-store, max-age=0");
    return res;
  }

  if (pathname.toLowerCase().startsWith("/api/")) {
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
