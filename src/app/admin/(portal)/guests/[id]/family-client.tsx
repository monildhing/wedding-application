"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, Link2, MessageCircle, Pencil, Plane, Trash2, UserPlus } from "lucide-react";
import { FamilyFields, type FamilyDefaults } from "@/components/admin/family-fields";
import { Button, ExternalButton } from "@/components/ui/button";
import { ConfirmButton, Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, Select, SubmitButton, Switch, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { AGE_LABELS, DIETARY_LABELS, RSVP_LABELS, TRANSFER_STATUS_LABELS, TRAVEL_MODE_LABELS, options } from "@/lib/labels";
import type { Guest, RsvpStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  deleteFamily,
  deleteGuest,
  generateInviteLink,
  markInvited,
  revokeLinks,
  saveGuest,
  saveTravelAdmin,
  setEventRsvp,
  updateFamily,
} from "../actions";

export function EditFamilyButton({ id, defaults }: { id: string; defaults: FamilyDefaults }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" icon={<Pencil />} onClick={() => setOpen(true)}>
        Edit family
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Edit family" size="lg">
        <ActionForm action={updateFamily} onSuccess={() => setOpen(false)} className="flex flex-col gap-5">
          <input type="hidden" name="id" value={id} />
          <FamilyFields defaults={defaults} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton>Save changes</SubmitButton>
          </div>
        </ActionForm>
      </Dialog>
    </>
  );
}

export function DeleteFamilyButton({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmButton
      variant="ghost"
      size="md"
      icon={<Trash2 />}
      title={`Delete ${name}?`}
      description="This permanently removes the family, all members, their RSVPs, travel details, room allocations and invitation links."
      confirmLabel="Delete family"
      action={() => deleteFamily(id)}
    >
      Delete
    </ConfirmButton>
  );
}

export function InvitedToggle({ id, invited }: { id: string; invited: boolean }) {
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await markInvited(id, !invited);
          if (r.ok) toast.success(r.message ?? "Saved");
          else toast.error(r.error);
        })
      }
      className="text-sm font-semibold text-maroon hover:underline disabled:opacity-50"
    >
      {invited ? "Mark as not invited" : "Mark as invited"}
    </button>
  );
}

