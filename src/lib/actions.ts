import type { ZodError } from "zod";

export type ActionResult<T = undefined> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

export const initialActionState = null as ActionResult<unknown> | null;

export function ok<T>(message?: string, data?: T): ActionResult<T> {
  return { ok: true, message, data };
}

export function fail(error: string, fieldErrors?: Record<string, string>): ActionResult<never> {
  return { ok: false, error, fieldErrors };
}

export function fromZod(error: ZodError): ActionResult<never> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  const first = error.issues[0];
  return fail(first ? first.message : "Please check the highlighted fields.", fieldErrors);
}

/** A business-rule violation whose message is safe to show to the user. */
export class AppError extends Error {
  override name = "AppError";
}

/** MongoDB duplicate-key error (a unique index was violated). */
export function isDuplicateKey(error: unknown) {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000;
}

/** Turns database errors into a message that is safe to show. */
export function dbError(error: unknown, fallback = "Something went wrong. Please try again.") {
  if (error instanceof AppError) return fail(error.message);
  if (isDuplicateKey(error)) return fail("This already exists — please use a different value.");
  if (error) console.error("[db]", error);
  return fail(fallback);
}
