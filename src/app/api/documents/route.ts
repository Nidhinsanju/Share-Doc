import { NextResponse } from "next/server";
import { z } from "zod";
import { handle, parseJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createDocument, listDocuments } from "@/lib/documents";

export const GET = handle(async () => {
  const user = await requireUser();
  return NextResponse.json(await listDocuments(user.id));
});

const CreateBody = z.object({ title: z.string().optional() });

export const POST = handle(async (req: Request) => {
  const user = await requireUser("write");
  const body = await parseJson(req, CreateBody);
  const doc = await createDocument(user.id, { title: body.title });
  return NextResponse.json({ document: doc }, { status: 201 });
});
