/**
 * Database maintenance for the MongoDB database named in .env.local.
 *
 *   npm run db:setup              Create indexes and, in an empty database, the wedding data (safe to re-run).
 *   npm run db:seed               Replace the wedding settings, events, hotels, rooms and contacts with the
 *                                 data in scripts/wedding-data.ts. Refused once the guest list has families.
 *   npm run db:reset -- --yes     Drop the whole database, then run setup again.
 */
import { parseArgs } from "node:util";
import type { Db, MongoClient } from "mongodb";
import { SETTINGS_ID, collections, ensureIndexes } from "@/lib/db/schema";
import { contactDoc, eventDoc, hotelDoc, roomDoc, settingsDoc, templateDoc } from "@/lib/db/defaults";
import type { TemplatePurpose } from "@/lib/types";
import { connect, describeUri, parseCli } from "./connect";
import { CONTACTS, EVENTS, HOTELS, SETTINGS, VENUE } from "./wedding-data";

const { positionals, values } = parseCli(() => parseArgs({ allowPositionals: true, options: { yes: { type: "boolean", default: false } } }));
const command = positionals[0];

/* ------------------------------------------------------------------ wedding data */

const TEMPLATES: { name: string; purpose: TemplatePurpose; body: string }[] = [
  {
    name: "Wedding invitation",
    purpose: "invitation",
    body: `Namaste {{guest_name}} 🙏

With the blessings of our elders, we joyfully invite {{salutation}} to celebrate the wedding of *{{couple_names}}*.

📅 {{wedding_dates}}
📍 {{venue_name}}, {{city}}

Your personal invitation — with the schedule, your stay and RSVP — is here:
{{invite_link}}

Kindly RSVP by {{rsvp_deadline}}.

With love,
{{couple_names}} & family`,
  },
  {
    name: "RSVP reminder",
    purpose: "rsvp_reminder",
    body: `Hi {{guest_name}}, a gentle reminder to RSVP for *{{couple_names}}*'s wedding by {{rsvp_deadline}}. It takes less than a minute:
{{invite_link}}

Thank you! 🙏`,
  },
  {
    name: "Share travel details",
    purpose: "travel_request",
    body: `Hi {{guest_name}}, we are arranging airport and railway station pickups for the wedding 🚗

Please share your arrival and departure details here so we can plan for you:
{{invite_link}}

Need help? Call {{support_phone}}.`,
  },
  {
    name: "Your stay details",
    purpose: "room_details",
    body: `Hi {{guest_name}}, your stay for the wedding is all set 🏨

*{{hotel_name}}*
Room: {{room_number}}
Check-in: {{check_in}}
{{hotel_address}}

Directions and everything else you need: {{invite_link}}
For any help, call {{support_phone}}.`,
  },
  {
    name: "Event day reminder",
    purpose: "event_reminder",
    body: `Good morning {{guest_name}} ☀️ We can't wait to celebrate with you!

Today's schedule, dress code and venue directions are in your invitation:
{{invite_link}}`,
  },
  {
    name: "Thank you",
    purpose: "thank_you",
    body: `Dear {{guest_name}}, thank you for being part of our celebration and for all your love and blessings. It meant the world to us. 💛

— {{couple_names}}`,
  },
];

/** New documents for the wedding data in scripts/wedding-data.ts. */
function weddingDocs() {
  const events = EVENTS.map((e, i) =>
    eventDoc({
      name: e.name,
      description: e.description,
      starts_at: new Date(`${e.starts}:00+05:30`).toISOString(),
      venue_name: VENUE.name,
      venue_address: VENUE.address,
      map_url: VENUE.map_url,
      sort_order: i + 1,
    }),
  );
  const hotels = HOTELS.map((h, i) => hotelDoc({ ...h.hotel, sort_order: i + 1 }));
  const rooms = HOTELS.flatMap((h, i) =>
    h.floors.flatMap(({ floor, rooms: count }) =>
      Array.from({ length: count }, (_, n) =>
        roomDoc({ hotel_id: hotels[i]!.id, room_number: String(floor === null ? n + 1 : floor * 100 + n + 1), floor: floor === null ? null : String(floor) }),
      ),
    ),
  );
  const contacts = CONTACTS.map((c, i) => contactDoc({ ...c, category: "family", sort_order: i + 1 }));
  return { events, hotels, rooms, contacts };
}

