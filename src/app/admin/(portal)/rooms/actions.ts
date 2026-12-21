"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dbError, fail, fromZod, ok, type ActionResult } from "@/lib/actions";
import { logActivity } from "@/lib/activity";
import { requireAdmin } from "@/lib/auth";
import { db, newId } from "@/lib/db";
import { roomDoc } from "@/lib/db/defaults";
import { allocateToRoom, deleteRoom as deleteRoomChecked, removeAllocation, updateRoom } from "@/lib/db/relations";
import { nullIfEmpty } from "@/lib/utils";

const STATUS = ["available", "blocked", "maintenance"] as const;

/** Expands "101-110, 201, 205-206" into room numbers (max 300). */
function expandRange(input: string): string[] | null {
  const out: string[] = [];
  for (const part of input.split(/[,\s]+/).filter(Boolean)) {
    const m = part.match(/^([A-Za-z]*)(\d+)-([A-Za-z]*)(\d+)$/);
    if (m) {
      const [, prefix, from, , to] = m;
      const a = Number(from);
      const b = Number(to);
      if (b < a || b - a > 300) return null;
      for (let n = a; n <= b; n++) out.push(`${prefix}${String(n).padStart(from!.length, "0")}`);
    } else {
      out.push(part);
    }
  }
  return out.length > 300 ? null : [...new Set(out)];
}

export async function addRooms(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const hotelId = String(formData.get("hotel_id") ?? "");
  const numbers = expandRange(String(formData.get("numbers") ?? ""));
  if (!numbers?.length) return fail("Enter room numbers, e.g. 101-120, 201, 202", { numbers: "e.g. 101-120, 201" });

  const parsed = z
    .object({ room_type: z.string().max(60).nullable(), floor: z.string().max(20).nullable(), capacity: z.coerce.number().int().min(1).max(12) })
    .safeParse({ room_type: nullIfEmpty(formData.get("room_type")), floor: nullIfEmpty(formData.get("floor")), capacity: formData.get("capacity") ?? 2 });
  if (!parsed.success) return fromZod(parsed.error);

  const d = await db();
  if (!(await d.hotels.countDocuments({ _id: hotelId }, { limit: 1 }))) return fail("Hotel not found");
  const existing = await d.rooms.find({ hotel_id: hotelId }, { projection: { room_number: 1 } }).toArray();
  const taken = new Set(existing.map((r) => r.room_number));
  const fresh = numbers.filter((n) => !taken.has(n));
  if (!fresh.length) return fail("All of these rooms already exist.");

  try {
    await d.rooms.insertMany(fresh.map((room_number) => roomDoc({ hotel_id: hotelId, room_number, ...parsed.data })));
  } catch (e) {
    return dbError(e);
  }
  await logActivity({ actorUserId: user.id, actorType: "admin", action: "rooms.added", summary: `Added ${fresh.length} rooms` });
  revalidatePath("/admin", "layout");
  const skipped = numbers.length - fresh.length;
  return ok(`Added ${fresh.length} rooms${skipped ? ` (${skipped} already existed)` : ""}`);
}

export async function saveRoom(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const parsed = z
    .object({
      room_number: z.string().trim().min(1).max(20),
      room_type: z.string().max(60).nullable(),
      floor: z.string().max(20).nullable(),
      capacity: z.coerce.number().int().min(1).max(12),
      status: z.enum(STATUS),
      notes: z.string().max(500).nullable(),
    })
    .safeParse({
      room_number: formData.get("room_number"),
      room_type: nullIfEmpty(formData.get("room_type")),
      floor: nullIfEmpty(formData.get("floor")),
      capacity: formData.get("capacity"),
      status: formData.get("status"),
      notes: nullIfEmpty(formData.get("notes")),
    });
  if (!parsed.success) return fromZod(parsed.error);
  try {
    await updateRoom(id, parsed.data);
  } catch (e) {
    return dbError(e);
  }
  revalidatePath("/admin", "layout");
  return ok("Room updated");
}

export async function deleteRoom(id: string): Promise<ActionResult> {
  await requireAdmin();
  try {
    await deleteRoomChecked(id);
  } catch (e) {
    return dbError(e);
  }
  revalidatePath("/admin", "layout");
  return ok("Room deleted");
}

const allocateSchema = z.object({
  room_id: z.string().uuid("Choose a room"),
  guest_ids: z.array(z.string().uuid()).min(1, "Choose at least one guest"),
  check_in: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  check_out: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
});

export async function allocateGuests(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const parsed = allocateSchema.safeParse({
    room_id: formData.get("room_id"),
    guest_ids: formData.getAll("guest_ids").map(String),
    check_in: nullIfEmpty(formData.get("check_in")),
    check_out: nullIfEmpty(formData.get("check_out")),
  });
  if (!parsed.success) return fromZod(parsed.error);
  const { room_id, guest_ids, check_in, check_out } = parsed.data;
  if (check_in && check_out && check_out <= check_in) return fail("Check-out must be after check-in.", { check_out: "Must be after check-in" });

  const guestIds = [...new Set(guest_ids)];
  const d = await db();
  if ((await d.guests.countDocuments({ _id: { $in: guestIds } })) !== guestIds.length) return fail("Guest not found");

  // Moving guests replaces their previous room; capacity is checked in the same transaction.
  try {
    await allocateToRoom({
      roomId: room_id,
      guestIds,
      checkIn: check_in,
      checkOut: check_out,
      createdBy: user.id,
      newIds: guestIds.map(() => newId()),
    });
  } catch (e) {
    return dbError(e);
  }

  const room = await d.rooms.findOne({ _id: room_id }, { projection: { room_number: 1, hotel_id: 1 } });
  const [hotel, guests] = await Promise.all([
    room ? d.hotels.findOne({ _id: room.hotel_id }, { projection: { name: 1 } }) : null,
    d.guests.find({ _id: { $in: guestIds } }, { projection: { first_name: 1, family_id: 1 } }).toArray(),
  ]);
  await logActivity({
    actorUserId: user.id,
    actorType: "admin",
    action: "room.allocated",
    familyId: guests[0]?.family_id,
    summary: `${guests.map((g) => g.first_name).join(", ")} → ${hotel?.name ?? "Hotel"} room ${room?.room_number}`,
  });
  revalidatePath("/admin", "layout");
  return ok(`Allocated to room ${room?.room_number ?? ""}`);
}

export async function unallocate(allocationId: string): Promise<ActionResult> {
  await requireAdmin();
  try {
    await removeAllocation(allocationId);
  } catch (e) {
    return dbError(e);
  }
  revalidatePath("/admin", "layout");
  return ok("Guest removed from room");
}
