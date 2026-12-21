// Row types of the app's MongoDB collections (documents also carry `_id`; see src/lib/db/schema.ts).

export type Side = "bride" | "groom" | "both";
export type RsvpStatus = "pending" | "attending" | "declined" | "maybe";
export type AgeGroup = "adult" | "child" | "infant";
export type Dietary = "vegetarian" | "jain" | "swaminarayan" | "vegan" | "eggetarian" | "non_vegetarian";
export type TravelMode = "flight" | "train" | "bus" | "car" | "other";
export type TransferStatus = "pending" | "arranged" | "completed" | "not_required";
export type RoomStatus = "available" | "blocked" | "maintenance";
export type ContactCategory =
  | "family"
  | "coordination"
  | "hospitality"
  | "transport"
  | "hotel"
  | "venue"
  | "medical"
  | "emergency"
  | "vendor";
export type TemplatePurpose =
  | "invitation"
  | "rsvp_reminder"
  | "travel_request"
  | "room_details"
  | "event_reminder"
  | "thank_you"
  | "custom";
export type MessageStatus = "queued" | "sending" | "sent" | "delivered" | "read" | "failed" | "skipped";
export type CampaignStatus = "draft" | "scheduled" | "processing" | "completed" | "cancelled" | "failed";

export interface WeddingSettings {
  id: number;
  groom_name: string;
  groom_full_name: string | null;
  groom_parents: string | null;
  bride_name: string;
  bride_full_name: string | null;
  bride_parents: string | null;
  start_date: string | null;
  end_date: string | null;
  city: string | null;
  venue_name: string | null;
  venue_address: string | null;
  venue_map_url: string | null;
  timezone: string;
  hashtag: string | null;
  welcome_title: string | null;
  welcome_message: string | null;
  invitation_quote: string | null;
  rsvp_deadline: string | null;
  rsvp_open: boolean;
  travel_edits_open: boolean;
  show_room_numbers: boolean;
  support_phone: string | null;
  support_name: string | null;
  default_country: string;
  magic_link_ttl_days: number;
  arrival_points: string[];
  expected_guests: number | null;
  expected_rooms: number | null;
  updated_at: string;
}

export interface Admin {
  user_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  role: "owner" | "admin";
  created_at: string;
}

