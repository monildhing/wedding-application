"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmButton, Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, Select, SubmitButton, Switch, Textarea } from "@/components/ui/form";
import { CONTACT_CATEGORY_LABELS, options } from "@/lib/labels";
import type { Contact } from "@/lib/types";
import { deleteContact, saveContact } from "./actions";

export function ContactFormButton({
  contact,
  hotels,
  events,
}: {
  contact?: Contact;
  hotels: { id: string; name: string }[];
  events: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {contact ? (
        <Button variant="ghost" size="sm" icon={<Pencil />} onClick={() => setOpen(true)} aria-label={`Edit ${contact.name}`}>
          Edit
        </Button>
      ) : (
        <Button icon={<Plus />} onClick={() => setOpen(true)}>
          Add contact
        </Button>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title={contact ? `Edit ${contact.name}` : "Add contact"} size="lg">
        <ActionForm action={saveContact} onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
          {contact && <input type="hidden" name="id" value={contact.id} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" name="name" required>
              <Input name="name" defaultValue={contact?.name ?? ""} required />
            </Field>
            <Field label="Category" name="category">
              <Select name="category" defaultValue={contact?.category ?? "coordination"} options={options(CONTACT_CATEGORY_LABELS)} />
            </Field>
            <Field label="Role shown to guests" name="role" className="sm:col-span-2">
              <Input name="role" defaultValue={contact?.role ?? ""} placeholder="Groom's cousin · Transport coordination" />
            </Field>
            <Field label="Phone" name="phone" hint="Mobile with country code, or a short code like 108">
              <Input name="phone" type="tel" defaultValue={contact?.phone ?? ""} />
            </Field>
            <Field label="Email" name="email">
              <Input name="email" type="email" defaultValue={contact?.email ?? ""} />
            </Field>
            <Field label="Available" name="available_hours">
              <Input name="available_hours" defaultValue={contact?.available_hours ?? ""} placeholder="7 am – 11 pm" />
            </Field>
            <Field label="Display order" name="sort_order">
              <Input name="sort_order" type="number" min={0} defaultValue={contact?.sort_order ?? 0} />
            </Field>
            <Field label="Only for guests staying at" name="hotel_id" hint="Leave empty to show to everyone">
              <Select name="hotel_id" defaultValue={contact?.hotel_id ?? ""} placeholder="All guests" options={hotels.map((h) => ({ value: h.id, label: h.name }))} />
            </Field>
            <Field label="Only for guests invited to" name="event_id">
              <Select name="event_id" defaultValue={contact?.event_id ?? ""} placeholder="All guests" options={events.map((e) => ({ value: e.id, label: e.name }))} />
            </Field>
            <Field label="Internal notes" name="notes" className="sm:col-span-2">
              <Textarea name="notes" defaultValue={contact?.notes ?? ""} rows={2} />
            </Field>
          </div>
          <div className="flex flex-col gap-3 rounded-xl bg-ivory p-4">
            <Switch name="visible_to_guests" defaultChecked={contact?.visible_to_guests ?? true} label="Show to guests" />
            <Switch name="is_emergency" defaultChecked={contact?.is_emergency ?? false} label="Emergency contact" description="Pinned at the top of the guest Contacts page" />
            <Switch name="has_whatsapp" defaultChecked={contact?.has_whatsapp ?? true} label="Reachable on WhatsApp" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton>{contact ? "Save changes" : "Add contact"}</SubmitButton>
          </div>
        </ActionForm>
      </Dialog>
    </>
  );
}

export function DeleteContactButton({ contact }: { contact: Contact }) {
  return (
    <ConfirmButton variant="ghost" size="icon" icon={<Trash2 />} title={`Delete ${contact.name}?`} confirmLabel="Delete" action={() => deleteContact(contact.id)}>
      <span className="sr-only">Delete {contact.name}</span>
    </ConfirmButton>
  );
}
