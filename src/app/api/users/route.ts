import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { listUsers, requireUser } from "@/lib/auth";

/** Directory of teammates, used for share suggestions. */
export const GET = handle(async () => {
  await requireUser();
  return NextResponse.json({ users: await listUsers() });
});
