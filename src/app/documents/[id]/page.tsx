import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getDocument } from "@/lib/documents";
import { AppError } from "@/lib/errors";
import { DocumentEditor } from "@/components/DocumentEditor";
import { DOC_TEXT_ONLY_WARNING } from "@/lib/import";

export default async function DocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ imported?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const { id } = await params;
  const doc = await getDocument(user.id, id).catch((err) => {
    if (err instanceof AppError && err.status === 404) return null;
    throw err;
  });
  if (!doc) notFound();
  const { imported } = await searchParams;
  const notice = imported === "text-only" && doc.access === "owner" ? DOC_TEXT_ONLY_WARNING : null;
  return <DocumentEditor user={user} initial={doc} notice={notice} />;
}
