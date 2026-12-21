import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  CalendarHeart,
  CarFront,
  MailOpen,
  Plus,
  Send,
  UserCheck,
  Users,
} from "lucide-react";
import { DayBars, Legend, Meter, SegmentedBar, StatTile, type Part } from "@/components/admin/charts";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { getSettings, requireAdmin } from "@/lib/auth";
import { formatDate, formatDateRange, formatDateTime, relativeTime } from "@/lib/dates";
import { db, noId, nowIso } from "@/lib/db";
import { DIETARY_LABELS } from "@/lib/labels";
import { getDashboardStats } from "@/lib/stats";
import type { Dietary } from "@/lib/types";
import { percent, pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const { admin } = await requireAdmin();
  const d = await db();
  const [s, settings, activity, upcoming] = await Promise.all([
    getDashboardStats().catch((e) => {
      console.error("[dashboard]", e);
      return null;
    }),
    getSettings(),
    d.activity.find({}, { projection: { _id: 0, actor_user_id: 0, metadata: 0 } }).sort({ created_at: -1 }).limit(8).toArray(),
    d.travel
      .find({ arrival_at: { $gte: nowIso() } }, { projection: { _id: 0, guest_id: 1, arrival_at: 1, arrival_point: 1, arrival_carrier: 1 } })
      .sort({ arrival_at: 1 })
      .limit(6)
      .toArray(),
  ]);
  const tz = settings.timezone;
  const arrivingGuests = new Map(
    (await d.guests.find({ _id: { $in: upcoming.map((a) => a.guest_id) } }, noId).toArray()).map((g) => [g.id, g]),
  );

  if (!s) {
    return <EmptyState title="Dashboard unavailable" description="We couldn't load statistics. Please refresh the page." />;
  }

  const attending = s.rsvp.attending ?? 0;
  const declined = s.rsvp.declined ?? 0;
  const maybe = s.rsvp.maybe ?? 0;
  const pending = s.rsvp.pending ?? 0;
  const rsvpParts: Part[] = [
    { key: "attending", label: "Attending", value: attending, className: "bg-chart-yes" },
    { key: "declined", label: "Not attending", value: declined, className: "bg-chart-no" },
    { key: "maybe", label: "Not sure", value: maybe, className: "bg-chart-maybe" },
  ];

  const n = (count: number, one: string, many: string) => (count === 1 ? one : many);
  const attention = [
    { count: s.families - s.families_invited, label: n(s.families - s.families_invited, "family not yet invited", "families not yet invited"), href: "/admin/messages/new?audience=not_invited", icon: <Send /> },
    { count: s.accommodation.unallocated, label: n(s.accommodation.unallocated, "guest still needs a room", "guests still need a room"), href: "/admin/rooms", icon: <BedDouble /> },
    { count: s.travel.attending_without_travel, label: n(s.travel.attending_without_travel, "attending guest without arrival details", "attending guests without arrival details"), href: "/admin/reports/travel", icon: <CarFront /> },
    { count: s.travel.pickups_pending, label: n(s.travel.pickups_pending, "pickup to arrange", "pickups to arrange"), href: "/admin/reports/travel", icon: <CarFront /> },
    { count: s.messages.failed ?? 0, label: n(s.messages.failed ?? 0, "message failed to send", "messages failed to send"), href: "/admin/messages/log?status=failed", icon: <AlertTriangle /> },
  ].filter((a) => a.count > 0);

  const arrivals = (s.arrivals_by_day ?? []).map((d) => ({
    label: formatDate(d.day, tz, "d MMM"),
    sublabel: formatDate(d.day, tz, "EEE, d MMM"),
    value: d.count,
  }));

  const dietEntries = Object.entries(s.dietary).sort((a, b) => b[1] - a[1]);

  return (
    <>
      <PageHeader
        eyebrow={`${formatDateRange(settings.start_date, settings.end_date)} · ${settings.city ?? ""}`}
        title={`Namaste, ${admin.full_name.split(" ")[0]}`}
        description="Here's how the celebrations are shaping up."
        actions={
          <>
            <ButtonLink href="/admin/guests/new" variant="secondary" icon={<Plus />}>
              Add family
            </ButtonLink>
            <ButtonLink href="/admin/messages/new" icon={<Send />}>
              Send message
            </ButtonLink>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatTile
          accent
          label="Guests invited"
          value={s.guests}
          sub={`${pluralize(s.families, "family", "families")}${settings.expected_guests ? ` · target ${settings.expected_guests}` : ""}`}
          icon={<Users />}
          href="/admin/guests"
        />
        <StatTile
          label="Attending"
          value={attending}
          sub={`${percent(attending, s.guests)}% of invited guests`}
          icon={<UserCheck />}
          href="/admin/guests?rsvp=attending"
        />
        <StatTile
          label="Awaiting reply"
          value={pending}
          sub={`${pluralize(s.families - s.families_responded, "family", "families")} yet to respond`}
          icon={<MailOpen />}
          href="/admin/guests?rsvp=pending"
        />
        <StatTile
          label="Rooms allocated"
          value={`${s.rooms.occupied}/${s.rooms.total}`}
          sub={`${s.rooms.beds_allocated} of ${s.rooms.capacity} beds filled`}
          icon={<BedDouble />}
          href="/admin/rooms"
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="RSVP progress" description={`${s.families_responded} of ${s.families} families have replied`} icon={<MailOpen />} />
          <CardBody className="flex flex-col gap-4">
            <SegmentedBar parts={rsvpParts} total={s.guests} height="h-3" />
            <Legend parts={rsvpParts} extra={{ label: "Awaiting reply", value: pending }} />
            {s.events.length > 0 && (
              <div className="mt-2 border-t border-line pt-4">
                <p className="mb-3 text-xs font-semibold tracking-wider text-subtle uppercase">By function</p>
                <ul className="flex flex-col gap-3.5">
                  {s.events.map((e) => (
                    <li key={e.id}>
                      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                        <Link href={`/admin/events/${e.id}`} className="font-semibold text-charcoal hover:text-maroon">
                          {e.name} <span className="font-normal text-muted">· {formatDate(e.starts_at, tz, "EEE d MMM")}</span>
                        </Link>
                        <span className="text-muted tabular-nums">
                          <b className="text-charcoal">{e.attending}</b> / {e.invited}
                        </span>
                      </div>
                      <SegmentedBar
                        total={e.invited}
                        parts={[
                          { key: "a", label: "Attending", value: e.attending, className: "bg-chart-yes" },
                          { key: "d", label: "Not attending", value: e.declined, className: "bg-chart-no" },
                        ]}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardBody>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader
            title="Needs attention"
            description={attention.length ? "Quick links to what's outstanding" : "Everything is on track"}
            icon={<AlertTriangle />}
          />
          <CardBody>
            {attention.length ? (
              <ul className="flex flex-col divide-y divide-line">
                {attention.map((a) => (
                  <li key={a.label}>
                    <Link href={a.href} className="group flex items-center gap-3 py-3">
                      <span className="grid size-9 place-items-center rounded-xl bg-maroon-50 text-maroon [&_svg]:size-4">{a.icon}</span>
                      <span className="flex-1 text-[15px]">
                        <b className="tabular-nums">{a.count}</b> {a.label}
                      </span>
                      <ArrowRight className="size-4 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-maroon" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center font-serif text-xl text-sage-dark italic">All caught up — wonderful!</p>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Hotel occupancy"
            description={`${s.accommodation.needed} guests need a room · ${s.accommodation.unallocated} unallocated`}
            icon={<BedDouble />}
            action={
              <Link href="/admin/rooms" className="text-sm font-semibold text-maroon hover:underline">
                Manage
              </Link>
            }
          />
          <CardBody>
            {s.hotels.length ? (
              <ul className="flex flex-col gap-4">
                {s.hotels.map((h) => (
                  <li key={h.id}>
                    <div className="mb-1.5 flex items-baseline justify-between text-sm">
                      <Link href={`/admin/rooms?hotel=${h.id}`} className="font-semibold hover:text-maroon">
                        {h.name}
                      </Link>
                      <span className="text-muted tabular-nums">
                        {h.rooms_occupied}/{h.rooms} rooms · <b className="text-charcoal">{h.allocated}</b>/{h.capacity} beds
                      </span>
                    </div>
                    <Meter value={h.allocated} max={h.capacity} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No hotels yet" description="Add your hotels to start allocating rooms." action={<ButtonLink href="/admin/hotels">Add hotel</ButtonLink>} className="py-8" />
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Arrivals"
            description={`${s.travel.with_arrival} guests shared arrival details · ${s.travel.pickups_needed} pickups requested`}
            icon={<CarFront />}
            action={
              <Link href="/admin/reports/travel" className="text-sm font-semibold text-maroon hover:underline">
                Travel board
              </Link>
            }
          />
          <CardBody>
            {arrivals.length ? (
              <div className="pb-6">
                <DayBars data={arrivals} />
              </div>
            ) : (
              <p className="py-8 text-center text-sm text-muted">No arrival details shared yet.</p>
            )}
            {upcoming.length > 0 && (
              <ul className="mt-2 flex flex-col divide-y divide-line border-t border-line">
                {upcoming.map((a, i) => {
                  const g = arrivingGuests.get(a.guest_id);
                  return (
                    <li key={i} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span className="min-w-0 truncate">
                        <Link href={`/admin/guests/${g?.family_id}`} className="font-semibold hover:text-maroon">
                          {g?.first_name} {g?.last_name}
                        </Link>
                        <span className="text-muted"> · {[a.arrival_carrier, a.arrival_point].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className="shrink-0 text-muted">{formatDateTime(a.arrival_at, tz)}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Recent activity" icon={<CalendarHeart />} />
          <CardBody>
            {activity.length ? (
              <ol className="flex flex-col gap-4">
                {activity.map((a) => (
                  <li key={a.id} className="flex gap-3">
                    <span className={`mt-1.5 size-2 shrink-0 rounded-full ${a.actor_type === "guest" ? "bg-gold" : "bg-maroon"}`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px]">
                        {a.family_id ? (
                          <Link href={`/admin/guests/${a.family_id}`} className="hover:text-maroon">
                            {a.summary}
                          </Link>
                        ) : (
                          a.summary
                        )}
                      </p>
                      <p className="text-xs text-subtle">
                        {a.actor_type === "guest" ? "Guest" : "Team"} · {relativeTime(a.created_at)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="py-8 text-center text-sm text-muted">Activity from guests and your team will appear here.</p>
            )}
          </CardBody>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Catering count" description="Attending guests by food preference" />
          <CardBody>
            {dietEntries.length ? (
              <ul className="flex flex-col divide-y divide-line">
                {dietEntries.map(([key, count]) => (
                  <li key={key} className="flex items-center justify-between py-2.5 text-[15px]">
                    <span>{key === "unspecified" ? <span className="text-muted">Not specified</span> : DIETARY_LABELS[key as Dietary]}</span>
                    <b className="tabular-nums">{count}</b>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-8 text-center text-sm text-muted">No confirmed guests yet.</p>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
