import type { JSONContent } from "@tiptap/core";
import type { Row } from "@libsql/client";
import { getDb } from "./db";
import { AppError, badRequest, forbidden, notFound } from "./errors";
import { can, resolveAccess, type AccessLevel, type ShareRole } from "./permissions";
import { assertValidContent } from "./editor-schema";
import { emptyDoc } from "./seed-content";

export const MAX_TITLE_LENGTH = 200;
export const DEFAULT_TITLE = "Untitled document";

export interface DocumentSummary {
  id: string;
  title: string;
  owner: { id: string; name: string; email: string };
  access: AccessLevel;
  updatedAt: string;
  updatedByName: string | null;
}

export interface DocumentDetail extends DocumentSummary {
  content: JSONContent;
  version: number;
  createdAt: string;
}

export interface ShareEntry {
  user: { id: string; name: string; email: string };
  role: ShareRole;
}

// No `content` here: lists only need metadata, and documents can be large.
const DOC_SELECT = `
  SELECT d.id, d.title, d.version, d.created_at, d.updated_at, d.owner_id,
         o.name AS owner_name, o.email AS owner_email, ub.name AS updated_by_name`;
const DOC_JOINS = `
  FROM documents d
  JOIN users o ON o.id = d.owner_id
  LEFT JOIN users ub ON ub.id = d.updated_by`;

function toSummary(row: Row, access: AccessLevel): DocumentSummary {
  return {
    id: String(row.id),
    title: String(row.title),
    owner: { id: String(row.owner_id), name: String(row.owner_name), email: String(row.owner_email) },
    access,
    updatedAt: String(row.updated_at),
    updatedByName: row.updated_by_name == null ? null : String(row.updated_by_name),
  };
}

function toDetail(row: Row, access: AccessLevel): DocumentDetail {
  return {
    ...toSummary(row, access),
    content: JSON.parse(String(row.content)) as JSONContent,
    version: Number(row.version),
    createdAt: String(row.created_at),
  };
}

export function normalizeTitle(title: string | undefined | null) {
  const t = (title ?? "").replace(/\s+/g, " ").trim();
  if (t.length > MAX_TITLE_LENGTH) throw badRequest(`Title must be at most ${MAX_TITLE_LENGTH} characters.`);
  return t || DEFAULT_TITLE;
}

/**
 * Loads a document together with the caller's access level.
 * Users without access get a 404 (not a 403) so document ids don't leak.
 */
async function loadWithAccess(userId: string, docId: string, { content = false } = {}) {
  const db = await getDb();
  const res = await db.execute({
    sql: `${DOC_SELECT}${content ? ", d.content" : ""}, s.role AS share_role ${DOC_JOINS}
          LEFT JOIN document_shares s ON s.document_id = d.id AND s.user_id = ?
          WHERE d.id = ?`,
    args: [userId, docId],
  });
  const row = res.rows[0];
  if (!row) throw notFound();
  const access = resolveAccess(userId, { ownerId: String(row.owner_id) }, row.share_role as ShareRole | null);
  if (!can.view(access)) throw notFound();
  return { row, access };
}

export async function listDocuments(userId: string) {
  const db = await getDb();
  const [owned, shared] = await Promise.all([
    db.execute({
      sql: `${DOC_SELECT} ${DOC_JOINS} WHERE d.owner_id = ? ORDER BY d.updated_at DESC`,
      args: [userId],
    }),
    db.execute({
      sql: `${DOC_SELECT}, s.role AS share_role ${DOC_JOINS}
            JOIN document_shares s ON s.document_id = d.id
            WHERE s.user_id = ? ORDER BY d.updated_at DESC`,
      args: [userId],
    }),
  ]);
  return {
    owned: owned.rows.map((r) => toSummary(r, "owner")),
    shared: shared.rows.map((r) => toSummary(r, r.share_role as ShareRole)),
  };
}

export async function getDocument(userId: string, docId: string): Promise<DocumentDetail> {
  const { row, access } = await loadWithAccess(userId, docId, { content: true });
  return toDetail(row, access);
}

