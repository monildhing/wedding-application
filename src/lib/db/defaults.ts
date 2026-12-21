// New documents with their default values. No `server-only` import: the CLI scripts use these too.
import { randomUUID } from "node:crypto";
import type { Contact, Family, FamilyPrivate, Guest, Hotel, MessageTemplate, Room, WeddingEvent, WeddingSettings } from "@/lib/types";
import {
  SETTINGS_ID,
  type ContactDoc,
  type EventDoc,
  type FamilyDoc,
  type FamilyPrivateDoc,
  type GuestDoc,
  type HotelDoc,
  type RoomDoc,
  type SettingsDoc,
  type TemplateDoc,
} from "./schema";

const stamp = () => new Date().toISOString();

export function settingsDoc(values: Partial<WeddingSettings> = {}): SettingsDoc {
  return {
    groom_name: "Groom",
    groom_full_name: null,
    groom_parents: null,
    bride_name: "Bride",
    bride_full_name: null,
    bride_parents: null,
    start_date: null,
    end_date: null,
    city: null,
    venue_name: null,
    venue_address: null,
    venue_map_url: null,
    timezone: "Asia/Kolkata",
    hashtag: null,
    welcome_title: null,
    welcome_message: null,
    invitation_quote: null,
    rsvp_deadline: null,
    rsvp_open: true,
    travel_edits_open: true,
    show_room_numbers: true,
    support_phone: null,
    support_name: null,
    default_country: "IN",
    magic_link_ttl_days: 60,
    arrival_points: [],
    expected_guests: null,
    expected_rooms: null,
    ...values,
    _id: SETTINGS_ID,
    id: SETTINGS_ID,
    updated_at: stamp(),
    updated_by: null,
  };
}

export function familyDoc(values: Pick<Family, "name"> & Partial<Family>): FamilyDoc {
  const id = values.id ?? randomUUID();
  const now = stamp();
  return {
    salutation: null,
    side: "both",
    relationship: null,
    city: null,
    invited_at: null,
    rsvp_submitted_at: null,
    created_at: now,
    updated_at: now,
    ...values,
    _id: id,
    id,
  };
}

export function familyPrivateDoc(familyId: string, values: Partial<Omit<FamilyPrivate, "family_id">> = {}): FamilyPrivateDoc {
  return { is_vip: false, tags: [], internal_notes: null, ...values, _id: familyId, family_id: familyId, updated_at: stamp() };
}

export function guestDoc(values: Pick<Guest, "family_id" | "first_name"> & Partial<Guest>): GuestDoc {
  const id = values.id ?? randomUUID();
  const now = stamp();
  return {
    last_name: null,
    phone: null,
    email: null,
    age_group: "adult",
    is_primary: false,
    rsvp_status: "pending",
    rsvp_responded_at: null,
    dietary_preference: null,
    dietary_notes: null,
    accessibility_needs: null,
    needs_accommodation: true,
    whatsapp_opt_in: true,
    auth_user_id: null,
    sort_order: 0,
    created_at: now,
    updated_at: now,
    ...values,
    _id: id,
    id,
  };
}

export function hotelDoc(values: Pick<Hotel, "name"> & Partial<Hotel>): HotelDoc {
  const id = values.id ?? randomUUID();
  const now = stamp();
  return {
    address: null,
    city: null,
    map_url: null,
    phone: null,
    email: null,
    website: null,
    check_in_time: "14:00",
    check_out_time: "11:00",
    distance_from_venue: null,
    guest_info: null,
    coordinator_name: null,
    coordinator_phone: null,
    sort_order: 0,
    ...values,
    _id: id,
    id,
    created_at: now,
    updated_at: now,
  };
}

export function roomDoc(values: Pick<Room, "hotel_id" | "room_number"> & Partial<Room>): RoomDoc {
  const id = values.id ?? randomUUID();
  const now = stamp();
  return {
    room_type: null,
    floor: null,
    capacity: 2,
    status: "available",
    check_in: null,
    check_out: null,
    notes: null,
    ...values,
    _id: id,
    id,
    created_at: now,
    updated_at: now,
  };
}

export function eventDoc(values: Pick<WeddingEvent, "name" | "starts_at"> & Partial<WeddingEvent>): EventDoc {
  const id = values.id ?? randomUUID();
  const now = stamp();
  return {
    subtitle: null,
    description: null,
    ends_at: null,
    venue_name: null,
    venue_address: null,
    map_url: null,
    dress_code: null,
    audience: "all",
    is_published: true,
    sort_order: 0,
    ...values,
    _id: id,
    id,
    created_at: now,
    updated_at: now,
  };
}

export function contactDoc(values: Pick<Contact, "name"> & Partial<Contact>): ContactDoc {
  const id = values.id ?? randomUUID();
  const now = stamp();
  return {
    role: null,
    phone: null,
    has_whatsapp: true,
    email: null,
    category: "coordination",
    is_emergency: false,
    visible_to_guests: true,
    hotel_id: null,
    event_id: null,
    available_hours: null,
    notes: null,
    sort_order: 0,
    ...values,
    _id: id,
    id,
    created_at: now,
    updated_at: now,
  };
}

export function templateDoc(values: Pick<MessageTemplate, "name" | "body"> & Partial<MessageTemplate>): TemplateDoc {
  const id = values.id ?? randomUUID();
  const now = stamp();
  return {
    purpose: "custom",
    wa_template_name: null,
    wa_language: "en",
    wa_param_order: [],
    is_active: true,
    created_at: now,
    updated_at: now,
    ...values,
    _id: id,
    id,
  };
}
