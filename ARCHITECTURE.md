# Architecture note

## Shape of the system

One Next.js 16 app (App Router, TypeScript) deployed as a single unit. It serves the React UI and a small JSON
REST API. Data lives in libSQL (SQLite-compatible): a local file in development and a hosted Turso database in
production. The same code and SQL run in both.

```
Browser (React + Tiptap)
  │  fetch JSON / multipart
  ▼
Route handlers (src/app/api)      ← zod validation, consistent JSON errors
  ▼
Services (src/lib/documents.ts)   ← every permission check happens here
  ▼
libSQL (users, documents, document_shares)
```

Pages are server components. They read the session, load data through the same service functions as the API, and
pass it to client components. Nothing reaches the browser unless the access check passes first.

## Data model

- `users(id, email, name, password_hash)`: seeded demo accounts, passwords hashed with bcrypt.
- `documents(id, owner_id, title, content, version, updated_at, updated_by)`: `content` is the editor's **JSON**
  document, not HTML.
- `document_shares(document_id, user_id, role)`: role is `viewer` or `editor`. The primary key
  `(document_id, user_id)` makes re-sharing an update rather than a duplicate.

## Key decisions and why

| Decision | Why |
|---|---|
| **Tiptap (ProseMirror) and stored JSON** | Gives solid editing behaviour (selection, undo, paste, lists) out of the box. JSON keeps the structure exactly, and the server can **validate it against the same schema** the editor uses (`assertValidContent`), so malformed or injected content is rejected. |
| **One extension list shared by client and server** (`editor-extensions.ts`) | The editor, the importer and the validator always agree on what a document may contain. |
| **Import = file → HTML → editor schema** | `.md` goes through `marked`, `.docx` through `mammoth`, legacy `.doc` through `word-extractor` (text and paragraphs only, and the user is told), `.txt` is escaped into paragraphs. Word files are detected by their signature (zip vs OLE), not their name. Parsing into the editor schema works as a sanitizer: `<script>`, event handlers, images and tables are dropped. A test covers this. |
| **Access checks in one service layer** | Route handlers and pages both call `documents.ts`. The rules themselves are pure functions in `permissions.ts`, so they're easy to test and read. |
| **404 instead of 403 for documents you can't see** | Doesn't reveal that a document id exists. |
| **Owner / editor / viewer** | Editors can edit and rename. Only owners can share, unshare or delete. That's one step past "basic access" and costs little. |
| **Optimistic concurrency** (`version` column, `UPDATE … WHERE version = ?`) | Real-time co-editing was out of scope, but silent lost updates aren't acceptable. A stale save returns 409 and the user decides what happens. |
| **Debounced autosave with one request in flight** | Feels like Docs and avoids a manual Save button. Unsent changes are re-queued on failure, network and 5xx errors retry, and leaving the page with unsaved changes asks first. |
| **Mock-but-real auth** | Seeded users and a signed httpOnly JWT cookie (`jose`). No signup or password reset, because sharing only needs distinct identities. |
| **libSQL/Turso rather than SQLite on the host's disk** | Free hosts wipe local disks on redeploy or sleep, so documents would disappear. Turso is free and persistent, and local development needs zero setup. |

## What I deliberately did not build

- **Real-time collaboration** (live cursors, merging concurrent edits). This is the biggest time sink. The upgrade path is
  Tiptap's Yjs integration plus a WebSocket provider. The version check is the honest interim answer.
- Comments, suggestion mode, version history, images inside documents, tables.
- Signup, password reset, email invites for people without an account, link sharing.
- An audit log, and a rate limiter shared across server instances (the current one counts per instance).

## Validation and error handling

- Request bodies are parsed with zod. Errors return `{ error: { code, message } }` with a matching status: 400
  validation, 401 not signed in, 403 role too low, 404 missing or not shared, 409 version conflict.
- Limits: title up to 200 characters (whitespace collapsed, empty becomes "Untitled document"), content up to 5 MB (comfortably above the 2 MB import limit),
  imports up to 2 MB. File type is checked by extension, and Word files by their signature (`PK` zip for .docx, `D0 CF 11 E0` OLE for .doc).
- The UI shows each message where it's needed: form errors inline (login, add person), action errors as toasts (create,
  import, delete, role changes), and ongoing editor states as banners (edit conflict, failed save).

## Load and abuse protection

- **Autosave** waits for an 0.8s pause, sends at most once every 3s, and saves at least every 10s during non-stop typing.
  Failed saves retry with increasing, randomised delays, so clients don't all return at once after an outage.
- **Rate limits** return 429 with `Retry-After`. Per user and minute: 300 reads, 120 saves, 120 other writes, 30 imports.
  Sign-in: 10 failures per IP and email, 100 per IP, in 15 minutes. Successful sign-ins don't count.
- Counters live in memory, so on Vercel they apply per instance. A strict global limit would need Redis or similar.

## Testing

`npm test` runs 38 Vitest tests against a fresh seeded SQLite database per test:

- `permissions.test.ts`: the access matrix.
- `documents.test.ts`: lifecycle, formatting round-trip, validation, version conflicts, privacy (404), roles,
  re-share upsert, revoke and delete.
- `import-export.test.ts`: Markdown, text, a real in-memory `.docx`, real Word 97 `.doc` files (including renamed
  files), sanitizing scripts, rejecting bad files, size limits, and Markdown export.
- `load-protection.test.ts`: sign-in and per-user rate limits, and the autosave timing rules.
- `api.test.ts`: the real route handlers end to end (login cookie → share → recipient edits → revoke → 404).

I also checked the main flows by hand in a browser: login errors, create, rename, formatting, reload persistence,
sharing as a viewer, the read-only UI, a forced conflict, and .docx, .md and .pdf imports.

## With another 2–4 hours

1. Real-time co-editing with Yjs (Hocuspocus or y-websocket), plus presence avatars.
2. Version history: snapshot on each save, with a list and restore.
3. Run the separate Playwright QA suite (71 cases, submitted alongside this repo) in CI, and add a focus trap to the share dialog.
4. Invite-by-email for people without an account, and copy-link sharing.
