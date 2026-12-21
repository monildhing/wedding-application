import type { Metadata } from "next";
import Link from "next/link";
import { CalendarHeart, EyeOff, MapPin, Shirt, Users } from "lucide-react";
import { Legend, SegmentedBar } from "@/components/admin/charts";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { getSettings, requireAdmin } from "@/lib/auth";
import { dayKey, formatDate, formatTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { getDashboardStats } from "@/lib/stats";
import type { WeddingEvent } from "@/lib/types";
import { EventFormButton } from "./event-form";

export const metadata: Metadata = { title: "Events & Schedule" };

export default async function EventsPage() {
  await requireAdmin();
  const [events, stats, settings] = await Promise.all([
    (await db()).events.find({}, { projection: { _id: 0, created_at: 0, updated_at: 0 } }).sort({ starts_at: 1 }).toArray(),
    getDashboardStats(),
    getSettings(),
  ]);
  const counts = new Map(stats.events.map((e) => [e.id, e]));
  const tz = settings.timezone;
  const venue = { name: settings.venue_name, address: settings.venue_address, map: settings.venue_map_url };

  const days = new Map<string, WeddingEvent[]>();
  for (const e of events) days.set(dayKey(e.starts_at, tz), [...(days.get(dayKey(e.starts_at, tz)) ?? []), e]);

  return (
    <>
      <PageHeader title="Events & Schedule" description="The functions guests see in their schedule, and who is invited to each." actions={<EventFormButton defaultVenue={venue} />} />
      {events.length === 0 ? (
        <Card>
          <EmptyState icon={<CalendarHeart />} title="No events yet" description="Add the Mehendi, Sangeet, wedding and reception." action={<EventFormButton defaultVenue={venue} />} />
        </Card>
      ) : (
        <div className="flex flex-col gap-8">
          {[...days.entries()].map(([day, list], i) => (
            <section key={day}>
              <h2 className="mb-3 flex items-baseline gap-3">
                <span className="eyebrow">Day {i + 1}</span>
                <span className="font-serif text-2xl font-semibold text-maroon">{formatDate(day, tz, "EEEE, d MMMM yyyy")}</span>
              </h2>
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {list.map((e) => {
                  const c = counts.get(e.id);
                  const parts = [
                    { key: "a", label: "Attending", value: c?.attending ?? 0, className: "bg-chart-yes" },
                    { key: "d", label: "Not attending", value: c?.declined ?? 0, className: "bg-chart-no" },
                  ];
                  return (
                    <Link key={e.id} href={`/admin/events/${e.id}`} className="card group block p-5 transition-shadow hover:shadow-[var(--shadow-lift)]">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-gold-dark">
                            {formatTime(e.starts_at, tz)}
                            {e.ends_at && ` – ${formatTime(e.ends_at, tz)}`}
                          </p>
                          <h3 className="font-serif text-2xl font-semibold text-maroon group-hover:underline">{e.name}</h3>
                          {e.subtitle && <p className="text-sm text-muted">{e.subtitle}</p>}
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          {e.audience === "selected" && (
                            <Badge tone="info">
                              <Users className="size-3" /> Selected families
                            </Badge>
                          )}
                          {!e.is_published && (
                            <Badge>
                              <EyeOff className="size-3" /> Hidden
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="mt-3 flex flex-col gap-1 text-sm text-muted">
                        {e.venue_name && (
                          <p className="flex items-center gap-1.5">
                            <MapPin className="size-3.5" /> {e.venue_name}
                          </p>
                        )}
                        {e.dress_code && (
                          <p className="flex items-center gap-1.5">
                            <Shirt className="size-3.5" /> {e.dress_code}
                          </p>
                        )}
                      </div>
                      <div className="mt-4 flex flex-col gap-2">
                        <SegmentedBar parts={parts} total={c?.invited ?? 0} />
                        <Legend parts={parts} extra={{ label: "Awaiting", value: c?.pending ?? 0 }} />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
