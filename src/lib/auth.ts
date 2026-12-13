import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { prisma } from "./db";
import { authSecret } from "./env";

const COOKIE_NAME = "mlt_session";
const SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 hours

// Throws on load when AUTH_SECRET is missing or too short. There is no fallback.
const SECRET = authSecret();

export type SessionUser = {
  id: string;
  email: string;
  role: "ADMIN" | "CLIENT";
  active: boolean;
  clientId: string | null;
  clientName: string | null;
  clientCode: string | null;
};

/* ---------------- password hashing (scrypt, salted) ---------------- */

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [scheme, salt, hash] = stored.split("$");
    if (scheme !== "scrypt" || !salt || !hash) return false;
    const candidate = scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, "hex");
    return candidate.length === expected.length && timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

/* ---------------- signed session token ---------------- */

type TokenPayload = { uid: string; role: string; exp: number };

function sign(data: string): string {
  return createHmac("sha256", SECRET).update(data).digest("base64url");
}

export function createToken(userId: string, role: string): string {
  const payload: TokenPayload = {
    uid: userId,
    role,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

function readToken(token: string | undefined): TokenPayload | null {
  if (!token) return null;
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  const expected = sign(body);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString()) as TokenPayload;
    if (!payload?.uid || typeof payload.exp !== "number") return null;
    if (payload.exp * 1000 < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function createSession(userId: string, role: string) {
  const store = await cookies();
  store.set(COOKIE_NAME, createToken(userId, role), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function destroySession() {
  const store = await cookies();
  store.set(COOKIE_NAME, "", { httpOnly: true, path: "/", maxAge: 0 });
}

/** Read the session and re-check the user against the database on every request. */
export async function getSession(): Promise<SessionUser | null> {
  const store = await cookies();
  const payload = readToken(store.get(COOKIE_NAME)?.value);
  if (!payload) return null;

  const user = await prisma.user.findUnique({
    where: { id: payload.uid },
    include: { client: true },
  });
  if (!user || !user.active) return null;
  if (user.role === "CLIENT") {
    if (!user.clientId || !user.client || user.client.status !== "ACTIVE") return null;
  }
  if (payload.role !== user.role) return null;

  return {
    id: user.id,
    email: user.email,
    role: user.role as "ADMIN" | "CLIENT",
    active: user.active,
    clientId: user.clientId,
    clientName: user.client?.fullName ?? null,
    clientCode: user.client?.clientCode ?? null,
  };
}

export async function requireAdmin(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) redirect("/login?err=Please%20sign%20in%20to%20continue.");
  if (session.role !== "ADMIN") redirect("/portal?err=You%20do%20not%20have%20access%20to%20that%20page.");
  return session;
}

export async function requireClient(): Promise<SessionUser & { clientId: string }> {
  const session = await getSession();
  if (!session) redirect("/login?err=Please%20sign%20in%20to%20continue.");
  if (session.role !== "CLIENT" || !session.clientId) {
    redirect("/admin?err=That%20page%20is%20only%20for%20clients.");
  }
  return session as SessionUser & { clientId: string };
}

/* ---------------- simple login throttle ---------------- */

const attempts = new Map<string, { count: number; first: number }>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

export function loginAllowed(key: string): boolean {
  const entry = attempts.get(key);
  if (!entry) return true;
  if (Date.now() - entry.first > WINDOW_MS) {
    attempts.delete(key);
    return true;
  }
  return entry.count < MAX_ATTEMPTS;
}

export function recordLoginFailure(key: string) {
  const entry = attempts.get(key);
  if (!entry || Date.now() - entry.first > WINDOW_MS) {
    attempts.set(key, { count: 1, first: Date.now() });
  } else {
    entry.count += 1;
  }
}

export function clearLoginFailures(key: string) {
  attempts.delete(key);
}
