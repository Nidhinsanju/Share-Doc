import { NextResponse } from "next/server";
import { z } from "zod";
import { handle, parseJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { deleteDocument, getDocument, updateDocument } from "@/lib/documents";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  return NextResponse.json({ document: await getDocument(user.id, id) });
});

const PatchBody = z
  .object({
    title: z.string().optional(),
    content: z.unknown().optional(),
    baseVersion: z.number().int().positive(),
  })
  .refine((b) => b.title !== undefined || b.content !== undefined, "Provide a title or content to update.");

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const user = await requireUser("save");
  const { id } = await params;
  const body = await parseJson(req, PatchBody);
  return NextResponse.json({ document: await updateDocument(user.id, id, body) });
});

export const DELETE = handle(async (_req: Request, { params }: Ctx) => {
  const user = await requireUser("write");
  const { id } = await params;
  await deleteDocument(user.id, id);
  return NextResponse.json({ ok: true });
});
