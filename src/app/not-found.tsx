import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-xl font-semibold">Document not found</h1>
      <p className="max-w-sm text-sm text-muted">
        It may have been deleted, or it hasn&apos;t been shared with you. Ask the owner to share it with your account.
      </p>
      <Link href="/" className="mt-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark">
        Back to documents
      </Link>
    </main>
  );
}
