/**
 * MongoDB collections, document shapes and indexes.
 *
 * Conventions
 *   * Every document stores the fields of its row type from `@/lib/types`
 *     exactly, plus `_id`, which always equals the row's primary key
 *     (`id`, or the owning key such as `guest_id`). `_id` is therefore a
 *     plain string, and reads use the `noId` projection to return clean rows.
 *   * Timestamps are ISO-8601 UTC strings (`new Date().toISOString()`), dates
 *     are `yyyy-MM-dd` and clock times `HH:mm`, so they sort correctly as
 *     strings. Internal auth collections use BSON dates for TTL expiry.
 *
 * This module has no `server-only` import so that the CLI scripts can use it.
 */
import type { Collection, Db, IndexDescription } from "mongodb";
import type {
  AccessToken,
  ActivityEntry,
  Admin,
  Contact,
  EventGuest,
  Family,
  FamilyPrivate,
  Guest,
  Hotel,
  Message,
  MessageCampaign,
  MessageTemplate,
  PhoneCall,
  Room,
  RoomAllocation,
  TravelDetails,
  WeddingEvent,
  WeddingSettings,
} from "@/lib/types";

type Stored<T, Id = string> = T & { _id: Id };

export interface UserDoc {
  _id: string;
  email: string | null;
  phone: string | null;
  password_hash: string | null;
  created_at: string;
  updated_at: string;
}

/** `_id` is the SHA-256 hash of the session cookie value. */
export interface SessionDoc {
  _id: string;
  user_id: string;
  created_at: Date;
  refreshed_at: Date;
  expires_at: Date;
}

/** One pending sign-in code per phone number (`_id`). */
export interface OtpDoc {
  _id: string;
  code_hash: string;
  attempts: number;
  created_at: Date;
  expires_at: Date;
}

export interface RateLimitDoc {
  _id: string;
  window_start: Date;
  hits: number;
  expires_at: Date;
}

export type SettingsDoc = Stored<WeddingSettings & { updated_by: string | null }, number>;
/** `owner_guard` is bumped by role changes so concurrent ones conflict (see settings actions). */
export type AdminDoc = Stored<Admin & { created_by: string | null; owner_guard?: number }>;
export type FamilyDoc = Stored<Family>;
export type FamilyPrivateDoc = Stored<FamilyPrivate & { updated_at: string }>;
export type GuestDoc = Stored<Guest>;
export type TravelDoc = Stored<TravelDetails & { updated_by: string | null }>;
export type HotelDoc = Stored<Hotel & { created_at: string; updated_at: string }>;
/** `alloc_version` is bumped by every allocation change so concurrent transactions on one room conflict. */
export type RoomDoc = Stored<Room & { created_at: string; updated_at: string; alloc_version?: number }>;
export type AllocationDoc = Stored<RoomAllocation & { created_by: string | null }>;
export type EventDoc = Stored<WeddingEvent & { created_at: string; updated_at: string }>;
/** `_id` is `${event_id}:${guest_id}`. */
export type EventGuestDoc = Stored<EventGuest>;
export type ContactDoc = Stored<Contact & { created_at: string; updated_at: string }>;
export type TemplateDoc = Stored<MessageTemplate>;
export type CampaignDoc = Stored<MessageCampaign & { created_by: string | null; updated_at: string }>;
/** `claim_id` marks the dispatcher run that is sending the message. */
export type MessageDoc = Stored<Message & { created_by: string | null; updated_at: string; claim_id?: string | null }>;
export type AccessTokenDoc = Stored<AccessToken & { token_hash: string; created_by: string | null }>;

/**
 * Conversation state the phone agent needs between Twilio webhooks. Set when
 * the call is dialled; the system prompt is frozen for the whole call so
 * replayed history (thinking blocks included) stays byte-identical.
 */
export interface CallAgentState {
  system_prompt: string;
  /** Reference codes used in the prompt (M1, F1, …) mapped to guest and event ids. */
  refs: { members: Record<string, string>; events: Record<string, string> };
  /** Speech-recognition hints: names of members and functions. */
  hints: string[];
  /** Claude Messages API history (Anthropic.Beta.Messages.BetaMessageParam[]). */
  messages: unknown[];
}

/**
 * `turn` is the number of the next expected guest reply, so a repeated
 * webhook for an answered turn gets the stored reply back (`last_reply`).
 */
export type CallDoc = Stored<
  PhoneCall & {
    agent: CallAgentState | null;
    turn: number;
    silences: number;
    last_reply: { say: string; hangup: boolean; language: PhoneCall["language"] } | null;
    claim_id: string | null;
    created_by: string | null;
    updated_at: string;
  }
>;
export type ActivityDoc = Stored<ActivityEntry & { actor_user_id: string | null; metadata: Record<string, unknown> }>;

export const SETTINGS_ID = 1;

export function eventGuestId(eventId: string, guestId: string) {
  return `${eventId}:${guestId}`;
}

