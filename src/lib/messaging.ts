import "server-only";
import { SETTINGS_ID, db, newId, noId, nowIso } from "@/lib/db";
import { env } from "@/lib/env";
import { formatClock, formatDate, formatDateRange } from "@/lib/dates";
import { formatPhone, whatsappLink } from "@/lib/phone";
import { generateAccessToken } from "@/lib/tokens";
import { sendWhatsApp } from "@/lib/whatsapp";
import type { Audience, Family, Guest, MessageTemplate, WeddingSettings } from "@/lib/types";

export const PLACEHOLDERS: { key: string; description: string }[] = [
  { key: "guest_name", description: "Recipient's first name" },
  { key: "family_name", description: "Family / party name" },
  { key: "salutation", description: "Formal salutation, e.g. Mr. & Mrs. Shah and family" },
  { key: "couple_names", description: "Groom & Bride" },
  { key: "groom_name", description: "Groom's name" },
  { key: "bride_name", description: "Bride's name" },
  { key: "wedding_dates", description: "Wedding date range" },
  { key: "venue_name", description: "Main venue" },
  { key: "city", description: "City" },
  { key: "rsvp_deadline", description: "RSVP deadline" },
  { key: "hotel_name", description: "Allocated hotel" },
  { key: "hotel_address", description: "Hotel address" },
  { key: "room_number", description: "Allocated room number(s)" },
  { key: "check_in", description: "Check-in date and time" },
  { key: "support_phone", description: "Hospitality helpline" },
  { key: "invite_link", description: "Personal secure invitation link (created when sent)" },
];

export const INVITE_LINK_TOKEN = "{{invite_link}}";

export function renderTemplate(body: string, vars: Record<string, string>) {
  return body.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (match, key: string) => {
    if (key === "invite_link") return match; // resolved at send time
    return vars[key] ?? "";
  });
}

export function displayBody(body: string) {
  return body.replaceAll(INVITE_LINK_TOKEN, "🔗 [personal invitation link]");
}

type AllocationRow = {
  check_in: string | null;
  rooms: { room_number: string; hotels: { name: string; address: string | null; check_in_time: string } | null } | null;
};
type GuestRow = Guest & {
  room_allocations: AllocationRow | AllocationRow[] | null;
  event_guests: { event_id: string; status: string }[];
};
type FamilyRow = Family & { guests: GuestRow[] };

function one<T>(v: T | T[] | null | undefined): T | null {
  if (!v) return null;
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

/** Families (sorted by name) with each member's room and event invitations, for audiences and placeholders. */
export async function loadFamiliesForMessaging(options: { familyId?: string } = {}): Promise<FamilyRow[]> {
  const d = await db();
  const { familyId } = options;
  const [families, guests] = await Promise.all([
    d.families.find(familyId ? { _id: familyId } : {}, noId).sort({ name: 1 }).collation({ locale: "en" }).toArray(),
    d.guests.find(familyId ? { family_id: familyId } : {}, noId).toArray(),
  ]);
  const byGuest = familyId ? { guest_id: { $in: guests.map((g) => g.id) } } : {};
  const [allocations, invitations] = await Promise.all([
    d.allocations.find(byGuest, { projection: { _id: 0, guest_id: 1, room_id: 1, check_in: 1 } }).toArray(),
    d.eventGuests.find(byGuest, { projection: { _id: 0, guest_id: 1, event_id: 1, status: 1 } }).toArray(),
  ]);
  const rooms = await d.rooms
    .find({ _id: { $in: [...new Set(allocations.map((a) => a.room_id))] } }, { projection: { _id: 1, room_number: 1, hotel_id: 1 } })
    .toArray();
  const hotels = await d.hotels
    .find({ _id: { $in: [...new Set(rooms.map((r) => r.hotel_id))] } }, { projection: { _id: 1, name: 1, address: 1, check_in_time: 1 } })
    .toArray();

  const hotelById = new Map(hotels.map((h) => [h._id, { name: h.name, address: h.address, check_in_time: h.check_in_time }]));
  const roomById = new Map(rooms.map((r) => [r._id, { room_number: r.room_number, hotels: hotelById.get(r.hotel_id) ?? null }]));
  const allocationByGuest = new Map(allocations.map((a) => [a.guest_id, { check_in: a.check_in, rooms: roomById.get(a.room_id) ?? null }]));
  const invitationsByGuest = new Map<string, { event_id: string; status: string }[]>();
  for (const i of invitations) invitationsByGuest.set(i.guest_id, [...(invitationsByGuest.get(i.guest_id) ?? []), i]);
  const guestsByFamily = new Map<string, GuestRow[]>();
  for (const g of guests) {
    const row: GuestRow = { ...g, room_allocations: allocationByGuest.get(g.id) ?? null, event_guests: invitationsByGuest.get(g.id) ?? [] };
    guestsByFamily.set(g.family_id, [...(guestsByFamily.get(g.family_id) ?? []), row]);
  }
  return families.map((f) => ({ ...f, guests: guestsByFamily.get(f.id) ?? [] }));
}

export function filterAudience(families: FamilyRow[], audience: Audience, hotelNames: Map<string, string>) {
  switch (audience.type) {
    case "all":
      return families;
    case "rsvp_pending":
      return families.filter((f) => f.guests.some((g) => g.rsvp_status === "pending"));
    case "attending":
      return families.filter((f) => f.guests.some((g) => g.rsvp_status === "attending"));
    case "not_invited":
      return families.filter((f) => !f.invited_at);
    case "side":
      return families.filter((f) => f.side === audience.side);
    case "hotel": {
      const name = audience.hotel_id ? hotelNames.get(audience.hotel_id) : undefined;
      return families.filter((f) => f.guests.some((g) => one(g.room_allocations)?.rooms?.hotels?.name === name));
    }
    case "event":
      return families.filter((f) =>
        f.guests.some((g) => g.event_guests.some((e) => e.event_id === audience.event_id && e.status !== "declined")),
      );
    case "families":
      return families.filter((f) => audience.family_ids?.includes(f.id));
    default:
      return [];
  }
}

export function pickRecipients(family: FamilyRow, mode: "primary" | "all_with_phone") {
  const reachable = family.guests
    .filter((g) => g.phone && g.whatsapp_opt_in)
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order);
  if (mode === "primary") return reachable.slice(0, 1);
  const seen = new Set<string>();
  return reachable.filter((g) => (seen.has(g.phone!) ? false : (seen.add(g.phone!), true)));
}

