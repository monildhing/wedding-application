"use client";

import { useState, useTransition } from "react";
import { useToast } from "@/components/ui/toast";
import { setFamilyInvited } from "../actions";

export function FamilyInviteToggle({ eventId, familyId, invited, label, sub }: { eventId: string; familyId: string; invited: boolean; label: string; sub: string }) {
  const [checked, setChecked] = useState(invited);
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-white px-3 py-2.5 has-checked:border-maroon/40 has-checked:bg-maroon-50">
      <input
        type="checkbox"
        checked={checked}
        disabled={pending}
        className="size-4 accent-maroon"
        onChange={(e) => {
          const next = e.target.checked;
          setChecked(next);
          start(async () => {
            const r = await setFamilyInvited(eventId, familyId, next);
            if (!r.ok) {
              setChecked(!next);
              toast.error(r.error);
            }
          });
        }}
      />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold">{label}</span>
        <span className="block truncate text-xs text-muted">{sub}</span>
      </span>
    </label>
  );
}
