import type { Metadata } from "next";
import { BedDouble, CalendarClock, Car, Clock, Info, MapPin, Navigation, UserRound } from "lucide-react";
import { GuestCard, GuestPageTitle, CallButton, InfoRow, MapButton, WhatsAppButton } from "@/components/guest/ui";
import { TravelSummary } from "@/components/guest/travel-summary";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { formatClock, formatDate } from "@/lib/dates";
import { getGuestPortal, groupAllocationsByHotel } from "@/lib/guest-data";
import { formatPhone } from "@/lib/phone";

export const metadata: Metadata = { title: "My stay" };

export default async function StayPage() {
  const { settings, members, allocations, travel } = await getGuestPortal();
  const tz = settings.timezone;
  const stays = groupAllocationsByHotel(allocations);
  const allocated = new Set(allocations.map((a) => a.guest_id));
  const waiting = members.filter((m) => m.needs_accommodation && m.rsvp_status !== "declined" && !allocated.has(m.id));
  const nameOf = (id: string) => members.find((m) => m.id === id)?.first_name ?? "Guest";
  const hasTravel = travel.some((t) => t.arrival_at || t.departure_at);

  return (
    <>
      <GuestPageTitle eyebrow="Hospitality" title="Your stay" description="Everything you need for a comfortable stay with us." />

      <div className="flex flex-col gap-5">
        {stays.map(({ hotel, rooms }) => (
          <GuestCard key={hotel.id}>
            <p className="eyebrow">Your hotel</p>
            <h2 className="mt-1 font-serif text-3xl leading-tight font-semibold text-maroon">{hotel.name}</h2>
            {hotel.distance_from_venue && (
              <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
                <Navigation className="size-3.5" /> {hotel.distance_from_venue} from the venue
              </p>
            )}

            <div className="mt-5 flex flex-col gap-3">
              {rooms.map(({ room, guestIds, check_in, check_out }) => (
                <div key={room.id} className="rounded-2xl border border-gold/40 bg-gold-50 p-4">
                  <div className="flex items-center gap-3">
                    <BedDouble className="size-5 text-gold-dark" />
                    <p className="font-serif text-xl font-semibold text-maroon">
                      {settings.show_room_numbers ? `Room ${room.room_number}` : "Room shared at check-in"}
                    </p>
                    {room.room_type && <span className="text-sm text-muted">· {room.room_type}</span>}
                  </div>
                  <p className="mt-2 flex flex-wrap gap-1.5">
                    {guestIds.map((id) => (
                      <span key={id} className="inline-flex items-center gap-1 rounded-full bg-cream px-2.5 py-0.5 text-sm font-medium ring-1 ring-line">
                        <UserRound className="size-3.5 text-subtle" /> {nameOf(id)}
                      </span>
                    ))}
                  </p>
                  {(check_in || check_out) && (
                    <p className="mt-2 flex items-center gap-1.5 text-sm text-charcoal">
                      <CalendarClock className="size-4 text-gold-dark" />
                      {formatDate(check_in, tz, "EEE d MMM")} → {formatDate(check_out, tz, "EEE d MMM")}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-5 flex flex-col gap-4">
              {hotel.address && (
                <InfoRow icon={<MapPin />} label="Address">
                  {hotel.address}
                </InfoRow>
              )}
              <InfoRow icon={<Clock />} label="Check-in / check-out">
                From {formatClock(hotel.check_in_time)} · Until {formatClock(hotel.check_out_time)}
              </InfoRow>
              {hotel.guest_info && (
                <InfoRow icon={<Info />} label="Good to know">
                  <span className="whitespace-pre-line">{hotel.guest_info}</span>
                </InfoRow>
              )}
              {hotel.coordinator_name && (
                <InfoRow icon={<UserRound />} label="Your hotel coordinator">
                  {hotel.coordinator_name}
                  {hotel.coordinator_phone && <span className="text-muted"> · {formatPhone(hotel.coordinator_phone)}</span>}
                </InfoRow>
              )}
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <MapButton url={hotel.map_url} />
              <CallButton phone={hotel.phone} label="Call hotel" />
              {hotel.coordinator_phone && <WhatsAppButton phone={hotel.coordinator_phone} label="Coordinator" />}
            </div>
          </GuestCard>
        ))}

        {waiting.length > 0 && (
          <GuestCard tone="gold">
            <h2 className="font-serif text-2xl font-semibold text-maroon">{stays.length ? "More rooms on the way" : "Your room is being arranged"}</h2>
            <p className="mt-1 text-[15px] text-muted">
              We&apos;re finalising accommodation for {waiting.map((m) => m.first_name).join(", ")}. You&apos;ll see the hotel and room here as soon as it&apos;s confirmed.
            </p>
          </GuestCard>
        )}

        {stays.length === 0 && waiting.length === 0 && (
          <GuestCard>
            <EmptyState
              icon={<BedDouble />}
              title="No hotel stay arranged"
              description="If you need accommodation for the wedding, please let us know."
            />
          </GuestCard>
        )}

        <GuestCard>
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="eyebrow">Travel</p>
              <h2 className="mt-1 font-serif text-2xl font-semibold text-maroon">Arrival &amp; departure</h2>
            </div>
            <Car className="size-6 text-gold-dark" />
          </div>
          {hasTravel ? (
            <div className="mt-4">
              <TravelSummary members={members} travel={travel} tz={tz} />
            </div>
          ) : (
            <p className="mt-2 text-[15px] text-muted">Tell us when you arrive and we&apos;ll arrange a pickup from the airport or station.</p>
          )}
          {settings.travel_edits_open && (
            <ButtonLink href="/invite/travel" variant={hasTravel ? "secondary" : "primary"} size="lg" className="mt-5 w-full">
              {hasTravel ? "Update travel details" : "Add travel details"}
            </ButtonLink>
          )}
        </GuestCard>
      </div>
    </>
  );
}
