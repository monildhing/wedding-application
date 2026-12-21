import type { Metadata } from "next";
import Link from "next/link";
import { Download, PlaneLanding, PlaneTakeoff } from "lucide-react";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader, TabLinks } from "@/components/ui/misc";
import { getSettings, requireAdmin } from "@/lib/auth";
import { dayKey, formatDate, formatTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { TRAVEL_MODE_LABELS } from "@/lib/labels";
import { formatPhone } from "@/lib/phone";
import { getDashboardStats } from "@/lib/stats";
import { pluralize } from "@/lib/utils";
import type { TravelDetails, TransferStatus } from "@/lib/types";
import { TransferControls } from "./transfer-controls";

export const metadata: Metadata = { title: "Travel board" };

type Row = TravelDetails & {
  guests: {
    id: string;
    first_name: string;
    last_name: string | null;
    phone: string | null;
    family_id: string;
    families: { name: string } | null;
    hotel: string | null;
  } | null;
};

export default async function TravelBoardPage({ searchParams }: PageProps<"/admin/reports/travel">) {
  const sp = await searchParams;
  const tab = sp.tab === "departures" ? "departures" : "arrivals";
  const onlyTransfers = sp.only === "transfers";
  const arrivals = tab === "arrivals";
  await requireAdmin();
  const d = await db();
  const field = arrivals ? "arrival_at" : "departure_at";

  const [travel, settings, stats] = await Promise.all([
    d.travel.find({ [field]: { $type: "string" } }, { projection: { _id: 0 } }).sort({ [field]: 1 }).toArray(),
    getSettings(),
    getDashboardStats(),
  ]);
  const guestIds = travel.map((t) => t.guest_id);
  const [guests, allocations] = await Promise.all([
    d.guests.find({ _id: { $in: guestIds } }, { projection: { _id: 0, id: 1, first_name: 1, last_name: 1, phone: 1, family_id: 1 } }).toArray(),
    d.allocations.find({ guest_id: { $in: guestIds } }, { projection: { _id: 0, guest_id: 1, room_id: 1 } }).toArray(),
  ]);
  const [families, rooms] = await Promise.all([
    d.families.find({ _id: { $in: [...new Set(guests.map((g) => g.family_id))] } }, { projection: { name: 1 } }).toArray(),
    d.rooms.find({ _id: { $in: allocations.map((a) => a.room_id) } }, { projection: { hotel_id: 1 } }).toArray(),
  ]);
  const hotels = await d.hotels.find({ _id: { $in: [...new Set(rooms.map((r) => r.hotel_id))] } }, { projection: { name: 1 } }).toArray();
  const familyName = new Map(families.map((f) => [f._id, f.name]));
  const hotelName = new Map(hotels.map((h) => [h._id, h.name]));
  const roomHotel = new Map(rooms.map((r) => [r._id, hotelName.get(r.hotel_id) ?? null]));
  const guestHotel = new Map(allocations.map((a) => [a.guest_id, roomHotel.get(a.room_id) ?? null]));
  const guestById = new Map(
    guests.map((g) => {
      const family = familyName.get(g.family_id);
      return [g.id, { ...g, families: family ? { name: family } : null, hotel: guestHotel.get(g.id) ?? null }];
    }),
  );
  const tz = settings.timezone;
  const rows: Row[] = travel
    .map((r) => ({ ...r, guests: guestById.get(r.guest_id) ?? null }))
    .filter((r) => r.guests && (!onlyTransfers || (arrivals ? r.needs_pickup : r.needs_drop)));

  // Group family members on the same journey into one line.
  const groups = new Map<string, { key: string; at: string; rows: typeof rows }>();
  for (const r of rows) {
    const at = (arrivals ? r.arrival_at : r.departure_at)!;
    const key = [r.guests!.family_id, at, arrivals ? r.arrival_carrier : r.departure_carrier, arrivals ? r.arrival_point : r.departure_point].join("|");
    if (!groups.has(key)) groups.set(key, { key, at, rows: [] });
    groups.get(key)!.rows.push(r);
  }
  const days = new Map<string, { key: string; at: string; rows: typeof rows }[]>();
  for (const g of groups.values()) days.set(dayKey(g.at, tz), [...(days.get(dayKey(g.at, tz)) ?? []), g]);

  const withoutDetails = stats.travel.attending_without_travel;
  const base = `/admin/reports/travel?tab=${tab}`;

  return (
    <>
      <PageHeader
        back={{ href: "/admin/reports", label: "Reports & Exports" }}
        title="Travel & pickup board"
        description={withoutDetails ? `${withoutDetails} attending guests haven't shared arrival details yet.` : "All attending guests have shared their arrival."}
        actions={
          <a href={`/admin/reports/export/${tab}`} className="inline-flex h-11 items-center gap-2 rounded-xl border border-line-strong bg-cream px-4 font-semibold hover:border-gold">
            <Download className="size-4" /> Export
          </a>
        }
      />
      <TabLinks
        active={tab}
        tabs={[
          { key: "arrivals", label: "Arrivals", href: `/admin/reports/travel?tab=arrivals${onlyTransfers ? "&only=transfers" : ""}` },
          { key: "departures", label: "Departures", href: `/admin/reports/travel?tab=departures${onlyTransfers ? "&only=transfers" : ""}` },
        ]}
      />
      <div className="mb-4 flex gap-2 text-sm">
        <Link href={base} className={`rounded-full border px-3 py-1 font-semibold ${!onlyTransfers ? "border-maroon bg-maroon text-cream" : "border-line-strong bg-white"}`}>
          Everyone
        </Link>
        <Link
          href={`${base}&only=transfers`}
          className={`rounded-full border px-3 py-1 font-semibold ${onlyTransfers ? "border-maroon bg-maroon text-cream" : "border-line-strong bg-white"}`}
        >
          {arrivals ? "Needs pickup" : "Needs drop"}
        </Link>
      </div>

      {days.size === 0 ? (
        <Card>
          <EmptyState icon={arrivals ? <PlaneLanding /> : <PlaneTakeoff />} title={`No ${tab} yet`} description="Guests add their travel details from their invitation." />
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          {[...days.entries()].map(([day, list]) => (
            <section key={day}>
              <h2 className="mb-2 flex items-baseline gap-3">
                <span className="font-serif text-2xl font-semibold text-maroon">{formatDate(day, tz, "EEEE, d MMMM")}</span>
                <span className="text-sm text-muted">{pluralize(list.reduce((n, g) => n + g.rows.length, 0), "guest")}</span>
              </h2>
              <Card className="overflow-hidden">
                <ul className="divide-y divide-line">
                  {list.map((g) => {
                    const r = g.rows[0]!;
                    const guest = r.guests!;
                    const needs = arrivals ? r.needs_pickup : r.needs_drop;
                    const hotel = guest.hotel;
                    const names = g.rows.map((x) => x.guests!.first_name).join(", ");
                    return (
                      <li key={g.key} className="grid gap-3 px-4 py-3.5 sm:px-5 md:grid-cols-[88px_minmax(0,1fr)_minmax(0,1fr)_16.5rem] md:items-center">
                        <span className="font-serif text-xl font-semibold text-maroon tabular-nums">{formatTime(g.at, tz)}</span>
                        <div className="min-w-0">
                          <Link href={`/admin/guests/${guest.family_id}`} className="font-semibold hover:text-maroon">
                            {guest.families?.name}
                          </Link>
                          <p className="text-sm text-muted">
                            {names} ({g.rows.length}){guest.phone && ` · ${formatPhone(guest.phone)}`}
                          </p>
                        </div>
                        <div className="text-sm">
                          <p>
                            {[(arrivals ? r.arrival_mode : r.departure_mode) && TRAVEL_MODE_LABELS[(arrivals ? r.arrival_mode : r.departure_mode)!], arrivals ? r.arrival_carrier : r.departure_carrier]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                          <p className="text-muted">
                            {arrivals ? r.arrival_point : r.departure_point}
                            {hotel && ` → ${hotel}`}
                          </p>
                          {(arrivals ? r.pickup_details : r.drop_details) && <p className="text-xs text-sage-dark">{arrivals ? r.pickup_details : r.drop_details}</p>}
                        </div>
                        {needs ? (
                          <TransferControls
                            guestIds={g.rows.map((x) => x.guest_id)}
                            kind={arrivals ? "pickup" : "drop"}
                            status={(arrivals ? r.pickup_status : r.drop_status) as TransferStatus}
                            details={arrivals ? r.pickup_details : r.drop_details}
                            label={`${guest.families?.name} · ${names}`}
                          />
                        ) : (
                          <span className="text-xs text-subtle md:text-right">Own transport</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
