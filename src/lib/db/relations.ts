import "server-only";
import type { ClientSession } from "mongodb";
import { AppError } from "@/lib/actions";
import { db, eventGuestId, nowIso, transaction } from "@/lib/db";

/**
 * Referential rules that the app enforces itself: cascading deletes,
 * clearing references to deleted records, automatic invitations to events
 * open to everyone, and room capacity.
 */

/** Gives new guests an invitation to every event that is open to all guests. */
export async function inviteToOpenEvents(guestIds: string[], session?: ClientSession) {
  if (!guestIds.length) return;
  const d = await db();
  const open = await d.events.find({ audience: "all" }, { projection: { _id: 1 }, session }).toArray();
  await upsertInvitations(
    open.flatMap((e) => guestIds.map((guestId) => ({ eventId: e._id, guestId }))),
    session,
  );
}

/** Invites every guest to an event (used when an event is open to all guests). */
export async function inviteEveryone(eventId: string) {
  const d = await db();
  const guests = await d.guests.find({}, { projection: { _id: 1 } }).toArray();
  await upsertInvitations(guests.map((g) => ({ eventId, guestId: g._id })));
}

/** Adds pending invitations; existing ones (and their responses) are left untouched. */
export async function upsertInvitations(pairs: { eventId: string; guestId: string }[], session?: ClientSession) {
  if (!pairs.length) return;
  const d = await db();
  for (let i = 0; i < pairs.length; i += 1000) {
    await d.eventGuests.bulkWrite(
      pairs.slice(i, i + 1000).map(({ eventId, guestId }) => ({
        updateOne: {
          filter: { _id: eventGuestId(eventId, guestId) },
          update: { $setOnInsert: { event_id: eventId, guest_id: guestId, status: "pending" as const, responded_at: null } },
          upsert: true,
        },
      })),
      { ordered: false, session },
    );
  }
}

/** Deletes guests and everything that belongs to them. Returns their login account ids. */
export async function deleteGuestsCascade(guestIds: string[], session: ClientSession) {
  if (!guestIds.length) return [];
  const d = await db();
  const guests = await d.guests.find({ _id: { $in: guestIds } }, { projection: { auth_user_id: 1 }, session }).toArray();
  const allocations = await d.allocations.find({ guest_id: { $in: guestIds } }, { projection: { room_id: 1 }, session }).toArray();
  await bumpRooms(allocations.map((a) => a.room_id), session);
  // Operations inside a transaction must run one after another.
  await d.travel.deleteMany({ guest_id: { $in: guestIds } }, { session });
  await d.allocations.deleteMany({ guest_id: { $in: guestIds } }, { session });
  await d.eventGuests.deleteMany({ guest_id: { $in: guestIds } }, { session });
  await d.accessTokens.deleteMany({ guest_id: { $in: guestIds } }, { session });
  await d.messages.updateMany({ guest_id: { $in: guestIds } }, { $set: { guest_id: null } }, { session });
  await d.activity.updateMany({ guest_id: { $in: guestIds } }, { $set: { guest_id: null } }, { session });
  // Calls already placed keep their transcript; calls not yet placed are called off.
  await d.calls.updateMany(
    { guest_id: { $in: guestIds }, status: "queued" },
    { $set: { status: "cancelled", error: "The guest was removed", updated_at: new Date().toISOString() } },
    { session },
  );
  await d.guests.deleteMany({ _id: { $in: guestIds } }, { session });
  return guests.map((g) => g.auth_user_id);
}

/** Deletes a family with its members and their data. Returns the members' login account ids. */
export async function deleteFamilyCascade(familyId: string) {
  return transaction(async (session) => {
    const d = await db();
    const members = await d.guests.find({ family_id: familyId }, { projection: { _id: 1 }, session }).toArray();
    const userIds = await deleteGuestsCascade(members.map((m) => m._id), session);
    await d.familyPrivate.deleteOne({ _id: familyId }, { session });
    await d.activity.deleteMany({ family_id: familyId }, { session });
    await d.messages.updateMany({ family_id: familyId }, { $set: { family_id: null } }, { session });
    // Call transcripts are personal data of this family.
    await d.calls.deleteMany({ family_id: familyId }, { session });
    await d.families.deleteOne({ _id: familyId }, { session });
    return userIds;
  });
}

export async function deleteEventCascade(eventId: string) {
  await transaction(async (session) => {
    const d = await db();
    await d.eventGuests.deleteMany({ event_id: eventId }, { session });
    await d.contacts.updateMany({ event_id: eventId }, { $set: { event_id: null } }, { session });
    await d.events.deleteOne({ _id: eventId }, { session });
  });
}

