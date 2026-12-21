import type { Metadata } from "next";
import { GuestCard, GuestPageTitle } from "@/components/guest/ui";
import { TravelSummary } from "@/components/guest/travel-summary";
import { addDays, format } from "date-fns";
import { toDateTimeLocal } from "@/lib/dates";
import { getGuestPortal } from "@/lib/guest-data";
import { formatPhone } from "@/lib/phone";
import { fullName } from "@/lib/utils";
import { TravelForm } from "./travel-form";

export const metadata: Metadata = { title: "Travel details" };

export default async function TravelPage() {
  const { settings, members, travel, me } = await getGuestPortal();
  const tz = settings.timezone;

  if (!settings.travel_edits_open) {
    return (
      <>
        <GuestPageTitle eyebrow="Travel" title="Your travel" />
        <GuestCard>
          <TravelSummary members={members} travel={travel} tz={tz} />
          <p className="mt-4 text-[15px] text-muted">
            Travel details are now locked. For changes, please call{" "}
            {settings.support_phone ? <a className="font-semibold text-maroon" href={`tel:${settings.support_phone}`}>{formatPhone(settings.support_phone)}</a> : "the hospitality desk"}.
          </p>
        </GuestCard>
      </>
    );
  }

  const base = travel.find((t) => t.guest_id === me.id) ?? travel[0];
  const travellers = members.filter((m) => m.rsvp_status !== "declined");
  const start = settings.start_date ? new Date(`${settings.start_date}T00:00:00Z`) : null;
  const end = settings.end_date ? new Date(`${settings.end_date}T00:00:00Z`) : null;

  return (
    <>
      <GuestPageTitle
        eyebrow="Travel"
        title="Your journey"
        description="Share your arrival and departure so we can welcome you at the airport or station."
      />
      {travel.some((t) => t.arrival_at || t.departure_at) && (
        <GuestCard className="mb-5">
          <p className="eyebrow mb-3">Saved so far</p>
          <TravelSummary members={members} travel={travel} tz={tz} />
        </GuestCard>
      )}
      <TravelForm
        members={(travellers.length ? travellers : members).map((m) => ({ id: m.id, name: fullName(m), checked: true }))}
        points={settings.arrival_points ?? []}
        minDate={start ? `${format(addDays(start, -7), "yyyy-MM-dd")}T00:00` : undefined}
        maxDate={end ? `${format(addDays(end, 7), "yyyy-MM-dd")}T23:59` : undefined}
        defaults={{
          arrival_mode: base?.arrival_mode ?? null,
          arrival_at: toDateTimeLocal(base?.arrival_at, tz),
          arrival_carrier: base?.arrival_carrier ?? null,
          arrival_from: base?.arrival_from ?? null,
          arrival_point: base?.arrival_point ?? null,
          needs_pickup: base?.needs_pickup ?? false,
          departure_mode: base?.departure_mode ?? null,
          departure_at: toDateTimeLocal(base?.departure_at, tz),
          departure_carrier: base?.departure_carrier ?? null,
          departure_to: base?.departure_to ?? null,
          departure_point: base?.departure_point ?? null,
          needs_drop: base?.needs_drop ?? false,
          notes: base?.notes ?? null,
        }}
      />
    </>
  );
}