type VarAllocation = AllocationRow | AllocationRow[] | null;
type VarFamily = Pick<Family, "name" | "salutation"> & { guests: { room_allocations: VarAllocation }[] };
type VarGuest = { first_name: string; room_allocations: VarAllocation };

export function buildVariables(settings: WeddingSettings, family: VarFamily, guest: VarGuest) {
  const ownAllocation = one(guest.room_allocations);
  const familyAllocations = family.guests.map((g) => one(g.room_allocations)).filter(Boolean) as AllocationRow[];
  const allocation = ownAllocation ?? familyAllocations[0] ?? null;
  const rooms = [...new Set(familyAllocations.map((a) => a.rooms?.room_number).filter(Boolean))];
  const hotel = allocation?.rooms?.hotels;

  return {
    guest_name: guest.first_name,
    family_name: family.name,
    salutation: family.salutation || family.name,
    couple_names: `${settings.groom_name} & ${settings.bride_name}`,
    groom_name: settings.groom_name,
    bride_name: settings.bride_name,
    wedding_dates: formatDateRange(settings.start_date, settings.end_date),
    venue_name: settings.venue_name ?? "",
    city: settings.city ?? "",
    rsvp_deadline: settings.rsvp_deadline ? formatDate(settings.rsvp_deadline, settings.timezone, "d MMMM yyyy") : "",
    hotel_name: hotel?.name ?? "",
    hotel_address: hotel?.address ?? "",
    room_number: settings.show_room_numbers ? (ownAllocation?.rooms?.room_number ?? rooms.join(", ")) : "",
    check_in: allocation?.check_in
      ? `${formatDate(allocation.check_in, settings.timezone, "EEE, d MMM")}${hotel ? `, from ${formatClock(hotel.check_in_time)}` : ""}`
      : "",
    support_phone: formatPhone(settings.support_phone),
  } satisfies Record<string, string>;
}

/** Creates a new secure magic link for a guest. Only the hash is stored. */
export async function createInviteLink(guestId: string, ttlDays: number, createdBy: string | null) {
  const { token, hash, hint } = generateAccessToken();
  const expires = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
  const id = newId();
  try {
    await (await db()).accessTokens.insertOne({
      _id: id,
      id,
      guest_id: guestId,
      token_hash: hash,
      token_hint: hint,
      expires_at: expires.toISOString(),
      revoked_at: null,
      last_used_at: null,
      use_count: 0,
      created_by: createdBy,
      created_at: nowIso(),
    });
  } catch (e) {
    throw new Error(`Could not create invitation link: ${e instanceof Error ? e.message : e}`);
  }
  return { url: `${env.siteUrl}/i/${token}`, expiresAt: expires.toISOString() };
}

