import type { Metadata } from "next";
import { CalendarPlus, Clock, MapPin, Shirt } from "lucide-react";
import { GuestCard, GuestPageTitle, MapButton } from "@/components/guest/ui";
import { EmptyState } from "@/components/ui/misc";
import { dayKey, formatDate, formatTime, requestTime } from "@/lib/dates";
import { getGuestPortal } from "@/lib/guest-data";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Schedule" };

export default async function SchedulePage() {
  const { settings, events, eventGuests, members } = await getGuestPortal();
  const tz = settings.timezone;
  const now = requestTime();

  const days = new Map<string, typeof events>();
  for (const e of events) {
    const k = dayKey(e.starts_at, tz);
    days.set(k, [...(days.get(k) ?? []), e]);
  }

  if (!events.length) {
    return (
      <>
        <GuestPageTitle eyebrow="Celebrations" title="Schedule" />
        <GuestCard>
          <EmptyState title="Schedule coming soon" description="The full programme of functions will appear here shortly." />
        </GuestCard>
      </>
    );
  }

  return (
    <>
      <GuestPageTitle eyebrow="Celebrations" title="Schedule" description="All times are local to the wedding city." />
      <div className="mb-6 flex justify-center">
        <a
          href="/invite/schedule/calendar"
          className="inline-flex items-center gap-2 rounded-full border border-gold/50 bg-gold-50 px-4 py-2 text-sm font-semibold text-maroon hover:bg-gold-light"
        >
          <CalendarPlus className="size-4" /> Add all to my calendar
        </a>
      </div>

      <div className="flex flex-col gap-8">
        {[...days.entries()].map(([day, list], dayIndex) => (
          <section key={day} className="animate-fade-up">
            <div className="mb-3 flex items-baseline gap-3">
              <span className="font-serif text-4xl font-semibold text-gold-dark">{String(dayIndex + 1).padStart(2, "0")}</span>
              <div>
                <p className="eyebrow">Day {dayIndex + 1}</p>
                <h2 className="font-serif text-2xl font-semibold text-maroon">{formatDate(`${day}`, tz, "EEEE, d MMMM")}</h2>
              </div>
            </div>
            <ol className="relative flex flex-col gap-4 border-l border-gold/40 pl-5">
              {list.map((e) => {
                const invites = eventGuests.filter((eg) => eg.event_id === e.id);
                const coming = invites.filter((i) => i.status === "attending").length;
                const past = new Date(e.ends_at ?? e.starts_at).getTime() < now;
                return (
                  <li key={e.id} className="relative">
                    <span className={cn("absolute top-6 -left-[27px] size-3 rounded-full border-2 border-cream ring-1 ring-gold", past ? "bg-line-strong" : "bg-gold")} />
                    <GuestCard className={cn(past && "opacity-70")}>
                      <p className="flex items-center gap-1.5 text-sm font-semibold text-gold-dark">
                        <Clock className="size-4" />
                        {formatTime(e.starts_at, tz)}
                        {e.ends_at && ` – ${formatTime(e.ends_at, tz)}`}
                      </p>
                      <h3 className="mt-1 font-serif text-[1.9rem] leading-tight font-semibold text-maroon">{e.name}</h3>
                      {e.subtitle && <p className="font-serif text-lg text-charcoal/80 italic">{e.subtitle}</p>}
                      {e.description && <p className="mt-2 text-[15px] leading-relaxed text-muted">{e.description}</p>}

                      <div className="mt-4 flex flex-col gap-2.5 text-[15px]">
                        {(e.venue_name || e.venue_address) && (
                          <p className="flex items-start gap-2">
                            <MapPin className="mt-0.5 size-4 shrink-0 text-gold-dark" />
                            <span>
                              <span className="font-semibold">{e.venue_name}</span>
                              {e.venue_address && <span className="text-muted"> · {e.venue_address}</span>}
                            </span>
                          </p>
                        )}
                        {e.dress_code && (
                          <p className="flex items-start gap-2">
                            <Shirt className="mt-0.5 size-4 shrink-0 text-gold-dark" />
                            <span>{e.dress_code}</span>
                          </p>
                        )}
                      </div>

                      {members.length > 0 && invites.length > 0 && (
                        <p className="mt-4 text-sm text-muted">
                          {coming > 0 ? `${coming} of your family ${coming === 1 ? "is" : "are"} attending` : "No one from your family has confirmed yet"}
                        </p>
                      )}

                      <div className="mt-4 flex flex-wrap gap-2">
                        <MapButton url={e.map_url ?? settings.venue_map_url} />
                        <a
                          href={`/invite/schedule/calendar?event=${e.id}`}
                          className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl border border-line-strong bg-white px-4 text-[15px] font-semibold text-charcoal hover:border-gold"
                        >
                          <CalendarPlus className="size-[18px]" /> Add to calendar
                        </a>
                      </div>
                    </GuestCard>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
    </>
  );
}
