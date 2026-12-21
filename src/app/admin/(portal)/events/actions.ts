"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { dbError, fail, fromZod, ok, type ActionResult } from "@/lib/actions";
import { logActivity } from "@/lib/activity";
import { getSettings, requireAdmin } from "@/lib/auth";
import { fromDateTimeLocal } from "@/lib/dates";
import { db, eventGuestId, nowIso } from "@/lib/db";
import { eventDoc } from "@/lib/db/defaults";
import { deleteEventCascade, inviteEveryone, upsertInvitations } from "@/lib/db/relations";
import { isSafeHttpUrl, nullIfEmpty } from "@/lib/utils";

const eventSchema = z
  .object({
    name: z.string().trim().min(1, "Event name is required").max(80),
    subtitle: z.string().max(120).nullable(),
    description: z.string().max(1500).nullable(),
    starts_at: z.string({ message: "Start time is required" }),
    ends_at: z.string().nullable(),
    venue_name: z.string().max(120).nullable(),
    venue_address: z.string().max(300).nullable(),
    map_url: z
      .string()
      .nullable()
      .refine((v) => v === null || isSafeHttpUrl(v), "Enter a full link starting with https://"),
    dress_code: z.string().max(200).nullable(),
    audience: z.enum(["all", "selected"]),
    is_published: z.boolean(),
  })
  .refine((v) => !v.ends_at || v.ends_at > v.starts_at, { message: "End time must be after the start", path: ["ends_at"] });

export async function saveEvent(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const tz = (await getSettings()).timezone;
  const id = nullIfEmpty(formData.get("id"));

  const parsed = eventSchema.safeParse({
    name: formData.get("name"),
    subtitle: nullIfEmpty(formData.get("subtitle")),
    description: nullIfEmpty(formData.get("description")),
    starts_at: fromDateTimeLocal(nullIfEmpty(formData.get("starts_at")), tz) ?? undefined,
    ends_at: fromDateTimeLocal(nullIfEmpty(formData.get("ends_at")), tz),
    venue_name: nullIfEmpty(formData.get("venue_name")),
    venue_address: nullIfEmpty(formData.get("venue_address")),
    map_url: nullIfEmpty(formData.get("map_url")),
    dress_code: nullIfEmpty(formData.get("dress_code")),
    audience: formData.get("audience") ?? "all",
    is_published: formData.get("is_published") === "on",
  });
  if (!parsed.success) return fromZod(parsed.error);

  const d = await db();
  try {
    let eventId = id;
    if (id) {
      const updated = await d.events.updateOne({ _id: id }, { $set: { ...parsed.data, updated_at: nowIso() } });
      if (!updated.matchedCount) return fail("Event not found");
    } else {
      eventId = (await d.events.insertOne(eventDoc(parsed.data))).insertedId;
      await logActivity({ actorUserId: user.id, actorType: "admin", action: "event.created", summary: `Added event ${parsed.data.name}` });
    }
    // Events open to everyone invite every guest; existing responses are kept.
    if (parsed.data.audience === "all") await inviteEveryone(eventId!);
  } catch (e) {
    return dbError(e);
  }
  revalidatePath("/admin", "layout");
  revalidatePath("/invite", "layout");
  return ok(id ? "Event updated" : "Event added");
}

export async function deleteEvent(id: string): Promise<ActionResult> {
  await requireAdmin();
  try {
    await deleteEventCascade(id);
  } catch (e) {
    return dbError(e);
  }
  revalidatePath("/admin", "layout");
  redirect("/admin/events");
}

export async function setFamilyInvited(eventId: string, familyId: string, invited: boolean): Promise<ActionResult> {
  await requireAdmin();
  const d = await db();
  const event = await d.events.findOne({ _id: eventId }, { projection: { audience: 1 } });
  if (!event) return fail("Event not found");
  if (event.audience === "all") return fail("This event is open to all guests. Switch it to selected families first.");
  const members = await d.guests.find({ family_id: familyId }, { projection: { _id: 1 } }).toArray();
  const ids = members.map((m) => m._id);
  if (!ids.length) return fail("This family has no members.");
  try {
    if (invited) await upsertInvitations(ids.map((guestId) => ({ eventId, guestId })));
    else await d.eventGuests.deleteMany({ _id: { $in: ids.map((guestId) => eventGuestId(eventId, guestId)) } });
  } catch (e) {
    return dbError(e);
  }
  revalidatePath("/admin", "layout");
  return ok(invited ? "Family invited" : "Family removed from this event");
}
