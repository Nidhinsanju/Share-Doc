"use client";

import { useRouter } from "next/navigation";

export function LogoutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={async () => {
        await fetch("/api/auth/logout", { method: "POST" });
        router.replace("/login");
      }}
      className="rounded-lg px-2.5 py-1.5 text-sm text-muted hover:bg-canvas hover:text-ink"
    >
      Sign out
    </button>
  );
}
