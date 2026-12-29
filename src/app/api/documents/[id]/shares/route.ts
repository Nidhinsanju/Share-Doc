import { NextResponse } from "next/server";
import { z } from "zod";
import { handle, parseJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { listShares, shareDocument } from "@/lib/documents";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  return NextResponse.json({ shares: await listShares(user.id, id) });
});

const ShareBody = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  role: z.enum(["viewer", "editor"]),
});

export const POST = handle(async (req: Request, { params }: Ctx) => {
  const user = await requireUser("write");
  const { id } = await params;
  const body = await parseJson(req, ShareBody);
  return NextResponse.json({ shares: await shareDocument(user.id, id, body) });
});
