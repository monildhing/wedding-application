import "server-only";
import { getSettings } from "@/lib/auth";
import { formatDate, formatDateTime } from "@/lib/dates";
import { db, noId } from "@/lib/db";
import {
  AGE_LABELS,
  CONTACT_CATEGORY_LABELS,
  DIETARY_LABELS,
  RSVP_LABELS,
  SIDE_LABELS,
  TRANSFER_STATUS_LABELS,
  TRAVEL_MODE_LABELS,
} from "@/lib/labels";
import { formatPhone } from "@/lib/phone";
import type { Sheet } from "@/lib/spreadsheet";
import type { Family, Guest, Hotel, Room, TravelDetails, WeddingEvent } from "@/lib/types";

export const REPORTS = {
  guests: { title: "Full guest list", description: "Every guest with RSVP, food, stay and travel details." },
  "event-headcount": { title: "Function headcount", description: "Attending, declined and pending per function, with a sheet per function." },
  catering: { title: "Catering report", description: "Food preferences and allergies of attending guests, per function." },
  rooming: { title: "Rooming lists", description: "One sheet per hotel — ready to send to each hotel." },
  arrivals: { title: "Arrivals & pickups", description: "Chronological arrivals with flight/train and pickup status." },
  departures: { title: "Departures & drops", description: "Chronological departures with drop status." },
  pending: { title: "RSVP follow-up list", description: "Families yet to reply, with phone numbers — your calling list." },
  contacts: { title: "Contact directory", description: "All coordinators, hotel desks and emergency numbers." },
} as const;

export type ReportKey = keyof typeof REPORTS | "event-guests";

type G = Guest & {
  families: Family | null;
  travel_details: TravelDetails | null;
  room_allocations: { check_in: string | null; check_out: string | null; rooms: (Room & { hotels: Hotel | null }) | null } | null;
};

const name = (g: { first_name: string; last_name: string | null }) => [g.first_name, g.last_name].filter(Boolean).join(" ");

/** Every guest with their family, travel and room, sorted by family name (primary contact first). */
async function loadGuests(): Promise<G[]> {
  const d = await db();
  const [guests, families, travel, allocations, rooms, hotels] = await Promise.all([
    d.guests.find({}, noId).sort({ family_id: 1, sort_order: 1 }).toArray(),
    d.families.find({}, noId).toArray(),
    d.travel.find({}, { projection: { _id: 0, updated_by: 0 } }).toArray(),
    d.allocations.find({}, { projection: { _id: 0, guest_id: 1, room_id: 1, check_in: 1, check_out: 1 } }).toArray(),
    d.rooms.find({}, { projection: { _id: 0, alloc_version: 0 } }).toArray(),
    d.hotels.find({}, noId).toArray(),
  ]);
  const familyById = new Map(families.map((f) => [f.id, f]));
  const travelByGuest = new Map(travel.map((t) => [t.guest_id, t]));
  const hotelById = new Map<string, Hotel>(hotels.map((h) => [h.id, h]));
  const roomById = new Map(rooms.map((r) => [r.id, { ...r, hotels: hotelById.get(r.hotel_id) ?? null }]));
  const allocationByGuest = new Map(
    allocations.map((a) => [a.guest_id, { check_in: a.check_in, check_out: a.check_out, rooms: roomById.get(a.room_id) ?? null }]),
  );
  return guests
    .map((g) => ({
      ...g,
      families: familyById.get(g.family_id) ?? null,
      travel_details: travelByGuest.get(g.id) ?? null,
      room_allocations: allocationByGuest.get(g.id) ?? null,
    }))
    .sort((a, b) => (a.families?.name ?? "").localeCompare(b.families?.name ?? "") || Number(b.is_primary) - Number(a.is_primary));
}

