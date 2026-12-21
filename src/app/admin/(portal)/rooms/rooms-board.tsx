"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { BedDouble, Plus, Search, Sparkles, Trash2, UserMinus, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmButton, Dialog } from "@/components/ui/dialog";
import { ActionForm, Field, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { ROOM_STATUS_LABELS, options } from "@/lib/labels";
import type { RoomStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { addRooms, allocateGuests, deleteRoom, saveRoom, unallocate } from "./actions";

export interface BoardRoom {
  id: string;
  room_number: string;
  room_type: string | null;
  floor: string | null;
  capacity: number;
  status: RoomStatus;
  notes: string | null;
  occupants: { allocationId: string; guestId: string; name: string; familyId: string; familyName: string; dates: string }[];
}

export interface WaitingFamily {
  id: string;
  name: string;
  members: { id: string; name: string }[];
  checkIn: string;
  checkOut: string;
  note?: string;
}

type Filter = "all" | "free" | "full" | "held";

export function RoomsBoard({
  hotelId,
  hotelName,
  rooms,
  waiting,
  initialFamilyId,
}: {
  hotelId: string;
  hotelName: string;
  rooms: BoardRoom[];
  waiting: WaitingFamily[];
  initialFamilyId?: string;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [roomId, setRoomId] = useState<string | null>(null);
  const [allocating, setAllocating] = useState<{ familyId?: string; roomId?: string } | null>(
    initialFamilyId && waiting.some((w) => w.id === initialFamilyId) ? { familyId: initialFamilyId } : null,
  );
  const [adding, setAdding] = useState(false);

  const visible = useMemo(
    () =>
      rooms.filter((r) => {
        const used = r.occupants.length;
        if (filter === "free" && (used >= r.capacity || r.status === "maintenance")) return false;
        if (filter === "full" && used < r.capacity) return false;
        if (filter === "held" && r.status === "available") return false;
        if (query) {
          const q = query.toLowerCase();
          return r.room_number.toLowerCase().includes(q) || r.occupants.some((o) => `${o.name} ${o.familyName}`.toLowerCase().includes(q));
        }
        return true;
      }),
    [rooms, filter, query],
  );

  const current = rooms.find((r) => r.id === roomId) ?? null;
  const counts = {
    all: rooms.length,
    free: rooms.filter((r) => r.occupants.length < r.capacity && r.status !== "maintenance").length,
    full: rooms.filter((r) => r.occupants.length >= r.capacity).length,
    held: rooms.filter((r) => r.status !== "available").length,
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
      <div className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-line bg-cream p-1">
            {(["all", "free", "full", "held"] as Filter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-sm font-semibold capitalize transition-colors",
                  filter === f ? "bg-maroon text-cream" : "text-muted hover:text-charcoal",
                )}
              >
                {f === "free" ? "Has space" : f === "held" ? "Held / unavailable" : f} <span className="opacity-70">{counts[f]}</span>
              </button>
            ))}
          </div>
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Room or guest…"
              aria-label="Search rooms"
              className="h-10 w-full rounded-xl border border-line-strong bg-white pr-3 pl-9 text-sm outline-none focus:border-gold-dark"
            />
          </div>
          <Button variant="secondary" icon={<Plus />} onClick={() => setAdding(true)}>
            Add rooms
          </Button>
        </div>

        {rooms.length === 0 ? (
          <div className="card">
            <EmptyState
              icon={<BedDouble />}
              title={`No rooms in ${hotelName} yet`}
              description="Add your room block — you can add a whole range like 101-125 at once."
              action={<Button onClick={() => setAdding(true)}>Add rooms</Button>}
            />
          </div>
        ) : visible.length === 0 ? (
          <p className="card px-6 py-10 text-center text-muted">No rooms match this filter.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
            {visible.map((r) => {
              const used = r.occupants.length;
              const full = used >= r.capacity;
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => setRoomId(r.id)}
                    className={cn(
                      "flex h-full w-full flex-col rounded-2xl border bg-cream p-3.5 text-left shadow-[var(--shadow-card)] transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)]",
                      r.status === "maintenance" ? "border-dashed border-line-strong opacity-70" : full ? "border-sage/50" : used > 0 ? "border-gold/50" : "border-line",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-serif text-2xl leading-none font-semibold text-maroon">{r.room_number}</span>
                      <span className="flex gap-0.5 pt-1" aria-label={`${used} of ${r.capacity} beds used`}>
                        {Array.from({ length: r.capacity }).map((_, i) => (
                          <span key={i} className={cn("size-2 rounded-full", i < used ? "bg-maroon" : "bg-line-strong")} />
                        ))}
                      </span>
                    </div>
                    <span className="mt-1 text-xs text-muted">{[r.room_type, r.floor && `Floor ${r.floor}`].filter(Boolean).join(" · ") || "Room"}</span>
                    <span className="mt-2 flex-1 text-[13px] leading-snug text-charcoal">
                      {used ? (
                        <>
                          <span className="block truncate font-semibold">{r.occupants[0]!.familyName}</span>
                          <span className="block truncate text-muted">{r.occupants.map((o) => o.name.split(" ")[0]).join(", ")}</span>
                        </>
                      ) : (
                        <span className="text-subtle">Empty</span>
                      )}
                    </span>
                    {r.status !== "available" && (
                      <Badge tone={r.status === "maintenance" ? "danger" : "info"} className="mt-2 self-start">
                        {ROOM_STATUS_LABELS[r.status]}
                      </Badge>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Awaiting rooms ---------------------------------------------------- */}
      <aside className="card h-fit xl:sticky xl:top-6">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <h2 className="font-serif text-xl font-semibold text-maroon">Awaiting rooms</h2>
            <p className="text-sm text-muted">
              {waiting.reduce((n, w) => n + w.members.length, 0)} guests in {waiting.length} families
            </p>
          </div>
          <Users className="size-5 text-gold-dark" />
        </div>
        {waiting.length === 0 ? (
          <p className="px-5 py-8 text-center font-serif text-lg text-sage-dark italic">Everyone has a room 🎉</p>
        ) : (
          <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto">
            {waiting.map((w) => (
              <li key={w.id} className={cn("flex items-center justify-between gap-3 px-5 py-3", initialFamilyId === w.id && "bg-gold-50")}>
                <div className="min-w-0">
                  <Link href={`/admin/guests/${w.id}`} className="block truncate font-semibold hover:text-maroon">
                    {w.name}
                  </Link>
                  <p className="truncate text-xs text-muted">
                    {w.members.length} · {w.members.map((m) => m.name.split(" ")[0]).join(", ")}
                  </p>
                  {w.note && <p className="truncate text-xs text-burgundy">{w.note}</p>}
                </div>
                <Button size="sm" variant="subtle" onClick={() => setAllocating({ familyId: w.id })}>
                  Allocate
                </Button>
              </li>
            ))}
          </ul>
        )}
      </aside>

      {current && (
        <RoomDialog
          room={current}
          onClose={() => setRoomId(null)}
          onAddGuests={() => {
            setRoomId(null);
            setAllocating({ roomId: current.id });
          }}
          canAdd={waiting.length > 0}
        />
      )}

      {allocating && (
        <AllocateDialog
          rooms={rooms}
          waiting={waiting}
          initialFamilyId={allocating.familyId}
          initialRoomId={allocating.roomId}
          hotelName={hotelName}
          onClose={() => setAllocating(null)}
        />
      )}

      <Dialog open={adding} onClose={() => setAdding(false)} title={`Add rooms · ${hotelName}`} description="Ranges like 101-125 create every room in between." size="md">
        <ActionForm action={addRooms} onSuccess={() => setAdding(false)} className="flex flex-col gap-4">
          <input type="hidden" name="hotel_id" value={hotelId} />
          <Field label="Room numbers" name="numbers" required hint="e.g. 101-125, 201-225, Villa1">
            <Input name="numbers" required placeholder="101-125" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Room type" name="room_type">
              <Input name="room_type" placeholder="Deluxe" />
            </Field>
            <Field label="Floor" name="floor">
              <Input name="floor" />
            </Field>
            <Field label="Beds / capacity" name="capacity">
              <Input name="capacity" type="number" min={1} max={12} defaultValue={2} />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <SubmitButton>Add rooms</SubmitButton>
          </div>
        </ActionForm>
      </Dialog>
    </div>
  );
}

function RoomDialog({ room, onClose, onAddGuests, canAdd }: { room: BoardRoom; onClose: () => void; onAddGuests: () => void; canAdd: boolean }) {
  const [pending, start] = useTransition();
  const toast = useToast();
  const free = room.capacity - room.occupants.length;
  return (
    <Dialog open onClose={onClose} title={`Room ${room.room_number}`} description={`${room.occupants.length} of ${room.capacity} beds used`} size="lg">
      <div className="flex flex-col gap-6">
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-semibold">Guests</h3>
            {free > 0 && room.status !== "maintenance" && canAdd && (
              <Button size="sm" variant="subtle" icon={<Plus />} onClick={onAddGuests}>
                Add guests
              </Button>
            )}
          </div>
          {room.occupants.length === 0 ? (
            <p className="rounded-xl bg-ivory px-4 py-3 text-sm text-muted">This room is empty.</p>
          ) : (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {room.occupants.map((o) => (
                <li key={o.allocationId} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="font-medium">{o.name}</p>
                    <p className="text-xs text-muted">
                      <Link href={`/admin/guests/${o.familyId}`} className="hover:text-maroon">
                        {o.familyName}
                      </Link>
                      {o.dates && ` · ${o.dates}`}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<UserMinus />}
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        const r = await unallocate(o.allocationId);
                        if (r.ok) toast.success(r.message ?? "Removed");
                        else toast.error(r.error);
                      })
                    }
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3 className="mb-3 font-semibold">Room details</h3>
          <ActionForm action={saveRoom} className="flex flex-col gap-4">
            <input type="hidden" name="id" value={room.id} />
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="Number" name="room_number">
                <Input name="room_number" defaultValue={room.room_number} required />
              </Field>
              <Field label="Type" name="room_type">
                <Input name="room_type" defaultValue={room.room_type ?? ""} />
              </Field>
              <Field label="Floor" name="floor">
                <Input name="floor" defaultValue={room.floor ?? ""} />
              </Field>
              <Field label="Beds" name="capacity">
                <Input name="capacity" type="number" min={1} max={12} defaultValue={room.capacity} />
              </Field>
              <Field label="Status" name="status" className="sm:col-span-2">
                <Select name="status" defaultValue={room.status} options={options(ROOM_STATUS_LABELS)} />
              </Field>
              <Field label="Notes" name="notes" className="sm:col-span-4">
                <Textarea name="notes" rows={2} defaultValue={room.notes ?? ""} placeholder="Extra bed, connecting room…" />
              </Field>
            </div>
            <div className="flex items-center justify-between gap-2">
              <ConfirmButton
                variant="ghost"
                icon={<Trash2 />}
                title={`Delete room ${room.room_number}?`}
                description="Rooms with guests in them cannot be deleted."
                confirmLabel="Delete room"
                action={() => deleteRoom(room.id)}
                onDone={onClose}
              >
                Delete room
              </ConfirmButton>
              <SubmitButton>Save room</SubmitButton>
            </div>
          </ActionForm>
        </section>
      </div>
    </Dialog>
  );
}

function AllocateDialog({
  rooms,
  waiting,
  initialFamilyId,
  initialRoomId,
  hotelName,
  onClose,
}: {
  rooms: BoardRoom[];
  waiting: WaitingFamily[];
  initialFamilyId?: string;
  initialRoomId?: string;
  hotelName: string;
  onClose: () => void;
}) {
  const [familyId, setFamilyId] = useState(initialFamilyId ?? waiting[0]?.id ?? "");
  const family = waiting.find((w) => w.id === familyId);
  const [selected, setSelected] = useState<string[]>(family?.members.map((m) => m.id) ?? []);

  const freeRooms = rooms
    .filter((r) => r.status !== "maintenance" && r.occupants.length < r.capacity)
    .map((r) => ({ ...r, free: r.capacity - r.occupants.length }));
  // Best fit: the smallest room that fits everyone selected, empty rooms first.
  const suggested = [...freeRooms]
    .filter((r) => r.free >= selected.length)
    .sort((a, b) => a.free - b.free || a.occupants.length - b.occupants.length || a.room_number.localeCompare(b.room_number, undefined, { numeric: true }))[0];
  const [roomId, setRoomId] = useState(initialRoomId ?? "");
  const effectiveRoom = roomId || suggested?.id || "";

  return (
    <Dialog open onClose={onClose} title="Allocate a room" description={hotelName} size="lg">
      {waiting.length === 0 ? (
        <p className="text-muted">Everyone who needs a room already has one.</p>
      ) : (
        <ActionForm action={allocateGuests} onSuccess={onClose} className="flex flex-col gap-5">
          <Field label="Family" name="family">
            <Select
              name="family"
              value={familyId}
              onChange={(e) => {
                setFamilyId(e.target.value);
                setSelected(waiting.find((w) => w.id === e.target.value)?.members.map((m) => m.id) ?? []);
              }}
              options={waiting.map((w) => ({ value: w.id, label: `${w.name} (${w.members.length})` }))}
            />
          </Field>

          {family && (
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Guests for this room</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {family.members.map((m) => (
                  <label key={m.id} className="flex items-center gap-2.5 rounded-xl border border-line-strong bg-white px-3 py-2.5 text-sm has-checked:border-maroon/40 has-checked:bg-maroon-50">
                    <input
                      type="checkbox"
                      name="guest_ids"
                      value={m.id}
                      checked={selected.includes(m.id)}
                      onChange={(e) => setSelected((s) => (e.target.checked ? [...s, m.id] : s.filter((x) => x !== m.id)))}
                      className="size-4 accent-maroon"
                    />
                    {m.name}
                  </label>
                ))}
              </div>
              {family.note && <p className="mt-2 text-sm text-burgundy">{family.note}</p>}
            </fieldset>
          )}

          <Field
            label="Room"
            name="room_id"
            hint={
              suggested && !roomId ? (
                <span className="inline-flex items-center gap-1 text-gold-dark">
                  <Sparkles className="size-3.5" /> Suggested room {suggested.room_number} fits {selected.length} {selected.length === 1 ? "guest" : "guests"}
                </span>
              ) : undefined
            }
          >
            <Select
              name="room_id"
              value={effectiveRoom}
              onChange={(e) => setRoomId(e.target.value)}
              placeholder="Choose a room…"
              options={freeRooms.map((r) => ({
                value: r.id,
                label: `${r.room_number}${r.room_type ? ` · ${r.room_type}` : ""} — ${r.free} of ${r.capacity} free${r.occupants.length ? ` (with ${r.occupants[0]!.familyName})` : ""}`,
              }))}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Check-in" name="check_in">
              <Input type="date" name="check_in" defaultValue={family?.checkIn} key={`in-${familyId}`} />
            </Field>
            <Field label="Check-out" name="check_out">
              <Input type="date" name="check_out" defaultValue={family?.checkOut} key={`out-${familyId}`} />
            </Field>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <SubmitButton disabled={!effectiveRoom || selected.length === 0}>Allocate</SubmitButton>
          </div>
        </ActionForm>
      )}
    </Dialog>
  );
}
