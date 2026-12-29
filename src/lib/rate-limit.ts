import { AppError } from "./errors";

/**
 * Fixed-window rate limits, kept in memory.
 *
 * Each server instance counts separately, so on serverless hosting the effective limit is
 * "per instance". That stops runaway clients and slows password guessing without adding a
 * database write to every request. A strict global limit would need a shared store (e.g. Redis).
 */

const MINUTE = 60_000;

/** Per signed-in user. Autosave sends at most ~20 saves a minute per open tab. */
export const USER_LIMITS = {
  read: { max: 300, windowMs: MINUTE },
  save: { max: 120, windowMs: MINUTE },
  write: { max: 120, windowMs: MINUTE }, // create, delete, share
  import: { max: 30, windowMs: MINUTE }, // parsing files is the most expensive request
} as const;
export type UserLimit = keyof typeof USER_LIMITS;

/** Failed sign-ins only, so a whole office behind one IP address can still log in at once. */
export const LOGIN_LIMITS = {
  account: { max: 10, windowMs: 15 * MINUTE }, // per IP + email
  ip: { max: 100, windowMs: 15 * MINUTE },
} as const;

type Limit = { max: number; windowMs: number };
const MAX_KEYS = 50_000;
const windows = new Map<string, { count: number; resetAt: number }>();

function current(key: string, now: number) {
  const w = windows.get(key);
  return w && w.resetAt > now ? w : undefined;
}

function tooMany(resetAt: number, now: number, message: string) {
  const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
  return new AppError(429, "rate_limited", message, { retryAfterSeconds });
}

/** Keeps memory bounded: drop expired windows first, then the oldest. */
function makeRoom(now: number) {
  if (windows.size < MAX_KEYS) return;
  for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
  for (const k of windows.keys()) {
    if (windows.size < MAX_KEYS) break;
    windows.delete(k);
  }
}

function hit(key: string, limit: Limit, message: string) {
  const now = Date.now();
  let w = current(key, now);
  if (!w) {
    makeRoom(now);
    windows.delete(key);
    w = { count: 0, resetAt: now + limit.windowMs };
    windows.set(key, w);
  }
  if (w.count >= limit.max) throw tooMany(w.resetAt, now, message);
  w.count++;
}

export function limitUser(userId: string, kind: UserLimit) {
  hit(`user:${kind}:${userId}`, USER_LIMITS[kind], "Too many requests. Please wait a moment and try again.");
}

/**
 * Call before checking a password; throws if there were too many failures.
 * The attempt counts as failed until `succeeded()`, so parallel guesses can't slip through.
 */
export function limitLogin(req: Request, email: string) {
  const message = "Too many sign-in attempts. Please wait a few minutes and try again.";
  // Vercel sets this header itself, so visitors can't forge it there.
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const accountKey = `login:${ip}:${email.trim().toLowerCase()}`;
  const ipKey = `login-ip:${ip}`;

  const now = Date.now();
  const ipWindow = current(ipKey, now);
  if (ipWindow && ipWindow.count >= LOGIN_LIMITS.ip.max) throw tooMany(ipWindow.resetAt, now, message);
  hit(accountKey, LOGIN_LIMITS.account, message);

  return {
    succeeded() {
      const w = windows.get(accountKey);
      if (w && w.count > 0) w.count--;
    },
    failed: () => hit(ipKey, LOGIN_LIMITS.ip, message),
  };
}

export function resetRateLimitsForTests() {
  windows.clear();
}
