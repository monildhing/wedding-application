"use server";

import { revalidatePath } from "next/cache";
import type { ClientSession } from "mongodb";
import { redirect } from "next/navigation";
import { z } from "zod";
import { dbError, fail, fromZod, ok, type ActionResult } from "@/lib/actions";
import { logActivity } from "@/lib/activity";
import { getSettings, requireAdmin } from "@/lib/auth";
import { fromDateTimeLocal } from "@/lib/dates";
import { db, eventGuestId, nowIso, transaction } from "@/lib/db";
import { familyDoc, familyPrivateDoc, guestDoc } from "@/lib/db/defaults";
import type { FamilyDoc, FamilyPrivateDoc, GuestDoc } from "@/lib/db/schema";
import { deleteFamilyCascade, deleteGuestsCascade, inviteToOpenEvents } from "@/lib/db/relations";
import { createInviteLink } from "@/lib/messaging";
import { toE164 } from "@/lib/phone";
import type { RsvpStatus } from "@/lib/types";
import { deleteUnusedUsers } from "@/lib/users";
import { nullIfEmpty } from "@/lib/utils";

const SIDES = ["bride", "groom", "both"] as const;
const AGES = ["adult", "child", "infant"] as const;
const RSVP = ["pending", "attending", "declined", "maybe"] as const;
const DIETARY = ["vegetarian", "jain", "swaminarayan", "vegan", "eggetarian", "non_vegetarian"] as const;
const MODES = ["flight", "train", "bus", "car", "other"] as const;
const TRANSFER = ["pending", "arranged", "completed", "not_required"] as const;

const familySchema = z.object({
  name: z.string().trim().min(1, "Family name is required").max(120),
  salutation: z.string().trim().max(200).nullable(),
  side: z.enum(SIDES),
  relationship: z.string().trim().max(120).nullable(),
  city: z.string().trim().max(80).nullable(),
  is_vip: z.boolean(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10),
  internal_notes: z.string().max(2000).nullable(),
});

const memberSchema = z.object({
  first_name: z.string().trim().min(1, "First name is required").max(60),
  last_name: z.string().trim().max(60).nullable(),
  phone: z.string().nullable(),
  email: z.string().trim().email("Invalid email").max(120).nullable(),
  age_group: z.enum(AGES),
  is_primary: z.boolean(),
  needs_accommodation: z.boolean(),
});

function readFamily(formData: FormData) {
  return familySchema.safeParse({
    name: formData.get("name"),
    salutation: nullIfEmpty(formData.get("salutation")),
    side: formData.get("side"),
    relationship: nullIfEmpty(formData.get("relationship")),
    city: nullIfEmpty(formData.get("city")),
    is_vip: formData.get("is_vip") === "on",
    tags: String(formData.get("tags") ?? "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean),
    internal_notes: nullIfEmpty(formData.get("internal_notes")),
  });
}

export async function createFamily(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const settings = await getSettings();

  const parsedFamily = readFamily(formData);
  if (!parsedFamily.success) return fromZod(parsedFamily.error);

  let rawMembers: unknown;
  try {
    rawMembers = JSON.parse(String(formData.get("members") ?? "[]"));
  } catch {
    return fail("Could not read family members.");
  }
  const members = z.array(memberSchema).min(1, "Add at least one family member").max(30).safeParse(rawMembers);
  if (!members.success) return fromZod(members.error);

  const normalised = [];
  for (const [i, m] of members.data.entries()) {
    const phone = m.phone ? toE164(m.phone, settings.default_country) : null;
    if (m.phone && !phone) return fail(`Member ${i + 1}: invalid mobile number "${m.phone}".`);
    normalised.push({ ...m, phone });
  }
  if (!normalised.some((m) => m.is_primary)) normalised[0]!.is_primary = true;
  let primarySeen = false;
  for (const m of normalised) {
    if (m.is_primary && primarySeen) m.is_primary = false;
    if (m.is_primary) primarySeen = true;
  }

  const { is_vip, tags, internal_notes, ...familyValues } = parsedFamily.data;
  const family = familyDoc(familyValues);
  const guests = normalised.map((m, i) => guestDoc({ ...m, family_id: family.id, sort_order: i }));
  try {
    await transaction(async (session) => {
      const d = await db();
      await d.families.insertOne(family, { session });
      await d.familyPrivate.insertOne(familyPrivateDoc(family.id, { is_vip, tags, internal_notes }), { session });
      await d.guests.insertMany(guests, { session });
      await inviteToOpenEvents(
        guests.map((g) => g.id),
        session,
      );
    });
  } catch (e) {
    return dbError(e);
  }

  await logActivity({
    actorUserId: user.id,
    actorType: "admin",
    action: "family.created",
    familyId: family.id,
    summary: `Added ${familyValues.name} (${normalised.length} ${normalised.length === 1 ? "guest" : "guests"})`,
  });

  revalidatePath("/admin", "layout");
  redirect(`/admin/guests/${family.id}?created=1`);
}

export async function updateFamily(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const family = readFamily(formData);
  if (!family.success) return fromZod(family.error);

  const { is_vip, tags, internal_notes, ...values } = family.data;
  const now = nowIso();
  try {
    const d = await db();
    const updated = await d.families.updateOne({ _id: id }, { $set: { ...values, updated_at: now } });
    if (!updated.matchedCount) return fail("Family not found");
    await d.familyPrivate.updateOne(
      { _id: id },
      { $set: { is_vip, tags, internal_notes, updated_at: now }, $setOnInsert: { family_id: id } },
      { upsert: true },
    );
  } catch (e) {
    return dbError(e);
  }

  revalidatePath("/admin", "layout");
  return ok("Family details saved");
}

export async function deleteFamily(id: string): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const family = await (await db()).families.findOne({ _id: id }, { projection: { name: 1 } });
  let userIds: (string | null)[];
  try {
    userIds = await deleteFamilyCascade(id);
  } catch (e) {
    return dbError(e);
  }
  await deleteUnusedUsers(userIds);
  await logActivity({ actorUserId: user.id, actorType: "admin", action: "family.deleted", summary: `Removed ${family?.name ?? "a family"}` });
  revalidatePath("/admin", "layout");
  redirect("/admin/guests");
}

