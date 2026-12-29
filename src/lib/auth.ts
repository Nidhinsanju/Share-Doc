import { SignJWT, jwtVerify } from "jose";
import { hash as bcryptHash, verify as bcryptVerify } from "@node-rs/bcrypt";
import { cookies } from "next/headers";
import { getDb } from "./db";
import { unauthorized } from "./errors";
import { limitUser, type UserLimit } from "./rate-limit";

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

let dummyHash: Promise<string> | undefined;

export async function verifyCredentials(email: string, password: string): Promise<SessionUser | null> {
  const db = await getDb();
  const row = (
    await db.execute({
      sql: "SELECT id, email, name, password_hash FROM users WHERE lower(email) = ?",
      args: [email.trim().toLowerCase()],
    })
  ).rows[0];
  // Compare against a dummy hash when the user doesn't exist, to keep timing similar.
  dummyHash ??= bcryptHash("not-a-real-password", { cost: 10 });
  const hash = row ? String(row.password_hash) : await dummyHash;
  // Native bcrypt runs off the main thread, so a burst of logins doesn't stall other requests.
  const ok = await bcryptVerify(password, hash);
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

/** The user id from a valid session cookie. Doesn't touch the database. */
async function sessionUserId(): Promise<string | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

async function findUser(userId: string): Promise<SessionUser | null> {
  const db = await getDb();
  const row = (await db.execute({ sql: "SELECT id, email, name FROM users WHERE id = ?", args: [userId] })).rows[0];
  return row ? { id: String(row.id), email: String(row.email), name: String(row.name) } : null;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const userId = await sessionUserId();
  return userId ? findUser(userId) : null;
}

/** For API routes: requires a signed-in user and applies their rate limit before any database work. */
export async function requireUser(limit: UserLimit = "read"): Promise<SessionUser> {
  const userId = await sessionUserId();
  if (!userId) throw unauthorized();
  limitUser(userId, limit);
  const user = await findUser(userId);
  if (!user) throw unauthorized();
  return user;
}

export async function listUsers(): Promise<SessionUser[]> {
  const db = await getDb();
  const res = await db.execute("SELECT id, email, name FROM users ORDER BY name");
  return res.rows.map((r) => ({ id: String(r.id), email: String(r.email), name: String(r.name) }));
}
