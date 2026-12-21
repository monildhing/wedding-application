import "server-only";
import { cache } from "react";
import { getSettings, requireGuest } from "@/lib/auth";
import { db, noId } from "@/lib/db";
import type { Contact, Hotel, Room, RoomAllocation } from "@/lib/types";

export type MemberAllocation = RoomAllocation & { rooms: (Room & { hotels: Hotel | null }) | null };

/**
 * Everything the guest portal needs, scoped to the guest's own family:
 * its members, their RSVPs, travel and rooms, and only the published events
 * the family is invited to. Guests never query the database directly.
 */
export const getGuestPortal = cache(async () => {
  const { user, guest } = await requireGuest();
  const d = await db();

  const [settings, family, members] = await Promise.all([
    getSettings(),
    d.families.findOne({ _id: guest.family_id }, noId),
    d.guests.find({ family_id: guest.family_id }, noId).sort({ is_primary: -1, sort_order: 1 }).toArray(),
  ]);
  if (!family) throw new Error("Family not found");
  const memberIds = members.map((m) => m.id);

  const [eventGuests, allocationRows, travel] = await Promise.all([
    d.eventGuests.find({ guest_id: { $in: memberIds } }, noId).toArray(),
    d.allocations.find({ guest_id: { $in: memberIds } }, { projection: { _id: 0, created_by: 0 } }).toArray(),
    d.travel.find({ guest_id: { $in: memberIds } }, { projection: { _id: 0, updated_by: 0 } }).toArray(),
  ]);

  const eventIds = [...new Set(eventGuests.map((eg) => eg.event_id))];
  const roomIds = [...new Set(allocationRows.map((a) => a.room_id))];
  const [events, rooms] = await Promise.all([
    d.events.find({ _id: { $in: eventIds }, is_published: true }, noId).sort({ starts_at: 1 }).toArray(),
    d.rooms.find({ _id: { $in: roomIds } }, { projection: { _id: 0, alloc_version: 0 } }).toArray(),
  ]);
  const hotels = await d.hotels.find({ _id: { $in: [...new Set(rooms.map((r) => r.hotel_id))] } }, noId).toArray();

  const hotelById = new Map<string, Hotel>(hotels.map((h) => [h.id, h]));
  const roomById = new Map(rooms.map((r) => [r.id, { ...r, hotels: hotelById.get(r.hotel_id) ?? null }]));
  const allocations: MemberAllocation[] = allocationRows.map((a) => ({ ...a, rooms: roomById.get(a.room_id) ?? null }));

  return {
    user,
    me: guest,
    settings,
    family,
    members,
    events,
    eventGuests,
    allocations,
    travel,
    /** Events (published or not) the family is invited to; used to pick relevant contacts. */
    invitedEventIds: eventIds,
    hotelIds: hotels.map((h) => h.id),
  };
});

export type GuestPortal = Awaited<ReturnType<typeof getGuestPortal>>;

/** Contacts visible to the guest: general ones plus those for their hotel or their events. */
export async function getGuestContacts(portal: Pick<GuestPortal, "invitedEventIds" | "hotelIds">): Promise<Contact[]> {
  return (await db()).contacts
    .find(
      {
        visible_to_guests: true,
        $and: [
          { $or: [{ hotel_id: null }, { hotel_id: { $in: portal.hotelIds } }] },
          { $or: [{ event_id: null }, { event_id: { $in: portal.invitedEventIds } }] },
        ],
      },
      { projection: { _id: 0, created_at: 0, updated_at: 0 } },
    )
    .sort({ sort_order: 1, name: 1 })
    .toArray();
}

export function groupAllocationsByHotel(allocations: MemberAllocation[]) {
  const hotels = new Map<string, { hotel: Hotel; rooms: Map<string, { room: Room; guestIds: string[]; check_in: string | null; check_out: string | null }> }>();
  for (const a of allocations) {
    const room = a.rooms;
    const hotel = room?.hotels;
    if (!room || !hotel) continue;
    if (!hotels.has(hotel.id)) hotels.set(hotel.id, { hotel, rooms: new Map() });
    const entry = hotels.get(hotel.id)!;
    if (!entry.rooms.has(room.id)) entry.rooms.set(room.id, { room, guestIds: [], check_in: a.check_in, check_out: a.check_out });
    entry.rooms.get(room.id)!.guestIds.push(a.guest_id);
  }
  return [...hotels.values()].map((h) => ({ hotel: h.hotel, rooms: [...h.rooms.values()] }));
}
