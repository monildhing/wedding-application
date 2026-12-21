import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, Download, MapPin, Shirt, Users } from "lucide-react";
import { Legend, SegmentedBar } from "@/components/admin/charts";
import { RsvpBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, PageHeader, TabLinks } from "@/components/ui/misc";
import { getSettings, requireAdmin } from "@/lib/auth";
import { formatDate, formatTime, toDateTimeLocal } from "@/lib/dates";
import { db, noId } from "@/lib/db";
import { DIETARY_LABELS, SIDE_LABELS } from "@/lib/labels";
import type { Dietary, RsvpStatus } from "@/lib/types";
import { fullName } from "@/lib/utils";
import { DeleteEventButton, EventFormButton } from "../event-form";
import { FamilyInviteToggle } from "./invite-toggle";

export const metadata: Metadata = { title: "Event" };

type Row = {
  status: RsvpStatus;
  guests: { id: string; first_name: string; last_name: string | null; age_group: string; dietary_preference: Dietary | null; family_id: string; families: { name: string } | null } | null;
};

export default async function EventPage({ params, searchParams }: PageProps<"/admin/events/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : "attending";
  await requireAdmin();
  const d = await db();

  const event = await d.events.findOne({ _id: id }, { projection: { _id: 0, created_at: 0, updated_at: 0 } });
  if (!event) notFound();

  const [settings, invitations, families, memberCounts] = await Promise.all([
    getSettings(),
    d.eventGuests.find({ event_id: id }, noId).toArray(),
    d.families.find({}, { projection: { _id: 0, id: 1, name: 1, side: 1 } }).sort({ name: 1 }).collation({ locale: "en" }).toArray(),
    d.guests.aggregate<{ _id: string; n: number }>([{ $group: { _id: "$family_id", n: { $sum: 1 } } }]).toArray(),
  ]);
  const invitedGuests = await d.guests
    .find(
      { _id: { $in: invitations.map((i) => i.guest_id) } },
      { projection: { _id: 0, id: 1, first_name: 1, last_name: 1, age_group: 1, dietary_preference: 1, family_id: 1 } },
    )
    .toArray();
  const tz = settings.timezone;
  const familyName = new Map(families.map((f) => [f.id, { name: f.name }]));
  const guestById = new Map(invitedGuests.map((g) => [g.id, { ...g, families: familyName.get(g.family_id) ?? null }]));
  const membersOf = new Map(memberCounts.map((m) => [m._id, m.n]));
  const list: Row[] = invitations.map((i) => ({ status: i.status, guests: guestById.get(i.guest_id) ?? null })).filter((r) => r.guests);
  const count = (s: RsvpStatus) => list.filter((r) => r.status === s).length;
  const parts = [
    { key: "a", label: "Attending", value: count("attending"), className: "bg-chart-yes" },
    { key: "d", label: "Not attending", value: count("declined"), className: "bg-chart-no" },
    { key: "m", label: "Not sure", value: count("maybe"), className: "bg-chart-maybe" },
  ];
  const shown = list
    .filter((r) => (tab === "all" ? true : r.status === tab))
    .sort((a, b) => (a.guests!.families?.name ?? "").localeCompare(b.guests!.families?.name ?? ""));
  const invitedFamilies = new Set(list.map((r) => r.guests!.family_id));
  const attendingDiet = new Map<string, number>();
  for (const r of list.filter((r) => r.status === "attending")) {
    const k = r.guests!.dietary_preference ?? "unspecified";
    attendingDiet.set(k, (attendingDiet.get(k) ?? 0) + 1);
  }

  return (
    <>
      <PageHeader
        back={{ href: "/admin/events", label: "Events & Schedule" }}
        eyebrow={formatDate(event.starts_at, tz, "EEEE, d MMMM yyyy")}
        title={event.name}
        description={event.subtitle ?? undefined}
        actions={
          <>
            <a
              href={`/admin/reports/export/event-guests?event=${event.id}`}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-line-strong bg-cream px-4 text-[15px] font-semibold hover:border-gold"
            >
              <Download className="size-4" /> Export
            </a>
            <EventFormButton
              event={{
                ...event,
                starts_at: toDateTimeLocal(event.starts_at, tz),
                ends_at: toDateTimeLocal(event.ends_at, tz),
              }}
            />
            <DeleteEventButton id={event.id} name={event.name} />
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card>
            <CardHeader title="Headcount" description={`${list.length} guests invited`} icon={<Users />} />
            <CardBody className="flex flex-col gap-3">
              <SegmentedBar parts={parts} total={list.length} height="h-3" />
              <Legend parts={parts} extra={{ label: "Awaiting", value: count("pending") }} />
            </CardBody>
          </Card>

          <Card>
            <CardBody>
              <TabLinks
                active={tab}
                tabs={[
                  { key: "attending", label: "Attending", count: count("attending"), href: `?tab=attending` },
                  { key: "pending", label: "Awaiting", count: count("pending"), href: `?tab=pending` },
                  { key: "maybe", label: "Not sure", count: count("maybe"), href: `?tab=maybe` },
                  { key: "declined", label: "Not attending", count: count("declined"), href: `?tab=declined` },
                  { key: "all", label: "All", count: list.length, href: `?tab=all` },
                ]}
              />
              {shown.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted">No guests here.</p>
              ) : (
                <div className="-mx-5 overflow-x-auto sm:-mx-6">
                  <table className="table-base">
                    <thead>
                      <tr>
                        <th>Guest</th>
                        <th>Family</th>
                        <th>Food</th>
                        <th>RSVP</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((r) => (
                        <tr key={r.guests!.id}>
                          <td className="font-medium">
                            {fullName(r.guests!)}
                            {r.guests!.age_group !== "adult" && <span className="ml-1 text-xs text-muted">({r.guests!.age_group})</span>}
                          </td>
                          <td>
                            <Link href={`/admin/guests/${r.guests!.family_id}`} className="hover:text-maroon">
                              {r.guests!.families?.name}
                            </Link>
                          </td>
                          <td className="text-sm text-muted">{r.guests!.dietary_preference ? DIETARY_LABELS[r.guests!.dietary_preference] : "—"}</td>
                          <td>
                            <RsvpBadge status={r.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader title="Details" />
            <CardBody className="flex flex-col gap-2.5 text-[15px]">
              <p className="flex items-center gap-2">
                <Clock className="size-4 text-gold-dark" /> {formatTime(event.starts_at, tz)}
                {event.ends_at && ` – ${formatTime(event.ends_at, tz)}`}
              </p>
              {event.venue_name && (
                <p className="flex items-start gap-2">
                  <MapPin className="mt-1 size-4 text-gold-dark" />
                  <span>
                    {event.venue_name}
                    {event.venue_address && <span className="block text-sm text-muted">{event.venue_address}</span>}
                  </span>
                </p>
              )}
              {event.dress_code && (
                <p className="flex items-center gap-2">
                  <Shirt className="size-4 text-gold-dark" /> {event.dress_code}
                </p>
              )}
              {event.description && <p className="mt-1 text-sm text-muted">{event.description}</p>}
            </CardBody>
          </Card>

          {attendingDiet.size > 0 && (
            <Card>
              <CardHeader title="Catering" description="Attending guests by food preference" />
              <CardBody>
                <ul className="divide-y divide-line">
                  {[...attendingDiet.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => (
                    <li key={k} className="flex justify-between py-2 text-sm">
                      <span>{k === "unspecified" ? "Not specified" : DIETARY_LABELS[k as Dietary]}</span>
                      <b>{n}</b>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader
              title="Invited families"
              description={event.audience === "all" ? "Open to every guest. New guests are added automatically." : `${invitedFamilies.size} families invited`}
            />
            <CardBody>
              {event.audience === "all" ? (
                <p className="text-sm text-muted">To invite only some families (e.g. a family puja), edit the event and choose “Selected families only”.</p>
              ) : !families.length ? (
                <EmptyState className="py-6" title="No families yet" />
              ) : (
                <div className="flex max-h-[480px] flex-col gap-2 overflow-y-auto">
                  {families.map((f) => (
                    <FamilyInviteToggle
                      key={f.id}
                      eventId={event.id}
                      familyId={f.id}
                      invited={invitedFamilies.has(f.id)}
                      label={f.name}
                      sub={`${membersOf.get(f.id) ?? 0} guests · ${SIDE_LABELS[f.side]}`}
                    />
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
