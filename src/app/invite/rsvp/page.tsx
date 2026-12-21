import type { Metadata } from "next";
import { GuestCard, GuestPageTitle } from "@/components/guest/ui";
import { ButtonLink } from "@/components/ui/button";
import { formatDate, formatDateTime } from "@/lib/dates";
import { getGuestPortal } from "@/lib/guest-data";
import { formatPhone } from "@/lib/phone";
import { fullName } from "@/lib/utils";
import { RsvpForm } from "./rsvp-form";

export const metadata: Metadata = { title: "RSVP" };

export default async function RsvpPage() {
  const { settings, members, events, eventGuests } = await getGuestPortal();
  const tz = settings.timezone;

  if (!settings.rsvp_open) {
    return (
      <>
        <GuestPageTitle eyebrow="RSVP" title="RSVPs are closed" />
        <GuestCard className="text-center">
          <p className="text-[16px] text-muted">
            Online RSVPs are now closed. If your plans have changed, please call{" "}
            {settings.support_phone ? <a href={`tel:${settings.support_phone}`} className="font-semibold text-maroon">{formatPhone(settings.support_phone)}</a> : "the family"}.
          </p>
          <ButtonLink href="/invite" variant="secondary" className="mt-5">
            Back to invitation
          </ButtonLink>
        </GuestCard>
      </>
    );
  }

  const data = members.map((m) => {
    const invites = eventGuests.filter((eg) => eg.guest_id === m.id);
    const neverAnswered = m.rsvp_status === "pending";
    return {
      id: m.id,
      name: fullName(m),
      ageGroup: m.age_group,
      status: m.rsvp_status,
      diet: m.dietary_preference,
      dietNotes: m.dietary_notes,
      access: m.accessibility_needs,
      events: events
        .filter((e) => invites.some((i) => i.event_id === e.id))
        .map((e) => {
          const invite = invites.find((i) => i.event_id === e.id)!;
          return {
            id: e.id,
            name: e.name,
            when: formatDateTime(e.starts_at, tz),
            selected: neverAnswered || invite.status === "attending" || invite.status === "maybe",
          };
        }),
    };
  });

  return (
    <>
      <GuestPageTitle
        eyebrow="Kindly reply"
        title="RSVP"
        description={
          settings.rsvp_deadline
            ? `Please reply by ${formatDate(settings.rsvp_deadline, tz, "d MMMM yyyy")}. You can change your answers later.`
            : "You can change your answers later."
        }
      />
      <RsvpForm members={data} />
    </>
  );
}
