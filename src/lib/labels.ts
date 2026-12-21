import type {
  AgeGroup,
  CallLanguage,
  CallOutcome,
  CallStatus,
  CampaignStatus,
  ContactCategory,
  Dietary,
  MessageStatus,
  RoomStatus,
  RsvpStatus,
  Side,
  TemplatePurpose,
  TransferStatus,
  TravelMode,
} from "@/lib/types";

export const RSVP_LABELS: Record<RsvpStatus, string> = {
  pending: "Awaiting reply",
  attending: "Attending",
  declined: "Not attending",
  maybe: "Not sure yet",
};

export const SIDE_LABELS: Record<Side, string> = {
  bride: "Bride's side",
  groom: "Groom's side",
  both: "Both sides",
};

export const AGE_LABELS: Record<AgeGroup, string> = {
  adult: "Adult",
  child: "Child (2–12)",
  infant: "Infant (under 2)",
};

export const DIETARY_LABELS: Record<Dietary, string> = {
  vegetarian: "Vegetarian",
  jain: "Jain",
  swaminarayan: "Swaminarayan (no onion/garlic)",
  vegan: "Vegan",
  eggetarian: "Eggetarian",
  non_vegetarian: "Non-vegetarian",
};

export const TRAVEL_MODE_LABELS: Record<TravelMode, string> = {
  flight: "Flight",
  train: "Train",
  bus: "Bus",
  car: "Car / self-drive",
  other: "Other",
};

export const TRANSFER_STATUS_LABELS: Record<TransferStatus, string> = {
  pending: "Being arranged",
  arranged: "Arranged",
  completed: "Completed",
  not_required: "Not required",
};

export const ROOM_STATUS_LABELS: Record<RoomStatus, string> = {
  available: "Available",
  blocked: "Held",
  maintenance: "Unavailable",
};

export const CONTACT_CATEGORY_LABELS: Record<ContactCategory, string> = {
  family: "Family",
  coordination: "Guest coordination",
  hospitality: "Hospitality",
  transport: "Transport",
  hotel: "Hotel",
  venue: "Venue",
  medical: "Medical",
  emergency: "Emergency",
  vendor: "Vendor",
};

export const TEMPLATE_PURPOSE_LABELS: Record<TemplatePurpose, string> = {
  invitation: "Invitation",
  rsvp_reminder: "RSVP reminder",
  travel_request: "Travel details request",
  room_details: "Room details",
  event_reminder: "Event reminder",
  thank_you: "Thank you",
  custom: "Custom",
};

export const MESSAGE_STATUS_LABELS: Record<MessageStatus, string> = {
  queued: "Queued",
  sending: "Sending",
  sent: "Sent",
  delivered: "Delivered",
  read: "Read",
  failed: "Failed",
  skipped: "Skipped",
};

export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  processing: "Sending",
  completed: "Completed",
  cancelled: "Cancelled",
  failed: "Failed",
};

export const CALL_STATUS_LABELS: Record<CallStatus, string> = {
  queued: "Queued",
  dialing: "Dialling",
  ringing: "Ringing",
  in_progress: "On the call",
  completed: "Answered",
  no_answer: "No answer",
  busy: "Busy",
  failed: "Failed",
  cancelled: "Cancelled",
};

export const CALL_OUTCOME_LABELS: Record<CallOutcome, string> = {
  rsvp_recorded: "RSVP recorded",
  callback_requested: "Call back later",
  no_decision: "No answer given",
  wrong_number: "Wrong number",
  do_not_call: "Asked not to be called",
  no_response: "Silent / hung up",
  already_responded: "Already replied",
  error: "Error",
};

export const CALL_LANGUAGE_LABELS: Record<CallLanguage, string> = {
  "en-IN": "English",
  "hi-IN": "Hindi",
  "gu-IN": "Gujarati",
};

export function options<T extends string>(labels: Record<T, string>) {
  return (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
}
