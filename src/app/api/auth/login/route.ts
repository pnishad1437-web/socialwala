import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { Redis } from "@upstash/redis";
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  createSessionToken,
  isPasswordProtectionEnabled,
  verifyAppPassword,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

const MAX_FAILED_ATTEMPTS = 5;
const WINDOW_SECONDS = 15 * 60; // 15 minutes
const MAX_PASSWORD_LENGTH = 256;
const MAX_NAME_LENGTH = 64;

function verifyLoginName(input: string): boolean {
  const expected = process.env.APP_LOGIN_NAME?.trim() || "Ramanju";
  const a = crypto.createHash("sha256").update(input.trim()).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

interface MemoryLimitEntry {
  count: number;
  resetAt: number;
}

const memoryAttempts = new Map<string, MemoryLimitEntry>();

function hasUpstashEnv(): boolean {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim() || process.env.KV_REST_API_URL?.trim();
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || process.env.KV_REST_API_TOKEN?.trim();
  return Boolean(url && token);
}

let cachedRedis: Redis | null | undefined;
function getRedis(): Redis | null {
  if (cachedRedis !== undefined) return cachedRedis;
  if (!hasUpstashEnv()) {
    cachedRedis = null;
    return null;
  }
  cachedRedis = Redis.fromEnv();
  return cachedRedis;
}

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

function getRateLimitKey(ip: string): string {
  return `socialwala:login_fail:${ip}`;
}

async function checkLoginRateLimit(ip: string): Promise<{ blocked: boolean; retryAfter: number }> {
  const key = getRateLimitKey(ip);
  const redis = getRedis();
  if (redis) {
    try {
      const count = await redis.get<number>(key);
      if (typeof count === "number" && count >= MAX_FAILED_ATTEMPTS) {
        const ttl = await redis.ttl(key);
        return { blocked: true, retryAfter: ttl > 0 ? ttl : WINDOW_SECONDS };
      }
      return { blocked: false, retryAfter: 0 };
    } catch {
      // Fall through to memory limiter if Redis is temporarily unreachable
    }
  }

  const now = Date.now();
  const entry = memoryAttempts.get(key);
  if (entry && entry.resetAt > now && entry.count >= MAX_FAILED_ATTEMPTS) {
    return {
      blocked: true,
      retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { blocked: false, retryAfter: 0 };
}

async function recordFailedAttempt(ip: string): Promise<{ count: number; retryAfter: number }> {
  const key = getRateLimitKey(ip);
  const redis = getRedis();
  if (redis) {
    try {
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, WINDOW_SECONDS);
      }
      const ttl = await redis.ttl(key);
      return { count, retryAfter: ttl > 0 ? ttl : WINDOW_SECONDS };
    } catch {
      // Fall through to memory limiter
    }
  }

  const now = Date.now();
  const existing = memoryAttempts.get(key);
  if (!existing || existing.resetAt <= now) {
    const entry = { count: 1, resetAt: now + WINDOW_SECONDS * 1000 };
    memoryAttempts.set(key, entry);
    return { count: 1, retryAfter: WINDOW_SECONDS };
  }

  existing.count += 1;
  return {
    count: existing.count,
    retryAfter: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

async function resetFailedAttempts(ip: string): Promise<void> {
  const key = getRateLimitKey(ip);
  const redis = getRedis();
  if (redis) {
    try {
      await redis.del(key);
    } catch {
      // Best-effort reset
    }
  }
  memoryAttempts.delete(key);
}

export async function POST(req: NextRequest) {
  if (!isPasswordProtectionEnabled()) {
    if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1") {
      return NextResponse.json(
        { error: "APP_PASSWORD is not configured on this server." },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { ok: true, mode: "unlocked" },
      { status: 200 }
    );
  }

  const ip = getClientIp(req);
  const limit = await checkLoginRateLimit(ip);
  if (limit.blocked) {
    return NextResponse.json(
      { error: "Too many failed login attempts. Please try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfter) },
      }
    );
  }

  let body: { name?: string; password?: string };
  try {
    body = (await req.json()) as { name?: string; password?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (name.length > MAX_NAME_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    return NextResponse.json(
      { error: "Invalid name or password length." },
      { status: 400 }
    );
  }

  const [nameValid, passValid] = await Promise.all([
    Promise.resolve(verifyLoginName(name)),
    verifyAppPassword(password),
  ]);
  if (!nameValid || !passValid) {
    const attempt = await recordFailedAttempt(ip);
    if (attempt.count >= MAX_FAILED_ATTEMPTS) {
      return NextResponse.json(
        { error: "Too many failed login attempts. Please try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(attempt.retryAfter) },
        }
      );
    }
    // Small delay slows down brute-force attempts
    await new Promise((r) => setTimeout(r, 350));
    return NextResponse.json({ error: "Invalid name or password." }, { status: 401 });
  }

  await resetFailedAttempts(ip);

  const token = await createSessionToken();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return res;
}
