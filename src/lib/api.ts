import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { AppError, badRequest } from "./errors";

/** Wraps a route handler so every failure becomes a consistent JSON error. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof AppError) {
        return NextResponse.json(
          { error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } },
          {
            status: err.status,
            headers: err.status === 429 ? { "Retry-After": String(err.details?.retryAfterSeconds ?? 60) } : undefined,
          },
        );
      }
      if (err instanceof ZodError) {
        const issue = err.issues[0];
        const path = issue?.path.join(".");
        return NextResponse.json(
          { error: { code: "bad_request", message: path ? `${path}: ${issue.message}` : issue?.message } },
          { status: 400 },
        );
      }
      console.error(err);
      return NextResponse.json(
        { error: { code: "internal", message: "Something went wrong on our side. Please try again." } },
        { status: 500 },
      );
    }
  };
}

export async function parseJson<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw badRequest("Request body must be valid JSON.");
  }
  return schema.parse(body);
}
