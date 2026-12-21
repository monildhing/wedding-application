import Link from "next/link";
import { differenceInCalendarDays } from "date-fns";
import { ArrowRight, CalendarHeart, Car, Hotel, MapPin, Sparkles } from "lucide-react";
import { CornerOrnament, Mandala, OrnamentDivider } from "@/components/brand/ornaments";
import { ButtonLink } from "@/components/ui/button";
import { GuestCard, MapButton } from "@/components/guest/ui";
import { RsvpBadge } from "@/components/ui/badge";
import { dayKey, formatDate, formatDateRange, formatDateTime, formatTime } from "@/lib/dates";
import { getGuestPortal, groupAllocationsByHotel } from "@/lib/guest-data";
import { pluralize } from "@/lib/utils";

export default async function InvitationHome() {
  const { settings, family, members, events, allocations, travel } = await getGuestPortal();
  const tz = settings.timezone;
  const now = new Date();

  const pending = members.filter((m) => m.rsvp_status === "pending");
  const attending = members.filter((m) => m.rsvp_status === "attending");
  const declined = members.filter((m) => m.rsvp_status === "declined");
  const today = new Date(`${dayKey(now, tz)}T00:00:00Z`);
  const daysToGo = settings.start_date ? differenceInCalendarDays(new Date(`${settings.start_date}T00:00:00Z`), today) : null;
  const nextEvent = events.find((e) => new Date(e.ends_at ?? e.starts_at) > now);
  const stays = groupAllocationsByHotel(allocations);
  const anyNeedsStay = members.some((m) => m.needs_accommodation && m.rsvp_status !== "declined");
  const hasTravel = travel.some((t) => t.arrival_at);

  return (
    <div className="flex flex-col gap-5">
      {/* Invitation card ------------------------------------------------------ */}
      <section className="invitation-frame relative animate-fade-up overflow-hidden rounded-[32px] bg-cream px-6 pt-12 pb-10 text-center shadow-[var(--shadow-lift)] sm:px-12">
        <CornerOrnament className="absolute top-2 left-2 size-24" />
        <CornerOrnament className="absolute top-2 right-2 size-24 rotate-90" />
        <CornerOrnament className="absolute bottom-2 left-2 size-24 -rotate-90" />
        <CornerOrnament className="absolute right-2 bottom-2 size-24 rotate-180" />
        <Mandala className="absolute top-1/2 left-1/2 size-[420px] -translate-x-1/2 -translate-y-1/2 opacity-[0.09]" petals={20} />

        <div className="relative">
          <p className="font-serif text-lg text-charcoal italic">Dear {family.salutation || family.name},</p>
          <p className="eyebrow mt-6">Together with their families</p>

          <h1 className="display-names mt-4 text-[3.25rem] sm:text-6xl">{settings.groom_full_name || settings.groom_name}</h1>
          {settings.groom_parents && <p className="mt-1.5 text-[13px] text-muted">Son of {settings.groom_parents}</p>}
          <p className="my-2 font-serif text-4xl text-gold-dark italic">&amp;</p>
          <h1 className="display-names text-[3.25rem] sm:text-6xl">{settings.bride_full_name || settings.bride_name}</h1>
          {settings.bride_parents && <p className="mt-1.5 text-[13px] text-muted">Daughter of {settings.bride_parents}</p>}

          <OrnamentDivider className="my-7" />

          <p className="text-[15px] text-muted">request the pleasure of your company to celebrate their wedding</p>
          <p className="mt-4 font-serif text-[1.75rem] font-semibold text-maroon">{formatDateRange(settings.start_date, settings.end_date)}</p>
          <p className="mt-1 text-[15px] font-medium text-charcoal">
            {[settings.venue_name, settings.city].filter(Boolean).join(" · ")}
          </p>

          {settings.invitation_quote && (
            <p className="mx-auto mt-6 max-w-sm font-serif text-lg leading-snug text-charcoal/80 italic">“{settings.invitation_quote}”</p>
          )}

          {daysToGo !== null && daysToGo > 0 && (
            <p className="mt-7 inline-flex items-center gap-2 rounded-full border border-gold/50 bg-gold-50 px-4 py-1.5 text-sm font-semibold text-maroon">
              <Sparkles className="size-4 text-gold-dark" /> {pluralize(daysToGo, "day")} to go
            </p>
          )}
          {daysToGo !== null && daysToGo <= 0 && settings.end_date && new Date(`${settings.end_date}T00:00:00Z`) >= today && (
            <p className="mt-7 inline-flex items-center gap-2 rounded-full bg-maroon px-4 py-1.5 text-sm font-semibold text-cream">
              <Sparkles className="size-4" /> The celebrations have begun!
            </p>
          )}
        </div>
      </section>

      {/* RSVP ----------------------------------------------------------------- */}
      {pending.length > 0 ? (
        <GuestCard tone="maroon" className="relative overflow-hidden">
          <Mandala className="absolute -right-16 -bottom-20 size-64 text-gold opacity-25" />
          <div className="relative">
            <p className="text-[11px] font-semibold tracking-[0.22em] text-gold uppercase">Kindly reply</p>
            <h2 className="mt-1 font-serif text-3xl font-semibold">Will you join us?</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-cream/85">
              {settings.rsvp_open
                ? `Please let us know who from your family will attend${settings.rsvp_deadline ? ` by ${formatDate(settings.rsvp_deadline, tz, "d MMMM")}` : ""}. It takes less than a minute.`
                : "RSVPs are now closed online. Please call us to confirm."}
            </p>
            {settings.rsvp_open && (
              <ButtonLink href="/invite/rsvp" variant="gold" size="lg" className="mt-5 w-full sm:w-auto" icon={<CalendarHeart />}>
                RSVP now
              </ButtonLink>
            )}
          </div>
        </GuestCard>
      ) : (
        <GuestCard tone="sage">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.22em] text-sage-dark uppercase">RSVP received</p>
              <h2 className="mt-1 font-serif text-2xl font-semibold text-maroon">
                {attending.length > 0 ? "We can't wait to celebrate with you" : "Thank you for letting us know"}
              </h2>
              <p className="mt-1 text-[15px] text-muted">
                {attending.length > 0 && `${pluralize(attending.length, "guest")} attending`}
                {attending.length > 0 && declined.length > 0 && " · "}
                {declined.length > 0 && `${declined.length} unable to attend`}
              </p>
            </div>
          </div>
          <ul className="mt-4 flex flex-wrap gap-2">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-2 rounded-full bg-cream py-1 pr-1.5 pl-3 text-sm font-medium ring-1 ring-line">
                {m.first_name}
                <RsvpBadge status={m.rsvp_status} />
              </li>
            ))}
          </ul>
          {settings.rsvp_open && (
            <Link href="/invite/rsvp" className="mt-4 inline-flex items-center gap-1 text-[15px] font-semibold text-maroon hover:underline">
              Update RSVP <ArrowRight className="size-4" />
            </Link>
          )}
        </GuestCard>
      )}

      {/* Next event ----------------------------------------------------------------- */}
      {nextEvent && (
        <GuestCard>
          <p className="eyebrow">Next up</p>
          <div className="mt-2 flex items-start gap-4">
            <div className="grid w-16 shrink-0 place-items-center rounded-2xl border border-gold/40 bg-gold-50 py-2 text-center">
              <span className="text-[11px] font-bold tracking-wider text-gold-dark uppercase">{formatDate(nextEvent.starts_at, tz, "MMM")}</span>
              <span className="font-serif text-3xl leading-none font-semibold text-maroon">{formatDate(nextEvent.starts_at, tz, "d")}</span>
              <span className="text-[11px] font-semibold text-muted">{formatDate(nextEvent.starts_at, tz, "EEE")}</span>
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-serif text-2xl leading-tight font-semibold text-maroon">{nextEvent.name}</h3>
              <p className="mt-0.5 text-[15px] text-muted">
                {formatTime(nextEvent.starts_at, tz)}
                {nextEvent.venue_name ? ` · ${nextEvent.venue_name}` : ""}
              </p>
              {nextEvent.dress_code && <p className="mt-2 text-sm text-charcoal">Dress code: {nextEvent.dress_code}</p>}
            </div>
          </div>
          <div className="mt-5 flex gap-2">
            <ButtonLink href="/invite/schedule" variant="secondary" className="flex-1" icon={<CalendarHeart />}>
              Full schedule
            </ButtonLink>
            <MapButton url={nextEvent.map_url ?? settings.venue_map_url} />
          </div>
        </GuestCard>
      )}

      {/* Stay & travel ---------------------------------------------------------------- */}
      <div className="grid gap-5 sm:grid-cols-2">
        <Link href="/invite/stay" className="group">
          <GuestCard className="h-full transition-shadow group-hover:shadow-[var(--shadow-lift)]">
            <Hotel className="size-6 text-gold-dark" />
            <h3 className="mt-3 font-serif text-2xl font-semibold text-maroon">Your stay</h3>
            {stays.length > 0 ? (
              <p className="mt-1 text-[15px] text-muted">
                {stays.map((s) => s.hotel.name).join(", ")}
                {settings.show_room_numbers && ` · Room ${stays.flatMap((s) => s.rooms.map((r) => r.room.room_number)).join(", ")}`}
              </p>
            ) : (
              <p className="mt-1 text-[15px] text-muted">
                {anyNeedsStay ? "We're finalising your accommodation. Details will appear here soon." : "No hotel stay has been arranged for your family."}
              </p>
            )}
            <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-maroon">
              View details <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </GuestCard>
        </Link>
        <Link href="/invite/travel" className="group">
          <GuestCard className="h-full transition-shadow group-hover:shadow-[var(--shadow-lift)]" tone={!hasTravel && attending.length > 0 ? "gold" : "default"}>
            <Car className="size-6 text-gold-dark" />
            <h3 className="mt-3 font-serif text-2xl font-semibold text-maroon">Your travel</h3>
            <p className="mt-1 text-[15px] text-muted">
              {hasTravel
                ? `Arriving ${formatDateTime(travel.filter((t) => t.arrival_at).sort((a, b) => a.arrival_at!.localeCompare(b.arrival_at!))[0]!.arrival_at, tz)}`
                : "Share your arrival details so we can arrange your pickup."}
            </p>
            <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-maroon">
              {hasTravel ? "Update travel" : "Add travel details"} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </GuestCard>
        </Link>
      </div>

      {/* Welcome note -------------------------------------------------------------------- */}
      {settings.welcome_message && (
        <GuestCard className="text-center">
          <p className="eyebrow">{settings.welcome_title || "A note from us"}</p>
          <p className="mt-3 font-serif text-xl leading-relaxed text-charcoal">{settings.welcome_message}</p>
          <p className="mt-4 font-serif text-lg text-maroon italic">
            — {settings.groom_name} &amp; {settings.bride_name}
          </p>
          {settings.hashtag && <p className="mt-4 text-sm font-semibold tracking-wide text-gold-dark">{settings.hashtag}</p>}
        </GuestCard>
      )}

      {settings.venue_address && (
        <GuestCard>
          <div className="flex items-start gap-3">
            <MapPin className="mt-1 size-5 shrink-0 text-gold-dark" />
            <div>
              <p className="font-serif text-xl font-semibold text-maroon">{settings.venue_name}</p>
              <p className="text-[15px] text-muted">{settings.venue_address}</p>
            </div>
          </div>
          {settings.venue_map_url && (
            <div className="mt-4 flex">
              <MapButton url={settings.venue_map_url} label="Open in Maps" />
            </div>
          )}
        </GuestCard>
      )}
    </div>
  );
}
