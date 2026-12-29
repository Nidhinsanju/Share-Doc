"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { DocumentDetail, DocumentSummary } from "@/lib/documents";
import { apiFetch, formatRelative } from "@/lib/client-api";
import { Avatar } from "./AppHeader";
import { RoleBadge } from "./RoleBadge";
import { useToast } from "./Toaster";

type Tab = "owned" | "shared";
const ACCEPT = ".txt,.md,.markdown,.docx,.doc";
const MAX_IMPORT_MB = 2;

export function Dashboard({ initial }: { initial: { owned: DocumentSummary[]; shared: DocumentSummary[] } }) {
  const router = useRouter();
  const [docs, setDocs] = useState(initial);
  const [tab, setTab] = useState<Tab>("owned");
  const [busy, setBusy] = useState<null | "create" | "import">(null);
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);

  async function createDoc() {
    setBusy("create");
    try {
      const { document } = await apiFetch<{ document: DocumentDetail }>("/api/documents", {
        method: "POST",
        body: JSON.stringify({}),
      });
      router.push(`/documents/${document.id}`);
    } catch (err) {
      toast.error(`Couldn't create a document: ${(err as Error).message}`);
      setBusy(null);
    }
  }

  async function importFile(file: File) {
    if (file.size > MAX_IMPORT_MB * 1024 * 1024) {
      toast.error(`"${file.name}" is larger than ${MAX_IMPORT_MB} MB.`);
      return;
    }
    setBusy("import");
    try {
      const form = new FormData();
      form.append("file", file);
      const { document, warnings } = await apiFetch<{ document: DocumentDetail; warnings: string[] }>(
        "/api/documents/import",
        { method: "POST", body: form },
      );
      // Tell the editor to explain what the import couldn't keep (e.g. .doc formatting).
      router.push(`/documents/${document.id}${warnings.length ? "?imported=text-only" : ""}`);
    } catch (err) {
      toast.error(`Couldn't import "${file.name}": ${(err as Error).message}`);
      setBusy(null);
    }
  }

  async function deleteDoc(doc: DocumentSummary) {
    const ok = await toast.confirm({
      title: `Delete "${doc.title}"?`,
      message: "This can't be undone, and people it's shared with will lose access.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/documents/${doc.id}`, { method: "DELETE" });
      setDocs((d) => ({ ...d, owned: d.owned.filter((x) => x.id !== doc.id) }));
      toast.success(`Deleted "${doc.title}".`);
    } catch (err) {
      toast.error(`Couldn't delete "${doc.title}": ${(err as Error).message}`);
    }
  }

  const list = docs[tab];

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Documents</h1>
          <p className="mt-1 text-sm text-muted">Create a document, or import a .txt, .md, .docx or .doc file (max 2 MB).</p>
        </div>
        <div className="flex gap-2">
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPT}
            className="hidden"
            data-testid="import-input"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) importFile(f);
            }}
          />
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => fileInput.current?.click()}
            className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium hover:bg-canvas disabled:opacity-60"
          >
            {busy === "import" ? "Importing…" : "Import file"}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={createDoc}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-dark disabled:opacity-60"
          >
            {busy === "create" ? "Creating…" : "+ New document"}
          </button>
        </div>
      </div>

      <div role="tablist" className="mt-6 flex gap-1 border-b border-line">
        {(
          [
            ["owned", "My documents", docs.owned.length],
            ["shared", "Shared with me", docs.shared.length],
          ] as const
        ).map(([key, label, count]) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-medium ${
              tab === key ? "border-brand text-brand" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {label}
            <span className="ml-2 rounded-full bg-canvas px-2 py-0.5 text-xs text-muted">{count}</span>
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <EmptyState tab={tab} />
      ) : (
        <ul className="mt-4 divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
          {list.map((doc) => (
            <li key={doc.id} className="group flex items-center gap-4 px-4 py-3 hover:bg-canvas/60">
              <DocIcon />
              <div className="min-w-0 flex-1">
                <Link href={`/documents/${doc.id}`} className="block truncate font-medium hover:text-brand">
                  {doc.title}
                </Link>
                <p className="mt-0.5 truncate text-xs text-muted" suppressHydrationWarning>
                  Edited {formatRelative(doc.updatedAt)}
                  {doc.updatedByName ? ` by ${doc.updatedByName}` : ""}
                </p>
              </div>
              {tab === "shared" && (
                <span className="hidden items-center gap-2 text-xs text-muted sm:flex">
                  <Avatar name={doc.owner.name} size="sm" />
                  <span>Owned by {doc.owner.name}</span>
                </span>
              )}
              <RoleBadge access={doc.access} />
              {doc.access === "owner" && (
                <button
                  type="button"
                  onClick={() => deleteDoc(doc)}
                  aria-label={`Delete ${doc.title}`}
                  className="rounded-md px-2 py-1 text-xs text-muted hover:bg-red-50 hover:text-red-700 sm:opacity-0 sm:focus:opacity-100 sm:group-hover:opacity-100"
                >
                  Delete
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

function EmptyState({ tab }: { tab: Tab }) {
  return (
    <div className="mt-4 rounded-xl border border-dashed border-line bg-white px-6 py-14 text-center">
      <p className="font-medium">{tab === "owned" ? "No documents yet" : "Nothing shared with you yet"}</p>
      <p className="mt-1 text-sm text-muted">
        {tab === "owned"
          ? "Create a new document or import a file to get started."
          : "When a teammate shares a document with you, it shows up here."}
      </p>
    </div>
  );
}

function DocIcon() {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-brand">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <path d="M14 3v5h5M9 13h6M9 17h6" />
      </svg>
    </span>
  );
}
