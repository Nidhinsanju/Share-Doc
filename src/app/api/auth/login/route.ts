import { NextResponse } from "next/server";
import { z } from "zod";
import { handle, parseJson } from "@/lib/api";
import { setSessionCookie, verifyCredentials } from "@/lib/auth";
import { AppError } from "@/lib/errors";

const Body = z.object({
  email: z.string().trim().min(1, "Email is required").max(320),
  password: z.string().min(1, "Password is required").max(200),
});

export const POST = handle(async (req: Request) => {
  const { email, password } = await parseJson(req, Body);
  const user = await verifyCredentials(email, password);
  if (!user) throw new AppError(401, "invalid_credentials", "Incorrect email or password.");
  await setSessionCookie(user.id);
  return NextResponse.json({ user });
});
