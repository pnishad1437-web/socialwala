export const SESSION_COOKIE_NAME = "socialwala_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getAuthSecret(): string {
  const sessionSecret = process.env.SESSION_SECRET?.trim();
  if (sessionSecret) return sessionSecret;
  // Derive signing secret from APP_PASSWORD + optional CRON_SECRET so it never uses a hardcoded key
  const pw = process.env.APP_PASSWORD?.trim() || "";
  const extra = process.env.CRON_SECRET?.trim() || "";
  return `socialwala-v1:${pw}:${extra}`;
}

export function isPasswordProtectionEnabled(): boolean {
  return Boolean(process.env.APP_PASSWORD?.trim());
}

function toHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hmacHex(message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(getAuthSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return toHex(sig);
}

export async function createSessionToken(): Promise<string> {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = `owner.${expiresAt}`;
  const sig = await hmacHex(payload);
  return `${payload}.${sig}`;
}

export async function verifySessionToken(token: string | undefined): Promise<boolean> {
  if (!token || !isPasswordProtectionEnabled()) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [role, expStr, providedSig] = parts;
  if (role !== "owner" || !/^\d+$/.test(expStr)) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) return false;

  const expectedSig = await hmacHex(`${role}.${expStr}`);
  return constantTimeEqual(providedSig, expectedSig);
}

export async function verifyAppPassword(candidate: string): Promise<boolean> {
  const expected = process.env.APP_PASSWORD?.trim();
  if (!expected || !candidate) return false;
  // Hash both sides before constant-time compare so password length isn't leaked
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(candidate)),
    crypto.subtle.digest("SHA-256", enc.encode(expected)),
  ]);
  return constantTimeEqual(toHex(a), toHex(b));
}
