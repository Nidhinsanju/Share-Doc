# shareDocs

A lightweight collaborative document editor inspired by Google Docs. Create, format, import and share documents, with
owner, editor and viewer access enforced on the server.

**Live demo:** https://share-doc-jet.vercel.app

## Try it in 2 minutes

Use the one-click sign-in buttons on the login page, or sign in with the password **`demo1234`**:

| User | Email | Starts with |
|---|---|---|
| Alice | alice@example.com | Owns "Team kickoff notes" |
| Bob | bob@example.com | Can **edit** Alice's document |
| Carol | carol@example.com | Can only **view** Alice's document |

1. Sign in as Alice, create a document and type something. It saves automatically.
2. Click **Share** and add `carol@example.com` as "Can view".
3. Sign out, then sign in as Carol. The document is under **Shared with me** and is read-only.

## Run it locally

You need [Node.js](https://nodejs.org) 20.9 or newer. No database, account or configuration is required.

```bash
git clone https://github.com/Nidhinsanju/Share-Doc.git
cd Share-Doc
npm install
npm run dev
```

Open http://localhost:3000 and sign in with a demo account above. Data is stored in a local SQLite file, created on first
use; delete the `data/` folder to start again.

Run the tests with `npm test`, or `npm run check` to include type checking and linting.

## Features

- **Rich-text editor:** headings, bold, italic, underline, strikethrough, lists, quotes and undo/redo
- **Autosave** that retries after connection problems and warns you if someone else changed the document
- **File import (max 2 MB):** `.txt`, `.md`, `.docx` and `.doc` (`.doc` keeps text only). Try the files in [`samples/`](samples)
- **Sharing** by email as "Can edit" or "Can view"; owners can change or remove access
- **Export** to Markdown
- **Rate limiting** on sign-in and the API

**Left out on purpose:** real-time co-editing, comments, version history and signup. The reasons are in the
[architecture note](ARCHITECTURE.md).

## Tech stack

Next.js 16, React 19, TypeScript, Tiptap (editor), Tailwind CSS, SQLite locally and Turso in production, Vitest, Vercel.

## Deploy your own

Import the repo into Vercel and set `DATABASE_URL`, `DATABASE_AUTH_TOKEN` (from a [Turso](https://turso.tech) database) and
`SESSION_SECRET`. See [`.env.example`](.env.example). Tables and demo data are created on first use.

## More

[Architecture and trade-offs](ARCHITECTURE.md) · [How AI was used](AI_WORKFLOW.md) · [Submission checklist](SUBMISSION.md)
