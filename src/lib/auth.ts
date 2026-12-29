import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { getDb } from "./db";
import { unauthorized } from "./errors";

/**
 * Lightweight auth for the demo: seeded accounts, bcrypt-hashed passwords,
 * and a signed (HS256) session token in an httpOnly cookie. No signup flow.
 */

export const SESSION_COOKIE = "ajaia_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

function secretKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SESSION_SECRET must be set (at least 32 characters) in production.");
    }
    return new TextEncoder().encode("dev-only-insecure-session-secret-change-me!!");
  }
  return new TextEncoder().encode(secret);
}

let dummyHash: string | undefined;

export async function verifyCredentials(email: string, password: string): Promise<SessionUser | null> {
  const db = await getDb();
  const row = (
    await db.execute({
      sql: "SELECT id, email, name, password_hash FROM users WHERE lower(email) = ?",
      args: [email.trim().toLowerCase()],
    })
  ).rows[0];
  // Compare against a dummy hash when the user doesn't exist, to keep timing similar.
  dummyHash ??= bcrypt.hashSync("not-a-real-password", 10);
  const hash = row ? String(row.password_hash) : dummyHash;
  const ok = await bcrypt.compare(password, hash);
  if (!row || !ok) return null;
  return { id: String(row.id), email: String(row.email), name: String(row.name) };
}

export async function createSessionToken(userId: string) {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secretKey());
}

export async function setSessionCookie(userId: string) {
  const token = await createSessionToken(userId);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  let userId: string | undefined;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    userId = payload.sub;
  } catch {
    return null;
  }
  if (!userId) return null;
  const db = await getDb();
  const row = (await db.execute({ sql: "SELECT id, email, name FROM users WHERE id = ?", args: [userId] })).rows[0];
  return row ? { id: String(row.id), email: String(row.email), name: String(row.name) } : null;
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw unauthorized();
  return user;
}

export async function listUsers(): Promise<SessionUser[]> {
  const db = await getDb();
  const res = await db.execute("SELECT id, email, name FROM users ORDER BY name");
  return res.rows.map((r) => ({ id: String(r.id), email: String(r.email), name: String(r.name) }));
}
