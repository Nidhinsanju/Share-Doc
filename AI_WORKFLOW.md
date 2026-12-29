# AI workflow note

> Review this before submitting and edit it into your own words. It describes how this build actually went.

## Tools used

- **Claude Code** (Claude Opus, in the Claude desktop app) as a pair programmer: scaffolding, the first draft of most
  code, tests, and driving a real browser to check the UI.
- The built-in browser pane, for hands-on testing of every main flow.

## Where AI materially sped things up

- **Scoping:** turned the brief into a ranked plan and a list of cuts (real-time collaboration out, viewer/editor roles
  in, version check instead of CRDTs) before any code was written.
- **Boilerplate:** route handlers, zod schemas, the SQL schema, Tailwind UI and the share dialog. These are the parts that
  are slow to type but quick to review.
- **Tests:** a first draft of the access-control matrix and the import edge cases, including building a valid `.docx`
  in memory with JSZip so the import test needs no fixture binaries.
- **Browser checks:** clicking through login, sharing, viewer mode and imports after each change.

## What was changed or rejected

These came up during this build:

- **Rejected SQLite on the server's disk** for production. Free hosts lose it on redeploy. Switched to libSQL/Turso,
  same SQL, so the live demo keeps its data.
- **Rejected storing HTML**, chose editor JSON, and validated it server-side with the editor's own schema.
- **Turned off Next 16's `cacheComponents`**, which the scaffold enabled. Every page here is per-user, and it would have
  forced Suspense boundaries around every cookie read for no benefit.
- **Toolbar bug:** the first version passed a `null` editor (it's created after the first render for SSR) into
  `useEditorState`, and the toolbar never appeared. The browser test caught it. Fixed by mounting the toolbar once the
  editor exists.
- **Focus bug:** pressing Enter in the title didn't move into the body, because Tiptap focuses inside
  `requestAnimationFrame`. Changed it to focus the ProseMirror view synchronously.
- **Import fidelity:** the `.docx` test file lost underline (mammoth ignores it by default). Added a style map and a test.
- **Export quality:** the first Markdown export produced loose, padded lists and a duplicated title. Wrote a tight
  list rule and a test.
- **`.doc` support:** the first version rejected `.doc` entirely. Added `word-extractor` (pure JS, text only) with
  file-type detection by signature, a visible "formatting not kept" notice, and real `.doc` fixtures generated with
  LibreOffice. LibreOffice isn't used in the app, because it can't run on free hosting.
- **Native pop-ups → toasts:** replaced `window.confirm` and inline message boxes with an accessible toast system
  (focus on confirm, Escape cancels, pauses on hover). The "Discard" button also triggered the browser's leave-page
  prompt, which was fixed by clearing pending changes first.
- **Autosave race:** the first draft could start two overlapping saves. Rewrote it so at most one request is in flight
  and unsent changes are re-queued on failure.

## How correctness and quality were verified

- **Automated:** `npm run check` (TypeScript strict, ESLint with React hooks rules, 33 Vitest tests) plus
  `next build`. The tests cover the rules that matter most: who can see, edit, share and delete; conflicts; and import
  sanitizing.
- **Manual, in a real browser:** each main flow was checked by clicking through it and by calling the API directly as the
  wrong user (for example, a viewer's PATCH returns 403, and a stranger gets 404 for a private doc).
- **Judgment calls stayed with me:** what to cut, the permission model, the 404-vs-403 choice, and which edge cases
  deserved tests. AI output was treated as a draft to review, not an answer.
