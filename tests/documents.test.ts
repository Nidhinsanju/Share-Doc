import { describe, expect, it } from "vitest";
import {
  createDocument,
  deleteDocument,
  getDocument,
  listDocuments,
  listShares,
  revokeShare,
  shareDocument,
  updateDocument,
} from "@/lib/documents";
import { AppError } from "@/lib/errors";

const ALICE = "u_alice";
const BOB = "u_bob";
const CAROL = "u_carol";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text, marks: [{ type: "bold" }] }] }],
});

async function expectAppError(p: Promise<unknown>, status: number, code?: string) {
  const err = await p.then(
    () => null,
    (e) => e,
  );
  expect(err).toBeInstanceOf(AppError);
  expect((err as AppError).status).toBe(status);
  if (code) expect((err as AppError).code).toBe(code);
}

describe("document lifecycle", () => {
  it("creates, renames, edits and reopens a document with formatting intact", async () => {
    const created = await createDocument(ALICE, { title: "  Q3   plan " });
    expect(created.title).toBe("Q3 plan");
    expect(created.version).toBe(1);
    expect(created.access).toBe("owner");

    const renamed = await updateDocument(ALICE, created.id, { title: "Q3 roadmap", baseVersion: 1 });
    const edited = await updateDocument(ALICE, created.id, { content: doc("Hello"), baseVersion: renamed.version });

    const reopened = await getDocument(ALICE, created.id);
    expect(reopened.title).toBe("Q3 roadmap");
    expect(reopened.version).toBe(3);
    expect(reopened.content).toEqual(doc("Hello"));
    expect(edited.updatedByName).toBe("Alice Anderson");
  });

  it("falls back to a default title and rejects overly long titles", async () => {
    expect((await createDocument(ALICE, { title: "   " })).title).toBe("Untitled document");
    await expectAppError(createDocument(ALICE, { title: "x".repeat(201) }), 400);
  });

  it("rejects malformed or unsupported content", async () => {
    const d = await createDocument(ALICE);
    await expectAppError(updateDocument(ALICE, d.id, { content: { type: "nope" }, baseVersion: 1 }), 400);
    await expectAppError(
      updateDocument(ALICE, d.id, { content: { type: "doc", content: [{ type: "image" }] }, baseVersion: 1 }),
      400,
    );
    // nothing was written
    expect((await getDocument(ALICE, d.id)).version).toBe(1);
  });

  it("detects concurrent edits instead of silently overwriting", async () => {
    const d = await createDocument(ALICE);
    await shareDocument(ALICE, d.id, { email: "bob@example.com", role: "editor" });
    await updateDocument(BOB, d.id, { content: doc("Bob was here"), baseVersion: 1 });
    await expectAppError(updateDocument(ALICE, d.id, { content: doc("Alice"), baseVersion: 1 }), 409, "version_conflict");
    expect((await getDocument(ALICE, d.id)).content).toEqual(doc("Bob was here"));
  });
});

describe("sharing and access control", () => {
  it("hides a private document from other users (404, not 403)", async () => {
    const d = await createDocument(ALICE, { title: "Secret" });
    await expectAppError(getDocument(BOB, d.id), 404);
    await expectAppError(updateDocument(BOB, d.id, { title: "pwned", baseVersion: 1 }), 404);
    await expectAppError(deleteDocument(BOB, d.id), 404);
    await expectAppError(listShares(BOB, d.id), 404);
  });

  it("separates owned and shared documents on the dashboard", async () => {
    const d = await createDocument(ALICE, { title: "For Bob" });
    await shareDocument(ALICE, d.id, { email: "BOB@example.com", role: "viewer" });
    const bob = await listDocuments(BOB);
    expect(bob.shared.map((x) => [x.title, x.access, x.owner.name])).toContainEqual([
      "For Bob",
      "viewer",
      "Alice Anderson",
    ]);
    expect(bob.owned.find((x) => x.id === d.id)).toBeUndefined();
    const alice = await listDocuments(ALICE);
    expect(alice.owned.find((x) => x.id === d.id)?.access).toBe("owner");
  });

  it("enforces viewer vs editor roles on the server", async () => {
    const d = await createDocument(ALICE);
    await shareDocument(ALICE, d.id, { email: "carol@example.com", role: "viewer" });
    await expectAppError(updateDocument(CAROL, d.id, { content: doc("nope"), baseVersion: 1 }), 403);

    // upgrading the same user changes the role instead of duplicating the share
    const shares = await shareDocument(ALICE, d.id, { email: "carol@example.com", role: "editor" });
    expect(shares).toHaveLength(1);
    expect(shares[0].role).toBe("editor");
    const saved = await updateDocument(CAROL, d.id, { content: doc("yes"), baseVersion: 1 });
    expect(saved.access).toBe("editor");
  });

  it("only lets the owner share, unshare and delete", async () => {
    const d = await createDocument(ALICE);
    await shareDocument(ALICE, d.id, { email: "bob@example.com", role: "editor" });
    await expectAppError(shareDocument(BOB, d.id, { email: "carol@example.com", role: "editor" }), 403);
    await expectAppError(revokeShare(BOB, d.id, BOB), 403);
    await expectAppError(deleteDocument(BOB, d.id), 403);
  });

  it("validates share targets", async () => {
    const d = await createDocument(ALICE);
    await expectAppError(shareDocument(ALICE, d.id, { email: "nobody@example.com", role: "viewer" }), 404, "user_not_found");
    await expectAppError(shareDocument(ALICE, d.id, { email: "alice@example.com", role: "viewer" }), 400);
  });

  it("revoking access removes the document from the recipient immediately", async () => {
    const d = await createDocument(ALICE);
    await shareDocument(ALICE, d.id, { email: "bob@example.com", role: "editor" });
    expect((await getDocument(BOB, d.id)).access).toBe("editor");
    expect(await revokeShare(ALICE, d.id, BOB)).toEqual([]);
    await expectAppError(getDocument(BOB, d.id), 404);
  });

  it("deleting a document removes it and its shares", async () => {
    const d = await createDocument(ALICE);
    await shareDocument(ALICE, d.id, { email: "bob@example.com", role: "viewer" });
    await deleteDocument(ALICE, d.id);
    await expectAppError(getDocument(ALICE, d.id), 404);
    expect((await listDocuments(BOB)).shared.find((x) => x.id === d.id)).toBeUndefined();
  });

  it("seeds a demo document shared with Bob (editor) and Carol (viewer)", async () => {
    expect((await getDocument(BOB, "d_welcome")).access).toBe("editor");
    expect((await getDocument(CAROL, "d_welcome")).access).toBe("viewer");
    await expectAppError(getDocument(ALICE, "d_bob_draft"), 404);
  });
});
