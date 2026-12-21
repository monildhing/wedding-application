"use server";

import type { ClientSession } from "mongodb";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AppError, dbError, fail, fromZod, isDuplicateKey, ok, type ActionResult } from "@/lib/actions";
import { logActivity } from "@/lib/activity";
import { requireAdmin } from "@/lib/auth";
import { SETTINGS_ID, db, nowIso, transaction } from "@/lib/db";
import { toE164 } from "@/lib/phone";
import { endUserSessions } from "@/lib/session";
import { createUser, updateUser } from "@/lib/users";
import { isSafeHttpUrl, nullIfEmpty } from "@/lib/utils";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date").nullable();
const text = (max: number) => z.string().trim().max(max).nullable();

function isTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const settingsSchema = z
  .object({
    groom_name: z.string().trim().min(1, "Required").max(60),
    groom_full_name: text(120),
    groom_parents: text(200),
    bride_name: z.string().trim().min(1, "Required").max(60),
    bride_full_name: text(120),
    bride_parents: text(200),
    hashtag: text(60),
    start_date: date,
    end_date: date,
    city: text(80),
    venue_name: text(120),
    venue_address: text(300),
    venue_map_url: z.string().nullable().refine((v) => v === null || isSafeHttpUrl(v), "Enter a full link starting with https://"),
    timezone: z.string().refine(isTimeZone, "Unknown time zone"),
    rsvp_deadline: date,
    welcome_title: text(120),
    welcome_message: text(2000),
    invitation_quote: text(400),
    rsvp_open: z.boolean(),
    travel_edits_open: z.boolean(),
    show_room_numbers: z.boolean(),
    support_name: text(80),
    support_phone: z.string().nullable(),
    default_country: z.string().regex(/^[A-Z]{2}$/, "Use a 2-letter country code"),
    magic_link_ttl_days: z.coerce.number().int().min(1, "At least 1 day").max(365, "At most 365 days"),
    arrival_points: z.array(z.string().max(120)).max(30, "Up to 30 places"),
    expected_guests: z.coerce.number().int().min(0).max(100000).nullable(),
    expected_rooms: z.coerce.number().int().min(0).max(100000).nullable(),
  })
  .refine((v) => !v.start_date || !v.end_date || v.end_date >= v.start_date, {
    path: ["end_date"],
    message: "The last day must be on or after the first day",
  });

