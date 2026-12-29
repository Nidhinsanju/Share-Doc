import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { DEMO_PASSWORD, SEED_USERS } from "@/lib/db";
import { LoginForm } from "@/components/LoginForm";

export default async function LoginPage() {
  if (await getSessionUser()) redirect("/");
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <Logo />
          <h1 className="mt-4 text-2xl font-semibold">Sign in to Ajaia Docs</h1>
          <p className="mt-1 text-sm text-muted">Write, format and share documents with your team.</p>
        </div>
        <LoginForm demoUsers={SEED_USERS.map((u) => ({ email: u.email, name: u.name }))} demoPassword={DEMO_PASSWORD} />
      </div>
    </main>
  );
}

function Logo() {
  return (
    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-brand text-lg font-bold text-white shadow-sm">
      A
    </div>
  );
}
