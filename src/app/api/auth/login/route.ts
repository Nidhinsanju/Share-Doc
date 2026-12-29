import { NextResponse } from "next/server";
import { z } from "zod";
import { handle, parseJson } from "@/lib/api";
import { setSessionCookie, verifyCredentials } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { limitLogin } from "@/lib/rate-limit";

const Body = z.object({
  email: z.string().trim().min(1, "Email is required").max(320),
  password: z.string().min(1, "Password is required").max(200),
});

export const POST = handle(async (req: Request) => {
  const { email, password } = await parseJson(req, Body);
  const attempt = limitLogin(req, email);
  const user = await verifyCredentials(email, password);
  if (!user) {
    attempt.failed();
    throw new AppError(401, "invalid_credentials", "Incorrect email or password.");
  }
  attempt.succeeded();
  await setSessionCookie(user.id);
  return NextResponse.json({ user });
});
