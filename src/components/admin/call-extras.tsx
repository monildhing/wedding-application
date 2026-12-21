import { Plane, Users } from "lucide-react";
import { formatDateTime } from "@/lib/dates";
import { TRAVEL_MODE_LABELS } from "@/lib/labels";
import type { CallTravel } from "@/lib/types";

/** Headcount and travel details taken on an AI call (call page and "Try the agent"). */
export function CallHeadcountAndTravel({
  partySize,
  extraGuests,
  travel,
  tz,
}: {
  partySize: number | null | undefined;
  extraGuests: string | null | undefined;
  travel: CallTravel[] | undefined;
  tz: string;
}) {
  const journeys = travel ?? [];
  if (partySize == null && !extraGuests && !journeys.length) return null;
  return (
    <div className="flex flex-col gap-3 text-sm">
      {(partySize != null || extraGuests) && (
        <div className="flex gap-2.5 rounded-xl border border-line px-3 py-2.5">
          <Users className="mt-0.5 size-4 shrink-0 text-gold-dark" />
          <div className="flex flex-col gap-0.5">
            {partySize != null && (
              <span className="font-semibold">
                {partySize} {partySize === 1 ? "person" : "people"} coming in all
              </span>
            )}
            {extraGuests && (
              <span className="text-muted">
                Not on the family list: <span className="text-charcoal">{extraGuests}</span>. Add them to the family to plan rooms and seats.
              </span>
            )}
          </div>
        </div>
      )}
      {journeys.map((t, i) => (
        <div key={i} className="flex gap-2.5 rounded-xl border border-line px-3 py-2.5">
          <Plane className="mt-0.5 size-4 shrink-0 text-gold-dark" />
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="font-semibold">{t.names.join(", ")}</span>
            {journeyLine("Arrives", t.arrival_at, t.arrival_mode, t.arrival_carrier, t.arrival_from && `from ${t.arrival_from}`, t.arrival_point, t.needs_pickup, "pickup", tz)}
            {journeyLine("Leaves", t.departure_at, t.departure_mode, t.departure_carrier, t.departure_to && `to ${t.departure_to}`, t.departure_point, t.needs_drop, "drop", tz)}
            {t.notes && <span className="text-muted">{t.notes}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

function journeyLine(
  label: string,
  at: string | null,
  mode: CallTravel["arrival_mode"],
  carrier: string | null,
  place: string | null,
  point: string | null,
  transfer: boolean | null,
  transferName: string,
  tz: string,
) {
  const parts = [
    at && formatDateTime(at, tz),
    [mode && TRAVEL_MODE_LABELS[mode], carrier].filter(Boolean).join(" "),
    place,
    point && `at ${point}`,
    transfer === true ? `wants a ${transferName}` : transfer === false ? `no ${transferName} needed` : null,
  ].filter(Boolean);
  if (!parts.length) return null;
  return (
    <span className="text-muted">
      <span className="text-charcoal">{label}:</span> {parts.join(" · ")}
    </span>
  );
}
