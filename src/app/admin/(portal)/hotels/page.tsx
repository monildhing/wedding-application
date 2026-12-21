import type { Metadata } from "next";
import Link from "next/link";
import { BedDouble, Building2, Clock, MapPin, Navigation, Phone, UserRound } from "lucide-react";
import { Meter } from "@/components/admin/charts";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { requireAdmin } from "@/lib/auth";
import { formatClock } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatPhone } from "@/lib/phone";
import { getDashboardStats } from "@/lib/stats";
import { isSafeHttpUrl } from "@/lib/utils";
import { DeleteHotelButton, HotelFormButton } from "./hotel-form";

export const metadata: Metadata = { title: "Hotels" };

export default async function HotelsPage() {
  await requireAdmin();
  const [hotels, stats] = await Promise.all([
    (await db()).hotels.find({}, { projection: { _id: 0 } }).sort({ sort_order: 1, name: 1 }).toArray(),
    getDashboardStats(),
  ]);
  const occupancy = new Map(stats.hotels.map((h) => [h.id, h]));

  return (
    <>
      <PageHeader title="Hotels" description="Where your guests will stay. Guests only see the hotel they are allocated to." actions={<HotelFormButton />} />
      {hotels.length === 0 ? (
        <Card>
          <EmptyState icon={<Building2 />} title="No hotels yet" description="Add the hotels you have blocked rooms in." action={<HotelFormButton />} />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {hotels.map((h) => {
            const o = occupancy.get(h.id);
            return (
              <Card key={h.id} className="flex flex-col">
                <div className="flex items-start justify-between gap-3 px-5 pt-5">
                  <div className="min-w-0">
                    <h2 className="font-serif text-2xl leading-tight font-semibold text-maroon">{h.name}</h2>
                    {h.distance_from_venue && (
                      <p className="mt-0.5 flex items-center gap-1 text-sm text-muted">
                        <Navigation className="size-3.5" /> {h.distance_from_venue} from venue
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0">
                    <HotelFormButton hotel={h} />
                  </div>
                </div>
                <div className="flex flex-1 flex-col gap-2.5 px-5 py-4 text-sm">
                  {h.address && (
                    <p className="flex items-start gap-2">
                      <MapPin className="mt-0.5 size-4 shrink-0 text-gold-dark" />
                      {isSafeHttpUrl(h.map_url) ? (
                        <a href={h.map_url} target="_blank" rel="noopener noreferrer" className="hover:text-maroon hover:underline">
                          {h.address}
                        </a>
                      ) : (
                        h.address
                      )}
                    </p>
                  )}
                  <p className="flex items-center gap-2">
                    <Clock className="size-4 text-gold-dark" /> Check-in {formatClock(h.check_in_time)} · Check-out {formatClock(h.check_out_time)}
                  </p>
                  {h.phone && (
                    <p className="flex items-center gap-2">
                      <Phone className="size-4 text-gold-dark" /> {formatPhone(h.phone) || h.phone}
                    </p>
                  )}
                  {h.coordinator_name && (
                    <p className="flex items-center gap-2">
                      <UserRound className="size-4 text-gold-dark" /> {h.coordinator_name}
                      {h.coordinator_phone && <span className="text-muted">· {formatPhone(h.coordinator_phone)}</span>}
                    </p>
                  )}
                </div>
                <div className="border-t border-line px-5 py-4">
                  <div className="mb-2 flex items-baseline justify-between text-sm">
                    <span className="font-semibold">
                      {o?.rooms ?? 0} rooms · {o?.capacity ?? 0} beds
                    </span>
                    <span className="text-muted tabular-nums">{o?.allocated ?? 0} allocated</span>
                  </div>
                  <Meter value={o?.allocated ?? 0} max={o?.capacity ?? 0} />
                  <div className="mt-4 flex items-center justify-between">
                    <Link href={`/admin/rooms?hotel=${h.id}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-maroon hover:underline">
                      <BedDouble className="size-4" /> Manage rooms
                    </Link>
                    <DeleteHotelButton hotel={h} />
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