function describe(w: ReturnType<typeof weddingDocs>) {
  const perHotel = w.hotels.map((h) => `${h.name} ${w.rooms.filter((r) => r.hotel_id === h.id).length}`).join(", ");
  return `${w.events.length} events, ${w.hotels.length} hotels with ${w.rooms.length} rooms (${perHotel}) and ${w.contacts.length} contacts`;
}

/* ------------------------------------------------------------------ setup */

async function setup(database: Db) {
  const d = collections(database);
  await ensureIndexes(database);
  console.log("✓ Indexes are in place");

  if (await d.settings.countDocuments({ _id: SETTINGS_ID })) {
    console.log("✓ Wedding data already exists — nothing else to do");
    return;
  }

  const w = weddingDocs();
  await d.events.insertMany(w.events);
  await d.hotels.insertMany(w.hotels);
  await d.rooms.insertMany(w.rooms);
  await d.contacts.insertMany(w.contacts);
  await d.templates.insertMany(TEMPLATES.map((t) => templateDoc(t)));

  // Settings last: their presence marks the setup as complete.
  await d.settings.insertOne(settingsDoc(SETTINGS));
  console.log(`✓ Added the wedding settings, ${describe(w)}, and ${TEMPLATES.length} message templates`);
}

/* ------------------------------------------------------------------- seed */

async function seed(client: MongoClient, database: Db) {
  const d = collections(database);
  await ensureIndexes(database);
  if ((await d.families.countDocuments({}, { limit: 1 })) || (await d.guests.countDocuments({}, { limit: 1 }))) {
    throw new Error(
      "The guest list has started, so db:seed won't replace the events, hotels and rooms (their invitations, RSVPs and room allocations would be lost). Change the wedding details in the admin portal instead.",
    );
  }

  const w = weddingDocs();
  const removed = await client.withSession((session) =>
    session.withTransaction(async () => {
      const opts = { session };
      const counts = {
        events: (await d.events.deleteMany({}, opts)).deletedCount,
        hotels: (await d.hotels.deleteMany({}, opts)).deletedCount,
        rooms: (await d.rooms.deleteMany({}, opts)).deletedCount,
        contacts: (await d.contacts.deleteMany({}, opts)).deletedCount,
      };
      await d.eventGuests.deleteMany({}, opts);
      await d.allocations.deleteMany({}, opts);

      await d.events.insertMany(w.events, opts);
      await d.hotels.insertMany(w.hotels, opts);
      await d.rooms.insertMany(w.rooms, opts);
      await d.contacts.insertMany(w.contacts, opts);
      if (!(await d.templates.countDocuments({}, { limit: 1, session }))) {
        await d.templates.insertMany(TEMPLATES.map((t) => templateDoc(t)), opts);
      }
      // Other settings (RSVP open, link lifetime …) keep their current values.
      if (await d.settings.countDocuments({ _id: SETTINGS_ID }, { session })) {
        await d.settings.updateOne({ _id: SETTINGS_ID }, { $set: { ...SETTINGS, updated_at: new Date().toISOString(), updated_by: null } }, opts);
      } else {
        await d.settings.insertOne(settingsDoc(SETTINGS), opts);
      }
      return counts;
    }),
  );

  console.log(`✓ Removed ${removed.events} events, ${removed.hotels} hotels, ${removed.rooms} rooms and ${removed.contacts} contacts`);
  console.log(`✓ Wrote the wedding of ${SETTINGS.groom_full_name} & ${SETTINGS.bride_full_name}: ${describe(w)}`);
}

/* ------------------------------------------------------------------ reset */

async function reset(database: Db, name: string) {
  await database.dropDatabase();
  console.log(`✓ Dropped the "${name}" database`);
}

async function main() {
  if (!command || !["setup", "seed", "reset"].includes(command)) {
    throw new Error("Usage: npm run db:setup | npm run db:seed | npm run db:reset -- --yes");
  }
  if (command === "reset" && !values.yes) {
    const name = process.env.MONGODB_DB || "wedding";
    throw new Error(`db:reset deletes every document in the "${name}" database on ${describeUri()}. Run it as: npm run db:reset -- --yes`);
  }
  const { client, database, name } = await connect();
  console.log(`→ ${describeUri()} / ${name}`);
  try {
    if (command === "reset") {
      await reset(database, name);
      await setup(database);
    } else if (command === "seed") {
      await seed(client, database);
    } else {
      await setup(database);
    }
  } finally {
    await client.close();
  }
}

main().catch((e) => {
  console.error(`\n✗ ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
