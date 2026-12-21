"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { CalendarClock, Phone, Search, Send, Smartphone, Users, Zap } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm, Field, Input, Select, SubmitButton } from "@/components/ui/form";
import { Spinner } from "@/components/ui/button";
import { TEMPLATE_PURPOSE_LABELS } from "@/lib/labels";
import type { MessageTemplate } from "@/lib/types";
import { cn } from "@/lib/utils";
import { createCampaign, previewAudience, type AudiencePreview } from "../actions";

const AUDIENCES = [
  { value: "all", label: "All families" },
  { value: "not_invited", label: "Not yet invited" },
  { value: "rsvp_pending", label: "Awaiting RSVP" },
  { value: "attending", label: "Attending" },
  { value: "side", label: "One side" },
  { value: "hotel", label: "Staying at a hotel" },
  { value: "event", label: "Invited to a function" },
  { value: "families", label: "Choose families" },
];

function Choice({ name, value, checked, onChange, title, text, icon }: { name: string; value: string; checked: boolean; onChange: () => void; title: string; text?: string; icon?: React.ReactNode }) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors",
        checked ? "border-maroon/50 bg-maroon-50 ring-1 ring-maroon/20" : "border-line-strong bg-white hover:border-gold",
      )}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} className="sr-only" />
      {icon && <span className={cn("mt-0.5 [&_svg]:size-5", checked ? "text-maroon" : "text-subtle")}>{icon}</span>}
      <span>
        <span className="block text-sm font-semibold">{title}</span>
        {text && <span className="block text-xs text-muted">{text}</span>}
      </span>
    </label>
  );
}

