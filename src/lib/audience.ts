import { z } from "zod";
import { SIDE_LABELS } from "@/lib/labels";
import type { Audience } from "@/lib/types";

const audienceSchema = z.object({
  type: z.enum(["all", "rsvp_pending", "attending", "not_invited", "side", "hotel", "event", "families"]),
  side: z.enum(["bride", "groom", "both"]).optional(),
  hotel_id: z.string().uuid().optional(),
  event_id: z.string().uuid().optional(),
  family_ids: z.array(z.string().uuid()).optional(),
});

/** Reads the audience picker fields (audience, side, hotel_id, event_id, family_ids) of a form. */
export function readAudience(formData: FormData): Audience | null {
  const type = String(formData.get("audience") ?? "all");
  const parsed = audienceSchema.safeParse({
    type,
    side: type === "side" ? formData.get("side") : undefined,
    hotel_id: type === "hotel" ? formData.get("hotel_id") || undefined : undefined,
    event_id: type === "event" ? formData.get("event_id") || undefined : undefined,
    family_ids: type === "families" ? formData.getAll("family_ids").map(String) : undefined,
  });
  return parsed.success ? (parsed.data as Audience) : null;
}

export function describeAudience(a: Audience, hotels: Map<string, string>, events: Map<string, string>) {
  switch (a.type) {
    case "all":
      return "All families";
    case "rsvp_pending":
      return "Families awaiting RSVP";
    case "attending":
      return "Families attending";
    case "not_invited":
      return "Families not yet invited";
    case "side":
      return a.side ? SIDE_LABELS[a.side] : "Side";
    case "hotel":
      return `Staying at ${hotels.get(a.hotel_id ?? "") ?? "a hotel"}`;
    case "event":
      return `Invited to ${events.get(a.event_id ?? "") ?? "an event"}`;
    case "families":
      return `${a.family_ids?.length ?? 0} selected ${a.family_ids?.length === 1 ? "family" : "families"}`;
  }
}
