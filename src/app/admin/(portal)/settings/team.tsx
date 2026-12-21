"use client";

import { useState, useTransition } from "react";
import { ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmButton, Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, Select, SubmitButton } from "@/components/ui/form";
import { Avatar } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import type { Admin } from "@/lib/types";
import { createAdmin, removeAdmin, setAdminRole } from "./actions";

export function Team({ admins, me, myRole, phoneDisplay }: { admins: Admin[]; me: string; myRole: Admin["role"]; phoneDisplay: Record<string, string> }) {
  const [adding, setAdding] = useState(false);
  const [pending, start] = useTransition();
  const toast = useToast();
  const isOwner = myRole === "owner";

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-sm text-muted">Organisers can see and change everything. Owners can also manage roles.</p>
        <Button icon={<UserPlus />} onClick={() => setAdding(true)}>
          Add organiser
        </Button>
      </div>
      <ul className="card divide-y divide-line">
        {admins.map((a) => (
          <li key={a.user_id} className="flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-5">
            <Avatar name={a.full_name} tone={a.role === "owner" ? "gold" : "maroon"} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {a.full_name} {a.user_id === me && <span className="text-sm font-normal text-muted">(you)</span>}
              </p>
              <p className="truncate text-sm text-muted">{[a.email, a.phone && phoneDisplay[a.phone]].filter(Boolean).join(" · ") || "—"}</p>
            </div>
            {isOwner && a.user_id !== me ? (
              <select
                aria-label={`Role for ${a.full_name}`}
                defaultValue={a.role}
                disabled={pending}
                onChange={(e) => {
                  const role = e.target.value as Admin["role"];
                  start(async () => {
                    const r = await setAdminRole(a.user_id, role);
                    if (r.ok) toast.success(r.message ?? "Updated");
                    else {
                      toast.error(r.error);
                      e.target.value = a.role;
                    }
                  });
                }}
                className="h-9 rounded-lg border border-line-strong bg-white px-2 text-sm font-semibold"
              >
                <option value="admin">Organiser</option>
                <option value="owner">Owner</option>
              </select>
            ) : (
              <Badge tone={a.role === "owner" ? "gold" : "neutral"}>{a.role === "owner" ? "Owner" : "Organiser"}</Badge>
            )}
            {a.user_id !== me && (isOwner || a.role !== "owner") && (
              <ConfirmButton
                size="icon"
                variant="ghost"
                icon={<Trash2 />}
                title={`Remove ${a.full_name}?`}
                description="They will be signed out of the organiser portal straight away. This can't be undone, but you can add them again."
                confirmLabel="Remove access"
                action={() => removeAdmin(a.user_id)}
              >
                <span className="sr-only">Remove {a.full_name}</span>
              </ConfirmButton>
            )}
          </li>
        ))}
      </ul>

      <Dialog
        open={adding}
        onClose={() => setAdding(false)}
        title="Add an organiser"
        description="They sign in at /admin/login with email and password, or with their mobile number and a one-time code."
      >
        <ActionForm action={createAdmin} onSuccess={() => setAdding(false)} resetOnSuccess className="grid gap-4">
          <Field label="Full name" name="full_name" required>
            <Input name="full_name" required autoComplete="off" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email" name="email">
              <Input name="email" type="email" autoComplete="off" />
            </Field>
            <Field label="Mobile number" name="phone" hint="For sign-in with a code">
              <Input name="phone" type="tel" inputMode="tel" placeholder="+91 98…" autoComplete="off" />
            </Field>
          </div>
          <Field label="Temporary password" name="password" hint="Needed with an email. At least 10 characters — share it privately.">
            <Input name="password" type="password" autoComplete="new-password" minLength={10} />
          </Field>
          {isOwner && (
            <Field label="Role" name="role">
              <Select
                name="role"
                defaultValue="admin"
                options={[
                  { value: "admin", label: "Organiser — full access to wedding data" },
                  { value: "owner", label: "Owner — also manages organisers' roles" },
                ]}
              />
            </Field>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <SubmitButton icon={<ShieldCheck />}>Give access</SubmitButton>
          </div>
        </ActionForm>
      </Dialog>
    </>
  );
}