const guestSchema = memberSchema.extend({
  rsvp_status: z.enum(RSVP),
  dietary_preference: z.enum(DIETARY).nullable(),
  dietary_notes: z.string().max(300).nullable(),
  accessibility_needs: z.string().max(300).nullable(),
  whatsapp_opt_in: z.boolean(),
});

export async function saveGuest(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const settings = await getSettings();
  const id = nullIfEmpty(formData.get("id"));
  const familyId = String(formData.get("family_id") ?? "");

  const rawPhone = nullIfEmpty(formData.get("phone"));
  const phone = rawPhone ? toE164(rawPhone, settings.default_country) : null;
  if (rawPhone && !phone) return fail("Invalid mobile number.", { phone: "Enter a valid number, e.g. +91 98765 43210" });

  const parsed = guestSchema.safeParse({
    first_name: formData.get("first_name"),
    last_name: nullIfEmpty(formData.get("last_name")),
    phone,
    email: nullIfEmpty(formData.get("email")),
    age_group: formData.get("age_group") ?? "adult",
    is_primary: formData.get("is_primary") === "on",
    needs_accommodation: formData.get("needs_accommodation") === "on",
    rsvp_status: formData.get("rsvp_status") ?? "pending",
    dietary_preference: nullIfEmpty(formData.get("dietary_preference")),
    dietary_notes: nullIfEmpty(formData.get("dietary_notes")),
    accessibility_needs: nullIfEmpty(formData.get("accessibility_needs")),
    whatsapp_opt_in: formData.get("whatsapp_opt_in") === "on",
  });
  if (!parsed.success) return fromZod(parsed.error);

  const values = { ...parsed.data };
  const d = await db();
  const now = nowIso();
  // Only one primary contact per family: the others are demoted first.
  const demoteOthers = (family: string, session: ClientSession) =>
    d.guests.updateMany(
      { family_id: family, is_primary: true, ...(id ? { _id: { $ne: id } } : {}) },
      { $set: { is_primary: false, updated_at: now } },
      { session },
    );

  try {
    if (id) {
      const before = await d.guests.findOne({ _id: id }, { projection: { rsvp_status: 1, family_id: 1 } });
      if (!before) return fail("Guest not found");
      const patch: Record<string, unknown> = { ...values, updated_at: now };
      if (before.rsvp_status !== values.rsvp_status) patch.rsvp_responded_at = values.rsvp_status === "pending" ? null : now;
      await transaction(async (session) => {
        if (values.is_primary) await demoteOthers(before.family_id, session);
        await d.guests.updateOne({ _id: id }, { $set: patch }, { session });
      });
    } else {
      if (!(await d.families.countDocuments({ _id: familyId }, { limit: 1 }))) return fail("Family not found");
      const count = await d.guests.countDocuments({ family_id: familyId });
      const guest = guestDoc({ ...values, family_id: familyId, sort_order: count });
      await transaction(async (session) => {
        if (values.is_primary) await demoteOthers(familyId, session);
        await d.guests.insertOne(guest, { session });
        await inviteToOpenEvents([guest.id], session);
      });
      await logActivity({
        actorUserId: user.id,
        actorType: "admin",
        action: "guest.added",
        familyId,
        summary: `Added ${values.first_name} ${values.last_name ?? ""}`.trim(),
      });
    }
  } catch (e) {
    return dbError(e);
  }

  revalidatePath("/admin", "layout");
  return ok(id ? "Guest updated" : "Guest added");
}

