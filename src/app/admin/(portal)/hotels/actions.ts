"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dbError, fail, fromZod, ok, type ActionResult } from "@/lib/actions";
import { logActivity } from "@/lib/activity";
import { requireAdmin } from "@/lib/auth";
import { db, nowIso } from "@/lib/db";
import { hotelDoc } from "@/lib/db/defaults";
import { deleteHotelCascade } from "@/lib/db/relations";
import { toE164 } from "@/lib/phone";
import { isSafeHttpUrl, nullIfEmpty } from "@/lib/utils";

const url = z
  .string()
  .nullable()
  .refine((v) => v === null || isSafeHttpUrl(v), "Enter a full link starting with https://");

const hotelSchema = z.object({
  name: z.string().trim().min(1, "Hotel name is required").max(120),
  address: z.string().max(300).nullable(),
  city: z.string().max(80).nullable(),
  map_url: url,
  website: url,
  phone: z.string().max(30).nullable(),
  email: z.string().email("Invalid email").nullable(),
  check_in_time: z.string().regex(/^\d{2}:\d{2}/, "Invalid time"),
  check_out_time: z.string().regex(/^\d{2}:\d{2}/, "Invalid time"),
  distance_from_venue: z.string().max(80).nullable(),
  guest_info: z.string().max(1500).nullable(),
  coordinator_name: z.string().max(80).nullable(),
  coordinator_phone: z.string().nullable(),
  sort_order: z.coerce.number().int().min(0).max(999),
});

export async function saveHotel(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const id = nullIfEmpty(formData.get("id"));
  const coordinatorRaw = nullIfEmpty(formData.get("coordinator_phone"));
  const coordinator = coordinatorRaw ? toE164(coordinatorRaw) : null;
  if (coordinatorRaw && !coordinator) return fail("Invalid coordinator mobile number.", { coordinator_phone: "Invalid number" });
  const phoneRaw = nullIfEmpty(formData.get("phone"));

  const parsed = hotelSchema.safeParse({
    name: formData.get("name"),
    address: nullIfEmpty(formData.get("address")),
    city: nullIfEmpty(formData.get("city")),
    map_url: nullIfEmpty(formData.get("map_url")),
    website: nullIfEmpty(formData.get("website")),
    phone: phoneRaw ? (toE164(phoneRaw) ?? phoneRaw) : null,
    email: nullIfEmpty(formData.get("email")),
    check_in_time: formData.get("check_in_time") || "14:00",
    check_out_time: formData.get("check_out_time") || "11:00",
    distance_from_venue: nullIfEmpty(formData.get("distance_from_venue")),
    guest_info: nullIfEmpty(formData.get("guest_info")),
    coordinator_name: nullIfEmpty(formData.get("coordinator_name")),
    coordinator_phone: coordinator,
    sort_order: formData.get("sort_order") || 0,
  });
  if (!parsed.success) return fromZod(parsed.error);

  const d = await db();
  try {
    if (id) {
      const updated = await d.hotels.updateOne({ _id: id }, { $set: { ...parsed.data, updated_at: nowIso() } });
      if (!updated.matchedCount) return fail("Hotel not found");
    } else {
      await d.hotels.insertOne(hotelDoc(parsed.data));
    }
  } catch (e) {
    return dbError(e);
  }

  if (!id) await logActivity({ actorUserId: user.id, actorType: "admin", action: "hotel.created", summary: `Added hotel ${parsed.data.name}` });
  revalidatePath("/admin", "layout");
  return ok(id ? "Hotel updated" : "Hotel added");
}

export async function deleteHotel(id: string): Promise<ActionResult> {
  await requireAdmin();
  try {
    await deleteHotelCascade(id);
  } catch (e) {
    return dbError(e);
  }
  revalidatePath("/admin", "layout");
  return ok("Hotel deleted");
}
