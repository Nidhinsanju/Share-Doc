import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createDocument } from "@/lib/documents";
import { badRequest } from "@/lib/errors";
import { convertFileToDocument } from "@/lib/import";

/** Upload a .txt / .md / .docx / .doc file and turn it into a new editable document. */
export const POST = handle(async (req: Request) => {
  const user = await requireUser("import");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw badRequest("Expected a multipart form upload.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw badRequest("Attach a file in the \"file\" field.");
  const { title, content, warnings } = await convertFileToDocument({
    name: file.name,
    bytes: new Uint8Array(await file.arrayBuffer()),
  });
  const doc = await createDocument(user.id, { title, content });
  return NextResponse.json({ document: doc, warnings }, { status: 201 });
});
