import { handle } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getDocument } from "@/lib/documents";
import { exportDocumentMarkdown } from "@/lib/export";

type Ctx = { params: Promise<{ id: string }> };

/** Download a document as Markdown (anyone with view access). */
export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const doc = await getDocument(user.id, id);
  const markdown = exportDocumentMarkdown(doc.title, doc.content);
  const filename = doc.title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "document";
  return new Response(markdown, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}.md"`,
    },
  });
});
