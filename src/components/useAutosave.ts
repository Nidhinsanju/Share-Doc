"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { JSONContent } from "@tiptap/core";
import type { DocumentDetail } from "@/lib/documents";
import { ApiError, apiFetch } from "@/lib/client-api";
import { autosaveDelay, MIN_GAP_MS, retryDelay } from "@/lib/autosave-timing";

export type SaveStatus = "saved" | "dirty" | "saving" | "error" | "conflict";

/**
 * Debounced and throttled autosave with optimistic concurrency.
 *
 * - Changes are batched; at most one request is in flight at a time.
 * - Each save sends the version we last saw. A 409 means someone else saved in
 *   between: we stop and let the user choose (reload theirs / keep mine).
 * - Unsent changes are never dropped on failure; network, 5xx and 429 errors
 *   retry with increasing delays, and right away when the browser comes back online.
 */
export function useAutosave(opts: {
  docId: string;
  initialVersion: number;
  getContent: () => JSONContent | null;
  onSaved: (doc: DocumentDetail) => void;
  onTitleFromServer?: (title: string) => void;
}) {
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [error, setError] = useState<ApiError | null>(null);

  const version = useRef(opts.initialVersion);
  const pendingTitle = useRef<string | undefined>(undefined);
  const contentDirty = useRef(false);
  const inFlight = useRef<Promise<void> | null>(null);
  const blocked = useRef(false); // true while in conflict / permission error
  const dirtySince = useRef<number | null>(null); // when the oldest unsent change was made
  const notBefore = useRef(0); // autosave waits until then (throttle, or backoff after a failure)
  const failures = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const optsRef = useRef(opts);
  useEffect(() => {
    optsRef.current = opts;
  });

  // Self-reference for retries/rescheduling without referencing `flush` before it exists.
  const flushRef = useRef<() => Promise<void>>(async () => {});

  const hasPending = () => pendingTitle.current !== undefined || contentDirty.current;

  const scheduleSave = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    const now = Date.now();
    dirtySince.current ??= now;
    const delay = autosaveDelay({ now, dirtySince: dirtySince.current, notBefore: notBefore.current });
    timer.current = setTimeout(() => void flushRef.current(), delay);
  }, []);

  /** Saves now, skipping the debounce and throttle (timer fired, Ctrl+S, leaving the page, Retry). */
  const flush = useCallback(async (): Promise<void> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    while (inFlight.current) await inFlight.current;
    if (blocked.current || !hasPending()) return;

    const title = pendingTitle.current;
    const sendContent = contentDirty.current;
    pendingTitle.current = undefined;
    contentDirty.current = false;
    dirtySince.current = null;
    notBefore.current = Date.now() + MIN_GAP_MS;
    const content = sendContent ? optsRef.current.getContent() : undefined;

    setStatus("saving");
    const run = (async () => {
      try {
        const { document } = await apiFetch<{ document: DocumentDetail }>(`/api/documents/${optsRef.current.docId}`, {
          method: "PATCH",
          body: JSON.stringify({ title, content: content ?? undefined, baseVersion: version.current }),
        });
        version.current = document.version;
        failures.current = 0;
        optsRef.current.onSaved(document);
        setError(null);
        setStatus(hasPending() ? "dirty" : "saved");
      } catch (e) {
        // Put the unsent changes back; anything typed meanwhile is newer and wins.
        if (title !== undefined && pendingTitle.current === undefined) pendingTitle.current = title;
        if (sendContent) contentDirty.current = true;
        const err = e instanceof ApiError ? e : new ApiError(0, "unknown", String(e));
        setError(err);
        if (err.status === 409) {
          blocked.current = true;
          setStatus("conflict");
        } else if (err.status === 403 || err.status === 404 || err.status === 401) {
          blocked.current = true;
          setStatus("error");
        } else {
          setStatus("error");
          failures.current++;
          notBefore.current = Date.now() + retryDelay(failures.current, Number(err.details?.retryAfterSeconds ?? 0));
        }
      }
    })();
    inFlight.current = run;
    await run;
    inFlight.current = null;
    if (!blocked.current && hasPending()) scheduleSave();
  }, [scheduleSave]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const schedule = useCallback(() => {
    if (blocked.current) return;
    setStatus((s) => (s === "saving" ? s : "dirty"));
    scheduleSave();
  }, [scheduleSave]);

  const markTitle = useCallback(
    (title: string) => {
      pendingTitle.current = title;
      schedule();
    },
    [schedule],
  );

  const markContent = useCallback(() => {
    contentDirty.current = true;
    schedule();
  }, [schedule]);

  /** Conflict resolution: adopt the server's latest version number and re-send our changes. */
  const overwrite = useCallback(async () => {
    const { document } = await apiFetch<{ document: DocumentDetail }>(`/api/documents/${optsRef.current.docId}`);
    version.current = document.version;
    // Adopt their title unless we have our own unsaved rename; our body content wins.
    if (pendingTitle.current === undefined) optsRef.current.onTitleFromServer?.(document.title);
    blocked.current = false;
    contentDirty.current = true;
    await flush();
  }, [flush]);

  /** Conflict resolution: throw away our unsaved changes (so leaving doesn't prompt). */
  const discard = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    pendingTitle.current = undefined;
    contentDirty.current = false;
    blocked.current = true;
  }, []);

  useEffect(() => {
    const onOnline = () => void flush();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [flush]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasPending() || inFlight.current) {
        e.preventDefault();
        void flush();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [flush]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return { status, error, markTitle, markContent, flush, overwrite, discard, hasUnsaved: hasPending };
}
