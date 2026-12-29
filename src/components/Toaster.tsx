"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

/**
 * In-app toasts, replacing native alert()/confirm() pop-ups.
 * - success / info / error: auto-dismiss (paused while hovered or focused), with a close button.
 * - confirm: stays until the user chooses; resolves to true/false. Escape cancels.
 * Screen readers: errors and confirmations are announced assertively, the rest politely.
 */

type Tone = "success" | "info" | "error";

interface ToastItem {
  id: number;
  tone: Tone | "confirm";
  title?: string;
  message: string;
  confirm?: { label: string; danger: boolean; resolve: (ok: boolean) => void };
}

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}

interface ToastApi {
  success: (message: string) => void;
  info: (message: string) => void;
  error: (message: string) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const ToastContext = createContext<ToastApi | null>(null);

const DURATION: Record<Tone, number> = { success: 4000, info: 5000, error: 7000 };
const MAX_VISIBLE = 4;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number, confirmed = false) => {
    setToasts((list) => {
      list.find((t) => t.id === id)?.confirm?.resolve(confirmed);
      return list.filter((t) => t.id !== id);
    });
  }, []);

  const push = useCallback((item: Omit<ToastItem, "id">) => {
    const id = nextId.current++;
    setToasts((list) => {
      const next = [...list, { ...item, id }];
      // Drop the oldest plain toasts if too many pile up; never drop a pending confirmation.
      while (next.length > MAX_VISIBLE) {
        const i = next.findIndex((t) => t.tone !== "confirm");
        if (i === -1) break;
        next.splice(i, 1);
      }
      return next;
    });
    return id;
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      success: (message) => void push({ tone: "success", message }),
      info: (message) => void push({ tone: "info", message }),
      error: (message) => void push({ tone: "error", message }),
      confirm: ({ title, message, confirmLabel = "Confirm", danger = false }) =>
        new Promise<boolean>((resolve) => {
          push({ tone: "confirm", title, message, confirm: { label: confirmLabel, danger, resolve } });
        }),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-label="Notifications"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 p-4 sm:items-end sm:p-6"
      >
        {toasts.map((t) => (
          <Toast key={t.id} toast={t} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}

const STYLES: Record<ToastItem["tone"], { box: string; icon: string; path: string }> = {
  success: { box: "border-emerald-200", icon: "bg-emerald-100 text-emerald-700", path: "M5 12.5l4.5 4.5L19 7.5" },
  info: { box: "border-blue-200", icon: "bg-blue-100 text-brand", path: "M12 8h.01M11 12h1v5h1" },
  error: { box: "border-red-200", icon: "bg-red-100 text-red-700", path: "M12 7v6m0 4h.01" },
  confirm: { box: "border-amber-200", icon: "bg-amber-100 text-amber-800", path: "M12 7v6m0 4h.01" },
};

function Toast({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: number, confirmed?: boolean) => void }) {
  const [paused, setPaused] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const isConfirm = toast.tone === "confirm";

  // Auto-dismiss plain toasts; pause while the pointer or keyboard focus is on them.
  useEffect(() => {
    if (isConfirm || paused) return;
    const timer = setTimeout(() => onDismiss(toast.id), DURATION[toast.tone as Tone]);
    return () => clearTimeout(timer);
  }, [isConfirm, paused, toast.id, toast.tone, onDismiss]);

  // Confirmations take focus (like a dialog would) and cancel on Escape.
  useEffect(() => {
    if (!isConfirm) return;
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onDismiss(toast.id, false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isConfirm, toast.id, onDismiss]);

  const s = STYLES[toast.tone];
  const assertive = toast.tone === "error" || isConfirm;

  return (
    <div
      role={isConfirm ? "alertdialog" : toast.tone === "error" ? "alert" : "status"}
      aria-live={assertive ? "assertive" : "polite"}
      aria-label={toast.title ?? toast.message}
      data-toast={toast.tone}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`toast-in pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border bg-white p-4 text-sm shadow-lg ${s.box}`}
    >
      <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${s.icon}`} aria-hidden>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d={s.path} />
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        {toast.title && <p className="font-semibold text-ink">{toast.title}</p>}
        <p className={`break-words ${toast.title ? "mt-0.5 text-muted" : "text-ink"}`}>{toast.message}</p>
        {toast.confirm && (
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => onDismiss(toast.id, false)}
              className="rounded-lg px-3 py-1.5 font-medium text-ink hover:bg-canvas"
            >
              Cancel
            </button>
            <button
              ref={confirmRef}
              type="button"
              onClick={() => onDismiss(toast.id, true)}
              className={`rounded-lg px-3 py-1.5 font-medium text-white ${
                toast.confirm.danger ? "bg-red-600 hover:bg-red-700" : "bg-brand hover:bg-brand-dark"
              }`}
            >
              {toast.confirm.label}
            </button>
          </div>
        )}
      </div>
      {!isConfirm && (
        <button
          type="button"
          aria-label="Dismiss notification"
          onClick={() => onDismiss(toast.id)}
          className="-m-1 rounded-md p-1 text-muted hover:bg-canvas hover:text-ink"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      )}
    </div>
  );
}
