import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { SETTINGS_ID, db, noId } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import type { Admin, Guest, WeddingSettings } from "@/lib/types";

/** Verified user for this request (the session is checked against the database). */
export const getSession = cache(async () => {
  const user = await getSessionUser();
  return { user };
});

export const getAdmin = cache(async (): Promise<Admin | null> => {
  const { user } = await getSession();
  if (!user) return null;
  return (await db()).admins.findOne({ _id: user.id }, { projection: { _id: 0, created_by: 0 } });
});

/** Server-side admin gate for layouts, pages, actions and route handlers. */
export async function requireAdmin() {
  const { user } = await getSession();
  if (!user) redirect("/admin/login");
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login?error=not_admin");
  return { user, admin };
}

export const getCurrentGuest = cache(async (): Promise<Guest | null> => {
  const { user } = await getSession();
  if (!user) return null;
  return (await db()).guests.findOne({ auth_user_id: user.id }, noId);
});

/** Server-side guest gate. Admins without a guest record are sent to the admin portal. */
export async function requireGuest() {
  const { user } = await getSession();
  if (!user) redirect("/login");
  const guest = await getCurrentGuest();
  if (!guest) {
    if (await getAdmin()) redirect("/admin");
    redirect("/login?error=no_invitation");
  }
  return { user, guest };
}

/** The wedding settings document (created by `npm run db:setup`). */
export const getSettings = cache(async (): Promise<WeddingSettings> => {
  const settings = await (await db()).settings.findOne({ _id: SETTINGS_ID }, { projection: { _id: 0, updated_by: 0 } });
  if (!settings) throw new Error("Wedding settings are missing. Run `npm run db:setup` first.");
  return settings;
});