export async function buildReport(key: ReportKey, params: URLSearchParams): Promise<{ title: string; sheets: Sheet[] }> {
  const database = await db();
  const settings = await getSettings();
  const tz = settings.timezone;
  const dt = (v: string | null | undefined) => (v ? formatDateTime(v, tz) : "");
  const d = (v: string | null | undefined) => (v ? formatDate(v, tz, "EEE d MMM yyyy") : "");

  switch (key) {
    case "guests": {
      const [guests, priv] = await Promise.all([loadGuests(), database.familyPrivate.find({}, noId).toArray()]);
      const privBy = new Map(priv.map((p) => [p.family_id, p]));
      return {
        title: REPORTS.guests.title,
        sheets: [
          {
            name: "Guests",
            columns: [
              { header: "Family", key: "family", width: 24 },
              { header: "Side", key: "side" },
              { header: "Relationship", key: "relationship", width: 20 },
              { header: "Name", key: "name", width: 24 },
              { header: "Primary", key: "primary" },
              { header: "Age", key: "age" },
              { header: "Phone", key: "phone", width: 18 },
              { header: "Email", key: "email", width: 24 },
              { header: "City", key: "city" },
              { header: "RSVP", key: "rsvp" },
              { header: "Responded", key: "responded", width: 20 },
              { header: "Food", key: "food", width: 18 },
              { header: "Allergies", key: "allergies", width: 18 },
              { header: "Assistance", key: "assistance", width: 24 },
              { header: "Needs room", key: "needs_room" },
              { header: "Hotel", key: "hotel", width: 18 },
              { header: "Room", key: "room" },
              { header: "Check-in", key: "check_in", width: 16 },
              { header: "Check-out", key: "check_out", width: 16 },
              { header: "Arrival", key: "arrival", width: 20 },
              { header: "Arrival details", key: "arrival_details", width: 30 },
              { header: "Pickup", key: "pickup" },
              { header: "Departure", key: "departure", width: 20 },
              { header: "Departure details", key: "departure_details", width: 30 },
              { header: "Drop", key: "drop" },
              { header: "Invited", key: "invited", width: 20 },
              { header: "VIP", key: "vip" },
              { header: "Tags", key: "tags" },
              { header: "Internal notes", key: "notes", width: 30 },
            ],
            rows: guests.map((g) => {
              const f = g.families;
              const t = g.travel_details;
              const a = g.room_allocations;
              const p = f ? privBy.get(f.id) : undefined;
              return {
                family: f?.name,
                side: f ? SIDE_LABELS[f.side] : "",
                relationship: f?.relationship,
                name: name(g),
                primary: g.is_primary,
                age: AGE_LABELS[g.age_group],
                phone: formatPhone(g.phone),
                email: g.email,
                city: f?.city,
                rsvp: RSVP_LABELS[g.rsvp_status],
                responded: dt(g.rsvp_responded_at),
                food: g.dietary_preference ? DIETARY_LABELS[g.dietary_preference] : "",
                allergies: g.dietary_notes,
                assistance: g.accessibility_needs,
                needs_room: g.needs_accommodation,
                hotel: a?.rooms?.hotels?.name,
                room: a?.rooms?.room_number,
                check_in: d(a?.check_in),
                check_out: d(a?.check_out),
                arrival: dt(t?.arrival_at),
                arrival_details: [t?.arrival_mode && TRAVEL_MODE_LABELS[t.arrival_mode], t?.arrival_carrier, t?.arrival_from, t?.arrival_point].filter(Boolean).join(" · "),
                pickup: t?.needs_pickup ? TRANSFER_STATUS_LABELS[t.pickup_status] : "",
                departure: dt(t?.departure_at),
                departure_details: [t?.departure_mode && TRAVEL_MODE_LABELS[t.departure_mode], t?.departure_carrier, t?.departure_point, t?.departure_to].filter(Boolean).join(" · "),
                drop: t?.needs_drop ? TRANSFER_STATUS_LABELS[t.drop_status] : "",
                invited: dt(f?.invited_at),
                vip: p?.is_vip ?? false,
                tags: (p?.tags ?? []).join(", "),
                notes: p?.internal_notes,
              };
            }),
          },
        ],
      };
    }

    case "event-headcount":
    case "catering":
    case "event-guests": {
      const eventId = params.get("event");
      const [list, guests, invites] = await Promise.all([
        database.events
          .find(key === "event-guests" && eventId ? { _id: eventId } : {}, noId)
          .sort({ starts_at: 1 })
          .toArray(),
        loadGuests(),
        database.eventGuests.find({}, noId).toArray(),
      ]);
      const byId = new Map(guests.map((g) => [g.id, g]));

      if (key === "catering") {
        const diets = Object.keys(DIETARY_LABELS) as (keyof typeof DIETARY_LABELS)[];
        return {
          title: REPORTS.catering.title,
          sheets: [
            {
              name: "Food preferences",
              columns: [
                { header: "Function", key: "event", width: 22 },
                { header: "Date", key: "date", width: 20 },
                { header: "Attending", key: "total" },
                { header: "Adults", key: "adults" },
                { header: "Children", key: "children" },
                ...diets.map((k) => ({ header: DIETARY_LABELS[k], key: k, width: 16 })),
                { header: "Not specified", key: "unspecified", width: 14 },
              ],
              rows: list.map((e) => {
                const attending = invites.filter((i) => i.event_id === e.id && i.status === "attending").map((i) => byId.get(i.guest_id)).filter(Boolean) as G[];
                return {
                  event: e.name,
                  date: dt(e.starts_at),
                  total: attending.length,
                  adults: attending.filter((g) => g.age_group === "adult").length,
                  children: attending.filter((g) => g.age_group !== "adult").length,
                  ...Object.fromEntries(diets.map((k) => [k, attending.filter((g) => g.dietary_preference === k).length])),
                  unspecified: attending.filter((g) => !g.dietary_preference).length,
                };
              }),
            },
            {
              name: "Allergies",
              columns: [
                { header: "Guest", key: "name", width: 24 },
                { header: "Family", key: "family", width: 24 },
                { header: "Food", key: "food", width: 18 },
                { header: "Allergies / notes", key: "notes", width: 40 },
              ],
              rows: guests
                .filter((g) => g.rsvp_status === "attending" && g.dietary_notes)
                .map((g) => ({ name: name(g), family: g.families?.name, food: g.dietary_preference ? DIETARY_LABELS[g.dietary_preference] : "", notes: g.dietary_notes })),
            },
          ],
        };
      }

      const guestSheet = (e: WeddingEvent): Sheet => ({
        name: e.name,
        columns: [
          { header: "Guest", key: "name", width: 24 },
          { header: "Family", key: "family", width: 24 },
          { header: "Side", key: "side" },
          { header: "Age", key: "age" },
          { header: "RSVP", key: "status" },
          { header: "Food", key: "food", width: 18 },
          { header: "Phone", key: "phone", width: 18 },
        ],
        rows: invites
          .filter((i) => i.event_id === e.id)
          .map((i) => ({ i, g: byId.get(i.guest_id) }))
          .filter((x) => x.g)
          .sort((a, b) => (a.g!.families?.name ?? "").localeCompare(b.g!.families?.name ?? ""))
          .map(({ i, g }) => ({
            name: name(g!),
            family: g!.families?.name,
            side: g!.families ? SIDE_LABELS[g!.families.side] : "",
            age: AGE_LABELS[g!.age_group],
            status: RSVP_LABELS[i.status],
            food: g!.dietary_preference ? DIETARY_LABELS[g!.dietary_preference] : "",
            phone: formatPhone(g!.phone),
          })),
      });

      if (key === "event-guests") return { title: `${list[0]?.name ?? "Event"} guest list`, sheets: list.map(guestSheet) };

      return {
        title: REPORTS["event-headcount"].title,
        sheets: [
          {
            name: "Summary",
            columns: [
              { header: "Function", key: "event", width: 22 },
              { header: "Starts", key: "date", width: 22 },
              { header: "Invited", key: "invited" },
              { header: "Attending", key: "attending" },
              { header: "Not sure", key: "maybe" },
              { header: "Declined", key: "declined" },
              { header: "Awaiting", key: "pending" },
            ],
            rows: list.map((e) => {
              const rows = invites.filter((i) => i.event_id === e.id);
              const c = (s: string) => rows.filter((r) => r.status === s).length;
              return { event: e.name, date: dt(e.starts_at), invited: rows.length, attending: c("attending"), maybe: c("maybe"), declined: c("declined"), pending: c("pending") };
            }),
          },
          ...list.map(guestSheet),
        ],
      };
    }

    case "rooming": {
      const [hotels, rooms, guests] = await Promise.all([
        database.hotels.find({}, noId).sort({ sort_order: 1 }).toArray(),
        database.rooms.find({}, noId).toArray(),
        loadGuests(),
      ]);
      return {
        title: REPORTS.rooming.title,
        sheets: hotels.map((h) => ({
          name: h.name,
          columns: [
            { header: "Room", key: "room" },
            { header: "Type", key: "type", width: 14 },
            { header: "Beds", key: "beds" },
            { header: "Guests", key: "guests", width: 40 },
            { header: "Family", key: "family", width: 24 },
            { header: "Contact phone", key: "phone", width: 18 },
            { header: "Check-in", key: "check_in", width: 16 },
            { header: "Check-out", key: "check_out", width: 16 },
            { header: "Arrival", key: "arrival", width: 20 },
            { header: "Special requests", key: "requests", width: 36 },
            { header: "Room notes", key: "notes", width: 24 },
          ],
          rows: rooms
            .filter((r) => r.hotel_id === h.id)
            .sort((a, b) => a.room_number.localeCompare(b.room_number, undefined, { numeric: true }))
            .map((r) => {
              const occ = guests.filter((g) => g.room_allocations?.rooms?.id === r.id);
              const families = [...new Set(occ.map((g) => g.families?.name).filter(Boolean))];
              const contact = occ.find((g) => g.phone) ?? null;
              const arrival = occ.map((g) => g.travel_details?.arrival_at).filter(Boolean).sort()[0];
              return {
                room: r.room_number,
                type: r.room_type,
                beds: r.capacity,
                guests: occ.map(name).join(", ") || (r.status === "available" ? "— vacant —" : `— ${r.status} —`),
                family: families.join(", "),
                phone: formatPhone(contact?.phone),
                check_in: d(occ[0]?.room_allocations?.check_in),
                check_out: d(occ[0]?.room_allocations?.check_out),
                arrival: dt(arrival),
                requests: occ.map((g) => (g.accessibility_needs ? `${g.first_name}: ${g.accessibility_needs}` : "")).filter(Boolean).join("; "),
                notes: r.notes,
              };
            }),
        })),
      };
    }

    case "arrivals":
    case "departures": {
      const arrivals = key === "arrivals";
      const guests = (await loadGuests()).filter((g) => (arrivals ? g.travel_details?.arrival_at : g.travel_details?.departure_at));
      guests.sort((a, b) =>
        (arrivals ? a.travel_details!.arrival_at! : a.travel_details!.departure_at!).localeCompare(arrivals ? b.travel_details!.arrival_at! : b.travel_details!.departure_at!),
      );
      return {
        title: REPORTS[key].title,
        sheets: [
          {
            name: arrivals ? "Arrivals" : "Departures",
            columns: [
              { header: "Date & time", key: "when", width: 22 },
              { header: "Guest", key: "name", width: 24 },
              { header: "Family", key: "family", width: 24 },
              { header: "Phone", key: "phone", width: 18 },
              { header: "Mode", key: "mode" },
              { header: "Flight / train", key: "carrier", width: 20 },
              { header: arrivals ? "From" : "To", key: "city", width: 16 },
              { header: arrivals ? "Arriving at" : "Departing from", key: "point", width: 28 },
              { header: arrivals ? "Pickup needed" : "Drop needed", key: "needed" },
              { header: "Status", key: "status" },
              { header: "Driver / vehicle", key: "details", width: 30 },
              { header: "Hotel", key: "hotel", width: 18 },
              { header: "Notes", key: "notes", width: 30 },
            ],
            rows: guests.map((g) => {
              const t = g.travel_details!;
              const family = g.families;
              const contact = g.phone ?? guests.find((x) => x.family_id === g.family_id && x.phone)?.phone ?? null;
              return {
                when: dt(arrivals ? t.arrival_at : t.departure_at),
                name: name(g),
                family: family?.name,
                phone: formatPhone(contact),
                mode: (arrivals ? t.arrival_mode : t.departure_mode) ? TRAVEL_MODE_LABELS[(arrivals ? t.arrival_mode : t.departure_mode)!] : "",
                carrier: arrivals ? t.arrival_carrier : t.departure_carrier,
                city: arrivals ? t.arrival_from : t.departure_to,
                point: arrivals ? t.arrival_point : t.departure_point,
                needed: arrivals ? t.needs_pickup : t.needs_drop,
                status: (arrivals ? t.needs_pickup : t.needs_drop) ? TRANSFER_STATUS_LABELS[arrivals ? t.pickup_status : t.drop_status] : "",
                details: arrivals ? t.pickup_details : t.drop_details,
                hotel: g.room_allocations?.rooms?.hotels?.name,
                notes: t.notes,
              };
            }),
          },
        ],
      };
    }

    case "pending": {
      const guests = await loadGuests();
      const families = new Map<string, G[]>();
      for (const g of guests) families.set(g.family_id, [...(families.get(g.family_id) ?? []), g]);
      return {
        title: REPORTS.pending.title,
        sheets: [
          {
            name: "Awaiting RSVP",
            columns: [
              { header: "Family", key: "family", width: 24 },
              { header: "Side", key: "side" },
              { header: "Relationship", key: "relationship", width: 20 },
              { header: "Primary contact", key: "contact", width: 22 },
              { header: "Phone", key: "phone", width: 18 },
              { header: "Guests awaiting", key: "awaiting", width: 30 },
              { header: "Invited", key: "invited", width: 20 },
            ],
            rows: [...families.values()]
              .filter((members) => members.some((m) => m.rsvp_status === "pending"))
              .map((members) => {
                const primary = members.find((m) => m.is_primary) ?? members[0]!;
                const f = primary.families;
                return {
                  family: f?.name,
                  side: f ? SIDE_LABELS[f.side] : "",
                  relationship: f?.relationship,
                  contact: name(primary),
                  phone: formatPhone(primary.phone ?? members.find((m) => m.phone)?.phone),
                  awaiting: members.filter((m) => m.rsvp_status === "pending").map((m) => m.first_name).join(", "),
                  invited: f?.invited_at ? dt(f.invited_at) : "Not yet",
                };
              }),
          },
        ],
      };
    }

    case "contacts": {
      const [contacts, hotels] = await Promise.all([
        database.contacts.find({}, noId).sort({ is_emergency: -1, sort_order: 1 }).toArray(),
        database.hotels.find({}, { projection: { _id: 0, id: 1, name: 1 } }).toArray(),
      ]);
      const hotelName = new Map(hotels.map((h) => [h.id, h.name]));
      return {
        title: REPORTS.contacts.title,
        sheets: [
          {
            name: "Contacts",
            columns: [
              { header: "Name", key: "name", width: 24 },
              { header: "Role", key: "role", width: 32 },
              { header: "Category", key: "category", width: 18 },
              { header: "Phone", key: "phone", width: 18 },
              { header: "Email", key: "email", width: 24 },
              { header: "Available", key: "hours", width: 18 },
              { header: "Emergency", key: "emergency" },
              { header: "Visible to guests", key: "visible" },
              { header: "Hotel", key: "hotel", width: 18 },
            ],
            rows: contacts.map((c) => ({
              name: c.name,
              role: c.role,
              category: CONTACT_CATEGORY_LABELS[c.category],
              phone: formatPhone(c.phone) || c.phone,
              email: c.email,
              hours: c.available_hours,
              emergency: c.is_emergency,
              visible: c.visible_to_guests,
              hotel: c.hotel_id ? hotelName.get(c.hotel_id) : "",
            })),
          },
        ],
      };
    }
  }
}
