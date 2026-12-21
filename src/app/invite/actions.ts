"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dbError, fail, fromZod, ok, type ActionResult } from "@/lib/actions";
import { logActivity } from "@/lib/activity";
import { fromDateTimeLocal } from "@/lib/dates";
import { db, nowIso } from "@/lib/db";
import { getGuestPortal } from "@/lib/guest-data";
import { toE164 } from "@/lib/phone";
import { applyRsvp } from "@/lib/rsvp";
import { nullIfEmpty } from "@/lib/utils";
import type { Dietary, RsvpStatus } from "@/lib/types";

const RSVP = ["attending", "declined", "maybe"] as const;
const DIETARY = ["vegetarian", "jain", "swaminarayan", "vegan", "eggetarian", "non_vegetarian"] as const;
const MODES = ["flight", "train", "bus", "car", "other"] as const;

export async function submitRsvp(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const { user, me, settings, family, members, eventGuests } = await getGuestPortal();
  if (!settings.rsvp_open) return fail("RSVPs are closed. Please contact the family to make changes.");

  const updates: {
    id: string;
    status: Exclude<RsvpStatus, "pending">;
    diet: Dietary | null;
    dietNotes: string | null;
    access: string | null;
    events: Set<string>;
  }[] = [];

  for (const m of members) {
    const status = formData.get(`status_${m.id}`);
    if (!status) return fail(`Please choose a response for ${m.first_name}.`, { [`status_${m.id}`]: "Please choose" });
    if (!RSVP.includes(status as (typeof RSVP)[number])) return fail("Invalid response.");
    const diet = nullIfEmpty(formData.get(`diet_${m.id}`));
    if (diet && !DIETARY.includes(diet as Dietary)) return fail("Invalid dietary preference.");
    const invited = new Set(eventGuests.filter((eg) => eg.guest_id === m.id).map((eg) => eg.event_id));
    const chosen = new Set(formData.getAll(`events_${m.id}`).map(String).filter((id) => invited.has(id)));
    if (status === "attending" && invited.size > 0 && chosen.size === 0) {
      return fail(`Please choose at least one function ${m.first_name} will attend.`);
    }
    updates.push({
      id: m.id,
      status: status as Exclude<RsvpStatus, "pending">,
      diet: diet as Dietary | null,
      dietNotes: nullIfEmpty(formData.get(`dietnotes_${m.id}`))?.slice(0, 300) ?? null,
      access: nullIfEmpty(formData.get(`access_${m.id}`))?.slice(0, 300) ?? null,
      events: chosen,
    });
  }

  // Only the family's own members and their invitations are written.
  try {
    await applyRsvp(
      family.id,
      updates.map((u) => ({ guestId: u.id, status: u.status, events: u.events, diet: u.diet, dietNotes: u.dietNotes, access: u.access })),
      { markSubmitted: "always" },
    );
  } catch (e) {
    return dbError(e);
  }

  const attending = updates.filter((u) => u.status === "attending").length;
  await logActivity({
    actorUserId: user.id,
    actorType: "guest",
    action: "rsvp.submitted",
    familyId: family.id,
    guestId: me.id,
    summary: `${family.name} RSVP'd: ${attending} attending, ${updates.length - attending} not attending / unsure`,
  });

  revalidatePath("/invite", "layout");
  return ok(attending > 0 ? "Thank you! We can't wait to celebrate with you." : "Thank you for letting us know.");
}

const travelSchema = z
  .object({
    guest_ids: z.array(z.string().uuid()).min(1, "Choose who this journey is for"),
    arrival_mode: z.enum(MODES).nullable(),
    arrival_at: z.string().nullable(),
    arrival_carrier: z.string().max(80).nullable(),
    arrival_from: z.string().max(80).nullable(),
    arrival_point: z.string().max(120).nullable(),
    needs_pickup: z.boolean(),
    departure_mode: z.enum(MODES).nullable(),
    departure_at: z.string().nullable(),
    departure_carrier: z.string().max(80).nullable(),
    departure_to: z.string().max(80).nullable(),
    departure_point: z.string().max(120).nullable(),
    needs_drop: z.boolean(),
    notes: z.string().max(500).nullable(),
  })
  .refine((v) => !v.arrival_at || !v.departure_at || v.departure_at > v.arrival_at, {
    message: "Departure must be after arrival",
    path: ["departure_at"],
  })
  .refine((v) => !v.needs_pickup || v.arrival_at, { message: "Add your arrival time so we can plan the pickup", path: ["arrival_at"] })
  .refine((v) => !v.needs_drop || v.departure_at, { message: "Add your departure time so we can plan the drop", path: ["departure_at"] });