export async function finaliseBody(
  body: string,
  guestId: string | null,
  ttlDays: number,
  createdBy: string | null,
) {
  if (!body.includes(INVITE_LINK_TOKEN)) return { text: body, link: null as string | null };
  if (!guestId) return { text: body.replaceAll(INVITE_LINK_TOKEN, env.siteUrl), link: null };
  const { url } = await createInviteLink(guestId, ttlDays, createdBy);
  return { text: body.replaceAll(INVITE_LINK_TOKEN, url), link: url };
}

interface QueueInput {
  template: MessageTemplate;
  audience: Audience;
  recipients: "primary" | "all_with_phone";
  delivery: "api" | "manual";
  campaignId: string | null;
  scheduledFor?: string | null;
  createdBy: string | null;
}

export async function hotelNameMap() {
  const hotels = await (await db()).hotels.find({}, { projection: { _id: 0, id: 1, name: 1 } }).toArray();
  return new Map(hotels.map((h) => [h.id, h.name]));
}

/** Expands an audience into individual queued messages. Returns how many were queued. */
export async function queueMessages(settings: WeddingSettings, input: QueueInput) {
  const [families, hotelNames] = await Promise.all([loadFamiliesForMessaging(), hotelNameMap()]);
  const targets = filterAudience(families, input.audience, hotelNames);
  const now = nowIso();

  const rows = targets.flatMap((family) =>
    pickRecipients(family, input.recipients).map((guest) => {
      const id = newId();
      return {
        _id: id,
        id,
        campaign_id: input.campaignId,
        template_id: input.template.id,
        family_id: family.id,
        guest_id: guest.id,
        to_phone: guest.phone!,
        body: renderTemplate(input.template.body, buildVariables(settings, family, guest)),
        delivery: input.delivery,
        status: "queued" as const,
        provider_message_id: null,
        error: null,
        attempts: 0,
        scheduled_for: input.scheduledFor ?? now,
        sent_at: null,
        delivered_at: null,
        read_at: null,
        failed_at: null,
        created_by: input.createdBy,
        created_at: now,
        updated_at: now,
      };
    }),
  );

  const skippedFamilies = targets.filter((f) => pickRecipients(f, input.recipients).length === 0).length;

  const d = await db();
  for (let i = 0; i < rows.length; i += 500) {
    await d.messages.insertMany(rows.slice(i, i + 500));
  }
  return { queued: rows.length, skippedFamilies };
}

type QueuedMessage = {
  id: string;
  campaign_id: string | null;
  template_id: string | null;
  family_id: string | null;
  guest_id: string | null;
  to_phone: string;
  body: string;
  attempts: number;
};

/**
 * Sends due API messages. Each run claims its messages atomically
 * (queued → sending, tagged with the run's claim id) so overlapping runs
 * never double-send. Callers must be the cron job or a verified organiser.
 */
