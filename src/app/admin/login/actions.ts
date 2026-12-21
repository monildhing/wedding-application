"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/actions";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/passwords";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { startSession } from "@/lib/session";
import { safeNextPath } from "@/lib/utils";

const schema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
  next: z.string().optional(),
});

export async function adminSignIn(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const parsed = schema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") ?? undefined,
  });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);

  const ip = await clientIp();
  if (!(await rateLimit(`admin-login:${ip}`, 10, 15 * 60)) || !(await rateLimit(`admin-login:${parsed.data.email}`, 8, 15 * 60))) {
    return fail("Too many sign-in attempts. Please wait a few minutes.");
  }

  const d = await db();
  const user = await d.users.findOne({ email: parsed.data.email }, { projection: { _id: 1, password_hash: 1 } });
  // verifyPassword takes the same time for unknown accounts, so they can't be told apart.
  if (!(await verifyPassword(parsed.data.password, user?.password_hash)) || !user) return fail("Incorrect email or password.");

  if (!(await d.admins.countDocuments({ _id: user._id }, { limit: 1 }))) return fail("This account does not have organiser access.");

  await startSession(user._id);
  const next = safeNextPath(parsed.data.next, "/admin");
  redirect(next.startsWith("/admin") ? next : "/admin");
}
