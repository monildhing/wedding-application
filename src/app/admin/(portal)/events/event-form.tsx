"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmButton, Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, Select, SubmitButton, Switch, Textarea } from "@/components/ui/form";
import { deleteEvent, saveEvent } from "./actions";

export interface EventDefaults {
  id: string;
  name: string;
  subtitle: string | null;
  description: string | null;
  starts_at: string;
  ends_at: string;
  venue_name: string | null;
  venue_address: string | null;
  map_url: string | null;
  dress_code: string | null;
  audience: "all" | "selected";
  is_published: boolean;
}

export function EventFormButton({ event, defaultVenue }: { event?: EventDefaults; defaultVenue?: { name: string | null; address: string | null; map: string | null } }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {event ? (
        <Button variant="secondary" icon={<Pencil />} onClick={() => setOpen(true)}>
          Edit
        </Button>
      ) : (
        <Button icon={<Plus />} onClick={() => setOpen(true)}>
          Add event
        </Button>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title={event ? `Edit ${event.name}` : "Add event"} description="Times are in the wedding timezone." size="lg">
        <ActionForm action={saveEvent} onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
          {event && <input type="hidden" name="id" value={event.id} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Event name" name="name" required>
              <Input name="name" defaultValue={event?.name ?? ""} required placeholder="Sangeet" />
            </Field>
            <Field label="Tagline" name="subtitle">
              <Input name="subtitle" defaultValue={event?.subtitle ?? ""} placeholder="An evening of music & dance" />
            </Field>
            <Field label="Starts" name="starts_at" required>
              <Input name="starts_at" type="datetime-local" defaultValue={event?.starts_at ?? ""} required />
            </Field>
            <Field label="Ends" name="ends_at">
              <Input name="ends_at" type="datetime-local" defaultValue={event?.ends_at ?? ""} />
            </Field>
            <Field label="Venue" name="venue_name">
              <Input name="venue_name" defaultValue={event?.venue_name ?? defaultVenue?.name ?? ""} />
            </Field>
            <Field label="Venue address" name="venue_address">
              <Input name="venue_address" defaultValue={event?.venue_address ?? defaultVenue?.address ?? ""} />
            </Field>
            <Field label="Google Maps link" name="map_url">
              <Input name="map_url" type="url" defaultValue={event?.map_url ?? defaultVenue?.map ?? ""} />
            </Field>
            <Field label="Dress code" name="dress_code">
              <Input name="dress_code" defaultValue={event?.dress_code ?? ""} placeholder="Traditional, pastel shades" />
            </Field>
            <Field label="Description" name="description" className="sm:col-span-2">
              <Textarea name="description" defaultValue={event?.description ?? ""} rows={3} />
            </Field>
            <Field label="Who is invited?" name="audience" className="sm:col-span-2">
              <Select
                name="audience"
                defaultValue={event?.audience ?? "all"}
                options={[
                  { value: "all", label: "All guests" },
                  { value: "selected", label: "Selected families only (e.g. close family functions)" },
                ]}
              />
            </Field>
          </div>
          <div className="rounded-xl bg-ivory p-4">
            <Switch name="is_published" defaultChecked={event?.is_published ?? true} label="Visible to guests" description="Hidden events stay in the admin portal only" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton>{event ? "Save changes" : "Add event"}</SubmitButton>
          </div>
        </ActionForm>
      </Dialog>
    </>
  );
}

export function DeleteEventButton({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmButton
      variant="ghost"
      size="md"
      icon={<Trash2 />}
      title={`Delete ${name}?`}
      description="All RSVPs for this event will be removed. This cannot be undone."
      confirmLabel="Delete event"
      action={() => deleteEvent(id)}
    >
      Delete
    </ConfirmButton>
  );
}