export function collections(db: Db) {
  const c = <T extends { _id: unknown }>(name: string) => db.collection<T>(name) as Collection<T>;
  return {
    settings: c<SettingsDoc>("wedding_settings"),
    users: c<UserDoc>("users"),
    sessions: c<SessionDoc>("sessions"),
    otpCodes: c<OtpDoc>("otp_codes"),
    rateLimits: c<RateLimitDoc>("rate_limits"),
    admins: c<AdminDoc>("admins"),
    families: c<FamilyDoc>("families"),
    familyPrivate: c<FamilyPrivateDoc>("family_private"),
    guests: c<GuestDoc>("guests"),
    travel: c<TravelDoc>("travel_details"),
    hotels: c<HotelDoc>("hotels"),
    rooms: c<RoomDoc>("rooms"),
    allocations: c<AllocationDoc>("room_allocations"),
    events: c<EventDoc>("events"),
    eventGuests: c<EventGuestDoc>("event_guests"),
    contacts: c<ContactDoc>("contacts"),
    templates: c<TemplateDoc>("message_templates"),
    campaigns: c<CampaignDoc>("message_campaigns"),
    messages: c<MessageDoc>("messages"),
    accessTokens: c<AccessTokenDoc>("guest_access_tokens"),
    activity: c<ActivityDoc>("activity_log"),
    calls: c<CallDoc>("phone_calls"),
  };
}

export type Collections = ReturnType<typeof collections>;

const isString = { $type: "string" } as const;

/** Index definitions per collection. Creating them is idempotent. */
export const INDEXES: Partial<Record<keyof Collections, IndexDescription[]>> = {
  users: [
    { key: { email: 1 }, name: "email_unique", unique: true, partialFilterExpression: { email: isString } },
    { key: { phone: 1 }, name: "phone_unique", unique: true, partialFilterExpression: { phone: isString } },
  ],
  sessions: [
    { key: { expires_at: 1 }, name: "expires_ttl", expireAfterSeconds: 0 },
    { key: { user_id: 1 }, name: "user" },
  ],
  otpCodes: [{ key: { expires_at: 1 }, name: "expires_ttl", expireAfterSeconds: 0 }],
  rateLimits: [{ key: { expires_at: 1 }, name: "expires_ttl", expireAfterSeconds: 0 }],
  admins: [{ key: { phone: 1 }, name: "phone_unique", unique: true, partialFilterExpression: { phone: isString } }],
  guests: [
    { key: { family_id: 1, sort_order: 1 }, name: "family" },
    { key: { phone: 1 }, name: "phone", partialFilterExpression: { phone: isString } },
    { key: { auth_user_id: 1 }, name: "auth_user_unique", unique: true, partialFilterExpression: { auth_user_id: isString } },
    { key: { family_id: 1 }, name: "one_primary_per_family", unique: true, partialFilterExpression: { is_primary: true } },
  ],
  travel: [
    { key: { arrival_at: 1 }, name: "arrival" },
    { key: { departure_at: 1 }, name: "departure" },
  ],
  rooms: [{ key: { hotel_id: 1, room_number: 1 }, name: "hotel_room_unique", unique: true }],
  allocations: [
    { key: { guest_id: 1 }, name: "guest_unique", unique: true },
    { key: { room_id: 1 }, name: "room" },
  ],
  events: [{ key: { starts_at: 1 }, name: "starts" }],
  eventGuests: [
    { key: { event_id: 1 }, name: "event" },
    { key: { guest_id: 1 }, name: "guest" },
  ],
  campaigns: [{ key: { status: 1, scheduled_at: 1 }, name: "due" }],
  messages: [
    { key: { status: 1, scheduled_for: 1 }, name: "queue" },
    { key: { family_id: 1 }, name: "family" },
    { key: { campaign_id: 1 }, name: "campaign" },
    { key: { created_at: -1 }, name: "created" },
    { key: { claim_id: 1 }, name: "claim", sparse: true },
    { key: { provider_message_id: 1 }, name: "provider_id_unique", unique: true, partialFilterExpression: { provider_message_id: isString } },
  ],
  accessTokens: [
    { key: { token_hash: 1 }, name: "token_hash_unique", unique: true },
    { key: { guest_id: 1 }, name: "guest" },
  ],
  activity: [
    { key: { created_at: -1 }, name: "created" },
    { key: { family_id: 1 }, name: "family" },
  ],
  calls: [
    { key: { status: 1, scheduled_for: 1 }, name: "queue" },
    { key: { family_id: 1, created_at: -1 }, name: "family" },
    { key: { created_at: -1 }, name: "created" },
    { key: { provider_call_id: 1 }, name: "provider_id_unique", unique: true, partialFilterExpression: { provider_call_id: isString } },
  ],
};

export async function ensureIndexes(db: Db) {
  const cols = collections(db);
  for (const [name, indexes] of Object.entries(INDEXES) as [keyof Collections, IndexDescription[]][]) {
    await cols[name].createIndexes(indexes);
  }
}
