import { beforeEach, describe, expect, it, vi } from "vitest";

// A tiny stand-in for Next's request-scoped cookie store, so route handlers run as-is.
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));

const login = await import("@/app/api/auth/login/route");
const docs = await import("@/app/api/documents/route");
const doc = await import("@/app/api/documents/[id]/route");
const shares = await import("@/app/api/documents/[id]/shares/route");
const share = await import("@/app/api/documents/[id]/shares/[userId]/route");
const importRoute = await import("@/app/api/documents/import/route");

const json = (body: unknown) =>
  new Request("http://test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const ctx = <T extends Record<string, string>>(params: T) => ({ params: Promise.resolve(params) });

async function signInAs(email: string) {
  jar.clear();
  const res = await login.POST(json({ email, password: "demo1234" }));
  expect(res.status).toBe(200);
}

beforeEach(() => jar.clear());

describe("HTTP API", () => {
  it("rejects anonymous requests and bad credentials", async () => {
    expect((await docs.GET()).status).toBe(401);
    const bad = await login.POST(json({ email: "alice@example.com", password: "nope" }));
    expect(bad.status).toBe(401);
    expect((await bad.json()).error.message).toBe("Incorrect email or password.");
  });

  it("validates request bodies with clear messages", async () => {
    await signInAs("alice@example.com");
    const res = await doc.PATCH(
      new Request("http://test", { method: "PATCH", body: JSON.stringify({ title: "x" }) }),
      ctx({ id: "d_welcome" }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toMatch(/baseVersion/);
  });

  it("runs the full share flow: create → share → recipient edits → revoke", async () => {
    await signInAs("alice@example.com");
    const created = await (await docs.POST(json({ title: "API doc" }))).json();
    const id = created.document.id;

    const granted = await shares.POST(json({ email: "carol@example.com", role: "editor" }), ctx({ id }));
    expect((await granted.json()).shares[0].user.email).toBe("carol@example.com");

    await signInAs("carol@example.com");
    const list = await (await docs.GET()).json();
    expect(list.shared.map((d: { id: string }) => d.id)).toContain(id);
    const patch = await doc.PATCH(
      new Request("http://test", { method: "PATCH", body: JSON.stringify({ title: "Carol renamed", baseVersion: 1 }) }),
      ctx({ id }),
    );
    expect(patch.status).toBe(200);
    // Carol is an editor, not the owner: she can't re-share or delete
    expect((await shares.POST(json({ email: "bob@example.com", role: "viewer" }), ctx({ id }))).status).toBe(403);
    expect((await doc.DELETE(new Request("http://test"), ctx({ id }))).status).toBe(403);

    await signInAs("alice@example.com");
    expect((await share.DELETE(new Request("http://test"), ctx({ id, userId: "u_carol" }))).status).toBe(200);

    await signInAs("carol@example.com");
    expect((await doc.GET(new Request("http://test"), ctx({ id }))).status).toBe(404);
  });

  it("imports an uploaded file as a new document owned by the uploader", async () => {
    await signInAs("bob@example.com");
    const form = new FormData();
    form.append("file", new File(["# Hello\n\n- a\n- b"], "notes.md", { type: "text/markdown" }));
    const res = await importRoute.POST(new Request("http://test", { method: "POST", body: form }));
    expect(res.status).toBe(201);
    const { document } = await res.json();
    expect(document.title).toBe("notes");
    expect(document.access).toBe("owner");
    expect(document.content.content.map((n: { type: string }) => n.type)).toEqual(["heading", "bulletList"]);

    const bad = new FormData();
    bad.append("file", new File(["x"], "evil.exe"));
    const rejected = await importRoute.POST(new Request("http://test", { method: "POST", body: bad }));
    expect(rejected.status).toBe(400);
  });
});
