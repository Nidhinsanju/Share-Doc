"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import Placeholder from "@tiptap/extension-placeholder";
import type { DocumentDetail } from "@/lib/documents";
import type { SessionUser } from "@/lib/auth";
import { documentExtensions } from "@/lib/editor-extensions";
import { can } from "@/lib/permissions";
import { formatRelative } from "@/lib/client-api";
import { AppHeader } from "./AppHeader";
import { RoleBadge } from "./RoleBadge";
import { Toolbar } from "./Toolbar";
import { ShareDialog } from "./ShareDialog";
import { useToast } from "./Toaster";
import { useAutosave, type SaveStatus } from "./useAutosave";

const MAX_TITLE = 200;

export function DocumentEditor({
  user,
  initial,
  notice: initialNotice = null,
}: {
  user: SessionUser;
  initial: DocumentDetail;
  notice?: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const editable = can.edit(initial.access);
  const [title, setTitle] = useState(initial.title);
  const [meta, setMeta] = useState({ updatedAt: initial.updatedAt, updatedByName: initial.updatedByName });
  const [shareOpen, setShareOpen] = useState(false);
  const [notice, setNotice] = useState(initialNotice);

  const editor = useEditor({
    extensions: [
      ...documentExtensions,
      Placeholder.configure({ placeholder: editable ? "Start writing…" : "This document is empty." }),
    ],
    content: initial.content,
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: { "aria-label": "Document body", spellcheck: "true" },
    },
    onUpdate: () => autosave.markContent(),
  });

  const autosave = useAutosave({
    docId: initial.id,
    initialVersion: initial.version,
    getContent: () => editor?.getJSON() ?? null,
    onSaved: (doc) => setMeta({ updatedAt: doc.updatedAt, updatedByName: doc.updatedByName }),
    onTitleFromServer: setTitle,
  });

  const { flush } = autosave;

  // Ctrl/Cmd+S saves immediately instead of opening the browser's "Save page" dialog.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void flush();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flush]);

  async function leave(href: string) {
    await autosave.flush();
    if (autosave.hasUnsaved()) {
      const ok = await toast.confirm({
        title: "Leave without saving?",
        message: "Your latest changes couldn't be saved and will be lost.",
        confirmLabel: "Leave",
        danger: true,
      });
      if (!ok) return;
      autosave.discard();
    }
    router.push(href);
  }

  async function exportMarkdown() {
    await autosave.flush();
    // A plain download link: the API responds with Content-Disposition: attachment.
    const a = document.createElement("a");
    a.href = `/api/documents/${initial.id}/export`;
    a.click();
  }

  return (
    <>
      <AppHeader user={user}>
        <Link
          href="/"
          onClick={(e) => {
            e.preventDefault();
            void leave("/");
          }}
          className="hidden shrink-0 rounded-md px-2 py-1 text-sm text-muted hover:bg-canvas hover:text-ink sm:block"
        >
          ← Documents
        </Link>
        <input
          value={title}
          readOnly={!editable}
          maxLength={MAX_TITLE}
          aria-label="Document title"
          placeholder="Untitled document"
          onChange={(e) => {
            setTitle(e.target.value);
            autosave.markTitle(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (!editor) return;
              editor.commands.setTextSelection(0);
              editor.view.focus(); // synchronous; Tiptap's focus() waits for an animation frame
            }
          }}
          className="min-w-0 flex-1 truncate rounded-md border border-transparent px-2 py-1 text-base font-medium outline-none hover:border-line focus:border-brand read-only:hover:border-transparent"
        />
        <SaveIndicator status={autosave.status} editable={editable} onRetry={() => void autosave.flush()} />
      </AppHeader>

      <div className="sticky top-14 z-10 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[860px] flex-wrap items-center gap-2 px-4 py-2">
          {!editable ? (
            <span className="text-sm text-muted">You can view this document but not edit it.</span>
          ) : editor ? (
            <Toolbar editor={editor} />
          ) : (
            <div className="h-8" />
          )}
          <div className="ml-auto flex items-center gap-2">
            <RoleBadge access={initial.access} />
            <button
              type="button"
              onClick={exportMarkdown}
              className="rounded-lg border border-line bg-white px-3 py-1.5 text-sm hover:bg-canvas"
              title="Download as Markdown"
            >
              Export .md
            </button>
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-dark"
            >
              {can.share(initial.access) ? "Share" : "People"}
            </button>
          </div>
        </div>
      </div>

      {notice && (
        <Banner tone="info">
          <span>{notice}</span>
          <button
            type="button"
            className="font-medium underline"
            onClick={() => {
              setNotice(null);
              router.replace(`/documents/${initial.id}`, { scroll: false }); // drop ?imported= so a reload doesn't repeat it
            }}
          >
            Dismiss
          </button>
        </Banner>
      )}
      {autosave.status === "conflict" && (
        <Banner tone="warning">
          <span>{autosave.error?.message} Your latest changes are not saved yet.</span>
          <span className="flex gap-2">
            <button
              type="button"
              className="font-medium underline"
              onClick={() => {
                autosave.discard(); // no "Leave site?" pop-up: the user already chose to drop their changes
                window.location.reload();
              }}
            >
              Discard mine &amp; load latest
            </button>
            <button type="button" className="font-medium underline" onClick={() => void autosave.overwrite()}>
              Keep my version
            </button>
          </span>
        </Banner>
      )}
      {autosave.status === "error" && autosave.error && (
        <Banner tone="error">
          <span>Couldn&apos;t save: {autosave.error.message}</span>
          {autosave.error.status === 401 ? (
            <Link href="/login" className="font-medium underline">
              Sign in again
            </Link>
          ) : (
            <button type="button" className="font-medium underline" onClick={() => void autosave.flush()}>
              Retry now
            </button>
          )}
        </Banner>
      )}

      <main className="flex-1 px-4 py-8">
        <article className="doc-content mx-auto min-h-[70vh] max-w-[816px] rounded-sm border border-line bg-white px-6 py-10 shadow-sm sm:px-16 sm:py-14">
          {editor ? <EditorContent editor={editor} /> : <EditorSkeleton />}
        </article>
        <p className="mx-auto mt-3 max-w-[816px] text-right text-xs text-muted" suppressHydrationWarning>
          Owned by {initial.owner.name} · Last edited {formatRelative(meta.updatedAt)}
          {meta.updatedByName ? ` by ${meta.updatedByName}` : ""}
        </p>
      </main>

      {shareOpen && (
        <ShareDialog
          docId={initial.id}
          docTitle={title}
          owner={initial.owner}
          canManage={can.share(initial.access)}
          currentUserId={user.id}
          onClose={() => setShareOpen(false)}
        />
      )}
    </>
  );
}