export interface Family {
  id: string;
  name: string;
  salutation: string | null;
  side: Side;
  relationship: string | null;
  city: string | null;
  invited_at: string | null;
  rsvp_submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface FamilyPrivate {
  family_id: string;
  is_vip: boolean;
  tags: string[];
  internal_notes: string | null;
}

export interface Guest {
  id: string;
  family_id: string;
  first_name: string;
  last_name: string | null;
  phone: string | null;
  email: string | null;
  age_group: AgeGroup;
  is_primary: boolean;
  rsvp_status: RsvpStatus;
  rsvp_responded_at: string | null;
  dietary_preference: Dietary | null;
  dietary_notes: string | null;
  accessibility_needs: string | null;
  needs_accommodation: boolean;
  whatsapp_opt_in: boolean;
  auth_user_id: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface TravelDetails {
  guest_id: string;
  arrival_mode: TravelMode | null;
  arrival_at: string | null;
  arrival_carrier: string | null;
  arrival_from: string | null;
  arrival_point: string | null;
  needs_pickup: boolean;
  departure_mode: TravelMode | null;
  departure_at: string | null;
  departure_carrier: string | null;
  departure_to: string | null;
  departure_point: string | null;
  needs_drop: boolean;
  notes: string | null;
  pickup_status: TransferStatus;
  pickup_details: string | null;
  drop_status: TransferStatus;
  drop_details: string | null;
  updated_at: string;
}

export interface Hotel {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  map_url: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  check_in_time: string;
  check_out_time: string;
  distance_from_venue: string | null;
  guest_info: string | null;
  coordinator_name: string | null;
  coordinator_phone: string | null;
  sort_order: number;
}

export interface Room {
  id: string;
  hotel_id: string;
  room_number: string;
  room_type: string | null;
  floor: string | null;
  capacity: number;
  status: RoomStatus;
  check_in: string | null;
  check_out: string | null;
  notes: string | null;
}

export interface RoomAllocation {
  id: string;
  room_id: string;
  guest_id: string;
  check_in: string | null;
  check_out: string | null;
  created_at: string;
}

export interface WeddingEvent {
  id: string;
  name: string;
  subtitle: string | null;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  venue_name: string | null;
  venue_address: string | null;
  map_url: string | null;
  dress_code: string | null;
  audience: "all" | "selected";
  is_published: boolean;
  sort_order: number;
}

export interface EventGuest {
  event_id: string;
  guest_id: string;
  status: RsvpStatus;
  responded_at: string | null;
}

export interface Contact {
  id: string;
  name: string;
  role: string | null;
  phone: string | null;
  has_whatsapp: boolean;
  email: string | null;
  category: ContactCategory;
  is_emergency: boolean;
  visible_to_guests: boolean;
  hotel_id: string | null;
  event_id: string | null;
  available_hours: string | null;
  notes: string | null;
  sort_order: number;
}

export interface MessageTemplate {
  id: string;
  name: string;
  purpose: TemplatePurpose;
  body: string;
  wa_template_name: string | null;
  wa_language: string;
  wa_param_order: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Audience {
  type: "all" | "rsvp_pending" | "attending" | "not_invited" | "side" | "hotel" | "event" | "families";
  side?: Side;
  hotel_id?: string;
  event_id?: string;
  family_ids?: string[];
}

export interface MessageCampaign {
  id: string;
  name: string;
  template_id: string;
  audience: Audience;
  recipients: "primary" | "all_with_phone";
  delivery: "api" | "manual";
  status: CampaignStatus;
  scheduled_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  total_count: number;
  sent_count: number;
  failed_count: number;
  last_error: string | null;
  created_at: string;
}

export interface Message {
  id: string;
  campaign_id: string | null;
  template_id: string | null;
  family_id: string | null;
  guest_id: string | null;
  to_phone: string;
  body: string;
  delivery: "api" | "manual";
  status: MessageStatus;
  provider_message_id: string | null;
  error: string | null;
  attempts: number;
  scheduled_for: string;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
  failed_at: string | null;
  created_at: string;
}

/** Languages the phone agent can speak (BCP-47, as Twilio expects them). */
export type CallLanguage = "en-IN" | "hi-IN" | "gu-IN";
export type CallStatus = "queued" | "dialing" | "ringing" | "in_progress" | "completed" | "no_answer" | "busy" | "failed" | "cancelled";
export type CallOutcome =
  | "rsvp_recorded"
  | "callback_requested"
  | "no_decision"
  | "wrong_number"
  | "do_not_call"
  | "no_response"
  | "already_responded"
  | "error";

export interface CallTurn {
  role: "agent" | "guest" | "event";
  text: string;
  at: string;
}

/** One family member's answer as captured on a call. */
export interface CallResponse {
  guest_id: string;
  name: string;
  status: Exclude<RsvpStatus, "pending">;
  /** Functions the member will attend; null = every function they are invited to. */
  event_ids: string[] | null;
  dietary_preference: Dietary | null;
  dietary_notes: string | null;
  accessibility_needs: string | null;
}

/** Travel details given on a call, as saved for these members (only the fields the guest mentioned are set). */
export interface CallTravel {
  guest_ids: string[];
  names: string[];
  arrival_at: string | null;
  arrival_mode: TravelMode | null;
  arrival_carrier: string | null;
  arrival_from: string | null;
  arrival_point: string | null;
  needs_pickup: boolean | null;
  departure_at: string | null;
  departure_mode: TravelMode | null;
  departure_carrier: string | null;
  departure_to: string | null;
  departure_point: string | null;
  needs_drop: boolean | null;
  notes: string | null;
}

export interface PhoneCall {
  id: string;
  family_id: string;
  /** The family member being called. */
  guest_id: string;
  to_phone: string;
  /** "twilio" places a real phone call; "simulator" is a typed conversation in the admin. */
  channel: "twilio" | "simulator";
  /** Test calls never write RSVPs, create callbacks or tag the family. */
  dry_run: boolean;
  language: CallLanguage;
  agent_notes: string | null;
  /** Cancel instead of dialling if every member has already replied (set for "awaiting RSVP" batches). */
  skip_if_responded: boolean;
  batch_id: string | null;
  status: CallStatus;
  outcome: CallOutcome | null;
  attempts: number;
  max_attempts: number;
  /** One entry per dial and per Twilio result; `sid` is Twilio's call id. */
  attempt_log: { at: string; result: string; sid?: string }[];
  scheduled_for: string;
  provider_call_id: string | null;
  started_at: string | null;
  answered_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  transcript: CallTurn[];
  responses: CallResponse[];
  /** How many people the guest said are coming in all, and who is coming that the family list doesn't have. */
  party_size?: number | null;
  extra_guests?: string | null;
  travel?: CallTravel[];
  summary: string | null;
  callback_at: string | null;
  follow_up_call_id: string | null;
  error: string | null;
  created_at: string;
}

export interface AccessToken {
  id: string;
  guest_id: string;
  token_hint: string | null;
  expires_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
  use_count: number;
  created_at: string;
}

export interface ActivityEntry {
  id: string;
  actor_type: "admin" | "guest" | "system";
  family_id: string | null;
  guest_id: string | null;
  action: string;
  summary: string;
  created_at: string;
}

export interface DashboardStats {
  families: number;
  families_responded: number;
  families_invited: number;
  guests: number;
  guests_by_age: Partial<Record<AgeGroup, number>>;
  rsvp: Partial<Record<RsvpStatus, number>>;
  side: Partial<Record<Side, number>>;
  rooms: { total: number; capacity: number; occupied: number; beds_allocated: number };
  accommodation: { needed: number; unallocated: number };
  travel: {
    with_arrival: number;
    pickups_needed: number;
    pickups_pending: number;
    drops_needed: number;
    attending_without_travel: number;
  };
  arrivals_by_day: { day: string; count: number }[];
  events: { id: string; name: string; starts_at: string; invited: number; attending: number; declined: number; pending: number }[];
  hotels: { id: string; name: string; rooms: number; capacity: number; allocated: number; rooms_occupied: number }[];
  dietary: Record<string, number>;
  messages: Partial<Record<MessageStatus, number>>;
}