export async function dispatchDueMessages(opts: { limit?: number; campaignId?: string } = {}) {
  const d = await db();
  const limit = opts.limit ?? 60;
  const due = await d.messages
    .find(
      {
        status: "queued",
        delivery: "api",
        scheduled_for: { $lte: nowIso() },
        ...(opts.campaignId ? { campaign_id: opts.campaignId } : {}),
      },
      { projection: { _id: 1 } },
    )
    .sort({ scheduled_for: 1 })
    .limit(limit)
    .toArray();
  if (!due.length) return { sent: 0, failed: 0 };

  const claimId = newId();
  await d.messages.updateMany(
    { _id: { $in: due.map((m) => m._id) }, status: "queued" },
    { $set: { status: "sending", claim_id: claimId, updated_at: nowIso() } },
  );
  const claimed: QueuedMessage[] = await d.messages
    .find(
      { claim_id: claimId, status: "sending" },
      { projection: { _id: 0, id: 1, campaign_id: 1, template_id: 1, family_id: 1, guest_id: 1, to_phone: 1, body: 1, attempts: 1 } },
    )
    .toArray();
  if (!claimed.length) return { sent: 0, failed: 0 };

  const [settings, templates] = await Promise.all([
    d.settings.findOne<WeddingSettings>({ _id: SETTINGS_ID }, noId),
    d.templates.find({}, noId).toArray(),
  ]);
  const templateById = new Map(templates.map((t: MessageTemplate) => [t.id, t]));
  const ttl = settings?.magic_link_ttl_days ?? 60;
  const update = (id: string, set: Record<string, unknown>) => d.messages.updateOne({ _id: id }, { $set: { ...set, updated_at: nowIso() } });

  let sent = 0;
  let failed = 0;
  const invitedFamilies = new Set<string>();

  const work = async (m: QueuedMessage) => {
    const template = m.template_id ? templateById.get(m.template_id) : undefined;
    try {
      const { text, link } = await finaliseBody(m.body, m.guest_id, ttl, null);
      let result;
      if (template?.wa_template_name) {
        const params = await templateParams(settings!, template, m, { invite_link: link ?? env.siteUrl });
        result = await sendWhatsApp(m.to_phone, {
          template: { name: template.wa_template_name, language: template.wa_language, bodyParams: params },
        });
      } else {
        result = await sendWhatsApp(m.to_phone, { text });
      }

      if (result.ok) {
        sent++;
        if (template?.purpose === "invitation" && m.family_id) invitedFamilies.add(m.family_id);
        await update(m.id, { status: "sent", provider_message_id: result.id, sent_at: nowIso(), attempts: m.attempts + 1, error: null });
      } else {
        const retry = result.retryable && m.attempts + 1 < 3;
        if (!retry) failed++;
        await update(m.id, {
          status: retry ? "queued" : "failed",
          error: result.error,
          attempts: m.attempts + 1,
          failed_at: retry ? null : nowIso(),
          scheduled_for: retry ? new Date(Date.now() + 5 * 60 * 1000).toISOString() : undefined,
        });
      }
    } catch (e) {
      failed++;
      await update(m.id, { status: "failed", error: e instanceof Error ? e.message : "Unknown error", attempts: m.attempts + 1, failed_at: nowIso() });
    }
  };

  await runWithConcurrency(claimed, 6, work);

  if (invitedFamilies.size) {
    const now = nowIso();
    await d.families.updateMany({ _id: { $in: [...invitedFamilies] }, invited_at: null }, { $set: { invited_at: now, updated_at: now } });
  }
  const campaignIds = [...new Set(claimed.map((m) => m.campaign_id).filter(Boolean) as string[])];
  await Promise.all(campaignIds.map((id) => refreshCampaignCounts(id)));

  return { sent, failed };
}

// Template parameters are re-derived from the family context so they match
// the approved Meta template's positional variables ({{1}}, {{2}}, ...).
async function templateParams(settings: WeddingSettings, template: MessageTemplate, message: QueuedMessage, extra: Record<string, string>) {
  let vars: Record<string, string> = { ...extra };
  if (message.family_id && message.guest_id) {
    const [family] = await loadFamiliesForMessaging({ familyId: message.family_id });
    const guest = family?.guests.find((g) => g.id === message.guest_id);
    if (family && guest) vars = { ...buildVariables(settings, family, guest), ...extra };
  }
  return template.wa_param_order.map((key) => vars[key] ?? "");
}

export async function refreshCampaignCounts(campaignId: string) {
  const d = await db();
  const rows = await d.messages.find({ campaign_id: campaignId }, { projection: { _id: 0, status: 1 } }).toArray();
  const sent = rows.filter((r) => ["sent", "delivered", "read"].includes(r.status)).length;
  const failed = rows.filter((r) => r.status === "failed").length;
  const open = rows.filter((r) => ["queued", "sending"].includes(r.status)).length;
  const campaign = await d.campaigns.findOne({ _id: campaignId }, { projection: { status: 1 } });
  const now = nowIso();
  const update: Record<string, unknown> = { total_count: rows.length, sent_count: sent, failed_count: failed, updated_at: now };
  if (campaign?.status === "processing" && open === 0) {
    update.status = failed > 0 && sent === 0 ? "failed" : "completed";
    update.completed_at = now;
  }
  await d.campaigns.updateOne({ _id: campaignId }, { $set: update });
}

async function runWithConcurrency<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(size, queue.length) }, async () => {
    while (queue.length) {
      const item = queue.shift()!;
      await fn(item);
    }
  });
  await Promise.all(workers);
}

/** Prepares a click-to-chat link for manual sending (no API needed). */
export async function prepareManualSend(
  message: { id: string; guest_id: string | null; to_phone: string; body: string },
  ttlDays: number,
  createdBy: string,
) {
  const { text } = await finaliseBody(message.body, message.guest_id, ttlDays, createdBy);
  return whatsappLink(message.to_phone, text);
}
