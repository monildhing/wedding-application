import "server-only";
import { db, eventGuestId, nowIso } from "@/lib/db";
import type { Dietary, RsvpStatus } from "@/lib/types";

export interface RsvpUpdate {
  guestId: string;
  status: Exclude<RsvpStatus, "pending">;
  /** Functions the guest will attend, or "all" for every function they are invited to. */
  events: Set<string> | "all";
  /** Omitted fields keep their stored value. */
  diet?: Dietary | null;
  dietNotes?: string | null;
  access?: string | null;
}

/**
 * Writes a family's RSVP: each member's overall reply and, for every function
 * they are invited to, whether they will attend it. Used by the guest portal
 * and the phone agent so both follow the same rules. Only members of
 * `familyId` and their existing invitations are written.
 *
 * `markSubmitted`: "always" stamps the family as having replied; "when_complete"
 * only does so once no member is still pending (a call may cover some members).
 * `scope`: when given, invitations to other functions are left untouched.
 */
export async function applyRsvp(
  familyId: string,
  updates: RsvpUpdate[],
  options: { markSubmitted: "always" | "when_complete"; scope?: Set<string> },
) {
  if (!updates.length) return;
  const d = await db();
  const now = nowIso();
  const ids = updates.map((u) => u.guestId);
  const invitations = await d.eventGuests.find({ guest_id: { $in: ids } }, { projection: { _id: 0 } }).toArray();

  for (const u of updates) {
    const set: Record<string, unknown> = { rsvp_status: u.status, rsvp_responded_at: now, updated_at: now };
    if (u.diet !== undefined) set.dietary_preference = u.diet;
    if (u.dietNotes !== undefined) set.dietary_notes = u.dietNotes;
    if (u.access !== undefined) set.accessibility_needs = u.access;
    const updated = await d.guests.updateOne({ _id: u.guestId, family_id: familyId }, { $set: set });
    if (!updated.matchedCount) continue;

    for (const eg of invitations.filter((i) => i.guest_id === u.guestId && (!options.scope || options.scope.has(i.event_id)))) {
      const attends = u.events === "all" || u.events.has(eg.event_id);
      const status: RsvpStatus = u.status === "declined" || !attends ? "declined" : u.status === "maybe" ? "maybe" : "attending";
      if (status === eg.status && eg.responded_at) continue;
      await d.eventGuests.updateOne({ _id: eventGuestId(eg.event_id, u.guestId) }, { $set: { status, responded_at: now } });
    }
  }

  const complete =
    options.markSubmitted === "always" || (await d.guests.countDocuments({ family_id: familyId, rsvp_status: "pending" }, { limit: 1 })) === 0;
  if (complete) await d.families.updateOne({ _id: familyId }, { $set: { rsvp_submitted_at: now, updated_at: now } });
}
