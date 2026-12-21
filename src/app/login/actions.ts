"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { db } from "@/lib/db";
import { issueOtp, verifyOtp as checkOtp } from "@/lib/otp";
import { toE164 } from "@/lib/phone";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { startSession } from "@/lib/session";
import { ensureGuestUser } from "@/lib/users";
import { safeNextPath } from "@/lib/utils";

const NOT_FOUND =
  "We couldn't find an invitation for this number. Please open the link shared with you on WhatsApp, or contact the family.";

/** Guests on the list with this number (signed-in one, then the primary contact, first) and the organiser who owns it. */
async function findPhoneOwners(phone: string) {
  const d = await db();
  const [guests, admin] = await Promise.all([
    d.guests
      .find({ phone }, { projection: { _id: 0, id: 1, auth_user_id: 1, phone: 1 } })
      .sort({ is_primary: -1, sort_order: 1 })
      .limit(5)
      .toArray(),
    d.admins.findOne({ phone }, { projection: { _id: 1 } }),
  ]);
  return { guest: guests.find((g) => g.auth_user_id) ?? guests[0] ?? null, adminUserId: admin?._id ?? null };
}

/** Where a signed-in guest lands: the requested invitation page, or the invitation home. */
const guestLanding = (next: string | undefined) => {
  const path = safeNextPath(next, "/invite");
  return path.startsWith("/invite") ? path : "/invite";
};

/**
 * First step of phone sign-in. A number on the guest list signs in right away,
 * without a code. Organisers still confirm with a code, because their account
 * opens the admin portal.
 */
export async function requestOtp(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult<{ phone: string }>> {
  const country = String(formData.get("country") ?? "IN");
  const phone = toE164(String(formData.get("phone") ?? ""), country);
  if (!phone) return fail("Please enter a valid mobile number.", { phone: "Enter a valid mobile number" });
  const next = formData.get("next") ? String(formData.get("next")) : undefined;

  const ip = await clientIp();
  const [byPhone, byIp] = await Promise.all([
    rateLimit(`otp:phone:${phone}`, 5, 15 * 60),
    rateLimit(`otp:ip:${ip}`, 20, 15 * 60),
  ]);
  if (!byPhone || !byIp) return fail("Too many attempts. Please wait a few minutes and try again.");

  const { guest, adminUserId } = await findPhoneOwners(phone);
  if (!guest && !adminUserId) return fail(NOT_FOUND);

  if (guest && !adminUserId) {
    let userId: string;
    try {
      userId = await ensureGuestUser(guest);
    } catch (e) {
      console.error("[login] account provisioning failed", e);
      return fail("We couldn't prepare your login right now. Please try again shortly.");
    }
    // The guest's account can still be an organiser's (linked earlier, or found by phone): that one needs a code.
    const d = await db();
    if (!(await d.admins.countDocuments({ _id: userId }, { limit: 1 }))) {
      await startSession(userId);
      redirect(guestLanding(next));
    }
  }

  const sent = await issueOtp(phone);
  if (!sent.ok) {
    if (sent.reason === "too_soon") return fail("Please wait a minute before requesting another code.");
    return fail("We couldn't send the code. Please check the number or try again shortly.");
  }

  return ok(undefined, { phone });
}

const verifySchema = z.object({
  phone: z.string().regex(/^\+[1-9]\d{6,14}$/),
  code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code"),
  next: z.string().optional(),
});

export async function verifyOtp(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const parsed = verifySchema.safeParse({
    phone: formData.get("phone"),
    code: String(formData.get("code") ?? "").replace(/\D/g, ""),
    next: formData.get("next") ?? undefined,
  });
  if (!parsed.success) return fail("Please enter the 6-digit code.", { code: "Enter the 6-digit code" });
  const { phone, code } = parsed.data;

  if (!(await rateLimit(`otp-verify:${phone}`, 10, 15 * 60))) {
    return fail("Too many attempts. Please request a new code in a few minutes.");
  }
  if (!(await checkOtp(phone, code))) return fail("That code is incorrect or has expired. Please try again.", { code: "Incorrect code" });

  const { guest, adminUserId } = await findPhoneOwners(phone);
  if (!guest && !adminUserId) return fail(NOT_FOUND);

  // Someone who is both an organiser and a guest gets the side they asked for (the organiser sign-in links to ?next=/admin).
  const wantsAdmin = parsed.data.next?.startsWith("/admin") ?? false;
  let userId: string;
  try {
    userId = adminUserId && (wantsAdmin || !guest) ? adminUserId : await ensureGuestUser(guest!);
  } catch (e) {
    console.error("[otp] account provisioning failed", e);
    return fail("We couldn't prepare your login right now. Please try again shortly.");
  }
  await startSession(userId);

  const d = await db();
  const [isGuest, isAdmin] = await Promise.all([
    d.guests.countDocuments({ auth_user_id: userId }, { limit: 1 }),
    d.admins.countDocuments({ _id: userId }, { limit: 1 }),
  ]);
  const next = (fallback: string) => safeNextPath(parsed.data.next, fallback);
  if (isAdmin && wantsAdmin) redirect(next("/admin"));
  if (isGuest) redirect(guestLanding(parsed.data.next));
  if (isAdmin) redirect(next("/admin").startsWith("/admin") ? next("/admin") : "/admin");
  return fail(NOT_FOUND);
}
