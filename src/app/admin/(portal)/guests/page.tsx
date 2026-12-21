import type { Metadata } from "next";
import Link from "next/link";
import { BedDouble, Crown, FileUp, Plus, Search, Users } from "lucide-react";
import { Badge, RsvpBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { getSettings, requireAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { SIDE_LABELS } from "@/lib/labels";
import { formatPhone } from "@/lib/phone";
import type { RsvpStatus, Side } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Guests & Families" };

type Row = {
  id: string;
  name: string;
  salutation: string | null;
  side: Side;
  relationship: string | null;
  city: string | null;
  invited_at: string | null;
  rsvp_submitted_at: string | null;
  family_private: { is_vip: boolean; tags: string[] } | null;
  guests: {
    id: string;
    first_name: string;
    last_name: string | null;
    phone: string | null;
    is_primary: boolean;
    rsvp_status: RsvpStatus;
    needs_accommodation: boolean;
    room_allocations: { rooms: { room_number: string; hotels: { name: string } | null } | null } | null;
    travel_details: { arrival_at: string | null } | null;
  }[];
};

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

/** Families with their members' rooms and arrival times, sorted by name. */
async function loadFamilies(): Promise<Row[]> {
  const d = await db();
  const [families, privates, guests, allocations, rooms, hotels, travel] = await Promise.all([
    d.families
      .find({}, { projection: { _id: 0, id: 1, name: 1, salutation: 1, side: 1, relationship: 1, city: 1, invited_at: 1, rsvp_submitted_at: 1 } })
      .sort({ name: 1 })
      .collation({ locale: "en" })
      .toArray(),
    d.familyPrivate.find({}, { projection: { _id: 0, family_id: 1, is_vip: 1, tags: 1 } }).toArray(),
    d.guests
      .find({}, { projection: { _id: 0, id: 1, family_id: 1, first_name: 1, last_name: 1, phone: 1, is_primary: 1, rsvp_status: 1, needs_accommodation: 1, sort_order: 1 } })
      .sort({ sort_order: 1 })
      .toArray(),
    d.allocations.find({}, { projection: { _id: 0, guest_id: 1, room_id: 1 } }).toArray(),
    d.rooms.find({}, { projection: { _id: 0, id: 1, room_number: 1, hotel_id: 1 } }).toArray(),
    d.hotels.find({}, { projection: { _id: 0, id: 1, name: 1 } }).toArray(),
    d.travel.find({}, { projection: { _id: 0, guest_id: 1, arrival_at: 1 } }).toArray(),
  ]);
  const hotelName = new Map(hotels.map((h) => [h.id, h.name]));
  const roomById = new Map(rooms.map((r) => [r.id, { room_number: r.room_number, hotels: hotelName.has(r.hotel_id) ? { name: hotelName.get(r.hotel_id)! } : null }]));
  const roomByGuest = new Map(allocations.map((a) => [a.guest_id, { rooms: roomById.get(a.room_id) ?? null }]));
  const arrivalByGuest = new Map(travel.map((t) => [t.guest_id, { arrival_at: t.arrival_at }]));
  const privByFamily = new Map(privates.map((p) => [p.family_id, { is_vip: p.is_vip, tags: p.tags }]));
  const guestsByFamily = new Map<string, Row["guests"]>();
  for (const g of guests) {
    const row = { ...g, room_allocations: roomByGuest.get(g.id) ?? null, travel_details: arrivalByGuest.get(g.id) ?? null };
    guestsByFamily.set(g.family_id, [...(guestsByFamily.get(g.family_id) ?? []), row]);
  }
  return families.map((f) => ({ ...f, family_private: privByFamily.get(f.id) ?? null, guests: guestsByFamily.get(f.id) ?? [] }));
}

export default async function GuestsPage({ searchParams }: PageProps<"/admin/guests">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const side = typeof sp.side === "string" ? sp.side : "";
  const rsvp = typeof sp.rsvp === "string" ? sp.rsvp : "";
  const stay = typeof sp.stay === "string" ? sp.stay : "";
  const invited = typeof sp.invited === "string" ? sp.invited : "";

  await requireAdmin();
  const [data, settings] = await Promise.all([loadFamilies(), getSettings()]);
  const tz = settings.timezone;
  const all = data.map((f) => ({
    ...f,
    family_private: one(f.family_private),
    guests: [...f.guests].sort((a, b) => Number(b.is_primary) - Number(a.is_primary)),
  }));

  const families = all.filter((f) => {
    if (q) {
      const hay = [f.name, f.salutation, f.city, f.relationship, ...f.guests.flatMap((g) => [g.first_name, g.last_name, g.phone])]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q) && !hay.replace(/\s/g, "").includes(q.replace(/\s/g, ""))) return false;
    }
    if (side && f.side !== side) return false;
    if (rsvp && !f.guests.some((g) => g.rsvp_status === rsvp)) return false;
    if (stay === "unallocated" && !f.guests.some((g) => g.needs_accommodation && g.rsvp_status !== "declined" && !one(g.room_allocations))) return false;
    if (stay === "allocated" && !f.guests.some((g) => one(g.room_allocations))) return false;
    if (invited === "yes" && !f.invited_at) return false;
    if (invited === "no" && f.invited_at) return false;
    return true;
  });

  const guestCount = families.reduce((n, f) => n + f.guests.length, 0);
  const filtered = Boolean(q || side || rsvp || stay || invited);

  const filterSelect = (name: string, value: string, opts: [string, string][], label: string) => (
    <select
      name={name}
      defaultValue={value}
      aria-label={label}
      className="h-10 rounded-xl border border-line-strong bg-white px-3 text-sm font-medium text-charcoal outline-none focus:border-gold-dark"
    >
      <option value="">{label}</option>
      {opts.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );

  return (
    <>
      <PageHeader
        title="Guests & Families"
        description={`${all.length} families · ${all.reduce((n, f) => n + f.guests.length, 0)} guests`}
        actions={
          <>
            <ButtonLink href="/admin/guests/import" variant="secondary" icon={<FileUp />}>
              Import
            </ButtonLink>
            <ButtonLink href="/admin/guests/new" icon={<Plus />}>
              Add family
            </ButtonLink>
          </>
        }
      />

      <Card className="mb-4 p-3">
        <form className="flex flex-wrap items-center gap-2" role="search">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
            <input
              name="q"
              defaultValue={q}
              placeholder="Search name, phone or city…"
              className="h-10 w-full rounded-xl border border-line-strong bg-white pr-3 pl-9 text-sm outline-none focus:border-gold-dark focus:ring-3 focus:ring-gold/20"
            />
          </div>
          {filterSelect("side", side, [["bride", "Bride's side"], ["groom", "Groom's side"], ["both", "Both"]], "All sides")}
          {filterSelect("rsvp", rsvp, [["pending", "Awaiting reply"], ["attending", "Attending"], ["declined", "Not attending"], ["maybe", "Not sure"]], "Any RSVP")}
          {filterSelect("stay", stay, [["unallocated", "Needs a room"], ["allocated", "Room allocated"]], "Any stay")}
          {filterSelect("invited", invited, [["no", "Not invited yet"], ["yes", "Invited"]], "Any invite")}
          <button type="submit" className="h-10 rounded-xl bg-maroon px-4 text-sm font-semibold text-cream hover:bg-maroon-dark">
            Apply
          </button>
          {filtered && (
            <Link href="/admin/guests" className="px-2 text-sm font-semibold text-muted hover:text-maroon">
              Clear
            </Link>
          )}
        </form>
      </Card>

      {filtered && (
        <p className="mb-3 text-sm text-muted">
          Showing {families.length} families · {guestCount} guests
        </p>
      )}

      {families.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Users />}
            title={filtered ? "No matching families" : "Your guest list is empty"}
            description={filtered ? "Try a different search or clear the filters." : "Add families one by one, or import your whole list from a spreadsheet."}
            action={
              !filtered && (
                <div className="flex gap-2">
                  <ButtonLink href="/admin/guests/import" variant="secondary" icon={<FileUp />}>
                    Import CSV
                  </ButtonLink>
                  <ButtonLink href="/admin/guests/new" icon={<Plus />}>
                    Add family
                  </ButtonLink>
                </div>
              )
            }
          />
        </Card>
      ) : (
        <>
          {/* Desktop table */}
          <Card className="hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead className="bg-ivory/70">
                  <tr>
                    <th>Family</th>
                    <th>Members</th>
                    <th>RSVP</th>
                    <th>Stay</th>
                    <th>Arrival</th>
                    <th>Invited</th>
                  </tr>
                </thead>
                <tbody>
                  {families.map((f) => {
                    const counts = countRsvp(f.guests.map((g) => g.rsvp_status));
                    const rooms = [...new Set(f.guests.map((g) => one(g.room_allocations)?.rooms).filter(Boolean).map((r) => `${r!.hotels?.name} · ${r!.room_number}`))];
                    const needRoom = f.guests.filter((g) => g.needs_accommodation && g.rsvp_status !== "declined" && !one(g.room_allocations)).length;
                    const arrival = f.guests.map((g) => one(g.travel_details)?.arrival_at).filter(Boolean).sort()[0];
                    return (
                      <tr key={f.id} className="cursor-pointer">
                        <td className="max-w-[260px]">
                          <Link href={`/admin/guests/${f.id}`} className="block">
                            <span className="flex items-center gap-1.5 font-semibold text-charcoal hover:text-maroon">
                              {f.name}
                              {f.family_private?.is_vip && <Crown className="size-3.5 text-gold-dark" aria-label="VIP" />}
                            </span>
                            <span className="block truncate text-xs text-muted">
                              {[SIDE_LABELS[f.side], f.relationship, f.city].filter(Boolean).join(" · ")}
                            </span>
                          </Link>
                        </td>
                        <td>
                          <span className="font-medium">{f.guests.length}</span>
                          <span className="block max-w-[200px] truncate text-xs text-muted">
                            {f.guests.map((g) => g.first_name).join(", ")}
                          </span>
                        </td>
                        <td>
                          <div className="flex flex-wrap gap-1">
                            {(Object.entries(counts) as [RsvpStatus, number][]).map(([status, n]) => (
                              <span key={status} className="flex items-center gap-1">
                                <RsvpBadge status={status} />
                                {f.guests.length > 1 && <span className="text-xs font-semibold text-muted">×{n}</span>}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="text-sm">
                          {rooms.length > 0 ? (
                            <span className="text-charcoal">{rooms.join(", ")}</span>
                          ) : needRoom > 0 ? (
                            <Badge tone="gold" dot>
                              Needs {needRoom === 1 ? "room" : `${needRoom} beds`}
                            </Badge>
                          ) : (
                            <span className="text-subtle">—</span>
                          )}
                          {rooms.length > 0 && needRoom > 0 && <span className="block text-xs text-gold-dark">+{needRoom} unallocated</span>}
                        </td>
                        <td className="text-sm whitespace-nowrap text-muted">{arrival ? formatDate(arrival, tz, "EEE d MMM, h:mm a") : "—"}</td>
                        <td className="text-sm whitespace-nowrap">
                          {f.invited_at ? <span className="text-muted">{formatDate(f.invited_at, tz, "d MMM")}</span> : <Badge>Not yet</Badge>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile cards */}
          <ul className="flex flex-col gap-3 md:hidden">
            {families.map((f) => {
              const counts = countRsvp(f.guests.map((g) => g.rsvp_status));
              const primary = f.guests[0];
              const allocated = f.guests.some((g) => one(g.room_allocations));
              return (
                <li key={f.id}>
                  <Link href={`/admin/guests/${f.id}`} className="card block p-4 active:bg-ivory">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 font-semibold">
                          {f.name}
                          {f.family_private?.is_vip && <Crown className="size-3.5 text-gold-dark" />}
                        </p>
                        <p className="truncate text-xs text-muted">
                          {f.guests.length} {f.guests.length === 1 ? "guest" : "guests"} · {SIDE_LABELS[f.side]}
                          {primary?.phone ? ` · ${formatPhone(primary.phone)}` : ""}
                        </p>
                      </div>
                      {allocated && <BedDouble className="size-4 shrink-0 text-sage-dark" aria-label="Room allocated" />}
                    </div>
                    <div className={cn("mt-3 flex flex-wrap gap-1.5")}>
                      {(Object.entries(counts) as [RsvpStatus, number][]).map(([status, n]) => (
                        <span key={status} className="flex items-center gap-1">
                          <RsvpBadge status={status} />
                          {f.guests.length > 1 && <span className="text-xs font-semibold text-muted">×{n}</span>}
                        </span>
                      ))}
                      {!f.invited_at && <Badge>Not invited</Badge>}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

function countRsvp(statuses: RsvpStatus[]) {
  const out: Partial<Record<RsvpStatus, number>> = {};
  for (const s of statuses) out[s] = (out[s] ?? 0) + 1;
  return out;
}