export async function saveSettings(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const country = String(formData.get("default_country") ?? "IN").trim().toUpperCase();
  const supportRaw = nullIfEmpty(formData.get("support_phone"));
  const support = supportRaw ? toE164(supportRaw, country) : null;
  if (supportRaw && !support) return fail("Invalid helpline number.", { support_phone: "Enter a valid mobile number" });
  const num = (k: string) => nullIfEmpty(formData.get(k));

  const parsed = settingsSchema.safeParse({
    groom_name: formData.get("groom_name"),
    groom_full_name: nullIfEmpty(formData.get("groom_full_name")),
    groom_parents: nullIfEmpty(formData.get("groom_parents")),
    bride_name: formData.get("bride_name"),
    bride_full_name: nullIfEmpty(formData.get("bride_full_name")),
    bride_parents: nullIfEmpty(formData.get("bride_parents")),
    hashtag: nullIfEmpty(formData.get("hashtag")),
    start_date: nullIfEmpty(formData.get("start_date")),
    end_date: nullIfEmpty(formData.get("end_date")),
    city: nullIfEmpty(formData.get("city")),
    venue_name: nullIfEmpty(formData.get("venue_name")),
    venue_address: nullIfEmpty(formData.get("venue_address")),
    venue_map_url: nullIfEmpty(formData.get("venue_map_url")),
    timezone: String(formData.get("timezone") ?? "Asia/Kolkata"),
    rsvp_deadline: nullIfEmpty(formData.get("rsvp_deadline")),
    welcome_title: nullIfEmpty(formData.get("welcome_title")),
    welcome_message: nullIfEmpty(formData.get("welcome_message")),
    invitation_quote: nullIfEmpty(formData.get("invitation_quote")),
    rsvp_open: formData.get("rsvp_open") === "on",
    travel_edits_open: formData.get("travel_edits_open") === "on",
    show_room_numbers: formData.get("show_room_numbers") === "on",
    support_name: nullIfEmpty(formData.get("support_name")),
    support_phone: support,
    default_country: country,
    magic_link_ttl_days: formData.get("magic_link_ttl_days") || 60,
    arrival_points: [
      ...new Set(
        String(formData.get("arrival_points") ?? "")
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ],
    expected_guests: num("expected_guests"),
    expected_rooms: num("expected_rooms"),
  });
  if (!parsed.success) return fromZod(parsed.error);

  try {
    await (await db()).settings.updateOne({ _id: SETTINGS_ID }, { $set: { ...parsed.data, updated_by: user.id, updated_at: nowIso() } });
  } catch (e) {
    return dbError(e);
  }
  await logActivity({ actorUserId: user.id, actorType: "admin", action: "settings.update", summary: "Updated wedding settings" });
  revalidatePath("/", "layout");
  return ok("Settings saved");
}

/* ------------------------------------------------------------------ admins */

const adminSchema = z
  .object({
    full_name: z.string().trim().min(2, "Enter a name").max(80),
    email: z.string().trim().toLowerCase().email("Invalid email").nullable(),
    password: z.string().nullable(),
    phone: z.string().nullable(),
    role: z.enum(["admin", "owner"]),
  })
  .refine((v) => v.email || v.phone, { path: ["email"], message: "Add an email or a mobile number" })
  .refine((v) => !v.email || (v.password && v.password.length >= 10), {
    path: ["password"],
    message: "Use at least 10 characters",
  });

/** Creates an organiser account, or gives organiser access to an existing account with the same email or mobile. */
export async function createAdmin(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const { user, admin: me } = await requireAdmin();
  const phoneRaw = nullIfEmpty(formData.get("phone"));
  const phone = phoneRaw ? toE164(phoneRaw) : null;
  if (phoneRaw && !phone) return fail("Invalid mobile number.", { phone: "Enter a valid mobile number" });

  const parsed = adminSchema.safeParse({
    full_name: formData.get("full_name"),
    email: nullIfEmpty(formData.get("email")),
    password: nullIfEmpty(formData.get("password")),
    phone,
    role: formData.get("role") ?? "admin",
  });
  if (!parsed.success) return fromZod(parsed.error);
  const input = parsed.data;
  if (input.role === "owner" && me.role !== "owner") return fail("Only an owner can add another owner.");

  const d = await db();
  // The person may already have an account (for example as a guest). Reuse it.
  const matches = await d.users
    .find({ $or: [...(input.email ? [{ email: input.email }] : []), ...(input.phone ? [{ phone: input.phone }] : [])] })
    .toArray();
  if (matches.length > 1) return fail("That email and mobile number belong to two different accounts.");
  const existing = matches[0];

  let userId: string;
  try {
    if (existing) {
      if (await d.admins.countDocuments({ _id: existing._id }, { limit: 1 })) return fail("This person is already an organiser.");
      await updateUser(existing._id, {
        email: input.email && input.email !== existing.email ? input.email : undefined,
        phone: input.phone && input.phone !== existing.phone ? input.phone : undefined,
        password: input.email && input.password ? input.password : undefined,
      });
      userId = existing._id;
    } else {
      userId = await createUser({ email: input.email, phone: input.phone, password: input.email ? input.password : null });
    }
  } catch (e) {
    return dbError(e);
  }

  try {
    await d.admins.insertOne({
      _id: userId,
      user_id: userId,
      full_name: input.full_name,
      email: input.email,
      phone: input.phone,
      role: input.role,
      created_by: user.id,
      created_at: nowIso(),
    });
  } catch (e) {
    if (!existing) await d.users.deleteOne({ _id: userId });
    return isDuplicateKey(e) ? fail("This person is already an organiser.") : dbError(e);
  }

  await logActivity({
    actorUserId: user.id,
    actorType: "admin",
    action: "admin.create",
    summary: `Added ${input.full_name} as ${input.role}`,
  });
  revalidatePath("/admin/settings");
  return ok(`${input.full_name} can now sign in`);
}

/**
 * Runs a change to the organiser list that must leave at least one owner.
 * Every owner document is written inside the transaction, so two concurrent
 * changes (say, two owners demoting each other) conflict instead of both
 * succeeding.
 */
async function keepingAnOwner(change: (session: ClientSession) => Promise<void>) {
  await transaction(async (session) => {
    const d = await db();
    await d.admins.updateMany({ role: "owner" }, { $inc: { owner_guard: 1 } }, { session });
    await change(session);
    if (!(await d.admins.countDocuments({ role: "owner" }, { session }))) throw new AppError("The last owner cannot be removed.");
  });
}

export async function setAdminRole(userId: string, role: "admin" | "owner"): Promise<ActionResult> {
  const { user, admin: me } = await requireAdmin();
  if (typeof userId !== "string" || !["admin", "owner"].includes(role)) return fail("Invalid request");
  if (me.role !== "owner") return fail("Only an owner can change roles.");
  const d = await db();
  const target = await d.admins.findOne({ _id: userId }, { projection: { full_name: 1 } });
  if (!target) return fail("Organiser not found");
  try {
    await keepingAnOwner(async (session) => {
      await d.admins.updateOne({ _id: userId }, { $set: { role } }, { session });
    });
  } catch (e) {
    return dbError(e);
  }
  await logActivity({ actorUserId: user.id, actorType: "admin", action: "admin.role", summary: `Made ${target.full_name} ${role}` });
  revalidatePath("/admin/settings");
  return ok("Role updated");
}

export async function removeAdmin(userId: string): Promise<ActionResult> {
  const { user, admin: me } = await requireAdmin();
  if (typeof userId !== "string") return fail("Invalid request");
  if (userId === user.id) return fail("You can't remove yourself.");

  const d = await db();
  const target = await d.admins.findOne({ _id: userId }, { projection: { full_name: 1, role: 1 } });
  if (!target) return fail("Organiser not found");
  if (target.role === "owner" && me.role !== "owner") return fail("Only an owner can remove an owner.");
  try {
    await keepingAnOwner(async (session) => {
      await d.admins.deleteOne({ _id: userId }, { session });
    });
  } catch (e) {
    return dbError(e);
  }

  // Delete the login too, unless the same person is also a guest.
  if (!(await d.guests.countDocuments({ auth_user_id: userId }, { limit: 1 }))) {
    await endUserSessions(userId);
    await d.users.deleteOne({ _id: userId });
  }

  await logActivity({ actorUserId: user.id, actorType: "admin", action: "admin.remove", summary: `Removed ${target.full_name}` });
  revalidatePath("/admin/settings");
  return ok(`${target.full_name} no longer has access`);
}

export async function changeMyPassword(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password.length < 10) return fail("Use at least 10 characters.", { password: "Use at least 10 characters" });
  if (password !== confirm) return fail("The passwords don't match.", { confirm: "Doesn't match" });
  if (!user.email) return fail("Add an email to your account to use a password.");
  try {
    await updateUser(user.id, { password });
    // Other browsers signed in with the old password are signed out.
    await endUserSessions(user.id, { keepCurrent: true });
  } catch (e) {
    return dbError(e, "Could not change the password.");
  }
  return ok("Password changed");
}
