"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { RsvpBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ActionForm, Field, Input, Select, SubmitButton, Switch } from "@/components/ui/form";
import { Avatar, DefinitionList } from "@/components/ui/misc";
import { DIETARY_LABELS, options } from "@/lib/labels";
import type { Guest } from "@/lib/types";
import { updateMember } from "../actions";

export function MemberEditor({ member, isMe, phoneDisplay }: { member: Guest; isMe: boolean; phoneDisplay: string }) {
  const [editing, setEditing] = useState(false);
  const name = [member.first_name, member.last_name].filter(Boolean).join(" ");

  return (
    <section className="animate-fade-up rounded-3xl border border-line bg-cream p-5 shadow-[var(--shadow-card)] sm:p-6">
      <div className="flex items-start gap-3.5">
        <Avatar name={name} className="size-12 text-lg" />
        <div className="min-w-0 flex-1">
          <h2 className="font-serif text-2xl leading-tight font-semibold text-maroon">
            {name} {isMe && <span className="align-middle text-xs font-sans font-semibold tracking-wider text-gold-dark uppercase">· You</span>}
          </h2>
          <div className="mt-1">
            <RsvpBadge status={member.rsvp_status} />
          </div>
        </div>
        {!editing && (
          <Button variant="ghost" size="sm" icon={<Pencil />} onClick={() => setEditing(true)}>
            Edit
          </Button>
        )}
      </div>

      {!editing ? (
        <DefinitionList
          className="mt-5"
          items={[
            { label: "Mobile", value: phoneDisplay },
            { label: "Email", value: member.email },
            { label: "Food preference", value: member.dietary_preference ? DIETARY_LABELS[member.dietary_preference] : null },
            { label: "Allergies", value: member.dietary_notes },
            { label: "Assistance", value: member.accessibility_needs },
          ]}
        />
      ) : (
        <ActionForm action={updateMember} onSuccess={() => setEditing(false)} className="mt-5 flex flex-col gap-4">
          <input type="hidden" name="id" value={member.id} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name" name="first_name" required>
              <Input name="first_name" id={`fn-${member.id}`} defaultValue={member.first_name} required autoComplete="given-name" />
            </Field>
            <Field label="Last name" name="last_name">
              <Input name="last_name" id={`ln-${member.id}`} defaultValue={member.last_name ?? ""} autoComplete="family-name" />
            </Field>
            <Field label="Mobile (WhatsApp)" name="phone" hint="Include country code if outside India">
              <Input name="phone" id={`ph-${member.id}`} type="tel" defaultValue={member.phone ?? ""} placeholder="+91 98765 43210" />
            </Field>
            <Field label="Email" name="email">
              <Input name="email" id={`em-${member.id}`} type="email" defaultValue={member.email ?? ""} />
            </Field>
            <Field label="Food preference" name="dietary_preference">
              <Select name="dietary_preference" id={`dp-${member.id}`} defaultValue={member.dietary_preference ?? ""} placeholder="Select…" options={options(DIETARY_LABELS)} />
            </Field>
            <Field label="Allergies" name="dietary_notes">
              <Input name="dietary_notes" id={`dn-${member.id}`} defaultValue={member.dietary_notes ?? ""} />
            </Field>
            <Field label="Assistance needed" name="accessibility_needs" className="sm:col-span-2">
              <Input name="accessibility_needs" id={`an-${member.id}`} defaultValue={member.accessibility_needs ?? ""} placeholder="e.g. wheelchair, ground-floor room" />
            </Field>
          </div>
          <Switch name="whatsapp_opt_in" defaultChecked={member.whatsapp_opt_in} label="Send wedding updates on WhatsApp" />
          <div className="flex gap-2">
            <SubmitButton className="flex-1 sm:flex-none">Save</SubmitButton>
            <Button variant="secondary" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </ActionForm>
      )}
    </section>
  );
}
