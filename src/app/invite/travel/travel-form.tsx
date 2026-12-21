"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PlaneLanding, PlaneTakeoff } from "lucide-react";
import { ActionForm, Field, Input, Select, SubmitButton, Switch, Textarea } from "@/components/ui/form";
import { TRAVEL_MODE_LABELS, options } from "@/lib/labels";
import type { TravelMode } from "@/lib/types";
import { saveTravel } from "../actions";

interface Defaults {
  arrival_mode: TravelMode | null;
  arrival_at: string;
  arrival_carrier: string | null;
  arrival_from: string | null;
  arrival_point: string | null;
  needs_pickup: boolean;
  departure_mode: TravelMode | null;
  departure_at: string;
  departure_carrier: string | null;
  departure_to: string | null;
  departure_point: string | null;
  needs_drop: boolean;
  notes: string | null;
}

const CARRIER_HINT: Record<string, string> = {
  flight: "Airline & flight number, e.g. IndiGo 6E 123",
  train: "Train name & number, e.g. Shatabdi 12009",
  bus: "Operator, e.g. GSRTC Volvo",
  car: "Vehicle (optional)",
  other: "Details",
};

export function TravelForm({
  members,
  defaults,
  points,
  minDate,
  maxDate,
}: {
  members: { id: string; name: string; checked: boolean }[];
  defaults: Defaults;
  points: string[];
  minDate?: string;
  maxDate?: string;
}) {
  const router = useRouter();
  const [arrivalMode, setArrivalMode] = useState(defaults.arrival_mode ?? "");
  const [departureMode, setDepartureMode] = useState(defaults.departure_mode ?? "");

  return (
    <ActionForm action={saveTravel} onSuccess={() => router.push("/invite/stay")} className="flex flex-col gap-5">
      <datalist id="arrival-points">
        {points.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>

      <section className="rounded-3xl border border-line bg-cream p-5 shadow-[var(--shadow-card)] sm:p-6">
        <h2 className="font-serif text-2xl font-semibold text-maroon">Who is travelling?</h2>
        <p className="mt-1 text-sm text-muted">Select everyone on this journey. Add a separate journey for anyone travelling differently.</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {members.map((m) => (
            <label
              key={m.id}
              className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border border-line-strong bg-white px-4 has-checked:border-maroon/40 has-checked:bg-maroon-50"
            >
              <input type="checkbox" name="guest_ids" value={m.id} defaultChecked={m.checked} className="size-5 accent-maroon" />
              <span className="text-[15px] font-semibold">{m.name}</span>
            </label>
          ))}
        </div>
      </section>

      <section className="rounded-3xl border border-line bg-cream p-5 shadow-[var(--shadow-card)] sm:p-6">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-gold-50 text-gold-dark ring-1 ring-gold-light">
            <PlaneLanding className="size-5" />
          </span>
          <h2 className="font-serif text-2xl font-semibold text-maroon">Arrival</h2>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Travelling by" name="arrival_mode">
            <Select name="arrival_mode" placeholder="Select…" value={arrivalMode} onChange={(e) => setArrivalMode(e.target.value)} options={options(TRAVEL_MODE_LABELS)} />
          </Field>
          <Field label="Arrival date & time" name="arrival_at" hint="Local time in the wedding city">
            <Input type="datetime-local" name="arrival_at" defaultValue={defaults.arrival_at} min={minDate} max={maxDate} />
          </Field>
          <Field label={arrivalMode === "flight" ? "Flight" : arrivalMode === "train" ? "Train" : "Details"} name="arrival_carrier">
            <Input name="arrival_carrier" defaultValue={defaults.arrival_carrier ?? ""} placeholder={CARRIER_HINT[arrivalMode] ?? "Optional"} />
          </Field>
          <Field label="Travelling from" name="arrival_from">
            <Input name="arrival_from" defaultValue={defaults.arrival_from ?? ""} placeholder="City" />
          </Field>
          <Field label="Arriving at" name="arrival_point" className="sm:col-span-2">
            <Input name="arrival_point" list="arrival-points" defaultValue={defaults.arrival_point ?? ""} placeholder="Airport, station or 'by road'" />
          </Field>
        </div>
        <div className="mt-5 rounded-2xl bg-ivory p-4">
          <Switch name="needs_pickup" defaultChecked={defaults.needs_pickup} label="Please arrange a pickup" description="We'll share driver details here once arranged." />
        </div>
      </section>

      <section className="rounded-3xl border border-line bg-cream p-5 shadow-[var(--shadow-card)] sm:p-6">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-gold-50 text-gold-dark ring-1 ring-gold-light">
            <PlaneTakeoff className="size-5" />
          </span>
          <h2 className="font-serif text-2xl font-semibold text-maroon">Departure</h2>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Travelling by" name="departure_mode">
            <Select name="departure_mode" placeholder="Select…" value={departureMode} onChange={(e) => setDepartureMode(e.target.value)} options={options(TRAVEL_MODE_LABELS)} />
          </Field>
          <Field label="Departure date & time" name="departure_at">
            <Input type="datetime-local" name="departure_at" defaultValue={defaults.departure_at} min={minDate} max={maxDate} />
          </Field>
          <Field label={departureMode === "flight" ? "Flight" : departureMode === "train" ? "Train" : "Details"} name="departure_carrier">
            <Input name="departure_carrier" defaultValue={defaults.departure_carrier ?? ""} placeholder={CARRIER_HINT[departureMode] ?? "Optional"} />
          </Field>
          <Field label="Travelling to" name="departure_to">
            <Input name="departure_to" defaultValue={defaults.departure_to ?? ""} placeholder="City" />
          </Field>
          <Field label="Departing from" name="departure_point" className="sm:col-span-2">
            <Input name="departure_point" list="arrival-points" defaultValue={defaults.departure_point ?? ""} placeholder="Airport, station or 'by road'" />
          </Field>
        </div>
        <div className="mt-5 rounded-2xl bg-ivory p-4">
          <Switch name="needs_drop" defaultChecked={defaults.needs_drop} label="Please arrange a drop" />
        </div>
      </section>

      <section className="rounded-3xl border border-line bg-cream p-5 shadow-[var(--shadow-card)] sm:p-6">
        <Field label="Anything else we should know?" name="notes">
          <Textarea name="notes" defaultValue={defaults.notes ?? ""} placeholder="e.g. travelling with extra luggage, elderly parent needs assistance" />
        </Field>
      </section>

      <div className="sticky bottom-20 z-10 md:bottom-4">
        <SubmitButton size="lg" className="w-full shadow-[var(--shadow-lift)]" pendingLabel="Saving…">
          Save travel details
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
