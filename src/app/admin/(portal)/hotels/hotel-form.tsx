"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmButton, Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, SubmitButton, Textarea } from "@/components/ui/form";
import type { Hotel } from "@/lib/types";
import { deleteHotel, saveHotel } from "./actions";

export function HotelFormButton({ hotel }: { hotel?: Hotel }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {hotel ? (
        <Button variant="ghost" size="sm" icon={<Pencil />} onClick={() => setOpen(true)}>
          Edit
        </Button>
      ) : (
        <Button icon={<Plus />} onClick={() => setOpen(true)}>
          Add hotel
        </Button>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title={hotel ? `Edit ${hotel.name}` : "Add hotel"} size="lg">
        <ActionForm action={saveHotel} onSuccess={() => setOpen(false)} className="flex flex-col gap-4">
          {hotel && <input type="hidden" name="id" value={hotel.id} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Hotel name" name="name" required className="sm:col-span-2">
              <Input name="name" defaultValue={hotel?.name ?? ""} required />
            </Field>
            <Field label="Address" name="address" className="sm:col-span-2">
              <Input name="address" defaultValue={hotel?.address ?? ""} />
            </Field>
            <Field label="City" name="city">
              <Input name="city" defaultValue={hotel?.city ?? ""} />
            </Field>
            <Field label="Distance from venue" name="distance_from_venue" hint="e.g. 2 km · 6 min">
              <Input name="distance_from_venue" defaultValue={hotel?.distance_from_venue ?? ""} />
            </Field>
            <Field label="Google Maps link" name="map_url">
              <Input name="map_url" type="url" defaultValue={hotel?.map_url ?? ""} placeholder="https://maps.app.goo.gl/…" />
            </Field>
            <Field label="Website" name="website">
              <Input name="website" type="url" defaultValue={hotel?.website ?? ""} />
            </Field>
            <Field label="Front desk phone" name="phone">
              <Input name="phone" type="tel" defaultValue={hotel?.phone ?? ""} />
            </Field>
            <Field label="Email" name="email">
              <Input name="email" type="email" defaultValue={hotel?.email ?? ""} />
            </Field>
            <Field label="Check-in time" name="check_in_time">
              <Input name="check_in_time" type="time" defaultValue={hotel?.check_in_time?.slice(0, 5) ?? "14:00"} />
            </Field>
            <Field label="Check-out time" name="check_out_time">
              <Input name="check_out_time" type="time" defaultValue={hotel?.check_out_time?.slice(0, 5) ?? "11:00"} />
            </Field>
            <Field label="Our coordinator at this hotel" name="coordinator_name">
              <Input name="coordinator_name" defaultValue={hotel?.coordinator_name ?? ""} />
            </Field>
            <Field label="Coordinator mobile" name="coordinator_phone">
              <Input name="coordinator_phone" type="tel" defaultValue={hotel?.coordinator_phone ?? ""} />
            </Field>
            <Field label="Information for guests" name="guest_info" hint="Breakfast timings, Wi-Fi, parking… shown in the guest's My Stay page" className="sm:col-span-2">
              <Textarea name="guest_info" defaultValue={hotel?.guest_info ?? ""} rows={3} />
            </Field>
            <Field label="Display order" name="sort_order">
              <Input name="sort_order" type="number" min={0} defaultValue={hotel?.sort_order ?? 0} />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton>{hotel ? "Save changes" : "Add hotel"}</SubmitButton>
          </div>
        </ActionForm>
      </Dialog>
    </>
  );
}

export function DeleteHotelButton({ hotel }: { hotel: Hotel }) {
  return (
    <ConfirmButton
      variant="ghost"
      size="sm"
      icon={<Trash2 />}
      title={`Delete ${hotel.name}?`}
      description="All rooms in this hotel will be deleted too. Hotels with allocated guests cannot be deleted."
      confirmLabel="Delete hotel"
      action={() => deleteHotel(hotel.id)}
    >
      Delete
    </ConfirmButton>
  );
}