export function GuestFormButton({ familyId, guest }: { familyId: string; guest?: Guest }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {guest ? (
        <Button variant="ghost" size="sm" icon={<Pencil />} onClick={() => setOpen(true)} aria-label={`Edit ${guest.first_name}`}>
          Edit
        </Button>
      ) : (
        <Button variant="subtle" size="sm" icon={<UserPlus />} onClick={() => setOpen(true)}>
          Add member
        </Button>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title={guest ? `Edit ${guest.first_name}` : "Add family member"} size="lg">
        <ActionForm action={saveGuest} onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
          <input type="hidden" name="family_id" value={familyId} />
          {guest && <input type="hidden" name="id" value={guest.id} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name" name="first_name" required>
              <Input name="first_name" defaultValue={guest?.first_name ?? ""} required />
            </Field>
            <Field label="Last name" name="last_name">
              <Input name="last_name" defaultValue={guest?.last_name ?? ""} />
            </Field>
            <Field label="Mobile (WhatsApp)" name="phone" hint="Defaults to +91 if no country code">
              <Input name="phone" type="tel" defaultValue={guest?.phone ?? ""} placeholder="98765 43210" />
            </Field>
            <Field label="Email" name="email">
              <Input name="email" type="email" defaultValue={guest?.email ?? ""} />
            </Field>
            <Field label="Age group" name="age_group">
              <Select name="age_group" defaultValue={guest?.age_group ?? "adult"} options={options(AGE_LABELS)} />
            </Field>
            <Field label="Overall RSVP" name="rsvp_status">
              <Select name="rsvp_status" defaultValue={guest?.rsvp_status ?? "pending"} options={options(RSVP_LABELS)} />
            </Field>
            <Field label="Food preference" name="dietary_preference">
              <Select name="dietary_preference" defaultValue={guest?.dietary_preference ?? ""} placeholder="Not specified" options={options(DIETARY_LABELS)} />
            </Field>
            <Field label="Allergies" name="dietary_notes">
              <Input name="dietary_notes" defaultValue={guest?.dietary_notes ?? ""} />
            </Field>
            <Field label="Assistance / accessibility" name="accessibility_needs" className="sm:col-span-2">
              <Input name="accessibility_needs" defaultValue={guest?.accessibility_needs ?? ""} />
            </Field>
          </div>
          <div className="flex flex-col gap-3 rounded-xl bg-ivory p-4">
            <Switch name="is_primary" defaultChecked={guest?.is_primary ?? false} label="Primary contact" description="Receives the family's WhatsApp messages" />
            <Switch name="needs_accommodation" defaultChecked={guest?.needs_accommodation ?? true} label="Needs hotel accommodation" />
            <Switch name="whatsapp_opt_in" defaultChecked={guest?.whatsapp_opt_in ?? true} label="WhatsApp updates allowed" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton>{guest ? "Save changes" : "Add member"}</SubmitButton>
          </div>
        </ActionForm>
      </Dialog>
    </>
  );
}

export function RemoveGuestButton({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmButton
      variant="ghost"
      size="icon"
      icon={<Trash2 />}
      title={`Remove ${name}?`}
      description="Their RSVP, travel details, room allocation and links will also be removed."
      confirmLabel="Remove"
      action={() => deleteGuest(id)}
    >
      <span className="sr-only">Remove {name}</span>
    </ConfirmButton>
  );
}

const STATUS_STYLE: Record<RsvpStatus, string> = {
  attending: "border-sage/40 bg-sage-light text-sage-dark",
  declined: "border-rose bg-rose-light text-burgundy",
  maybe: "border-gold/50 bg-gold-50 text-gold-dark",
  pending: "border-line-strong bg-white text-muted",
};

export function EventRsvpCell({ eventId, guestId, status }: { eventId: string; guestId: string; status: RsvpStatus }) {
  const [value, setValue] = useState(status);
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <select
      aria-label="Event RSVP"
      value={value}
      disabled={pending}
      onChange={(e) => {
        const next = e.target.value as RsvpStatus;
        setValue(next);
        start(async () => {
          const r = await setEventRsvp(eventId, guestId, next);
          if (!r.ok) {
            setValue(status);
            toast.error(r.error);
          }
        });
      }}
      className={cn("h-8 rounded-lg border px-2 text-xs font-semibold outline-none disabled:opacity-60", STATUS_STYLE[value])}
    >
      {options(RSVP_LABELS).map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

interface TravelDefaults {
  arrival_mode: string | null;
  arrival_at: string;
  arrival_carrier: string | null;
  arrival_from: string | null;
  arrival_point: string | null;
  needs_pickup: boolean;
  pickup_status: string;
  pickup_details: string | null;
  departure_mode: string | null;
  departure_at: string;
  departure_carrier: string | null;
  departure_to: string | null;
  departure_point: string | null;
  needs_drop: boolean;
  drop_status: string;
  drop_details: string | null;
  notes: string | null;
}

export function TravelButton({
  guestId,
  guestName,
  defaults,
  others,
  points,
}: {
  guestId: string;
  guestName: string;
  defaults: TravelDefaults;
  others: { id: string; name: string }[];
  points: string[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="sm" icon={<Plane />} onClick={() => setOpen(true)}>
        Travel
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`Travel · ${guestName}`} description="Times are in the wedding timezone." size="xl">
        <ActionForm action={saveTravelAdmin} onSuccess={() => setOpen(false)} className="flex flex-col gap-5">
          <input type="hidden" name="guest_id" value={guestId} />
          <datalist id={`points-${guestId}`}>
            {points.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <fieldset className="flex flex-col gap-3 rounded-2xl border border-line p-4">
              <legend className="px-1 font-serif text-lg font-semibold text-maroon">Arrival</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Mode" name="arrival_mode">
                  <Select name="arrival_mode" defaultValue={defaults.arrival_mode ?? ""} placeholder="—" options={options(TRAVEL_MODE_LABELS)} />
                </Field>
                <Field label="Date & time" name="arrival_at">
                  <Input type="datetime-local" name="arrival_at" defaultValue={defaults.arrival_at} />
                </Field>
                <Field label="Flight / train" name="arrival_carrier">
                  <Input name="arrival_carrier" defaultValue={defaults.arrival_carrier ?? ""} />
                </Field>
                <Field label="From" name="arrival_from">
                  <Input name="arrival_from" defaultValue={defaults.arrival_from ?? ""} />
                </Field>
                <Field label="Arriving at" name="arrival_point" className="sm:col-span-2">
                  <Input name="arrival_point" list={`points-${guestId}`} defaultValue={defaults.arrival_point ?? ""} />
                </Field>
              </div>
              <Switch name="needs_pickup" defaultChecked={defaults.needs_pickup} label="Pickup needed" />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Pickup status" name="pickup_status">
                  <Select name="pickup_status" defaultValue={defaults.pickup_status} options={options(TRANSFER_STATUS_LABELS)} />
                </Field>
                <Field label="Driver / vehicle (shown to guest)" name="pickup_details">
                  <Input name="pickup_details" defaultValue={defaults.pickup_details ?? ""} placeholder="Innova GJ-18 · Mahesh 98…" />
                </Field>
              </div>
            </fieldset>
            <fieldset className="flex flex-col gap-3 rounded-2xl border border-line p-4">
              <legend className="px-1 font-serif text-lg font-semibold text-maroon">Departure</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Mode" name="departure_mode">
                  <Select name="departure_mode" defaultValue={defaults.departure_mode ?? ""} placeholder="—" options={options(TRAVEL_MODE_LABELS)} />
                </Field>
                <Field label="Date & time" name="departure_at">
                  <Input type="datetime-local" name="departure_at" defaultValue={defaults.departure_at} />
                </Field>
                <Field label="Flight / train" name="departure_carrier">
                  <Input name="departure_carrier" defaultValue={defaults.departure_carrier ?? ""} />
                </Field>
                <Field label="To" name="departure_to">
                  <Input name="departure_to" defaultValue={defaults.departure_to ?? ""} />
                </Field>
                <Field label="Departing from" name="departure_point" className="sm:col-span-2">
                  <Input name="departure_point" list={`points-${guestId}`} defaultValue={defaults.departure_point ?? ""} />
                </Field>
              </div>
              <Switch name="needs_drop" defaultChecked={defaults.needs_drop} label="Drop needed" />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Drop status" name="drop_status">
                  <Select name="drop_status" defaultValue={defaults.drop_status} options={options(TRANSFER_STATUS_LABELS)} />
                </Field>
                <Field label="Driver / vehicle (shown to guest)" name="drop_details">
                  <Input name="drop_details" defaultValue={defaults.drop_details ?? ""} />
                </Field>
              </div>
            </fieldset>
          </div>
          <Field label="Notes" name="notes">
            <Textarea name="notes" defaultValue={defaults.notes ?? ""} rows={2} />
          </Field>
          {others.length > 0 && (
            <div className="rounded-xl bg-ivory p-4">
              <p className="mb-2 text-sm font-semibold">Also apply to</p>
              <div className="flex flex-wrap gap-3">
                {others.map((o) => (
                  <label key={o.id} className="inline-flex items-center gap-2 text-sm">
                    <input type="checkbox" name="apply_to" value={o.id} className="size-4 accent-maroon" /> {o.name}
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton>Save travel</SubmitButton>
          </div>
        </ActionForm>
      </Dialog>
    </>
  );
}

export function InviteLinkControls({
  familyId,
  members,
  inviteText,
}: {
  familyId: string;
  members: { id: string; name: string; phone: string | null; primary: boolean }[];
  inviteText: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [guestId, setGuestId] = useState(members.find((m) => m.primary)?.id ?? members[0]?.id ?? "");
  const [link, setLink] = useState<{ url: string; expiresAt: string; phone: string | null } | null>(null);

  const create = () =>
    start(async () => {
      const r = await generateInviteLink(guestId);
      if (r.ok && r.data) {
        setLink({ ...r.data, phone: members.find((m) => m.id === guestId)?.phone ?? null });
        router.refresh();
      } else if (!r.ok) toast.error(r.error);
    });

  const message = link ? inviteText.replace("{{invite_link}}", link.url) : "";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[180px] flex-1">
          <label htmlFor="link-guest" className="mb-1 block text-xs font-semibold text-muted">
            Link signs in as
          </label>
          <select
            id="link-guest"
            value={guestId}
            onChange={(e) => setGuestId(e.target.value)}
            className="h-10 w-full rounded-xl border border-line-strong bg-white px-3 text-sm outline-none focus:border-gold-dark"
          >
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
                {m.primary ? " (primary)" : ""}
              </option>
            ))}
          </select>
        </div>
        <Button icon={<Link2 />} loading={pending} onClick={create}>
          New invitation link
        </Button>
        <ConfirmButton
          variant="ghost"
          size="md"
          title="Revoke all links?"
          description="Every invitation link for this family will stop working. Guests who are already signed in stay signed in until they sign out; they can always sign in again with their mobile number."
          confirmLabel="Revoke all"
          action={() => revokeLinks(familyId)}
          onDone={() => router.refresh()}
        >
          Revoke all
        </ConfirmButton>
      </div>

      <Dialog open={!!link} onClose={() => setLink(null)} title="Invitation link ready" description="For security this link is shown only once. Copy or send it now." size="md">
        {link && (
          <div className="flex flex-col gap-4">
            <div className="rounded-xl border border-gold/40 bg-gold-50 p-3 font-mono text-sm break-all">{link.url}</div>
            <p className="text-sm text-muted">Expires {new Date(link.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}.</p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                icon={<Copy />}
                onClick={async () => {
                  await navigator.clipboard.writeText(link.url);
                  toast.success("Link copied");
                }}
              >
                Copy link
              </Button>
              {link.phone && (
                <ExternalButton variant="whatsapp" icon={<MessageCircle />} href={`https://wa.me/${link.phone.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`}>
                  Send on WhatsApp
                </ExternalButton>
              )}
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}

export function RevokeTokenButton({ familyId, tokenId }: { familyId: string; tokenId: string }) {
  const router = useRouter();
  return (
    <ConfirmButton
      variant="ghost"
      size="sm"
      title="Revoke this link?"
      description="Anyone using this link will no longer be able to open the invitation."
      confirmLabel="Revoke"
      action={() => revokeLinks(familyId, tokenId)}
      onDone={() => router.refresh()}
    >
      Revoke
    </ConfirmButton>
  );
}

