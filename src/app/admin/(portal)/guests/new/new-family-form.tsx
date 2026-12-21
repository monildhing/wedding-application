"use client";

import { useState } from "react";
import { Plus, Star, Trash2 } from "lucide-react";
import { FamilyFields } from "@/components/admin/family-fields";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { AGE_LABELS, options } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { createFamily } from "../actions";

interface MemberDraft {
  key: number;
  first_name: string;
  last_name: string;
  phone: string;
  email: string;
  age_group: "adult" | "child" | "infant";
  is_primary: boolean;
  needs_accommodation: boolean;
}

let nextKey = 1;
const blank = (primary = false, lastName = ""): MemberDraft => ({
  key: nextKey++,
  first_name: "",
  last_name: lastName,
  phone: "",
  email: "",
  age_group: "adult",
  is_primary: primary,
  needs_accommodation: true,
});

const cell =
  "h-10 w-full rounded-lg border border-line-strong bg-white px-3 text-sm outline-none focus:border-gold-dark focus:ring-3 focus:ring-gold/20";

export function NewFamilyForm() {
  const [members, setMembers] = useState<MemberDraft[]>(() => [blank(true)]);

  const update = (key: number, patch: Partial<MemberDraft>) =>
    setMembers((list) =>
      list.map((m) => (m.key === key ? { ...m, ...patch } : patch.is_primary ? { ...m, is_primary: false } : m)),
    );

  const payload = JSON.stringify(
    members
      .filter((m) => m.first_name.trim())
      .map(({ key: _key, ...m }) => ({ ...m, last_name: m.last_name || null, phone: m.phone || null, email: m.email || null })),
  );

  return (
    <ActionForm action={createFamily} className="flex flex-col gap-4">
      <input type="hidden" name="members" value={payload} />
      <Card>
        <CardHeader title="Family details" description="One invitation is sent per family." />
        <CardBody>
          <FamilyFields />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Members"
          description="Mark the primary contact — they receive WhatsApp messages."
          action={
            <Button variant="subtle" size="sm" icon={<Plus />} onClick={() => setMembers((l) => [...l, blank(false, l[0]?.last_name ?? "")])}>
              Add member
            </Button>
          }
        />
        <CardBody className="flex flex-col gap-3">
          {members.map((m, i) => (
            <div key={m.key} className={cn("rounded-2xl border p-3 sm:p-4", m.is_primary ? "border-gold/60 bg-gold-50/60" : "border-line bg-white")}>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wider text-subtle uppercase">Member {i + 1}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => update(m.key, { is_primary: true })}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold",
                      m.is_primary ? "bg-maroon text-cream" : "text-muted hover:bg-ivory",
                    )}
                  >
                    <Star className="size-3.5" /> {m.is_primary ? "Primary contact" : "Make primary"}
                  </button>
                  {members.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setMembers((l) => l.filter((x) => x.key !== m.key))}
                      className="rounded-lg p-1.5 text-subtle hover:bg-danger-light hover:text-danger"
                      aria-label={`Remove member ${i + 1}`}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-6">
                <input aria-label="First name" placeholder="First name *" className={cn(cell, "sm:col-span-2")} value={m.first_name} onChange={(e) => update(m.key, { first_name: e.target.value })} />
                <input aria-label="Last name" placeholder="Last name" className={cn(cell, "sm:col-span-2")} value={m.last_name} onChange={(e) => update(m.key, { last_name: e.target.value })} />
                <select aria-label="Age group" className={cn(cell, "sm:col-span-2")} value={m.age_group} onChange={(e) => update(m.key, { age_group: e.target.value as MemberDraft["age_group"] })}>
                  {options(AGE_LABELS).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <input aria-label="Mobile" type="tel" placeholder="Mobile (WhatsApp)" className={cn(cell, "sm:col-span-3")} value={m.phone} onChange={(e) => update(m.key, { phone: e.target.value })} />
                <input aria-label="Email" type="email" placeholder="Email (optional)" className={cn(cell, "sm:col-span-3")} value={m.email} onChange={(e) => update(m.key, { email: e.target.value })} />
              </div>
              <label className="mt-2 inline-flex items-center gap-2 text-sm text-muted">
                <input type="checkbox" className="size-4 accent-maroon" checked={m.needs_accommodation} onChange={(e) => update(m.key, { needs_accommodation: e.target.checked })} />
                Needs hotel accommodation
              </label>
            </div>
          ))}
        </CardBody>
      </Card>

      <div className="flex justify-end gap-2">
        <SubmitButton size="lg" pendingLabel="Saving…">
          Save family
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
