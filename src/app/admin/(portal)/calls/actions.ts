"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dbError, fail, ok, type ActionResult } from "@/lib/actions";
import { logActivity } from "@/lib/activity";
import { readAudience } from "@/lib/audience";
import { getSettings, requireAdmin } from "@/lib/auth";
import { LANGUAGES } from "@/lib/calls/agent";
import { dispatchDueCalls, planCalls, queueCalls, queueTestCall, simulateReply, startSimulation } from "@/lib/calls/service";
import { fromDateTimeLocal } from "@/lib/dates";
import { db, nowIso } from "@/lib/db";
import { env } from "@/lib/env";
import { toE164 } from "@/lib/phone";
import type { CallLanguage, CallOutcome, CallResponse, CallTravel } from "@/lib/types";
import { nullIfEmpty } from "@/lib/utils";

function readLanguage(formData: FormData): CallLanguage {
  const value = String(formData.get("language") ?? "");
  return (LANGUAGES as readonly string[]).includes(value) ? (value as CallLanguage) : "hi-IN";
}

function readNotes(formData: FormData) {
  return nullIfEmpty(formData.get("agent_notes"))?.slice(0, 1500) ?? null;
}

function notReadyReason() {
  if (!env.calls.twilioConfigured) return "Phone calls need Twilio: set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_VOICE_FROM.";
  if (!env.calls.agentConfigured) return "The calling agent needs Claude: set ANTHROPIC_API_KEY (or run `ant auth login` on your own machine).";
  return null;
}

/** Explains why calls were queued but not dialled straight away. */
function dispatchNote(r: { dialled: number; paused?: string }) {
  if (r.dialled) return `${r.dialled} dialling now`;
  if (r.paused === "Outside calling hours") return `they start at ${env.calls.hours.start}:00 (calling hours ${env.calls.hours.start}:00–${env.calls.hours.end}:00)`;
  if (r.paused === "All lines are busy") return "they start as soon as a line is free";
  return r.paused ?? "they start shortly";
}

export interface CallPlanPreview {
  calls: number;
  skipped: { name: string; reason: string }[];
  sample: string | null;
}

export async function previewCalls(formData: FormData): Promise<ActionResult<CallPlanPreview>> {
  await requireAdmin();
  const audience = readAudience(formData);
  if (!audience) return fail("Choose who to call.");
  const { targets, skipped } = await planCalls(audience);
  const first = targets[0];
  return ok(undefined, { calls: targets.length, skipped, sample: first ? `${first.guest.first_name} (${first.familyName})` : null });
}

export async function startCalls(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const problem = notReadyReason();
  if (problem) return fail(problem);
  const settings = await getSettings();
  if (!settings.rsvp_open) return fail("RSVPs are closed in Wedding Settings, so the agent can't record answers. Open them first.");

  const audience = readAudience(formData);
  if (!audience) return fail("Choose who to call.");
  if (audience.type === "families" && !audience.family_ids?.length) return fail("Select at least one family.");
  if (audience.type === "hotel" && !audience.hotel_id) return fail("Choose a hotel.");
  if (audience.type === "event" && !audience.event_id) return fail("Choose a function.");

  const when = formData.get("when") === "later" ? "later" : "now";
  const scheduledFor = when === "later" ? fromDateTimeLocal(nullIfEmpty(formData.get("scheduled_at")), settings.timezone) : null;
  if (when === "later" && (!scheduledFor || new Date(scheduledFor).getTime() < Date.now() + 60_000)) {
    return fail("Choose a time in the future.", { scheduled_at: "Choose a future time" });
  }

  let queued: number;
  let batchId: string;
  try {
    ({ queued, batchId } = await queueCalls({
      audience,
      language: readLanguage(formData),
      agentNotes: readNotes(formData),
      scheduledFor,
      createdBy: user.id,
    }));
  } catch (e) {
    return dbError(e);
  }
  if (!queued) return fail("Nobody to call: every family in this group was skipped (see the preview).");

  if (when === "now") await dispatchDueCalls().catch((e) => console.error("[calls] dispatch failed", e));
  await logActivity({
    actorUserId: user.id,
    actorType: "admin",
    action: "calls.queued",
    summary: `Queued ${queued} AI RSVP ${queued === 1 ? "call" : "calls"}`,
    metadata: { batch_id: batchId },
  });
  revalidatePath("/admin", "layout");
  redirect(`/admin/calls?batch=${batchId}`);
}

/** "Call with AI" on a family's page. */
export async function callFamily(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const problem = notReadyReason();
  if (problem) return fail(problem);
  const settings = await getSettings();
  if (!settings.rsvp_open) return fail("RSVPs are closed in Wedding Settings. Open them to record answers by phone.");
  const familyId = String(formData.get("family_id") ?? "");

  const { queued, skipped } = await queueCalls({
    audience: { type: "families", family_ids: [familyId] },
    language: readLanguage(formData),
    agentNotes: readNotes(formData),
    scheduledFor: null,
    createdBy: user.id,
  });
  if (!queued) return fail(skipped[0] ? `Can't call: ${skipped[0].reason}.` : "Family not found.");
  const r = await dispatchDueCalls();
  revalidatePath("/admin", "layout");
  return ok(r.dialled ? "Calling now…" : `Call queued: ${dispatchNote(r)}.`);
}

