import { NextResponse, type NextRequest } from "next/server";
import { getAdmin, getCurrentGuest, getSession, getSettings } from "@/lib/auth";
import { db, noId } from "@/lib/db";
import { buildCalendar } from "@/lib/ics";

/**
 * Calendar file with the published events the signed-in guest's family is
 * invited to (organisers get every published event). ?event=<id> for one.
 */
export async function GET(request: NextRequest) {
  const { user } = await getSession();
  const [guest, admin] = user ? await Promise.all([getCurrentGuest(), getAdmin()]) : [null, null];
  if (!guest && !admin) return NextResponse.redirect(new URL("/login", request.url));

  const d = await db();
  const eventId = request.nextUrl.searchParams.get("event");
  let ids: string[] | null = null;
  if (!admin) {
    const members = await d.guests.find({ family_id: guest!.family_id }, { projection: { _id: 1 } }).toArray();
    const invitations = await d.eventGuests.find({ guest_id: { $in: members.map((m) => m._id) } }, { projection: { event_id: 1 } }).toArray();
    ids = [...new Set(invitations.map((i) => i.event_id))];
  }
  if (eventId) ids = ids ? ids.filter((id) => id === eventId) : [eventId];
  const [events, settings] = await Promise.all([
    d.events
      .find({ is_published: true, ...(ids ? { _id: { $in: ids } } : {}) }, noId)
      .sort({ starts_at: 1 })
      .toArray(),
    getSettings(),
  ]);
  const name = `${settings.groom_name} & ${settings.bride_name} wedding`;
  const filename = eventId && events[0] ? events[0].name.replace(/[^a-z0-9]+/gi, "-").toLowerCase() : "wedding-schedule";
  return new NextResponse(buildCalendar(events, name), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}