export async function deleteGuest(id: string): Promise<ActionResult> {
  await requireAdmin();
  const d = await db();
  const guest = await d.guests.findOne({ _id: id }, { projection: { family_id: 1, is_primary: 1 } });
  if (!guest) return fail("Guest not found");
  if ((await d.guests.countDocuments({ family_id: guest.family_id })) <= 1) {
    return fail("A family needs at least one member. Delete the family instead.");
  }
  let userIds: (string | null)[];
  try {
    userIds = await transaction(async (session) => {
      const removed = await deleteGuestsCascade([id], session);
      if (guest.is_primary) {
        const next = await d.guests.findOne({ family_id: guest.family_id }, { sort: { sort_order: 1 }, projection: { _id: 1 }, session });
        if (next) await d.guests.updateOne({ _id: next._id }, { $set: { is_primary: true, updated_at: nowIso() } }, { session });
      }
      return removed;
    });
  } catch (e) {
    return dbError(e);
  }
  await deleteUnusedUsers(userIds);
  revalidatePath("/admin", "layout");
  return ok("Guest removed");
}

export async function setEventRsvp(eventId: string, guestId: string, status: string): Promise<ActionResult> {
  await requireAdmin();
  if (!RSVP.includes(status as (typeof RSVP)[number])) return fail("Invalid status");
  try {
    await (await db()).eventGuests.updateOne(
      { _id: eventGuestId(eventId, guestId) },
      { $set: { status: status as RsvpStatus, responded_at: status === "pending" ? null : nowIso() } },
    );
  } catch (e) {
    return dbError(e);
  }
  revalidatePath("/admin", "layout");
  return ok("RSVP updated");
}

const travelSchema = z.object({
  guest_id: z.string().uuid(),
  arrival_mode: z.enum(MODES).nullable(),
  arrival_at: z.string().nullable(),
  arrival_carrier: z.string().max(80).nullable(),
  arrival_from: z.string().max(80).nullable(),
  arrival_point: z.string().max(120).nullable(),
  needs_pickup: z.boolean(),
  pickup_status: z.enum(TRANSFER),
  pickup_details: z.string().max(300).nullable(),
  departure_mode: z.enum(MODES).nullable(),
  departure_at: z.string().nullable(),
  departure_carrier: z.string().max(80).nullable(),
  departure_to: z.string().max(80).nullable(),
  departure_point: z.string().max(120).nullable(),
  needs_drop: z.boolean(),
  drop_status: z.enum(TRANSFER),
  drop_details: z.string().max(300).nullable(),
  notes: z.string().max(500).nullable(),
});

