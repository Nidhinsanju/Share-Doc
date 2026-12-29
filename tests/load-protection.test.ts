import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));

const { POST: login } = await import("@/app/api/auth/login/route");
const { GET: listDocs } = await import("@/app/api/documents/route");
const { PATCH } = await import("@/app/api/documents/[id]/route");
const { LOGIN_LIMITS, USER_LIMITS, limitUser } = await import("@/lib/rate-limit");
const { autosaveDelay, retryDelay } = await import("@/lib/autosave-timing");

const attempt = (email: string, password: string, ip = "1.1.1.1") =>
  login(
    new Request("http://test", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify({ email, password }),
    }),
  );

beforeEach(() => jar.clear());
afterEach(() => vi.useRealTimers());

describe("sign-in rate limit", () => {
  it("blocks parallel password guessing, but not other accounts or other addresses", async () => {
    const tries = await Promise.all(
      Array.from({ length: LOGIN_LIMITS.account.max + 5 }, () => attempt("alice@example.com", "nope")),
    );
    expect(tries.filter((r) => r.status === 401)).toHaveLength(LOGIN_LIMITS.account.max);
    expect(tries.filter((r) => r.status === 429)).toHaveLength(5);

    const blocked = await attempt("ALICE@example.com", "demo1234");
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect((await attempt("bob@example.com", "demo1234")).status).toBe(200);
    expect((await attempt("alice@example.com", "demo1234", "2.2.2.2")).status).toBe(200);
  });

  it("never counts successful sign-ins", async () => {
    for (let i = 0; i < LOGIN_LIMITS.account.max + 3; i++) {
      expect((await attempt("alice@example.com", "demo1234")).status).toBe(200);
    }
  });
});

describe("per-user rate limit", () => {
  it("returns 429 for saves only, for that user only, and recovers after the window", async () => {
    await attempt("alice@example.com", "demo1234");
    for (let i = 0; i < USER_LIMITS.save.max; i++) limitUser("u_alice", "save");
    const save = () =>
      PATCH(new Request("http://test", { method: "PATCH", body: JSON.stringify({ title: "x", baseVersion: 1 }) }), {
        params: Promise.resolve({ id: "d_welcome" }),
      });
    const res = await save();
    expect(res.status).toBe(429);
    expect((await res.json()).error.details.retryAfterSeconds).toBeGreaterThan(0);
    expect((await listDocs()).status).toBe(200);
    expect(() => limitUser("u_bob", "save")).not.toThrow();

    vi.useFakeTimers({ now: Date.now() + USER_LIMITS.save.windowMs + 1, toFake: ["Date"] });
    expect((await save()).status).toBe(200);
  });
});

describe("autosave timing", () => {
  it("debounces, throttles, and still saves someone who never stops typing", () => {
    expect(autosaveDelay({ now: 100_000, dirtySince: 100_000, notBefore: 0 })).toBe(800);
    expect(autosaveDelay({ now: 100_000, dirtySince: 100_000, notBefore: 102_500 })).toBe(2_500);
    expect(autosaveDelay({ now: 100_000, dirtySince: 90_300, notBefore: 0 })).toBe(300);
    expect(autosaveDelay({ now: 100_000, dirtySince: 80_000, notBefore: 0 })).toBe(0);
  });

  it("backs off after failures, up to a cap, and respects the server's Retry-After", () => {
    expect(retryDelay(1, 0, 1)).toBe(2_000);
    expect(retryDelay(3, 0, 1)).toBe(8_000);
    expect(retryDelay(50, 0, 1)).toBe(60_000);
    expect(retryDelay(1, 30, 0)).toBe(31_000);
  });
});
