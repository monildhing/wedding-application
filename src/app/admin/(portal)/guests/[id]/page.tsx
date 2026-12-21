import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BedDouble, CalendarHeart, Crown, KeyRound, MessageCircle, Phone, PhoneOutgoing, Plane, Send, Star, Users } from "lucide-react";
import { Badge, CallOutcomeBadge, CallStatusBadge, MessageStatusBadge, RsvpBadge, TransferBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Avatar, DefinitionList, EmptyState, PageHeader } from "@/components/ui/misc";
import { getSettings, requireAdmin } from "@/lib/auth";
import { formatDate, formatDateTime, relativeTime, requestTime, toDateTimeLocal } from "@/lib/dates";
import { NO_CALL_TAGS } from "@/lib/calls/service";
import { db, noId } from "@/lib/db";
import { env } from "@/lib/env";
import { AGE_LABELS, DIETARY_LABELS, SIDE_LABELS, TRAVEL_MODE_LABELS } from "@/lib/labels";
import { buildVariables, displayBody, renderTemplate } from "@/lib/messaging";
import { formatPhone } from "@/lib/phone";
import type { Guest, TravelDetails } from "@/lib/types";
import { fullName } from "@/lib/utils";
import {
  DeleteFamilyButton,
  EditFamilyButton,
  EventRsvpCell,
  GuestFormButton,
  InvitedToggle,
  InviteLinkControls,
  RemoveGuestButton,
  RevokeTokenButton,
  TravelButton,
} from "./family-client";
import { CallFamilyButton } from "../../calls/calls-client";

export const metadata: Metadata = { title: "Family" };

type MemberRow = Guest & {
  room_allocations: {
    id: string;
    check_in: string | null;
    check_out: string | null;
    rooms: { room_number: string; room_type: string | null; hotels: { id: string; name: string; address: string | null; check_in_time: string } | null } | null;
  } | null;
  travel_details: TravelDetails | null;
};

