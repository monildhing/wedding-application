"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { CalendarClock, PhoneOutgoing, Search } from "lucide-react";
import { Spinner } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm, Field, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { LanguageSelect } from "../calls-client";
import { previewCalls, startCalls, type CallPlanPreview } from "../actions";

const AUDIENCES = [
  { value: "rsvp_pending", label: "Awaiting RSVP" },
  { value: "not_invited", label: "Not yet invited" },
  { value: "all", label: "All families" },
  { value: "side", label: "One side" },
  { value: "event", label: "Invited to a function" },
  { value: "families", label: "Choose families" },
];

export function StartCallsForm({
  events,
  families,
  ready,
  initial,
}: {
  events: { id: string; name: string }[];
  families: { id: string; name: string }[];
  ready: boolean;
  initial: { audience?: string; familyId?: string };
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [audience, setAudience] = useState(initial.familyId ? "families" : (initial.audience ?? "rsvp_pending"));
  const [when, setWhen] = useState("now");
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<string[]>(initial.familyId ? [initial.familyId] : []);
  const [preview, setPreview] = useState<CallPlanPreview | null>(null);
  const [previewing, startPreview] = useTransition();

  const refresh = useCallback(() => {
    if (!formRef.current) return;
    const data = new FormData(formRef.current);
    startPreview(async () => {
      const r = await previewCalls(data);
      setPreview(r.ok ? (r.data ?? null) : null);
    });
  }, []);

  useEffect(() => {
    const t = setTimeout(refresh, 150);
    return () => clearTimeout(t);
  }, [audience, chosen, refresh]);

  return (
    <ActionForm action={startCalls} className="grid gap-4 lg:grid-cols-[1fr_360px]" onChange={() => setTimeout(refresh, 0)}>
      <FormRef formRef={formRef} />
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader title="1. Who should the agent call?" description="It calls each family's primary contact (or the first member with a number)." />
          <CardBody className="flex flex-col gap-4">
            <input type="hidden" name="audience" value={audience} />
            <div className="flex flex-wrap gap-2">
              {AUDIENCES.map((a) => (
                <button
                  key={a.value}
                  type="button"
                  onClick={() => setAudience(a.value)}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors",
                    audience === a.value ? "border-maroon bg-maroon text-cream" : "border-line-strong bg-white text-charcoal hover:border-gold",
                  )}
                >
                  {a.label}
                </button>
              ))}
            </div>
            {audience === "side" && (
              <Field label="Side" name="side">
                <Select name="side" defaultValue="bride" options={[{ value: "bride", label: "Bride's side" }, { value: "groom", label: "Groom's side" }, { value: "both", label: "Both" }]} />
              </Field>
            )}
            {audience === "event" && (
              <Field label="Function" name="event_id">
                <Select name="event_id" options={events.map((e) => ({ value: e.id, label: e.name }))} />
              </Field>
            )}
            {audience === "families" && (
              <div>
                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search families…"
                    className="h-10 w-full rounded-xl border border-line-strong bg-white pr-3 pl-9 text-sm outline-none focus:border-gold-dark"
                  />
                </div>
                <div className="grid max-h-64 gap-1.5 overflow-y-auto rounded-xl border border-line p-2 sm:grid-cols-2">
                  {families
                    .filter((f) => f.name.toLowerCase().includes(search.toLowerCase()) || chosen.includes(f.id))
                    .map((f) => (
                      <label key={f.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-ivory">
                        <input
                          type="checkbox"
                          name="family_ids"
                          value={f.id}
                          checked={chosen.includes(f.id)}
                          onChange={(e) => setChosen((c) => (e.target.checked ? [...c, f.id] : c.filter((x) => x !== f.id)))}
                          className="size-4 accent-maroon"
                        />
                        {f.name}
                      </label>
                    ))}
                </div>
                <p className="mt-1 text-xs text-muted">{chosen.length} selected</p>
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="2. How should it talk?" />
          <CardBody className="grid gap-4">
            <Field label="Language" name="language" hint="The agent switches to English, Hindi or Gujarati if the guest prefers.">
              <LanguageSelect />
            </Field>
            <Field
              label="Notes for the agent"
              name="agent_notes"
              hint="Anything it should know or mention, e.g. “Dinner is buffet. Shuttle buses leave the hotel at 6 pm.” It only shares facts you give it."
            >
              <Textarea name="agent_notes" rows={3} maxLength={1500} />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="3. When?" />
          <CardBody className="flex flex-col gap-4">
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                { value: "now", title: "Start now", text: "Within calling hours", icon: <PhoneOutgoing /> },
                { value: "later", title: "Schedule", text: "Families are re-checked before each call", icon: <CalendarClock /> },
              ].map((o) => (
                <label
                  key={o.value}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors",
                    when === o.value ? "border-maroon/50 bg-maroon-50 ring-1 ring-maroon/20" : "border-line-strong bg-white hover:border-gold",
                  )}
                >
                  <input type="radio" name="when" value={o.value} checked={when === o.value} onChange={() => setWhen(o.value)} className="sr-only" />
                  <span className={cn("mt-0.5 [&_svg]:size-5", when === o.value ? "text-maroon" : "text-subtle")}>{o.icon}</span>
                  <span>
                    <span className="block text-sm font-semibold">{o.title}</span>
                    <span className="block text-xs text-muted">{o.text}</span>
                  </span>
                </label>
              ))}
            </div>
            {when === "later" && (
              <Field label="Start at (wedding timezone)" name="scheduled_at">
                <Input type="datetime-local" name="scheduled_at" required />
              </Field>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="lg:sticky lg:top-6 lg:self-start">
        <Card>
          <CardHeader
            title="Summary"
            action={previewing ? <Spinner className="text-gold-dark" /> : undefined}
            description={preview ? `${preview.calls} ${preview.calls === 1 ? "call" : "calls"}` : "—"}
          />
          <CardBody className="flex flex-col gap-4">
            {preview?.sample && <p className="text-sm text-muted">First up: {preview.sample}</p>}
            {preview && preview.skipped.length > 0 && (
              <div className="rounded-xl border border-gold/40 bg-gold-50 p-3 text-sm">
                <p className="font-semibold">Skipped {preview.skipped.length}</p>
                <ul className="mt-1 max-h-40 overflow-y-auto text-xs text-muted">
                  {preview.skipped.map((s) => (
                    <li key={s.name}>
                      {s.name}: {s.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="text-xs text-muted">
              The agent says it is an AI assistant, confirms each answer before saving it, and stops calling anyone who asks it to.
            </p>
            <SubmitButton icon={<PhoneOutgoing />} disabled={!ready || !preview?.calls} pendingLabel="Starting…">
              {preview?.calls ? `Start ${preview.calls} ${preview.calls === 1 ? "call" : "calls"}` : "Start calls"}
            </SubmitButton>
          </CardBody>
        </Card>
      </div>
    </ActionForm>
  );
}

function FormRef({ formRef }: { formRef: React.RefObject<HTMLFormElement | null> }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    formRef.current = ref.current?.closest("form") ?? null;
  }, [formRef]);
  return <span ref={ref} hidden />;
}