function SaveIndicator({ status, editable, onRetry }: { status: SaveStatus; editable: boolean; onRetry: () => void }) {
  if (!editable) return null;
  const map: Record<SaveStatus, [string, string]> = {
    saved: ["All changes saved", "text-muted"],
    dirty: ["Unsaved changes", "text-muted"],
    saving: ["Saving…", "text-muted"],
    error: ["Not saved", "text-red-700"],
    conflict: ["Edit conflict", "text-amber-700"],
  };
  const [label, cls] = map[status];
  return (
    <span id="save-status" role="status" aria-live="polite" className={`hidden shrink-0 text-xs sm:inline ${cls}`}>
      {status === "error" ? (
        <button type="button" onClick={onRetry} className="underline">
          {label} · retry
        </button>
      ) : (
        label
      )}
    </span>
  );
}

const BANNER_STYLES = {
  info: "bg-blue-50 text-blue-900 border-blue-200",
  warning: "bg-amber-50 text-amber-900 border-amber-200",
  error: "bg-red-50 text-red-800 border-red-200",
};

function Banner({ tone, children }: { tone: keyof typeof BANNER_STYLES; children: React.ReactNode }) {
  return (
    <div role={tone === "info" ? "note" : "alert"} className={`border-b ${BANNER_STYLES[tone]}`}>
      <div className="mx-auto flex max-w-[860px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm">
        {children}
      </div>
    </div>
  );
}

function EditorSkeleton() {
  return (
    <div className="animate-pulse space-y-3" aria-hidden>
      <div className="h-7 w-1/2 rounded bg-canvas" />
      <div className="h-4 w-full rounded bg-canvas" />
      <div className="h-4 w-5/6 rounded bg-canvas" />
    </div>
  );
}
