// Minimal signed-cookie sessions (HMAC-SHA256). No library needed:
// the cookie holds base64url(JSON) + "." + signature, and is HttpOnly.

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export interface SessionUser {
  id: string; // Google account id ("sub")
  email: string;
  name: string;
  picture?: string;
}

export const SESSION_COOKIE = "jarvis_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

// Signing key: AUTH_SECRET if set; otherwise derived from the database password,
// which is already a private, high-entropy, server-only value. (Changing the
// database password then signs everyone out, which is acceptable here.)
function secret(): string {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  const base = process.env.POSTGRES_PASSWORD ?? process.env.PGPASSWORD ?? process.env.DATABASE_URL;
  return base ? createHash("sha256").update(`jarvis-session-v1:${base}`).digest("hex") : "";
}

const b64url = (buf: Buffer) => buf.toString("base64url");

function sign(payload: string): string {
  return b64url(createHmac("sha256", secret()).update(payload).digest());
}

export function loginEnabled(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && secret());
}

export function encodeSession(user: SessionUser): string {
  const payload = b64url(Buffer.from(JSON.stringify({ ...user, exp: Math.floor(Date.now() / 1000) + MAX_AGE })));
  return `${payload}.${sign(payload)}`;
}

export function decodeSession(value: string | undefined): SessionUser | null {
  if (!value || !secret()) return null;
  const [payload, sig] = value.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof data.exp !== "number" || data.exp < Date.now() / 1000) return null;
    return { id: data.id, email: data.email, name: data.name, picture: data.picture };
  } catch {
    return null;
  }
}

/** Read the signed-in user from a request's cookies. */
export function getUser(req: Request): SessionUser | null {
  const cookie = req.headers.get("cookie") ?? "";
  const match = cookie.split(/;\s*/).find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  return decodeSession(match ? decodeURIComponent(match.slice(SESSION_COOKIE.length + 1)) : undefined);
}

export function cookieHeader(name: string, value: string, maxAge: number): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export const sessionCookie = (user: SessionUser) => cookieHeader(SESSION_COOKIE, encodeSession(user), MAX_AGE);
export const clearSessionCookie = () => cookieHeader(SESSION_COOKIE, "", 0);
export const randomState = () => b64url(randomBytes(24));
