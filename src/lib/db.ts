import { createClient, type Client } from "@libsql/client";
import { hash as bcryptHash } from "@node-rs/bcrypt";
import { emptyDoc, welcomeDoc } from "./seed-content";

/**
 * Storage: libSQL (SQLite-compatible).
 * - Local dev: a file (`file:./data/local.db`), zero setup.
 * - Production: a hosted Turso database (DATABASE_URL + DATABASE_AUTH_TOKEN).
 * - Tests: an in-memory database per test file.
 */

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
     id TEXT PRIMARY KEY,
     email TEXT NOT NULL UNIQUE,
     name TEXT NOT NULL,
     password_hash TEXT NOT NULL,
     created_at TEXT NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS documents (
     id TEXT PRIMARY KEY,
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     title TEXT NOT NULL,
     content TEXT NOT NULL,
     version INTEGER NOT NULL DEFAULT 1,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL,
     updated_by TEXT REFERENCES users(id)
   )`,
  `CREATE INDEX IF NOT EXISTS idx_documents_owner ON documents(owner_id)`,
  `CREATE TABLE IF NOT EXISTS document_shares (
     document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     role TEXT NOT NULL CHECK (role IN ('viewer', 'editor')),
     created_at TEXT NOT NULL,
     PRIMARY KEY (document_id, user_id)
   )`,
  `CREATE INDEX IF NOT EXISTS idx_shares_user ON document_shares(user_id)`,
];

export const DEMO_PASSWORD = "demo1234";

export const SEED_USERS = [
  { id: "u_alice", email: "alice@example.com", name: "Alice Anderson" },
  { id: "u_bob", email: "bob@example.com", name: "Bob Brooks" },
  { id: "u_carol", email: "carol@example.com", name: "Carol Chen" },
] as const;

export async function initDb(client: Client, { seed = true } = {}) {
  await client.execute("PRAGMA foreign_keys = ON");
  await client.batch(SCHEMA, "write");
  if (!seed) return;

  const existing = await client.execute("SELECT COUNT(*) AS n FROM users");
  if (Number(existing.rows[0].n) > 0) return;

  const now = new Date().toISOString();
  const hash = await bcryptHash(DEMO_PASSWORD, { cost: 10 });
  await client.batch(
    [
      ...SEED_USERS.map((u) => ({
        sql: "INSERT OR IGNORE INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
        args: [u.id, u.email, u.name, hash, now],
      })),
      {
        sql: "INSERT OR IGNORE INTO documents (id, owner_id, title, content, version, created_at, updated_at, updated_by) VALUES (?, ?, ?, ?, 1, ?, ?, ?)",
        args: ["d_welcome", "u_alice", "Team kickoff notes", JSON.stringify(welcomeDoc), now, now, "u_alice"],
      },
      {
        sql: "INSERT OR IGNORE INTO documents (id, owner_id, title, content, version, created_at, updated_at, updated_by) VALUES (?, ?, ?, ?, 1, ?, ?, ?)",
        args: ["d_bob_draft", "u_bob", "Bob's private draft", JSON.stringify(emptyDoc), now, now, "u_bob"],
      },
      {
        sql: "INSERT OR IGNORE INTO document_shares (document_id, user_id, role, created_at) VALUES (?, ?, ?, ?)",
        args: ["d_welcome", "u_bob", "editor", now],
      },
      {
        sql: "INSERT OR IGNORE INTO document_shares (document_id, user_id, role, created_at) VALUES (?, ?, ?, ?)",
        args: ["d_welcome", "u_carol", "viewer", now],
      },
    ],
    "write",
  );
}

function resolveUrl() {
  const url = process.env.DATABASE_URL;
  if (url) return url;
  if (process.env.VERCEL) {
    throw new Error("DATABASE_URL must be set in production (e.g. a Turso libsql:// URL).");
  }
  return "file:./data/local.db";
}

let clientPromise: Promise<Client> | null = null;

/** Lazily creates the client and makes sure the schema + seed data exist. */
export function getDb(): Promise<Client> {
  if (!clientPromise) {
    clientPromise = (async () => {
      const url = resolveUrl();
      if (url.startsWith("file:")) {
        const { mkdirSync } = await import("node:fs");
        mkdirSync("./data", { recursive: true });
      }
      const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN });
      if (url.startsWith("file:")) {
        // Local files only (Turso manages this itself). WAL + NORMAL avoids a disk sync on every save.
        // It can't corrupt the file, but a power cut may lose the last moments of edits.
        await client.execute("PRAGMA journal_mode = WAL");
        await client.execute("PRAGMA synchronous = NORMAL");
      }
      await initDb(client);
      return client;
    })().catch((err) => {
      clientPromise = null; // allow retry on the next request
      throw err;
    });
  }
  return clientPromise;
}

/** Test hook: use a specific client (e.g. in-memory). */
export function setDbForTests(client: Client) {
  clientPromise = Promise.resolve(client);
}
