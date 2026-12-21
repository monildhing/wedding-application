import "server-only";
import { db, newId, nowIso } from "@/lib/db";

interface ActivityInput {
  actorUserId: string | null;
  actorType: "admin" | "guest";
  action: string;
  summary: string;
  familyId?: string | null;
  guestId?: string | null;
  metadata?: Record<string, unknown>;
}

/** Best-effort activity feed entry; never blocks the main action. */
export async function logActivity(input: ActivityInput) {
  const id = newId();
  try {
    await (await db()).activity.insertOne({
      _id: id,
      id,
      actor_user_id: input.actorUserId,
      actor_type: input.actorType,
      action: input.action,
      summary: input.summary,
      family_id: input.familyId ?? null,
      guest_id: input.guestId ?? null,
      metadata: input.metadata ?? {},
      created_at: nowIso(),
    });
  } catch (e) {
    console.warn("[activity] could not record", input.action, e instanceof Error ? e.message : e);
  }
}