/** Deletes a hotel and its rooms. Refuses while guests are allocated to it. */
export async function deleteHotelCascade(hotelId: string) {
  await transaction(async (session) => {
    const d = await db();
    const rooms = await d.rooms.find({ hotel_id: hotelId }, { projection: { _id: 1 }, session }).toArray();
    const roomIds = rooms.map((r) => r._id);
    await bumpRooms(roomIds, session);
    const allocated = await d.allocations.countDocuments({ room_id: { $in: roomIds } }, { session });
    if (allocated > 0) throw new AppError(`This hotel has ${allocated} allocated guests. Move them to another hotel first.`);
    await d.rooms.deleteMany({ hotel_id: hotelId }, { session });
    await d.contacts.updateMany({ hotel_id: hotelId }, { $set: { hotel_id: null } }, { session });
    await d.hotels.deleteOne({ _id: hotelId }, { session });
  });
}

/**
 * Touches rooms inside a transaction. Two transactions that touch the same
 * room conflict, so capacity checks on one room never run concurrently.
 */
async function bumpRooms(roomIds: string[], session: ClientSession) {
  if (!roomIds.length) return;
  await (await db()).rooms.updateMany({ _id: { $in: [...new Set(roomIds)] } }, { $inc: { alloc_version: 1 } }, { session });
}

/**
 * Moves guests into a room (replacing any previous allocation). Capacity and
 * maintenance status are checked inside the transaction, so concurrent
 * organisers can never overbook a room.
 */
export async function allocateToRoom(input: {
  roomId: string;
  guestIds: string[];
  checkIn: string | null;
  checkOut: string | null;
  createdBy: string;
  newIds: string[];
}) {
  await transaction(async (session) => {
    const d = await db();
    const previous = await d.allocations.find({ guest_id: { $in: input.guestIds } }, { projection: { room_id: 1 }, session }).toArray();
    await bumpRooms([input.roomId, ...previous.map((p) => p.room_id)], session);

    const room = await d.rooms.findOne({ _id: input.roomId }, { session });
    if (!room) throw new AppError("Room not found");
    if (room.status === "maintenance") throw new AppError(`Room ${room.room_number} is under maintenance and cannot be allocated`);

    await d.allocations.deleteMany({ guest_id: { $in: input.guestIds } }, { session });
    const used = await d.allocations.countDocuments({ room_id: input.roomId }, { session });
    if (used + input.guestIds.length > room.capacity) throw new AppError(`Room ${room.room_number} is full (capacity ${room.capacity})`);

    const now = nowIso();
    await d.allocations.insertMany(
      input.guestIds.map((guestId, i) => ({
        _id: input.newIds[i]!,
        id: input.newIds[i]!,
        room_id: input.roomId,
        guest_id: guestId,
        check_in: input.checkIn,
        check_out: input.checkOut,
        created_by: input.createdBy,
        created_at: now,
      })),
      { session },
    );
  });
}

export async function removeAllocation(allocationId: string) {
  await transaction(async (session) => {
    const d = await db();
    const allocation = await d.allocations.findOne({ _id: allocationId }, { projection: { room_id: 1 }, session });
    if (!allocation) return;
    await bumpRooms([allocation.room_id], session);
    await d.allocations.deleteOne({ _id: allocationId }, { session });
  });
}

/** Updates a room; its capacity can't drop below the number of guests already in it. */
export async function updateRoom(
  roomId: string,
  values: { room_number: string; room_type: string | null; floor: string | null; capacity: number; status: "available" | "blocked" | "maintenance"; notes: string | null },
) {
  await transaction(async (session) => {
    const d = await db();
    await bumpRooms([roomId], session);
    const used = await d.allocations.countDocuments({ room_id: roomId }, { session });
    if (used > values.capacity) {
      throw new AppError(`Room ${values.room_number} already has ${used} guests; capacity cannot be lower than that`);
    }
    await d.rooms.updateOne({ _id: roomId }, { $set: { ...values, updated_at: nowIso() } }, { session });
  });
}

/** Deletes a room. Refuses while guests are allocated to it. */
export async function deleteRoom(roomId: string) {
  await transaction(async (session) => {
    const d = await db();
    await bumpRooms([roomId], session);
    if (await d.allocations.countDocuments({ room_id: roomId }, { session })) {
      throw new AppError("Move the guests out of this room before deleting it.");
    }
    await d.rooms.deleteOne({ _id: roomId }, { session });
  });
}
