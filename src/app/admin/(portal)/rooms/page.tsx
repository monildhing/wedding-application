import type { Metadata } from "next";
import { Building2 } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader, TabLinks } from "@/components/ui/misc";
import { getSettings, requireAdmin } from "@/lib/auth";
import { addDays, format } from "date-fns";
import { dayKey, formatDate } from "@/lib/dates";
import { db, noId } from "@/lib/db";
import { fullName } from "@/lib/utils";
import { RoomsBoard, type BoardRoom, type WaitingFamily } from "./rooms-board";

export const metadata: Metadata = { title: "Room Management" };

export default async function RoomsPage({ searchParams }: PageProps<"/admin/rooms">) {
  const sp = await searchParams;
  await requireAdmin();
  const d = await db();

  const [hotels, settings] = await Promise.all([d.hotels.find({}, noId).sort({ sort_order: 1, name: 1 }).toArray(), getSettings()]);
  if (hotels.length === 0) {
    return (
      <>
        <PageHeader title="Room Management" />
        <Card>
          <EmptyState icon={<Building2 />} title="Add a hotel first" description="Rooms belong to hotels." action={<ButtonLink href="/admin/hotels">Go to Hotels</ButtonLink>} />
        </Card>
      </>
    );
  }

  const hotel = hotels.find((h) => h.id === sp.hotel) ?? hotels[0]!;
  const tz = settings.timezone;

  const [roomRows, waitingGuests, allocated] = await Promise.all([
    d.rooms.find({ hotel_id: hotel.id }, { projection: { _id: 0, alloc_version: 0 } }).toArray(),
    d.guests
      .find(
        { needs_accommodation: true, rsvp_status: { $ne: "declined" } },
        { projection: { _id: 0, id: 1, first_name: 1, last_name: 1, family_id: 1, sort_order: 1, accessibility_needs: 1 } },
      )
      .toArray(),
    d.allocations.find({}, { projection: { _id: 0, id: 1, guest_id: 1, room_id: 1, check_in: 1, check_out: 1 } }).toArray(),
  ]);
  const roomIds = new Set(roomRows.map((r) => r.id));
  const occupancy = allocated.filter((a) => roomIds.has(a.room_id));
  const allocatedGuests = new Set(allocated.map((a) => a.guest_id));
  const unallocated = waitingGuests.filter((g) => !allocatedGuests.has(g.id));
  const [occupants, travel] = await Promise.all([
    d.guests
      .find({ _id: { $in: occupancy.map((a) => a.guest_id) } }, { projection: { _id: 0, id: 1, first_name: 1, last_name: 1, family_id: 1 } })
      .toArray(),
    d.travel.find({ _id: { $in: unallocated.map((g) => g.id) } }, { projection: { _id: 0, guest_id: 1, arrival_at: 1, departure_at: 1 } }).toArray(),
  ]);
  const familyIds = [...new Set([...occupants, ...unallocated].map((g) => g.family_id))];
  const families = await d.families.find({ _id: { $in: familyIds } }, { projection: { _id: 0, id: 1, name: 1 } }).toArray();
  const familyName = new Map(families.map((f) => [f.id, f.name]));
  const occupantById = new Map(occupants.map((g) => [g.id, g]));
  const travelByGuest = new Map(travel.map((t) => [t.guest_id, t]));

  const rooms: BoardRoom[] = roomRows
    .sort((a, b) => a.room_number.localeCompare(b.room_number, undefined, { numeric: true }))
    .map((r) => ({
      id: r.id,
      room_number: r.room_number,
      room_type: r.room_type,
      floor: r.floor,
      capacity: r.capacity,
      status: r.status,
      notes: r.notes,
      occupants: occupancy
        .filter((a) => a.room_id === r.id)
        .map((a) => {
          const g = occupantById.get(a.guest_id);
          return {
            allocationId: a.id,
            guestId: a.guest_id,
            name: g ? fullName(g) : "Guest",
            familyId: g?.family_id ?? "",
            familyName: (g && familyName.get(g.family_id)) ?? "",
            dates: a.check_in ? `${formatDate(a.check_in, tz, "d MMM")} → ${formatDate(a.check_out, tz, "d MMM")}` : "",
          };
        }),
    }));

  const defaultIn = settings.start_date ? format(addDays(new Date(`${settings.start_date}T12:00:00Z`), -1), "yyyy-MM-dd") : "";
  const defaultOut = settings.end_date ? format(addDays(new Date(`${settings.end_date}T12:00:00Z`), 1), "yyyy-MM-dd") : "";

  const byFamily = new Map<string, WaitingFamily & { arrivals: string[]; departures: string[] }>();
  for (const g of unallocated) {
    const entry = byFamily.get(g.family_id) ?? {
      id: g.family_id,
      name: familyName.get(g.family_id) ?? "Family",
      members: [],
      checkIn: defaultIn,
      checkOut: defaultOut,
      arrivals: [],
      departures: [],
      note: undefined,
    };
    entry.members.push({ id: g.id, name: fullName(g) });
    const t = travelByGuest.get(g.id);
    if (t?.arrival_at) entry.arrivals.push(dayKey(t.arrival_at, tz));
    if (t?.departure_at) entry.departures.push(dayKey(t.departure_at, tz));
    if (g.accessibility_needs && !entry.note) entry.note = `${g.first_name}: ${g.accessibility_needs}`;
    byFamily.set(g.family_id, entry);
  }
  const waiting: WaitingFamily[] = [...byFamily.values()]
    .map(({ arrivals, departures, ...w }) => ({
      ...w,
      checkIn: arrivals.sort()[0] ?? w.checkIn,
      checkOut: departures.sort().at(-1) ?? w.checkOut,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const totalBeds = rooms.reduce((n, r) => n + (r.status === "maintenance" ? 0 : r.capacity), 0);
  const usedBeds = rooms.reduce((n, r) => n + r.occupants.length, 0);

  return (
    <>
      <PageHeader
        title="Room Management"
        description={`${hotel.name}: ${rooms.length} rooms · ${usedBeds} of ${totalBeds} beds allocated`}
        actions={
          <ButtonLink href="/admin/hotels" variant="secondary" icon={<Building2 />}>
            Hotels
          </ButtonLink>
        }
      />
      <TabLinks
        active={hotel.id}
        tabs={hotels.map((h) => ({
          key: h.id,
          label: h.name,
          href: `/admin/rooms?hotel=${h.id}${typeof sp.family === "string" ? `&family=${sp.family}` : ""}`,
        }))}
      />
      <RoomsBoard
        key={hotel.id}
        hotelId={hotel.id}
        hotelName={hotel.name}
        rooms={rooms}
        waiting={waiting}
        initialFamilyId={typeof sp.family === "string" ? sp.family : undefined}
      />
    </>
  );
}