export async function saveTravelAdmin(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const settings = await getSettings();
  const tz = settings.timezone;
  const applyTo = formData.getAll("apply_to").map(String);

  const parsed = travelSchema.safeParse({
    guest_id: formData.get("guest_id"),
    arrival_mode: nullIfEmpty(formData.get("arrival_mode")),
    arrival_at: fromDateTimeLocal(nullIfEmpty(formData.get("arrival_at")), tz),
    arrival_carrier: nullIfEmpty(formData.get("arrival_carrier")),
    arrival_from: nullIfEmpty(formData.get("arrival_from")),
    arrival_point: nullIfEmpty(formData.get("arrival_point")),
    needs_pickup: formData.get("needs_pickup") === "on",
    pickup_status: formData.get("pickup_status") ?? "pending",
    pickup_details: nullIfEmpty(formData.get("pickup_details")),
    departure_mode: nullIfEmpty(formData.get("departure_mode")),
    departure_at: fromDateTimeLocal(nullIfEmpty(formData.get("departure_at")), tz),
    departure_carrier: nullIfEmpty(formData.get("departure_carrier")),
    departure_to: nullIfEmpty(formData.get("departure_to")),
    departure_point: nullIfEmpty(formData.get("departure_point")),
    needs_drop: formData.get("needs_drop") === "on",
    drop_status: formData.get("drop_status") ?? "pending",
    drop_details: nullIfEmpty(formData.get("drop_details")),
    notes: nullIfEmpty(formData.get("notes")),
  });
  if (!parsed.success) return fromZod(parsed.error);
  if (parsed.data.arrival_at && parsed.data.departure_at && parsed.data.departure_at <= parsed.data.arrival_at) {
    return fail("Departure must be after arrival.", { departure_at: "Must be after arrival" });
  }

  const { guest_id, ...details } = parsed.data;
  const ids = [...new Set([guest_id, ...applyTo])];
  const d = await db();
  if ((await d.guests.countDocuments({ _id: { $in: ids } })) !== ids.length) return fail("Guest not found");
  const now = nowIso();
  try {
    await d.travel.bulkWrite(
      ids.map((id) => ({
        updateOne: {
          filter: { _id: id },
          update: { $set: { ...details, updated_by: user.id, updated_at: now }, $setOnInsert: { guest_id: id } },
          upsert: true,
        },
      })),
    );
  } catch (e) {
    return dbError(e);
  }

  revalidatePath("/admin", "layout");
  return ok(ids.length > 1 ? `Travel saved for ${ids.length} guests` : "Travel details saved");
}

export async function updateTransfer(
  guestIds: string[],
  kind: "pickup" | "drop",
  values: { status?: string; details?: string | null },
): Promise<ActionResult> {
  await requireAdmin();
  if (!guestIds.length || guestIds.some((id) => !z.string().uuid().safeParse(id).success)) return fail("Invalid guests");
  if (values.status && !TRANSFER.includes(values.status as (typeof TRANSFER)[number])) return fail("Invalid status");
  const patch: Record<string, unknown> = { updated_at: nowIso() };
  if (values.status) patch[kind === "pickup" ? "pickup_status" : "drop_status"] = values.status;
  if (values.details !== undefined) patch[kind === "pickup" ? "pickup_details" : "drop_details"] = values.details?.slice(0, 300) || null;
  try {
    await (await db()).travel.updateMany({ _id: { $in: guestIds } }, { $set: patch });
  } catch (e) {
    return dbError(e);
  }
  revalidatePath("/admin", "layout");
  return ok("Updated");
}

/** Creates a new personal invitation link. The raw link is only ever shown once. */
export async function generateInviteLink(guestId: string): Promise<ActionResult<{ url: string; expiresAt: string }>> {
  const { user } = await requireAdmin();
  const settings = await getSettings();
  const guest = await (await db()).guests.findOne({ _id: guestId }, { projection: { _id: 0, id: 1, family_id: 1, first_name: 1 } });
  if (!guest) return fail("Guest not found");
  try {
    const link = await createInviteLink(guestId, settings.magic_link_ttl_days, user.id);
    await logActivity({
      actorUserId: user.id,
      actorType: "admin",
      action: "link.created",
      familyId: guest.family_id,
      guestId,
      summary: `Created an invitation link for ${guest.first_name}`,
    });
    revalidatePath(`/admin/guests/${guest.family_id}`);
    return ok("New invitation link created", link);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Could not create link");
  }
}

export async function revokeLinks(familyId: string, tokenId?: string): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const d = await db();
  const members = await d.guests.find({ family_id: familyId }, { projection: { _id: 1 } }).toArray();
  try {
    await d.accessTokens.updateMany(
      { revoked_at: null, guest_id: { $in: members.map((m) => m._id) }, ...(tokenId ? { _id: tokenId } : {}) },
      { $set: { revoked_at: nowIso() } },
    );
  } catch (e) {
    return dbError(e);
  }
  await logActivity({
    actorUserId: user.id,
    actorType: "admin",
    action: "link.revoked",
    familyId,
    summary: tokenId ? "Revoked an invitation link" : "Revoked all invitation links for the family",
  });
  revalidatePath(`/admin/guests/${familyId}`);
  return ok(tokenId ? "Link revoked" : "All links revoked");
}

