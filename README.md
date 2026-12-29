# Ajaia Docs

A lightweight collaborative document editor: create, format, import and share documents, with
owner / editor / viewer access enforced on the server.

**Live demo:** _add your deployment URL here_ · **Walkthrough video:** see `VIDEO_URL.txt`

## Demo accounts

All accounts use the password **`demo1234`**. The login page also has one-click sign-in buttons.

| User | Email | What they can see at first |
|---|---|---|
| Alice Anderson | alice@example.com | Owns "Team kickoff notes" |
| Bob Brooks | bob@example.com | **Editor** on Alice's doc; owns "Bob's private draft" |
| Carol Chen | carol@example.com | **Viewer** on Alice's doc (read-only) |

**A 2-minute sharing test:** sign in as Alice → open a doc → **Share** → add `carol@example.com` as "Can view".
Sign out, sign in as Carol → **Shared with me** → the doc opens read-only.

## Features

- **Documents:** create, rename (click the title), edit, delete (owner only). Autosave runs about 1s after you
  stop typing, with a "Saving… / All changes saved" indicator. Ctrl/Cmd+S saves immediately.
- **Rich text:** paragraph and headings H1 to H3, bold, italic, underline, strikethrough, bulleted and numbered lists,
  quotes, undo/redo. Markdown shortcuts (`# `, `- `, `1. `, `**bold**`) and the usual keyboard shortcuts work too.
- **File import:** upload **.txt, .md, .docx or .doc (max 2 MB)** from the dashboard and it becomes a new editable
  document.
  - **.md / .docx:** headings, bold, italic, underline, lists and quotes are kept.
  - **.doc (Word 97–2003):** imported as **text and paragraphs only**, and the editor says so after the import. No
    JavaScript library reads `.doc` formatting reliably, and converting with LibreOffice can't run on free hosting.
    For full formatting, save the file as .docx in Word first.
  - Word files are recognised by their content, so a renamed `.docx`/`.doc` still imports correctly.
  - Images, tables and other content the editor can't show are dropped. Other file types get a clear error.
- **Sharing:** the owner shares by email with **Can edit** or **Can view**, changes a role or removes access. The dashboard
  separates **My documents** from **Shared with me** and shows owner and role badges.
- **Concurrent edits:** saves use optimistic versioning. If someone else saved since you loaded the doc, you get a banner
  ("Discard mine & load latest" or "Keep my version") instead of a silent overwrite.
- **Export:** download any document you can view as Markdown.
- **Notifications:** in-app toasts for success, errors and confirmations (e.g. delete), instead of browser pop-ups.

Try the import with the files in [`samples/`](samples): `meeting-notes.md`, `checklist.txt`,
`quarterly-report.docx`, `quarterly-report.doc`, `project-brief.doc` and `unsupported.pdf` (shows the error).

## Run locally

Requirements: Node.js 20.9+ (tested on Node 26) and npm.

```bash
npm install
cp .env.example .env    # then set SESSION_SECRET (openssl rand -base64 32)
npm run dev
```

Open http://localhost:3000. The `.env` step is optional for `npm run dev`, which has working defaults, but
`npm start` needs `SESSION_SECRET`. No database setup is needed: a SQLite file is created at
`./data/local.db` and seeded with the demo users on first request. Delete the `data/` folder to reset.

```bash
npm test            # 38 unit/integration tests (Vitest)
npm run check       # typecheck + lint + tests
npm run build && npm start   # production build
```

## Deploy (Vercel + Turso, both free, no card)

1. Create the database with the [Turso CLI](https://docs.turso.tech/cli/installation), using the default libSQL engine
   (no `--tursodb` flag):
   ```bash
   turso auth signup
   turso db create ajaia-docs
   turso db show ajaia-docs            # copy the libsql://… URL
   turso db tokens create ajaia-docs   # copy the token
   ```
2. Import the GitHub repo into Vercel and add these environment variables before deploying:
   - `DATABASE_URL`: the `libsql://…` URL
   - `DATABASE_AUTH_TOKEN`: the token
   - `SESSION_SECRET`: a new random string of 32+ characters (`openssl rand -base64 32`)
3. Deploy. The schema and demo data are created automatically on the first request. If you change a variable later,
   redeploy for it to take effect.

## Project layout

```
src/app/                    pages (login, dashboard, editor) and API route handlers
src/app/api/documents/...   REST API: CRUD, shares, import, export
src/components/             editor, toolbar, share dialog, autosave hook
src/lib/permissions.ts      access rules (pure functions)
src/lib/documents.ts        document + sharing service (all access checks live here)
src/lib/import.ts / export.ts   file → document conversion and Markdown export
src/lib/db.ts               schema, seed data, libSQL client
tests/                      Vitest: permissions, services, import/export, HTTP API
```

More detail: [ARCHITECTURE.md](ARCHITECTURE.md) · [AI_WORKFLOW.md](AI_WORKFLOW.md) · [SUBMISSION.md](SUBMISSION.md)