export default async function FamilyPage({ params, searchParams }: PageProps<"/admin/guests/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  await requireAdmin();
  const d = await db();

  const f = await d.families.findOne({ _id: id }, noId);
  if (!f) notFound();

  const [settings, priv, guests, events, messages, template, calls] = await Promise.all([
    getSettings(),
    d.familyPrivate.findOne({ _id: id }, { projection: { _id: 0, updated_at: 0 } }),
    d.guests.find({ family_id: id }, noId).sort({ is_primary: -1, sort_order: 1 }).toArray(),
    d.events.find({}, noId).sort({ starts_at: 1 }).toArray(),
    d.messages.find({ family_id: id }, { projection: { _id: 0, claim_id: 0, created_by: 0 } }).sort({ created_at: -1 }).limit(20).toArray(),
    d.templates.findOne({ purpose: "invitation", is_active: true }, { ...noId, sort: { created_at: 1 } }),
    d.calls
      .find({ family_id: id, channel: "twilio", dry_run: false }, { projection: { _id: 0, id: 1, status: 1, outcome: 1, created_at: 1, ended_at: 1, responses: 1 } })
      .sort({ created_at: -1 })
      .limit(10)
      .toArray(),
  ]);
  const tz = settings.timezone;
  const memberIds = guests.map((m) => m.id);

  const [eventGuests, tokens, allocations, travel] = await Promise.all([
    d.eventGuests.find({ guest_id: { $in: memberIds } }, noId).toArray(),
    d.accessTokens
      .find({ guest_id: { $in: memberIds } }, { projection: { _id: 0, token_hash: 0, created_by: 0 } })
      .sort({ created_at: -1 })
      .limit(10)
      .toArray(),
    d.allocations.find({ guest_id: { $in: memberIds } }, { projection: { _id: 0, id: 1, guest_id: 1, room_id: 1, check_in: 1, check_out: 1 } }).toArray(),
    d.travel.find({ guest_id: { $in: memberIds } }, { projection: { _id: 0, updated_by: 0 } }).toArray(),
  ]);
  const rooms = await d.rooms.find({ _id: { $in: allocations.map((a) => a.room_id) } }, { projection: { _id: 0, id: 1, room_number: 1, room_type: 1, hotel_id: 1 } }).toArray();
  const hotels = await d.hotels
    .find({ _id: { $in: rooms.map((r) => r.hotel_id) } }, { projection: { _id: 0, id: 1, name: 1, address: 1, check_in_time: 1 } })
    .toArray();
  const roomById = new Map(rooms.map((r) => [r.id, { room_number: r.room_number, room_type: r.room_type, hotels: hotels.find((h) => h.id === r.hotel_id) ?? null }]));
  const allocationByGuest = new Map(
    allocations.map((a) => [a.guest_id, { id: a.id, check_in: a.check_in, check_out: a.check_out, rooms: roomById.get(a.room_id) ?? null }]),
  );
  const travelByGuest = new Map(travel.map((t) => [t.guest_id, t]));
  const members: MemberRow[] = guests.map((m) => ({
    ...m,
    room_allocations: allocationByGuest.get(m.id) ?? null,
    travel_details: travelByGuest.get(m.id) ?? null,
  }));
  const familyEvents = events.filter((e) => eventGuests.some((eg) => eg.event_id === e.id));

  const primary = members.find((m) => m.is_primary) ?? members[0];
  const inviteText =
    template && primary ? renderTemplate(template.body, buildVariables(settings, { ...f, guests: members }, primary)) : "{{invite_link}}";

  const nameOf = (gid: string) => members.find((m) => m.id === gid)?.first_name ?? "—";
  const noCallTag = priv?.tags?.find((t) => NO_CALL_TAGS.includes(t));
  const callBlocked = !env.calls.configured
    ? "Connect Twilio and a Claude API key first: see AI RSVP Calls."
    : !settings.rsvp_open
      ? "RSVPs are closed in Wedding Settings."
      : !members.some((m) => m.phone)
        ? "Add a phone number for a member first."
        : noCallTag
          ? `This family is tagged “${noCallTag}”. Remove the tag (Edit family) to call them again.`
          : undefined;
  const now = requestTime();

  return (
    <>
      {sp.created && (
        <div className="mb-4 rounded-2xl border border-sage/40 bg-sage-light px-4 py-3 text-sm text-sage-dark">
          Family added. Next: allocate rooms or send their invitation.
        </div>
      )}
      <PageHeader
        back={{ href: "/admin/guests", label: "Guests & Families" }}
        eyebrow={[SIDE_LABELS[f.side], f.relationship, f.city].filter(Boolean).join(" · ")}
        title={
          <span className="flex items-center gap-2">
            {f.name}
            {priv?.is_vip && <Crown className="size-6 text-gold-dark" aria-label="VIP" />}
          </span>
        }
        description={f.salutation ?? undefined}
        actions={
          <>
            <EditFamilyButton
              id={f.id}
              defaults={{
                name: f.name,
                salutation: f.salutation,
                side: f.side,
                relationship: f.relationship,
                city: f.city,
                is_vip: priv?.is_vip,
                tags: priv?.tags,
                internal_notes: priv?.internal_notes,
              }}
            />
            <CallFamilyButton familyId={f.id} familyName={f.name} disabledReason={callBlocked} />
            <ButtonLink href={`/admin/messages/new?family=${f.id}`} icon={<Send />}>
              Message
            </ButtonLink>
            <DeleteFamilyButton id={f.id} name={f.name} />
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="flex flex-col gap-4 xl:col-span-2">
          {/* Members ----------------------------------------------------------- */}
          <Card>
            <CardHeader title="Members" description={`${members.length} ${members.length === 1 ? "guest" : "guests"}`} icon={<Users />} action={<GuestFormButton familyId={f.id} />} />
            <CardBody className="flex flex-col divide-y divide-line p-0 sm:p-0">
              {members.map((m) => {
                const alloc = m.room_allocations;
                const t = m.travel_details;
                return (
                  <div key={m.id} className="flex flex-col gap-3 px-5 py-4 sm:px-6">
                    <div className="flex items-start gap-3">
                      <Avatar name={fullName(m)} />
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 font-semibold">
                          {fullName(m)}
                          {m.is_primary && (
                            <Badge tone="maroon">
                              <Star className="size-3" /> Primary
                            </Badge>
                          )}
                          {m.age_group !== "adult" && <Badge>{AGE_LABELS[m.age_group]}</Badge>}
                          <RsvpBadge status={m.rsvp_status} />
                        </p>
                        <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-muted">
                          {m.phone && (
                            <a href={`tel:${m.phone}`} className="inline-flex items-center gap-1 hover:text-maroon">
                              <Phone className="size-3.5" /> {formatPhone(m.phone)}
                            </a>
                          )}
                          {m.dietary_preference && <span>{DIETARY_LABELS[m.dietary_preference]}</span>}
                          {m.dietary_notes && <span>Allergies: {m.dietary_notes}</span>}
                          {m.auth_user_id && <span className="text-sage-dark">Has signed in</span>}
                        </p>
                        {m.accessibility_needs && <p className="mt-1 text-sm text-burgundy">♿ {m.accessibility_needs}</p>}
                      </div>
                      <div className="flex shrink-0 items-center">
                        <GuestFormButton familyId={f.id} guest={m} />
                        <RemoveGuestButton id={m.id} name={m.first_name} />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2 sm:pl-12">
                      <div className="flex items-start gap-2 rounded-xl bg-ivory/70 px-3 py-2">
                        <BedDouble className="mt-0.5 size-4 shrink-0 text-gold-dark" />
                        {alloc?.rooms ? (
                          <span>
                            {alloc.rooms.hotels?.name} · Room {alloc.rooms.room_number}
                            {alloc.check_in && <span className="block text-xs text-muted">{formatDate(alloc.check_in, tz, "d MMM")} → {formatDate(alloc.check_out, tz, "d MMM")}</span>}
                          </span>
                        ) : m.needs_accommodation && m.rsvp_status !== "declined" ? (
                          <Link href={`/admin/rooms?family=${f.id}`} className="font-semibold text-gold-dark hover:underline">
                            Needs a room — allocate
                          </Link>
                        ) : (
                          <span className="text-muted">No stay required</span>
                        )}
                      </div>
                      <div className="flex items-start justify-between gap-2 rounded-xl bg-ivory/70 px-3 py-2">
                        <span className="flex min-w-0 items-start gap-2">
                          <Plane className="mt-0.5 size-4 shrink-0 text-gold-dark" />
                          {t?.arrival_at ? (
                            <span>
                              {formatDateTime(t.arrival_at, tz)}
                              <span className="block text-xs text-muted">
                                {[t.arrival_mode && TRAVEL_MODE_LABELS[t.arrival_mode], t.arrival_carrier, t.arrival_point].filter(Boolean).join(" · ")}
                              </span>
                              {t.needs_pickup && (
                                <span className="mt-1 flex items-center gap-1 text-xs">
                                  Pickup <TransferBadge status={t.pickup_status} />
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="text-muted">No travel details</span>
                          )}
                        </span>
                        <TravelButton
                          guestId={m.id}
                          guestName={m.first_name}
                          points={settings.arrival_points ?? []}
                          others={members.filter((o) => o.id !== m.id).map((o) => ({ id: o.id, name: o.first_name }))}
                          defaults={{
                            arrival_mode: t?.arrival_mode ?? null,
                            arrival_at: toDateTimeLocal(t?.arrival_at, tz),
                            arrival_carrier: t?.arrival_carrier ?? null,
                            arrival_from: t?.arrival_from ?? null,
                            arrival_point: t?.arrival_point ?? null,
                            needs_pickup: t?.needs_pickup ?? false,
                            pickup_status: t?.pickup_status ?? "pending",
                            pickup_details: t?.pickup_details ?? null,
                            departure_mode: t?.departure_mode ?? null,
                            departure_at: toDateTimeLocal(t?.departure_at, tz),
                            departure_carrier: t?.departure_carrier ?? null,
                            departure_to: t?.departure_to ?? null,
                            departure_point: t?.departure_point ?? null,
                            needs_drop: t?.needs_drop ?? false,
                            drop_status: t?.drop_status ?? "pending",
                            drop_details: t?.drop_details ?? null,
                            notes: t?.notes ?? null,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </CardBody>
          </Card>

          {/* Event RSVPs ----------------------------------------------------------- */}
          <Card>
            <CardHeader title="Function RSVPs" description="Adjust responses on behalf of the family" icon={<CalendarHeart />} />
            <CardBody>
              {familyEvents.length === 0 ? (
                <p className="text-sm text-muted">This family isn&apos;t invited to any functions yet.</p>
              ) : (
                <div className="-mx-5 overflow-x-auto sm:-mx-6">
                  <table className="table-base">
                    <thead>
                      <tr>
                        <th>Guest</th>
                        {familyEvents.map((e) => (
                          <th key={e.id}>
                            {e.name}
                            <span className="block font-normal tracking-normal normal-case">{formatDate(e.starts_at, tz, "EEE d MMM")}</span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {members.map((m) => (
                        <tr key={m.id}>
                          <td className="font-semibold whitespace-nowrap">{m.first_name}</td>
                          {familyEvents.map((e) => {
                            const eg = eventGuests.find((x) => x.event_id === e.id && x.guest_id === m.id);
                            return <td key={e.id}>{eg ? <EventRsvpCell eventId={e.id} guestId={m.id} status={eg.status} /> : <span className="text-xs text-subtle">Not invited</span>}</td>;
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>

          {/* Messages ------------------------------------------------------------- */}
          <Card>
            <CardHeader title="Messages" description="WhatsApp history for this family" icon={<MessageCircle />} />
            <CardBody>
              {messages.length === 0 ? (
                <EmptyState
                  className="py-8"
                  title="No messages yet"
                  description="Send the invitation from Invitations & Messages."
                  action={
                    <ButtonLink href={`/admin/messages/new?family=${f.id}`} size="sm" icon={<Send />}>
                      Send invitation
                    </ButtonLink>
                  }
                />
              ) : (
                <ul className="flex flex-col gap-3">
                  {messages.map((msg) => (
                    <li key={msg.id} className="rounded-xl border border-line bg-white p-3">
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                        <span>
                          To {nameOf(msg.guest_id ?? "")} · {formatPhone(msg.to_phone)} · {relativeTime(msg.created_at)}
                        </span>
                        <MessageStatusBadge status={msg.status} manual={msg.delivery === "manual"} />
                      </div>
                      <p className="line-clamp-3 text-sm whitespace-pre-line text-charcoal">{displayBody(msg.body)}</p>
                      {msg.error && <p className="mt-1 text-xs text-danger">{msg.error}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader title="Invitation" icon={<Send />} />
            <CardBody className="flex flex-col gap-4">
              <DefinitionList
                className="sm:grid-cols-1"
                items={[
                  { label: "Invited", value: f.invited_at ? formatDateTime(f.invited_at, tz) : "Not yet" },
                  { label: "RSVP submitted", value: f.rsvp_submitted_at ? formatDateTime(f.rsvp_submitted_at, tz) : "Not yet" },
                ]}
              />
              <InvitedToggle id={f.id} invited={!!f.invited_at} />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Secure access links" description="Personal links sign the guest in without a password" icon={<KeyRound />} />
            <CardBody className="flex flex-col gap-4">
              <InviteLinkControls
                familyId={f.id}
                inviteText={inviteText}
                members={members.map((m) => ({ id: m.id, name: fullName(m), phone: m.phone, primary: m.is_primary }))}
              />
              {tokens.length > 0 && (
                <ul className="flex flex-col divide-y divide-line text-sm">
                  {tokens.map((t) => {
                    const expired = new Date(t.expires_at).getTime() < now;
                    const state = t.revoked_at ? "Revoked" : expired ? "Expired" : "Active";
                    return (
                      <li key={t.id} className="flex items-center justify-between gap-2 py-2.5">
                        <div className="min-w-0">
                          <p className="font-medium">
                            …{t.token_hint} · {nameOf(t.guest_id)}
                          </p>
                          <p className="text-xs text-muted">
                            Created {relativeTime(t.created_at)} · {t.use_count ? `opened ${t.use_count}×, last ${relativeTime(t.last_used_at!)}` : "never opened"}
                            {state === "Active" && ` · expires ${formatDate(t.expires_at, tz, "d MMM")}`}
                          </p>
                        </div>
                        {state === "Active" ? <RevokeTokenButton familyId={f.id} tokenId={t.id} /> : <Badge>{state}</Badge>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardBody>
          </Card>

          {calls.length > 0 && (
            <Card>
              <CardHeader title="AI calls" icon={<PhoneOutgoing />} />
              <CardBody className="p-0 sm:p-0">
                <ul className="flex flex-col divide-y divide-line">
                  {calls.map((c) => (
                    <li key={c.id}>
                      <Link href={`/admin/calls/${c.id}`} className="flex items-center justify-between gap-2 px-5 py-3 text-sm hover:bg-ivory/60 sm:px-6">
                        <span className="flex flex-wrap items-center gap-1.5">
                          {c.outcome ? <CallOutcomeBadge outcome={c.outcome} /> : <CallStatusBadge status={c.status} />}
                          {c.responses.length > 0 && <span className="text-xs text-muted">{c.responses.length} answered</span>}
                        </span>
                        <span className="text-xs whitespace-nowrap text-muted">{relativeTime(c.ended_at ?? c.created_at)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}

          {(priv?.internal_notes || (priv?.tags?.length ?? 0) > 0) && (
            <Card>
              <CardHeader title="Internal notes" description="Only visible to organisers" />
              <CardBody>
                {(priv?.tags?.length ?? 0) > 0 && (
                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {priv!.tags.map((t) => (
                      <Badge key={t} tone="gold">
                        {t}
                      </Badge>
                    ))}
                  </div>
                )}
                {priv?.internal_notes && <p className="text-sm whitespace-pre-line">{priv.internal_notes}</p>}
              </CardBody>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