export async function createDocument(
  userId: string,
  input: { title?: string; content?: unknown } = {},
): Promise<DocumentDetail> {
  const title = normalizeTitle(input.title);
  const content = input.content === undefined ? emptyDoc : assertValidContent(input.content);
  const db = await getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO documents (id, owner_id, title, content, version, created_at, updated_at, updated_by)
          VALUES (?, ?, ?, ?, 1, ?, ?, ?)`,
    args: [id, userId, title, JSON.stringify(content), now, now, userId],
  });
  return getDocument(userId, id);
}

/**
 * Saves title and/or content with optimistic concurrency: the caller sends the
 * version it last saw, and the write only succeeds if nobody saved in between.
 */
export async function updateDocument(
  userId: string,
  docId: string,
  input: { title?: string; content?: unknown; baseVersion: number },
): Promise<DocumentDetail> {
  const { access } = await loadWithAccess(userId, docId);
  if (!can.edit(access)) throw forbidden("You have view-only access to this document.");
  if (input.title === undefined && input.content === undefined) throw badRequest("Nothing to update.");

  const sets: string[] = [];
  const args: (string | number)[] = [];
  if (input.title !== undefined) {
    sets.push("title = ?");
    args.push(normalizeTitle(input.title));
  }
  if (input.content !== undefined) {
    sets.push("content = ?");
    args.push(JSON.stringify(assertValidContent(input.content)));
  }
  sets.push("version = version + 1", "updated_at = ?", "updated_by = ?");
  args.push(new Date().toISOString(), userId);

  const db = await getDb();
  const res = await db.execute({
    sql: `UPDATE documents SET ${sets.join(", ")} WHERE id = ? AND version = ?`,
    args: [...args, docId, input.baseVersion],
  });

  if (res.rowsAffected === 0) {
    const current = await getDocument(userId, docId);
    throw new AppError(
      409,
      "version_conflict",
      `This document was changed by ${current.updatedByName ?? "someone else"} since you opened it.`,
      { currentVersion: current.version, updatedByName: current.updatedByName, updatedAt: current.updatedAt },
    );
  }
  return getDocument(userId, docId);
}

export async function deleteDocument(userId: string, docId: string) {
  const { access } = await loadWithAccess(userId, docId);
  if (!can.delete(access)) throw forbidden("Only the owner can delete this document.");
  const db = await getDb();
  await db.batch(
    [
      { sql: "DELETE FROM document_shares WHERE document_id = ?", args: [docId] },
      { sql: "DELETE FROM documents WHERE id = ?", args: [docId] },
    ],
    "write",
  );
}

export async function listShares(userId: string, docId: string): Promise<ShareEntry[]> {
  await loadWithAccess(userId, docId);
  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT u.id, u.name, u.email, s.role FROM document_shares s
          JOIN users u ON u.id = s.user_id
          WHERE s.document_id = ? ORDER BY u.name`,
    args: [docId],
  });
  return res.rows.map((r) => ({
    user: { id: String(r.id), name: String(r.name), email: String(r.email) },
    role: r.role as ShareRole,
  }));
}

/** Grants (or changes) access for the user with this email. Owner only. */
export async function shareDocument(
  userId: string,
  docId: string,
  input: { email: string; role: ShareRole },
): Promise<ShareEntry[]> {
  const { row, access } = await loadWithAccess(userId, docId);
  if (!can.share(access)) throw forbidden("Only the owner can share this document.");

  const db = await getDb();
  const email = input.email.trim().toLowerCase();
  const target = (
    await db.execute({ sql: "SELECT id FROM users WHERE lower(email) = ?", args: [email] })
  ).rows[0];
  if (!target) throw new AppError(404, "user_not_found", `No user with the email ${email}.`);
  if (String(target.id) === String(row.owner_id)) throw badRequest("The owner already has full access.");

  await db.execute({
    sql: `INSERT INTO document_shares (document_id, user_id, role, created_at) VALUES (?, ?, ?, ?)
          ON CONFLICT(document_id, user_id) DO UPDATE SET role = excluded.role`,
    args: [docId, String(target.id), input.role, new Date().toISOString()],
  });
  return listShares(userId, docId);
}

export async function revokeShare(userId: string, docId: string, targetUserId: string): Promise<ShareEntry[]> {
  const { access } = await loadWithAccess(userId, docId);
  if (!can.share(access)) throw forbidden("Only the owner can change sharing.");
  const db = await getDb();
  await db.execute({
    sql: "DELETE FROM document_shares WHERE document_id = ? AND user_id = ?",
    args: [docId, targetUserId],
  });
  return listShares(userId, docId);
}