export async function saveTravel(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const { user, me, settings, family, members } = await getGuestPortal();
  if (!settings.travel_edits_open) return fail("Travel details are locked. Please contact the hospitality desk for changes.");
  const tz = settings.timezone;

  const parsed = travelSchema.safeParse({
    guest_ids: formData.getAll("guest_ids").map(String),
    arrival_mode: nullIfEmpty(formData.get("arrival_mode")),
    arrival_at: fromDateTimeLocal(nullIfEmpty(formData.get("arrival_at")), tz),
    arrival_carrier: nullIfEmpty(formData.get("arrival_carrier")),
    arrival_from: nullIfEmpty(formData.get("arrival_from")),
    arrival_point: nullIfEmpty(formData.get("arrival_point")),
    needs_pickup: formData.get("needs_pickup") === "on",
    departure_mode: nullIfEmpty(formData.get("departure_mode")),
    departure_at: fromDateTimeLocal(nullIfEmpty(formData.get("departure_at")), tz),
    departure_carrier: nullIfEmpty(formData.get("departure_carrier")),
    departure_to: nullIfEmpty(formData.get("departure_to")),
    departure_point: nullIfEmpty(formData.get("departure_point")),
    needs_drop: formData.get("needs_drop") === "on",
    notes: nullIfEmpty(formData.get("notes")),
  });
  if (!parsed.success) return fromZod(parsed.error);

  const memberIds = new Set(members.map((m) => m.id));
  const { guest_ids, ...details } = parsed.data;
  if (guest_ids.some((id) => !memberIds.has(id))) return fail("Invalid traveller selected.");

  // Pickup and drop arrangements are managed by the hospitality team, so guests never set them.
  const now = nowIso();
  try {
    await (await db()).travel.bulkWrite(
      guest_ids.map((guest_id) => ({
        updateOne: {
          filter: { _id: guest_id },
          update: {
            $set: { ...details, updated_by: user.id, updated_at: now },
            $setOnInsert: { guest_id, pickup_status: "pending" as const, pickup_details: null, drop_status: "pending" as const, drop_details: null },
          },
          upsert: true,
        },
      })),
    );
  } catch (e) {
    return dbError(e);
  }

  await logActivity({
    actorUserId: user.id,
    actorType: "guest",
    action: "travel.updated",
    familyId: family.id,
    guestId: me.id,
    summary: `${family.name} updated travel details for ${guest_ids.length} ${guest_ids.length === 1 ? "guest" : "guests"}`,
  });

  revalidatePath("/invite", "layout");
  return ok("Travel details saved. Thank you!");
}

const memberSchema = z.object({
  id: z.string().uuid(),
  first_name: z.string().trim().min(1, "First name is required").max(60),
  last_name: z.string().trim().max(60).nullable(),
  phone: z.string().nullable(),
  email: z.string().trim().email("Enter a valid email").max(120).nullable(),
  dietary_preference: z.enum(DIETARY).nullable(),
  dietary_notes: z.string().max(300).nullable(),
  accessibility_needs: z.string().max(300).nullable(),
  whatsapp_opt_in: z.boolean(),
});

export async function updateMember(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const { user, me, settings, family, members } = await getGuestPortal();

  const rawPhone = nullIfEmpty(formData.get("phone"));
  const phone = rawPhone ? toE164(rawPhone, settings.default_country) : null;
  if (rawPhone && !phone) return fail("Please enter a valid mobile number.", { phone: "Enter a valid number, e.g. +91 98765 43210" });

  const parsed = memberSchema.safeParse({
    id: formData.get("id"),
    first_name: formData.get("first_name"),
    last_name: nullIfEmpty(formData.get("last_name")),
    phone,
    email: nullIfEmpty(formData.get("email")),
    dietary_preference: nullIfEmpty(formData.get("dietary_preference")),
    dietary_notes: nullIfEmpty(formData.get("dietary_notes")),
    accessibility_needs: nullIfEmpty(formData.get("accessibility_needs")),
    whatsapp_opt_in: formData.get("whatsapp_opt_in") === "on",
  });
  if (!parsed.success) return fromZod(parsed.error);

  const member = members.find((m) => m.id === parsed.data.id);
  if (!member) return fail("Family member not found.");

  const { id, ...values } = parsed.data;
  try {
    await (await db()).guests.updateOne({ _id: id, family_id: family.id }, { $set: { ...values, updated_at: nowIso() } });
  } catch (e) {
    return dbError(e);
  }

  await logActivity({
    actorUserId: user.id,
    actorType: "guest",
    action: "guest.updated",
    familyId: family.id,
    guestId: me.id,
    summary: `${me.first_name} updated details for ${values.first_name}`,
  });

  revalidatePath("/invite", "layout");
  return ok(`Saved ${values.first_name}'s details.`);
}
