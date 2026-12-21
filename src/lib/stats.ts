import "server-only";
import { cache } from "react";
import { getSettings } from "@/lib/auth";
import { dayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import type { DashboardStats } from "@/lib/types";

const countBy = <T,>(items: T[], key: (item: T) => string) => {
  const out: Record<string, number> = {};
  for (const item of items) out[key(item)] = (out[key(item)] ?? 0) + 1;
  return out;
};

/** Organiser dashboard statistics. Call only after `requireAdmin()`. */
export const getDashboardStats = cache(async (): Promise<DashboardStats> => {
  const d = await db();
  const [settings, families, guests, rooms, allocations, travel, events, invitations, hotels, messageCounts] = await Promise.all([
    getSettings(),
    d.families.find({}, { projection: { _id: 1, side: 1, invited_at: 1, rsvp_submitted_at: 1 } }).toArray(),
    d.guests
      .find({}, { projection: { _id: 1, family_id: 1, age_group: 1, rsvp_status: 1, needs_accommodation: 1, dietary_preference: 1 } })
      .toArray(),
    d.rooms.find({}, { projection: { _id: 1, hotel_id: 1, capacity: 1, status: 1 } }).toArray(),
    d.allocations.find({}, { projection: { _id: 0, room_id: 1, guest_id: 1 } }).toArray(),
    d.travel.find({}, { projection: { _id: 0, guest_id: 1, arrival_at: 1, needs_pickup: 1, pickup_status: 1, needs_drop: 1 } }).toArray(),
    d.events.find({}, { projection: { _id: 0, id: 1, name: 1, starts_at: 1 } }).sort({ starts_at: 1 }).toArray(),
    d.eventGuests.find({}, { projection: { _id: 0, event_id: 1, status: 1 } }).toArray(),
    d.hotels.find({}, { projection: { _id: 0, id: 1, name: 1, sort_order: 1 } }).sort({ sort_order: 1, name: 1 }).toArray(),
    d.messages.aggregate<{ _id: string; n: number }>([{ $group: { _id: "$status", n: { $sum: 1 } } }]).toArray(),
  ]);

  const sideByFamily = new Map(families.map((f) => [f._id, f.side]));
  const allocatedGuests = new Set(allocations.map((a) => a.guest_id));
  const arrivingGuests = new Set(travel.filter((t) => t.arrival_at).map((t) => t.guest_id));
  const roomById = new Map(rooms.map((r) => [r._id, r]));
  const needsRoom = guests.filter((g) => g.needs_accommodation && g.rsvp_status !== "declined");
  const bedsAvailable = (list: typeof rooms) => list.filter((r) => r.status !== "maintenance").reduce((n, r) => n + r.capacity, 0);
  const arrivalsByDay = countBy(
    travel.filter((t) => t.arrival_at),
    (t) => dayKey(t.arrival_at!, settings.timezone),
  );

  return {
    families: families.length,
    families_responded: families.filter((f) => f.rsvp_submitted_at).length,
    families_invited: families.filter((f) => f.invited_at).length,
    guests: guests.length,
    guests_by_age: countBy(guests, (g) => g.age_group),
    rsvp: countBy(guests, (g) => g.rsvp_status),
    side: countBy(
      guests.filter((g) => sideByFamily.has(g.family_id)),
      (g) => sideByFamily.get(g.family_id)!,
    ),
    rooms: {
      total: rooms.length,
      capacity: bedsAvailable(rooms),
      occupied: new Set(allocations.map((a) => a.room_id)).size,
      beds_allocated: allocations.length,
    },
    accommodation: {
      needed: needsRoom.length,
      unallocated: needsRoom.filter((g) => !allocatedGuests.has(g._id)).length,
    },
    travel: {
      with_arrival: arrivingGuests.size,
      pickups_needed: travel.filter((t) => t.needs_pickup).length,
      pickups_pending: travel.filter((t) => t.needs_pickup && t.pickup_status === "pending").length,
      drops_needed: travel.filter((t) => t.needs_drop).length,
      attending_without_travel: guests.filter((g) => g.rsvp_status === "attending" && !arrivingGuests.has(g._id)).length,
    },
    arrivals_by_day: Object.entries(arrivalsByDay)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, count]) => ({ day, count })),
    events: events.map((e) => {
      const list = invitations.filter((i) => i.event_id === e.id);
      return {
        id: e.id,
        name: e.name,
        starts_at: e.starts_at,
        invited: list.length,
        attending: list.filter((i) => i.status === "attending").length,
        declined: list.filter((i) => i.status === "declined").length,
        pending: list.filter((i) => i.status === "pending" || i.status === "maybe").length,
      };
    }),
    hotels: hotels.map((h) => {
      const hotelRooms = rooms.filter((r) => r.hotel_id === h.id);
      const hotelAllocations = allocations.filter((a) => roomById.get(a.room_id)?.hotel_id === h.id);
      return {
        id: h.id,
        name: h.name,
        rooms: hotelRooms.length,
        capacity: bedsAvailable(hotelRooms),
        allocated: hotelAllocations.length,
        rooms_occupied: new Set(hotelAllocations.map((a) => a.room_id)).size,
      };
    }),
    dietary: countBy(
      guests.filter((g) => g.rsvp_status === "attending"),
      (g) => g.dietary_preference ?? "unspecified",
    ),
    messages: Object.fromEntries(messageCounts.map((m) => [m._id, m.n])),
  };
});