export function ComposeForm({
  templates,
  hotels,
  events,
  families,
  apiConfigured,
  initial,
}: {
  templates: MessageTemplate[];
  hotels: { id: string; name: string }[];
  events: { id: string; name: string }[];
  families: { id: string; name: string }[];
  apiConfigured: boolean;
  initial: { templateId?: string; audience?: string; familyId?: string };
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [templateId, setTemplateId] = useState(initial.templateId ?? templates[0]?.id ?? "");
  const [audience, setAudience] = useState(initial.audience ?? (initial.familyId ? "families" : "all"));
  const [recipients, setRecipients] = useState("primary");
  const [delivery, setDelivery] = useState(apiConfigured ? "api" : "manual");
  const [when, setWhen] = useState("now");
  const [familySearch, setFamilySearch] = useState("");
  const [chosen, setChosen] = useState<string[]>(initial.familyId ? [initial.familyId] : []);
  const [preview, setPreview] = useState<AudiencePreview | null>(null);
  const [previewing, startPreview] = useTransition();

  const template = templates.find((t) => t.id === templateId);

  const refresh = useCallback(() => {
    const form = formRef.current;
    if (!form) return;
    const data = new FormData(form);
    startPreview(async () => {
      const r = await previewAudience(data);
      setPreview(r.ok ? (r.data ?? null) : null);
    });
  }, []);

  useEffect(() => {
    const t = setTimeout(refresh, 150);
    return () => clearTimeout(t);
  }, [templateId, audience, recipients, chosen, refresh]);

  return (
    <ActionForm action={createCampaign} className="grid gap-4 lg:grid-cols-[1fr_380px]" onChange={() => setTimeout(refresh, 0)}>
      <FormRefSetter formRef={formRef} />
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader title="1. Message" description="Placeholders like {{guest_name}} are filled in for each family." />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="Template" name="template_id">
              <Select
                name="template_id"
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
                options={templates.map((t) => ({ value: t.id, label: `${t.name} · ${TEMPLATE_PURPOSE_LABELS[t.purpose]}` }))}
              />
            </Field>
            <Field label="Campaign name" name="name" hint="For your records">
              <Input name="name" placeholder={template?.name ?? "Invitation"} />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="2. Who should receive it?" />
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
            {audience === "hotel" && (
              <Field label="Hotel" name="hotel_id">
                <Select name="hotel_id" options={hotels.map((h) => ({ value: h.id, label: h.name }))} />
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
                    value={familySearch}
                    onChange={(e) => setFamilySearch(e.target.value)}
                    placeholder="Search families…"
                    className="h-10 w-full rounded-xl border border-line-strong bg-white pr-3 pl-9 text-sm outline-none focus:border-gold-dark"
                  />
                </div>
                <div className="grid max-h-64 gap-1.5 overflow-y-auto rounded-xl border border-line p-2 sm:grid-cols-2">
                  {families
                    .filter((f) => f.name.toLowerCase().includes(familySearch.toLowerCase()) || chosen.includes(f.id))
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
            <div className="grid gap-2 sm:grid-cols-2">
              <Choice name="recipients" value="primary" checked={recipients === "primary"} onChange={() => setRecipients("primary")} icon={<Phone />} title="Primary contact" text="One message per family" />
              <Choice name="recipients" value="all_with_phone" checked={recipients === "all_with_phone"} onChange={() => setRecipients("all_with_phone")} icon={<Users />} title="Every member with a number" text="Each gets their own link" />
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="3. How and when?" />
          <CardBody className="flex flex-col gap-4">
            <div className="grid gap-2 sm:grid-cols-2">
              <Choice
                name="delivery"
                value="api"
                checked={delivery === "api"}
                onChange={() => apiConfigured && setDelivery("api")}
                icon={<Zap />}
                title={apiConfigured ? "Send automatically" : "Send automatically (not connected)"}
                text="Through the WhatsApp Cloud API"
              />
              <Choice name="delivery" value="manual" checked={delivery === "manual"} onChange={() => setDelivery("manual")} icon={<Smartphone />} title="Send from my phone" text="Tap each message to open WhatsApp" />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Choice name="when" value="now" checked={when === "now"} onChange={() => setWhen("now")} icon={<Send />} title="Now" />
              <Choice name="when" value="later" checked={when === "later"} onChange={() => setWhen("later")} icon={<CalendarClock />} title="Schedule" text="The audience is re-checked at send time" />
            </div>
            {when === "later" && (
              <Field label="Send at (wedding timezone)" name="scheduled_at">
                <Input type="datetime-local" name="scheduled_at" required />
              </Field>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="lg:sticky lg:top-6 lg:self-start">
        <Card>
          <CardHeader
            title="Preview"
            action={previewing ? <Spinner className="text-gold-dark" /> : undefined}
            description={preview ? `${preview.recipients} ${preview.recipients === 1 ? "message" : "messages"} to ${preview.families} ${preview.families === 1 ? "family" : "families"}` : "—"}
          />
          <CardBody className="flex flex-col gap-4">
            <div className="rounded-2xl bg-[#e9e2d6] p-3">
              <div className="ml-auto max-w-[92%] rounded-xl rounded-tr-sm bg-[#d9fdd3] px-3 py-2 text-[14px] leading-relaxed whitespace-pre-line text-[#111b21] shadow-sm">
                {preview?.sample ?? template?.body ?? "Choose a template"}
              </div>
              {preview?.sampleTo && <p className="mt-2 text-right text-[11px] text-muted">Example for {preview.sampleTo}</p>}
            </div>
            {preview && preview.withoutPhone.length > 0 && (
              <p className="rounded-xl bg-gold-50 px-3 py-2 text-xs text-charcoal">
                <b>{preview.withoutPhone.length}</b> {preview.withoutPhone.length === 1 ? "family has" : "families have"} no WhatsApp number and will be skipped:{" "}
                {preview.withoutPhone.slice(0, 5).join(", ")}
                {preview.withoutPhone.length > 5 && "…"}
              </p>
            )}
            <SubmitButton size="lg" className="w-full" icon={when === "later" ? <CalendarClock /> : <Send />} disabled={!preview?.recipients && when === "now"}>
              {when === "later" ? "Schedule" : delivery === "api" ? "Send now" : "Prepare messages"}
            </SubmitButton>
          </CardBody>
        </Card>
      </div>
    </ActionForm>
  );
}

/** Captures the enclosing <form> so the preview can read its current values. */
function FormRefSetter({ formRef }: { formRef: React.RefObject<HTMLFormElement | null> }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    formRef.current = ref.current?.form ?? null;
  }, [formRef]);
  return <input ref={ref} type="hidden" name="_" value="" />;
}
