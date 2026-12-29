"use client";

import { useEffect, useRef, useState } from "react";
import type { ShareEntry } from "@/lib/documents";
import type { ShareRole } from "@/lib/permissions";
import { apiFetch } from "@/lib/client-api";
import { Avatar } from "./AppHeader";
import { useToast } from "./Toaster";

interface Person {
  id: string;
  name: string;
  email: string;
}

export function ShareDialog({
  docId,
  docTitle,
  owner,
  canManage,
  currentUserId,
  onClose,
}: {
  docId: string;
  docTitle: string;
  owner: Person;
  canManage: boolean;
  currentUserId: string;
  onClose: () => void;
}) {
  const [shares, setShares] = useState<ShareEntry[] | null>(null);
  const [directory, setDirectory] = useState<Person[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShareRole>("editor");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const toast = useToast();

  useEffect(() => {
    apiFetch<{ shares: ShareEntry[] }>(`/api/documents/${docId}/shares`)
      .then((r) => setShares(r.shares))
      .catch((e) => setError((e as Error).message));
    if (canManage) {
      apiFetch<{ users: Person[] }>("/api/users")
        .then((r) => setDirectory(r.users))
        .catch(() => {});
    }
  }, [docId, canManage]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    dialogRef.current?.querySelector<HTMLElement>("input, button")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  /**
   * Runs a sharing change. Success is confirmed with a toast. Errors from the "add people"
   * form stay inline next to the field; errors from row actions (role change, remove) are toasts.
   */
  async function run(
    action: () => Promise<{ shares: ShareEntry[] }>,
    success: string,
    errorPlacement: "inline" | "toast" = "toast",
  ) {
    setBusy(true);
    setError(null);
    try {
      const r = await action();
      setShares(r.shares);
      toast.success(success);
      return true;
    } catch (e) {
      if (errorPlacement === "inline") setError((e as Error).message);
      else toast.error((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const grant = (targetEmail: string, targetRole: ShareRole, message: string, errorPlacement?: "inline" | "toast") =>
    run(
      () =>
        apiFetch(`/api/documents/${docId}/shares`, {
          method: "POST",
          body: JSON.stringify({ email: targetEmail, role: targetRole }),
        }),
      message,
      errorPlacement,
    );

  const sharedIds = new Set(shares?.map((s) => s.user.id));
  const suggestions = directory.filter((u) => u.id !== owner.id && !sharedIds.has(u.id));

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 px-4 pt-[12vh]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-title"
        className="w-full max-w-lg rounded-xl bg-white shadow-xl"
      >
        <div className="border-b border-line px-5 py-4">
          <h2 id="share-title" className="truncate text-lg font-semibold">
            {canManage ? "Share" : "People with access"} “{docTitle || "Untitled document"}”
          </h2>
          {!canManage && <p className="mt-0.5 text-xs text-muted">Only the owner can change who has access.</p>}
        </div>

        <div className="space-y-4 px-5 py-4">
          {canManage && (
            <form
              className="flex flex-col gap-2 sm:flex-row"
              onSubmit={async (e) => {
                e.preventDefault();
                const target = email.trim();
                if (!target) return;
                if (await grant(target, role, `Shared "${docTitle || "Untitled document"}" with ${target}.`, "inline")) {
                  setEmail("");
                }
              }}
            >
              <input
                type="email"
                required
                list="share-suggestions"
                placeholder="Add people by email"
                aria-label="Email address"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null); // clear the inline error once the user edits the address
                }}
                className="min-w-0 flex-1 rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
              <datalist id="share-suggestions">
                {suggestions.map((u) => (
                  <option key={u.id} value={u.email}>
                    {u.name}
                  </option>
                ))}
              </datalist>
              <select
                aria-label="Access level"
                value={role}
                onChange={(e) => setRole(e.target.value as ShareRole)}
                className="rounded-lg border border-line bg-white px-2 py-2 text-sm"
              >
                <option value="editor">Can edit</option>
                <option value="viewer">Can view</option>
              </select>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark disabled:opacity-60"
              >
                Share
              </button>
            </form>
          )}

          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">People with access</p>
            <ul className="space-y-1">
              <PersonRow person={owner} you={owner.id === currentUserId}>
                <span className="text-sm text-muted">Owner</span>
              </PersonRow>
              {shares === null && !error && <li className="px-2 py-2 text-sm text-muted">Loading…</li>}
              {shares?.map((s) => (
                <PersonRow key={s.user.id} person={s.user} you={s.user.id === currentUserId}>
                  {canManage ? (
                    <span className="flex items-center gap-1">
                      <select
                        aria-label={`Access for ${s.user.name}`}
                        value={s.role}
                        disabled={busy}
                        onChange={(e) =>
                          grant(s.user.email, e.target.value as ShareRole, `${s.user.name} can now ${e.target.value === "editor" ? "edit" : "view"}.`)
                        }
                        className="rounded-md border border-transparent bg-transparent px-1 py-1 text-sm hover:border-line"
                      >
                        <option value="editor">Can edit</option>
                        <option value="viewer">Can view</option>
                      </select>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          run(
                            () => apiFetch(`/api/documents/${docId}/shares/${s.user.id}`, { method: "DELETE" }),
                            `Removed ${s.user.name}.`,
                          )
                        }
                        className="rounded-md px-2 py-1 text-sm text-muted hover:bg-red-50 hover:text-red-700"
                      >
                        Remove
                      </button>
                    </span>
                  ) : (
                    <span className="text-sm text-muted">{s.role === "editor" ? "Can edit" : "Can view"}</span>
                  )}
                </PersonRow>
              ))}
              {shares?.length === 0 && (
                <li className="px-2 py-1 text-sm text-muted">Not shared with anyone yet.</li>
              )}
            </ul>
          </div>
        </div>

        <div className="flex justify-end border-t border-line px-5 py-3">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium hover:bg-canvas">
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

function PersonRow({ person, you, children }: { person: Person; you: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-canvas/60">
      <Avatar name={person.name} size="sm" />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="truncate text-sm font-medium">
          {person.name} {you && <span className="font-normal text-muted">(you)</span>}
        </div>
        <div className="truncate text-xs text-muted">{person.email}</div>
      </div>
      {children}
    </li>
  );
}
