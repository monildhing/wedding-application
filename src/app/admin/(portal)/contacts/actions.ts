"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dbError, fail, fromZod, ok, type ActionResult } from "@/lib/actions";
import { requireAdmin } from "@/lib/auth";
import { db, nowIso } from "@/lib/db";
import { contactDoc } from "@/lib/db/defaults";
import { toE164 } from "@/lib/phone";
import { nullIfEmpty } from "@/lib/utils";

const CATEGORIES = ["family", "coordination", "hospitality", "transport", "hotel", "venue", "medical", "emergency", "vendor"] as const;

const schema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  role: z.string().max(160).nullable(),
  phone: z.string().max(20).nullable(),
  has_whatsapp: z.boolean(),
  email: z.string().email("Invalid email").nullable(),
  category: z.enum(CATEGORIES),
  is_emergency: z.boolean(),
  visible_to_guests: z.boolean(),
  hotel_id: z.string().uuid().nullable(),
  event_id: z.string().uuid().nullable(),
  available_hours: z.string().max(80).nullable(),
  notes: z.string().max(500).nullable(),
  sort_order: z.coerce.number().int().min(0).max(999),
});

export async function saveContact(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = nullIfEmpty(formData.get("id"));
  const rawPhone = nullIfEmpty(formData.get("phone"));
  // Short codes like 108 / 112 are kept as typed; everything else becomes E.164.
  const phone = rawPhone ? (/^\d{3,5}$/.test(rawPhone) ? rawPhone : (toE164(rawPhone) ?? null)) : null;
  if (rawPhone && !phone) return { ok: false, error: "Invalid phone number.", fieldErrors: { phone: "Invalid number" } };

  const parsed = schema.safeParse({
    name: formData.get("name"),
    role: nullIfEmpty(formData.get("role")),
    phone,
    has_whatsapp: formData.get("has_whatsapp") === "on",
    email: nullIfEmpty(formData.get("email")),
    category: formData.get("category"),
    is_emergency: formData.get("is_emergency") === "on",
    visible_to_guests: formData.get("visible_to_guests") === "on",
    hotel_id: nullIfEmpty(formData.get("hotel_id")),
    event_id: nullIfEmpty(formData.get("event_id")),
    available_hours: nullIfEmpty(formData.get("available_hours")),
    notes: nullIfEmpty(formData.get("notes")),
    sort_order: formData.get("sort_order") || 0,
  });
  if (!parsed.success) return fromZod(parsed.error);

  const d = await db();
  const { hotel_id, event_id } = parsed.data;
  if (hotel_id && !(await d.hotels.countDocuments({ _id: hotel_id }))) return fail("That hotel no longer exists.");
  if (event_id && !(await d.events.countDocuments({ _id: event_id }))) return fail("That event no longer exists.");
  try {
    if (id) {
      const updated = await d.contacts.updateOne({ _id: id }, { $set: { ...parsed.data, updated_at: nowIso() } });
      if (!updated.matchedCount) return fail("Contact not found");
    } else {
      await d.contacts.insertOne(contactDoc(parsed.data));
    }
  } catch (e) {
    return dbError(e);
  }
  revalidatePath("/admin/contacts");
  revalidatePath("/invite/contacts");
  return ok(id ? "Contact updated" : "Contact added");
}

export async function deleteContact(id: string): Promise<ActionResult> {
  await requireAdmin();
  try {
    await (await db()).contacts.deleteOne({ _id: id });
  } catch (e) {
    return dbError(e);
  }
  revalidatePath("/admin/contacts");
  revalidatePath("/invite/contacts");
  return ok("Contact deleted");
}
