"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiFetch } from "@/lib/client-api";

export function LoginForm({
  demoUsers,
  demoPassword,
}: {
  demoUsers: { email: string; name: string }[];
  demoPassword: string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function signIn(e: string, p: string) {
    setPending(true);
    setError(null);
    try {
      await apiFetch("/api/auth/login", { method: "POST", body: JSON.stringify({ email: e, password: p }) });
      router.replace("/");
    } catch (err) {
      setError((err as Error).message);
      setPending(false);
    }
  }

  return (
    <div className="space-y-6">
      <form
        className="space-y-4 rounded-xl border border-line bg-white p-6 shadow-sm"
        onSubmit={(e) => {
          e.preventDefault();
          signIn(email, password);
        }}
      >
        <label className="block">
          <span className="text-sm font-medium">Email</span>
          <input
            type="email"
            required
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Password</span>
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
        </label>
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark disabled:opacity-60"
        >
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>

      <div className="rounded-xl border border-dashed border-line bg-white/60 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Demo accounts</p>
        <p className="mt-1 text-xs text-muted">
          Password for all: <code className="rounded bg-white px-1 py-0.5 font-mono">{demoPassword}</code>. Sign in as
          different users to try sharing.
        </p>
        <div className="mt-3 grid gap-2">
          {demoUsers.map((u) => (
            <button
              key={u.email}
              type="button"
              disabled={pending}
              onClick={() => signIn(u.email, demoPassword)}
              className="flex items-center justify-between rounded-lg border border-line bg-white px-3 py-2 text-left text-sm hover:border-brand hover:bg-blue-50/40 disabled:opacity-60"
            >
              <span>
                <span className="font-medium">{u.name}</span>
                <span className="block text-xs text-muted">{u.email}</span>
              </span>
              <span className="text-xs font-medium text-brand">Sign in →</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
