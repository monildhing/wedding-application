"use client";

import { useState, useTransition } from "react";
import { Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { TRANSFER_STATUS_LABELS, options } from "@/lib/labels";
import type { TransferStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { updateTransfer } from "../../guests/actions";

const STYLE: Record<TransferStatus, string> = {
  pending: "border-gold/60 bg-gold-50 text-gold-dark",
  arranged: "border-sage/50 bg-sage-light text-sage-dark",
  completed: "border-line-strong bg-ivory text-muted",
  not_required: "border-line-strong bg-white text-muted",
};

export function TransferControls({
  guestIds,
  kind,
  status,
  details,
  label,
}: {
  guestIds: string[];
  kind: "pickup" | "drop";
  status: TransferStatus;
  details: string | null;
  label: string;
}) {
  const [value, setValue] = useState(status);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(details ?? "");
  const [pending, start] = useTransition();
  const toast = useToast();

  const save = (patch: { status?: TransferStatus; details?: string | null }, after?: () => void) =>
    start(async () => {
      const r = await updateTransfer(guestIds, kind, patch);
      if (r.ok) {
        toast.success(kind === "pickup" ? "Pickup updated" : "Drop updated");
        after?.();
      } else {
        toast.error(r.error);
        setValue(status);
      }
    });

  return (
    <div className="flex flex-wrap items-center gap-1.5 md:justify-end">
      <select
        aria-label={`${kind} status`}
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as TransferStatus;
          setValue(next);
          save({ status: next });
        }}
        className={cn("h-8 rounded-lg border px-2 text-xs font-semibold outline-none", STYLE[value])}
      >
        {options(TRANSFER_STATUS_LABELS).map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <Button size="sm" variant="ghost" icon={<Truck />} onClick={() => setOpen(true)}>
        {details ? "Edit driver" : "Assign"}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={kind === "pickup" ? "Assign pickup" : "Assign drop"}
        description={label}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={pending}
              onClick={() =>
                save({ details: text, status: value === "pending" && text ? "arranged" : value }, () => {
                  if (value === "pending" && text) setValue("arranged");
                  setOpen(false);
                })
              }
            >
              Save
            </Button>
          </>
        }
      >
        <label htmlFor="driver" className="mb-1.5 block text-sm font-medium">
          Driver, vehicle & phone <span className="font-normal text-muted">(shown to the guest)</span>
        </label>
        <textarea
          id="driver"
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Innova GJ-18-AB-1234 · Mahesh +91 98…"
          className="w-full rounded-xl border border-line-strong bg-white px-3 py-2 text-sm outline-none focus:border-gold-dark"
        />
      </Dialog>
    </div>
  );
}