export async function dialQueuedNow(): Promise<ActionResult> {
  await requireAdmin();
  const problem = notReadyReason();
  if (problem) return fail(problem);
  const r = await dispatchDueCalls();
  revalidatePath("/admin/calls", "layout");
  return r.dialled ? ok(`Dialling ${r.dialled} ${r.dialled === 1 ? "call" : "calls"}`) : fail(r.paused ?? "No calls are due yet.");
}

export async function cancelCall(callId: string): Promise<ActionResult> {
  await requireAdmin();
  const d = await db();
  const updated = await d.calls.updateOne({ _id: callId, status: "queued" }, { $set: { status: "cancelled", ended_at: nowIso(), updated_at: nowIso() } });
  if (!updated.modifiedCount) return fail("Only calls that haven't started can be cancelled.");
  revalidatePath("/admin", "layout");
  return ok("Call cancelled");
}

export async function cancelQueuedCalls(batchId?: string): Promise<ActionResult> {
  await requireAdmin();
  const d = await db();
  const r = await d.calls.updateMany(
    { status: "queued", channel: "twilio", ...(batchId ? { batch_id: batchId } : {}) },
    { $set: { status: "cancelled", ended_at: nowIso(), updated_at: nowIso() } },
  );
  revalidatePath("/admin", "layout");
  return ok(`Cancelled ${r.modifiedCount} queued ${r.modifiedCount === 1 ? "call" : "calls"}`);
}

/** Queues a fresh call to the same family, with the same language and notes. */
export async function callAgain(callId: string): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const problem = notReadyReason();
  if (problem) return fail(problem);
  const call = await (await db()).calls.findOne({ _id: callId }, { projection: { family_id: 1, language: 1, agent_notes: 1 } });
  if (!call) return fail("Call not found");
  const { queued, skipped } = await queueCalls({
    audience: { type: "families", family_ids: [call.family_id] },
    language: call.language,
    agentNotes: call.agent_notes,
    scheduledFor: null,
    createdBy: user.id,
  });
  if (!queued) return fail(skipped[0] ? `Can't call: ${skipped[0].reason}.` : "Family not found.");
  const r = await dispatchDueCalls();
  revalidatePath("/admin", "layout");
  return ok(r.dialled ? "Calling now…" : `Call queued: ${dispatchNote(r)}.`);
}

// --- Trying the agent -------------------------------------------------------------------------

export async function placeTestCall(_prev: ActionResult<unknown> | null, formData: FormData): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const problem = notReadyReason();
  if (problem) return fail(problem);
  const settings = await getSettings();
  const phone = toE164(nullIfEmpty(formData.get("phone")), settings.default_country);
  if (!phone) return fail("Enter your mobile number.", { phone: "Enter a valid number, e.g. +91 98765 43210" });
  const familyId = String(formData.get("family_id") ?? "");
  if (!familyId) return fail("Choose a family to play.", { family_id: "Choose a family" });

  try {
    const id = await queueTestCall({ familyId, phone, language: readLanguage(formData), agentNotes: readNotes(formData), createdBy: user.id });
    const r = await dispatchDueCalls({ testCallId: id });
    revalidatePath("/admin/calls", "layout");
    if (!r.dialled) {
      const call = await (await db()).calls.findOne({ _id: id }, { projection: { error: 1 } });
      return fail(call?.error ?? r.paused ?? "The call could not be placed.");
    }
    return ok("Your phone should ring in a few seconds.");
  } catch (e) {
    return dbError(e);
  }
}

export interface SimulatorState {
  id: string;
  turns: { role: "agent" | "guest" | "event"; text: string }[];
  ended: boolean;
  language: CallLanguage;
  responses: CallResponse[];
  partySize: number | null;
  extraGuests: string | null;
  travel: CallTravel[];
  timezone: string;
  outcome: CallOutcome | null;
  summary: string | null;
  callbackAt: string | null;
  error: string | null;
}

async function simulatorState(id: string): Promise<SimulatorState | null> {
  const [call, settings] = await Promise.all([(await db()).calls.findOne({ _id: id, channel: "simulator" }), getSettings()]);
  if (!call) return null;
  return {
    id,
    turns: call.transcript.map((t) => ({ role: t.role, text: t.text })),
    ended: call.status !== "in_progress",
    language: call.language,
    responses: call.responses,
    partySize: call.party_size ?? null,
    extraGuests: call.extra_guests ?? null,
    travel: call.travel ?? [],
    timezone: settings.timezone,
    outcome: call.outcome,
    summary: call.summary,
    callbackAt: call.callback_at,
    error: call.error,
  };
}

export async function startTestConversation(formData: FormData): Promise<ActionResult<SimulatorState>> {
  const { user } = await requireAdmin();
  if (!env.calls.agentConfigured) return fail("The agent needs Claude: set ANTHROPIC_API_KEY (or run `ant auth login` on your own machine).");
  const familyId = String(formData.get("family_id") ?? "");
  if (!familyId) return fail("Choose a family to play.");
  try {
    const id = await startSimulation({ familyId, language: readLanguage(formData), agentNotes: readNotes(formData), createdBy: user.id });
    const state = await simulatorState(id);
    return state ? ok(undefined, state) : fail("Could not start the conversation.");
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Could not start the conversation.");
  }
}

export async function sendTestReply(id: string, text: string): Promise<ActionResult<SimulatorState>> {
  await requireAdmin();
  try {
    await simulateReply(id, text.slice(0, 1000));
  } catch (e) {
    return fail(e instanceof Error ? e.message : "The agent could not reply.");
  }
  const state = await simulatorState(id);
  return state ? ok(undefined, state) : fail("Test conversation not found.");
}
