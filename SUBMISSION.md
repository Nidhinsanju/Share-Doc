# Submission

## Links

- **Live product:** https://share-doc-jet.vercel.app
- **Walkthrough video:** in `VIDEO_URL.txt`
- **Demo accounts:** alice@example.com, bob@example.com, carol@example.com. Password `demo1234` for all
  (one-click buttons on the login page).

## What's included

| Item | Where |
|---|---|
| Source code | `src/`, `tests/`, config files |
| Setup and run instructions | `README.md` |
| Architecture note | `ARCHITECTURE.md` |
| AI workflow note | `AI_WORKFLOW.md` |
| This file | `SUBMISSION.md` |
| Walkthrough video URL | `VIDEO_URL.txt` |
| Sample files for testing import | `samples/` (.md, .txt, .docx, .doc, plus a .pdf that should be rejected) |
| Env var template (local and deployment) | `.env.example` |

## Status

**Working end to end**
- Sign in as seeded users. Create, rename, edit and delete documents. Autosave, and everything persists across reloads.
- Rich text: headings H1 to H3, bold, italic, underline, strikethrough, bulleted and numbered lists, quotes, undo/redo.
- Import .txt / .md / .docx / .doc (≤ 2 MB) as a new document (.doc keeps text only, and the user is told). Other types are rejected with a clear message.
- Sharing by email with Can edit / Can view, changing roles and removing access. Enforced on the server.
- "My documents" vs "Shared with me", with owner and role badges.
- Edit-conflict detection with a choice of how to resolve it.
- Markdown export (stretch).
- 38 unit/integration tests (`npm test`), plus a separate 71-case black-box QA suite (API and real Chrome) with a written report (`TEST_REPORT.md`). The suite is not in this repo; it is in the `qa-tests` folder of the shared Google Drive folder.

**Intentionally not built** (reasons in ARCHITECTURE.md)
- Real-time co-editing and presence, comments, version history, images and tables, signup or invites for new users.

**Next 2–4 hours**
1. Real-time collaboration with Yjs and presence avatars.
2. Version history with restore.
3. Run the existing Playwright QA suite in CI on every push.
