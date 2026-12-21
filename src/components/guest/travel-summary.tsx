import { PlaneLanding, PlaneTakeoff } from "lucide-react";
import { TransferBadge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/dates";
import { TRAVEL_MODE_LABELS } from "@/lib/labels";
import type { Guest, TravelDetails } from "@/lib/types";

/** Groups family members who share an identical itinerary. */
export function groupItineraries(members: Guest[], travel: TravelDetails[]) {
  const groups = new Map<string, { travel: TravelDetails; names: string[] }>();
  for (const t of travel) {
    if (!t.arrival_at && !t.departure_at) continue;
    const key = [t.arrival_mode, t.arrival_at, t.arrival_carrier, t.arrival_point, t.departure_mode, t.departure_at, t.departure_carrier, t.departure_point, t.pickup_status, t.drop_status].join("|");
    const name = members.find((m) => m.id === t.guest_id)?.first_name ?? "Guest";
    if (!groups.has(key)) groups.set(key, { travel: t, names: [] });
    groups.get(key)!.names.push(name);
  }
  return [...groups.values()];
}

export function TravelSummary({ members, travel, tz }: { members: Guest[]; travel: TravelDetails[]; tz: string }) {
  const groups = groupItineraries(members, travel);
  return (
    <div className="flex flex-col gap-4">
      {groups.map(({ travel: t, names }) => (
        <div key={t.guest_id} className="rounded-2xl border border-line bg-white p-4">
          <p className="text-sm font-semibold text-charcoal">{names.join(", ")}</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {t.arrival_at && (
              <div className="flex gap-3">
                <PlaneLanding className="mt-0.5 size-5 shrink-0 text-gold-dark" />
                <div className="min-w-0 text-[15px]">
                  <p className="font-semibold text-maroon">Arriving {formatDateTime(t.arrival_at, tz)}</p>
                  <p className="text-muted">
                    {[t.arrival_mode && TRAVEL_MODE_LABELS[t.arrival_mode], t.arrival_carrier, t.arrival_point].filter(Boolean).join(" · ")}
                  </p>
                  {t.needs_pickup && (
                    <div className="mt-2 flex flex-col items-start gap-1">
                      <span className="flex items-center gap-2 text-sm">
                        Pickup <TransferBadge status={t.pickup_status} />
                      </span>
                      {t.pickup_details && <p className="text-sm text-charcoal">{t.pickup_details}</p>}
                    </div>
                  )}
                </div>
              </div>
            )}
            {t.departure_at && (
              <div className="flex gap-3">
                <PlaneTakeoff className="mt-0.5 size-5 shrink-0 text-gold-dark" />
                <div className="min-w-0 text-[15px]">
                  <p className="font-semibold text-maroon">Leaving {formatDateTime(t.departure_at, tz)}</p>
                  <p className="text-muted">
                    {[t.departure_mode && TRAVEL_MODE_LABELS[t.departure_mode], t.departure_carrier, t.departure_point].filter(Boolean).join(" · ")}
                  </p>
                  {t.needs_drop && (
                    <div className="mt-2 flex flex-col items-start gap-1">
                      <span className="flex items-center gap-2 text-sm">
                        Drop <TransferBadge status={t.drop_status} />
                      </span>
                      {t.drop_details && <p className="text-sm text-charcoal">{t.drop_details}</p>}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