export async function markInvited(familyId: string, invited: boolean): Promise<ActionResult> {
  await requireAdmin();
  const now = nowIso();
  try {
    await (await db()).families.updateOne({ _id: familyId }, { $set: { invited_at: invited ? now : null, updated_at: now } });
  } catch (e) {
    return dbError(e);
  }
  revalidatePath("/admin", "layout");
  return ok(invited ? "Marked as invited" : "Marked as not invited");
}

const importRow = z.object({
  family: z.string().trim().min(1),
  salutation: z.string().trim().optional().default(""),
  side: z.enum(SIDES).catch("both"),
  relationship: z.string().trim().optional().default(""),
  city: z.string().trim().optional().default(""),
  first_name: z.string().trim().min(1),
  last_name: z.string().trim().optional().default(""),
  phone: z.string().trim().optional().default(""),
  email: z.string().trim().optional().default(""),
  age_group: z.enum(AGES).catch("adult"),
  primary: z.boolean().catch(false),
  needs_room: z.boolean().catch(true),
  vip: z.boolean().catch(false),
  tags: z.string().optional().default(""),
  notes: z.string().optional().default(""),
});

export type ImportRow = z.input<typeof importRow>;

export async function importGuests(rows: ImportRow[]): Promise<ActionResult<{ families: number; guests: number; errors: string[] }>> {
  const { user } = await requireAdmin();
  const settings = await getSettings();
  if (!Array.isArray(rows) || rows.length === 0) return fail("No rows to import.");
  if (rows.length > 2000) return fail("Please import at most 2,000 rows at a time.");

  const errors: string[] = [];
  const groups = new Map<string, z.output<typeof importRow>[]>();
  rows.forEach((raw, i) => {
    const parsed = importRow.safeParse(raw);
    if (!parsed.success) {
      errors.push(`Row ${i + 2}: ${parsed.error.issues[0]?.message ?? "invalid"} (${parsed.error.issues[0]?.path.join(".")})`);
      return;
    }
    const key = parsed.data.family.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), parsed.data]);
  });

  const families: FamilyDoc[] = [];
  const privates: FamilyPrivateDoc[] = [];
  const guests: GuestDoc[] = [];
  for (const members of groups.values()) {
    const head = members[0]!;
    const family = familyDoc({
      name: head.family,
      salutation: head.salutation || null,
      side: head.side,
      relationship: head.relationship || null,
      city: head.city || null,
    });
    families.push(family);
    privates.push(
      familyPrivateDoc(family.id, {
        is_vip: members.some((m) => m.vip),
        tags: [...new Set(members.flatMap((m) => m.tags.split(/[;,]/).map((t) => t.trim()).filter(Boolean)))].slice(0, 10),
        internal_notes: members.map((m) => m.notes).filter(Boolean).join("\n") || null,
      }),
    );
    const primaryIndex = Math.max(0, members.findIndex((m) => m.primary));
    members.forEach((m, i) => {
      const phone = m.phone ? toE164(m.phone, settings.default_country) : null;
      if (m.phone && !phone) errors.push(`${head.family} / ${m.first_name}: invalid phone "${m.phone}" (left blank)`);
      guests.push(
        guestDoc({
          family_id: family.id,
          first_name: m.first_name,
          last_name: m.last_name || null,
          phone,
          email: m.email || null,
          age_group: m.age_group,
          is_primary: i === primaryIndex,
          needs_accommodation: m.needs_room,
          sort_order: i,
        }),
      );
    });
  }

  if (families.length) {
    // All or nothing: a failed import leaves no half-created families behind.
    try {
      await transaction(async (session) => {
        const d = await db();
        await d.families.insertMany(families, { session });
        await d.familyPrivate.insertMany(privates, { session });
        await d.guests.insertMany(guests, { session });
        await inviteToOpenEvents(
          guests.map((g) => g.id),
          session,
        );
      });
    } catch (e) {
      return dbError(e, "The import could not be saved. Nothing was imported — please try again.");
    }
  }

  await logActivity({
    actorUserId: user.id,
    actorType: "admin",
    action: "guests.imported",
    summary: `Imported ${families.length} families (${guests.length} guests)`,
  });
  revalidatePath("/admin", "layout");
  return ok(`Imported ${families.length} families and ${guests.length} guests`, { families: families.length, guests: guests.length, errors });
}
