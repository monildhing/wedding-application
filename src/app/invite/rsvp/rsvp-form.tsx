"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Heart, HelpCircle, X } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { DIETARY_LABELS, options } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type { Dietary, RsvpStatus } from "@/lib/types";
import { submitRsvp } from "../actions";

interface MemberInput {
  id: string;
  name: string;
  ageGroup: string;
  status: RsvpStatus;
  diet: Dietary | null;
  dietNotes: string | null;
  access: string | null;
  events: { id: string; name: string; when: string; selected: boolean }[];
}

const CHOICES: { value: Exclude<RsvpStatus, "pending">; label: string; icon: typeof Check; active: string }[] = [
  { value: "attending", label: "Joyfully accepts", icon: Heart, active: "border-sage bg-sage-light text-sage-dark ring-2 ring-sage/40" },
  { value: "declined", label: "Regretfully declines", icon: X, active: "border-burgundy/50 bg-rose-light text-burgundy ring-2 ring-rose" },
  { value: "maybe", label: "Not sure yet", icon: HelpCircle, active: "border-gold bg-gold-50 text-gold-dark ring-2 ring-gold/40" },
];

export function RsvpForm({ members }: { members: MemberInput[] }) {
  const router = useRouter();
  const [statuses, setStatuses] = useState<Record<string, RsvpStatus>>(() => Object.fromEntries(members.map((m) => [m.id, m.status])));

  const setAll = (status: RsvpStatus) => setStatuses(Object.fromEntries(members.map((m) => [m.id, status])));

  return (
    <ActionForm action={submitRsvp} onSuccess={() => router.push("/invite")} className="flex flex-col gap-5">
      {members.length > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
          <span className="text-muted">Quick answer for everyone:</span>
          <button type="button" onClick={() => setAll("attending")} className="rounded-full border border-sage/40 bg-sage-light px-3 py-1.5 font-semibold text-sage-dark">
            All attending
          </button>
          <button type="button" onClick={() => setAll("declined")} className="rounded-full border border-rose bg-rose-light px-3 py-1.5 font-semibold text-burgundy">
            None of us can come
          </button>
        </div>
      )}

      {members.map((m) => {
        const status = statuses[m.id];
        return (
          <fieldset key={m.id} className="animate-fade-up rounded-3xl border border-line bg-cream p-5 shadow-[var(--shadow-card)] sm:p-6">
            <legend className="sr-only">{m.name}</legend>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-serif text-2xl font-semibold text-maroon">{m.name}</h2>
              {m.ageGroup !== "adult" && <span className="text-xs font-semibold tracking-wider text-subtle uppercase">{m.ageGroup}</span>}
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label={`Response for ${m.name}`}>
              {CHOICES.map((c) => {
                const Icon = c.icon;
                const selected = status === c.value;
                return (
                  <label
                    key={c.value}
                    className={cn(
                      "flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-[15px] font-semibold transition-all",
                      selected ? c.active : "border-line-strong bg-white text-charcoal hover:border-gold",
                    )}
                  >
                    <input
                      type="radio"
                      name={`status_${m.id}`}
                      value={c.value}
                      checked={selected}
                      onChange={() => setStatuses((s) => ({ ...s, [m.id]: c.value }))}
                      className="sr-only"
                    />
                    <span className={cn("grid size-7 place-items-center rounded-full", selected ? "bg-white/70" : "bg-ivory")}>
                      <Icon className="size-4" />
                    </span>
                    {c.label}
                  </label>
                );
              })}
            </div>

            {(status === "attending" || status === "maybe") && (
              <div className="mt-5 flex animate-fade-in flex-col gap-5">
                {m.events.length > 0 && (
                  <div>
                    <p className="text-sm font-semibold text-charcoal">Which functions will {m.name.split(" ")[0]} attend?</p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {m.events.map((e) => (
                        <label
                          key={e.id}
                          className="group flex cursor-pointer items-center gap-3 rounded-2xl border border-line-strong bg-white px-4 py-3 has-checked:border-maroon/40 has-checked:bg-maroon-50"
                        >
                          <input type="checkbox" name={`events_${m.id}`} value={e.id} defaultChecked={e.selected} className="peer sr-only" />
                          <span className="grid size-6 shrink-0 place-items-center rounded-md border border-line-strong bg-white text-transparent peer-checked:border-maroon peer-checked:bg-maroon peer-checked:text-cream">
                            <Check className="size-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-[15px] font-semibold text-charcoal">{e.name}</span>
                            <span className="block text-[13px] text-muted">{e.when}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`diet_${m.id}`} className="text-sm font-semibold text-charcoal">
                      Food preference
                    </label>
                    <select
                      id={`diet_${m.id}`}
                      name={`diet_${m.id}`}
                      defaultValue={m.diet ?? ""}
                      className="h-12 rounded-xl border border-line-strong bg-white px-3 text-[15px] outline-none focus:border-gold-dark focus:ring-3 focus:ring-gold/20"
                    >
                      <option value="">Select…</option>
                      {options(DIETARY_LABELS).map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`dietnotes_${m.id}`} className="text-sm font-semibold text-charcoal">
                      Allergies <span className="font-normal text-muted">(optional)</span>
                    </label>
                    <input
                      id={`dietnotes_${m.id}`}
                      name={`dietnotes_${m.id}`}
                      defaultValue={m.dietNotes ?? ""}
                      placeholder="e.g. peanuts"
                      className="h-12 rounded-xl border border-line-strong bg-white px-3 text-[15px] outline-none focus:border-gold-dark focus:ring-3 focus:ring-gold/20"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`access_${m.id}`} className="text-sm font-semibold text-charcoal">
                    Any assistance we should plan for? <span className="font-normal text-muted">(optional)</span>
                  </label>
                  <input
                    id={`access_${m.id}`}
                    name={`access_${m.id}`}
                    defaultValue={m.access ?? ""}
                    placeholder="e.g. wheelchair access, ground-floor room"
                    className="h-12 rounded-xl border border-line-strong bg-white px-3 text-[15px] outline-none focus:border-gold-dark focus:ring-3 focus:ring-gold/20"
                  />
                </div>
              </div>
            )}
          </fieldset>
        );
      })}

      <div className="sticky bottom-20 z-10 md:bottom-4">
        <SubmitButton size="lg" className="w-full shadow-[var(--shadow-lift)]" pendingLabel="Sending your RSVP…">
          Send RSVP
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
